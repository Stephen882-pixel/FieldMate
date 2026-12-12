import { RendererState } from '@a2ui/agent';
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, expect, test } from 'vitest';
import { app } from '../src/app.ts';
import { sequelize } from '../src/db/models.ts';

const auth = `Bearer ${jwt.sign({}, process.env.JWT_SECRET!, { subject: '1' })}`;
const press = (name: string, context: object) =>
  request(app)
    .post('/api/a2ui-trial')
    .set('Authorization', auth)
    .send({
      version: '1.0',
      action: {
        name,
        context,
        surfaceId: 'trial-lead',
        sourceComponentId: 'button',
        timestamp: new Date().toISOString(),
      },
    });

afterAll(() => sequelize.close());

test('every message fits the catalog and the surface it changes', async () => {
  // Plays the part of the browser, and throws if it would reject a message.
  const browser = new RendererState([basicCatalog]);
  const formData = () => browser.getSurface('trial-lead')?.dataModel.get('/lead/fullName');

  const opened = await request(app).get('/api/a2ui-trial').set('Authorization', auth);
  browser.apply(opened.body);
  expect(formData()).toBe('');

  const lead = { fullName: 'Njeri Maina', product: ['water_tank'] };
  browser.apply((await press('register_lead', { lead })).body);
  expect(browser.getSurface('trial-lead')?.dataModel.get('/receipt')).toContain('Njeri Maina');

  browser.apply((await press('clear', {})).body);
  expect(formData()).toBe('');
});

test('rejects unknown actions and messages that are not actions', async () => {
  expect((await press('delete_everything', {})).status).toBe(400);
  const res = await request(app).post('/api/a2ui-trial').set('Authorization', auth).send({ a: 1 });
  expect(res.status).toBe(400);
});
