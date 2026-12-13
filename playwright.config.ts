import { defineConfig, devices } from '@playwright/test';

// Smoke tests run against the production build, served by `vite preview`.
export default defineConfig({
  testDir: 'e2e',
  // Software-rendered maps plus the Lab's CPU-bound benchmarks make some tests slow under load.
  timeout: 90_000,
  fullyParallel: true,
  // Map tests render WebGL in software (SwiftShader), which is CPU-heavy;
  // more parallel browsers than this starve each other and time out.
  workers: 3,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      use: {
        ...devices['Desktop Chrome'],
        // Headless Chromium has no GPU; SwiftShader gives MapLibre a WebGL context.
        launchOptions: { args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] },
      },
    },
    {
      name: 'mobile',
      // Phone layouts are covered by the shortest-paths planner test and the
      // other pages; repeating every map module here only doubles the
      // software-WebGL load until browsers stall each other.
      grepInvert: /@map-heavy/,
      use: {
        ...devices['Pixel 7'],
        // Phone viewport and touch, but 1x pixels: at the device's 2.6x the
        // software-rendered maps take ~7x longer and the suite times out.
        deviceScaleFactor: 1,
        launchOptions: { args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] },
      },
    },
  ],
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
