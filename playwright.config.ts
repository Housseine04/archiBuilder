import { defineConfig } from '@playwright/test'

const port = Number(process.env.PORT ?? 5180)

/** iPad Air 13 inch, an ordinary laptop and a phone. Chromium stands in for Safari: gestures, not speed, are tested here. */
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  workers: 2,
  use: {
    baseURL: `http://localhost:${port}`,
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  projects: [
    { name: 'ipad', use: { viewport: { width: 1366, height: 1024 }, hasTouch: true } },
    { name: 'laptop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
  ],
  webServer: { command: `npx vite --port ${port} --strictPort`, port, reuseExistingServer: true },
})
