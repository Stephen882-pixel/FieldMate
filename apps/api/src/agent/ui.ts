// How the model shows cards. See "How the model writes A2UI" in docs/A2UI-NOTES.md.
import { A2uiGenerator, CatalogConfig, ExpressFormatFactory } from '@a2ui/agent';
import type { ComponentApi, SurfaceModel } from '@a2ui/web_core';
import { CATALOG_ID, components, createCatalog } from '@fieldmate/catalog';
import { STATUSES } from '@fieldmate/shared';
import { examples } from './examples.ts';

/** Teaches the model the catalog (`promptSnippet`) and checks the cards it writes. */
export const ui = new A2uiGenerator([new CatalogConfig(createCatalog<ComponentApi>(components))], {
  [CATALOG_ID]: examples,
}).createProcessor(
  { '1.0': { supportedCatalogIds: [CATALOG_ID] } },
  // Send each component once, when it is complete, and not letter by letter.
  new ExpressFormatFactory({ progressiveKeys: [] }),
);

const INPUTS = ['TextField', 'CheckBox', 'ChoicePicker', 'DateTimeInput', 'PhotoCapture'];

type Bar = { label?: unknown; value?: unknown } | null;

/** The property that each component is there to show, and what it has to be. */
const SHOWS: Record<string, { key: string; needs: string; isFine: (value: unknown) => boolean }> = {
  Text: {
    key: 'text',
    needs: 'text or a number',
    isFine: (value) => value === null || ['string', 'number', 'boolean'].includes(typeof value),
  },
  MoneyText: {
    key: 'amount',
    needs: 'a plain number',
    isFine: (value) => typeof value === 'number',
  },
  StatusBadge: {
    key: 'status',
    needs: `one of ${STATUSES.join(', ')}`,
    isFine: (value) => STATUSES.some((status) => status === value),
  },
  BarChart: {
    key: 'bars',
    needs: 'a list of {label, value, start, end} with plain numbers as value',
    isFine: (value) =>
      Array.isArray(value) &&
      value.every((bar: Bar) => typeof bar?.label === 'string' && typeof bar.value === 'number'),
  },
};

/**
 * Finds mistakes that A2UI accepts but that leave the user with a broken or misleading card:
 * inputs that can't be submitted, values that are missing or of the wrong kind, and a total that
 * doesn't match its chart.
 */
export function findMistake({ componentsModel, dataModel }: SurfaceModel) {
  const all = [...componentsModel.values];
  const has = (types: string[]) => all.some(({ type }) => types.includes(type));
  if (has(INPUTS) && !has(['Button'])) {
    return 'The card has inputs but no button, so you would never hear what the user chose.';
  }

  // The first item of each list. Paths without a leading slash are looked up in there.
  const rows = all
    .map(({ properties }) => properties.children?.path)
    .filter((path) => typeof path === 'string')
    .map((path) => dataModel.get(path)?.[0]);
  // A list that is still empty has no row to look at, so there is nothing to complain about.
  const onlyEmptyLists = rows.length > 0 && rows.every((row) => row === undefined);

  for (const { id, type, properties } of all) {
    const shows = SHOWS[type];
    if (!shows) continue;
    const value: unknown = properties[shows.key];
    const paths = pathsIn(value);

    if (typeof value === 'string' && value.includes('${')) {
      return `The text "${id}" shows \${...} as it is. Only formatString fills in values.`;
    }
    if (paths.length === 0 && !isFunctionCall(value) && !shows.isFine(value)) {
      return `${type} "${id}" needs ${shows.needs}.`;
    }
    for (const path of paths) {
      const isInRow = !path.startsWith('/');
      if (isInRow && onlyEmptyLists) continue;
      const found = isInRow
        ? rows.map((row) => (row && path ? row[path] : row))
        : [dataModel.get(path)];
      if (!found.some(shows.isFine)) {
        return `${type} "${id}" uses the path ${path}, which is not ${shows.needs} in the data model. Outside a list row, write the full path, like $/lead/name.`;
      }
    }
  }
  return findWrongTotal({ componentsModel, dataModel });
}

/** The one thing about the numbers we can check without asking a tool: do they add up? */
function findWrongTotal({
  componentsModel,
  dataModel,
}: Pick<SurfaceModel, 'componentsModel' | 'dataModel'>) {
  const all = [...componentsModel.values];
  const read = (value: unknown) => {
    const [path] = pathsIn(value);
    return path ? dataModel.get(path) : value;
  };
  const charts = all.filter(({ type }) => type === 'BarChart');
  const totals = all.filter(
    ({ type, properties }) => type === 'MoneyText' && properties.size === 'large',
  );
  if (charts.length !== 1 || totals.length !== 1) return undefined;

  const bars = read(charts[0]!.properties.bars) as { value: number }[];
  const sum = bars.reduce((sum, bar) => sum + bar.value, 0);
  const total = read(totals[0]!.properties.amount);
  return sum === total
    ? undefined
    : `The large total is ${total}, but the bars add up to ${sum}. Both must come from the same tool result.`;
}

const isFunctionCall = (value: unknown) =>
  typeof value === 'object' && value !== null && '@call' in value;

/** The data paths a value uses, directly or inside formatString. */
function pathsIn(value: unknown): string[] {
  const { '@path': path, args } = (value ?? {}) as { '@path'?: string; args?: { value?: unknown } };
  if (typeof path === 'string') return [path];
  if (typeof args?.value !== 'string') return [];
  return [...args.value.matchAll(/\$\{([^}()]*)\}/g)].map((match) => match[1]!.trim());
}
