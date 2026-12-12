import type { NextFunction, Request, Response } from 'express';
import { HttpError } from '../errors.ts';
import { verifyToken } from '../services/auth.ts';

declare module 'express-serve-static-core' {
  interface Request {
    /** The signed-in agent. Always taken from the token, never from the request body. */
    agentId: number;
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    req.agentId = verifyToken(req.headers.authorization?.replace(/^Bearer /, '') ?? '');
  } catch {
    throw new HttpError(401, 'Please log in');
  }
  next();
}
