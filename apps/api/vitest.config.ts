import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: './test/global-setup.ts',
    env: {
      DATABASE_URL: 'postgres://fieldmate:fieldmate@localhost:5437/fieldmate_test',
      JWT_SECRET: 'test-secret-that-is-at-least-32-characters',
      UPLOAD_DIR: './uploads/test',
    },
  },
});
