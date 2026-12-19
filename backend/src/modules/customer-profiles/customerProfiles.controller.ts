import type { NextFunction, Request, Response } from 'express';
import { success } from '../../shared/http/response.js';
import * as service from './customerProfiles.service.js';

export async function create(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const profile = await service.createCustomerProfile(req.context.actor!.userId, req.body);
    res.status(201).json(success({ profile }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const profiles = await service.listCustomerProfiles(req.context.actor!.userId);
    res.status(200).json(success({ profiles }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function getOne(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const profile = await service.getCustomerProfileById(
      req.context.actor!.userId,
      String(req.params['profileId'] ?? ''),
    );
    res.status(200).json(success({ profile }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function update(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const profile = await service.updateCustomerProfile(
      req.context.actor!.userId,
      String(req.params['profileId'] ?? ''),
      req.body,
    );
    res.status(200).json(success({ profile }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function remove(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await service.softDeleteCustomerProfile(
      req.context.actor!.userId,
      String(req.params['profileId'] ?? ''),
    );
    res.status(200).json(success(result, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}
