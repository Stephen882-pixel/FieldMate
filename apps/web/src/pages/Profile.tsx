import type { Agent, Ticket } from '@fieldmate/shared';
import { useQuery } from '@tanstack/react-query';
import { get, logout } from '../api.ts';
import { QueryState } from '../components/QueryState.tsx';
import { initials, longDate } from '../format.ts';

export function Profile({ agent }: { agent: Agent }) {
  const query = useQuery({ queryKey: ['tickets'], queryFn: () => get<Ticket[]>('/tickets') });
  return (
    <>
      <header className="row">
        <span className="avatar">{initials(agent.name)}</span>
        <div>
          <h1>{agent.name}</h1>
          <p className="muted">{agent.region}</p>
        </div>
      </header>
      <dl className="card list">
        <div className="row between">
          <dt>Phone</dt>
          <dd>{agent.phone}</dd>
        </div>
        <div className="row between">
          <dt>Email</dt>
          <dd>{agent.email}</dd>
        </div>
      </dl>

      <section className="stack">
        <h2>Tickets and disputes</h2>
        {!query.data ? (
          <QueryState query={query} />
        ) : (
          <ul className="card list">
            {query.data.length === 0 && <li className="muted">Nothing raised yet</li>}
            {query.data.map((ticket) => (
              <li key={ticket.id} className="row between">
                <span>
                  <strong>{ticket.subject}</strong>
                  <span className="muted block">
                    {ticket.reference} · {longDate(ticket.createdAt)}
                  </span>
                </span>
                <span className={`badge badge-${ticket.status}`}>
                  {ticket.status === 'open' ? 'Open' : 'Resolved'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <button className="button" onClick={logout}>
        Log out
      </button>
    </>
  );
}
