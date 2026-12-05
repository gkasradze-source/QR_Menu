import { defineConfig, devices } from '@playwright/test';

// e2e runs against the real Worker (wrangler dev) with a local D1/R2 seeded with Erdinger's menu.
// Order matters: guest checks run on the untouched seed, then admin and import change the menu.
export default defineConfig({
  testDir: 'e2e',
  timeout: 45_000,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  globalSetup: './e2e/global-setup.ts',
  use: { baseURL: 'http://127.0.0.1:8787', trace: 'off', ...devices['Pixel 7'], locale: 'en-US' },
  projects: [
    { name: 'guest', testMatch: /guest\.spec\.ts/ },
    { name: 'login', testMatch: /auth\.setup\.ts/, dependencies: ['guest'] },
    { name: 'admin', testMatch: /(admin|import|features|front|words|platform)\.spec\.ts/, dependencies: ['login'], use: { ...devices['Pixel 7'], locale: 'en-US', storageState: 'e2e/.auth/owner.json' } },
  ],
  webServer: {
    command: 'npm run e2e:server',
    url: 'http://127.0.0.1:8787/', // the venue only exists after global setup seeds it
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
