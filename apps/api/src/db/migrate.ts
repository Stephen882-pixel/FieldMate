import { SequelizeStorage, Umzug } from 'umzug';
import * as initial from './migrations/001-initial.ts';
import * as chat from './migrations/002-chat.ts';
import * as chatDisplay from './migrations/003-chat-display.ts';
import * as ownCatalog from './migrations/004-own-catalog.ts';
import { sequelize } from './models.ts';

export const migrator = new Umzug({
  migrations: [
    { name: '001-initial', ...initial },
    { name: '002-chat', ...chat },
    { name: '003-chat-display', ...chatDisplay },
    { name: '004-own-catalog', ...ownCatalog },
  ],
  context: sequelize,
  storage: new SequelizeStorage({ sequelize }),
  logger: undefined,
});

// `npm run db:migrate` runs `up`. Umzug's CLI also understands `down` and `pending`.
if (import.meta.main) {
  await migrator.runAsCLI();
  await sequelize.close();
}
