/* ============================================================
 * 解谜模块逻辑：列表、出题、做题
 * ============================================================ */

let currentUser = null;
let puzzles = [];
let mySolves = {};
let activePuzzle = null;

const diffLabel = { easy: '简单', medium: '中等', hard: '困难' };
const diffClass = { easy: 'diff-easy', medium: 'diff-medium', hard: 'diff-hard' };

/* ---------- 渲染列表 ---------- */
function renderPuzzles() {
  const list = $('puzzlesList');
  $('puzzleCount').textContent = '共 ' + puzzles.length + ' 题';

  if (puzzles.length === 0) {
    list.innerHTML = '<div class="empty-state" style="grid-column:1/-1"><span class="empty-icon">🧩</span>还没有谜题，来出第一道吧！</div>';
    return;
  }

  list.innerHTML = puzzles.map(p => {
    const solve = mySolves[p.id];
    const solved = solve && solve.is_solved;
    const mine = currentUser && p.creator_id === currentUser.id;
    return `
      <article class="item-card">
        <div class="item-head">
          <span class="avatar">${escapeHtml((p.author || '?').charAt(0).toUpperCase())}</span>
          <span style="font-size:13px">${escapeHtml(p.author || '玩家')}</span>
          <span style="font-size:12px;color:var(--text-muted)">· ${timeAgo(p.created_at)}</span>
          <span style="margin-left:auto" class="item-badge ${diffClass[p.difficulty] || 'diff-medium'}">${diffLabel[p.difficulty] || '中等'}</span>
        </div>
        <div class="item-title">${escapeHtml(p.title)}</div>
        <div class="item-desc">${escapeHtml(p.category || '逻辑')} · ${escapeHtml((p.description || '').slice(0, 40))}</div>
        ${p.image_url ? `<img class="item-img" src="${escapeHtml(p.image_url)}" alt="谜题配图" onerror="this.style.display='none'">` : ''}
        <div class="item-foot">
          ${solved ? '<span class="solved-tag">✓ 已解开</span>' : `<span>${solve ? '已尝试 ' + solve.attempts + ' 次' : '未尝试'}</span>`}
          <span class="spacer"></span>
          <button class="btn btn-primary btn-sm" data-solve="${escapeHtml(p.id)}">${solved ? '再做一次' : '去解答'}</button>
          ${mine ? `<button class="btn btn-ghost btn-sm" data-del="${escapeHtml(p.id)}">删除</button>` : ''}
        </div>
      </article>`;
  }).join('');
}

async function loadPuzzles() {
  const list = $('puzzlesList');
  list.innerHTML = '<div class="loading" style="grid-column:1/-1">加载中…</div>';
  try {
    puzzles = await fetchPuzzles();
    mySolves = await fetchMySolves(currentUser ? currentUser.id : null);
    renderPuzzles();
  } catch (err) {
    console.error(err);
    list.innerHTML = '<div class="empty-state" style="grid-column:1/-1">加载失败，请刷新重试。<br><small>' + escapeHtml(err.message) + '</small></div>';
  }
}

/* ---------- 出题表单 ---------- */
function toggleForm(show) {
  $('puzzleForm').classList.toggle('hidden', !show);
  if (show) $('pTitle').focus();
}

function clearForm() {
  ['pTitle', 'pContent', 'pImage', 'pAnswer'].forEach(id => $(id).value = '');
  $('pCategory').value = '逻辑';
  $('pDifficulty').value = 'medium';
}

/* ---------- 做题弹窗 ---------- */
function openSolveModal(puzzle) {
  activePuzzle = puzzle;
  $('solveBadge').innerHTML = `<span class="item-badge ${diffClass[puzzle.difficulty] || 'diff-medium'}">${diffLabel[puzzle.difficulty] || '中等'}</span> <span style="font-size:12px;color:var(--text-muted)">${escapeHtml(puzzle.category || '')}</span>`;
  $('solveTitle').textContent = puzzle.title;
  $('solveContent').textContent = puzzle.content;
  if (puzzle.image_url) {
    $('solveContent').innerHTML += `<br><img class="item-img" src="${escapeHtml(puzzle.image_url)}" alt="配图" onerror="this.style.display='none'">`;
  }
  $('answerInput').value = '';
  $('solveResult').innerHTML = '';
  $('solveModal').classList.remove('hidden');
  $('answerInput').focus();
}
function closeSolveModal() { $('solveModal').classList.add('hidden'); activePuzzle = null; }

/* ---------- 事件绑定 ---------- */
function bindEvents() {
  $('showFormBtn').onclick = () => {
    if (!currentUser) { showToast('请先登录再出题'); location.href = 'login.html'; return; }
    toggleForm(true);
  };
  $('cancelFormBtn').onclick = () => { clearForm(); toggleForm(false); };

  $('submitPuzzleBtn').onclick = async () => {
    const fields = {
      title: $('pTitle').value.trim(),
      category: $('pCategory').value,
      difficulty: $('pDifficulty').value,
      content: $('pContent').value.trim(),
      image_url: $('pImage').value.trim(),
      description: $('pContent').value.trim().slice(0, 40),
      answer: $('pAnswer').value.trim(),
    };
    if (!fields.title || !fields.content || !fields.answer) {
      showToast('标题、谜面、答案都要填哦'); return;
    }
    const btn = $('submitPuzzleBtn'); btn.disabled = true; btn.textContent = '发布中…';
    try {
      await addPuzzle(fields, currentUser);
      clearForm(); toggleForm(false); showToast('谜题发布成功！');
      await loadPuzzles();
    } catch (err) { showToast('发布失败：' + err.message); }
    finally { btn.disabled = false; btn.textContent = '发布谜题'; }
  };

  $('puzzlesList').addEventListener('click', async (e) => {
    const solveBtn = e.target.closest('[data-solve]');
    const delBtn = e.target.closest('[data-del]');
    if (solveBtn) {
      const p = puzzles.find(x => x.id === solveBtn.getAttribute('data-solve'));
      if (p) openSolveModal(p);
    }
    if (delBtn) {
      if (!confirm('确定删除这道谜题吗？')) return;
      try { await deletePuzzle(delBtn.getAttribute('data-del')); showToast('已删除'); await loadPuzzles(); }
      catch (err) { showToast('删除失败：' + err.message); }
    }
  });

  $('closeModalBtn').onclick = closeSolveModal;
  $('closeModalBtn2').onclick = closeSolveModal;
  $('solveModal').addEventListener('click', (e) => { if (e.target === $('solveModal')) closeSolveModal(); });

  $('submitAnswerBtn').onclick = async () => {
    if (!activePuzzle) return;
    if (!currentUser) { showToast('请先登录再答题'); closeSolveModal(); location.href = 'login.html'; return; }
    const answer = $('answerInput').value.trim();
    if (!answer) { showToast('先输入答案'); return; }
    const btn = $('submitAnswerBtn'); btn.disabled = true; btn.textContent = '判定中…';
    try {
      const ok = await checkAnswer(activePuzzle.id, answer);
      const rec = await recordSolve(activePuzzle.id, currentUser.id, ok);
      mySolves[activePuzzle.id] = { attempts: rec.attempts, is_solved: rec.is_solved };
      $('solveResult').innerHTML = ok
        ? '<div class="result-box result-ok">🎉 答对了！恭喜解开这道谜题</div>'
        : '<div class="result-box result-no">❌ 不对哦，再想想～（已尝试 ' + rec.attempts + ' 次）</div>';
      renderPuzzles();
    } catch (err) { showToast('判定失败：' + err.message); }
    finally { btn.disabled = false; btn.textContent = '提交答案'; }
  };

  $('answerInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('submitAnswerBtn').click(); });
}

/* ---------- 初始化 ---------- */
(async function init() {
  await initCommon();
  currentUser = await getSession();
  bindEvents();
  await loadPuzzles();
})();
