import { Op } from 'sequelize';
import { Lead, Payment, Ticket } from '../db/models.ts';
import { today } from '../dates.ts';
import { getCommissionDetail } from './commissions.ts';

const RECENT = 5;

export async function getHomeSummary(agentId: number) {
  const to = today();
  const [sales, leads, customers, kycPending, recentActivity] = await Promise.all([
    getCommissionDetail(agentId, { from: `${to.slice(0, 7)}-01`, to }),
    Lead.count({ where: { agentId, status: { [Op.ne]: 'customer' } } }),
    Lead.count({ where: { agentId, status: 'customer' } }),
    Lead.count({ where: { agentId, status: 'kyc_pending' } }),
    getRecentActivity(agentId),
  ]);
  return {
    commission: {
      total: sales.reduce((sum, sale) => sum + sale.commission, 0),
      salesCount: sales.length,
      pendingCount: sales.filter((sale) => sale.status === 'pending').length,
    },
    counts: { leads, customers, kycPending },
    recentActivity,
  };
}

/** The newest few leads, payments and tickets, merged into one list. */
async function getRecentActivity(agentId: number) {
  const [leads, payments, tickets] = await Promise.all([
    Lead.findAll({ where: { agentId }, order: [['createdAt', 'DESC']], limit: RECENT }),
    Payment.findAll({
      include: { model: Lead, as: 'lead', where: { agentId } },
      order: [['paidAt', 'DESC']],
      limit: RECENT,
    }),
    Ticket.findAll({ where: { agentId }, order: [['updatedAt', 'DESC']], limit: RECENT }),
  ]);
  return [
    ...leads.map((lead) => ({
      type: 'lead',
      title: `New lead: ${lead.fullName}`,
      amount: null,
      at: lead.createdAt,
    })),
    ...payments.map((payment) => ({
      type: 'payment',
      title: `${payment.lead!.fullName} paid`,
      amount: payment.amount,
      at: payment.paidAt,
    })),
    ...tickets.map((ticket) => ({
      type: 'ticket',
      title: `${ticket.type === 'ticket' ? 'Ticket' : 'Dispute'} ${ticket.reference} ${ticket.status === 'open' ? 'raised' : 'resolved'}`,
      amount: null,
      at: ticket.status === 'open' ? ticket.createdAt : ticket.updatedAt,
    })),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, RECENT);
}
