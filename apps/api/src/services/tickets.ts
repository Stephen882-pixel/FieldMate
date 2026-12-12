import type { z } from 'zod';
import { Commission, Lead, Payment, Ticket } from '../db/models.ts';
import { HttpError } from '../errors.ts';
import type { listTicketsInput, raiseDisputeInput, raiseTicketInput } from '../schemas.ts';

const RECENT = 10;

export function listTickets(agentId: number, { status }: z.infer<typeof listTicketsInput>) {
  return Ticket.findAll({
    where: { agentId, ...(status && { status }) },
    order: [['createdAt', 'DESC']],
  });
}

export function raiseTicket(agentId: number, input: z.infer<typeof raiseTicketInput>) {
  return Ticket.create({ ...input, agentId, type: 'ticket' });
}

/** Recent sales (customer payments) and payouts (commissions already paid to the agent). */
export async function listDisputeItems(agentId: number) {
  const [sales, payouts] = await Promise.all([
    Payment.findAll({
      include: { model: Lead, as: 'lead', where: { agentId } },
      order: [['paidAt', 'DESC']],
      limit: RECENT,
    }),
    Commission.findAll({
      where: { agentId, status: 'paid' },
      include: { model: Payment, as: 'payment', include: [{ model: Lead, as: 'lead' }] },
      order: [['earnedAt', 'DESC']],
      limit: RECENT,
    }),
  ]);
  return [
    ...sales.map((sale) => ({
      relatedType: 'sale' as const,
      relatedId: sale.id,
      label: `Sale: ${sale.lead!.fullName}`,
      amount: sale.amount,
      date: sale.paidAt,
    })),
    ...payouts.map((payout) => ({
      relatedType: 'payout' as const,
      relatedId: payout.id,
      label: `Payout: ${payout.payment!.lead!.fullName}`,
      amount: payout.amount,
      date: payout.earnedAt,
    })),
  ];
}

export async function raiseDispute(
  agentId: number,
  { relatedType, relatedId, description }: z.infer<typeof raiseDisputeInput>,
) {
  // Look the item up through the agent, so nobody can dispute someone else's sale.
  const lead =
    relatedType === 'sale'
      ? (
          await Payment.findByPk(relatedId, {
            include: { model: Lead, as: 'lead', where: { agentId } },
          })
        )?.lead
      : (
          await Commission.findOne({
            where: { id: relatedId, agentId, status: 'paid' },
            include: { model: Payment, as: 'payment', include: [{ model: Lead, as: 'lead' }] },
          })
        )?.payment?.lead;
  if (!lead) throw new HttpError(404, `That ${relatedType} was not found`);

  return Ticket.create({
    agentId,
    type: 'dispute',
    category: relatedType,
    subject: `${relatedType === 'sale' ? 'Sale' : 'Payout'}: ${lead.fullName}`,
    relatedType,
    relatedId,
    description,
  });
}
