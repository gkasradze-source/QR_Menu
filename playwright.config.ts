import { defineConfig, devices } from '@playwright/test';

// e2e runs against the real Worker (wrangler dev) with a local D1/R2 seeded with Erdinger's menu.
export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: 'http://127.0.0.1:8787', trace: 'off', ...devices['Pixel 7'], locale: 'en-US' },
  webServer: {
    command: 'npm run e2e:server',
    url: 'http://127.0.0.1:8787/erdinger-batumi',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
