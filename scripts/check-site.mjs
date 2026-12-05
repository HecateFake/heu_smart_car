// 导航一致性守卫：整站各页的顶栏 / 移动菜单 / 页脚站内导航 href 序列必须完全一致。
// 背景：v0.3 曾出现「training 页顶栏缺 Wiki 按钮」类漂移（批量脚本未匹配带 active 类的行），
// 该检查并入构建链，页间漂移直接构建失败。
// 重构第一步：index.html 与 contest-watch.html 换成了顶部玻璃壳（三个顶级入口），
// 这两页改查壳导航；其余页面仍查 topnav / mobile-nav。页脚站内导航照旧全站一致。
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const pages = ['index.html', 'about.html', 'news.html', 'honors.html', 'showcase.html', 'training.html', 'training-sw.html', 'training-hw.html', 'contest-watch.html', '404.html'];
const grab = (html, re) => {
  const m = html.match(re);
  return m ? [...m[0].matchAll(/href="([^"]+)"/g)].map(x => x[1]) : null;
};
const RE_TOP = /<nav class="topnav"[\s\S]*?<\/nav>/;
const RE_MOB = /<nav class="mobile-nav"[\s\S]*?<\/nav>/;
const RE_SHELL_TOP = /<nav class="jh-links"[\s\S]*?<\/nav>/;
const RE_SHELL_MOB = /<nav class="jh-menu-panel"[\s\S]*?<\/nav>/;
const RE_FOOT = /<nav class="fg-col" aria-label="站内导航"[\s\S]*?<\/nav>/;
const RE_SHELL = /<html[^>]*\sdata-shell=/;
const SHELL_ENTRIES = ['https://heusmartcar.xyz/', '/', '/contest-watch.html'];
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const html = new Map();
for (const p of pages) html.set(p, await readFile(path.join(root, 'dist', p), 'utf8'));

let ref = null;
for (const p of pages) {
  const page = html.get(p);
  if (RE_SHELL.test(page)) continue;
  const top = grab(page, RE_TOP);
  const mob = grab(page, RE_MOB);
  const foot = grab(page, RE_FOOT); // 404 等极简页允许无页脚导航
  if (!top || !mob) throw Error(`Nav block missing (topnav/mobile-nav) in ${p}`);
  if (!ref) { ref = { page: p, top, mob, foot }; continue; }
  if (!eq(top, ref.top)) throw Error(`Topnav drift in ${p} vs ${ref.page}: ${top.join(',')} != ${ref.top.join(',')}`);
  if (!eq(mob, ref.mob)) throw Error(`Mobile nav drift in ${p} vs ${ref.page}`);
  if (foot && ref.foot && !eq(foot, ref.foot)) throw Error(`Footer nav drift in ${p} vs ${ref.page}`);
}
let shellCount = 0;
for (const p of pages) {
  const page = html.get(p);
  if (!RE_SHELL.test(page)) continue;
  shellCount++;
  const top = grab(page, RE_SHELL_TOP);
  const mob = grab(page, RE_SHELL_MOB);
  const foot = grab(page, RE_FOOT);
  if (!top || !mob) throw Error(`Shell nav block missing (jh-links/jh-menu-panel) in ${p}`);
  if (!eq(top, SHELL_ENTRIES)) throw Error(`Shell entries in ${p}: ${top.join(',')} != ${SHELL_ENTRIES.join(',')}`);
  if (!eq(mob, SHELL_ENTRIES)) throw Error(`Shell mobile entries in ${p}: ${mob.join(',')} != ${SHELL_ENTRIES.join(',')}`);
  if (foot && ref?.foot && !eq(foot, ref.foot)) throw Error(`Footer nav drift in ${p} vs ${ref.page}`);
}
console.log(`Nav consistency checked across ${pages.length} pages (${shellCount} of them on the glass shell).`);
