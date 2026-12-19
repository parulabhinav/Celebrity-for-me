import type { NextFunction, Request, Response } from 'express';
import { success } from '../../shared/http/response.js';
import * as service from './media.service.js';

export async function uploadInit(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await service.initMediaUpload(req.context.actor!.userId, req.body);
    res.status(201).json(success(result, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function uploadBytes(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const buf = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {}), 'utf8');
    const result = await service.uploadLocalMediaBytes(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
      buf,
    );
    res.status(200).json(success(result, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function uploadComplete(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const media = await service.completeMediaUpload(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
      req.body?.sha256Checksum,
    );
    res.status(200).json(success({ media }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function download(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const stream = req.query['stream'] === 'true';
    const result = await service.getMediaDownload(
      req.context.actor!,
      String(req.params['id'] ?? ''),
      {
        ip: req.ip,
        requestId: req.context.requestId,
        stream,
      },
    );

    if (result.mode === 'stream') {
      res.setHeader('Content-Type', result.mimeType);
      res.status(200).send(result.buffer);
      return;
    }

    res.status(200).json(success(result, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}
