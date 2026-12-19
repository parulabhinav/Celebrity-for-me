import { createHash } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { pool } from '../../config/database.js';
import { AuthError, ConflictError, ErrorCodes, ValidationError } from '../errors/index.js';

interface IdempotencyRow {
  id: string;
  request_hash: string;
  status: string;
  response_status_code: number | null;
  response_body: unknown;
  created_at: Date;
}

function stableJsonStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableJsonStringify(item)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJsonStringify(v)}`).join(',')}}`;
}

function computeRequestHash(req: Request): string {
  const canonical = stableJsonStringify({
    params: req.params,
    body: req.body ?? {},
  });
  return createHash('sha256').update(canonical).digest('hex');
}

function isCacheableStatus(statusCode: number): boolean {
  if (statusCode >= 200 && statusCode < 300) return true;
  return statusCode === 400 || statusCode === 404 || statusCode === 409 || statusCode === 422;
}

/**
 * Enforces `Idempotency-Key` header per docs/IDEMPOTENCY.md using `idempotency_keys`.
 * Must be mounted after `authenticate`.
 */
export function requireIdempotencyKey(options: { ttlHours?: number } = {}) {
  const ttlHours = options.ttlHours ?? 24;

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = req.context.actor;
      if (!actor) {
        throw new AuthError('Authentication required');
      }

      const rawKey = req.header('idempotency-key');
      const key = typeof rawKey === 'string' ? rawKey.trim() : '';
      if (!key || key.length > 128 || !/^[\x21-\x7e]+$/.test(key)) {
        throw new ValidationError(
          'Idempotency-Key header is required (1-128 printable ASCII characters)',
          [{ field: 'Idempotency-Key', issue: 'Missing or invalid header' }],
        );
      }

      const rawPath = `${req.baseUrl}${req.route?.path ?? req.path}`.replace(/\/+$/, '') || '/';
      const endpointKey = `${req.method.toUpperCase()}:${rawPath}`;
      const requestHash = computeRequestHash(req);

      // Clean up any expired key for this exact tuple before attempting claim
      await pool.query(
        `DELETE FROM idempotency_keys
         WHERE user_id = $1 AND endpoint_key = $2 AND idempotency_key = $3 AND expires_at <= now()`,
        [actor.userId, endpointKey, key],
      );

      let recordId: string | null = null;
      const insertRes = await pool.query<{ id: string }>(
        `INSERT INTO idempotency_keys (
           user_id, endpoint_key, idempotency_key, request_hash, status, expires_at
         ) VALUES ($1, $2, $3, $4, 'in_progress', now() + make_interval(hours => $5))
         ON CONFLICT (user_id, endpoint_key, idempotency_key) DO NOTHING
         RETURNING id`,
        [actor.userId, endpointKey, key, requestHash, ttlHours],
      );

      if (insertRes.rows.length > 0) {
        recordId = insertRes.rows[0]!.id;
      } else {
        const existingRes = await pool.query<IdempotencyRow>(
          `SELECT id, request_hash, status, response_status_code, response_body, created_at
           FROM idempotency_keys
           WHERE user_id = $1 AND endpoint_key = $2 AND idempotency_key = $3`,
          [actor.userId, endpointKey, key],
        );
        const existing = existingRes.rows[0];
        if (!existing) {
          throw new ConflictError('Idempotency key state could not be resolved', ErrorCodes.IDEMPOTENCY_CONFLICT);
        }

        if (existing.request_hash !== requestHash) {
          throw new ConflictError(
            'Idempotency-Key was already used with a different request payload',
            ErrorCodes.IDEMPOTENCY_CONFLICT,
          );
        }

        if (
          existing.status === 'completed' &&
          existing.response_status_code !== null &&
          existing.response_body !== null
        ) {
          res.setHeader('Idempotency-Replayed', 'true');
          res.status(existing.response_status_code).json(existing.response_body);
          return;
        }

        const isStaleInProgress = Date.now() - existing.created_at.getTime() > 120_000;
        if (existing.status === 'in_progress' && !isStaleInProgress) {
          throw new ConflictError(
            'A request with this Idempotency-Key is currently in progress',
            'IDEMPOTENCY_IN_PROGRESS',
          );
        }

        await pool.query(
          `UPDATE idempotency_keys
           SET status = 'in_progress',
               request_hash = $2,
               expires_at = now() + make_interval(hours => $3),
               created_at = now()
           WHERE id = $1`,
          [existing.id, requestHash, ttlHours],
        );
        recordId = existing.id;
      }

      const activeRecordId = recordId;
      let persisted = false;
      const originalJson = res.json.bind(res);

      res.json = ((body: unknown) => {
        if (persisted) {
          return originalJson(body);
        }
        persisted = true;
        const statusCode = res.statusCode;

        const donePromise = isCacheableStatus(statusCode)
          ? pool.query(
              `UPDATE idempotency_keys
               SET status = 'completed',
                   response_status_code = $2,
                   response_body = $3::jsonb,
                   response_cached_at = now()
               WHERE id = $1`,
              [activeRecordId, statusCode, JSON.stringify(body ?? null)],
            )
          : pool.query(`DELETE FROM idempotency_keys WHERE id = $1`, [activeRecordId]);

        donePromise.then(
          () => originalJson(body),
          () => originalJson(body),
        );
        return res;
      }) as Response['json'];

      res.on('close', () => {
        if (!persisted) {
          persisted = true;
          void pool.query(`DELETE FROM idempotency_keys WHERE id = $1`, [activeRecordId]).catch(() => undefined);
        }
      });

      next();
    } catch (err) {
      next(err);
    }
  };
}
