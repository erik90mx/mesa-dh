import { defineConfig } from 'vitest/config';
import { aliasVite } from './src/puertos/alias.mjs';
import { genera } from './tools/motor.mjs';

genera();

export default defineConfig({
  resolve: {
    alias: aliasVite(),
  },
  test: {
    environment: 'node',
    include: ['test/**/*.test.{ts,tsx}'],
    testTimeout: 10000,
  },
});
