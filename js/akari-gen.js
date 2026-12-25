/* ============================================================
 * Akari 确定性自动出题引擎（客户端生成，无需手动添加题目）
 * 输入 6 位题目码 + 盘面尺寸 + 难度 -> 唯一解点灯题
 * 依赖：akari.js（normalizeGrid / validateSolution）
 * ============================================================ */
(function (global) {
  'use strict';

  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const DIRS = [[0, 1], [0, -1], [1, 0], [-1, 0]];

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function codeToSeed(code) {
    const s = String(code || 'SFT001').toUpperCase();
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    }
    return h >>> 0;
  }

  function randomCode() {
    let s = '';
    for (let i = 0; i < 6; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    return s;
  }

  function shuffle(arr, rng) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  /** 精确求解器：最多找 limit 个解，返回 {count, solutions, solution} */
  function countSolutions(grid, limit, rng) {
    limit = limit || 2;
    const R = grid.length, C = grid[0] ? grid[0].length : R;
    const idx = [];
    const cells = [];
    for (let r = 0; r < R; r++) {
      idx[r] = new Array(C).fill(-1);
      for (let c = 0; c < C; c++) {
        if (grid[r][c].type === 'white') {
          idx[r][c] = cells.length;
          cells.push({ r: r, c: c });
        }
      }
    }
    const m = cells.length;
    // 每个白格可见的同段白格（含自身）
    const vis = new Array(m);
    for (let i = 0; i < m; i++) {
      const r = cells[i].r, c = cells[i].c;
      const list = [i];
      for (const d of DIRS) {
        let rr = r + d[0], cc = c + d[1];
        while (rr >= 0 && rr < R && cc >= 0 && cc < C && grid[rr][cc].type === 'white') {
          list.push(idx[rr][cc]);
          rr += d[0]; cc += d[1];
        }
      }
      vis[i] = list;
    }
    // 数字黑格约束
    const nums = [];
    const cellNums = Array.from({ length: m }, () => []);
    for (let r = 0; r < R; r++) {
      for (let c = 0; c < C; c++) {
        if (grid[r][c].type !== 'number') continue;
        const adj = [];
        for (const d of DIRS) {
          const rr = r + d[0], cc = c + d[1];
          if (rr >= 0 && rr < R && cc >= 0 && cc < C && idx[rr][cc] >= 0) adj.push(idx[rr][cc]);
        }
        const ni = nums.length;
        nums.push({ adj: adj, val: grid[r][c].value });
        adj.forEach(ci => cellNums[ci].push(ni));
      }
    }
    const found = [];
    const seen = new Set();
    const inBulbs = new Uint8Array(m);

    function canPut(j, cnt) {
      if (inBulbs[j]) return false;
      const vj = vis[j];
      for (let y = 0; y < vj.length; y++) if (inBulbs[vj[y]]) return false;
      const ns = cellNums[j];
      for (let y = 0; y < ns.length; y++) if (cnt[ns[y]] >= nums[ns[y]].val) return false;
      return true;
    }
    function dfs(bulbs, litBy, cnt) {
      if (found.length >= limit) return;
      // 数字约束可行性剪枝：剩余可放灯位必须够补足缺口
      for (let k = 0; k < nums.length; k++) {
        const need = nums[k].val - cnt[k];
        if (need <= 0) continue;
        let room = 0;
        const adj = nums[k].adj;
        for (let x = 0; x < adj.length; x++) if (canPut(adj[x], cnt)) room++;
        if (room < need) return;
      }
      // MRV：选候选灯位最少的未照亮白格
      let u = -1, best = 999, bestCand = null;
      for (let i = 0; i < m; i++) {
        if (litBy[i] > 0) continue;
        const cand = [];
        const vi = vis[i];
        for (let x = 0; x < vi.length; x++) if (canPut(vi[x], cnt)) cand.push(vi[x]);
        if (!cand.length) return;
        if (cand.length < best) {
          best = cand.length; u = i; bestCand = cand;
          if (best === 1) break;
        }
      }
      if (u < 0) {
        const key = bulbs.slice().sort((a, b) => a - b).join(',');
        if (seen.has(key)) return;
        seen.add(key);
        found.push(bulbs.map(i => ({ r: cells[i].r, c: cells[i].c })));
        return;
      }
      if (rng && bestCand.length > 1) shuffle(bestCand, rng);
      for (let k = 0; k < bestCand.length; k++) {
        const j = bestCand[k];
        if (!canPut(j, cnt)) continue;
        const vj = vis[j], ns = cellNums[j];
        const nl = litBy.slice(), nc = cnt.slice();
        for (let x = 0; x < vj.length; x++) nl[vj[x]] += 1;
        for (let x = 0; x < ns.length; x++) nc[ns[x]] += 1;
        inBulbs[j] = 1;
        bulbs.push(j);
        dfs(bulbs, nl, nc);
        bulbs.pop();
        inBulbs[j] = 0;
        if (found.length >= limit) return;
      }
    }
    dfs([], new Int16Array(m), new Int16Array(nums.length));
    return { count: found.length, solutions: found, solution: found[0] || null };
  }

  /** 归一化棋盘转题库存储格式：{t:'w'} / {t:'b'} / {t:'n',v:k} */
  function gridToBank(grid) {
    return grid.map(row => row.map(cell => {
      if (cell.type === 'white') return { t: 'w' };
      if (cell.type === 'number') return { t: 'n', v: cell.value };
      return { t: 'b' };
    }));
  }

  function adjacentBulbs(grid, r, c, bulbKeys) {
    let v = 0;
    for (const d of DIRS) {
      const rr = r + d[0], cc = c + d[1];
      if (bulbKeys.has(rr + ',' + cc)) v++;
    }
    return v;
  }

  /**
   * 由种子生成唯一解 Akari 题；保证 code + 尺寸 + difficulty 结果完全确定
   * 兼容两种调用：
   *   generateAkari(size, code, difficulty)             // 方形
   *   generateAkari(cols, rows, code, difficulty)       // 自由宽×高
   */
  function generateAkari(cols, rows, code, difficulty) {
    if (typeof rows === 'string' || rows == null) {
      difficulty = code;
      code = rows;
      rows = cols;
    }
    cols = Math.max(4, Math.min(14, Number(cols) || 6));
    rows = Math.max(4, Math.min(14, Number(rows) || cols));
    difficulty = difficulty || 'normal';
    const baseSeed = codeToSeed(String(code) + '|' + cols + 'x' + rows + '|' + difficulty);
    const blackRate = { easy: 0.10, normal: 0.14, hard: 0.18 }[difficulty] || 0.14;
    const hideRate = { easy: 0.22, normal: 0.42, hard: 0.62 }[difficulty] || 0.42;

    for (let attempt = 0; attempt < 30; attempt++) {
      const rng = mulberry32((baseSeed + Math.imul(attempt + 1, 2654435761)) >>> 0);
      const grid = [];
      for (let r = 0; r < rows; r++) {
        const row = [];
        for (let c = 0; c < cols; c++) {
          row.push(rng() < blackRate ? { type: 'black' } : { type: 'white' });
        }
        grid.push(row);
      }
      const first = countSolutions(grid, 1, rng);
      const sol = first.solution;
      if (!sol || sol.length < 2) continue;
      const bulbKeys = new Set(sol.map(p => p.r + ',' + p.c));

      // 黑格全部标为数字
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (grid[r][c].type === 'black') {
            grid[r][c] = { type: 'number', value: adjacentBulbs(grid, r, c, bulbKeys) };
          }
        }
      }

      // 反例消除：把替代解独有的灯位变成带数字的黑格，直到唯一解
      let unique = false;
      for (let iter = 0; iter < 45; iter++) {
        const res = countSolutions(grid, 2);
        if (res.count === 1) { unique = true; break; }
        const s2 = res.solutions[1];
        const cand = s2.filter(p => !bulbKeys.has(p.r + ',' + p.c));
        shuffle(cand, rng);
        let changed = false;
        for (const p of cand) {
          if (grid[p.r][p.c].type !== 'white') continue;
          const v = adjacentBulbs(grid, p.r, p.c, bulbKeys);
          grid[p.r][p.c] = { type: 'number', value: v };
          if (validateSolution(grid, bulbKeys).solved) { changed = true; break; }
          grid[p.r][p.c] = { type: 'white' };
        }
        if (!changed) break;
      }
      if (!unique) continue;

      // 尝试把部分数字改回无数字黑格，保持唯一解（更贴近真实谜题）
      const candidates = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (grid[r][c].type === 'number') candidates.push({ r: r, c: c, v: grid[r][c].value });
        }
      }
      shuffle(candidates, rng);
      let hidden = 0;
      for (const cell of candidates) {
        if (hidden >= 10) break;
        if (rng() > hideRate) continue;
        grid[cell.r][cell.c] = { type: 'black' };
        if (countSolutions(grid, 2).count === 1) hidden++;
        else grid[cell.r][cell.c] = { type: 'number', value: cell.v };
      }
      return gridToBank(grid);
    }
    return null;
  }

  global.AkariGen = {
    mulberry32: mulberry32,
    codeToSeed: codeToSeed,
    randomCode: randomCode,
    countSolutions: countSolutions,
    gridToBank: gridToBank,
    generateAkari: generateAkari,
  };
})(window);
