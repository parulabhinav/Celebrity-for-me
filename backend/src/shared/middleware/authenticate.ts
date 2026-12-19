import type { NextFunction, Request, Response } from 'express';
import { pool } from '../../config/database.js';
import { AuthError, ErrorCodes } from '../errors/index.js';
import { verifyAccessToken } from '../security/jwt.js';

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authHeader = req.header('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AuthError('Missing or malformed Bearer token', ErrorCodes.AUTH_UNAUTHORIZED);
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new AuthError('Missing Bearer token', ErrorCodes.AUTH_UNAUTHORIZED);
    }

    const claims = verifyAccessToken(token);

    const sessionRes = await pool.query<{
      revoked_at: Date | null;
      expires_at: Date;
      account_status: string;
    }>(
      `SELECT s.revoked_at, s.expires_at, u.account_status
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = $1 AND s.user_id = $2`,
      [claims.sessionId, claims.userId],
    );

    const row = sessionRes.rows[0];
    if (!row || row.revoked_at !== null || row.expires_at.getTime() <= Date.now()) {
      throw new AuthError('Session has been revoked or expired', ErrorCodes.AUTH_UNAUTHORIZED);
    }

    if (row.account_status !== 'active') {
      throw new AuthError('User account is not active', ErrorCodes.AUTH_UNAUTHORIZED);
    }

    req.context.actor = {
      userId: claims.userId,
      sessionId: claims.sessionId,
      roles: claims.roles,
    };

    next();
  } catch (err) {
    next(err);
  }
}
