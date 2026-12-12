import type { Request, Response } from 'express';
import { loginInput } from '../schemas.ts';
import * as auth from '../services/auth.ts';

export async function login(req: Request, res: Response) {
  res.json(await auth.login(loginInput.parse(req.body)));
}
