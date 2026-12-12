import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import * as a2uiTrial from './controllers/a2ui-trial.ts';
import * as auth from './controllers/auth.ts';
import * as chat from './controllers/chat.ts';
import * as commissions from './controllers/commissions.ts';
import * as home from './controllers/home.ts';
import * as leads from './controllers/leads.ts';
import * as tickets from './controllers/tickets.ts';
import * as uploads from './controllers/uploads.ts';
import { requireAuth } from './middleware/auth.ts';
import { uploadImage } from './middleware/upload.ts';

export const routes = Router();

routes.post('/auth/login', auth.login);

routes.use(requireAuth); // Everything below needs a signed-in agent.

routes.get('/home', home.summary);

routes.get('/leads', leads.list);
routes.post('/leads', leads.create);
routes.get('/leads/:id', leads.get);
routes.post('/leads/:id/kyc', leads.submitKyc);
routes.get('/customers', leads.listCustomers);

routes.get('/commissions', commissions.summary);
routes.get('/commissions/detail', commissions.detail);

routes.get('/tickets', tickets.list);
routes.post('/tickets', tickets.raiseTicket);
routes.get('/disputes/items', tickets.listDisputeItems);
routes.post('/disputes', tickets.raiseDispute);

routes.post('/uploads', uploadImage, uploads.create);

routes.get('/conversations', chat.list);
routes.post('/conversations', chat.create);
routes.get('/conversations/:id/messages', chat.history);

// Every message costs money, so each agent gets 20 a minute.
const chatLimit = rateLimit({
  windowMs: 60_000,
  limit: 20,
  keyGenerator: (req) => String(req.agentId),
  message: { error: 'Too many messages. Wait a minute and try again.' },
});
routes.post('/chat/:id/messages', chatLimit, chat.sendMessage);

routes.get('/a2ui-trial', a2uiTrial.open);
routes.post('/a2ui-trial', a2uiTrial.act);
