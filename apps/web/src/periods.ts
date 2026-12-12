import type { CommissionBucket, GroupBy } from '@fieldmate/shared';

export type Range = { from: string; to: string };

/** Days are plain YYYY-MM-DD strings. The maths runs in UTC so no time zone can shift them. */
export function addDays(day: string, days: number) {
  return new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
}

/** The first day of the month that is `months` before the month of `day`. */
function monthStart(day: string, months: number) {
  const [year, month] = day.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, month - 1 - months, 1)).toISOString().slice(0, 10);
}

export const PERIODS: { label: string; groupBy: GroupBy; range: (today: string) => Range }[] = [
  {
    label: 'Last 7 days',
    groupBy: 'day',
    range: (today) => ({ from: addDays(today, -6), to: today }),
  },
  {
    label: 'Week by week',
    groupBy: 'week',
    range: (today) => ({ from: addDays(today, -27), to: today }),
  },
  {
    label: 'Month by month',
    groupBy: 'month',
    range: (today) => ({ from: monthStart(today, 3), to: today }),
  },
];

/** Picks the grouping that keeps a custom range to a readable number of bars. */
export function groupByFor({ from, to }: Range): GroupBy {
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
  if (days <= 7) return 'day';
  return days <= 42 ? 'week' : 'month';
}

// Keeps "28 Nov –" together, so narrow labels only wrap between the two dates.
const NBSP = '\u00a0';

/** "Mon 7", "1–7 Nov", "28 Nov – 4 Dec" or "Nov". */
export function bucketLabel({ start, end }: CommissionBucket, groupBy: GroupBy) {
  const part = (day: string, options: Intl.DateTimeFormatOptions) =>
    new Date(day)
      .toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' })
      .replaceAll(' ', NBSP);
  const dayMonth = { day: 'numeric', month: 'short' } as const;

  if (groupBy === 'month') return part(start, { month: 'short' });
  if (groupBy === 'day') return part(start, { weekday: 'short', day: 'numeric' });
  if (start === end) return part(start, dayMonth);
  return start.slice(0, 7) === end.slice(0, 7)
    ? `${Number(start.slice(8))}–${part(end, dayMonth)}`
    : `${part(start, dayMonth)}${NBSP}– ${part(end, dayMonth)}`;
}
