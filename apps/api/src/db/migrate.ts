import { SequelizeStorage, Umzug } from 'umzug';
import * as initial from './migrations/001-initial.ts';
import { sequelize } from './models.ts';

export const migrator = new Umzug({
  migrations: [{ name: '001-initial', ...initial }],
  context: sequelize,
  storage: new SequelizeStorage({ sequelize }),
  logger: undefined,
});

// `npm run db:migrate` runs `up`. Umzug's CLI also understands `down` and `pending`.
if (import.meta.main) {
  await migrator.runAsCLI();
  await sequelize.close();
}
