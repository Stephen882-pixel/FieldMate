import { z } from 'zod';

const env = z
  .object({
    DATABASE_URL: z.string().min(1),
    JWT_SECRET: z.string().min(32),
    WEB_ORIGIN: z.string().default('http://localhost:5173'),
    UPLOAD_DIR: z.string().default('./uploads'),
    PORT: z.coerce.number().default(4000),
  })
  .safeParse(process.env);

if (!env.success) {
  throw new Error(`Bad environment, check your .env file:\n${z.prettifyError(env.error)}`);
}

export const config = env.data;

/** Agents work in Kenya, so "today" and commission days follow Nairobi time. */
export const TIME_ZONE = 'Africa/Nairobi';
