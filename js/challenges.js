/* ============================================================
 * 脑力题目模块逻辑
 * 题目列表 / 答题判分 / 排行榜
 * ============================================================ */

// currentUser / currentProfile 由 common.js 全局提供
let allChallenges = [];
let myAttempts = {};
let currentChallenge = null;
let visibleChallenges = [];   // 当前展示的一批题目
const BATCH_SIZE = 6;          // 每批最多显示题数

/** 随机抽取一批题目（洗牌后取前 N 个），不足 N 个则全部显示 */
function shuffleBatch() {
  const arr = allChallenges.slice();
  // Fisher-Yates 洗牌
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  visibleChallenges = arr.slice(0, BATCH_SIZE);
}

const diffLabel = { easy: '简单', medium: '中等', hard: '困难', master: '大师', grand: '宗师', legend: '传奇' };

function difficultyBadge(d) {
  return `<span class="item-badge diff-${d}">${diffLabel[d] || d}</span>`;
}

/** 渲染我的状态条 */
function renderMyStatus() {
  const box = $('myStatus');
  if (!box) return;
  const solved = Object.values(myAttempts).filter(a => a.solved).length;
  const earned = Object.values(myAttempts).reduce((s, a) => s + (a.earned || 0), 0);
  box.classList.remove('hidden');
  box.innerHTML = `
    <div class="status-item"><div class="num">${solved}</div><div class="lab">已攻克</div></div>
    <div class="status-item"><div class="num">${earned}</div><div class="lab">我的积分</div></div>
    <div class="status-item"><div class="num">${Object.keys(myAttempts).length}</div><div class="lab">已尝试</div></div>
  `;
}

/** 渲染题目列表 */
function renderChallenges() {
  const list = $('challengesList');
  const total = allChallenges.length;
  $('challengeCount').textContent = total > BATCH_SIZE
    ? `本批 ${visibleChallenges.length} 题 / 共 ${total} 题`
    : `共 ${total} 题`;
  if (!visibleChallenges.length) {
    list.innerHTML = `<div class="empty-state">还没有题目，快来挑战吧</div>`;
    return;
  }
  list.innerHTML = visibleChallenges.map((c) => {
    const st = myAttempts[c.id];
    const solvedTag = st && st.solved ? `<span class="solved-tag">✓ 已答对</span>` : '';
    return `
      <div class="item-card">
        <div class="item-head">
          ${difficultyBadge(c.difficulty)}
          <span class="item-badge diff-medium">${escapeHtml(c.category || '逻辑')}</span>
          <span class="item-badge diff-easy">+${c.points} 分</span>
        </div>
        <div class="item-title">${escapeHtml(c.title)}</div>
        <div class="item-desc">${escapeHtml(c.description || c.content.slice(0, 60))}</div>
        <div class="item-foot">
          <span>${solvedTag || (st ? `已尝试 ${st.attempts} 次` : '未挑战')}</span>
          <span class="spacer"></span>
          <button class="btn btn-primary btn-sm" data-id="${c.id}">去挑战</button>
        </div>
      </div>`;
  }).join('');
  list.querySelectorAll('button[data-id]').forEach(btn => {
    btn.onclick = () => openSolve(btn.getAttribute('data-id'));
  });
}

/** 打开答题弹窗 */
function openSolve(id) {
  const c = allChallenges.find(x => x.id === id);
  if (!c) return;
  currentChallenge = c;
  const opts = Array.isArray(c.options) && c.options.length ? c.options : null;
  let inputHtml;
  if (opts) {
    inputHtml = `<div class="option-list">${opts.map((o, i) =>
      `<label class="option-item"><input type="radio" name="answerOpt" value="${escapeHtml(o)}"> <span>${escapeHtml(o)}</span></label>`
    ).join('')}</div>`;
  } else {
    inputHtml = `<input type="text" id="answerInput" class="answer-input" placeholder="输入你的答案" autocomplete="off">`;
  }
  $('solveContent').innerHTML = `
    <h3>${escapeHtml(c.title)}</h3>
    <div style="display:flex;gap:8px;margin-bottom:14px">
      ${difficultyBadge(c.difficulty)}
      <span class="item-badge diff-easy">+${c.points} 分</span>
    </div>
    <p class="question-text">${escapeHtml(c.content)}</p>
    ${inputHtml}
    <div id="answerResult"></div>
    <div class="form-foot" style="margin-top:18px">
      <button class="btn btn-ghost" id="cancelSolveBtn">取消</button>
      <button class="btn btn-primary" id="submitAnswerBtn">提交答案</button>
    </div>
    ${!currentUser ? '<p class="auth-hint" style="text-align:center;margin-top:14px">登录后答题才能计入排行榜</p>' : ''}
  `;
  $('solveModal').classList.remove('hidden');
  $('cancelSolveBtn').onclick = closeSolve;
  $('submitAnswerBtn').onclick = submitAnswer;
}

function closeSolve() {
  $('solveModal').classList.add('hidden');
  currentChallenge = null;
}

/** 提交答案并判分 */
async function submitAnswer() {
  const c = currentChallenge;
  if (!c) return;
  const opts = Array.isArray(c.options) && c.options.length ? c.options : null;
  let answer = '';
  if (opts) {
    const checked = document.querySelector('input[name="answerOpt"]:checked');
    if (!checked) { showToast('请先选择一个答案'); return; }
    answer = checked.value;
  } else {
    const input = $('answerInput');
    answer = input ? input.value.trim() : '';
    if (!answer) { showToast('请输入答案'); return; }
  }

  const btn = $('submitAnswerBtn');
  btn.disabled = true; btn.textContent = '判定中…';

  try {
    const correct = await checkChallengeAnswer(c.id, answer);
    let earned = 0;
    if (currentUser) {
      earned = await submitAttempt(c.id, currentUser.id, answer, correct, c.points);
      myAttempts = await fetchMyAttempts(currentUser.id);
      renderMyStatus();
      renderChallenges();
    }
    const box = $('answerResult');
    box.innerHTML = correct
      ? `<div class="result-box result-ok">🎉 答对了！${currentUser ? `获得 ${earned} 分` : '登录后即可计分'}</div>`
      : `<div class="result-box result-no">❌ 答错了，再想想～</div>`;
    btn.disabled = false; btn.textContent = '再答一次';
  } catch (e) {
    showToast('判题失败：' + (e.message || e));
    btn.disabled = false; btn.textContent = '提交答案';
  }
}

/** 渲染排行榜 */
async function renderRank() {
  const box = $('rankBox');
  box.innerHTML = `<div class="loading">加载中…</div>`;
  try {
    const rows = await fetchLeaderboard();
    if (!rows.length) {
      box.innerHTML = `<div class="empty-state">还没有人上榜，快来答题拿第一吧</div>`;
      return;
    }
    const me = currentUser;
    let html = `<table class="rank-table"><thead><tr><th>排名</th><th>玩家</th><th>积分</th><th>答对</th></tr></thead><tbody>`;
    rows.forEach((r, i) => {
      const rank = i + 1;
      const medal = rank <= 3 ? ['🥇','🥈','🥉'][rank - 1] : `#${rank}`;
      const isMe = me && r.user_id === me.id;
      html += `<tr style="${isMe ? 'background:var(--bg)' : ''}">
        <td><span class="rank-num ${rank <= 3 ? 'rank-' + rank : ''}">${medal}</span></td>
        <td><strong>${escapeHtml(r.username || '玩家')}</strong>${isMe ? ' <span class="item-badge diff-easy">我</span>' : ''}</td>
        <td><strong>${r.total_points}</strong></td>
        <td>${r.solved_count}</td>
      </tr>`;
    });
    html += `</tbody></table>`;
    box.innerHTML = html;
  } catch (e) {
    box.innerHTML = `<div class="empty-state">加载失败：${escapeHtml(e.message || e)}</div>`;
  }
}

/** Tab 切换 */
function initTabs() {
  const tabs = {
    c: { btn: $('tabChallenges'), view: $('viewChallenges') },
    l: { btn: $('tabLightup'), view: $('viewLightup') },
    r: { btn: $('tabRank'), view: $('viewRank') },
  };
  const activate = (key) => {
    Object.values(tabs).forEach(t => { t.btn.classList.remove('active'); t.view.classList.add('hidden'); });
    tabs[key].btn.classList.add('active');
    tabs[key].view.classList.remove('hidden');
    if (key === 'r') renderRank();
    if (key === 'l') initLightup();
  };
  tabs.c.btn.onclick = () => activate('c');
  tabs.l.btn.onclick = () => activate('l');
  tabs.r.btn.onclick = () => activate('r');
}

(async function init() {
  await initCommon();
  currentUser = await getSession();
  initTabs();
  // 弹窗关闭
  $('closeModalBtn').onclick = closeSolve;
  $('solveModal').onclick = (e) => { if (e.target === $('solveModal')) closeSolve(); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSolve(); });

  // 换一批按钮
  $('shuffleBtn').onclick = () => {
    shuffleBatch();
    renderChallenges();
    showToast('已为你换了一批新题目 🎲');
  };

  try {
    allChallenges = await fetchChallenges();
    if (currentUser) myAttempts = await fetchMyAttempts(currentUser.id);
    shuffleBatch();
    renderMyStatus();
    renderChallenges();
  } catch (e) {
    $('challengesList').innerHTML = `<div class="empty-state">加载失败：${escapeHtml(e.message || e)}</div>`;
  }
})();
