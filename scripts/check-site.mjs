// 导航一致性守卫：整站各页的壳导航（桌面 .jh-links / 移动 .jh-menu-panel）与页脚站内导航 href 序列必须完全一致。
// 背景：v0.3 曾出现「training 页顶栏缺 Wiki 按钮」类漂移（批量脚本未匹配带 active 类的行），
// 该检查并入构建链，页间漂移直接构建失败。
// 重构第三步：站内只有 5 个入口页（首页 / 关于 / 动态 / 培训 / 赛题追踪）外加 /wiki/；
// 硬件赛道已并入培训页，training-hw.html 等旧页不得再出现在 dist 里。
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const pages = ['index.html', 'about.html', 'news.html', 'training.html', 'contest-watch.html', '404.html'];
const ENTRY_PAGES = ['index.html', 'about.html', 'news.html', 'training.html', 'contest-watch.html'];
const RETIRED = ['honors.html', 'showcase.html', 'training-sw.html', 'training-hw.html', 'recruit.html', 'legacy-nav'];
const grab = (html, re) => {
  const m = html.match(re);
  return m ? [...m[0].matchAll(/href="([^"]+)"/g)].map(x => x[1]) : null;
};
const RE_SHELL_TOP = /<nav class="jh-links"[\s\S]*?<\/nav>/;
const RE_SHELL_MOB = /<nav class="jh-menu-panel"[\s\S]*?<\/nav>/;
const RE_SHELL_EXT = /<a class="jh-ext"[\s\S]*?<\/a>/;
const RE_FOOT = /<nav class="fg-col" aria-label="站内导航"[\s\S]*?<\/nav>/;
const RE_SHELL = /<html[^>]*\sdata-shell=/;
const ENTRIES = ['/', '/about.html', '/news.html', '/training.html', '/contest-watch.html'];
const MOBILE_ENTRIES = [...ENTRIES, 'https://heusmartcar.xyz/'];
const EXT = 'https://heusmartcar.xyz/';
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 入口页守卫：dist 根目录只允许 5 个入口页 + 404.html，且没有已下线的页面/目录。
const distTop = await readdir(path.join(root, 'dist'));
for (const name of RETIRED) if (distTop.includes(name)) throw Error(`Retired page still in dist: ${name}`);
const rootPages = distTop.filter(x => x.endsWith('.html')).sort();
const expected = [...ENTRY_PAGES, '404.html'].sort();
if (!eq(rootPages, expected)) throw Error(`dist entry pages: ${rootPages.join(',')} != ${expected.join(',')}`);
if (!distTop.includes('wiki')) throw Error('Missing /wiki/ in dist');
console.log(`Entry pages checked: ${ENTRY_PAGES.length} entries + /wiki/ (no retired pages).`);

// 下线页面名不得再出现在任何 dist HTML 里（含注释与文本）。
const htmlFiles = [];
async function collect(dir = '') {
  for (const entry of await readdir(path.join(root, 'dist', dir), { withFileTypes: true })) {
    const relative = path.posix.join(dir, entry.name);
    if (entry.isDirectory()) await collect(relative);
    else if (entry.name.endsWith('.html')) htmlFiles.push(relative);
  }
}
await collect();
for (const relative of htmlFiles) {
  const text = await readFile(path.join(root, 'dist', relative), 'utf8');
  for (const name of RETIRED) if (text.includes(name)) throw Error(`Retired page referenced in ${relative}: ${name}`);
}
console.log(`No retired page references across ${htmlFiles.length} dist HTML files.`);

const html = new Map();
for (const p of pages) html.set(p, await readFile(path.join(root, 'dist', p), 'utf8'));

let ref = null;
for (const p of pages) {
  const page = html.get(p);
  if (!RE_SHELL.test(page)) throw Error(`Page not on the glass shell (missing data-shell): ${p}`);
  const top = grab(page, RE_SHELL_TOP);
  const mob = grab(page, RE_SHELL_MOB);
  const ext = grab(page, RE_SHELL_EXT);
  const foot = grab(page, RE_FOOT); // 404 等极简页允许无页脚导航
  if (!top || !mob || !ext) throw Error(`Shell nav block missing (jh-links/jh-menu-panel/jh-ext) in ${p}`);
  if (!eq(top, ENTRIES)) throw Error(`Shell entries in ${p}: ${top.join(',')} != ${ENTRIES.join(',')}`);
  if (!eq(mob, MOBILE_ENTRIES)) throw Error(`Shell mobile entries in ${p}: ${mob.join(',')} != ${MOBILE_ENTRIES.join(',')}`);
  if (!eq(ext, [EXT])) throw Error(`Shell external entry in ${p}: ${ext.join(',')}`);
  if (foot) {
    if (!ref) ref = { page: p, foot };
    else if (!eq(foot, ref.foot)) throw Error(`Footer nav drift in ${p} vs ${ref.page}`);
  }
}
console.log(`Nav consistency checked across ${pages.length} shell pages (5 entries + external hub).`);
