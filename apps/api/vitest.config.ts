import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: './test/global-setup.ts',
    fileParallelism: false, // The test files share one database.
    env: {
      DATABASE_URL: 'postgres://fieldmate:fieldmate@localhost:5437/fieldmate_test',
      JWT_SECRET: 'test-secret-that-is-at-least-32-characters',
      UPLOAD_DIR: './uploads/test',
      DEEPSEEK_API_KEY: 'test-key',
      DEEPSEEK_BASE_URL: 'http://localhost:4999',
    },
  },
});
