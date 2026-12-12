import type { LeadStatus } from '@fieldmate/shared';
import { STATUS_LABELS } from '../format.ts';

export function StatusBadge({ status }: { status: LeadStatus }) {
  return <span className={`badge badge-${status}`}>{STATUS_LABELS[status]}</span>;
}
