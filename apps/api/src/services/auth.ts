import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { z } from 'zod';
import { config } from '../config.ts';
import { Agent } from '../db/models.ts';
import { HttpError } from '../errors.ts';
import type { loginInput } from '../schemas.ts';

export async function login({ email, password }: z.infer<typeof loginInput>) {
  const agent = await Agent.findOne({ where: { email } });
  if (!agent || !(await bcrypt.compare(password, agent.passwordHash))) {
    throw new HttpError(401, 'Wrong email or password');
  }
  const { id, name, phone, region } = agent;
  const token = jwt.sign({}, config.JWT_SECRET, { subject: String(id), expiresIn: '7d' });
  return { token, agent: { id, name, phone, email, region } };
}

/** Returns the agent id, or throws if the token is missing, forged or expired. */
export function verifyToken(token: string) {
  return Number(jwt.verify(token, config.JWT_SECRET, { algorithms: ['HS256'] }).sub);
}
