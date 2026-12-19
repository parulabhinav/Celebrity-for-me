import { z } from 'zod';
import { pool, type QueryRunner } from '../../config/database.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../../shared/errors/index.js';
import { emailNotificationProvider } from './logNotificationProvider.js';

interface NotificationRow {
  id: string;
  user_id: string;
  channel: string;
  event_type: string;
  title: string;
  body: string;
  payload_json: Record<string, unknown>;
  status: string;
  sent_at: Date | null;
  read_at: Date | null;
  created_at: Date;
}

function mapNotification(row: NotificationRow) {
  return {
    id: row.id,
    channel: row.channel,
    eventType: row.event_type,
    title: row.title,
    body: row.body,
    payload: row.payload_json,
    status: row.status,
    sentAt: row.sent_at,
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}

export async function notifyUserEmail(
  input: {
    userId: string;
    eventType: string;
    title: string;
    body: string;
    payload?: Record<string, unknown>;
  },
  runner: QueryRunner = pool,
): Promise<void> {
  const userRes = await runner.query<{ primary_email: string | null }>(
    `SELECT primary_email FROM users WHERE id = $1`,
    [input.userId],
  );
  const email = userRes.rows[0]?.primary_email;
  if (!email) {
    return;
  }

  let status: 'sent' | 'failed' = 'sent';
  try {
    await emailNotificationProvider.sendEmail({
      to: email,
      subject: input.title,
      body: input.body,
      eventType: input.eventType,
      payload: input.payload,
    });
  } catch {
    status = 'failed';
  }

  await runner.query(
    `INSERT INTO notifications (user_id, channel, event_type, title, body, payload_json, status, sent_at)
     VALUES ($1, 'email', $2, $3, $4, $5::jsonb, $6, CASE WHEN $6 = 'sent' THEN now() ELSE NULL END)`,
    [
      input.userId,
      input.eventType,
      input.title,
      input.body,
      JSON.stringify(input.payload ?? {}),
      status,
    ],
  );
}

export async function listUserNotifications(
  userId: string,
  options: { page: number; limit: number; unreadOnly?: boolean },
) {
  const offset = (options.page - 1) * options.limit;
  const unreadFilter = options.unreadOnly ? 'AND read_at IS NULL' : '';

  const [countRes, itemsRes] = await Promise.all([
    pool.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total FROM notifications WHERE user_id = $1 ${unreadFilter}`,
      [userId],
    ),
    pool.query<NotificationRow>(
      `SELECT * FROM notifications
       WHERE user_id = $1 ${unreadFilter}
       ORDER BY created_at DESC
       LIMIT $2 OFFSET $3`,
      [userId, options.limit, offset],
    ),
  ]);

  const totalItems = Number(countRes.rows[0]?.total ?? '0');
  const totalPages = Math.ceil(totalItems / options.limit);

  return {
    items: itemsRes.rows.map(mapNotification),
    pagination: {
      page: options.page,
      limit: options.limit,
      totalItems,
      totalPages,
    },
  };
}

export async function markNotificationAsRead(userId: string, notificationId: string) {
  if (!z.string().uuid().safeParse(notificationId).success) {
    throw new ValidationError('Invalid notification id format', [
      { field: 'id', issue: 'Must be a valid UUID' },
    ]);
  }

  const existingRes = await pool.query<{ id: string; user_id: string }>(
    `SELECT id, user_id FROM notifications WHERE id = $1`,
    [notificationId],
  );
  const existing = existingRes.rows[0];
  if (!existing) {
    throw new NotFoundError('Notification not found');
  }
  if (existing.user_id !== userId) {
    throw new ForbiddenError('Cannot modify another user notification');
  }

  const updatedRes = await pool.query<NotificationRow>(
    `UPDATE notifications
     SET status = 'read',
         read_at = COALESCE(read_at, now())
     WHERE id = $1
     RETURNING *`,
    [notificationId],
  );
  return mapNotification(updatedRes.rows[0]!);
}
