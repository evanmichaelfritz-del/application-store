#!/usr/bin/env node
/**
 * Install the pinned chrome-headless-shell and print its path for CI.
 * The build id and hash live in scripts/chrome-pin.mjs.
 *
 *   node scripts/install-pinned-chrome.mjs
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync } from 'node:fs';
import { Browser, computeExecutablePath, detectBrowserPlatform, install } from '@puppeteer/browsers';
import { CHROME_BUILD_ID, CHROME_LINUX_SHA256 } from './chrome-pin.mjs';

const cacheDir = 'node_modules/.cache/puppeteer';
const platform = detectBrowserPlatform();
if (!platform) {
  console.error('no browser platform');
  process.exit(1);
}
const executablePath = computeExecutablePath({
  browser: Browser.CHROMEHEADLESSSHELL,
  buildId: CHROME_BUILD_ID,
  cacheDir,
  platform,
});
if (!existsSync(executablePath)) {
  await install({
    browser: Browser.CHROMEHEADLESSSHELL,
    buildId: CHROME_BUILD_ID,
    cacheDir,
    platform,
    expectedHash: platform === 'linux' ? CHROME_LINUX_SHA256 : undefined,
  });
}
const version = spawnSync(executablePath, ['--version'], { encoding: 'utf8' });
const text = `${version.stdout || ''}${version.stderr || ''}`.trim();
console.log(`chrome-path ${executablePath}`);
console.log(`chrome-version ${text}`);
if (version.status !== 0 || !text.includes(CHROME_BUILD_ID)) {
  console.error('pinned chrome-headless-shell did not launch');
  process.exit(1);
}
if (process.env.GITHUB_OUTPUT) {
  appendFileSync(process.env.GITHUB_OUTPUT, `path=${executablePath}\n`);
}
