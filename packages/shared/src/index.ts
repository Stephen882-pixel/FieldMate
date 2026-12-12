import type { AgentToRendererMessage } from '@a2ui/web_core/v1_0';

// What the API sends over the wire. Dates are ISO strings, amounts are whole shillings.

export const PRODUCTS = ['solar_water_pump', 'water_tank', 'drip_irrigation_kit'] as const;
export const LEAD_STATUSES = ['new', 'kyc_pending', 'kyc_done', 'customer'] as const;
export const TICKET_STATUSES = ['open', 'resolved'] as const;
export const COMMISSION_STATUSES = ['pending', 'approved', 'paid'] as const;

/** Every status that has a badge. */
export const STATUSES = [...LEAD_STATUSES, ...TICKET_STATUSES, ...COMMISSION_STATUSES] as const;

export type Product = (typeof PRODUCTS)[number];
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export type CommissionStatus = (typeof COMMISSION_STATUSES)[number];
export type Status = (typeof STATUSES)[number];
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
  status: TicketStatus;
  createdAt: string;
};

export type Conversation = { id: number; title: string; updatedAt: string };

/** Something the user saw in the chat. Cards are A2UI surfaces, built up by their messages. */
export type ChatPart =
  | { type: 'text'; text: string }
  | { type: 'a2ui'; message: AgentToRendererMessage }
  /** The card was submitted, so it is read-only from here on. */
  | { type: 'surface-done'; surfaceId: string };
export type ChatMessage = { id: number; role: 'user' | 'agent'; parts: ChatPart[] };

/** What the chat endpoint streams back, one Server-Sent Event each. */
export type ChatStreamEvent =
  | { type: 'text-delta'; text: string }
  | { type: 'text-done' }
  | Exclude<ChatPart, { type: 'text' }>
  | { type: 'tool-status'; text: string }
  | { type: 'error'; message: string }
  | { type: 'done' };

/** What the chat endpoint accepts: typed text, or a button pressed on a card. */
export type ChatInput =
  | { kind: 'text'; text: string; card?: CardData }
  | ({ kind: 'action'; name: string; context: Record<string, unknown> } & CardData);
/** A card, with what the user has filled in so far. */
export type CardData = { surfaceId: string; data?: unknown };
