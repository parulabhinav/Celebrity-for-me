import type { NextFunction, Request, Response } from 'express';
import { ValidationError } from '../../shared/errors/index.js';
import { success } from '../../shared/http/response.js';
import * as paymentService from './payment.service.js';

export async function receivePaymentWebhook(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!Buffer.isBuffer(req.body)) {
      throw new ValidationError('Webhook raw body buffer is required');
    }

    const providerName = String(req.params['provider'] ?? '');
    const signatureHeader =
      req.header('x-razorpay-signature') ?? req.header('x-mock-signature') ?? '';

    const result = await paymentService.processPaymentWebhook({
      providerName,
      rawBody: req.body,
      signatureHeader,
    });

    if (result.outcome === 'invalid_signature') {
      // API_DESIGN §2I.1: Invalid signature returns empty 401
      res.status(401).end();
      return;
    }

    if (result.outcome === 'duplicate') {
      // API_DESIGN §2I.1: Duplicate event ID returns empty 200
      res.status(200).end();
      return;
    }

    res.status(200).json(success(result, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}
