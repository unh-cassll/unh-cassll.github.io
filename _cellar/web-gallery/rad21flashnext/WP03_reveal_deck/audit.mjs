// dev-only geometric audit: walk every slide (slide mode or scroll mode),
// reveal its fragments, then measure descendants against the slide's own box.
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdtempSync, mkdirSync } from 'node:fs';
import { join, extname, resolve } from 'node:path';
import { createRequire } from 'node:module';
const MODS = `${process.env.HOME}/Documents/good-vibrations-data/productivity_webplus/e2e/node_modules`;
const puppeteer = createRequire(join(MODS, 'x.js'))('puppeteer-core');
const ROOT = resolve('.');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.png': 'image/png' };
const server = createServer((req, res) => {
  let f = join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(f).toLowerCase()] || 'application/octet-stream' });
  res.end(readFileSync(f));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}`;
const PROF = mkdtempSync(join(process.env.HOME, 'Documents/good-vibrations-data/productivity_webplus', 'aud.'));
mkdirSync('.probe', { recursive: true });
const browser = await puppeteer.launch({ browser: 'firefox', executablePath: '/usr/bin/firefox', headless: true, userDataDir: PROF });
const VW = Number(process.argv[2] || 1440), VH = Number(process.argv[3] || 900);
let SCROLL = false;             // set from the DOM after load (see below)
const page = await browser.newPage();
await page.setViewport({ width: VW, height: VH });
page.on('pageerror', (e) => console.log('ERR', e.message));
await page.goto(BASE + '/', { waitUntil: 'load' });
await new Promise((r) => setTimeout(r, 2500));
SCROLL = await page.evaluate(() => !!document.querySelector('.scroll-page'));
const n = await page.evaluate((scroll) => scroll
  ? Reveal.getSlides().length
  : Reveal.getHorizontalSlides().reduce((a, h) => a + Math.max(1, h.querySelectorAll(':scope > section').length), 0), SCROLL);
console.log(`viewport ${VW}x${VH} — ${n} slides, ${SCROLL ? 'scroll view' : 'slide view'}`);
for (let i = 0; i < n; i++) {
  const res = await page.evaluate(async ([i, scroll]) => {
    let s;
    if (scroll) {
      const all = Reveal.getSlides();
      s = all[i];
      s.scrollIntoView({ block: 'center', behavior: 'instant' });
    } else {
      // map flat slide index -> [horizontal, vertical] indices
      let seen = 0, idx = null;
      Reveal.getHorizontalSlides().forEach((hh, hi) => {
        const v = [...hh.querySelectorAll(':scope > section')];
        if (v.length) { v.forEach((_, vi) => { if (seen++ === i) idx = [hi, vi]; }); }
        else if (seen++ === i) idx = [hi, 0];
      });
      Reveal.slide(idx[0], idx[1], -1);
      s = Reveal.getCurrentSlide();
    }
    s.querySelectorAll('.fragment').forEach((f) => f.classList.add('visible'));
    await new Promise((r) => setTimeout(r, 1000));
    const sr = s.getBoundingClientRect();
    const issues = [];
    let minFont = 1e9, minAt = '';
    s.querySelectorAll('*').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return;
      if (el.closest('.katex') && r.width < 6) return;
      if (/vlist|strut/.test(el.className.toString())) return;
      if (r.right > sr.right + 5 || r.left < sr.left - 5 || r.bottom > sr.bottom + 5 || r.top < sr.top - 5) {
        issues.push(`${el.tagName}.${(el.className.baseVal ?? el.className).toString().trim().slice(0, 20)} ${Math.round(r.left)},${Math.round(r.top)}→${Math.round(r.right)},${Math.round(r.bottom)}`);
      }
      const fs = parseFloat(getComputedStyle(el).fontSize);
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (own && fs < minFont) { minFont = fs; minAt = el.tagName + '.' + el.className.toString().trim().slice(0, 14); }
    });
    return {
      rect: [Math.round(sr.left), Math.round(sr.top), Math.round(sr.right), Math.round(sr.bottom)],
      title: (s.querySelector('h1,h2')?.innerText || '').replace(/\s+/g, ' ').slice(0, 32),
      minFont: Math.round(minFont * 10) / 10, minAt,
      issues: [...new Set(issues)].slice(0, 6)
    };
  }, [i, SCROLL]);
  console.log(`#${String(i).padStart(2)} "${res.title}" rect=${res.rect} minFont=${res.minFont}px(${res.minAt})`);
  if (res.issues.length) console.log('    OVERFLOW ' + res.issues.join(' | '));
  await page.screenshot({ path: `.probe/v${VW}-${String(i).padStart(2, '0')}.png` });
}
await browser.close(); server.close();
