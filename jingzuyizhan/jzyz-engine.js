/* ============================================================
 * 竞逐弈战 · 三款盘面交互与自动判对引擎
 *   按官方规则判定，随机题与存档题共用同一套判定逻辑
 * ============================================================ */
(function (global) {
  'use strict';

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  /* ================= 热身1：明灯迷局 25×25 ================= */
  function akariEngine(data, mount, onSolved) {
    const N = 25, M = N * N;
    const grid = data.grid;
    let lamps = new Set(), crosses = new Set();
    let historyBack = [], historyForward = [], fired = false;
    const root = el('div', 'jz-akari');
    const cells = [];
    for (let i = 0; i < M; i++) {
      const ch = grid[i];
      const c = el('div', ch === '.' ? 'jz-ak-cell' : 'jz-ak-cell is-wall', /\d/.test(ch) ? ch : '');
      c.dataset.i = i;
      cells.push(c);
      root.appendChild(c);
    }
    mount.appendChild(root);

    function check() {
      const light = new Uint8Array(M);
      let conflict = false;
      for (const p of lamps) {
        const r = Math.floor(p / N), c = p % N;
        light[p] = 1;
        for (const [dr, dc] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
          for (let rr = r + dr, cc = c + dc; rr >= 0 && rr < N && cc >= 0 && cc < N; rr += dr, cc += dc) {
            const pos = rr * N + cc;
            if (grid[pos] !== '.') break;
            if (lamps.has(pos)) conflict = true;
            light[pos] = 1;
          }
        }
      }
      for (let i = 0; i < M; i++) {
        cells[i].classList.toggle('is-lit', light[i] === 1);
        cells[i].classList.remove('is-bad');
      }
      if (conflict) {
        for (const p of lamps) {
          const r = Math.floor(p / N), c = p % N;
          for (const [dr, dc] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
            for (let rr = r + dr, cc = c + dc; rr >= 0 && rr < N && cc >= 0 && cc < N; rr += dr, cc += dc) {
              const pos = rr * N + cc;
              if (grid[pos] !== '.') break;
              if (lamps.has(pos)) { cells[p].classList.add('is-bad'); cells[pos].classList.add('is-bad'); }
            }
          }
        }
      }
      let ok = !conflict;
      if (ok) {
        for (let i = 0; i < M && ok; i++) {
          const ch = grid[i];
          if (ch === '.') { if (!light[i]) ok = false; continue; }
          if (ch === '#') continue;
          const r = Math.floor(i / N), c = i % N;
          let cnt = 0;
          if (c > 0 && lamps.has(i - 1)) cnt++;
          if (c < N - 1 && lamps.has(i + 1)) cnt++;
          if (r > 0 && lamps.has(i - N)) cnt++;
          if (r < N - 1 && lamps.has(i + N)) cnt++;
          if (cnt !== Number(ch)) ok = false;
        }
      }
      if (ok && !fired) { fired = true; setTimeout(() => onSolved(), 120); }
      return ok;
    }
    function setCell(i, value) {
      if (value === 1) lamps.add(i); else lamps.delete(i);
      if (value === 2) crosses.add(i); else crosses.delete(i);
      cells[i].classList.toggle('has-lamp', value === 1);
      cells[i].classList.toggle('has-cross', value === 2);
      check();
    }
    function tap(i) {
      if (grid[i] !== '.') return;
      const before = lamps.has(i) ? 1 : crosses.has(i) ? 2 : 0;
      const after = (before + 1) % 3;
      historyBack.push([i, before, after]); historyForward = [];
      setCell(i, after);
    }
    root.addEventListener('click', e => {
      const c = e.target.closest('.jz-ak-cell');
      if (c) tap(Number(c.dataset.i));
    });
    root.addEventListener('contextmenu', e => {
      const c = e.target.closest('.jz-ak-cell');
      if (!c) return;
      e.preventDefault();
      const i = Number(c.dataset.i);
      if (grid[i] !== '.') return;
      const before = lamps.has(i) ? 1 : crosses.has(i) ? 2 : 0;
      const after = before === 2 ? 0 : 2;
      historyBack.push([i, before, after]); historyForward = [];
      setCell(i, after);
    });
    return {
      kind: 'akari',
      solved: check,
      progress: () => lamps.size + ' 盏灯',
      undo() { const m = historyBack.pop(); if (!m) return; historyForward.push(m); setCell(m[0], m[1]); },
      redo() { const m = historyForward.pop(); if (!m) return; historyBack.push(m); setCell(m[0], m[2]); },
      reset() { lamps.clear(); crosses.clear(); historyBack = []; historyForward = []; fired = false;
        cells.forEach(c => c.classList.remove('has-lamp', 'has-cross', 'is-lit', 'is-bad')); },
      destroy() { root.remove(); },
    };
  }

  /* ================= 热身2：数字迷阵 15×15 ================= */
  function lineMatches(line, clue) {
    return (line.match(/1+/g) || []).map(r => r.length).join(' ') === clue;
  }
  function nonogramEngine(data, mount, onSolved) {
    const N = 15;
    const rows = data.rows, cols = data.cols;
    let bits = new Array(N * N).fill('0');
    let historyBack = [], historyForward = [], fired = false;
    const wrap = el('div', 'jz-no-wrap');
    const grid = el('div', 'jz-no-grid');
    grid.style.setProperty('--n', String(N));
    // 左上空白 + 列线索 + 行线索 + 格子
    const corner = el('div', 'jz-no-corner');
    corner.textContent = '↘';
    grid.appendChild(corner);
    const colHints = [];
    for (let c = 0; c < N; c++) {
      const box = el('div', 'jz-no-col');
      const nums = String(cols[c]).split(' ');
      nums.forEach(x => box.appendChild(el('span', 'jz-no-num', x)));
      colHints.push(box); grid.appendChild(box);
    }
    const rowHints = [], cells = [];
    for (let r = 0; r < N; r++) {
      const box = el('div', 'jz-no-row');
      String(rows[r]).split(' ').forEach(x => box.appendChild(el('span', 'jz-no-num', x)));
      rowHints.push(box); grid.appendChild(box);
      for (let c = 0; c < N; c++) {
        const cell = el('div', 'jz-no-cell');
        cell.dataset.i = r * N + c;
        cells.push(cell); grid.appendChild(cell);
      }
    }
    wrap.appendChild(grid); mount.appendChild(wrap);

    function check() {
      let ok = true;
      for (let r = 0; r < N; r++) {
        const line = bits.slice(r * N, r * N + N).join('');
        const good = lineMatches(line, String(rows[r]));
        rowHints[r].classList.toggle('is-ok', good);
        if (!good) ok = false;
      }
      for (let c = 0; c < N; c++) {
        let line = '';
        for (let r = 0; r < N; r++) line += bits[r * N + c];
        const good = lineMatches(line, String(cols[c]));
        colHints[c].classList.toggle('is-ok', good);
        if (!good) ok = false;
      }
      if (ok && !fired) { fired = true; setTimeout(() => onSolved(), 120); }
      return ok;
    }
    function setCell(i, val) {
      bits[i] = val;
      cells[i].classList.toggle('is-black', val === '1');
      cells[i].classList.toggle('is-cross', val === 'X');
      check();
    }
    function apply(i, forceCross) {
      const before = bits[i];
      const after = forceCross ? (before === 'X' ? '0' : 'X') : (before === '0' ? '1' : before === '1' ? 'X' : '0');
      if (before === after) return;
      historyBack.push([i, before, after]); historyForward = [];
      setCell(i, after);
    }
    grid.addEventListener('click', e => {
      const c = e.target.closest('.jz-no-cell');
      if (c) apply(Number(c.dataset.i), false);
    });
    grid.addEventListener('contextmenu', e => {
      const c = e.target.closest('.jz-no-cell');
      if (!c) return;
      e.preventDefault();
      apply(Number(c.dataset.i), true);
    });
    return {
      kind: 'nonogram',
      solved: check,
      progress: () => bits.filter(b => b === '1').length + ' 格',
      undo() { const m = historyBack.pop(); if (!m) return; historyForward.push(m); setCell(m[0], m[1]); },
      redo() { const m = historyForward.pop(); if (!m) return; historyBack.push(m); setCell(m[0], m[2]); },
      reset() { bits.fill('0'); historyBack = []; historyForward = []; fired = false;
        cells.forEach(c => c.classList.remove('is-black', 'is-cross')); check(); },
      destroy() { wrap.remove(); },
    };
  }

  /* ================= 热身3：珍珑棋局 12×12 单环 ================= */
  function legalLoop(bits, grid) {
    const N = 12;
    const adjacent = Array.from({ length: N * N }, () => []);
    for (let i = 0; i < 264; i++) {
      if (bits[i] !== '1') continue;
      const h = i < 132;
      const a = h ? Math.floor(i / 11) * 12 + i % 11 : i - 132;
      const b = a + (h ? 1 : 12);
      adjacent[a].push(b); adjacent[b].push(a);
    }
    let first = -1, used = 0;
    for (let i = 0; i < N * N; i++) {
      const nb = adjacent[i];
      if (!nb.length) { if (grid[i] !== '.') return false; continue; }
      if (nb.length !== 2) return false;
      const straight = nb[0] + nb[1] === 2 * i;
      if ((grid[i] === 'W' && !straight) || (grid[i] === 'B' && straight)) return false;
      first = i; used++;
    }
    if (first < 0) return false;
    const seen = new Set([first]), stack = [first];
    while (stack.length) {
      for (const j of adjacent[stack.pop()]) if (!seen.has(j)) { seen.add(j); stack.push(j); }
    }
    return seen.size === used;
  }
  function loopEngine(data, mount, onSolved) {
    const N = 12, grid = data.grid;
    let marks = new Set();
    let historyBack = [], historyForward = [], fired = false;
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 1200 1200');
    svg.setAttribute('class', 'jz-loop-svg');
    const mk = (tag, attrs) => {
      const e = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
      svg.appendChild(e); return e;
    };
    let lines = '';
    for (let a = 100; a <= 1100; a += 100) lines += 'M' + a + ' 0v1200M0 ' + a + 'h1200';
    mk('path', { d: lines, class: 'jz-loop-grid' });
    for (let i = 0; i < 144; i++) {
      if (grid[i] === '.') continue;
      mk('circle', { cx: i % 12 * 100 + 50, cy: Math.floor(i / 12) * 100 + 50, r: 30,
        class: grid[i] === 'W' ? 'jz-loop-w' : 'jz-loop-b' });
    }
    const segs = [];
    for (let i = 0; i < 264; i++) {
      const h = i < 132;
      const x = (h ? i % 11 : (i - 132) % 12) * 100 + 50;
      const y = Math.floor(h ? i / 11 : (i - 132) / 12) * 100 + 50;
      segs.push(mk('path', { d: 'M' + x + ' ' + y + (h ? 'h100' : 'v100'), class: 'jz-loop-seg', 'data-i': i }));
    }
    mount.appendChild(svg);

    function check() {
      const bits = Array.from({ length: 264 }, (_, i) => marks.has(i) ? '1' : '0').join('');
      const ok = legalLoop(bits, grid);
      if (ok && !fired) { fired = true; setTimeout(() => onSolved(), 120); }
      return ok;
    }
    function flip(i, on) {
      if (on === undefined) on = !marks.has(i);
      if (on) marks.add(i); else marks.delete(i);
      segs[i].classList.toggle('is-ink', on);
      check();
    }
    function tapEdge({ x, y }) {
      const c = Math.round(x), r = Math.round(y), dx = Math.abs(x - c), dy = Math.abs(y - r);
      const hc = Math.floor(x), vr = Math.floor(y);
      const h = hc >= 0 && hc < 11 && r >= 0 && r < 12;
      const v = vr >= 0 && vr < 11 && c >= 0 && c < 12;
      if (Math.max(dx, dy) < 0.075) return;
      const i = h && (!v || dx >= dy) ? r * 11 + hc : v ? 132 + vr * 12 + c : null;
      if (i === null) return;
      const on = !marks.has(i);
      historyBack.push([[i, on]]); historyForward = [];
      flip(i, on);
    }
    // 支持点击与连续滑动画线
    let drawing = null;
    function point(e) {
      const b = svg.getBoundingClientRect();
      return { x: (e.clientX - b.left) * 12 / b.width - 0.5, y: (e.clientY - b.top) * 12 / b.height - 0.5 };
    }
    const clamp = v => Math.max(0, Math.min(11, v));
    function extend(p, release) {
      const s = drawing, dx = p.x - s.start.x, dy = p.y - s.start.y;
      if (!s.drag) {
        if (Math.hypot(dx, dy) < s.slop) return;
        s.drag = true;
        const horizontal = Math.abs(dx) >= Math.abs(dy);
        s.c = clamp(Math.round(s.start.x - (horizontal ? Math.sign(dx) * 0.18 : 0)));
        s.r = clamp(Math.round(s.start.y - (horizontal ? 0 : Math.sign(dy) * 0.18)));
      }
      const x = clamp(p.x), y = clamp(p.y);
      const vx = x - s.last.x, vy = y - s.last.y;
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(vx), Math.abs(vy)) * 8));
      const before = s.added.length;
      for (let j = 1; j <= steps; j++) {
        const ax = s.last.x + vx * j / steps - s.c, ay = s.last.y + vy * j / steps - s.r;
        const horizontal = Math.abs(ax) >= Math.abs(ay);
        const delta = horizontal ? ax : ay;
        const threshold = release && j === steps ? 0.46 : 0.59;
        if (Math.abs(delta) < threshold) continue;
        const a = s.c, b = s.r;
        if (horizontal) s.c += Math.sign(delta); else s.r += Math.sign(delta);
        const i = horizontal ? b * 11 + Math.min(a, s.c) : 132 + Math.min(b, s.r) * 12 + a;
        if (marks.has(i)) continue;
        if (!s.added.length) { historyBack.push(s.added); historyForward = []; }
        s.added.push([i, true]); flip(i, true);
      }
      s.last = { x, y };
      if (s.added.length !== before) check();
    }
    svg.addEventListener('contextmenu', e => e.preventDefault());
    svg.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
    svg.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      e.preventDefault();
      try { svg.setPointerCapture(e.pointerId); } catch (err) {}
      const start = point(e);
      drawing = { start, last: { x: clamp(start.x), y: clamp(start.y) }, drag: false, added: [],
        slop: Math.min(0.28, (e.pointerType === 'touch' ? 8 : 4) * 12 / svg.getBoundingClientRect().width) };
    });
    svg.addEventListener('pointermove', e => {
      if (!drawing) return;
      if (e.pointerType === 'mouse' && !(e.buttons & 1)) { drawing = null; return; }
      const samples = e.getCoalescedEvents?.();
      if (samples?.length) for (const s of samples) extend(point(s), false);
      else extend(point(e), false);
    });
    function finish(e) {
      if (!drawing || e.type !== 'pointerup') { drawing = null; return; }
      extend(point(e), true);
      if (!drawing.drag) tapEdge(drawing.start);
      drawing = null;
    }
    svg.addEventListener('pointerup', finish);
    svg.addEventListener('pointercancel', () => { drawing = null; });
    return {
      kind: 'loop',
      solved: check,
      progress: () => marks.size + ' 段',
      undo() { const m = historyBack.pop(); if (!m) return; historyForward.push(m); m.forEach(([i, on]) => flip(i, !on)); },
      redo() { const m = historyForward.pop(); if (!m) return; historyBack.push(m); m.forEach(([i, on]) => flip(i, on)); },
      reset() { marks.clear(); historyBack = []; historyForward = []; fired = false;
        segs.forEach(s => s.classList.remove('is-ink')); },
      destroy() { svg.remove(); },
    };
  }

  global.JZYZ_ENGINE = {
    create(kind, data, mount, onSolved) {
      if (kind === 'akari') return akariEngine(data, mount, onSolved);
      if (kind === 'nonogram') return nonogramEngine(data, mount, onSolved);
      return loopEngine(data, mount, onSolved);
    },
    legalLoop: legalLoop,
  };
})(window);
