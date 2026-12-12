import type { Product, Status } from '@fieldmate/shared';

const TIME_ZONE = 'Africa/Nairobi';

export const PRODUCT_LABELS: Record<Product, string> = {
  solar_water_pump: 'Solar water pump',
  water_tank: 'Water tank',
  drip_irrigation_kit: 'Drip irrigation kit',
};

export const STATUS_LABELS: Record<Status, string> = {
  new: 'New',
  kyc_pending: 'KYC pending',
  kyc_done: 'KYC done',
  customer: 'Customer',
  open: 'Open',
  resolved: 'Resolved',
  pending: 'Pending',
  approved: 'Approved',
  paid: 'Paid',
};

export const number = (value: number) => value.toLocaleString('en-KE');
export const kes = (amount: number) => `KES ${number(amount)}`;

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

/** "18 Nov 2026", in Nairobi time. */
export const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: TIME_ZONE,
  });

/** "2026-11-18" for a moment in time, in Nairobi. */
export const dayOf = (moment: Date) => moment.toLocaleDateString('sv-SE', { timeZone: TIME_ZONE });

export function relativeDay(iso: string) {
  const days = Math.round(
    (Date.parse(dayOf(new Date())) - Date.parse(dayOf(new Date(iso)))) / 86_400_000,
  );
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return days < 7 ? `${days} days ago` : longDate(iso);
}
