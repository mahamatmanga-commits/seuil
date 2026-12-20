import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./', import.meta.url)) },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['lib/engine/**/*.ts'],
      reporter: ['text', 'html'],
      // Le moteur est le cœur du produit : 100 % ou la commande échoue.
      thresholds: { lines: 100, functions: 100, branches: 100, statements: 100 },
    },
  },
});
