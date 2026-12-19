import { randomUUID } from 'node:crypto';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { AuthError, ErrorCodes } from '../errors/index.js';

export interface AccessTokenPayload {
  sub: string;
  sid: string;
  roles: string[];
  jti: string;
}

export interface VerifiedAccessToken {
  userId: string;
  sessionId: string;
  roles: string[];
  jti: string;
}

export function signAccessToken(input: {
  userId: string;
  sessionId: string;
  roles: string[];
  expiresIn?: string | number;
}): string {
  const payload: AccessTokenPayload = {
    sub: input.userId,
    sid: input.sessionId,
    roles: input.roles,
    jti: randomUUID(),
  };

  const options: SignOptions = {
    algorithm: 'HS256',
    expiresIn: (input.expiresIn ?? env.JWT_ACCESS_TTL) as SignOptions['expiresIn'],
  };

  return jwt.sign(payload, env.JWT_ACCESS_SECRET, options);
}

export function verifyAccessToken(token: string): VerifiedAccessToken {
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'],
    });

    if (
      typeof decoded !== 'object' ||
      decoded === null ||
      typeof decoded.sub !== 'string' ||
      typeof decoded.sid !== 'string' ||
      !Array.isArray(decoded.roles) ||
      typeof decoded.jti !== 'string'
    ) {
      throw new AuthError('Invalid access token claims', ErrorCodes.AUTH_UNAUTHORIZED);
    }

    return {
      userId: decoded.sub,
      sessionId: decoded.sid,
      roles: decoded.roles.filter((r): r is string => typeof r === 'string'),
      jti: decoded.jti,
    };
  } catch (err) {
    if (err instanceof AuthError) {
      throw err;
    }
    if (err instanceof jwt.TokenExpiredError) {
      throw new AuthError('Access token expired', ErrorCodes.AUTH_TOKEN_EXPIRED);
    }
    throw new AuthError('Invalid access token', ErrorCodes.AUTH_UNAUTHORIZED);
  }
}
