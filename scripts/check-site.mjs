// 导航一致性守卫：整站各页的壳导航（桌面 .jh-links / 移动 .jh-menu-panel）与页脚站内导航 href 序列必须完全一致。
// 背景：v0.3 曾出现「training 页顶栏缺 Wiki 按钮」类漂移（批量脚本未匹配带 active 类的行），
// 该检查并入构建链，页间漂移直接构建失败。
// 重构第二步：全部页面都在顶部玻璃壳上，站内导航收敛为五个入口
// （首页 / 关于 / 动态 / 培训 / 赛题追踪），中转站是跨站入口，只出现在次级位置和移动菜单。
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const pages = ['index.html', 'about.html', 'news.html', 'training.html', 'training-hw.html', 'contest-watch.html', '404.html'];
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
