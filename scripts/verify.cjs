#!/usr/bin/env node
/* ============================================================
 * 脑力大世界 · 发布前零依赖校验
 * 用法：node scripts/verify.cjs [--live https://szzqbszzq.github.io/puzzle-hub]
 * 退出码：0 = 通过；1 = 存在错误
 * ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
let errors = 0;
let warnings = 0;
const fail = (m) => { errors++; console.error('  [ERROR] ' + m); };
const warn = (m) => { warnings++; console.log('  [WARN]  ' + m); };
const ok = (m) => console.log('  [OK]    ' + m);

function walk(dir, ext) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p, ext));
    else if (!ext || e.name.endsWith(ext)) out.push(p);
  }
  return out;
}
const rel = (p) => path.relative(ROOT, p).replace(/\\/g, '/');

/* 1. JS 语法 */
console.log('\n[1/6] JS 语法检查');
const jsFiles = walk(path.join(ROOT, 'js'), '.js');
let jsOk = 0;
for (const f of jsFiles) {
  try {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
    jsOk++;
  } catch (e) {
    fail(rel(f) + ' 语法错误: ' + String(e.stderr || e.message).split('\n')[0]);
  }
}
ok(`${jsOk}/${jsFiles.length} 个 JS 文件通过语法检查`);

/* 2. HTML 本地资源引用 */
console.log('\n[2/6] HTML 资源引用');
const htmlFiles = walk(ROOT, '.html');
let refCount = 0;
for (const f of htmlFiles) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const u = m[1].split('#')[0].split('?')[0];
    if (!u || /^(https?:|mailto:|data:|\/\/)/.test(u)) continue;
    refCount++;
    if (!fs.existsSync(path.join(ROOT, u))) fail(`${rel(f)} 引用不存在的资源: ${u}`);
  }
}
ok(`${htmlFiles.length} 个 HTML，${refCount} 处本地引用全部存在`);

/* 3. 脚本加载顺序契约 */
console.log('\n[3/6] 脚本加载顺序契约');
const ORDER_RULES = [
  ['js/vendor/supabase.js', 'js/config.js'],
  ['js/config.js', 'js/store.js'],
  ['js/config.js', 'js/common.js'],
  ['js/akari.js', 'js/mp-lightup.js'],
  ['js/net.js', 'js/multiplayer.js'],
  ['js/game-ui.js', 'js/multiplayer.js'],
];
let ruleChecks = 0;
for (const f of htmlFiles) {
  const src = fs.readFileSync(f, 'utf8');
  const scripts = [...src.matchAll(/<script[^>]*src="([^"]+)"/g)].map(m => m[1]);
  for (const [before, after] of ORDER_RULES) {
    const i = scripts.indexOf(before), j = scripts.indexOf(after);
    if (i < 0 || j < 0) continue;
    ruleChecks++;
    if (i > j) fail(`${rel(f)} 加载顺序错误：${before} 必须在 ${after} 之前`);
  }
}
ok(`${ruleChecks} 项顺序约束全部满足`);

/* 4. 配置形态（不输出密钥正文） */
console.log('\n[4/6] 配置形态');
const cfg = fs.readFileSync(path.join(ROOT, 'js/config.js'), 'utf8');
const url = (cfg.match(/url:\s*'([^']*)'/) || [])[1] || '';
const key = (cfg.match(/anonKey:\s*'([^']*)'/) || [])[1] || '';
const bucket = (cfg.match(/bucket:\s*'([^']*)'/) || [])[1] || '';
if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)) fail('config.js 的 url 不是有效的 Supabase 项目地址');
if (!key || /YOUR_|eyJhbGciOi\.\.\./.test(key)) fail('config.js 的 anonKey 仍为占位符');
if (!bucket) warn('config.js 未设置 bucket');
if (url && key && !/YOUR_/.test(url + key)) ok('生产模式配置就绪（密钥内容不展示）');
if (/service_role/i.test(cfg)) warn('config.js 中出现 service_role 字样，请确认未误填服务端密钥');

/* 5. SQL 迁移脚本齐备性 */
console.log('\n[5/6] SQL 迁移脚本');
const SQLS = ['supabase-setup.sql', 'upgrade-phase2.sql', 'upgrade-phase3.sql', 'upgrade-phase4.sql', 'seed-challenges.sql', 'seed-lightup.sql', 'seed-lightup-mass.sql', 'GRANT-FIX.sql'];
const missingSql = SQLS.filter(s => !fs.existsSync(path.join(ROOT, s)));
if (missingSql.length) fail('缺失 SQL 脚本: ' + missingSql.join(', '));
else ok(`${SQLS.length} 个 SQL 脚本齐备`);

/* 6. 可选：线上与本地一致性 */
(async () => {
  console.log('\n[6/6] 线上一致性');
  const liveIdx = process.argv.indexOf('--live');
  if (liveIdx >= 0) {
    const base = (process.argv[liveIdx + 1] || '').replace(/\/$/, '');
    if (!base) fail('--live 缺少基地址');
    else {
      const norm = s => s.replace(/\r\n/g, '\n').trim();
      for (const f of ['index.html', 'README.md', 'js/config.js', 'js/multiplayer.js']) {
        try {
          const res = await fetch(base + '/' + f);
          if (!res.ok) { fail(`线上 ${f} 返回 ${res.status}`); continue; }
          const remote = norm(await res.text());
          const local = norm(fs.readFileSync(path.join(ROOT, f), 'utf8'));
          if (remote === local) ok(`线上与本地一致: ${f}`);
          else warn(`线上与本地不一致: ${f}（可能尚未推送或有 CDN 缓存）`);
        } catch (e) { fail(`无法拉取线上 ${f}: ${e.message}`); }
      }
    }
  } else {
    ok('未指定 --live，跳过线上比对');
  }

  console.log(`\n结果：${errors} 个错误，${warnings} 个警告`);
  process.exit(errors ? 1 : 0);
})();
