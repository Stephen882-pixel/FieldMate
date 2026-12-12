// The FieldMate catalog: every component the assistant may put on a card.
// The API teaches it to the model and checks cards against it. The web app draws it.
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1';
import type { ComponentApi } from '@a2ui/web_core';
import { CommonSchemas } from '@a2ui/web_core/v1_0';
import { STATUSES } from '@fieldmate/shared';
import { z } from 'zod';

const { DynamicString, DynamicNumber, DynamicValue, Action, Checkable } = CommonSchemas;

/**
 * Our own components. A schema is a contract and a lesson at once: the descriptions end up in the
 * model's instructions, and "Dynamic" means a value can also come from the data model.
 */
export const components = {
  MoneyText: {
    name: 'MoneyText',
    schema: z.object({
      amount: DynamicNumber.describe('Kenyan shillings as a plain number, like 18450.'),
      size: z.enum(['normal', 'large']).optional().describe('large is for the main total.'),
    }),
  },
  StatusBadge: {
    name: 'StatusBadge',
    schema: z.object({
      status: DynamicString.describe(
        `The status exactly as a tool returned it: ${STATUSES.join(', ')}.`,
      ),
    }),
  },
  BarChart: {
    name: 'BarChart',
    schema: z.object({
      bars: DynamicValue.describe(
        'Path to a list of {label, value, start, end}. value is a plain number. start and end are the dates of the bar.',
      ),
      selected: DynamicValue.optional().describe(
        'Path where the bar the user tapped is stored, so the action can use it.',
      ),
      action: Action.optional().describe('Runs when the user taps a bar.'),
    }),
  },
  PhotoCapture: {
    name: 'PhotoCapture',
    schema: z.object({
      label: DynamicString.describe('What to take a photo of, like "Front of ID".'),
      value: DynamicValue.describe(
        'Path where the id of the uploaded photo is stored. Start with null.',
      ),
      '@checks': Checkable.shape['@checks'],
    }),
  },
} satisfies Record<string, ComponentApi>;

export type CustomComponent = keyof typeof components;

/** Any id works as long as both sides use the same one. Change it when old cards would break. */
export const CATALOG_ID = 'https://fieldmate.example/catalogs/v1/catalog.json';

/**
 * Our components together with part of A2UI's basic catalog. Images, media and links are left out
 * because they can send data to any address the model writes.
 */
const BASIC_COMPONENTS = [
  'Text',
  'Icon',
  'Row',
  'Column',
  'List',
  'Card',
  'Tabs',
  'Divider',
  'Button',
  'TextField',
  'CheckBox',
  'ChoicePicker',
  'DateTimeInput',
];
const FUNCTIONS = [...basicCatalog.functions.keys()].filter((name) => name !== 'openUrl');

/**
 * Builds the catalog. The API passes `components` as they are. The web app passes the same ones
 * with a React component attached to each.
 */
export function createCatalog<T extends ComponentApi>(own: Record<CustomComponent, T>) {
  return basicCatalog.derive<T>({
    catalogId: CATALOG_ID,
    components: [...BASIC_COMPONENTS, ...Object.values<T>(own)],
    functions: FUNCTIONS,
    // The basic catalog's own examples use components we left out.
    instructions: basicCatalog.instructions?.split('## Examples')[0],
  });
}
