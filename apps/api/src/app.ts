import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { config } from './config.ts';
import { HttpError } from './errors.ts';
import { handleErrors } from './middleware/errors.ts';
import { routes } from './routes.ts';

export const app = express();

app.use(
  pinoHttp({
    enabled: process.env.NODE_ENV !== 'test',
    redact: ['req.headers.authorization'],
  }),
);
app.use(helmet());
app.use(cors({ origin: config.WEB_ORIGIN }));
app.use(express.json());
app.use('/api', routes);
app.use(() => {
  throw new HttpError(404, 'Not found');
});
app.use(handleErrors);
