import { QueryTypes } from 'sequelize';
import type { z } from 'zod';
import { TIME_ZONE } from '../config.ts';
import { sequelize } from '../db/models.ts';
import type { commissionDetailInput, commissionsInput } from '../schemas.ts';

type Bucket = { start: string; end: string; total: number; pending: number };

/**
 * Totals per day, week or month, including empty ones so charts have no gaps.
 * Weeks count from the start of the range (1-7, 8-14, ...). Months are calendar months.
 */
export async function getCommissions(
  agentId: number,
  { from, to, groupBy }: z.infer<typeof commissionsInput>,
) {
  const buckets = await sequelize.query<Bucket>(
    `WITH steps AS (
       SELECT step
       FROM generate_series(
         CASE WHEN :groupBy = 'month' THEN date_trunc('month', CAST(:from AS timestamp))
              ELSE CAST(:from AS timestamp) END,
         CAST(:to AS timestamp),
         CAST(:interval AS interval)
       ) AS step
     ), buckets AS (
       SELECT GREATEST(CAST(step AS date), CAST(:from AS date)) AS first_day,
              LEAST(CAST(step + CAST(:interval AS interval) AS date) - 1, CAST(:to AS date)) AS last_day
       FROM steps
     )
     SELECT CAST(first_day AS text) AS "start",
            CAST(last_day AS text) AS "end",
            CAST(COALESCE(SUM(amount), 0) AS int) AS total,
            CAST(COALESCE(SUM(amount) FILTER (WHERE status = 'pending'), 0) AS int) AS pending
     FROM buckets
     LEFT JOIN commissions
       ON agent_id = :agentId
      AND CAST(earned_at AT TIME ZONE :timeZone AS date) BETWEEN first_day AND last_day
     GROUP BY first_day, last_day
     ORDER BY first_day`,
    {
      type: QueryTypes.SELECT,
      replacements: {
        agentId,
        from,
        to,
        groupBy,
        interval: { day: '1 day', week: '7 days', month: '1 month' }[groupBy],
        timeZone: TIME_ZONE,
      },
    },
  );
  return {
    from,
    to,
    groupBy,
    total: buckets.reduce((sum, bucket) => sum + bucket.total, 0),
    pending: buckets.reduce((sum, bucket) => sum + bucket.pending, 0),
    buckets,
  };
}

type Sale = {
  id: number;
  customer: string;
  product: string;
  saleAmount: number;
  commission: number;
  status: 'pending' | 'approved' | 'paid';
  earnedAt: Date;
};

/** The sales behind one bar of the chart. */
export function getCommissionDetail(
  agentId: number,
  { from, to }: z.infer<typeof commissionDetailInput>,
) {
  return sequelize.query<Sale>(
    `SELECT c.id, l.full_name AS customer, l.product_interest AS product,
            p.amount AS "saleAmount", c.amount AS commission, c.status, c.earned_at AS "earnedAt"
     FROM commissions c
     JOIN payments p ON p.id = c.payment_id
     JOIN leads l ON l.id = p.lead_id
     WHERE c.agent_id = :agentId
       AND CAST(c.earned_at AT TIME ZONE :timeZone AS date) BETWEEN :from AND :to
     ORDER BY c.earned_at DESC`,
    { type: QueryTypes.SELECT, replacements: { agentId, from, to, timeZone: TIME_ZONE } },
  );
}
