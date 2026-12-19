import type { NextFunction, Request, Response } from 'express';
import { success } from '../../shared/http/response.js';
import * as service from './reviews.service.js';

export async function create(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const review = await service.createBookingReview(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
      req.body,
    );
    res.status(201).json(success({ review }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}
