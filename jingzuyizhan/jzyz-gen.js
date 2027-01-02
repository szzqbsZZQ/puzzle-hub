/* ============================================================
 * 竞逐弈战 · 与比赛规格相同的随机盘面生成器
 *   热身1 明灯迷局：25×25 点灯（. 白 / # 无数字黑 / 0-4 数字黑）
 *   热身2 数字迷阵：15×15 数织（行列相邻黑块长度线索）
 *   热身3 珍珑棋局：12×12 格点单环（W 直穿 / B 转弯 / . 无圆）
 * 三者的判对均按规则进行（与官方一致），因此只需保证生成盘面有解。
 * ============================================================ */
(function (global) {
  'use strict';

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rng) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  /* ---------- 热身1：25×25 点灯 ---------- */
  function akari25(seed) {
    const N = 25, M = N * N;
    const rng = mulberry32(seed || Date.now());
    for (let attempt = 0; attempt < 40; attempt++) {
      const black = new Uint8Array(M);
      // 随机散布黑格（约 14%）
      const target = 78 + Math.floor(rng() * 26);
      let placed = 0, guard = 0;
      while (placed < target && guard++ < 4000) {
        const p = Math.floor(rng() * M);
        if (black[p]) continue;
        black[p] = 1; placed++;
      }
      // 水平段与垂直段编号
      const hSeg = new Int16Array(M).fill(-1), vSeg = new Int16Array(M).fill(-1);
      const hLen = [], vLen = [];
      for (let r = 0; r < N; r++) {
        let cur = -1;
        for (let c = 0; c < N; c++) {
          const p = r * N + c;
          if (black[p]) { cur = -1; continue; }
          if (cur < 0) { cur = hLen.length; hLen.push(0); }
          hSeg[p] = cur; hLen[cur]++;
        }
      }
      for (let c = 0; c < N; c++) {
        let cur = -1;
        for (let r = 0; r < N; r++) {
          const p = r * N + c;
          if (black[p]) { cur = -1; continue; }
          if (cur < 0) { cur = vLen.length; vLen.push(0); }
          vSeg[p] = cur; vLen[cur]++;
        }
      }
      // 贪心 + 随机重启求解：每段最多 1 灯，每个白格至少被其水平段或垂直段的灯照亮
      const lamps = new Uint8Array(M);
      const hUsed = new Uint8Array(hLen.length), vUsed = new Uint8Array(vLen.length);
      const hLit = new Uint8Array(hLen.length), vLit = new Uint8Array(vLen.length);
      const whites = [];
      for (let p = 0; p < M; p++) if (!black[p]) whites.push(p);
      let ok = true;
      for (let round = 0; round < 3; round++) {
        lamps.fill(0); hUsed.fill(0); vUsed.fill(0); hLit.fill(0); vLit.fill(0);
        const order = shuffle(whites.slice(), rng);
        for (const p of order) {
          const h = hSeg[p], v = vSeg[p];
          if (hLit[h] || vLit[v]) continue;
          const canH = !hUsed[h], canV = !vUsed[v];
          if (!canH && !canV) { ok = false; break; }
          const chooseH = canH && (!canV || rng() < 0.5);
          lamps[p] = 1;
          if (chooseH) { hUsed[h] = 1; hLit[h] = 1; vLit[v] = 1; }
          else { vUsed[v] = 1; vLit[v] = 1; hLit[h] = 1; }
        }
        if (ok) break;
      }
      if (!ok) continue;
      // 根据解给黑格标数字，部分隐藏为无数字黑格
      const grid = new Array(M);
      for (let p = 0; p < M; p++) {
        if (!black[p]) { grid[p] = '.'; continue; }
        const r = Math.floor(p / N), c = p % N;
        let cnt = 0;
        if (r > 0 && lamps[p - N]) cnt++;
        if (r < N - 1 && lamps[p + N]) cnt++;
        if (c > 0 && lamps[p - 1]) cnt++;
        if (c < N - 1 && lamps[p + 1]) cnt++;
        grid[p] = (rng() < 0.35 || cnt === 0) ? '#' : String(cnt);
      }
      return grid.join('');
    }
    return global.JZYZ_ARCHIVE.warm1.grid;
  }

  /* ---------- 热身2：15×15 数织 ---------- */
  function clueOf(bits) {
    const runs = bits.match(/1+/g) || [];
    return runs.map(s => s.length);
  }
  function nonogram15(seed) {
    const N = 15;
    const rng = mulberry32(seed || Date.now());
    const cells = new Uint8Array(N * N);
    for (let i = 0; i < N * N; i++) cells[i] = rng() < 0.52 ? 1 : 0;
    const rows = [], cols = [];
    for (let r = 0; r < N; r++) {
      let s = '';
      for (let c = 0; c < N; c++) s += cells[r * N + c] ? '1' : '0';
      rows.push(clueOf(s).join(' ') || '0');
    }
    for (let c = 0; c < N; c++) {
      let s = '';
      for (let r = 0; r < N; r++) s += cells[r * N + c] ? '1' : '0';
      cols.push(clueOf(s).join(' ') || '0');
    }
    return { rows: rows, cols: cols };
  }

  /* ---------- 热身3：12×12 格点单环 ---------- */
  function loop12(seed) {
    const N = 12;
    const rng = mulberry32(seed || Date.now());
    const DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    for (let attempt = 0; attempt < 300; attempt++) {
      const sr = 1 + Math.floor(rng() * (N - 2));
      const sc = 1 + Math.floor(rng() * (N - 2));
      const start = sr * N + sc;
      const targetLen = 18 + Math.floor(rng() * 36);
      const visited = new Uint8Array(N * N);
      const path = [start];
      visited[start] = 1;
      let found = false;
      function dfs(cur, depth) {
        if (found || depth > targetLen) return;
        const r = Math.floor(cur / N), c = cur % N;
        const dirs = shuffle(DIRS.slice(), rng);
        for (const [dr, dc] of dirs) {
          const nr = r + dr, nc = c + dc;
          if (nr < 0 || nr >= N || nc < 0 || nc >= N) continue;
          const np = nr * N + nc;
          if (np === start) {
            if (depth >= 6) { path.push(start); found = true; }
            return;
          }
          if (visited[np] || depth + 1 >= targetLen) continue;
          visited[np] = 1; path.push(np);
          dfs(np, depth + 1);
          if (found) return;
          path.pop(); visited[np] = 0;
        }
      }
      dfs(start, 0);
      if (!found) continue;
      const grid = new Array(N * N).fill('.');
      // 环上每个点：进入方向与离开方向相同则直穿(W)，否则转弯(B)
      for (let i = 1; i < path.length - 1; i++) {
        const a = path[i - 1], b = path[i], c = path[i + 1];
        const straight = (a + c === 2 * b);
        grid[b] = straight ? 'W' : 'B';
      }
      return { grid: grid.join(''), path: path };
    }
    return { grid: global.JZYZ_ARCHIVE.warm3.grid, path: [] };
  }

  global.JZYZ_GEN = {
    mulberry32: mulberry32,
    akari25: akari25,
    nonogram15: nonogram15,
    loop12: loop12,
  };
})(window);
