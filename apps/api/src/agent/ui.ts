// How the model shows cards. See "How the model writes A2UI" in docs/A2UI-NOTES.md.
import {
  A2uiGenerator,
  CatalogConfig,
  ComponentPruningTransformer,
  ExpressFormatFactory,
  FunctionPruningTransformer,
} from '@a2ui/agent';
import type { SurfaceModel } from '@a2ui/web_core';
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1';

const COMPONENTS = [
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

/**
 * The part of the basic catalog the model may use. Images, media and links are left out because
 * they can send data to any address the model writes. A smaller catalog is a shorter prompt too.
 */
const catalog = new CatalogConfig(
  // The catalog's own examples use components we leave out, so ours replace them.
  basicCatalog.copyWith({ instructions: basicCatalog.instructions?.split('## Examples')[0] }),
  [
    new ComponentPruningTransformer(COMPONENTS),
    new FunctionPruningTransformer(
      [...basicCatalog.functions.keys()].filter((name) => name !== 'openUrl'),
    ),
  ],
);

/** Worked examples for the prompt. They teach the model more than rules do. */
export const examples = `A form:

<a2ui>
surface("lead-1")
$/lead = {fullName: "Grace Wambui", phone: "", ward: "", county: "", productInterest: []}
root = Card(Column([title, name, phone, ward, county, product, buttons]))
title = Text("### New lead")
name = TextField("Full name", $/lead/fullName)
phone = TextField("Phone", $/lead/phone, "07XX XXX XXX")
ward = TextField("Ward", $/lead/ward)
county = TextField("County", $/lead/county)
product = ChoicePicker("Interested in", "mutuallyExclusive", [{label: "Solar water pump", value: "solar_water_pump"}, {label: "Water tank", value: "water_tank"}, {label: "Drip irrigation kit", value: "drip_irrigation_kit"}], $/lead/productInterest, "chips")
buttons = Row([cancel, save], "end")
cancel = Button(Text("Cancel"), "default", Event("cancel"))
save = Button(Text("Register lead"), "primary", Event("register_lead", {lead: $/lead}), checks=[?required($/lead/fullName), ?required($/lead/phone), ?required($/lead/ward), ?required($/lead/county), ?required($/lead/productInterest)])
</a2ui>

The user then says "make it a water tank, her number is 0712345678". Only those values change:

<a2ui>
surface("lead-1", update=true)
$/lead/productInterest = ["water_tank"]
$/lead/phone = "0712345678"
</a2ui>

A list. Inside formatString, write row values as \${place} and not \${$place}:

<a2ui>
surface("leads-1")
$/leads = [{id: 7, name: "Grace Wambui", place: "Molo, Nakuru", status: "New"}]
root = Card(Column([title, list, more]))
title = Text("### Your leads")
list = List(_template($/leads, row))
row = Row([info, view], "spaceBetween", "center")
info = Column([Text($name), Text(formatString("\${place} · \${status}"), "caption")])
view = Button(Text("View"), "default", Event("view_lead", {leadId: $id}))
more = Button(Text("Show more"), "default", Event("show_more_leads", {page: 2}))
</a2ui>

A card whose buttons change what it shows. Everything that can change is in the data model, also the totals and dates:

<a2ui>
surface("commissions-1")
$/view = {period: "15 Nov to 12 Dec", total: "KES 9,000", pending: "KES 2,500 waiting for approval"}
$/rows = [{label: "15 to 21 Nov", amount: "KES 6,500"}, {label: "22 to 28 Nov", amount: "KES 2,500"}]
root = Card(Column([title, period, total, pending, list, periods]))
title = Text("### Your commissions")
period = Text($/view/period, "caption")
total = Text($/view/total)
pending = Text($/view/pending, "caption")
list = List(_template($/rows, row))
row = Row([Text($label), Text($amount)], "spaceBetween")
periods = Row([weeks, months], "start")
weeks = Button(Text("Last 4 weeks"), "default", Event("show_period", {period: "last 4 weeks"}))
months = Button(Text("This year"), "default", Event("show_period", {period: "this year"}))
</a2ui>

And the update after the user pressed "This year". It replaces all of it, so nothing old stays on screen:

<a2ui>
surface("commissions-1", update=true)
$/view = {period: "1 Jan to 12 Dec", total: "KES 31,000", pending: "KES 2,500 waiting for approval"}
$/rows = [{label: "October", amount: "KES 12,000"}, {label: "November", amount: "KES 19,000"}]
</a2ui>

A summary or receipt. Nothing on it changes, so write the text itself and no data model:

<a2ui>
surface("receipt-1")
root = Card(Column([title, name, details]))
title = Text("### Lead registered")
name = Text("Grace Wambui, +254 712 345 678")
details = Text("Molo, Nakuru · Water tank", "caption")
</a2ui>`;

/** Teaches the model the catalog (`promptSnippet`) and checks the cards it writes. */
export const ui = new A2uiGenerator([catalog], { [basicCatalog.id]: examples }).createProcessor(
  { '1.0': { supportedCatalogIds: [basicCatalog.id] } },
  // Send each component once, when it is complete, and not letter by letter.
  new ExpressFormatFactory({ progressiveKeys: [] }),
);

const INPUTS = ['TextField', 'CheckBox', 'ChoicePicker', 'DateTimeInput'];

/**
 * Finds mistakes that A2UI accepts but that leave the user with a broken card: inputs that can't be
 * submitted, and text that refers to missing data, which shows up as "Phone:" with no number.
 */
export function findMistake({ componentsModel, dataModel }: SurfaceModel) {
  const components = [...componentsModel.values];
  const has = (types: string[]) => components.some(({ type }) => types.includes(type));
  if (has(INPUTS) && !has(['Button'])) {
    return 'The card has inputs but no button, so you would never hear what the user chose.';
  }

  // The first item of each list. Paths without a leading slash are looked up in there.
  const rows = components
    .map(({ properties }) => properties.children?.path)
    .filter((path) => typeof path === 'string')
    .map((path) => dataModel.get(path)?.[0]);

  for (const { id, type, properties } of components) {
    if (type !== 'Text') continue;
    if (typeof properties.text === 'string' && properties.text.includes('${')) {
      return `The text "${id}" shows \${...} as it is. Only formatString fills in values.`;
    }
    for (const path of pathsIn(properties.text)) {
      const values = path.startsWith('/')
        ? [dataModel.get(path)]
        : rows.map((row) => (row && path ? row[path] : row));
      // An empty list has no row to look at, so there is nothing to complain about.
      const found = values.some(
        (value) => value === null || /string|number|boolean/.test(typeof value),
      );
      if (!found && !(rows.length > 0 && rows.every((row) => row === undefined))) {
        return `The text "${id}" uses \${${path}}, which is not a value in the data model. Outside a list row, write the full path, like \${/lead/name}, or simply write the text itself.`;
      }
    }
  }
  return undefined;
}

/** The data paths a text uses, directly or inside formatString. */
function pathsIn(text: unknown): string[] {
  const { '@path': path, args } = (text ?? {}) as { '@path'?: string; args?: { value?: unknown } };
  if (typeof path === 'string') return [path];
  if (typeof args?.value !== 'string') return [];
  return [...args.value.matchAll(/\$\{([^}()]*)\}/g)].map((match) => match[1]!.trim());
}
