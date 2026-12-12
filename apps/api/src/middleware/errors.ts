import type { NextFunction, Request, Response } from 'express';
import { MulterError } from 'multer';
import { z } from 'zod';
import { HttpError } from '../errors.ts';

/** Every failed request answers with { error, fields? }, where fields maps a field to its problems. */
export function handleErrors(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof z.ZodError) {
    const { formErrors, fieldErrors } = z.flattenError(err);
    res.status(400).json({ error: formErrors[0] ?? 'Check the details', fields: fieldErrors });
    return;
  }
  if (err instanceof MulterError) {
    res.status(400).json({ error: err.message });
    return;
  }
  // HttpError, and Express's own errors such as malformed JSON, carry a status.
  const status = (err as { status?: number }).status ?? 500;
  if (status >= 500) req.log.error(err);
  const safe = err instanceof HttpError || status < 500;
  res.status(status).json({ error: safe ? (err as Error).message : 'Something went wrong' });
}
