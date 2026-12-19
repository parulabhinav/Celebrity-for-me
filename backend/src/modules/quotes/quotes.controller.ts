import type { NextFunction, Request, Response } from 'express';
import { success } from '../../shared/http/response.js';
import * as service from './quotes.service.js';

export async function create(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const quote = await service.createQuoteRequest(req.context.actor!.userId, req.body);
    res.status(201).json(success({ quote }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const quotes = await service.listScopedQuotes(req.context.actor!.userId);
    res.status(200).json(success({ quotes }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function getOne(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const quote = await service.getQuoteById(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
    );
    res.status(200).json(success({ quote }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function addRevision(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const quote = await service.addQuoteRevision(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
      req.body,
    );
    res.status(201).json(success({ quote }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function accept(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const quote = await service.acceptQuote(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
    );
    res.status(200).json(success({ quote }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function decline(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const quote = await service.declineQuote(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
    );
    res.status(200).json(success({ quote }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}
