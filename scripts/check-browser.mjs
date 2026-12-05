// Optional local QA: npm run check:browser (requires Playwright; Chromium by default, set PLAYWRIGHT_BROWSER=webkit for the Safari engine).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { readFile, readdir, stat, mkdir, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); }
catch { playwright = require(path.join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'playwright')); }
const browserType = playwright[process.env.PLAYWRIGHT_BROWSER || 'chromium'];
const root = path.resolve('dist');
const evidence = process.env.SITE_QA_DIR;
if (evidence) await mkdir(evidence, { recursive: true });
const pages = [];
async function collect(dir = '') {
  for (const item of await readdir(path.join(root, dir), { withFileTypes: true })) {
    const relative = path.posix.join(dir, item.name);
    if (item.isDirectory()) await collect(relative);
    else if (item.name.endsWith('.html')) pages.push(relative);
  }
}
await collect();
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.pdf': 'application/pdf' };
const retired = ['honors.html', 'showcase.html', 'training-sw.html', 'training-hw.html', 'recruit.html', 'legacy-nav'];
for (const name of retired) assert.equal((await stat(path.join(root, name)).catch(() => null)), null, `Retired page still in dist: ${name}`);
assert.deepEqual((await readdir(root)).filter(x => x.endsWith('.html')).sort(), ['404.html', 'about.html', 'contest-watch.html', 'index.html', 'news.html', 'training.html']);
const server = http.createServer(async (req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  const file = path.resolve(root, '.' + pathname + (pathname.endsWith('/') ? 'index.html' : ''));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
  try { const bytes = await readFile(file); res.writeHead(200, { 'content-type': mime[path.extname(file)] || 'application/octet-stream' }).end(bytes); }
  catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = process.env.SITE_PREVIEW_URL || `http://127.0.0.1:${server.address().port}`;
const browser = await browserType.launch();
const report = { viewports: [], localLinks: 0, externalLinks: [], checks: [] };
const external = new Set();
try {
  for (const width of [1440, 768, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    await context.route('**/*', route => route.request().url().startsWith(origin) ? route.continue() : route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => { if (response.url().startsWith(origin) && response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
    const ids = new Map();
    const links = [];
    const overflows = [];
    for (const relative of pages) {
      await page.goto(`${origin}/${relative}`, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      const dom = await page.evaluate(() => ({
        ids: [...document.querySelectorAll('[id]')].map(el => el.id),
        links: [...document.querySelectorAll('[href],[src],[poster],[data-lightbox]')].flatMap(el => ['href','src','poster','data-lightbox'].map(k => el.getAttribute(k)).filter(Boolean)),
        overflow: document.documentElement.scrollWidth - innerWidth
      }));
      ids.set(relative, new Set(dom.ids));
      for (const href of dom.links) links.push([relative, href]);
      if (!relative.startsWith('assets/')) {
        assert.ok(dom.overflow <= 0, `Horizontal overflow: ${relative} @${width} (${dom.overflow}px)`);
        overflows.push({ page: relative, width, px: dom.overflow });
      }
      if (evidence && ['training.html', 'news.html', 'about.html', 'index.html'].includes(relative) && width !== 768) {
        // Reveal the sections as a reader scrolls before capturing the full page.
        await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { scrollTo(0, y); await new Promise(r => setTimeout(r, 20)); } scrollTo(0,0); });
        await page.screenshot({ path: path.join(evidence, `${relative}-${width}.png`) });
        if (relative === 'training.html') { await page.evaluate(() => window.scrollTo({top: document.getElementById('exam-plan').getBoundingClientRect().top + scrollY - 120, behavior: 'instant'})); await page.waitForTimeout(100); await page.screenshot({path:path.join(evidence, `exam-plan-${width}.png`)}); }
      }
    }
    for (const [relative, href] of links) {
      if (/^(data:|mailto:|tel:|javascript:|blob:)/i.test(href) || href.includes('${')) continue;
      const url = new URL(href, `${origin}/${relative}`);
      if (url.origin !== origin) { external.add(url.href); continue; }
      const file = decodeURIComponent(url.pathname.slice(1)) + (url.pathname.endsWith('/') ? 'index.html' : '');
      assert.ok((await stat(path.join(root, file)).catch(() => null))?.isFile(), `Broken rendered link: ${relative} → ${href}`);
      if (url.hash && file.endsWith('.html')) assert.ok(ids.get(file)?.has(decodeURIComponent(url.hash.slice(1))), `Missing rendered anchor: ${relative} → ${href}`);
      report.localLinks++;
    }
    assert.deepEqual(errors, [], `Browser errors @${width}`);
    report.viewports.push({ width, pages: pages.length, errors: 0, overflow: overflows });
    await context.close();
  }
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto(`${origin}/training.html`);
  const plan = await page.locator('#examPlan').innerText();
  for (const text of ['实验室开放教室', '以当期通知为准', '个人面试', '11.7 V']) assert.ok(plan.includes(text), `Missing current rule: ${text}`);
  assert.ok(!plan.includes('61#2162') && !plan.includes('61#2155') && !plan.includes('本次考核没有面试'));
  // 移动菜单：壳上的 <details>，shell.js 负责 aria-expanded
  await page.locator('.jh-menu-toggle').click();
  assert.equal(await page.locator('.jh-menu-toggle').getAttribute('aria-expanded'), 'true');
  await page.locator('.jh-menu-panel a[href="/news.html"]').click();
  await page.waitForURL('**/news.html');
  assert.equal(await page.locator('#newsList .news-item').count(), 11);
  assert.equal(await page.locator('.report-card').count(), 7);
  assert.equal(await page.locator('#showcaseCats .cat-section').count(), 2);
  await page.goto(`${origin}/training.html`);
  assert.equal(await page.locator('#docs .doc-card').count(), 7);
  assert.ok((await page.locator('#currentBar').innerText()).includes('以当期通知为准'));
  const button = page.locator('.btn-done').first();
  const key = await button.getAttribute('data-key');
  await button.click();
  assert.equal(await button.getAttribute('aria-pressed'), 'true');
  await page.reload();
  assert.equal(await page.locator(`.btn-done[data-key="${key}"]`).getAttribute('aria-pressed'), 'true');
  await page.locator('#q').fill('不存在的学习资源');
  assert.equal(await page.locator('#sections .vcard:not(.hide)').count(), 0);
  await page.locator('#q').fill('');
  assert.ok(await page.locator('#sections .vcard:not(.hide)').count() > 0);
  await page.locator('.chip[data-cat="pc"]').click();
  assert.equal(await page.locator('.chip[data-cat="pc"]').getAttribute('aria-pressed'), 'true');
  // 硬件赛道已并入培训页：?track=hw 不再跳转，落在页内硬件板块
  await page.goto(`${origin}/training.html?track=hw#cat-basics`);
  assert.equal(new URL(page.url()).pathname, '/training.html');
  assert.equal(await page.locator('#cat-basics').count(), 1);
  assert.equal(await page.locator('#hw-track [data-role="sections"] .cat-section').count(), 5);
  assert.ok((await page.locator('#hw-roadmap').innerText()).includes('认识元器件'));
  assert.ok(await page.locator('#hw-schedule a[href="assets/docs/hw-training-1.pdf"]').count() > 0, '硬件第一次讲义链接缺失');
  assert.ok(await page.locator('#hw-schedule a[href="assets/docs/hw-training-2.html"]').count() > 0, '硬件第二次讲义链接缺失');
  assert.ok(await page.locator('#docs a[href="assets/docs/hw-training-1.pdf"]').count() > 0, '讲义中心缺硬件讲义');
  assert.ok(await page.locator('#docs a[href="assets/docs/hw-training-2.html"]').count() > 0, '讲义中心缺硬件讲义');
  // 两个资源库各自筛选，互不影响
  await page.locator('#hw-q').fill('不存在的硬件资源');
  assert.equal(await page.locator('#hw-sections .vcard:not(.hide)').count(), 0);
  assert.ok(await page.locator('#sections .vcard:not(.hide)').count() > 0);
  await page.locator('#hw-q').fill('');
  assert.ok(await page.locator('#hw-sections .vcard:not(.hide)').count() > 0);
  await page.goto(`${origin}/training.html?track=hw`);
  assert.equal(new URL(page.url()).pathname, '/training.html');
  assert.equal(await page.locator('.jh-nav .jh-links a').count(), 5);
  await context.close();
  const noJS = await browser.newContext({ javaScriptEnabled: false });
  const staticPage = await noJS.newPage();
  for (const [relative, selector, count] of [['index.html','#newsMini .news-item',3],['news.html','#newsList .news-item',11]]) {
    await staticPage.goto(`${origin}/${relative}`);
    assert.equal(await staticPage.locator(selector).count(), count);
    assert.ok((await staticPage.locator(selector).first().innerText()).includes('2026-11-05'));
  }
  await staticPage.goto(`${origin}/index.html`);
  assert.equal(await staticPage.locator('.honor-band').count(), 1);
  assert.equal(await staticPage.locator('.gallery.snap .g-item').count(), 4);
  assert.equal(await staticPage.locator('.news-grid .news-card').count(), 2);
  assert.equal(await staticPage.locator('footer .fg-brand').count(), 1);
  // 壳导航是纯 CSS：关掉脚本也要在，首页统计数字要是真实数值
  assert.equal(await staticPage.locator('.jh-nav .jh-links a').count(), 5);
  assert.deepEqual(await staticPage.locator('.hero-stats b').allInnerTexts(), ['2006', '20 年', '8 支', '30 人次']);
  await noJS.close();
  report.checks.push('current exam rules', 'mobile menu', 'lecture links', 'persistent check-in', 'search and filters', 'hardware track merged into training page', 'news without JavaScript', 'shell nav and real stats without JavaScript');
  report.externalLinks = [...external].sort();
  if (evidence) await writeFile(path.join(evidence, 'browser-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ viewports: report.viewports, localLinks: report.localLinks, externalLinks: external.size, checks: report.checks }, null, 2));
} finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
