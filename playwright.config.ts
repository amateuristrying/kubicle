import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './e2e',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:3125', timezoneId: 'Asia/Kolkata' },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'mobile', use: { viewport: { width: 375, height: 812 } } },
  ],
  webServer: {
    command: 'CUBIKAL_TEST_DB=1 PORT=3125 node scripts/start-local.mjs',
    url: 'http://127.0.0.1:3125',
    reuseExistingServer: false,
  },
})
