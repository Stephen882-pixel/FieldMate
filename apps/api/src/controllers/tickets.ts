import type { Request, Response } from 'express';
import { listTicketsInput, raiseDisputeInput, raiseTicketInput } from '../schemas.ts';
import * as tickets from '../services/tickets.ts';

export async function list(req: Request, res: Response) {
  res.json(await tickets.listTickets(req.agentId, listTicketsInput.parse(req.query)));
}

export async function raiseTicket(req: Request, res: Response) {
  res.status(201).json(await tickets.raiseTicket(req.agentId, raiseTicketInput.parse(req.body)));
}

export async function listDisputeItems(req: Request, res: Response) {
  res.json(await tickets.listDisputeItems(req.agentId));
}

export async function raiseDispute(req: Request, res: Response) {
  res.status(201).json(await tickets.raiseDispute(req.agentId, raiseDisputeInput.parse(req.body)));
}
