import type { NextFunction, Request, Response } from 'express';
import { AuthError, ForbiddenError } from '../errors/index.js';

export function requireRole(allowedRoles: readonly string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const actor = req.context.actor;
    if (!actor) {
      next(new AuthError('Authentication required'));
      return;
    }

    const hasRole = actor.roles.some((role) => allowedRoles.includes(role));
    if (!hasRole) {
      next(new ForbiddenError(`Required role: ${allowedRoles.join(' or ')}`));
      return;
    }

    next();
  };
}
