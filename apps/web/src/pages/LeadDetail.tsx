import type { LeadDetail as Lead } from '@fieldmate/shared';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, Phone } from 'lucide-react';
import { useNavigate, useParams } from 'react-router';
import { get } from '../api.ts';
import { QueryState } from '../components/QueryState.tsx';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { kes, longDate, PRODUCT_LABELS } from '../format.ts';

export function LeadDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const query = useQuery({ queryKey: ['lead', id], queryFn: () => get<Lead>(`/leads/${id}`) });
  return (
    <>
      <button className="back" onClick={() => navigate(-1)}>
        <ChevronLeft size={22} aria-hidden /> Back
      </button>
      {query.data ? <Details lead={query.data} /> : <QueryState query={query} />}
    </>
  );
}

function Details({ lead }: { lead: Lead }) {
  const kyc = { submitted: 'Submitted, being checked', verified: 'Verified' };
  return (
    <>
      <header className="row between">
        <h1>{lead.fullName}</h1>
        <StatusBadge status={lead.status} />
      </header>
      <a href={`tel:${lead.phone}`} className="button primary">
        <Phone size={18} aria-hidden /> Call {lead.phone}
      </a>
      <dl className="card list">
        <div className="row between">
          <dt>Location</dt>
          <dd>
            {lead.ward}, {lead.county}
          </dd>
        </div>
        <div className="row between">
          <dt>Interested in</dt>
          <dd>{PRODUCT_LABELS[lead.productInterest]}</dd>
        </div>
        <div className="row between">
          <dt>Registered</dt>
          <dd>{longDate(lead.createdAt)}</dd>
        </div>
        <div className="row between">
          <dt>KYC</dt>
          <dd>{lead.kyc ? kyc[lead.kyc.status] : 'Not done yet'}</dd>
        </div>
      </dl>
      {lead.payments.length > 0 && (
        <section className="stack">
          <h2>Payments</h2>
          <ul className="card list">
            {lead.payments.map((payment) => (
              <li key={payment.id} className="row between">
                <span>
                  {longDate(payment.paidAt)} <span className="muted">{payment.method}</span>
                </span>
                <strong>{kes(payment.amount)}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
