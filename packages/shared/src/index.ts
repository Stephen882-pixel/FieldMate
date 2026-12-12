// What the API sends over the wire. Dates are ISO strings, amounts are whole shillings.

export const PRODUCTS = ['solar_water_pump', 'water_tank', 'drip_irrigation_kit'] as const;
export const LEAD_STATUSES = ['new', 'kyc_pending', 'kyc_done', 'customer'] as const;

export type Product = (typeof PRODUCTS)[number];
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export type CommissionStatus = 'pending' | 'approved' | 'paid';
export type GroupBy = 'day' | 'week' | 'month';

export type Agent = { id: number; name: string; phone: string; email: string; region: string };
export type Session = { token: string; agent: Agent };

export type HomeSummary = {
  commission: { total: number; salesCount: number; pendingCount: number };
  counts: { leads: number; customers: number; kycPending: number };
  recentActivity: {
    type: 'lead' | 'payment' | 'ticket';
    title: string;
    amount: number | null;
    at: string;
  }[];
};

export type Lead = {
  id: number;
  fullName: string;
  phone: string;
  ward: string;
  county: string;
  productInterest: Product;
  status: LeadStatus;
  createdAt: string;
};
export type LeadPage = { items: Lead[]; total: number; page: number; pageSize: number };
export type LeadDetail = Lead & {
  kyc: { idType: string; status: 'submitted' | 'verified'; verifiedAt: string | null } | null;
  payments: { id: number; amount: number; method: string; paidAt: string }[];
};

export type CommissionBucket = { start: string; end: string; total: number; pending: number };
export type CommissionSummary = {
  from: string;
  to: string;
  groupBy: GroupBy;
  total: number;
  pending: number;
  buckets: CommissionBucket[];
};
export type Sale = {
  id: number;
  customer: string;
  product: Product;
  saleAmount: number;
  commission: number;
  status: CommissionStatus;
  earnedAt: string;
};

export type Ticket = {
  id: number;
  reference: string;
  type: 'ticket' | 'dispute';
  subject: string;
  description: string;
  status: 'open' | 'resolved';
  createdAt: string;
};

export type Conversation = { id: number; title: string; updatedAt: string };
export type ChatMessage = { id: number; role: 'user' | 'agent'; text: string };

/** What the chat endpoint streams back, one Server-Sent Event each. */
export type ChatStreamEvent =
  | { type: 'text-delta'; text: string }
  | { type: 'text-done' }
  | { type: 'tool-status'; text: string }
  | { type: 'error'; message: string }
  | { type: 'done' };
