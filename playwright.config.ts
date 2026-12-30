import { defineConfig } from '@playwright/test';
import path from 'node:path';

const url = 'http://127.0.0.1:4174/';
export default defineConfig({
  testDir: './tests', outputDir: './test-results', workers: 4, fullyParallel: true, reporter: [['line']], timeout: 15_000,
  webServer: { command: 'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4174 --strictPort', url, reuseExistingServer: false },
  use: {
    baseURL: url, actionTimeout: 5000, viewport: { width: 412, height: 800 }, isMobile: true, hasTouch: true, locale: 'ja-JP', timezoneId: 'Asia/Tokyo',
    trace: 'retain-on-failure',
    launchOptions: { args: ['--disable-breakpad', '--disable-crash-reporter', `--crash-dumps-dir=${path.resolve('.cache/crashes')}`] },
  },
});
