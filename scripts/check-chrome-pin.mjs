#!/usr/bin/env node
/**
 * The headless Chrome revision is easy to copy into a second file and then
 * update in only one of them. It lives in scripts/chrome-pin.mjs.
 *
 *   node scripts/check-chrome-pin.mjs
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHROME_BUILD_ID, CHROME_LINUX_SHA256 } from './chrome-pin.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pinFile = join(root, 'scripts/chrome-pin.mjs');

function walk(dir, acc) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, acc);
    else acc.push(path);
  }
}

const files = [];
walk(join(root, 'scripts'), files);
walk(join(root, '.github'), files);
files.push(join(root, 'package.json'));

const hits = [];
for (const file of files) {
  if (file === pinFile) continue;
  const text = readFileSync(file, 'utf8');
  if (text.includes(CHROME_BUILD_ID) || text.includes(CHROME_LINUX_SHA256)) {
    hits.push(
      `${file.slice(root.length + 1)} repeats the Chrome pin. Import CHROME_BUILD_ID and CHROME_LINUX_SHA256 from scripts/chrome-pin.mjs.`,
    );
  }
}
const stall = readFileSync(join(root, 'scripts/check-open-bot-avatar-stall.mjs'), 'utf8');
if (!stall.includes("from './chrome-pin.mjs'")) {
  hits.push('scripts/check-open-bot-avatar-stall.mjs does not import scripts/chrome-pin.mjs.');
}
const workflow = readFileSync(join(root, '.github/workflows/test.yml'), 'utf8');
if (!workflow.includes('node scripts/install-pinned-chrome.mjs')) {
  hits.push('.github/workflows/test.yml does not run scripts/install-pinned-chrome.mjs.');
}
if (hits.length) {
  for (const line of hits) console.error(line);
  process.exit(1);
}
console.log('chrome pin: one copy');
