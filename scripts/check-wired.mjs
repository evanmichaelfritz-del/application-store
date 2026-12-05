#!/usr/bin/env node
/**
 * A scripts/check-* file that nothing runs goes stale.
 * npm test is the CI gate. The Vercel build names its own node scripts.
 * Every check file has to appear in one of those, directly or through npm run.
 *
 *   node scripts/check-wired.mjs
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const scripts = pkg.scripts ?? {};

function expand(name, seen = new Set()) {
  if (seen.has(name)) return '';
  seen.add(name);
  const body = scripts[name] ?? '';
  let text = body;
  for (const match of body.matchAll(/npm run ([^\s&|]+)/g)) {
    text += `\n${expand(match[1], seen)}`;
  }
  return text;
}

let covered = `${expand('test')}\n${expand('vercel-build')}\n${expand('export:web')}`;
covered += `\n${readFileSync(join(root, 'scripts/vercel-build.sh'), 'utf8')}`;

const checks = readdirSync(join(root, 'scripts')).filter((name) => /^check-.*\.(mjs|js|cjs)$/.test(name));
const missing = checks.filter((name) => !covered.includes(name));
if (missing.length) {
  for (const name of missing) {
    console.error(
      `${name} is not run by npm test or the Vercel build. Add it to the test script, or delete it.`,
    );
  }
  process.exit(1);
}
console.log(`wired checks: ${checks.length}`);
