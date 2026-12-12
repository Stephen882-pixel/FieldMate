import type { Agent, HomeSummary } from '@fieldmate/shared';
import { useQuery } from '@tanstack/react-query';
import { CircleHelp, IdCard, TriangleAlert, UserPlus } from 'lucide-react';
import { Link, useOutletContext } from 'react-router';
import { get } from '../api.ts';
import type { Chat } from '../chat/useChat.ts';
import { QueryState } from '../components/QueryState.tsx';
import { initials, kes, relativeDay } from '../format.ts';

/** Each one opens the chat with this message already sent. */
const QUICK_ACTIONS = [
  { label: 'Register lead', message: 'Register a new lead', Icon: UserPlus },
  { label: 'Do KYC', message: 'Do KYC for a lead', Icon: IdCard },
  { label: 'Raise ticket', message: 'Raise a support ticket', Icon: CircleHelp },
  { label: 'Raise dispute', message: 'Raise a dispute', Icon: TriangleAlert },
];

export function Home({ agent }: { agent: Agent }) {
  const query = useQuery({ queryKey: ['home'], queryFn: () => get<HomeSummary>('/home') });
  return (
    <>
      <header className="row">
        <span className="avatar">{initials(agent.name)}</span>
        <div>
          <p className="muted">{greeting()}</p>
          <h1>{agent.name}</h1>
        </div>
      </header>
      {query.data ? <Summary summary={query.data} /> : <QueryState query={query} />}
    </>
  );
}

function Summary({ summary: { commission, counts, recentActivity } }: { summary: HomeSummary }) {
  return (
    <>
      <section className="hero">
        <p>Commission this month</p>
        <strong>{kes(commission.total)}</strong>
        <div className="row between">
          <span>
            {commission.salesCount} {commission.salesCount === 1 ? 'sale' : 'sales'} ·{' '}
            {commission.pendingCount} pending
          </span>
          <Link to="/earnings" className="hero-link">
            Breakdown
          </Link>
        </div>
      </section>

      <section className="tiles">
        <Link to="/leads" className="tile">
          <strong>{counts.leads}</strong>Leads
        </Link>
        <Link to="/leads?tab=customers" className="tile">
          <strong>{counts.customers}</strong>Customers
        </Link>
        <Link to="/leads?tab=kyc" className="tile tile-warning">
          <strong>{counts.kycPending}</strong>KYC pending
        </Link>
      </section>

      <QuickActions />

      <section className="stack">
        <h2>Recent activity</h2>
        <ul className="card list">
          {recentActivity.length === 0 && <li className="muted">Nothing yet</li>}
          {recentActivity.map((item) => (
            <li key={item.title + item.at} className="row between">
              <span>{item.title}</span>
              {item.amount ? (
                <span className="positive">+{kes(item.amount)}</span>
              ) : (
                <span className="muted">{relativeDay(item.at)}</span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function QuickActions() {
  const { ask } = useOutletContext<Chat>();
  return (
    <section className="stack">
      <h2>Quick actions</h2>
      <div className="actions">
        {QUICK_ACTIONS.map(({ label, message, Icon }) => (
          <button key={label} className="action" onClick={() => ask(message)}>
            <Icon size={20} aria-hidden />
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  return hour < 17 ? 'Good afternoon' : 'Good evening';
}
