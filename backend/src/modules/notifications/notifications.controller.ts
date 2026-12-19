import type { NextFunction, Request, Response } from 'express';
import { paginated, success } from '../../shared/http/response.js';
import * as service from './notification.service.js';

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = req.query as unknown as {
      page: number;
      limit: number;
      unreadOnly?: 'true' | 'false';
    };
    const result = await service.listUserNotifications(req.context.actor!.userId, {
      page: query.page,
      limit: query.limit,
      unreadOnly: query.unreadOnly === 'true',
    });
    res
      .status(200)
      .json(paginated(result.items, result.pagination, req.context.requestId));
  } catch (err) {
    next(err);
  }
}

export async function markRead(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const notification = await service.markNotificationAsRead(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
    );
    res.status(200).json(success({ notification }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}
