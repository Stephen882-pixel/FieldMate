import type { Request, Response } from 'express';
import {
  createLeadInput,
  id,
  listCustomersInput,
  listLeadsInput,
  submitKycInput,
} from '../schemas.ts';
import * as leads from '../services/leads.ts';

export async function list(req: Request, res: Response) {
  res.json(await leads.listLeads(req.agentId, listLeadsInput.parse(req.query)));
}

export async function listCustomers(req: Request, res: Response) {
  res.json(await leads.listCustomers(req.agentId, listCustomersInput.parse(req.query)));
}

export async function get(req: Request, res: Response) {
  res.json(await leads.getLead(req.agentId, id.parse(req.params.id)));
}

export async function create(req: Request, res: Response) {
  res.status(201).json(await leads.createLead(req.agentId, createLeadInput.parse(req.body)));
}

export async function submitKyc(req: Request, res: Response) {
  const leadId = id.parse(req.params.id);
  res.status(201).json(await leads.submitKyc(req.agentId, leadId, submitKycInput.parse(req.body)));
}
