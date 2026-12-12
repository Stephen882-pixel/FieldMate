import type { CommissionSummary, Sale } from '@fieldmate/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { get } from '../api.ts';
import { BarChart } from '../components/BarChart.tsx';
import { QueryState } from '../components/QueryState.tsx';
import { dayOf, kes, longDate, PRODUCT_LABELS } from '../format.ts';
import { addDays, bucketLabel, groupByFor, PERIODS, type Range } from '../periods.ts';

const CUSTOM = PERIODS.length;

export function Earnings() {
  const today = dayOf(new Date());
  const [period, setPeriod] = useState(1);
  const [custom, setCustom] = useState<Range>({ from: addDays(today, -29), to: today });
  const [selected, setSelected] = useState<number | null>(null);

  const preset = PERIODS[period];
  const range = preset?.range(today) ?? custom;
  const groupBy = preset?.groupBy ?? groupByFor(custom);

  const query = useQuery({
    queryKey: ['commissions', range, groupBy],
    queryFn: () => get<CommissionSummary>('/commissions', { ...range, groupBy }),
    enabled: Boolean(range.from && range.to),
    placeholderData: keepPreviousData,
  });
  const summary = query.data;
  const bucket = selected === null ? undefined : summary?.buckets[selected];

  function changePeriod(next: number) {
    setPeriod(next);
    setSelected(null);
  }
  function changeCustom(change: Partial<Range>) {
    setCustom({ ...custom, ...change });
    setSelected(null);
  }

  return (
    <>
      <h1>Your commissions</h1>
      <div className="chips">
        {[...PERIODS.map(({ label }) => label), 'Custom range'].map((label, i) => (
          <button
            key={label}
            className="chip"
            aria-pressed={i === period}
            onClick={() => changePeriod(i)}
          >
            {label}
          </button>
        ))}
      </div>
      {period === CUSTOM && (
        <div className="row">
          <label className="field">
            From
            <input
              type="date"
              value={custom.from}
              max={custom.to}
              onChange={(event) => changeCustom({ from: event.target.value })}
            />
          </label>
          <label className="field">
            To
            <input
              type="date"
              value={custom.to}
              min={custom.from}
              onChange={(event) => changeCustom({ to: event.target.value })}
            />
          </label>
        </div>
      )}

      {!summary || query.error ? (
        <QueryState query={query} />
      ) : (
        <section className="card stack">
          <div className="row between">
            <div>
              <p className="muted">Total earned · by {summary.groupBy}</p>
              <strong className="total">{kes(summary.total)}</strong>
            </div>
            {summary.pending > 0 && (
              <span className="badge badge-kyc_pending">{kes(summary.pending)} pending</span>
            )}
          </div>
          <BarChart
            bars={summary.buckets.map((item) => ({
              label: bucketLabel(item, summary.groupBy),
              value: item.total,
            }))}
            selected={selected}
            onSelect={(i) => setSelected(i === selected ? null : i)}
          />
          {!bucket && <p className="muted">Tap a bar to see the sales behind it.</p>}
        </section>
      )}
      {summary && bucket && (
        <Sales
          title={`Sales, ${bucketLabel(bucket, summary.groupBy)}`}
          from={bucket.start}
          to={bucket.end}
        />
      )}
    </>
  );
}

function Sales({ title, from, to }: Range & { title: string }) {
  const query = useQuery({
    queryKey: ['commission-detail', from, to],
    queryFn: () => get<Sale[]>('/commissions/detail', { from, to }),
  });
  return (
    <section className="stack">
      <h2>{title}</h2>
      {!query.data ? (
        <QueryState query={query} />
      ) : (
        <ul className="card list">
          {query.data.length === 0 && <li className="muted">No sales in this period</li>}
          {query.data.map((sale) => (
            <li key={sale.id} className="row between">
              <span>
                <strong>{sale.customer}</strong>
                <span className="muted block">
                  {PRODUCT_LABELS[sale.product]} · {longDate(sale.earnedAt)}
                </span>
              </span>
              <span className="right">
                <strong>{kes(sale.commission)}</strong>
                <span className="muted block">{sale.status}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
