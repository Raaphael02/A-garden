import { defineConfig } from 'vitest/config';

// Unit tests cover pure game logic only, so they run in Node without the
// React/Tailwind Vite plugins from vite.config.ts.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
