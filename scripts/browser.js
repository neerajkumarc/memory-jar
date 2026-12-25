import { chromium } from 'playwright';
import fs from 'node:fs';

const CACHED = '/Users/neerajkumar/Library/Caches/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-mac-arm64/chrome-headless-shell';

/** Launch Chromium with software WebGL2 enabled (for screenshots / QA only). */
export async function launchBrowser() {
  const executablePath = fs.existsSync(CACHED) ? CACHED : undefined;
  return chromium.launch({
    executablePath,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--disable-dev-shm-usage',
    ],
  });
}
