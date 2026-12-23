/* ============================================================
 * 点灯游戏（Akari）界面逻辑
 * 依赖：akari.js（引擎）、lightup-bank.js（海量题库）、store.js（数据）、common.js（公共）
 * ============================================================ */

let lightupList = [];
let luMyProgress = {};       // 我的通关记录 { puzzleId: {moves,...} }
let currentLightup = null;   // 当前关卡
let luGrid = [];             // 归一化棋盘
let luBulbs = new Set();     // 玩家放的灯泡 "r,c"
let luMarks = new Set();     // 玩家标记（叉）"r,c"
let luMoves = 0;             // 步数
let luDiffFilter = 'all';    // all | easy | medium | hard | master
let luPage = 1;              // 当前页
const LU_PAGE_SIZE = 30;

/** 加载点灯关卡列表 */
async function loadLightupList() {
  const box = $('lightupList');
  try {
    const raw = await fetchLightupPuzzles();
    // 按编号排序，无编号排后面
    lightupList = raw.slice().sort((a, b) => {
      const na = a.number || 99999, nb = b.number || 99999;
      return na !== nb ? na - nb : String(a.id).localeCompare(String(b.id));
    });
    if (!lightupList.length) {
      box.innerHTML = `<div class="empty-state">还没有点灯关卡</div>`;
      return;
    }
    const my = await fetchMyLightup(currentUser ? currentUser.id : null);
    luMyProgress = my || {};
    const hint = $('luBankHint');
    if (hint) {
      const solved = lightupList.filter(l => luMyProgress[l.id]).length;
      hint.textContent = `共 ${lightupList.length} 关 · 已通关 ${solved} 关 · 输入编号跳转或随机抽题（优先未通关）`;
    }
    // 更新编号跳转输入框上限
    const jump = $('luJumpInput');
    const maxNum = Math.max.apply(null, lightupList.map(l => l.number || 0).concat([1]));
    if (jump) { jump.max = maxNum; jump.placeholder = '1-' + maxNum; }
    renderLightupList();
  } catch (e) {
    box.innerHTML = `<div class="empty-state">加载失败：${escapeHtml(e.message || e)}</div>`;
  }
}

/** 渲染关卡列表（按难度筛选 + 分页） */
function renderLightupList() {
  const box = $('lightupList');
  if (!box) return;
  const filtered = luDiffFilter === 'all' ? lightupList : lightupList.filter(l => l.difficulty === luDiffFilter);
  const pages = Math.max(1, Math.ceil(filtered.length / LU_PAGE_SIZE));
  if (luPage > pages) luPage = pages;
  const slice = filtered.slice((luPage - 1) * LU_PAGE_SIZE, luPage * LU_PAGE_SIZE);
  box.innerHTML = slice.map(l => {
    const done = luMyProgress[l.id];
    const num = l.number || '—';
    return `<div class="lu-level ${done ? 'lu-done' : ''} ${currentLightup && currentLightup.id === l.id ? 'selected' : ''}" data-id="${l.id}" data-number="${l.number || ''}">
      <span class="lu-num">${num}</span>
      <div class="lu-level-info">
        <strong>${escapeHtml(l.title)}</strong>
        <div class="lu-level-meta">
          ${difficultyBadge(l.difficulty)}
          <span class="item-badge diff-easy">${l.size}×${l.size}</span>
          <span class="item-badge diff-medium">+${l.points} 分</span>
        </div>
      </div>
      <div>${done ? `<span class="solved-tag">✓ ${done.moves}步</span>` : '<span class="idea-count">未通关</span>'}</div>
    </div>`;
  }).join('') || '<div class="empty-state">该难度暂无关卡</div>';
  box.querySelectorAll('.lu-level').forEach(el => {
    el.onclick = () => selectLightup(el.getAttribute('data-id'));
  });
  const pager = $('luPager');
  if (pager) {
    pager.innerHTML = filtered.length > LU_PAGE_SIZE
      ? `<button class="btn btn-ghost btn-sm" id="luPrev" ${luPage <= 1 ? 'disabled' : ''}>‹ 上一页</button>
         <span class="lu-pager-info">${luPage} / ${pages} · 共 ${filtered.length} 关</span>
         <button class="btn btn-ghost btn-sm" id="luNext" ${luPage >= pages ? 'disabled' : ''}>下一页 ›</button>`
      : `<span class="lu-pager-info">共 ${filtered.length} 关</span>`;
    const prev = $('luPrev'), next = $('luNext');
    if (prev) prev.onclick = () => { if (luPage > 1) { luPage--; renderLightupList(); } };
    if (next) next.onclick = () => { if (luPage < pages) { luPage++; renderLightupList(); } };
  }
}

/** 按编号跳转到关卡 */
function jumpToLightup() {
  const input = $('luJumpInput');
  const num = parseInt(input && input.value, 10);
  if (!num || isNaN(num)) { showToast('请输入有效的关卡编号'); return; }
  const lv = lightupList.find(x => x.number === num);
  if (!lv) { showToast('没有编号 ' + num + ' 的关卡'); return; }
  luDiffFilter = 'all';
  document.querySelectorAll('.lu-filter-btn').forEach(b => b.classList.toggle('active', b.getAttribute('data-diff') === 'all'));
  luPage = Math.floor(lightupList.indexOf(lv) / LU_PAGE_SIZE) + 1;
  renderLightupList();
  selectLightup(lv.id);
  const board = $('lightupBoard');
  if (board && board.scrollIntoView) board.scrollIntoView({ behavior: 'smooth', block: 'center' });
  showToast('已跳转到关卡 ' + num);
}

/** 随机换一题：优先未通关关卡，全通关则从全部随机 */
function randomLightup() {
  if (!lightupList.length) { showToast('还没有可玩的关卡'); return; }
  const others = lightupList.filter(l => l.id !== (currentLightup && currentLightup.id));
  const pool = others.length ? others : lightupList;
  const unsolved = pool.filter(l => !luMyProgress[l.id]);
  const targetPool = unsolved.length ? unsolved : pool;
  const target = targetPool[Math.floor(Math.random() * targetPool.length)];
  if (!target) return;
  luDiffFilter = 'all';
  document.querySelectorAll('.lu-filter-btn').forEach(b => b.classList.toggle('active', b.getAttribute('data-diff') === 'all'));
  luPage = Math.floor(lightupList.indexOf(target) / LU_PAGE_SIZE) + 1;
  renderLightupList();
  selectLightup(target.id);
  const board = $('lightupBoard');
  if (board && board.scrollIntoView) board.scrollIntoView({ behavior: 'smooth', block: 'center' });
  showToast('🎲 随机抽到关卡 ' + (target.number || '—') + ' · ' + target.title);
}

/** 选择关卡，渲染棋盘 */
function selectLightup(id) {
  const lv = lightupList.find(x => x.id === id);
  if (!lv) return;
  currentLightup = lv;
  luGrid = normalizeGrid(lv.grid);
  luBulbs = new Set();
  luMarks = new Set();
  luMoves = 0;
  document.querySelectorAll('.lu-level').forEach(el => el.classList.toggle('selected', el.getAttribute('data-id') === id));
  drawBoard();
}

/** 绘制棋盘 */
function drawBoard() {
  const box = $('lightupBoard');
  const n = luGrid.length;
  const lit = computeLit(luGrid, luBulbs);
  let html = `<div class="lu-board" style="grid-template-columns:repeat(${n}, 1fr)">`;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const cell = luGrid[r][c];
      const key = r + ',' + c;
      const isBulb = luBulbs.has(key);
      const isMark = luMarks.has(key);
      if (cell.type === 'white') {
        const litClass = lit.has(key) ? 'lu-lit' : '';
        const content = isBulb ? '💡' : (isMark ? '✕' : '');
        html += `<button class="lu-cell lu-white ${litClass}" data-r="${r}" data-c="${c}">${content}</button>`;
      } else if (cell.type === 'number') {
        html += `<div class="lu-cell lu-number">${cell.value}</div>`;
      } else {
        html += `<div class="lu-cell lu-black"></div>`;
      }
    }
  }
  html += `</div>`;
  html += `<div class="lu-toolbar">
    <span class="idea-count">步数：<strong id="luMoveCount">${luMoves}</strong></span>
    <button class="btn btn-ghost btn-sm" id="luResetBtn">↺ 重置</button>
    <button class="btn btn-primary btn-sm" id="luCheckBtn">✓ 检查答案</button>
  </div>`;
  html += `<p class="lu-hint">点白格放灯泡 💡，再点变叉 ✕，再点清空。目标：照亮所有白格，数字黑格周围灯泡数=数字，灯泡之间不能互相照到。</p>`;
  box.innerHTML = html;
  $('lightupMoves').textContent = '';
  $('lightupResult').innerHTML = '';

  box.querySelectorAll('.lu-white').forEach(btn => {
    btn.onclick = () => onCellClick(Number(btn.getAttribute('data-r')), Number(btn.getAttribute('data-c')));
  });
  $('luResetBtn').onclick = () => { luBulbs.clear(); luMarks.clear(); luMoves = 0; drawBoard(); };
  $('luCheckBtn').onclick = checkLightup;
}

/** 点击白格：空 → 灯泡 → 叉 → 空 */
function onCellClick(r, c) {
  const key = r + ',' + c;
  if (luBulbs.has(key)) {
    luBulbs.delete(key); luMarks.add(key);
  } else if (luMarks.has(key)) {
    luMarks.delete(key);
  } else {
    luBulbs.add(key);
  }
  luMoves++;
  drawBoard();
}

/** 检查答案 */
async function checkLightup() {
  const result = validateSolution(luGrid, luBulbs);
  const box = $('lightupResult');
  if (!result.solved) {
    box.innerHTML = `<div class="result-box result-no">❌ ${escapeHtml(result.reasons[0] || '还没完成')}</div>`;
    return;
  }
  box.innerHTML = `<div class="result-box result-ok">🎉 点亮成功！用了 ${luMoves} 步</div>`;
  if (currentUser && currentLightup) {
    try {
      await recordLightupSolve(currentLightup.id, currentUser.id, luMoves);
      const isLocal = currentLightup.localOnly || String(currentLightup.id).indexOf('lb-') === 0;
      showToast(isLocal
        ? '通关记录已保存（执行题库 SQL 后可计入数据库排行榜）'
        : '通关记录已保存，+' + currentLightup.points + ' 分可计入排行榜');
      loadLightupList();
    } catch (e) {
      showToast('记录保存失败：' + (e.message || e));
    }
  } else {
    box.innerHTML += `<p class="auth-hint" style="text-align:center">登录后通关可计入排行榜</p>`;
  }
}

/** 初始化点灯模块（由 challenges.js 调用） */
function initLightup() {
  loadLightupList();
  const btn = $('luJumpBtn');
  const input = $('luJumpInput');
  const rndBtn = $('luRandomBtn');
  if (btn) btn.onclick = jumpToLightup;
  if (input) input.addEventListener('keydown', (e) => { if (e.key === 'Enter') jumpToLightup(); });
  if (rndBtn) rndBtn.onclick = randomLightup;
  document.querySelectorAll('.lu-filter-btn').forEach(b => {
    b.onclick = () => {
      luDiffFilter = b.getAttribute('data-diff');
      luPage = 1;
      document.querySelectorAll('.lu-filter-btn').forEach(x => x.classList.toggle('active', x === b));
      renderLightupList();
    };
  });
}
