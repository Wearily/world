import { defineConfig } from 'vitest/config';

// Most tests generate a whole island (~1 s alone, several under load): 5 s per test is too tight.
export default defineConfig({
  test: { testTimeout: 60000 },
});
