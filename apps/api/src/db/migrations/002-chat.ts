import type { Sequelize } from 'sequelize';

export async function up({ context: db }: { context: Sequelize }) {
  await db.query(`
    CREATE TABLE conversations (
      id         SERIAL PRIMARY KEY,
      agent_id   INTEGER NOT NULL REFERENCES agents,
      title      TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL
    );
    CREATE INDEX ON conversations (agent_id, updated_at);

    CREATE TABLE chat_events (
      id              SERIAL PRIMARY KEY,
      conversation_id INTEGER NOT NULL REFERENCES conversations,
      role            TEXT NOT NULL CHECK (role IN ('user', 'agent')),
      kind            TEXT NOT NULL CHECK (kind IN ('text', 'tool')),
      payload         JSONB NOT NULL,
      created_at      TIMESTAMPTZ NOT NULL
    );
    CREATE INDEX ON chat_events (conversation_id, id);
  `);
}

export async function down({ context: db }: { context: Sequelize }) {
  await db.query('DROP TABLE chat_events, conversations');
}
