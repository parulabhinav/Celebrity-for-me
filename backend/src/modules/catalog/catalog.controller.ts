import type { NextFunction, Request, Response } from 'express';
import { paginated, success } from '../../shared/http/response.js';
import * as service from './catalog.service.js';

export async function getServices(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const services = await service.listCanonicalServices();
    res.status(200).json(success({ services }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function upsertOffering(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const offering = await service.upsertTalentOffering(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
      req.body,
    );
    res.status(201).json(success({ offering }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function createAvailabilityRule(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const rule = await service.addAvailabilityRule(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
      req.body,
    );
    res.status(201).json(success({ rule }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function createAvailabilityBlock(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const block = await service.addAvailabilityBlock(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
      req.body,
    );
    res.status(201).json(success({ block }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function discoverTalents(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const page = Number(req.query['page'] ?? 1);
    const limit = Number(req.query['limit'] ?? 20);
    const result = await service.discoverVerifiedTalents({
      page,
      limit,
      q: typeof req.query['q'] === 'string' ? req.query['q'] : undefined,
      category: typeof req.query['category'] === 'string' ? req.query['category'] : undefined,
      language: typeof req.query['language'] === 'string' ? req.query['language'] : undefined,
      serviceCode:
        typeof req.query['serviceCode'] === 'string' ? req.query['serviceCode'] : undefined,
    });
    res.status(200).json(
      paginated(result.items, { page, limit, totalItems: result.totalItems }, req.context.requestId),
    );
  } catch (err) {
    next(err);
  }
}

export async function getPublicProfile(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const profile = await service.getPublicTalentBySlug(String(req.params['slug'] ?? ''));
    res.status(200).json(success({ profile }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function getPublicAvailability(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const availability = await service.getPublicTalentAvailability(String(req.params['id'] ?? ''));
    res.status(200).json(success(availability, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}
