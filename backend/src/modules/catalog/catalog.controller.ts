import type { NextFunction, Request, Response } from 'express';
import { paginated, success } from '../../shared/http/response.js';
import { getPublicMediaStream } from '../media/media.service.js';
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
    const requestedDate = typeof req.query['date'] === 'string' ? req.query['date'] : undefined;
    const availability = await service.getPublicTalentAvailability(
      String(req.params['id'] ?? ''),
      requestedDate,
    );
    res.status(200).json(success(availability, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function getPortalAvailability(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const availability = await service.getTalentAvailabilityForPortal(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
    );
    res.status(200).json(success(availability, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function publishNextWeek(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await service.publishNextWeekAvailability(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
      req.body,
    );
    res.status(200).json(success(result, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function removeAvailabilityRule(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await service.deleteAvailabilityRule(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
      String(req.params['ruleId'] ?? ''),
    );
    res.status(200).json(success(result, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function removeAvailabilityBlock(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await service.deleteAvailabilityBlock(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
      String(req.params['blockId'] ?? ''),
    );
    res.status(200).json(success(result, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function listPortfolio(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const items = await service.listTalentPortfolioItems(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
    );
    res.status(200).json(success({ items }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function addPortfolio(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const item = await service.addTalentPortfolioItem(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
      req.body,
    );
    res.status(201).json(success({ item }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function removePortfolio(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await service.deleteTalentPortfolioItem(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
      String(req.params['itemId'] ?? ''),
    );
    res.status(200).json(success(result, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function getBookingConfig(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const config = await service.getPublicBookingConfig();
    res.status(200).json(success(config, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function streamPublicMedia(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const file = await getPublicMediaStream(String(req.params['id'] ?? ''));
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.status(200).send(file.buffer);
  } catch (err) {
    next(err);
  }
}
