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
 *   node scripts/patch-metal-fx-dwell.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const esResume = `function Cs() {
  !x || x.pausedAtMs === null || (x.pausedMs += performance.now() - x.pausedAtMs, x.pausedAtMs = null, x.instances.size > 0 && Ae());
}`;

const esPatched = `function Cs() {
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

const cjsResume = 'function Nr(){!x||x.pausedAtMs===null||(x.pausedMs+=performance.now()-x.pausedAtMs,x.pausedAtMs=null,x.instances.size>0&&At())}';

const cjsPatched = 'function Nr(){if(!x||x.pausedAtMs===null)return;const span=performance.now()-x.pausedAtMs;x.pausedMs+=span;x.pausedAtMs=null;for(const entry of Gt.values()){const glow=entry.handles;if(!glow||glow.kind!=="pill")continue;if(glow.appearedAt>0)glow.appearedAt+=span;if(glow.lastTickMs>0)glow.lastTickMs+=span}if(x.instances.size>0)At()}';

const files = [
  {
    path: join(root, 'node_modules/metal-fx/dist/index.es.js'),
    from: esResume,
    to: esPatched,
  },
  {
    path: join(root, 'node_modules/metal-fx/dist/index.cjs'),
    from: cjsResume,
    to: cjsPatched,
  },
];

for (const file of files) {
  const text = readFileSync(file.path, 'utf8');
  if (text.includes(file.to)) {
    process.stdout.write(`already patched ${file.path}\n`);
    continue;
  }
  if (!text.includes(file.from)) {
    throw new Error(`metal-fx resume function not found in ${file.path}`);
  }
  if (text.split(file.from).length !== 2) {
    throw new Error(`metal-fx resume function was not unique in ${file.path}`);
  }
  writeFileSync(file.path, text.replace(file.from, file.to));
  process.stdout.write(`patched ${file.path}\n`);
}
