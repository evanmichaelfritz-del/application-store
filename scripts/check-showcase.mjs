/**
 * Build every eligible showcase file and prove it is offline.
 * Reads the committed Copy. It does not rewrite those files.
 * Rebuild them with scripts/build-skia-showcase.mjs and scripts/build-glisse-document.mjs.
 *
 *   node scripts/check-showcase.mjs
 *   node scripts/check-showcase.mjs adam-sidebar-transitions
 */
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import puppeteer from 'puppeteer-core';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const PERMISSION = 'Permission is hereby granted, free of charge';
const AS_IS = 'THE SOFTWARE IS PROVIDED "AS IS"';
const cardSource = readFileSync(join(root, 'src/demos/glisse/card.web.tsx'), 'utf8');
const shippedLicense = readFileSync(join(root, 'src/demos/glisse/shippedLicense.ts'), 'utf8');
const sourceHits = [];
if (!cardSource.includes("import { SHIPPED_LICENSE } from './shippedLicense'")) {
  sourceHits.push('card.web.tsx does not import SHIPPED_LICENSE');
}
if (!cardSource.includes('retainShippedLicense(SHIPPED_LICENSE)')) {
  sourceHits.push('card.web.tsx does not call retainShippedLicense(SHIPPED_LICENSE)');
}
if (!shippedLicense.startsWith('/*!\n@license')) {
  sourceHits.push('shippedLicense.ts does not open with the licence comment');
}
if (!shippedLicense.includes(PERMISSION) || !shippedLicense.includes(AS_IS)) {
  sourceHits.push('shippedLicense.ts is missing the MIT phrases');
}
const obaCard = readFileSync(join(root, 'src/demos/open-bot-avatar/card.web.tsx'), 'utf8');
const obaLicense = readFileSync(join(root, 'src/demos/open-bot-avatar/shippedLicense.ts'), 'utf8');
const obaCopyright = 'Copyright (c) 2026 Dominik Scholz';
if (!obaCard.includes("import { SHIPPED_LICENSE } from './shippedLicense'")) {
  sourceHits.push('open-bot-avatar card.web.tsx does not import SHIPPED_LICENSE');
}
if (!obaCard.includes('retainShippedLicense(SHIPPED_LICENSE)')) {
  sourceHits.push('open-bot-avatar card.web.tsx does not call retainShippedLicense(SHIPPED_LICENSE)');
}
if (!obaLicense.startsWith('/*!\n@license')) {
  sourceHits.push('open-bot-avatar shippedLicense.ts does not open with the licence comment');
}
if (!obaLicense.includes(PERMISSION) || !obaLicense.includes(AS_IS) || !obaLicense.includes(obaCopyright)) {
  sourceHits.push('open-bot-avatar shippedLicense.ts is missing the MIT phrases');
}
if (sourceHits.length) {
  for (const line of sourceHits) console.error(line);
  process.exit(1);
}

const only = process.argv[2] ?? '';
const outdir = mkdtempSync(join(tmpdir(), 'store-showcases-'));

function stubTsx(source) {
  const names = new Set();
  for (const match of source.matchAll(/export\s+(?:async\s+)?function\s+([A-Za-z0-9_]+)/g)) names.add(match[1]);
  for (const match of source.matchAll(/export\s+(?:const|let|var|class)\s+([A-Za-z0-9_]+)/g)) names.add(match[1]);
  for (const match of source.matchAll(/export\s*\{([^}]+)\}/g)) {
    for (const part of match[1].split(',')) {
      const bits = part.trim().split(/\s+as\s+/);
      const name = (bits[1] ?? bits[0] ?? '').trim();
      if (/^[A-Za-z0-9_]+$/.test(name)) names.add(name);
    }
  }
  const lines = ['function __stub() { return null; }'];
  for (const name of names) lines.push(`export const ${name} = __stub;`);
  lines.push('export default __stub;');
  return lines.join('\n');
}

const outfile = join(outdir, 'showcase-generate.mjs');
await esbuild.build({
  entryPoints: [join(root, 'src/showcase/generate.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile,
  absWorkingDir: root,
  alias: { '@': root },
  logLevel: 'silent',
  plugins: [
    {
      name: 'showcase-check',
      setup(build) {
        build.onResolve({ filter: /^\.\/skia\// }, (args) => {
          if (args.importer.endsWith(`${join('src', 'catalog.ts')}`)) {
            return { path: args.path, namespace: 'showcase-empty' };
          }
          return null;
        });
        build.onLoad({ filter: /.*/, namespace: 'showcase-empty' }, () => ({
          contents: 'export function ensureCanvasKit() { return Promise.resolve(); }\nexport default {};\n',
          loader: 'js',
        }));
        build.onLoad({ filter: /\.tsx$/ }, (args) => ({
          contents: stubTsx(readFileSync(args.path, 'utf8')),
          loader: 'js',
        }));
        build.onLoad({ filter: /\.(html|md)$/ }, (args) => ({
          contents: `export default ${JSON.stringify(readFileSync(args.path, 'utf8'))};\n`,
          loader: 'js',
        }));
      },
    },
  ],
});

const loaded = await import(pathToFileURL(outfile).href);
const read = async (publicPath) => readFileSync(join(root, 'public', publicPath.replace(/^\//, '')));

function jsonAt(source, index) {
  if (source[index] !== '"') throw new Error('expected a JSON string');
  let i = index + 1;
  while (i < source.length) {
    if (source[i] === '\\') {
      i += 2;
      continue;
    }
    if (source[i] === '"') return JSON.parse(source.slice(index, i + 1));
    i += 1;
  }
  throw new Error('unterminated JSON string');
}

function embedded(html, name) {
  const marker = `var ${name} = `;
  const at = html.indexOf(marker);
  if (at < 0) throw new Error(`missing ${name}`);
  return jsonAt(html, at + marker.length);
}

function stripComments(source) {
  return source
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '');
}

const REQUEST_PATTERNS = [
  { label: 'script src', pattern: /<script\b[^>]*\bsrc\s*=/i },
  { label: '@import', pattern: /@import\b/i },
  { label: 'css url', pattern: /url\(\s*(['"])(?!data:|#|\$\{)(?!\1)/ },
  { label: 'fetch(', pattern: /\bfetch\s*\(/ },
  { label: 'worker', pattern: /new\s+Worker\s*\(\s*(['"])(?!blob:)/ },
  { label: 'xhr', pattern: /\bXMLHttpRequest\b/ },
  { label: 'dynamic import', pattern: /\bimport\s*\(\s*['"]/ },
  { label: 'websocket', pattern: /\bWebSocket\s*\(/ },
  { label: 'event source', pattern: /\bEventSource\s*\(/ },
  {
    label: 'attribute url',
    pattern: /\b(?:src|href|poster|srcset|action|formaction)\s*=\s*(['"])(?!data:|#|about:blank|javascript:)[^'"]*\1/i,
  },
  { label: 'root path', pattern: /(['"`])\/(?:media|img-fx|parity|fonts|prompts|downloads)\// },
  { label: 'protocol-relative', pattern: /(['"`])\/\/[A-Za-z]/ },
];

function requestHits(source) {
  const hits = [];
  // A font or wasm payload can spell url("…") by chance. That is not a request.
  const cssSource = source.replace(/data:[a-z0-9/+.-]+;base64,[A-Za-z0-9+/=]+/gi, 'data:');
  for (const check of REQUEST_PATTERNS) {
    const text = check.label === 'css url' ? cssSource : source;
    if (check.pattern.test(text)) hits.push(check.label);
    check.pattern.lastIndex = 0;
  }
  return hits;
}

function strayHttp(source) {
  const bare = stripComments(source)
    .replace(/https?:\/\/react\.dev\/errors\//g, '')
    .replace(/https?:\/\/www\.w3\.org\/[^\s'"<>)]*/g, '')
    .replace(/https?:\/\/www\.apache\.org\/licenses\/LICENSE-2\.0/g, '')
    .replace(/https?:\/\/(?:github\.com|openfontlicense\.org|scripts\.sil\.org)\S*/g, '');
  const found = bare.match(/https?:\/\/[^'"\s)<]+|\/\/[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g);
  return found ?? [];
}

function assertOffline(html, id) {
  const stage = embedded(html, 'STAGE');
  const code = embedded(html, 'CODE');
  const prompt = embedded(html, 'PROMPT');
  const shell = html
    .replace(JSON.stringify(stage).replace(/</g, '\\u003c'), '""')
    .replace(JSON.stringify(code).replace(/</g, '\\u003c'), '""')
    .replace(JSON.stringify(prompt).replace(/</g, '\\u003c'), '""');
  const credit = shell.match(/<p class="credit">([\s\S]*?)<\/p>/);
  const shellBody = credit ? shell.replace(credit[0], '') : shell;
  const hits = [...requestHits(shellBody), ...requestHits(stage).map((label) => `stage ${label}`)];
  const http = [...strayHttp(shellBody).map((url) => `shell ${url}`), ...strayHttp(stage).map((url) => `stage ${url}`)];
  if (!html.includes('data:font/woff2;base64,')) hits.push('missing Inter');
  if (html.includes('data:font/woff2')) {
    if (!html.includes('The Inter Project Authors')) hits.push('missing Inter licence notice');
    if (!html.includes('PERMISSION AND CONDITIONS')) hits.push('missing Inter licence conditions');
  }
  if (id === 'yogesh-thinking-orbs' || id === 'yogesh-orb-creator') {
    if (!html.includes('The Geist Project Authors')) hits.push('missing Geist licence notice');
    const conditions = html.split('PERMISSION AND CONDITIONS').length - 1;
    if (conditions < 2) hits.push(`Geist OFL conditions ${conditions}`);
    if (!html.includes('Copyright (c) 2011 Google Inc.')) hits.push('missing CanvasKit licence');
    if (!html.includes('Neither the name of Google Inc.')) hits.push('missing CanvasKit BSD terms');
  }
  if (id === 'glisse') {
    const licenseFile = readFileSync(join(root, 'src/demos/glisse/vendor/LICENSE'), 'utf8').replace(/\r\n/g, '\n').trim();
    const script = readFileSync(join(root, 'public/parity/glisse.js'), 'utf8');
    const permission = 'Permission is hereby granted, free of charge';
    const asIs = 'THE SOFTWARE IS PROVIDED "AS IS"';
    if (!licenseFile.includes(permission) || !licenseFile.includes(asIs)) {
      hits.push('vendor LICENSE lost the MIT grant');
    }
    for (const [label, text] of [
      ['glisse.html', code],
      ['glisse.js', script],
    ]) {
      if (!text.includes(permission) || !text.includes(asIs) || !text.includes(licenseFile)) {
        hits.push(`${label} is missing the MIT licence`);
      }
    }
  }
  if (id === 'open-bot-avatar') {
    const licenseFile = readFileSync(join(root, 'src/demos/open-bot-avatar/vendor/LICENSE'), 'utf8')
      .replace(/\r\n/g, '\n')
      .trim();
    const script = readFileSync(join(root, 'public/parity/open-bot-avatar.js'), 'utf8');
    const phrases = [PERMISSION, AS_IS, 'Copyright (c) 2026 Dominik Scholz'];
    const pin = '646793af2c86604539e02faa344e9793ab2aefe8';
    const escapedLicense = licenseFile.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
    const copiesOf = (text) => {
      const count = (block) => {
        let n = 0;
        let at = 0;
        while (true) {
          const next = text.indexOf(block, at);
          if (next < 0) return n;
          n += 1;
          at = next + block.length;
        }
      };
      return count(licenseFile) + count(escapedLicense);
    };
    for (const phrase of phrases) {
      if (!licenseFile.includes(phrase)) hits.push(`vendor LICENSE lost ${phrase}`);
    }
    for (const [label, text] of [
      ['open-bot-avatar.html', code],
      ['open-bot-avatar.js', script],
      ['open-bot-avatar prompt', prompt],
    ]) {
      const copies = copiesOf(text);
      if (copies !== 1) hits.push(`${label} has ${copies} MIT licence blocks`);
      if (!text.includes(pin)) hits.push(`${label} is missing ${pin}`);
    }
  }
  if (!html.includes('prefers-reduced-motion')) hits.push('missing reduced motion');
  hits.push(...assertFonts(html));
  hits.push(...assertBakedStage(html, id));
  return { hits, http, code, prompt };
}

function assertFonts(html) {
  const hits = [];
  if (/src:\s*var\(/.test(html)) hits.push('font src uses var()');
  if (html.includes('--inter-')) hits.push('font custom property');
  for (const weight of ['400', '500', '600']) {
    const re = new RegExp(
      `font-family:\\s*Inter;\\s*font-style:\\s*normal;\\s*font-weight:\\s*${weight};[\\s\\S]*?src:\\s*url\\("data:font/woff2;base64,([^"]+)"\\)`,
      'g',
    );
    const found = [...html.matchAll(re)];
    if (found.length !== 1) {
      hits.push(`Inter ${weight} literal src count ${found.length}`);
      continue;
    }
    const copies = html.split(found[0][1]).length - 1;
    if (copies !== 1) hits.push(`Inter ${weight} data copied ${copies} times`);
  }
  return hits;
}

function assertBakedStage(html, id) {
  const aspect = html.match(/data-stage-aspect="([^"]+)"/);
  if (id === 'arc-charge') {
    return aspect?.[1] === '16 / 9' ? [] : ['arc stage is not 16 / 9'];
  }
  if (id === 'spacing-tuner') {
    return aspect?.[1] === '4 / 3' ? [] : ['spacing tuner stage is not 4 / 3'];
  }
  const floor = Number(html.match(/data-stage-floor="(\d+)"/)?.[1] ?? 0);
  const expected = loaded.stageFloor(id);
  return floor === expected ? [] : [`baked stage ${floor} != ${expected}`];
}

const COLD_OPENS = {
  'image-generation-loader': 10,
  'adam-sidebar-transitions': 10,
  'spacing-tuner': 10,
  'arc-charge': 10,
  'preview-tools': 10,
  'orb-thinking': 10,
};

function expectedStage(id, width, height) {
  if (id === 'arc-charge') return Math.abs(height - Math.round((width * 9) / 16)) <= 2;
  if (id === 'spacing-tuner') return Math.abs(height - Math.round((width * 3) / 4)) <= 2;
  return Math.abs(height - loaded.stageFloor(id)) <= 2;
}

const ids = loaded.showcaseIds().filter((id) => !only || id === only);
if (ids.length === 0) throw new Error(`No showcase for ${only}`);

const rows = [];
const problems = [];
for (const id of ids) {
  const html = await loaded.generateShowcase(id, read);
  const [code, prompt] = await Promise.all([loaded.showcaseCode(id, read), loaded.showcasePrompt(id, read)]);
  const offline = assertOffline(html, id);
  if (offline.code !== code) problems.push(`${id}: embedded Copy code is not the card copy`);
  if (offline.prompt !== prompt) problems.push(`${id}: embedded Copy prompt is not the card prompt`);
  for (const hit of offline.hits) problems.push(`${id}: ${hit}`);
  for (const url of offline.http) problems.push(`${id}: network url ${url}`);
  const file = join(outdir, `${id}-showcase.html`);
  writeFileSync(file, html);
  rows.push({ id, bytes: Buffer.byteLength(html), file, code, prompt });
}

if (!only) {
  const declaredOver = [...loaded.SHOWCASE_OVER_LIMIT].sort();
  const measuredOver = rows
    .filter((row) => row.bytes > loaded.SHOWCASE_FILE_LIMIT)
    .map((row) => row.id)
    .sort();
  if (declaredOver.join('\n') !== measuredOver.join('\n')) {
    problems.push(`over-limit set [${declaredOver.join(', ')}] != measured [${measuredOver.join(', ')}]`);
  }
}

const chrome =
  process.env.CHROME_PATH ||
  ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((path) => existsSync(path));
if (!chrome) {
  console.warn('check-showcase: Chrome is missing, skipping the browser phase');
}

const browser = chrome
  ? await puppeteer.launch({
      executablePath: chrome,
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
    })
  : null;

async function openFile(page, file) {
  const hits = [];
  const errors = [];
  const onRequest = (request) => {
    const url = request.url();
    if (url.startsWith('file:') || url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('about:')) {
      request.continue().catch(() => undefined);
      return;
    }
    hits.push(url);
    request.abort().catch(() => undefined);
  };
  const onConsole = (message) => {
    if (message.type() === 'error') errors.push(message.text());
  };
  const onPage = (error) => errors.push(error.message);
  page.on('request', onRequest);
  page.on('console', onConsole);
  page.on('pageerror', onPage);
  await page.setRequestInterception(true);
  await page.goto(pathToFileURL(file).href, { waitUntil: 'load', timeout: 60000 });
  return {
    hits,
    errors,
    stop() {
      page.off('request', onRequest);
      page.off('console', onConsole);
      page.off('pageerror', onPage);
    },
  };
}

const STAGE_FRAME_BUDGET_MS = 20000;

async function attachedStageFrame(page) {
  const handle = await page.$('#stage');
  if (handle) {
    const direct = await handle.contentFrame();
    if (direct) return direct;
  }
  for (const candidate of page.frames()) {
    if (candidate === page.mainFrame()) continue;
    const owner = await candidate.frameElement().catch(() => null);
    if (!owner) continue;
    const isStage = await owner.evaluate((el) => el.id === 'stage').catch(() => false);
    if (isStage) return candidate;
  }
  return null;
}

async function stageFrame(page) {
  await page.waitForSelector('#stage', { timeout: STAGE_FRAME_BUDGET_MS });
  // The stage iframe is sandboxed. contentFrame() often stays null for a
  // moment after srcdoc is assigned, and on a busy runner that moment is
  // longer than a short poll. Wait out the budget, then fail. A frame that
  // never attaches still fails.
  const deadline = Date.now() + STAGE_FRAME_BUDGET_MS;
  while (Date.now() < deadline) {
    const frame = await attachedStageFrame(page);
    if (frame) {
      try {
        const remaining = Math.max(200, deadline - Date.now());
        await frame.waitForSelector('body', { timeout: Math.min(2000, remaining) });
        return frame;
      } catch {
        /* srcdoc is still attaching */
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('stage frame missing');
}

async function exercise(page) {
  const stage = await stageFrame(page);
  const inner = await stage.evaluate(() => {
    const reset = document.querySelector('[data-testid="sidebar-reset"]');
    if (reset) {
      const startedDisabled = reset.disabled === true;
      document.querySelector('[data-testid="mode-cascade"]').click();
      const enabled = reset.disabled === false;
      document.querySelector('[data-testid="mode-ease"]').click();
      const restored = reset.disabled === true;
      const play = document.querySelector('[data-testid="sidebar-play"]');
      play.click();
      return { kind: 'sidebar', startedDisabled, enabled, restored, play: play.getAttribute('aria-pressed') };
    }
    const video = document.querySelector('video');
    if (video && video.getAttribute('src')?.startsWith('data:video/')) {
      return { kind: 'video', src: true, paused: video.paused };
    }
    const range = document.querySelector('input[type="range"]');
    if (range && !range.disabled) {
      const before = range.value;
      const half = String((Number(range.min) + Number(range.max)) / 2);
      range.value = before === half ? String(Number(range.min)) : half;
      range.dispatchEvent(new Event('input', { bubbles: true }));
      range.dispatchEvent(new Event('change', { bubbles: true }));
      return { kind: 'range', moved: range.value !== before };
    }
    const control = [...document.querySelectorAll('button, [role="button"], [tabindex="0"]')].find(
      (node) => !node.disabled,
    );
    if (control) {
      const before = control.className;
      control.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      control.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
      return { kind: 'control', name: control.id || control.textContent, changed: control.className !== before };
    }
    return { kind: 'visual' };
  });
  if (inner.kind !== 'visual') return inner;
  const replay = await page.$('#stage-reset');
  if (replay) {
    await replay.click();
    const label = await page.$eval('#stage-reset', (node) => node.textContent);
    return { kind: 'replay', label };
  }
  return inner;
}

async function copiedFrom(frame, selector) {
  return frame.evaluate((sel) => {
    const button = document.querySelector(sel);
    let copied = '';
    let written = '';
    const onCopy = () => {
      const field = document.querySelector('textarea');
      if (field && field.value) copied = field.value;
    };
    document.addEventListener('copy', onCopy);
    const clipboard = navigator.clipboard;
    const realWrite = clipboard && clipboard.writeText ? clipboard.writeText.bind(clipboard) : null;
    if (clipboard && realWrite) {
      clipboard.writeText = (text) => {
        written = String(text);
        return realWrite(text);
      };
    }
    button.click();
    return new Promise((resolve) => {
      window.setTimeout(() => {
        document.removeEventListener('copy', onCopy);
        if (clipboard && realWrite) clipboard.writeText = realWrite;
        resolve({ copied: written || copied, label: button.textContent });
      }, 200);
    });
  }, selector);
}

function hostFile(id, html, sandbox) {
  const file = join(outdir, `${id}-${sandbox ? 'sandbox' : 'srcdoc'}.html`);
  const attr = sandbox ? ' sandbox="allow-scripts"' : '';
  const page = `<!DOCTYPE html><meta charset="utf-8"><iframe id="host" style="width:1280px;height:900px;border:0"${attr}></iframe>
<script>document.getElementById('host').srcdoc = ${JSON.stringify(html).replace(/</g, '\\u003c')};<\/script>`;
  writeFileSync(file, page);
  return file;
}

async function frameFor(page, selector) {
  await page.waitForSelector(selector);
  const handle = await page.$(selector);
  const frame = await handle.contentFrame();
  if (!frame) throw new Error(`no frame for ${selector}`);
  await frame.waitForSelector('#copy-code', { timeout: 15000 });
  return frame;
}

async function readStageBox(page) {
  await page.waitForSelector('#stage');
  await page.waitForFunction(() => {
    const el = document.querySelector('#stage');
    return el && Math.round(el.getBoundingClientRect().height) > 151;
  }, { timeout: 8000 });
  return page.$eval('#stage', (el) => {
    const box = el.getBoundingClientRect();
    return { width: Math.round(box.width), height: Math.round(box.height) };
  });
}

async function fontProbe(page) {
  const outer = await page.evaluate(async () => {
    const style = document.getElementById('showcase-fonts');
    if (!style) return 'missing style';
    const text = style.textContent || '';
    if (/src:\s*var\(/.test(text)) return 'var src';
    const urls = [...text.matchAll(/url\("data:font\/woff2;base64,[^"]+"\)/g)].map((match) => match[0]);
    if (urls.length < 3) return `src count ${urls.length}`;
    const face = new FontFace('ShowcaseInterProbe', urls[0]);
    await face.load();
    document.fonts.add(face);
    const probe = document.createElement('span');
    probe.textContent = 'Card resize';
    probe.style.cssText = 'position:absolute;left:-9999px;top:0;font:600 32px ShowcaseInterProbe,sans-serif;white-space:nowrap';
    document.body.appendChild(probe);
    const embedded = probe.getBoundingClientRect().width;
    probe.remove();
    if (!(embedded > 160 && embedded < 185)) return `width ${Math.round(embedded)}`;
    return 'ok';
  });
  if (outer !== 'ok') return outer;
  const frame = await stageFrame(page);
  const loaded = await frame
    .evaluate(async () => {
      if (!document.fonts) return false;
      const inter = await document.fonts.load('16px Inter');
      const alias = await document.fonts.load('16px Inter_400Regular');
      return inter.length > 0 && alias.length > 0 && document.fonts.check('16px Inter_400Regular');
    })
    .catch(() => false);
  return loaded ? 'ok' : 'iframe Inter did not load';
}

if (browser) for (const row of rows) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  try {
    const session = await openFile(page, row.file);
    await page.waitForSelector('#copy-code', { timeout: 20000 });
    if (row.id === 'yogesh-thinking-orbs' || row.id === 'yogesh-orb-creator') {
      const stage = await stageFrame(page);
      await stage.waitForSelector('canvas', { timeout: 30000 });
    }
    const stageBox = await readStageBox(page);
    if (!expectedStage(row.id, stageBox.width, stageBox.height)) {
      problems.push(`${row.id}: stage ${stageBox.width}x${stageBox.height}`);
    }
    const fonts = await fontProbe(page);
    if (fonts !== 'ok') problems.push(`${row.id}: fonts ${fonts}`);
    const control = await exercise(page);
    if (row.id === 'adam-sidebar-transitions') {
      if (!control.startedDisabled || !control.enabled || !control.restored) {
        problems.push(`${row.id}: Reset disabled state did not follow the mode (${JSON.stringify(control)})`);
      }
    } else if (control.kind === 'range' && !control.moved) {
      problems.push(`${row.id}: range did not move`);
    }
    const topCode = await copiedFrom(page.mainFrame(), '#copy-code');
    const topPrompt = await copiedFrom(page.mainFrame(), '#copy-prompt');
    if (topCode.copied !== row.code) problems.push(`${row.id}: top-level Copy code mismatch`);
    if (topPrompt.copied !== row.prompt) problems.push(`${row.id}: top-level Copy prompt mismatch`);
    if (topCode.label !== 'Copied' || topPrompt.label !== 'Copied') problems.push(`${row.id}: Copied state missing`);
    if (session.hits.length) problems.push(`${row.id}: network ${session.hits.join(', ')}`);
    if (session.errors.length) problems.push(`${row.id}: console ${session.errors.join(' | ')}`);
    session.stop();
    await page.close();

    for (const sandbox of [false, true]) {
      const nested = await browser.newPage();
      await nested.setViewport({ width: 1280, height: 900 });
      const host = hostFile(row.id, readFileSync(row.file, 'utf8'), sandbox);
      const watch = await openFile(nested, host);
      const frame = await frameFor(nested, '#host');
      const nestedCode = await copiedFrom(frame, '#copy-code');
      const nestedPrompt = await copiedFrom(frame, '#copy-prompt');
      const where = sandbox ? 'sandbox' : 'srcdoc';
      if (nestedCode.copied !== row.code) problems.push(`${row.id}: ${where} Copy code mismatch`);
      if (nestedPrompt.copied !== row.prompt) problems.push(`${row.id}: ${where} Copy prompt mismatch`);
      if (watch.hits.length) problems.push(`${row.id}: ${where} network ${watch.hits.join(', ')}`);
      if (watch.errors.length) problems.push(`${row.id}: ${where} console ${watch.errors.join(' | ')}`);
      watch.stop();
      await nested.close();
    }
    const extra = (COLD_OPENS[row.id] ?? 5) - 1;
    for (let open = 0; open < extra; open += 1) {
      const cold = await browser.newPage();
      await cold.setViewport({ width: 1280, height: 900 });
      try {
        const watch = await openFile(cold, row.file);
        const box = await readStageBox(cold);
        if (!expectedStage(row.id, box.width, box.height)) {
          problems.push(`${row.id}: cold ${open + 2} stage ${box.width}x${box.height}`);
        }
        if (watch.hits.length) problems.push(`${row.id}: cold network ${watch.hits.join(', ')}`);
        watch.stop();
      } catch (error) {
        problems.push(`${row.id}: cold ${open + 2} ${error instanceof Error ? error.message : String(error)}`);
      }
      await cold.close().catch(() => undefined);
    }
  } catch (error) {
    problems.push(`${row.id}: ${error instanceof Error ? error.message : String(error)}`);
    await page.close().catch(() => undefined);
  }
}

if (browser) await browser.close();

const width = Math.max(...rows.map((row) => row.id.length));
console.log('showcase bytes');
for (const row of rows) {
  const via = row.bytes > 2 * 1024 * 1024 ? 'file' : 'clipboard';
  console.log(`${row.id.padEnd(width)}  ${String(row.bytes).padStart(9)}  ${via}`);
}
console.log(`cards ${rows.length}`);
console.log(`problems ${problems.length}`);
for (const line of problems) console.error(`  ${line}`);
if (problems.length) process.exit(1);
