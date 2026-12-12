// Input rules for every operation. REST controllers use them now, agent tools will reuse them.
import { LEAD_STATUSES, PRODUCTS, TICKET_STATUSES } from '@fieldmate/shared';
import { z } from 'zod';
import { DISPUTE_ITEM_TYPES, ID_TYPES, TICKET_CATEGORIES } from './db/models.ts';
import { today } from './dates.ts';

const line = z.string().trim().min(1).max(120);
const paragraph = z.string().trim().min(1).max(2000);
const search = z.string().trim().max(120).optional();
const page = z.coerce.number().int().min(1).max(10_000).default(1);

/** Accepts 0712..., 254712... or +254 712..., and always stores +254712... */
const kenyanPhone = z
  .string()
  .transform((value) => value.replace(/[\s-]/g, '').replace(/^(\+?254|0)/, '+254'))
  .pipe(z.string().regex(/^\+254[17]\d{8}$/, 'Enter a Kenyan phone number, like +254 712 345 678'));

export const id = z.coerce.number().int().positive().max(2_147_483_647);

export const loginInput = z.object({ email: z.email().toLowerCase(), password: z.string().min(1) });

export const createLeadInput = z.object({
  fullName: line,
  phone: kenyanPhone,
  ward: line,
  county: line,
  productInterest: z.enum(PRODUCTS),
});

export const listLeadsInput = z.object({ status: z.enum(LEAD_STATUSES).optional(), search, page });
export const listCustomersInput = z.object({ search, page });

export const submitKycInput = z.object({
  idType: z.enum(ID_TYPES),
  idNumber: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{6,20}$/, 'Enter 6 to 20 letters or digits'),
  dateOfBirth: z.iso.date().refine((date) => date < today(), 'Must be in the past'),
  idFrontFileId: id,
  idBackFileId: id,
  consent: z.literal(true, 'The customer must agree to the ID check'),
});

export const commissionDetailInput = z
  .object({ from: z.iso.date(), to: z.iso.date() })
  .refine(({ from, to }) => from <= to, '"from" must not be after "to"')
  .refine(
    ({ from, to }) => Date.parse(to) - Date.parse(from) <= 366 * 24 * 60 * 60 * 1000,
    'The range can be at most one year',
  );

// safeExtend keeps the two range checks above.
export const commissionsInput = commissionDetailInput.safeExtend({
  groupBy: z.enum(['day', 'week', 'month']).default('week'),
});

export const raiseTicketInput = z.object({
  category: z.enum(TICKET_CATEGORIES),
  subject: line,
  description: paragraph,
});
export const raiseDisputeInput = z.object({
  relatedType: z.enum(DISPUTE_ITEM_TYPES),
  relatedId: id,
  description: paragraph,
});
export const listTicketsInput = z.object({ status: z.enum(TICKET_STATUSES).optional() });

const card = { surfaceId: z.string().min(1).max(200), data: z.unknown().optional() };

export const chatInput = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('text'),
    text: z.string().trim().min(1).max(4000),
    card: z.object(card).optional(),
  }),
  z.object({
    kind: z.literal('action'),
    name: z.string().min(1).max(200),
    context: z.record(z.string(), z.unknown()),
    ...card,
  }),
]);
