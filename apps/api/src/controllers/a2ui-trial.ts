// A trial run of A2UI with a hard-coded card and no model. Read docs/A2UI-NOTES.md next to it.
// It goes away once the assistant sends real surfaces.
import { validatePayload } from '@a2ui/agent';
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1';
import { ActionMessageSchema, type AgentToRendererMessage } from '@a2ui/web_core/v1_0';
import { PRODUCTS } from '@fieldmate/shared';
import type { Request, Response } from 'express';
import { HttpError } from '../errors.ts';

const surfaceId = 'trial-lead';
const EMPTY_LEAD = { fullName: '', product: [PRODUCTS[0]] };

/** Opens a surface: which catalog it uses, its components, and its first data. */
const openForm: AgentToRendererMessage = {
  version: '1.0',
  createSurface: {
    surfaceId,
    catalogId: basicCatalog.id,
    // A flat list. Components point at each other by id, and "root" is drawn first.
    components: [
      { id: 'root', component: 'Card', child: 'form' },
      { id: 'form', component: 'Column', children: ['title', 'name', 'product', 'buttons'] },
      { id: 'title', component: 'Text', text: '### New lead' },
      {
        id: 'name',
        component: 'TextField',
        label: 'Full name',
        placeholder: 'e.g. Wanjiku Kamau',
        // A binding: the field shows this value, and typing writes back to it.
        value: { '@path': '/lead/fullName' },
      },
      {
        id: 'product',
        component: 'ChoicePicker',
        label: 'Interested in',
        variant: 'mutuallyExclusive',
        displayStyle: 'chips',
        options: [
          { label: 'Solar water pump', value: 'solar_water_pump' },
          { label: 'Water tank', value: 'water_tank' },
          { label: 'Drip irrigation kit', value: 'drip_irrigation_kit' },
        ],
        value: { '@path': '/lead/product' },
      },
      { id: 'buttons', component: 'Row', children: ['clear', 'register'] },
      {
        id: 'clear',
        component: 'Button',
        child: 'clear_label',
        action: { event: { name: 'clear' } },
      },
      { id: 'clear_label', component: 'Text', text: 'Clear' },
      {
        id: 'register',
        component: 'Button',
        variant: 'primary',
        child: 'register_label',
        // Runs in the browser: the button stays off until there is a name.
        '@checks': [
          { condition: { '@call': 'required', args: { value: { '@path': '/lead/fullName' } } } },
        ],
        // The context is filled in from the data model at the moment of the click.
        action: { event: { name: 'register_lead', context: { lead: { '@path': '/lead' } } } },
      },
      { id: 'register_label', component: 'Text', text: 'Register lead' },
    ],
    dataModel: { lead: EMPTY_LEAD },
  },
};

/** Answers a button press with the messages that change the surface. */
function answer(name: string, context: Record<string, unknown>): AgentToRendererMessage[] {
  if (name === 'clear') {
    // Only the data changes. The components stay as they are.
    return [{ version: '1.0', updateDataModel: { surfaceId, path: '/lead', value: EMPTY_LEAD } }];
  }
  if (name === 'register_lead') {
    const { fullName } = context.lead as typeof EMPTY_LEAD;
    // Sending a component with an id that exists replaces it, so the form becomes a receipt.
    return [
      {
        version: '1.0',
        updateComponents: {
          surfaceId,
          components: [
            { id: 'form', component: 'Column', children: ['title', 'receipt'] },
            { id: 'title', component: 'Text', text: '### Lead received' },
            { id: 'receipt', component: 'Text', text: { '@path': '/receipt' } },
          ],
        },
      },
      {
        version: '1.0',
        updateDataModel: {
          surfaceId,
          path: '/receipt',
          value: `The server got ${fullName}. Nothing was saved, this is only a trial.`,
        },
      },
    ];
  }
  throw new HttpError(400, `Unknown action ${name}`);
}

export function open(_req: Request, res: Response) {
  validatePayload([basicCatalog], [openForm]);
  res.json([openForm]);
}

export function act(req: Request, res: Response) {
  const message = ActionMessageSchema.safeParse(req.body);
  if (!message.success) throw new HttpError(400, 'Not an A2UI action');
  const { name, context } = message.data.action;
  res.json(answer(name, context));
}
