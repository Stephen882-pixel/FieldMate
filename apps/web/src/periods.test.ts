import { expect, test } from 'vitest';
import { bucketLabel, groupByFor, PERIODS } from './periods.ts';

test('preset periods end today, also across a year boundary', () => {
  expect(PERIODS.map((period) => period.range('2026-01-05'))).toEqual([
    { from: '2025-12-30', to: '2026-01-05' },
    { from: '2025-12-09', to: '2026-01-05' },
    { from: '2025-10-01', to: '2026-01-05' },
  ]);
});

test('custom ranges pick a readable grouping', () => {
  expect(groupByFor({ from: '2026-11-01', to: '2026-11-07' })).toBe('day');
  expect(groupByFor({ from: '2026-11-01', to: '2026-11-30' })).toBe('week');
  expect(groupByFor({ from: '2026-01-01', to: '2026-11-30' })).toBe('month');
});

test('labels bars by day, week or month', () => {
  const label = (start: string, end: string, groupBy: 'week' | 'month') =>
    bucketLabel({ start, end, total: 0, pending: 0 }, groupBy).replaceAll('\u00a0', ' ');
  expect(label('2026-11-01', '2026-11-07', 'week')).toBe('1–7 Nov');
  expect(label('2026-11-28', '2026-12-04', 'week')).toBe('28 Nov – 4 Dec');
  expect(label('2026-11-30', '2026-11-30', 'week')).toBe('30 Nov');
  expect(label('2026-11-01', '2026-11-30', 'month')).toBe('Nov');
});
