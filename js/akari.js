/* ============================================================
 * Akari 点灯游戏逻辑引擎（纯函数，无 DOM）
 * 棋盘格子：'w'=白格  'b'=黑格无数字  对象{n:数字}=数字黑格
 * 玩家状态 bulbs：Set of "r,c"
 * 玩家标记 marks：Set of "r,c"（叉号，纯辅助）
 * ============================================================ */

/** 归一化格子：数据库返回 {t:'w'} / {t:'b'} / {t:'n',v:2}，演示模式返回 'w'/'b'/{n:2} */
function normalizeGrid(grid) {
  return grid.map(row => row.map(cell => {
    if (cell === 'w' || (cell && cell.t === 'w')) return { type: 'white' };
    if (cell === 'b' || (cell && cell.t === 'b')) return { type: 'black' };
    if (cell && cell.n !== undefined) return { type: 'number', value: cell.n };
    if (cell && cell.t === 'n') return { type: 'number', value: cell.v };
    return { type: 'black' };
  }));
}

/** 计算被照亮的白格集合 */
function computeLit(grid, bulbs) {
  const R = grid.length, C = grid[0] ? grid[0].length : R;
  const lit = new Set();
  for (const key of bulbs) {
    const [r, c] = key.split(',').map(Number);
    const dirs = [[0,1],[0,-1],[1,0],[-1,0]];
    for (const [dr, dc] of dirs) {
      let rr = r + dr, cc = c + dc;
      while (rr >= 0 && rr < R && cc >= 0 && cc < C) {
        const cell = grid[rr][cc];
        if (cell.type !== 'white') break; // 黑格阻挡
        lit.add(rr + ',' + cc);
        rr += dr; cc += dc;
      }
    }
    // 灯泡自身所在格也算照亮
    lit.add(key);
  }
  return lit;
}

/** 验证解：返回 {solved, reasons[]} */
function validateSolution(grid, bulbs) {
  const R = grid.length, C = grid[0] ? grid[0].length : R;
  const reasons = [];
  // 0. 灯泡必须落在白格内：防止把灯泡放到黑格/越界坐标伪造满足数字条件
  for (const key of bulbs) {
    const [r, c] = String(key).split(',').map(Number);
    if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r >= R || c < 0 || c >= C || grid[r][c].type !== 'white') {
      reasons.push('灯泡只能放在白格中');
      return { solved: false, reasons };
    }
  }
  // 1. 灯泡不能互相照到
  for (const key of bulbs) {
    const [r, c] = key.split(',').map(Number);
    for (const [dr, dc] of [[0,1],[0,-1],[1,0],[-1,0]]) {
      let rr = r + dr, cc = c + dc;
      while (rr >= 0 && rr < R && cc >= 0 && cc < C) {
        const cell = grid[rr][cc];
        if (cell.type !== 'white') break;
        if (bulbs.has(rr + ',' + cc)) { reasons.push('有灯泡互相照到了'); return { solved: false, reasons }; }
        rr += dr; cc += dc;
      }
    }
  }
  // 2. 数字黑格周围的灯泡数 == 数字
  for (let r = 0; r < R; r++) {
    for (let c = 0; c < C; c++) {
      const cell = grid[r][c];
      if (cell.type === 'number') {
        let cnt = 0;
        for (const [dr, dc] of [[0,1],[0,-1],[1,0],[-1,0]]) {
          if (bulbs.has((r+dr) + ',' + (c+dc))) cnt++;
        }
        if (cnt !== cell.value) {
          reasons.push(`数字 ${cell.value} 周围有 ${cnt} 个灯泡，应为 ${cell.value} 个`);
          return { solved: false, reasons };
        }
      }
    }
  }
  // 3. 所有白格必须被照亮
  const lit = computeLit(grid, bulbs);
  let unlit = 0;
  for (let r = 0; r < R; r++) {
    for (let c = 0; c < C; c++) {
      if (grid[r][c].type === 'white' && !lit.has(r + ',' + c)) unlit++;
    }
  }
  if (unlit > 0) { reasons.push(`还有 ${unlit} 个白格没被照亮`); return { solved: false, reasons }; }
  return { solved: true, reasons: [] };
}
