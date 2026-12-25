#!/usr/bin/env node
/* ============================================================
 * 联机协议与反作弊回归测试（零依赖，Node 18+）
 * 覆盖：信封去重、点灯伪胜拦截、无效解法拦截、房主权威校验、白格约束
 * 用法：node scripts/test-mp.cjs
 * ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(cond, timeout = 800) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (cond()) return true;
    await sleep(10);
  }
  return !!cond();
}

/* ---------- 浏览器环境桩 ---------- */
const channels = new Map(); // name -> Set<MockBC>
class MockBC {
  constructor(name) {
    this.name = name;
    this.onmessage = null;
    this._closed = false;
    if (!channels.has(name)) channels.set(name, new Set());
    channels.get(name).add(this);
  }
  postMessage(data) {
    if (this._closed) return;
    const msg = JSON.parse(JSON.stringify(data));
    setImmediate(() => {
      const set = channels.get(this.name);
      if (!set) return;
      for (const inst of set) {
        if (inst === this || inst._closed || typeof inst.onmessage !== 'function') continue;
        inst.onmessage({ data: JSON.parse(JSON.stringify(msg)) });
      }
    });
  }
  close() { this._closed = true; channels.get(this.name).delete(this); }
}
function makeStore() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}
function makeSandbox() {
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval, setImmediate,
    BroadcastChannel: MockBC,
    sessionStorage: makeStore(),
    localStorage: makeStore(),
    IS_DEMO_MODE: true,
    document: {
      addEventListener() {},
      createElement() { return { className: '', textContent: '', parentNode: null }; },
      body: { classList: { add() {}, remove() {}, toggle() {} }, appendChild() {} },
    },
    addEventListener() {},
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const f of ['js/akari.js', 'js/net.js', 'js/mp-lightup.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), sandbox, { filename: f });
  }
  return sandbox;
}

/* ---------- 断言与统计 ---------- */
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? ' — ' + detail : ''}`); }
}
function mockMount() {
  return {
    innerHTML: '',
    querySelector: () => null,
    querySelectorAll: () => [],
    appendChild() {},
    contains: () => false,
  };
}

(async () => {
  const sb = makeSandbox();
  // class / let 在 vm 中属于全局词法环境，不挂到 sandbox 对象上，需在上下文内取出
  vm.runInContext('window.__T = { NetRoom, MPLightup, validateSolution, normalizeGrid };', sb);
  const { NetRoom, MPLightup, validateSolution, normalizeGrid } = sb.__T;
  const cleaned = [];

  /* ---------- 1. 白格约束（validateSolution） ---------- */
  console.log('\n[1] 点灯解法校验 · 灯泡必须落在白格');
  const g = normalizeGrid([['w', 'b'], ['w', 'w']]);
  check('黑格放灯泡被拒绝', validateSolution(g, new Set(['0,1'])).solved === false);
  check('越界坐标被拒绝', validateSolution(g, new Set(['9,9'])).solved === false);
  check('合法解通过', validateSolution(g, new Set(['1,0'])).solved === true);

  /* ---------- 2. 信封去重（NetRoom） ---------- */
  console.log('\n[2] NetRoom 信封序号去重');
  const r1 = new NetRoom('DEDUP1', { id: 'a', name: 'A' }, 'host');
  const r2 = new NetRoom('DEDUP1', { id: 'b', name: 'B' }, 'guest');
  await r1.init(); await r2.init();
  cleaned.push(r1, r2);
  const got = [];
  r2.onMessage((env) => { if (env.t === 'probe') got.push(env.seq); });
  const attacker = new MockBC('puzzlehub-room-DEDUP1');
  attacker.postMessage({ from: 'evil', t: 'probe', seq: 1, data: {} });
  attacker.postMessage({ from: 'evil', t: 'probe', seq: 1, data: {} });
  attacker.postMessage({ from: 'evil', t: 'probe', seq: 2, data: {} });
  await sleep(60);
  check('重复 seq 只处理一次', got.length === 2 && got[0] === 1 && got[1] === 2, JSON.stringify(got));
  r2.onPeers(() => {});

  /* ---------- 3. 点灯竞速：房主权威与反作弊 ---------- */
  console.log('\n[3] 点灯竞速 · 房主权威验证');
  const puzzle = { grid: [['w', 'w'], ['w', 'w']] }; // 2x2 全白，解为 {(0,0),(1,1)} 或 {(0,1),(1,0)}
  let hostEnd = null, guestEnd = null;
  const hostRace = MPLightup.createRace({
    room: r1, mount: mockMount(), me: { id: 'h', name: '房主' },
    seats: [{ sid: r1.sid, name: '房主' }, { sid: r2.sid, name: '访客' }],
    puzzle, isHost: true, hostSid: r1.sid, onEnd: (r) => { hostEnd = r; },
  });
  const guestRace = MPLightup.createRace({
    room: r2, mount: mockMount(), me: { id: 'g', name: '访客' },
    seats: [{ sid: r1.sid, name: '房主' }, { sid: r2.sid, name: '访客' }],
    puzzle, isHost: false, hostSid: r1.sid, onEnd: (r) => { guestEnd = r; },
  });
  hostRace.start(); guestRace.start();
  await sleep(30);

  // 3a 第三方伪造 lu_verified / 旧 lu_solved
  const evil = new MockBC('puzzlehub-room-DEDUP1');
  evil.postMessage({ from: 'evil', t: 'lu_verified', seq: 1, data: { id: 'evil', name: '作弊者', moves: 0, ms: 1 } });
  evil.postMessage({ from: 'evil', t: 'lu_solved', seq: 2, data: { id: 'evil', name: '作弊者', moves: 0, ms: 1 } });
  await sleep(50);
  check('伪造 lu_verified/lu_solved 无法结束对局', hostEnd === null && guestEnd === null);

  // 3b 访客提交无效解法（只放一颗灯泡）：本地校验即拦截，不应进入待验证
  guestRace.setBulbs(['0,0']);
  guestRace.submit();
  await sleep(80);
  check('访客本地拦截无效解法', hostEnd === null && guestEnd === null && guestRace.getState().pendingSubmit === false);

  // 3b2 恶意客户端绕过本地校验，冒充已入座访客直接广播无效 lu_submit
  evil.postMessage({
    from: r2.sid, t: 'lu_submit', seq: 999,
    data: { id: r2.sid, name: '访客', moves: 1, ms: 1, bulbs: ['0,0'] },
  });
  await sleep(80);
  check('房主拒绝绕过本地校验的无效提交', hostEnd === null && guestEnd === null);

  // 3c 访客提交正确解法
  guestRace.setBulbs(['0,0', '1,1']);
  guestRace.submit();
  const done = await waitFor(() => hostEnd && guestEnd, 1000);
  check('访客正确解法经房主验证后双方结算', done, `hostEnd=${!!hostEnd}, guestEnd=${!!guestEnd}`);
  check('胜者判定为访客', !!guestEnd && guestEnd.win === true && guestEnd.winner && guestEnd.winner.name === '访客');
  check('房主侧记录同一胜者', !!hostEnd && hostEnd.win === false && hostEnd.winner && hostEnd.winner.name === '访客');
  check('房主自身的未提交状态未被误判', hostRace.getState().finished === true);

  // 3d 房主自己解题直接结算并广播
  const r3 = new NetRoom('RACE02', { id: 'h2', name: '房主2' }, 'host');
  const r4 = new NetRoom('RACE02', { id: 'g2', name: '访客2' }, 'guest');
  await r3.init(); await r4.init();
  cleaned.push(r3, r4);
  let h2 = null, g2 = null;
  const hRace2 = MPLightup.createRace({
    room: r3, mount: mockMount(), me: { id: 'h2', name: '房主2' },
    seats: [{ sid: r3.sid, name: '房主2' }, { sid: r4.sid, name: '访客2' }],
    puzzle, isHost: true, hostSid: r3.sid, onEnd: (r) => { h2 = r; },
  });
  const gRace2 = MPLightup.createRace({
    room: r4, mount: mockMount(), me: { id: 'g2', name: '访客2' },
    seats: [{ sid: r3.sid, name: '房主2' }, { sid: r4.sid, name: '访客2' }],
    puzzle, isHost: false, hostSid: r3.sid, onEnd: (r) => { g2 = r; },
  });
  hRace2.start(); gRace2.start();
  await sleep(30);
  hRace2.setBulbs(['0,1', '1,0']);
  hRace2.submit();
  const done2 = await waitFor(() => h2 && g2, 1000);
  check('房主解题后访客收到权威结果', done2 && h2.win === true && g2.win === false && g2.winner && g2.winner.name === '房主2');

  /* ---------- 收尾 ---------- */
  for (const r of cleaned) { try { r.close(); } catch (e) {} }
  for (const rc of [hostRace, guestRace, hRace2, gRace2]) { try { rc.destroy(); } catch (e) {} }
  try { attacker.close(); evil.close(); } catch (e) {}

  console.log(`\n结果：${passed} 通过，${failed} 失败`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
