import type { NextFunction, Request, Response } from 'express';
import { pool } from '../../config/database.js';
import { AuthError, ForbiddenError } from '../errors/index.js';

async function loadPermissionsForUser(userId: string): Promise<Set<string>> {
  const result = await pool.query<{ code: string }>(
    `SELECT DISTINCT p.code
     FROM user_roles ur
     JOIN role_permissions rp ON rp.role_id = ur.role_id
     JOIN permissions p ON p.id = rp.permission_id
     WHERE ur.user_id = $1`,
    [userId],
  );

  return new Set(result.rows.map((r) => r.code));
}

export function authorize(requiredPermissions: readonly string[]) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = req.context.actor;
      if (!actor) {
        throw new AuthError('Authentication required');
      }

      if (!actor.permissions) {
        actor.permissions = await loadPermissionsForUser(actor.userId);
      }

      const missing = requiredPermissions.filter((perm) => !actor.permissions!.has(perm));
      if (missing.length > 0) {
        throw new ForbiddenError(
          `Missing required permission(s): ${missing.join(', ')}`,
        );
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
