#!/usr/bin/env node
/**
 * The Influencer Overview asset page must paint a non-zero preview.
 * A shrink-to-fit Stage inside the centered asset frame collapses the
 * 1440px dashboard to 0×0. The gallery card must stay a normal grid cell.
 *
 * Run after `expo export`.
 *
 *   node scripts/check-abrar-overview-preview.mjs
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');

const MIME = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function contentType(file) {
  return MIME[extname(file)] ?? 'application/octet-stream';
}

function safeFile(urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0] ?? '/');
  const relative = decoded === '/' ? '/index.html' : decoded;
  const resolved = normalize(join(dist, relative));
  if (!resolved.startsWith(dist)) return null;
  if (existsSync(resolved) && statSync(resolved).isFile()) return resolved;
  return join(dist, 'index.html');
}

function startServer() {
  const server = createServer((req, res) => {
    const file = safeFile(req.url ?? '/');
    if (!file || !existsSync(file)) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': contentType(file) });
    createReadStream(file).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('preview check: server address missing'));
        return;
      }
      resolve({ server, port: address.port });
    });
    server.on('error', reject);
  });
}

async function visiblePreview(page) {
  return page.evaluate(() => {
    const nodes = [...document.querySelectorAll('[data-testid="abrar-overview-preview"]')];
    const boxes = nodes
      .map((el) => el.getBoundingClientRect())
      .filter((box) => box.width > 0 && box.height > 0)
      .sort((a, b) => b.width * b.height - a.width * a.height);
    const box = boxes[0];
    return box ? { w: box.width, h: box.height } : { w: 0, h: 0 };
  });
}

const chrome =
  process.env.CHROME_PATH ||
  ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(
    (path) => existsSync(path),
  );

if (!existsSync(join(dist, 'index.html'))) {
  console.error('abrar-overview preview: dist/index.html is missing; run expo export first');
  process.exit(1);
}

if (!chrome) {
  console.warn('check-abrar-overview-preview: Chrome is missing, skipping the browser phase');
  process.exit(0);
}

const { server, port } = await startServer();
const origin = `http://127.0.0.1:${port}`;
const problems = [];

const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu'],
});

try {
  const page = await browser.newPage();
  page.setDefaultTimeout(30000);

  await page.setViewport({ width: 1280, height: 800 });
  await page.goto(`${origin}/a/abrar-overview`, { waitUntil: 'networkidle2' });
  await new Promise((resolve) => setTimeout(resolve, 2500));
  const desktop = await visiblePreview(page);
  if (desktop.w < 400 || desktop.h < 300) {
    problems.push(`desktop preview ${Math.round(desktop.w)}×${Math.round(desktop.h)} is too small`);
  }

  await page.setViewport({ width: 390, height: 844 });
  await page.goto(`${origin}/a/abrar-overview`, { waitUntil: 'networkidle2' });
  await new Promise((resolve) => setTimeout(resolve, 2500));
  const phone = await visiblePreview(page);
  if (phone.w < 200 || phone.h < 150) {
    problems.push(`phone preview ${Math.round(phone.w)}×${Math.round(phone.h)} is too small`);
  }

  await page.setViewport({ width: 1280, height: 800 });
  await page.goto(`${origin}/c/data-display`, { waitUntil: 'networkidle2' });
  await new Promise((resolve) => setTimeout(resolve, 2500));
  const gallery = await visiblePreview(page);
  if (gallery.w < 200 || gallery.w > 400 || gallery.h < 150) {
    problems.push(`gallery card preview ${Math.round(gallery.w)}×${Math.round(gallery.h)} left the grid cell`);
  }

  console.log(
    `abrar-overview preview desktop ${Math.round(desktop.w)}×${Math.round(desktop.h)} phone ${Math.round(phone.w)}×${Math.round(phone.h)} gallery ${Math.round(gallery.w)}×${Math.round(gallery.h)}`,
  );
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

if (problems.length) {
  for (const problem of problems) console.error(problem);
  process.exit(1);
}
