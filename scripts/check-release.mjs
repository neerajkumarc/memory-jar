import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve('dist');
let issues = 0;

function fail(msg) {
  issues++;
  console.error(`FAIL: ${msg}`);
}

function ok(msg) {
  console.log(`PASS: ${msg}`);
}

if (!fs.existsSync(distDir)) {
  console.error('dist/ directory not found. Run `npm run build` first.');
  process.exit(1);
}

// 1. Total dist size & largest chunks
let totalBytes = 0;
const fileSizes = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else {
      const st = fs.statSync(full);
      totalBytes += st.size;
      fileSizes.push({ path: path.relative(distDir, full), bytes: st.size });
    }
  }
}
walk(distDir);
fileSizes.sort((a, b) => b.bytes - a.bytes);
console.log(`dist/ total: ${(totalBytes / (1024 * 1024)).toFixed(2)} MB (${fileSizes.length} files)`);
console.log('Top 5 largest files:');
for (const f of fileSizes.slice(0, 5)) {
  console.log(`  - ${f.path}: ${(f.bytes / 1024).toFixed(1)} KB`);
}

// 2. Check no perfOverlay in dist/
const jsFiles = fileSizes.filter((f) => f.path.endsWith('.js') || f.path.endsWith('.html') || f.path.endsWith('.css'));
let foundPerf = false;
for (const f of jsFiles) {
  const content = fs.readFileSync(path.join(distDir, f.path), 'utf8');
  if (content.includes('perfOverlay') || content.includes('mj-perf-overlay')) {
    fail(`Found dev perf overlay reference in dist/${f.path}`);
    foundPerf = true;
  }
}
if (!foundPerf) ok('No perfOverlay / mj-perf-overlay found in dist/');

// 3. Check index.html, JS, and CSS for external runtime asset fetches
const indexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
const extHtmlUrls = [...indexHtml.matchAll(/(?:src|href)=["'](https?:\/\/[^"']+)["']/gi)].map((m) => m[1]);
if (extHtmlUrls.length > 0) {
  fail(`External URLs found in dist/index.html: ${extHtmlUrls.join(', ')}`);
} else {
  ok('No external runtime URLs in dist/index.html');
}

const ignoreHost = /(?:w3\.org|localhost|127\.0\.0\.1|example\.com)/i;
const extAssetHits = [];
for (const f of fileSizes.filter((x) => x.path.endsWith('.js') || x.path.endsWith('.css'))) {
  const content = fs.readFileSync(path.join(distDir, f.path), 'utf8');
  const fetchMatches = [...content.matchAll(/(?:fetch\s*\(\s*["']|url\s*\(\s*["']?)(https?:\/\/[^"')]+)/gi)];
  for (const m of fetchMatches) {
    if (!ignoreHost.test(m[1])) extAssetHits.push(`${f.path}: ${m[1]}`);
  }
}
if (extAssetHits.length > 0) {
  fail(`External runtime fetches found in dist/assets:\n  ${extAssetHits.join('\n  ')}`);
} else {
  ok('No external runtime fetch()/url() calls in dist/assets/*.{js,css}');
}

// 4. Check capacitor.config.* if present
for (const name of ['capacitor.config.json', 'capacitor.config.ts', 'capacitor.config.js', 'capacitor.config.mjs']) {
  const p = path.resolve(name);
  if (fs.existsSync(p)) {
    const raw = fs.readFileSync(p, 'utf8');
    if (/server\s*["']?\s*:\s*\{[\s\S]*?url\s*["']?\s*:\s*["']https?:\/\//i.test(raw)) {
      fail(`${name} sets server.url to a live website!`);
    } else {
      ok(`${name} does not set a live server.url`);
    }
  }
}

console.log(`\nRelease check complete: ${issues === 0 ? 'ALL PASSED' : `${issues} issue(s) found`}`);
process.exit(issues > 0 ? 1 : 0);
