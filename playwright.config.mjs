import { defineConfig } from '@playwright/test';
const port = Number(process.env.AUCTION_XI_TEST_PORT || 43121);
const baseURL = 'http://127.0.0.1:' + port;
export default defineConfig({
  testDir: './tests/browser',
  fullyParallel: false,
  workers: 1,
  use: { baseURL, trace: 'retain-on-failure' },
});
