import type { Sequelize } from 'sequelize';

const BASIC = 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json';
const OWN = 'https://fieldmate.example/catalogs/v1/catalog.json';

const swap = (db: Sequelize, from: string, to: string) =>
  db.query(
    'UPDATE chat_events SET display = CAST(replace(CAST(display AS text), :from, :to) AS jsonb)',
    { replacements: { from, to } },
  );

/** Saved cards name the basic catalog. Ours has the same components and more, so it fits them. */
export const up = ({ context: db }: { context: Sequelize }) => swap(db, BASIC, OWN);
export const down = ({ context: db }: { context: Sequelize }) => swap(db, OWN, BASIC);
