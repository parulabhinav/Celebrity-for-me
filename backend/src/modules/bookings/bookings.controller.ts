import type { NextFunction, Request, Response } from 'express';
import { success } from '../../shared/http/response.js';
import * as service from './bookings.service.js';

export async function create(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const booking = await service.createBooking(req.context.actor!.userId, req.body);
    res.status(201).json(success({ booking }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const status = typeof req.query['status'] === 'string' ? req.query['status'] : undefined;
    const bookings = await service.listScopedBookings(req.context.actor!.userId, status);
    res.status(200).json(success({ bookings }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function getOne(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const booking = await service.getBookingDetail(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
    );
    res.status(200).json(success({ booking }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function accept(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const booking = await service.acceptBooking(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
    );
    res.status(200).json(success({ booking }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function reject(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const booking = await service.rejectBooking(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
      req.body?.reason,
    );
    res.status(200).json(success({ booking }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function cancel(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const booking = await service.cancelBooking(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
      req.body?.reason,
    );
    res.status(200).json(success({ booking }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function deliver(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const booking = await service.deliverBooking(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
      req.body,
    );
    res.status(200).json(success({ booking }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function complete(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const booking = await service.completeBooking(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
      req.body?.notes,
    );
    res.status(200).json(success({ booking }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function inspectApprove(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const booking = await service.approveInspection(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
      req.body?.notes,
    );
    res.status(200).json(success({ booking }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function inspectReject(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const booking = await service.rejectInspection(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
      req.body?.notes,
    );
    res.status(200).json(success({ booking }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function updateEventDetails(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const eventDetails = await service.updateLiveEventDetails(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
      req.body,
    );
    res.status(200).json(success({ eventDetails }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function proposeChangeOrder(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const changeOrder = await service.createChangeOrder(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
      req.body,
    );
    res.status(201).json(success({ changeOrder }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function respondChangeOrder(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const changeOrder = await service.respondToChangeOrder(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
      String(req.params['changeOrderId'] ?? ''),
      req.body.decision,
    );
    res.status(200).json(success({ changeOrder }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}
