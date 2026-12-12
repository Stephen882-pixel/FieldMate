import type { UseQueryResult } from '@tanstack/react-query';

/** What to show while a query has no data yet: loading, offline, or an error with a retry. */
export function QueryState({
  query,
}: {
  query: Pick<UseQueryResult, 'error' | 'fetchStatus' | 'refetch'>;
}) {
  if (query.error) {
    return (
      <div className="card notice" role="alert">
        <p>{query.error.message}</p>
        <button className="button" onClick={() => query.refetch()}>
          Try again
        </button>
      </div>
    );
  }
  return (
    <p className="muted center" role="status">
      {query.fetchStatus === 'paused' ? 'This will load when you are back online.' : 'Loading…'}
    </p>
  );
}
