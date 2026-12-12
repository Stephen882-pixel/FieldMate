import type { Request, Response } from 'express';
import { commissionDetailInput, commissionsInput } from '../schemas.ts';
import * as commissions from '../services/commissions.ts';

export async function summary(req: Request, res: Response) {
  res.json(await commissions.getCommissions(req.agentId, commissionsInput.parse(req.query)));
}

export async function detail(req: Request, res: Response) {
  res.json(
    await commissions.getCommissionDetail(req.agentId, commissionDetailInput.parse(req.query)),
  );
}
