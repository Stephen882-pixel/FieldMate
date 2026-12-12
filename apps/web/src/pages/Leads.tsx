import type { LeadPage } from '@fieldmate/shared';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { ChevronRight, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { get } from '../api.ts';
import { QueryState } from '../components/QueryState.tsx';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { initials } from '../format.ts';

const TABS = {
  leads: { label: 'Leads', path: '/leads', status: undefined },
  kyc: { label: 'KYC pending', path: '/leads', status: 'kyc_pending' },
  customers: { label: 'Customers', path: '/customers', status: undefined },
};
type Tab = keyof typeof TABS;

export function Leads() {
  // The tab and search live in the URL, so going back from a lead restores them.
  const [params, setParams] = useSearchParams();
  const tab = (Object.keys(TABS) as Tab[]).find((key) => key === params.get('tab')) ?? 'leads';
  const search = params.get('search') ?? '';
  const [draft, setDraft] = useState(search);

  function setParam(key: string, value: string) {
    setParams(
      (current) => {
        if (value) current.set(key, value);
        else current.delete(key);
        return current;
      },
      { replace: true },
    );
  }

  // Wait for a pause in typing before searching.
  useEffect(() => {
    const value = draft.trim();
    if (value === search) return;
    const timer = setTimeout(() => setParam('search', value), 300);
    return () => clearTimeout(timer);
  });

  const queries = {
    leads: useLeadPages('leads', search),
    kyc: useLeadPages('kyc', search),
    customers: useLeadPages('customers', search),
  };
  const query = queries[tab];
  const total = query.data?.pages[0]?.total ?? 0;
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <>
      <h1>Leads and customers</h1>
      <div className="segments">
        {(Object.keys(TABS) as Tab[]).map((key) => {
          const count = queries[key].data?.pages[0]?.total;
          return (
            <button key={key} aria-pressed={key === tab} onClick={() => setParam('tab', key)}>
              {TABS[key].label}
              {count !== undefined && ` (${count})`}
            </button>
          );
        })}
      </div>
      <div className="search">
        <Search size={18} aria-hidden />
        <input
          type="search"
          aria-label="Search by name, place or phone"
          placeholder="Search by name, place or phone"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
      </div>

      {!query.data ? (
        <QueryState query={query} />
      ) : (
        <ul className="card list">
          {items.length === 0 && <li className="muted">{search ? 'No matches' : 'Nobody yet'}</li>}
          {items.map((lead) => (
            <li key={lead.id}>
              <Link to={`/leads/${lead.id}`} className="row lead">
                <span className="avatar neutral">{initials(lead.fullName)}</span>
                <span className="grow">
                  <strong>{lead.fullName}</strong>
                  <span className="muted">
                    {lead.ward}, {lead.county}
                  </span>
                </span>
                <StatusBadge status={lead.status} />
                <ChevronRight size={18} className="muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {query.hasNextPage && (
        <button
          className="button"
          disabled={query.isFetchingNextPage}
          onClick={() => query.fetchNextPage()}
        >
          Show {total - items.length} more
        </button>
      )}
    </>
  );
}

function useLeadPages(tab: Tab, search: string) {
  const { path, status } = TABS[tab];
  return useInfiniteQuery({
    queryKey: ['leads', tab, search],
    queryFn: ({ pageParam }) => get<LeadPage>(path, { status, search, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: ({ page, pageSize, total }) =>
      page * pageSize < total ? page + 1 : undefined,
    placeholderData: keepPreviousData,
  });
}
