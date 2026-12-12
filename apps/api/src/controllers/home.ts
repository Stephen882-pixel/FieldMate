import type { Request, Response } from 'express';
import { getHomeSummary } from '../services/home.ts';

export async function summary(req: Request, res: Response) {
  res.json(await getHomeSummary(req.agentId));
}
