import type { NextFunction, Request, Response } from 'express';
import { success } from '../../shared/http/response.js';
import * as paymentService from './payment.service.js';

export async function initiate(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await paymentService.initiatePaymentForBooking(
      req.context.actor!.userId,
      req.body.bookingId,
    );
    res.status(result.created ? 201 : 200).json(
      success({ paymentOrder: result.paymentOrder }, { requestId: req.context.requestId }),
    );
  } catch (err) {
    next(err);
  }
}
