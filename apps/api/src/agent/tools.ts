// The functions the model can call. Each one is a description plus an existing service.
import type { ChatCompletionFunctionTool } from 'openai/resources';
import { z } from 'zod';
import { HttpError } from '../errors.ts';
import * as input from '../schemas.ts';
import * as commissions from '../services/commissions.ts';
import * as leads from '../services/leads.ts';
import * as tickets from '../services/tickets.ts';

type Tool = {
  description: string;
  /** Shown to the user while the tool runs. */
  status: string;
  parameters: ChatCompletionFunctionTool['function']['parameters'];
  run: (agentId: number, args: unknown) => Promise<unknown>;
};

/** Ties a tool's input rules to its code, so `run` only ever sees valid arguments. */
function tool<S extends z.ZodObject>(
  description: string,
  status: string,
  schema: S,
  run: (agentId: number, args: z.output<S>) => Promise<unknown>,
): Tool {
  return {
    description,
    status,
    parameters: z.toJSONSchema(schema, { io: 'input' }),
    run: (agentId, args) => run(agentId, schema.parse(args)),
  };
}

const leadId = z.object({ leadId: input.id });

/** Lists in the chat are shorter than on the normal screens. */
const CARD_ROWS = 10;

const TOOLS: Record<string, Tool> = {
  create_lead: tool(
    'Register a new lead. Only call this once the user has given every detail.',
    'Registering the lead…',
    input.createLeadInput,
    leads.createLead,
  ),
  list_leads: tool(
    'List the leads who have not paid yet, newest first, 10 per page. kyc_pending means waiting for KYC. Search matches name, ward, county or phone.',
    'Fetching your leads…',
    input.listLeadsInput,
    (agentId, args) => leads.listLeads(agentId, args, CARD_ROWS),
  ),
  list_customers: tool(
    'List customers (leads who have paid), newest first, 10 per page.',
    'Fetching your customers…',
    input.listCustomersInput,
    (agentId, args) => leads.listCustomers(agentId, args, CARD_ROWS),
  ),
  get_lead: tool(
    'Get one lead or customer with their KYC status and payments.',
    'Opening the lead…',
    leadId,
    (agentId, args) => leads.getLead(agentId, args.leadId),
  ),
  submit_kyc: tool(
    'Submit KYC for a lead. The file ids come from photos the user uploaded. Never make them up.',
    'Submitting KYC…',
    leadId.extend(input.submitKycInput.shape),
    (agentId, { leadId, ...kyc }) => leads.submitKyc(agentId, leadId, kyc),
  ),
  get_commissions: tool(
    'Get commission totals between two dates (at most a year apart), per day, week or month. Pending is still waiting for approval. The rest is approved, which does not mean it has been paid out.',
    'Adding up your commissions…',
    input.commissionsInput,
    commissions.getCommissions,
  ),
  get_commission_detail: tool(
    'List the individual sales behind the commissions between two dates.',
    'Fetching the sales…',
    input.commissionDetailInput,
    commissions.getCommissionDetail,
  ),
  list_recent_items_for_dispute: tool(
    'List recent sales and payouts that can be disputed. Call this before raise_dispute to get the relatedId.',
    'Fetching recent sales and payouts…',
    z.object({}),
    tickets.listDisputeItems,
  ),
  raise_ticket: tool(
    'Raise a support ticket.',
    'Raising the ticket…',
    input.raiseTicketInput,
    tickets.raiseTicket,
  ),
  raise_dispute: tool(
    'Dispute a sale or payout, for example when a commission is missing or wrong.',
    'Raising the dispute…',
    input.raiseDisputeInput,
    tickets.raiseDispute,
  ),
  list_my_tickets: tool(
    'List the support tickets and disputes the user has raised.',
    'Fetching your tickets…',
    input.listTicketsInput,
    tickets.listTickets,
  ),
};

export const toolDefinitions: ChatCompletionFunctionTool[] = Object.entries(TOOLS).map(
  ([name, { description, parameters }]) => ({
    type: 'function',
    function: { name, description, parameters },
  }),
);

/** Tools that save something. Once one succeeds, the card that asked for it is finished. */
const WRITES = ['create_lead', 'submit_kyc', 'raise_ticket', 'raise_dispute'];

export const toolStatus = (name: string) => TOOLS[name]?.status ?? 'Working…';

/**
 * Runs a tool. The content is JSON for the model. Mistakes the model can fix or explain, such as an
 * invalid phone number, come back as { error }. Anything unexpected is thrown.
 */
export async function runTool(agentId: number, name: string, args: string) {
  const failed = (error: string) => ({ content: JSON.stringify({ error }), saved: false });
  try {
    const tool = TOOLS[name];
    if (!tool) throw new HttpError(404, `There is no tool called ${name}`);
    const result = await tool.run(agentId, JSON.parse(args || '{}'));
    return { content: JSON.stringify(result), saved: WRITES.includes(name) };
  } catch (error) {
    if (error instanceof z.ZodError) return failed(z.prettifyError(error));
    if (error instanceof HttpError || error instanceof SyntaxError) return failed(error.message);
    throw error;
  }
}
