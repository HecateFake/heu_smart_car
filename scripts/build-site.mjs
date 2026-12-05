// 实验室整站构建适配：把 site/（济海追风完整官网）并入 wiki 构建产物 dist/
// 布局约定：
//   /      = 实验室完整官网（site/index.html，五个入口：首页 / 关于 / 动态 / 培训 / 赛题追踪）
//   /wiki/ = 社团 Wiki（build-wiki 生成，保持不变）
// 原硬件学习导航单页（/legacy-nav/）已下线：build-wiki 不再生成它，这里也不再搬移。
// 脚本幂等：可重复运行。
import { cp, readdir } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const dist = path.join(root, 'dist');
const site = path.join(root, 'site');

for (const entry of await readdir(site)) {
  await cp(path.join(site, entry), path.join(dist, entry), { recursive: true, force: true });
}

console.log('Site merged: / = full lab site (5 entries), /wiki/ = wiki.');
