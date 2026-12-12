import { Op, type WhereOptions } from 'sequelize';
import type { z } from 'zod';
import { KycRecord, Lead, Payment, sequelize, Upload } from '../db/models.ts';
import { HttpError } from '../errors.ts';
import type {
  createLeadInput,
  listCustomersInput,
  listLeadsInput,
  submitKycInput,
} from '../schemas.ts';

export function createLead(agentId: number, input: z.infer<typeof createLeadInput>) {
  return Lead.create({ ...input, agentId });
}

/** Leads who have paid are customers, so they only show up here when asked for by status. */
export async function listLeads(
  agentId: number,
  { status, search, page }: z.infer<typeof listLeadsInput>,
  pageSize = 20,
) {
  const where: WhereOptions<Lead> = { agentId, status: status ?? { [Op.ne]: 'customer' } };
  if (search) {
    const match = { [Op.iLike]: `%${search}%` };
    Object.assign(where, {
      [Op.or]: [{ fullName: match }, { ward: match }, { county: match }, { phone: match }],
    });
  }
  const { rows, count } = await Lead.findAndCountAll({
    where,
    order: [
      ['createdAt', 'DESC'],
      ['id', 'DESC'],
    ],
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  return { items: rows, total: count, page, pageSize };
}

export function listCustomers(
  agentId: number,
  input: z.infer<typeof listCustomersInput>,
  pageSize?: number,
) {
  return listLeads(agentId, { ...input, status: 'customer' }, pageSize);
}

export async function getLead(agentId: number, leadId: number) {
  const lead = await Lead.findOne({ where: { id: leadId, agentId } });
  if (!lead) throw new HttpError(404, 'Lead not found');
  const [kyc, payments] = await Promise.all([
    // The ID number and photos stay out on purpose: no screen needs to show them again.
    KycRecord.findOne({ where: { leadId }, attributes: ['idType', 'status', 'verifiedAt'] }),
    Payment.findAll({ where: { leadId }, order: [['paidAt', 'DESC']] }),
  ]);
  return { ...lead.toJSON(), kyc, payments };
}

export async function submitKyc(
  agentId: number,
  leadId: number,
  input: z.infer<typeof submitKycInput>,
) {
  const fileIds = [...new Set([input.idFrontFileId, input.idBackFileId])];
  const ownFiles = await Upload.count({ where: { id: fileIds, agentId } });
  if (ownFiles !== fileIds.length) throw new HttpError(400, 'ID photo not found, upload it again');

  await sequelize.transaction(async (transaction) => {
    // Checking the status inside the UPDATE means two submits at once can't both succeed.
    const [updated] = await Lead.update(
      { status: 'kyc_done' },
      { where: { id: leadId, agentId, status: ['new', 'kyc_pending'] }, transaction },
    );
    if (updated) await KycRecord.create({ ...input, leadId }, { transaction });
    else {
      const exists = await Lead.count({ where: { id: leadId, agentId }, transaction });
      throw exists
        ? new HttpError(409, 'KYC is already done for this lead')
        : new HttpError(404, 'Lead not found');
    }
  });
  return getLead(agentId, leadId);
}
