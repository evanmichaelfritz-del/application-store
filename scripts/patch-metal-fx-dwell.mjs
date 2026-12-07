/**
 * metal-fx@2.0.11 measures glow relocation dwell with performance.now().
 * Pause stops the shared rAF and folds the gap into pausedMs for the shader,
 * and the glow tween clock (envClock) stalls because its frame delta is
 * clamped. appearedAt stays on the wall clock, so after a pause longer than
 * the remaining 1500 ms the next Play starts the relocation fade immediately.
 *
 * On resume, move the package-default pill glow's appearedAt and lastTickMs
 * forward by that same paused span. Circle glows (v2, playground) are not
 * shifted. The shader's pausedMs accounting is unchanged.
 *
 * Metro resolves the card's ESM import to dist/index.es.js. esbuild's browser
 * build reads the package "module" field, which is the same file. Nothing in
 * this repo loads dist/index.cjs, so that build is left as published.
 *
 *   node scripts/patch-metal-fx-dwell.mjs
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkgPath = join(root, 'node_modules/metal-fx/package.json');
const esPath = join(root, 'node_modules/metal-fx/dist/index.es.js');

if (!existsSync(pkgPath)) {
  console.error('metal-fx is not installed (node_modules/metal-fx/package.json is missing). Run npm install.');
  process.exit(1);
}

let version = '';
try {
  version = JSON.parse(readFileSync(pkgPath, 'utf8')).version ?? '';
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`metal-fx package.json could not be read: ${message}`);
  process.exit(1);
}
if (version !== '2.0.11') {
  console.error(`metal-fx dwell patch only applies to 2.0.11 (found ${version || 'no version'}).`);
  process.exit(1);
}

if (!existsSync(esPath)) {
  console.error('metal-fx is installed but dist/index.es.js is missing.');
  process.exit(1);
}

const pristine = `function Cs() {
  !x || x.pausedAtMs === null || (x.pausedMs += performance.now() - x.pausedAtMs, x.pausedAtMs = null, x.instances.size > 0 && Ae());
}`;

const patched = `function Cs() {
  if (!x || x.pausedAtMs === null) return;
  const span = performance.now() - x.pausedAtMs;
  x.pausedMs += span;
  x.pausedAtMs = null;
  for (const entry of ze.values()) {
    const glow = entry.handles;
    if (!glow || glow.kind !== "pill") continue;
    if (glow.appearedAt > 0) glow.appearedAt += span;
    // lastTickMs is the per-tick tween delta; without this shift a relocation paused mid-tween snaps to its end on Play.
    if (glow.lastTickMs > 0) glow.lastTickMs += span;
  }
  if (x.instances.size > 0) Ae();
}`;

const previous = `function Cs() {
  if (!x || x.pausedAtMs === null) return;
  const span = performance.now() - x.pausedAtMs;
  x.pausedMs += span;
  x.pausedAtMs = null;
  for (const entry of ze.values()) {
    const glow = entry.handles;
    if (!glow || glow.kind !== "pill") continue;
    if (glow.appearedAt > 0) glow.appearedAt += span;
    if (glow.lastTickMs > 0) glow.lastTickMs += span;
  }
  if (x.instances.size > 0) Ae();
}`;

let text;
try {
  text = readFileSync(esPath, 'utf8');
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`metal-fx dist/index.es.js could not be read: ${message}`);
  process.exit(1);
}

let next = text;
if (text.includes(patched)) {
  process.stdout.write(`already patched ${esPath}\n`);
} else if (text.includes(previous)) {
  next = text.replace(previous, patched);
} else if (text.includes(pristine)) {
  next = text.replace(pristine, patched);
} else {
  console.error('metal-fx resume function not found in dist/index.es.js. The dwell patch only matches metal-fx@2.0.11.');
  process.exit(1);
}

if (next !== text) {
  if (next.split(patched).length !== 2) {
    console.error('metal-fx resume function was not unique in dist/index.es.js.');
    process.exit(1);
  }
  writeFileSync(esPath, next);
  process.stdout.write(`patched ${esPath}\n`);
}
