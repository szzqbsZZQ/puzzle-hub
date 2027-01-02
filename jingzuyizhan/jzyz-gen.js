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

  /* ---------- 热身3：12×12 格点单环 ----------
   * 参考官方存档的点数密度：全盘 144 格只放 47 个珍珠点，其余为空。
   * 黑（转弯）/白（直穿）比例按题号随机分配，不必与存档完全一致。
   * 先随机打乱出一条覆盖全盘的单环，再沿环均匀挑 47 个点标为 W/B，
   * 环上其余格点留空（'.'），环线可穿过但不显示圆点。
   * ------------------------------------------------------------ */
  function loop12(seed) {
    const N = 12, V = N * N, DOT_COUNT = 47;
    function neighbors(p) {
      const r = Math.floor(p / N), c = p % N, out = [];
      if (r > 0) out.push(p - N);
      if (r < N - 1) out.push(p + N);
      if (c > 0) out.push(p - 1);
      if (c < N - 1) out.push(p + 1);
      return out;
    }
    // 蛇形哈密顿环作为起点
    const base = [];
    for (let r = 0; r < N; r++) {
      if (r === 0) for (let c = 0; c < N; c++) base.push(r * N + c);
      else if (r % 2 === 1) for (let c = N - 1; c >= 1; c--) base.push(r * N + c);
      else for (let c = 1; c < N; c++) base.push(r * N + c);
    }
    for (let r = N - 1; r >= 1; r--) base.push(r * N);

    // Backbite 随机游走：断开一处、重接端点，保持单条路径并打乱环的形状
    const start = 0;
    let bestOrder = null, bestTurns = -1;
    for (let round = 0; round < 8; round++) {
      const rng = mulberry32(((seed || 1) + Math.imul(round + 1, 2654435761)) >>> 0);
      let path = base.slice(), order = null;
      const pos = new Int16Array(V);
      for (let i = 0; i < V; i++) pos[path[i]] = i;
      function backbite() {
        const tail = path[V - 1];
        const opts = neighbors(tail).filter(u => u !== start && u !== path[V - 2]);
        if (!opts.length) return false;
        const u = opts[Math.floor(rng() * opts.length)];
        const k = pos[u];
        path = path.slice(0, k + 1).concat([tail], path.slice(k + 1, V - 1).reverse());
        for (let i = 0; i < V; i++) pos[path[i]] = i;
        return true;
      }
      for (let i = 0; i < 80; i++) if (!backbite()) break;
      for (let i = 0; i < 3000; i++) {
        if (neighbors(start).includes(path[V - 1])) { order = path.slice(); break; }
        if (!backbite()) break;
      }
      if (!order) continue;
      let turns = 0;
      for (let i = 0; i < order.length; i++) {
        const p = order[i], a = order[(i - 1 + order.length) % order.length], b = order[(i + 1) % order.length];
        if (a + b !== 2 * p) turns++;
      }
      if (turns > bestTurns) { bestTurns = turns; bestOrder = order; }
      if (turns >= 45) break;
    }
    const order = bestOrder || base.slice(), len = order.length;
    const rng = mulberry32(((seed || 1) ^ 0x9e3779b9) >>> 0);
    const straight = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      const p = order[i], a = order[(i - 1 + len) % len], b = order[(i + 1) % len];
      straight[i] = (a + b === 2 * p) ? 1 : 0;
    }

    // 沿环分成 47 段，每段取一点，珍珠散布全盘
    const segs = [];
    for (let s = 0; s < DOT_COUNT; s++) {
      const lo = Math.floor(s * len / DOT_COUNT), hi = Math.floor((s + 1) * len / DOT_COUNT);
      const straightIdx = [], turnIdx = [];
      for (let i = lo; i < hi; i++) (straight[i] ? straightIdx : turnIdx).push(i);
      segs.push({ straightIdx, turnIdx });
    }
    const picks = segs.map(seg => {
      const cand = seg.straightIdx.length ? seg.straightIdx : seg.turnIdx;
      return cand.length ? cand[Math.floor(rng() * cand.length)] : -1;
    });
    const turnCount = () => picks.filter(i => i >= 0 && !straight[i]).length;
    // 黑白点数量按题号浮动：黑点约 8~20 个，其余为白点
    const wantB = 8 + Math.floor(rng() * 13);
    function nearCandidates(s, useStraight) {
      const out = [];
      for (let t = s - 1; t <= s + 1; t++) {
        const seg = segs[(t + DOT_COUNT) % DOT_COUNT];
        out.push(...(useStraight ? seg.straightIdx : seg.turnIdx));
      }
      return out.filter(i => !picks.includes(i));
    }
    // 黑点过多：换成本段或相邻段的白点
    for (const s of shuffle(segs.map((_, i) => i), rng)) {
      if (turnCount() <= wantB + 1) break;
      const cur = picks[s];
      if (cur < 0 || straight[cur]) continue;
      const cand = nearCandidates(s, true);
      if (cand.length) picks[s] = cand[Math.floor(rng() * cand.length)];
    }
    // 黑点不足：把部分白点换成本段或相邻段的黑点
    for (const s of shuffle(segs.map((_, i) => i), rng)) {
      if (turnCount() >= wantB - 1) break;
      const cur = picks[s];
      if (cur < 0 || !straight[cur]) continue;
      const cand = nearCandidates(s, false);
      if (cand.length) picks[s] = cand[Math.floor(rng() * cand.length)];
    }
    const grid = new Array(V).fill('.');
    for (const i of picks) if (i >= 0) grid[order[i]] = straight[i] ? 'W' : 'B';
    return { grid: grid.join(''), path: order };
  }

  global.JZYZ_GEN = {
    mulberry32: mulberry32,
    akari25: akari25,
    nonogram15: nonogram15,
    loop12: loop12,
  };
})(window);
