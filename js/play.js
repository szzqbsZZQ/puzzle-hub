/* ============================================================
 * 独立游玩页：谜题（点灯）/ 桌游 / 联机房间
 * 依赖：akari.js / akari-gen.js / lightup-bank.js / store.js / common.js
 * ============================================================ */

const PP = {
  mode: 'puzzle',
  type: 'lightup',
  size: 6,
  rows: 6,
  cols: 6,
  code: '',
  number: null,
  grid: [],
  bulbs: new Set(),
  marks: new Set(),
  order: [],          // 放灯顺序（记录"第 N 盏灯"）
  history: [],        // 撤销栈
  startAt: 0,
  elapsedMs: 0,
  timer: null,
  solved: false,
  puzzle: null,
  rankSize: 6,
  rankStat: 'Best',
  game: 'splendor',
  teamId: '',
  local: null,       // 本地多人配置 { count, names }
};

const GAME_META = {
  splendor: { title: '璀璨宝石', en: 'Splendor', logo: '💎', desc: '经典德式策略桌游 · 人机对战 · 先到 15 分获胜', name: '璀璨宝石', cap: 4 },
  stoneage: { title: '石器时代', en: 'Stone Age', logo: '🗿', desc: '采集、建造与文明 · 人机对战 · 终局比总分', name: '石器时代', cap: 5 },
  carcassonne: { title: '卡卡颂', en: 'Carcassonne', logo: '🏰', desc: '72 张原版地块拼图 · 人机对战 · 终局比总分', name: '卡卡颂', cap: 5 },
  wingspan: { title: '展翅翱翔', en: 'Wingspan', logo: '🐦', desc: '鸟类收藏与引擎构筑 · 4 回合 26 步 · 终局比总分', name: '展翅翱翔', cap: 5 },
};

const LIGHTUP_RULES = `
  <p><b>点灯（Akari / Light Up）是最强大脑经典逻辑题</b>，目标是在白色格子里放置灯泡，用灯光照亮棋盘上的<b>每一个白格</b>。</p>
  <ol>
    <li><b>灯泡照明</b>：灯泡向上下左右四个方向发出光线，直到碰到黑色格子为止。灯泡自身所在格也算被照亮。</li>
    <li><b>灯泡不能互照</b>：任意两个灯泡<b>不能</b>在同一行或同一列（未被黑格隔开）互相看见，否则视为违规。</li>
    <li><b>数字黑格</b>：黑格上的数字 0–4 表示<b>与它上下左右紧邻的 4 个格子中，必须恰好放置的灯泡数量</b>。例如数字 0 周围不能放灯，数字 4 周围 4 格必须全是灯。</li>
    <li><b>无数字黑格</b>：纯黑格只阻挡光线，不限制周围灯泡数。</li>
    <li><b>完成判定</b>：所有白格均被照亮、所有数字约束精确满足、且灯泡之间互不照射，即为解谜成功。</li>
  </ol>
  <p><b>常用推理技巧</b></p>
  <ul>
    <li>数字 0 相邻的格子全部<b>禁止放灯</b>（可标记为 ✕）。</li>
    <li>数字已满额时，其余相邻格禁止放灯；数字剩余可放数等于剩余空格数时，这些空格必放灯。</li>
    <li>某白格若所有同行/同列可见位置都不能放灯，则它<b>自身必须放灯</b>。</li>
    <li>一段连续白格（被黑格包围）最多只能放 1 盏灯；若这段白格只能被段内灯照亮，就必有一盏。</li>
    <li>先处理 0 和 4，再逐步用「排斥 → 必放 → 覆盖」循环推进。</li>
  </ul>
  <p><b>玩法与计分</b></p>
  <ul>
    <li>可自由选择 <b>4–14 的宽 × 高</b>任意盘面（如 4×6、7×9、12×12）；点「一键生成新题」由程序<b>自动生成全新唯一解题目</b>，无需人工添加，每次都是新题。</li>
    <li>点「指定编号」可输入 6 位题目码（如 Q8RCQZ）复现同一道题，或输入 1–319 使用内置题库。</li>
    <li>本玩法<b>以用时计成绩，不统计步数</b>。完成或上传成绩后计入对应盘面大小的单项目排行榜，支持 Best / MO3 / AO5 / AO12 统计。</li>
    <li>点右上角 🔗 可一键复制邀请链接，好友打开即可挑战<b>同一道题</b>；点 🏆 查看排行榜。</li>
  </ul>`;

/* ---------- 工具 ---------- */
function ppEsc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function fmtClock(ms) {
  const sec = Math.floor(ms / 1000);
  return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
}
function fmtPrecise(ms) {
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const t = Math.floor(ms % 1000);
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + '.' + String(t).padStart(3, '0');
}
function fmtDate(iso) {
  const d = new Date(iso);
  return d.getFullYear() + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + String(d.getDate()).padStart(2, '0') +
    ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ':' + String(d.getSeconds()).padStart(2, '0');
}
/* ---------- 单项目排行榜（本地存储 + 成绩统计） ---------- */
const SOLO_KEY = (size) => 'ph_solo_board_lightup_' + size;
function soloBoardKey(cols, rows) { return cols === rows ? String(cols) : cols + 'x' + rows; }
function soloRecords(size) {
  try { return JSON.parse(localStorage.getItem(SOLO_KEY(size)) || '[]'); } catch (e) { return []; }
}
function soloName() {
  return (currentProfile && currentProfile.username) || (currentUser ? userName(currentUser) : '游客');
}
function soloUid() {
  return currentUser ? String(currentUser.id) : 'guest-' + (localStorage.getItem('ph_guest_identity') || 'local');
}
function saveSoloRecord(ms, code) {
  if (!PP.solved && !ms) return;
  const bkey = soloBoardKey(PP.cols, PP.rows);
  const list = soloRecords(bkey);
  list.push({ uid: soloUid(), name: soloName(), ms: Math.round(ms), at: new Date().toISOString(), code: code || PP.code, size: bkey });
  try { localStorage.setItem(SOLO_KEY(bkey), JSON.stringify(list.slice(-800))); } catch (e) {}
  // 登录用户同步尝试写入 Supabase（表不存在时静默忽略）
  if (currentUser && !IS_DEMO_MODE && typeof supabaseClient !== 'undefined' && supabaseClient) {
    supabaseClient.from('solo_rank_records').insert({
      user_id: currentUser.id, project: 'lightup', board_size: bkey,
      duration_ms: Math.round(ms), code: code || PP.code,
    }).then(() => {}).catch(() => {});
  }
}
function statValue(msList, stat) {
  if (!msList.length) return null;
  const arr = msList.slice();
  if (stat === 'Best') return Math.min.apply(null, arr);
  const recent = arr.slice(-(stat === 'MO3' ? 3 : stat === 'AO5' ? 5 : 12));
  const need = stat === 'MO3' ? 3 : stat === 'AO5' ? 5 : 12;
  if (recent.length < need) return null;
  if (stat === 'MO3') return Math.round(recent.reduce((a, b) => a + b, 0) / recent.length);
  recent.sort((a, b) => a - b);
  const trimmed = recent.slice(1, -1);
  return Math.round(trimmed.reduce((a, b) => a + b, 0) / trimmed.length);
}
function renderSoloRank() {
  const rows = $('pprRows');
  if (!rows) return;
  const all = soloRecords(PP.rankSize == null ? soloBoardKey(PP.cols, PP.rows) : PP.rankSize);
  const byUser = {};
  all.forEach(r => {
    const k = r.uid || r.name;
    if (!byUser[k]) byUser[k] = { name: r.name, times: [] };
    byUser[k].times.push(r.ms);
    byUser[k].lastAt = r.at;
  });
  const ranked = Object.values(byUser).map(p => ({
    name: p.name, value: statValue(p.times, PP.rankStat), at: p.lastAt, count: p.times.length,
  })).filter(x => x.value != null).sort((a, b) => a.value - b.value);
  if (!ranked.length) {
    rows.innerHTML = '<tr><td colspan="4" style="text-align:center;color:var(--text-muted);padding:26px 0">暂无成绩，完成一题或点击「上传成绩」即可上榜</td></tr>';
    return;
  }
  rows.innerHTML = ranked.map((r, i) => `<tr>
    <td><span class="rank-num ${i < 3 ? 'rank-' + (i + 1) : ''}">${i < 3 ? ['🥇', '🥈', '🥉'][i] : '#' + (i + 1)}</span></td>
    <td><strong>${ppEsc(r.name)}</strong></td>
    <td><strong>${fmtPrecise(r.value)}</strong></td>
    <td>${fmtDate(r.at)}</td>
  </tr>`).join('');
}

/* ---------- 谜题加载 ---------- */
function loadFromBank(number) {
  let bank = [];
  try { bank = (window.LIGHTUP_BANK || []).slice(); } catch (e) {}
  // 演示种子关卡（1-9）
  if (IS_DEMO_MODE && number <= 9) {
    const demo = [
      [['w','w','w','w',{n:2}],['w','w','w','w','w'],['b','w','b','w','w'],['b','w','w','w','b'],[{n:1},'w','w','w','w']],
      [[{n:0},{n:1},{n:1},'w','w'],['w','w','w','w','w'],['b','w','w','w','w'],['b','w',{n:0},'w','w'],['w','w','w','w','w']],
      [['b','w','w',{n:1},'w'],['w','w','w','w','w'],['w',{n:0},'w','w',{n:3}],['w','w','w','w','w'],['w','w','w','w','w']],
      [['w','w','w','w','w','w'],[{n:1},'w','w','w','w',{n:0}],['w',{n:2},{n:1},'w','w','w'],['w','w','w','w','w','b'],['w','w',{n:0},'w','w','b'],['w','w','w','w','w',{n:1}]],
      [[{n:0},{n:0},'w','w',{n:0},{n:0}],['b','w','w','w','w','w'],['w',{n:2},'w','w','w','w'],[{n:2},'w','w','w','w',{n:2}],['w','b','w','w','w','w'],['b','w','w','w','w','w']],
      [['w',{n:2},'w','w',{n:0},'w'],['w','w','w','w','w','w'],['w','w','w','w','w','w'],['w','w','w','b','w','w'],['w',{n:2},'w','w','b','w'],['w','w','w',{n:0},'w','w']],
      [['w','b',{n:1},'w','w','w'],['b','w',{n:1},'w','w','w'],[{n:1},'w','w','w','w','w'],['w','w',{n:1},'w','w','w'],['b','w',{n:0},'w',{n:2},'w'],['w','w','w','w','w',{n:1}]],
      [['w',{n:2},'w','w','w','w'],['w','w',{n:1},{n:0},{n:1},{n:1}],['w','w','w','b',{n:1},'w'],['w','w','w',{n:1},'w','w'],['w','w','w','w','w','w'],['w','w','w','w','w','b']],
      [[{n:0},'w',{n:0},{n:1},'w',{n:1}],['w','w',{n:0},{n:0},'w','b'],['w','w','w',{n:0},'w','w'],[{n:2},'w','w','w','w','w'],[{n:0},{n:2},{n:0},'w','w','w'],['w','w','w','w','w','b']]
    ];
    return { code: String(number).padStart(6, '0'), size: demo[number - 1].length, grid: demo[number - 1], title: '点灯入门 ' + number, bankNumber: number };
  }
  const item = bank.find(x => x.number === number);
  if (!item) return null;
  return { code: 'L' + String(number).padStart(5, '0'), size: item.size, grid: item.grid, title: item.title, bankNumber: number };
}

function newPuzzle(code, cols, number, rows) {
  PP.cols = Math.max(4, Math.min(14, parseInt(cols, 10) || 6));
  PP.rows = Math.max(4, Math.min(14, parseInt(rows || PP.rows, 10) || PP.cols));
  PP.size = PP.cols;
  PP.code = code;
  PP.number = number || null;
  PP.solved = false;
  PP.bulbs = new Set();
  PP.marks = new Set();
  PP.order = [];
  PP.history = [];
  PP.elapsedMs = 0;
  PP.startAt = Date.now();
  if (PP.timer) clearInterval(PP.timer);
  PP.timer = setInterval(tickTimer, 200);

  let data = null;
  if (number) data = loadFromBank(number);
  if (!data && code && !/^\d+$/.test(code)) {
    const grid = AkariGen.generateAkari(PP.cols, PP.rows, code, 'normal');
    if (grid) data = { code: code, size: PP.cols, rows: PP.rows, cols: PP.cols, grid: grid, title: '点灯 · ' + code, generated: true };
  }
  if (!data) {
    // 兜底：生成新码
    code = AkariGen.randomCode();
    const grid = AkariGen.generateAkari(PP.cols, PP.rows, code, 'normal');
    data = { code: code, size: PP.cols, rows: PP.rows, cols: PP.cols, grid: grid, title: '点灯 · ' + code, generated: true };
  }
  PP.code = PP.number ? String(PP.number).padStart(6, '0') : data.code;
  PP.grid = normalizeGrid(data.grid);
  PP.rows = PP.grid.length;
  PP.cols = PP.grid[0] ? PP.grid[0].length : PP.rows;
  PP.size = PP.cols;
  PP.puzzle = data;
  const wi = $('ppWidthInput'), hi = $('ppHeightInput');
  if (wi) wi.value = String(PP.cols);
  if (hi) hi.value = String(PP.rows);
  $('ppSizeInfo').textContent = '盘面 ' + PP.cols + '×' + PP.rows;
  $('ppBoardLabel').textContent = '练习 · 点灯盘面 · 编号 ' + PP.code;
  $('ppDiffBadge').textContent = data.bankNumber ? '题库 #' + data.bankNumber : '自动生成';
  $('ppResult').innerHTML = '';
  updateUrl();
  drawBoard();
  tickTimer();
}

function updateUrl() {
  if (PP.mode !== 'puzzle') return;
  const p = new URLSearchParams();
  p.set('mode', 'puzzle'); p.set('type', PP.type);
  if (PP.number) p.set('number', String(PP.number));
  else p.set('code', PP.code);
  p.set('size', String(PP.cols));
  if (PP.rows !== PP.cols) p.set('height', String(PP.rows));
  try { history.replaceState(null, '', 'play.html?' + p.toString()); } catch (e) {}
}

function tickTimer() {
  if (PP.solved) return;
  PP.elapsedMs = Date.now() - PP.startAt;
  const el = $('ppTimerInfo');
  if (el) el.textContent = '用时 ' + fmtClock(PP.elapsedMs);
}

function pushHistory() {
  PP.history.push({ bulbs: Array.from(PP.bulbs), marks: Array.from(PP.marks), order: PP.order.slice() });
  if (PP.history.length > 200) PP.history.shift();
}
function undo() {
  if (PP.solved || !PP.history.length) { showToast('没有可撤销的操作'); return; }
  const h = PP.history.pop();
  PP.bulbs = new Set(h.bulbs); PP.marks = new Set(h.marks); PP.order = h.order.slice();
  drawBoard();
}
function clearMarks() {
  if (PP.solved || !PP.marks.size) { showToast('当前没有叉号标记'); return; }
  pushHistory(); PP.marks.clear(); drawBoard();
}
function resetBoard() {
  if (PP.timer) clearInterval(PP.timer);
  PP.bulbs.clear(); PP.marks.clear(); PP.order = []; PP.history = [];
  PP.solved = false; PP.elapsedMs = 0; PP.startAt = Date.now();
  PP.timer = setInterval(tickTimer, 200);
  $('ppResult').innerHTML = '';
  drawBoard(); tickTimer();
  showToast('已重置盘面与计时');
}
function onCellClick(r, c) {
  if (PP.solved) return;
  const key = r + ',' + c;
  pushHistory();
  if (PP.bulbs.has(key)) {
    PP.bulbs.delete(key);
    PP.marks.add(key);
    const i = PP.order.indexOf(key); if (i >= 0) PP.order.splice(i, 1);
  } else if (PP.marks.has(key)) {
    PP.marks.delete(key);
  } else {
    PP.bulbs.add(key);
    PP.order.push(key);
  }
  drawBoard();
}
function removeBulb(key) {
  if (PP.solved || !PP.bulbs.has(key)) return;
  pushHistory();
  PP.bulbs.delete(key);
  PP.marks.add(key);
  const i = PP.order.indexOf(key); if (i >= 0) PP.order.splice(i, 1);
  drawBoard();
}

function drawBoard() {
  const box = $('ppBoard');
  const R = PP.grid.length, C = PP.grid[0] ? PP.grid[0].length : R;
  const lit = computeLit(PP.grid, PP.bulbs);
  let html = '<div class="lu-board pp-board" style="grid-template-columns:repeat(' + C + ', 1fr)">';
  for (let r = 0; r < R; r++) {
    for (let c = 0; c < C; c++) {
      const cell = PP.grid[r][c];
      const key = r + ',' + c;
      if (cell.type === 'white') {
        const isBulb = PP.bulbs.has(key);
        const isMark = PP.marks.has(key);
        const content = isBulb ? '💡' : (isMark ? '✕' : '');
        html += `<button class="lu-cell lu-white ${lit.has(key) ? 'lu-lit' : ''}" data-r="${r}" data-c="${c}">${content}</button>`;
      } else if (cell.type === 'number') {
        html += `<div class="lu-cell lu-number">${cell.value}</div>`;
      } else {
        html += `<div class="lu-cell lu-black"></div>`;
      }
    }
  }
  html += '</div>';
  box.innerHTML = html;
  box.querySelectorAll('.lu-white').forEach(b => b.onclick = () => onCellClick(+b.getAttribute('data-r'), +b.getAttribute('data-c')));

  let white = 0, litCnt = 0;
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
    if (PP.grid[r][c].type === 'white') { white++; if (lit.has(r + ',' + c)) litCnt++; }
  }
  $('ppLitInfo').textContent = '已点亮 ' + litCnt + ' / ' + white;

  // 右侧灯位列表（参考图1的钓线卡片）
  const slots = $('ppSlotList');
  const totalSlots = Math.max(9, Math.min(12, PP.order.length));
  let sh = '';
  for (let i = 0; i < totalSlots; i++) {
    const key = PP.order[i];
    if (key) {
      const [r, c] = key.split(',').map(Number);
      sh += `<button class="pp-slot filled" data-key="${key}"><span class="pp-slot-num">${i + 1}</span><span class="pp-slot-body"><strong>第 ${i + 1} 盏灯</strong><small>R${r + 1} · C${c + 1}</small></span></button>`;
    } else {
      sh += `<div class="pp-slot"><span class="pp-slot-num q">?</span><span class="pp-slot-body"><strong>灯位 ${String(i + 1).padStart(2, '0')}</strong><small>待放置</small></span></div>`;
    }
  }
  slots.innerHTML = sh;
  slots.querySelectorAll('.pp-slot.filled').forEach(el => el.onclick = () => removeBulb(el.getAttribute('data-key')));
}

function checkAnswer() {
  if (PP.solved) { generateNewPuzzle(); return; }
  const res = validateSolution(PP.grid, PP.bulbs);
  const box = $('ppResult');
  if (!res.solved) {
    box.innerHTML = `<div class="result-box result-no" style="margin-top:14px">❌ ${ppEsc(res.reasons[0] || '还没完成')}</div>`;
    return;
  }
  PP.solved = true;
  PP.elapsedMs = Date.now() - PP.startAt;
  clearInterval(PP.timer);
  tickTimer();
  saveSoloRecord(PP.elapsedMs, PP.code);
  box.innerHTML = `<div class="result-box result-ok" style="margin-top:14px">🎉 点亮成功！用时 <strong>${fmtPrecise(PP.elapsedMs)}</strong> · 已计入 ${PP.cols}×${PP.rows} 排行榜</div>
    <div style="text-align:center;margin-top:10px"><button class="btn btn-primary btn-sm" id="ppNextBtn">🎲 下一题</button> <button class="btn btn-ghost btn-sm" id="ppShowRankBtn">🏆 看排行</button></div>`;
  $('ppNextBtn').onclick = () => generateNewPuzzle();
  $('ppShowRankBtn').onclick = () => openSoloRank();
}

/** 按当前宽高设置一键生成全新唯一解题目 */
function generateNewPuzzle(quiet) {
  const wi = $('ppWidthInput'), hi = $('ppHeightInput');
  if (wi) PP.cols = Math.max(4, Math.min(14, parseInt(wi.value, 10) || PP.cols));
  if (hi) PP.rows = Math.max(4, Math.min(14, parseInt(hi.value, 10) || PP.rows));
  newPuzzle(AkariGen.randomCode(), PP.cols, null, PP.rows);
  if (!quiet) showToast('已按 ' + PP.cols + '×' + PP.rows + ' 生成全新唯一解题目 🎲');
}

/* ---------- 弹窗 ---------- */
function openRules() {
  if (PP.mode === 'puzzle') {
    $('ppRulesTitle').textContent = '💡 点灯完整规则';
    $('ppRulesContent').innerHTML = LIGHTUP_RULES;
  } else {
    const meta = GAME_META[PP.game] || GAME_META.splendor;
    $('ppRulesTitle').textContent = meta.logo + ' ' + meta.title + ' · 完整规则';
    $('ppRulesContent').innerHTML = GAME_RULES_HTML[PP.game] || '<p>规则加载中…</p>';
  }
  $('ppRulesModal').classList.remove('hidden');
}
function closeModal(id) { const el = $(id); if (el) el.classList.add('hidden'); }

function rankSizeLabel(key) {
  const s = String(key);
  return s.indexOf('x') >= 0 ? s.replace('x', '×') : s + '×' + s;
}
function renderRankSizeTabs() {
  const wrap = $('pprSizeTabs');
  if (!wrap) return;
  const keys = ['5', '6', '8', '10'];
  const cur = soloBoardKey(PP.cols, PP.rows);
  if (keys.indexOf(cur) < 0) keys.push(cur);
  wrap.innerHTML = keys.map(k => '<button class="ppr-seg-btn ' + (k === PP.rankSize ? 'active' : '') + '" data-size="' + k + '">' + rankSizeLabel(k) + '</button>').join('');
  wrap.querySelectorAll('.ppr-seg-btn').forEach(b => {
    b.onclick = () => {
      PP.rankSize = b.getAttribute('data-size');
      renderRankSizeTabs();
      $('pprStartBtn').textContent = '开始 ' + rankSizeLabel(PP.rankSize) + ' 挑战';
      renderSoloRank();
    };
  });
}
function openSoloRank() {
  PP.rankSize = soloBoardKey(PP.cols, PP.rows);
  renderRankSizeTabs();
  const meName = soloName();
  $('pprName').textContent = currentUser ? meName : '未登录';
  $('pprSub').textContent = currentUser ? '已登录 · 成绩将计入榜单' : '游客也能挑战（仅本地保存）';
  $('pprLoginBtn').classList.toggle('hidden', !!currentUser);
  $('pprAvatar').textContent = (meName || '?').slice(0, 1);
  $('pprStartBtn').textContent = '开始 ' + rankSizeLabel(PP.rankSize) + ' 挑战';
  const stat = PP.rankStat;
  document.querySelectorAll('#pprStatTabs .ppr-seg-btn').forEach(b => b.classList.toggle('active', b.getAttribute('data-stat') === stat));
  $('ppRankModal').classList.remove('hidden');
  renderSoloRank();
}
function openCodeModal() {
  $('ppCodeInput').value = '';
  $('ppCodeModal').classList.remove('hidden');
  $('ppCodeInput').focus();
}
function submitCode() {
  const raw = ($('ppCodeInput').value || '').trim().toUpperCase();
  if (!raw) { showToast('请输入编号或题目码'); return; }
  if (/^\d+$/.test(raw)) {
    const num = parseInt(raw, 10);
    if (num < 1 || num > 319) { showToast('题库编号为 1–319'); return; }
    newPuzzle(null, PP.cols, num, PP.cols);
    showToast('已加载题库编号 ' + num);
  } else {
    if (raw.length !== 6) { showToast('题目码为 6 位字母/数字'); return; }
    newPuzzle(raw, PP.cols, null, PP.rows);
    showToast('已加载题目码 ' + raw);
  }
  closeModal('ppCodeModal');
}

function shareLink() {
  if (PP.mode === 'room') {
    const code = $('mpRoomCode') ? $('mpRoomCode').textContent : '';
    copyText(location.origin + location.pathname + '?mode=room&code=' + code + '&game=' + (mpGameType || ''), '房间邀请链接已复制，发给好友即可进入同一房间 🔗');
    return;
  }
  copyText(location.href, PP.mode === 'puzzle' ? '题目邀请链接已复制，好友打开可挑战同一道题 🔗' : '游戏链接已复制，发给好友一起玩 🔗');
}

/* ---------- 桌游模式 ---------- */
let mountedGame = null;
function updateGameUrl() {
  if (PP.mode !== 'game') return;
  const p = new URLSearchParams();
  p.set('mode', 'game'); p.set('game', PP.game);
  if (PP.teamId) p.set('team', PP.teamId);
  if (PP.local) p.set('local', String(PP.local.count));
  try { history.replaceState(null, '', 'play.html?' + p.toString()); } catch (e) {}
}
function restartGame() {
  if (mountedGame && typeof mountedGame.destroy === 'function') mountedGame.destroy();
  mountedGame = null;
  mountGame();
}
function mountGame() {
  const meta = GAME_META[PP.game] || GAME_META.splendor;
  $('pgLogo').textContent = meta.logo;
  $('pgTitle').textContent = meta.title;
  $('pgDesc').textContent = meta.desc + (PP.local ? ' · 👥 ' + PP.local.count + ' 人本地同屏' : '');
  $('pgRulesBody').innerHTML = GAME_RULES_HTML[PP.game] || '';
  $('pgLocalBtn').textContent = PP.local ? '👥 本地 ' + PP.local.count + ' 人（重设）' : '👥 本地多人';
  $('pgAiBtn').classList.toggle('hidden', !PP.local);
  document.title = meta.title + ' · 脑力大世界';
  const name = (currentProfile && currentProfile.username) || (currentUser ? userName(currentUser) : '你');
  const onEnd = (r) => onStandaloneGameEnd(r, meta.name);
  const opts = { playerName: name, onEnd, local: PP.local };
  const mount = $('pgMount');
  if (PP.game === 'stoneage') mountedGame = StoneAge.createGame(opts);
  else if (PP.game === 'carcassonne') mountedGame = Carcassonne.createGame(opts);
  else if (PP.game === 'wingspan') mountedGame = Wingspan.createGame(opts);
  else mountedGame = Splendor.createGame(Object.assign({ targetScore: 15 }, opts));
  mountedGame.start(mount);
}
async function onStandaloneGameEnd(result, gameName) {
  if (result && result.local) return; // 本地多人同屏不记入个人团队积分
  if (currentUser && PP.teamId) {
    const earned = result.win ? 30 : 10;
    const notes = `${gameName} · ${result.win ? '胜利' : '参与'} · 你 ${result.playerScore}:${result.aiScore} 电脑`;
    try {
      await saveGameSession(gameName, PP.teamId, currentUser,
        [{ user_id: currentUser.id, score: result.playerScore, rank: result.win ? 1 : 2, is_winner: result.win }], notes);
      await addPointEvent(currentUser.id, PP.teamId, earned, notes);
      showToast(`对局已记录，${earned} 分计入团队积分榜 ✅`);
    } catch (e) { /* 静默 */ }
  }
}

/* ---------- 初始化 ---------- */
(async function init() {
  await initCommon();
  currentUser = await getSession();
  const params = new URLSearchParams(location.search);
  PP.mode = params.get('mode') || 'puzzle';
  PP.type = params.get('type') || 'lightup';
  PP.game = params.get('game') || 'splendor';
  PP.teamId = params.get('team') || '';
  PP.cols = Math.max(4, Math.min(14, parseInt(params.get('size'), 10) || 6));
  PP.rows = Math.max(4, Math.min(14, parseInt(params.get('height'), 10) || PP.cols));
  PP.size = PP.cols;
  const localParam = parseInt(params.get('local'), 10);
  const localCap = (GAME_META[PP.game] || GAME_META.splendor).cap;
  if (localParam >= 2 && localParam <= localCap) {
    PP.local = { count: localParam, names: Array.from({ length: localParam }, (_, i) => '玩家 ' + (i + 1)) };
  }

  // 绑定通用按钮
  $('ppShareBtn').onclick = shareLink;
  $('ppRulesBtn').onclick = openRules;
  $('ppRankBtn').onclick = () => { if (PP.mode === 'puzzle') openSoloRank(); else $('ppRulesBtn').click(); };
  $('ppRulesClose').onclick = $('ppRulesOk').onclick = () => closeModal('ppRulesModal');
  $('ppRulesModal').onclick = (e) => { if (e.target === $('ppRulesModal')) closeModal('ppRulesModal'); };
  $('ppRankClose').onclick = () => closeModal('ppRankModal');
  $('ppRankModal').onclick = (e) => { if (e.target === $('ppRankModal')) closeModal('ppRankModal'); };
  $('ppCodeClose').onclick = $('ppCodeCancel').onclick = () => closeModal('ppCodeModal');
  $('ppCodeModal').onclick = (e) => { if (e.target === $('ppCodeModal')) closeModal('ppCodeModal'); };
  $('ppCodeOk').onclick = submitCode;
  $('ppCodeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') submitCode(); });

  if (PP.mode === 'game') {
    $('viewPuzzle').classList.add('hidden');
    $('viewGame').classList.remove('hidden');
    $('ppRankBtn').style.display = 'none';
    $('pgCopyLink').onclick = shareLink;
    $('pgOnlineBtn').onclick = () => {
      location.href = 'multiplayer.html?game=' + encodeURIComponent(PP.game) + (PP.teamId ? '&team=' + encodeURIComponent(PP.teamId) : '');
    };
    $('pgLocalBtn').onclick = async () => {
      const meta = GAME_META[PP.game] || GAME_META.splendor;
      const cfg = await GameUI.setupLocal(meta.title, meta.cap);
      if (!cfg) return;
      PP.local = cfg;
      updateGameUrl();
      restartGame();
      showToast(cfg.count + ' 人本地同屏已就绪，请把设备交给 ' + cfg.names[0] + ' 👥');
    };
    $('pgAiBtn').onclick = () => {
      PP.local = null;
      updateGameUrl();
      restartGame();
      showToast('已切回人机对战');
    };
    mountGame();
    return;
  }

  if (PP.mode === 'room') {
    $('viewPuzzle').classList.add('hidden');
    $('viewGame').classList.add('hidden');
    $('ppRankBtn').style.display = 'none';
    const inviteBtn = $('mpCopyInvite');
    if (inviteBtn) inviteBtn.onclick = shareLink;
    return;
  }

  // 默认：谜题模式
  document.title = '点灯游戏 · 脑力大世界';
  $('ppRandomBtn').onclick = () => generateNewPuzzle();
  if ($('ppGenBtn')) $('ppGenBtn').onclick = () => generateNewPuzzle();
  $('ppCodeBtn').onclick = openCodeModal;
  const wi = $('ppWidthInput'), hi = $('ppHeightInput');
  if (wi) { wi.value = String(PP.cols); wi.onchange = () => generateNewPuzzle(); }
  if (hi) { hi.value = String(PP.rows); hi.onchange = () => generateNewPuzzle(); }
  $('ppUndoBtn').onclick = undo;
  $('ppClearBtn').onclick = clearMarks;
  $('ppResetBtn').onclick = resetBoard;
  $('ppCheckBtn').onclick = checkAnswer;
  document.querySelectorAll('#pprStatTabs .ppr-seg-btn').forEach(b => {
    b.onclick = () => {
      PP.rankStat = b.getAttribute('data-stat');
      document.querySelectorAll('#pprStatTabs .ppr-seg-btn').forEach(x => x.classList.toggle('active', x === b));
      renderSoloRank();
    };
  });
  $('pprStartBtn').onclick = () => {
    const key = String(PP.rankSize || soloBoardKey(PP.cols, PP.rows));
    const parts = key.split('x');
    PP.cols = Math.max(4, Math.min(14, parseInt(parts[0], 10) || 6));
    PP.rows = Math.max(4, Math.min(14, parseInt(parts[1], 10) || PP.cols));
    closeModal('ppRankModal');
    newPuzzle(AkariGen.randomCode(), PP.cols, null, PP.rows);
    showToast(PP.cols + '×' + PP.rows + ' 挑战开始，计时已启动 ⏱️');
  };
  $('pprUploadBtn').onclick = () => {
    if (!PP.solved) { showToast('请先完成当前题目，再上传成绩'); return; }
    saveSoloRecord(PP.elapsedMs, PP.code);
    renderSoloRank();
    showToast('成绩已上传：' + fmtPrecise(PP.elapsedMs));
  };
  $('pprLoginBtn').onclick = () => { location.href = 'login.html'; };

  const number = params.get('number');
  const code = params.get('code');
  if (number) newPuzzle(null, PP.cols, parseInt(number, 10) || 1, PP.cols);
  else if (code) newPuzzle(code.toUpperCase(), PP.cols, null, PP.rows);
  else newPuzzle(AkariGen.randomCode(), PP.cols, null, PP.rows);
})();
