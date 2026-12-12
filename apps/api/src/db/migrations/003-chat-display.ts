import type { Sequelize } from 'sequelize';

/** Replaces chat_events.kind with display: what the user saw for each message. */
export async function up({ context: db }: { context: Sequelize }) {
  await db.query(`
    ALTER TABLE chat_events ADD display JSONB NOT NULL DEFAULT '[]';
    UPDATE chat_events
      SET display = jsonb_build_array(jsonb_build_object('type', 'text', 'text', payload->'content'))
      WHERE kind = 'text';
    ALTER TABLE chat_events ALTER display DROP DEFAULT, DROP kind;
  `);
}

export async function down({ context: db }: { context: Sequelize }) {
  await db.query(`
    ALTER TABLE chat_events ADD kind TEXT NOT NULL DEFAULT 'tool' CHECK (kind IN ('text', 'tool'));
    UPDATE chat_events SET kind = 'text' WHERE display <> '[]';
    ALTER TABLE chat_events ALTER kind DROP DEFAULT, DROP display;
  `);
}
