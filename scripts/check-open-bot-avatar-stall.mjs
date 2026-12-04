/**
 * Headless check of the Open Bot Avatar stall watchdog.
 *
 * A gap counts only when the avatar's own paint took it, or when no long
 * task overlapped it. The cases below fail if warmup, the run length, the
 * on-time reset, the hidden page, or the visibility reset is taken out.
 * Waits follow animation frames, so a slow machine gets longer and a removed
 * drop prints FAIL instead of throwing.
 *
 *   node scripts/check-open-bot-avatar-stall.mjs
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Browser, computeExecutablePath, detectBrowserPlatform, install } from '@puppeteer/browsers';
import puppeteer from 'puppeteer-core';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = pathToFileURL(join(root, 'public/parity/open-bot-avatar.html')).href;
const FLUFFY_LINE = 'Fluffy was too slow here, so the finish is Flat.';
const GLASS_LINE = 'Glass was too slow here, so the finish is Flat.';
/** Pinned to the chrome-headless-shell revision shipped with puppeteer-core 25.17. */
const CHROME_BUILD_ID = '157.0.8103.50';
const optionalBuild = process.env.VERCEL === '1';
const failures = [];

function expect(label, ok, detail) {
  if (ok) console.log(`ok ${label}`);
  else {
    failures.push(`${label}: ${detail}`);
    console.error(`FAIL ${label}: ${detail}`);
  }
}

function chromeRuns(executablePath) {
  const version = spawnSync(executablePath, ['--version'], { encoding: 'utf8' });
  return version.status === 0 && String(version.stdout || version.stderr).includes('Chrome');
}

async function installPinnedChrome(platform, cacheDir, executablePath) {
  let lastError = null;
  for (let attempt = 0; attempt < 2 && !chromeRuns(executablePath); attempt += 1) {
    try {
      console.log(`open-bot-avatar stall: installing chrome-headless-shell ${CHROME_BUILD_ID}`);
      await install({
        browser: Browser.CHROMEHEADLESSSHELL,
        buildId: CHROME_BUILD_ID,
        cacheDir,
        platform,
      });
    } catch (error) {
      lastError = error;
      console.error(
        `open-bot-avatar stall: Chrome download failed (${error instanceof Error ? error.message : String(error)})`,
      );
    }
  }
  return lastError;
}

async function findChrome() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH) && chromeRuns(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  const system = [
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].find((path) => existsSync(path) && chromeRuns(path));
  if (system) return system;
  const platform = detectBrowserPlatform();
  if (!platform) return null;
  const cacheDir = join(root, 'node_modules/.cache/puppeteer');
  const executablePath = computeExecutablePath({
    browser: Browser.CHROMEHEADLESSSHELL,
    buildId: CHROME_BUILD_ID,
    cacheDir,
    platform,
  });
  if (!chromeRuns(executablePath)) await installPinnedChrome(platform, cacheDir, executablePath);
  return chromeRuns(executablePath) ? executablePath : null;
}

/**
 * Spoofs a real GPU string. `skipReadback` drops the software readback so a
 * frame is cheap unless `__obaDelays` adds time inside that readback, which
 * is the avatar's paint. `schedule` true holds three return gaps. `'idle'`
 * holds three 350 ms gaps with no long task. `noLongTask` makes the
 * long-task observer throw.
 */
function installHooks(reduced, skipReadback, initialDelays, schedule, noLongTask) {
  if (noLongTask) {
    const Native = window.PerformanceObserver;
    window.PerformanceObserver = function PerformanceObserver(callback) {
      const observer = new Native(callback);
      const observe = observer.observe.bind(observer);
      observer.observe = (options) => {
        if (options && options.type === 'longtask') throw new Error('longtask unsupported');
        return observe(options);
      };
      return observer;
    };
  }
  const proto = HTMLCanvasElement.prototype;
  const origGet = proto.getContext;
  proto.getContext = function (type, attrs) {
    const gl = origGet.call(this, type, attrs);
    if (gl && (type === 'webgl' || type === 'webgl2')) this.__obaGL = true;
    if (!gl || (type !== 'webgl' && type !== 'webgl2') || gl.__obaSpoof) return gl;
    gl.__obaSpoof = true;
    const getExtension = gl.getExtension.bind(gl);
    const getParameter = gl.getParameter.bind(gl);
    gl.getExtension = function (name) {
      const ext = getExtension(name);
      if (name === 'WEBGL_debug_renderer_info') {
        return ext || { UNMASKED_RENDERER_WEBGL: 37446, UNMASKED_VENDOR_WEBGL: 37445 };
      }
      return ext;
    };
    gl.getParameter = function (pname) {
      if (pname === 37446) return 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 Direct3D11 vs_5_0 ps_5_0, D3D11)';
      if (pname === 37445) return 'Google Inc. (NVIDIA)';
      return getParameter(pname);
    };
    // The software rasterizer keeps working after a skipped readback and then blocks the next frame.
    if (skipReadback) {
      for (const name of ['drawElements', 'drawArrays', 'drawArraysInstanced']) {
        if (typeof gl[name] === 'function') gl[name] = () => {};
      }
    }
    return gl;
  };

  const origDraw = CanvasRenderingContext2D.prototype.drawImage;
  let delayedFor = -1;
  const busy = (ms) => {
    const start = performance.now();
    while (performance.now() - start < ms) {
      /* inside the avatar paint */
    }
  };
  CanvasRenderingContext2D.prototype.drawImage = function (source, ...rest) {
    if (source && source.__obaGL) {
      const now = window.__obaNow;
      const delays = window.__obaDelays;
      if (delays && delays.length && now !== delayedFor) {
        delayedFor = now;
        const ms = delays.shift();
        if (window.__obaHideDuringPaint) {
          window.__obaHideDuringPaint = false;
          let hidden = true;
          Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get: () => hidden });
          Object.defineProperty(Document.prototype, 'visibilityState', {
            configurable: true,
            get: () => (hidden ? 'hidden' : 'visible'),
          });
          queueMicrotask(() => {
            const real = performance.now.bind(performance);
            performance.now = () => real() - 80;
            hidden = false;
            document.dispatchEvent(new Event('visibilitychange'));
            performance.now = real;
          });
        }
        if (ms > 0) busy(ms);
        window.__obaDelaysDone = (window.__obaDelaysDone || 0) + 1;
      }
      if (skipReadback) return;
    }
    return origDraw.call(this, source, ...rest);
  };

  window.__obaDelays = Array.isArray(initialDelays) ? initialDelays.slice() : [];
  window.__obaDelaysDone = 0;

  if (schedule === true) {
    // Three return gaps in a row. Showing the page resets the clock, so each
    // gap stays short. Without that reset the same gaps are slow and the run fills.
    const orig = requestAnimationFrame.bind(window);
    let queue = [];
    let scheduled = false;
    let holdNext = false;
    let mode = 'settle';
    let settle = 0;
    let bursts = 0;
    const flag = { hidden: false };
    Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get: () => flag.hidden });
    Object.defineProperty(Document.prototype, 'visibilityState', {
      configurable: true,
      get: () => (flag.hidden ? 'hidden' : 'visible'),
    });
    const release = () => {
      flag.hidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
      bursts += 1;
      holdNext = false;
      pump();
    };
    const pump = () => {
      if (scheduled || holdNext) return;
      scheduled = true;
      orig((t) => {
        scheduled = false;
        if (mode === 'settle') {
          settle += 1;
          if (settle >= 8) {
            mode = 'hold';
            holdNext = true;
          }
        } else if (mode === 'hold' && bursts < 3) {
          holdNext = true;
        }
        const batch = queue.splice(0, queue.length);
        window.__obaNow = t;
        for (const cb of batch) cb(t);
        if (mode === 'hold' && bursts < 3) {
          flag.hidden = true;
          setTimeout(release, 420);
          return;
        }
        if (mode === 'hold' && bursts >= 3) window.__obaVisibilityDone = true;
      });
    };
    requestAnimationFrame = (cb) => {
      queue.push(cb);
      pump();
      return queue.length;
    };
    cancelAnimationFrame = () => {};
  } else if (schedule === 'idle') {
    const orig = requestAnimationFrame.bind(window);
    let queue = [];
    let scheduled = false;
    let holdNext = false;
    let mode = 'settle';
    let settle = 0;
    let bursts = 0;
    const release = () => {
      bursts += 1;
      holdNext = false;
      pump();
    };
    const pump = () => {
      if (scheduled || holdNext) return;
      scheduled = true;
      orig((t) => {
        scheduled = false;
        if (mode === 'settle') {
          settle += 1;
          if (settle >= 8) {
            mode = 'hold';
            holdNext = true;
          }
        } else if (mode === 'hold' && bursts < 3) {
          holdNext = true;
        }
        const batch = queue.splice(0, queue.length);
        window.__obaNow = t;
        for (const cb of batch) cb(t);
        if (mode === 'hold' && bursts < 3) {
          setTimeout(release, 350);
          return;
        }
        if (mode === 'hold' && bursts >= 3) window.__obaIdleDone = true;
      });
    };
    requestAnimationFrame = (cb) => {
      queue.push(cb);
      pump();
      return queue.length;
    };
    cancelAnimationFrame = () => {};
  } else {
    const orig = requestAnimationFrame.bind(window);
    let outsideFor = -1;
    requestAnimationFrame = (cb) =>
      orig((t) => {
        window.__obaNow = t;
        const result = cb(t);
        const extra = window.__obaOutsideBurst || 0;
        if (extra > 0 && outsideFor !== t) {
          outsideFor = t;
          busy(extra);
          window.__obaOutsideBurst = 0;
        }
        return result;
      });
  }

  if (!reduced) return;
  const mark = () => {
    if (document.documentElement) document.documentElement.setAttribute('data-reduce-motion', '1');
  };
  mark();
  document.addEventListener('readystatechange', mark);
}

function blockWebGL() {
  const proto = HTMLCanvasElement.prototype;
  const orig = proto.getContext;
  proto.getContext = function (type, attrs) {
    if (type === 'webgl' || type === 'webgl2') return null;
    return orig.call(this, type, attrs);
  };
}

async function readCard(page) {
  return page.evaluate(() => {
    const finish = ['flat', 'fluffy', 'glass'].find(
      (item) => document.querySelector(`[data-testid="oba-material-${item}"]`)?.getAttribute('aria-pressed') === 'true',
    );
    const stall = document.querySelector('[data-testid="oba-stall"]');
    return { finish: finish ?? null, stall: stall?.textContent ?? null };
  });
}

/** One animation frame at a time. The deadline is the frames themselves, not a wall clock. */
async function waitFrames(page, count, ready) {
  let card = { finish: null, stall: null };
  try {
    card = await readCard(page);
  } catch (error) {
    return { finish: null, stall: null, error: error instanceof Error ? error.message : String(error) };
  }
  if (ready && ready(card)) return card;
  for (let i = 0; i < count; i += 1) {
    const moved = await page
      .evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(true))))
      .catch(() => false);
    if (!moved) break;
    try {
      card = await readCard(page);
    } catch (error) {
      return { finish: null, stall: null, error: error instanceof Error ? error.message : String(error) };
    }
    if (ready && ready(card)) return card;
  }
  return card;
}

function fluffy(card) {
  return card.finish === 'fluffy' && card.stall === null;
}

function dropped(card, line) {
  return card.finish === 'flat' && card.stall === line;
}

async function cardReady(page) {
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    const handle = await page.$('[data-testid="oba-material-flat"]').catch(() => null);
    if (handle) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

async function open(browser, hook, ...args) {
  const page = await browser.newPage();
  if (hook) await page.evaluateOnNewDocument(hook, ...args);
  let lastError = 'the card was not ready';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await page.goto(html, { waitUntil: 'domcontentloaded', timeout: 45000 });
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      continue;
    }
    if (await cardReady(page)) return page;
    lastError = 'the card was not ready';
  }
  expect('avatar card rendered', false, lastError);
  return page;
}

/** Paint time inside the avatar, then a long task outside it, on each of `count` frames. */
async function shareFrames(page, paintMs, outsideMs, count) {
  await page.evaluate(
    (paint, outside, times) =>
      new Promise((resolve) => {
        let left = times;
        window.__obaDelays = [paint];
        window.__obaOutsideBurst = outside;
        const step = () => {
          requestAnimationFrame(() => {
            left -= 1;
            if (left > 0) {
              window.__obaDelays = [paint];
              window.__obaOutsideBurst = outside;
              step();
            } else requestAnimationFrame(() => resolve());
          });
        };
        step();
      }),
    paintMs,
    outsideMs,
    count,
  );
}

/** Consecutive animation frames that are slow because each one runs a long task outside the paint. */
async function jsTasks(page, count, ms) {
  await page.evaluate(
    (times, hold) =>
      new Promise((resolve) => {
        let left = times;
        const step = () => {
          requestAnimationFrame(() => {
            const start = performance.now();
            while (performance.now() - start < hold) {
              /* not the avatar paint */
            }
            left -= 1;
            if (left > 0) step();
            else requestAnimationFrame(() => resolve());
          });
        };
        step();
      }),
    count,
    ms,
  );
}

function loadPaintInGap() {
  const source = readFileSync(join(root, 'src/demos/open-bot-avatar/Stage.tsx'), 'utf8');
  const start = source.indexOf('function paintInGap');
  const end = source.indexOf('function rawPaintInGap');
  if (start < 0 || end < 0) return null;
  const body = source
    .slice(start, end)
    .replace(/: readonly TimeSpan\[\]/g, '')
    .replace(/: \{[^}]+\}/g, '')
    .replace(/: number/g, '')
    .replace(/: TimeSpan\[\]/g, '')
    .replace(/: TimeSpan/g, '');
  return new Function(`${body}; return paintInGap;`)();
}

const paintInGap = loadPaintInGap();
const clipped = paintInGap ? paintInGap([{ start: 0, end: 1000 }], 20, 1000) : { painted: -1 };
expect(
  'a paint is clipped to the frame gap',
  clipped.painted === 980,
  `painted ${clipped.painted}`,
);

const chrome = await findChrome();
if (!chrome) {
  if (optionalBuild) {
    console.warn('WARNING: open-bot-avatar stall check skipped; Chrome is unavailable');
    process.exit(0);
  }
  console.error('FAIL open-bot-avatar stall: Chrome is missing');
  process.exit(1);
}

const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: true,
  defaultViewport: { width: 1280, height: 900 },
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

try {
  const missing = await open(browser, blockWebGL);
  const noGl = await readCard(missing);
  expect('no WebGL2 starts on Flat', noGl.finish === 'flat' && noGl.stall !== FLUFFY_LINE, JSON.stringify(noGl));
  await missing.close();

  const software = await open(browser, null);
  const soft = await readCard(software);
  expect(
    'software WebGL starts on Flat',
    soft.finish === 'flat' && soft.stall === 'Software WebGL starts on Flat.',
    JSON.stringify(soft),
  );
  await software.close();

  const natural = await open(browser, installHooks, false, false, [], false);
  const naturalCard = await waitFrames(natural, 8, (card) => dropped(card, FLUFFY_LINE));
  expect(
    'sustained software Fluffy paints drop to Flat',
    dropped(naturalCard, FLUFFY_LINE),
    JSON.stringify(naturalCard),
  );
  await natural.close();

  const calm = await open(browser, installHooks, true, false, [], false);
  const calmCard = await waitFrames(calm, 8, (card) => dropped(card, FLUFFY_LINE));
  expect('a calm load stays on Fluffy', fluffy(calmCard), JSON.stringify(calmCard));
  await calm.close();

  const busy = await open(browser, installHooks, false, true, [], false);
  await waitFrames(busy, 6);
  if (fluffy(await readCard(busy))) {
    await jsTasks(busy, 3, 400);
    const afterBusy = await waitFrames(busy, 4);
    expect('three 400 ms JavaScript tasks do not drop', fluffy(afterBusy), JSON.stringify(afterBusy));
    await jsTasks(busy, 1, 1300);
    const one = await waitFrames(busy, 3);
    expect('a single 1.3 s block does not drop', fluffy(one), JSON.stringify(one));
  } else {
    const early = await readCard(busy);
    expect('three 400 ms JavaScript tasks do not drop', false, JSON.stringify(early));
    expect('a single 1.3 s block does not drop', false, 'page was not on Fluffy');
  }
  await busy.close();

  const warmup = await open(browser, installHooks, false, true, [400, 400], false);
  const warmupCard = await waitFrames(warmup, 10, (card) => dropped(card, FLUFFY_LINE));
  expect('warmup frames do not drop', fluffy(warmupCard), JSON.stringify(warmupCard));
  await warmup.close();

  const two = await open(browser, installHooks, false, true, [], false);
  await waitFrames(two, 6);
  await two.evaluate(() => {
    window.__obaDelays = [400, 400];
  });
  const twoCard = await waitFrames(two, 8, (card) => dropped(card, FLUFFY_LINE));
  expect('two slow paints do not drop', fluffy(twoCard), JSON.stringify(twoCard));
  await two.close();

  const three = await open(browser, installHooks, false, true, [], false);
  await waitFrames(three, 6);
  await three.evaluate(() => {
    window.__obaDelays = [400, 400, 400];
  });
  const threeCard = await waitFrames(three, 8, (card) => dropped(card, FLUFFY_LINE));
  expect('three slow paints drop to Flat', dropped(threeCard, FLUFFY_LINE), JSON.stringify(threeCard));
  await three.close();

  const reset = await open(browser, installHooks, false, true, [], false);
  await waitFrames(reset, 6);
  await reset.evaluate(() => {
    window.__obaDelays = [400, 400, 0, 400, 400];
  });
  const resetCard = await waitFrames(reset, 12, (card) => dropped(card, FLUFFY_LINE));
  expect('an on-time frame clears the run', fluffy(resetCard), JSON.stringify(resetCard));
  await reset.close();

  const hidden = await open(browser, installHooks, false, true, [], false);
  await waitFrames(hidden, 6);
  await hidden.evaluate(() => {
    const flag = { hidden: true };
    Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get: () => flag.hidden });
    Object.defineProperty(Document.prototype, 'visibilityState', {
      configurable: true,
      get: () => (flag.hidden ? 'hidden' : 'visible'),
    });
    document.dispatchEvent(new Event('visibilitychange'));
    window.__obaDelays = [400, 400, 400];
  });
  const hiddenCard = await waitFrames(hidden, 8, (card) => dropped(card, FLUFFY_LINE));
  expect('a hidden tab does not drop', fluffy(hiddenCard), JSON.stringify(hiddenCard));
  await hidden.close();

  const visibility = await open(browser, installHooks, false, true, [], true);
  await visibility.waitForFunction(() => window.__obaVisibilityDone === true, { timeout: 20000 }).catch((error) => {
    expect(
      'a visibility return does not drop',
      false,
      error instanceof Error ? error.message : String(error),
    );
  });
  const visibilityCard = await waitFrames(visibility, 4, (card) => dropped(card, FLUFFY_LINE));
  expect('a visibility return does not drop', fluffy(visibilityCard), JSON.stringify(visibilityCard));
  await visibility.close();

  const lowShare = await open(browser, installHooks, false, true, [], false);
  await waitFrames(lowShare, 6);
  await shareFrames(lowShare, 390, 610, 4);
  const lowCard = await waitFrames(lowShare, 4, (card) => dropped(card, FLUFFY_LINE));
  expect('a 39% paint beside a long task does not drop', fluffy(lowCard), JSON.stringify(lowCard));
  await lowShare.close();

  const highShare = await open(browser, installHooks, false, true, [], false);
  await waitFrames(highShare, 6);
  await shareFrames(highShare, 430, 570, 4);
  const highCard = await waitFrames(highShare, 4, (card) => dropped(card, FLUFFY_LINE));
  expect('a 41% paint beside a long task drops', dropped(highCard, FLUFFY_LINE), JSON.stringify(highCard));
  await highShare.close();

  const idle = await open(browser, installHooks, false, true, [], 'idle');
  await idle.waitForFunction(() => window.__obaIdleDone === true, { timeout: 20000 }).catch((error) => {
    expect('idle 350 ms gaps with no long task drop', false, error instanceof Error ? error.message : String(error));
  });
  const idleCard = await waitFrames(idle, 4, (card) => dropped(card, FLUFFY_LINE));
  expect('idle 350 ms gaps with no long task drop', dropped(idleCard, FLUFFY_LINE), JSON.stringify(idleCard));
  await idle.close();

  const capHit = await open(browser, installHooks, false, true, [], false);
  await waitFrames(capHit, 6);
  await capHit.evaluate(() => {
    window.__obaDelays = [1100];
  });
  const capHitCard = await waitFrames(capHit, 2, (card) => dropped(card, FLUFFY_LINE));
  expect('one 1100 ms paint drops within 2 frames', dropped(capHitCard, FLUFFY_LINE), JSON.stringify(capHitCard));
  await capHit.close();

  const capMiss = await open(browser, installHooks, false, true, [], false);
  await waitFrames(capMiss, 6);
  await capMiss.evaluate(() => {
    window.__obaDelays = [990];
  });
  const capMissCard = await waitFrames(capMiss, 6, (card) => dropped(card, FLUFFY_LINE));
  expect('one 990 ms paint does not drop', fluffy(capMissCard), JSON.stringify(capMissCard));
  await capMiss.close();

  const legacy = await open(browser, installHooks, false, true, [], false, true);
  await waitFrames(legacy, 6);
  if (fluffy(await readCard(legacy))) {
    await jsTasks(legacy, 3, 400);
    const legacyCard = await waitFrames(legacy, 4, (card) => dropped(card, FLUFFY_LINE));
    expect('no long-task API drops on three slow frames', dropped(legacyCard, FLUFFY_LINE), JSON.stringify(legacyCard));
  } else {
    expect('no long-task API drops on three slow frames', false, JSON.stringify(await readCard(legacy)));
  }
  await legacy.close();

  const kept = await open(browser, installHooks, false, true, [], false);
  await waitFrames(kept, 6);
  await kept.evaluate(() => {
    window.__obaHideDuringPaint = true;
    window.__obaDelays = [1100];
  });
  const keptCard = await waitFrames(kept, 6, (card) => dropped(card, FLUFFY_LINE));
  expect('showing the page drops a paint that was still open', fluffy(keptCard), JSON.stringify(keptCard));
  await kept.close();

  const glass = await open(browser, installHooks, false, true, [], false);
  await waitFrames(glass, 6);
  await glass.click('[data-testid="oba-material-glass"]');
  await waitFrames(glass, 6);
  await glass.evaluate(() => {
    window.__obaDelays = [400, 400, 400];
  });
  const glassCard = await waitFrames(glass, 8, (card) => dropped(card, GLASS_LINE));
  expect('three slow Glass paints drop to Flat', dropped(glassCard, GLASS_LINE), JSON.stringify(glassCard));
  await glass.close();
} catch (error) {
  expect('stall check finished', false, error instanceof Error ? error.stack ?? error.message : String(error));
} finally {
  await browser.close();
}

if (failures.length) {
  console.error(`open-bot-avatar stall: ${failures.length} failed`);
  process.exit(1);
}
console.log('open-bot-avatar stall: ok');
