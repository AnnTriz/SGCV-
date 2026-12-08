import { defineConfig } from 'vitest/config';

process.env.DB_FILE = ':memory:';

export default defineConfig({
  test: {
    environment: 'node',
  },
});
