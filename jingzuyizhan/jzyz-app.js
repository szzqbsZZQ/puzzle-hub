/* ============================================================
 * 竞逐弈战 · 页面流程 / 计时 / 排行榜
 * ============================================================ */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const STORE_KEY = 'jzyz_scores_v1';
  const PROJECTS = {
    warm1: {
      id: 'warm1', kind: 'akari', title: '热身 1《明灯迷局》', short: '明灯迷局',
      time: '1 月 02 日 09:00–19:00', diff: '★', tag: '热身预战 · 初动',
      rule: '在格网中放置灯泡，需满足：灯泡能照亮所有白格（同行/列无黑格阻挡即可照亮）；灯泡之间不能互相照亮；带数字的黑格，其四周相邻格的灯泡数量必须等于该数字。点击白格放置灯泡，再点取消点灯。',
      spec: '25 × 25 点灯盘面',
      url: 'https://ocw5n5wupz2py5fbegcm262y7i.srv.us/p/1553011231a844aeaeb52decd53e7742/',
    },
    warm2: {
      id: 'warm2', kind: 'nonogram', title: '热身 2《数字迷阵》', short: '数字迷阵',
      time: '1 月 02 日 10:00–20:00', diff: '★', tag: '热身预战 · 缓进',
      rule: '比赛盘面每一行左边或每一列上方的数字，和该行或该列上每一组相邻的黑色方格的长度以相同顺序一一对应，最后要找出所有的黑色方格。点击白格后变为黑色方格，再次点击则变为白格。',
      spec: '15 × 15 数织盘面',
      url: 'https://agbgzwwefspeijxwjunuhywozu.srv.us/b8de1ef4ca3c48729555e507/',
    },
    warm3: {
      id: 'warm3', kind: 'loop', title: '热身 3《珍珑棋局》', short: '珍珑棋局',
      time: '1 月 02 日 11:00–21:00', diff: '★', tag: '热身预战 · 满蓄',
      rule: '选手在各圈之间画线，线段不需占满全部盘面，需形成一个没有交叉或分支的单环。环必须径直穿过白色圆圈；环必须在黑色圆圈处转弯。白圆径直穿过与黑圆转弯均无穿过格数限制，本题有多解情况，按规则完成即可。点击或连续滑动画线，再次点击线段即取消画线。',
      spec: '12 × 12 格点单环',
      url: 'https://ndrcnu6gl4qucu4fkxyt3gqare.srv.us/p/2ae4afdf4bc2481a80cdfd6f690061be/',
    },
  };

  let scores = loadScores();
  let current = null; // {projectId, mode, data, seed, engine, startAt, timer, player}

  function loadScores() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; }
    catch (e) { return {}; }
  }
  function saveScores() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(scores)); } catch (e) {}
  }
  function fmt(ms) {
    const s = Math.max(0, ms) / 1000;
    const m = Math.floor(s / 60), r = (s - m * 60).toFixed(1).padStart(4, '0');
    return String(m).padStart(2, '0') + ':' + r;
  }
  function bestOf(projectId, mode) {
    const list = scores[projectId + '_' + mode] || [];
    if (!list.length) return null;
    return list.reduce((a, b) => b.ms < a.ms ? b : a);
  }
  function rankedOf(projectId, mode) {
    const list = scores[projectId + '_' + mode] || [];
    const map = new Map();
    for (const s of list) {
      const key = s.id + '|' + s.name;
      const old = map.get(key);
      if (!old || s.ms < old.ms) map.set(key, s);
    }
    return [...map.values()].sort((a, b) => a.ms - b.ms);
  }
  function renderProjects() {
    const host = $('jzProjects');
    host.innerHTML = Object.values(PROJECTS).map(p => {
      const b1 = bestOf(p.id, 'archive'), b2 = bestOf(p.id, 'random');
      const best = [b1, b2].filter(Boolean).sort((a, b) => a.ms - b.ms)[0];
      return `<article class="jz-card jz-project">
        <div class="jz-project-top"><span class="jz-tag">${p.tag}</span><span class="jz-tag is-soft">难度 ${p.diff}</span></div>
        <h2>${p.title}</h2>
        <div class="jz-project-meta"><span>🕘 ${p.time}</span><span>🎯 ${p.spec}</span><a href="${p.url}" target="_blank" rel="noopener" style="color:var(--jz-blue);text-decoration:none">🔗 官方原页</a></div>
        <div class="jz-rule"><b>项目规则：</b>${p.rule}</div>
        ${best ? `<div class="jz-best">🏆 最佳成绩：${fmt(best.ms)} · ${escapeHtml(best.name)}（${best.mode === 'archive' ? '存档盘面' : '随机题目'}）</div>` : ''}
        <div class="jz-project-btns">
          <button class="jz-btn primary" data-open="${p.id}" data-mode="archive">📁 存档盘面</button>
          <button class="jz-btn" data-open="${p.id}" data-mode="random">🎲 随机题目</button>
        </div>
      </article>`;
    }).join('');
    host.querySelectorAll('[data-open]').forEach(btn => {
      btn.onclick = () => openJoin(btn.dataset.open, btn.dataset.mode);
    });
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function renderSide() {
    if (!current) return;
    const list = rankedOf(current.projectId, current.mode);
    $('jzSideRank').innerHTML = list.length
      ? `<ol class="jz-score-list">${list.slice(0, 8).map((s, i) =>
          `<li><span class="jz-rank ${i < 3 ? 'top' : ''}">${i + 1}</span>
           <span class="jz-score-who">${escapeHtml(s.name)} <small style="color:var(--jz-muted)">#${escapeHtml(s.id)}</small></span>
           <span class="jz-score-time">${fmt(s.ms)}</span></li>`).join('')}</ol>`
      : '<div class="jz-empty">暂无成绩，完成一局后会自动记录。</div>';
    const all = (scores[current.projectId + '_archive'] || []).length + (scores[current.projectId + '_random'] || []).length;
    $('jzSideInfo').innerHTML = `<b>${PROJECTS[current.projectId].short}</b> · ${current.mode === 'archive' ? '存档盘面' : '随机题目'}
      <div style="margin-top:4px">${current.seed ? '题号 ' + current.seed : '官方比赛存档盘面'}</div>
      <div style="margin-top:4px">本项目累计记录 ${all} 局</div>`;
  }
  function switchTab(tab) {
    $('jzTabArchive').classList.toggle('is-active', tab === 'archive');
    $('jzTabPredict').classList.toggle('is-active', tab === 'predict');
    $('jzSectionArchive').style.display = tab === 'archive' ? '' : 'none';
    $('jzSectionPredict').style.display = tab === 'predict' ? '' : 'none';
    if (tab === 'predict') closeGame();
  }

  /* ---------- 入场登记 ---------- */
  let pending = null;
  function openJoin(projectId, mode) {
    pending = { projectId, mode };
    $('jzJoinTitle').textContent = PROJECTS[projectId].title;
    $('jzJoinMode').textContent = mode === 'archive' ? '官方比赛存档盘面' : '同规格随机题目';
    $('jzJoinNote').textContent = '';
    $('jzJoinMask').classList.add('is-open');
    setTimeout(() => $('jzInId').focus(), 30);
  }
  function closeJoin() { $('jzJoinMask').classList.remove('is-open'); pending = null; }
  function startPlay() {
    if (!pending) return;
    const player = {
      id: $('jzInId').value.trim() || '0',
      name: $('jzInName').value.trim() || '0',
      pass: $('jzInPass').value.trim() || '0',
    };
    const projectId = pending.projectId, mode = pending.mode;
    closeJoin();
    let data, seed = '';
    if (mode === 'archive') {
      data = window.JZYZ_ARCHIVE[projectId === 'warm1' ? 'warm1' : projectId === 'warm2' ? 'warm2' : 'warm3'];
    } else {
      seed = String(Date.now() % 1000000000);
      const n = Number(seed);
      if (projectId === 'warm1') data = { grid: JZYZ_GEN.akari25(n) };
      else if (projectId === 'warm2') data = JZYZ_GEN.nonogram15(n);
      else data = JZYZ_GEN.loop12(n);
    }
    $('jzArchiveView').style.display = 'none';
    $('jzGameView').classList.add('is-open');
    $('jzGameTitle').textContent = PROJECTS[projectId].title;
    $('jzGameSub').textContent = (mode === 'archive' ? '官方存档盘面' : '随机题目 · 题号 ' + seed)
      + ' · ' + PROJECTS[projectId].spec;
    $('jzGameRule').textContent = PROJECTS[projectId].rule;
    $('jzIdentity').innerHTML = `编号 <b>${escapeHtml(player.id)}</b> · 名字 <b>${escapeHtml(player.name)}</b> · 口令已记录`;
    const mount = $('jzBoardMount');
    mount.innerHTML = '';
    const engine = JZYZ_ENGINE.create(PROJECTS[projectId].kind, data, mount, onSolved);
    current = { projectId, mode, data, seed, engine, player, startAt: performance.now(), timer: null, finished: false };
    renderSide();
    $('jzClock').textContent = '00:00.0';
    clearInterval(current.timer);
    current.timer = setInterval(() => {
      if (current && !current.finished) $('jzClock').textContent = fmt(performance.now() - current.startAt);
    }, 100);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function onSolved() {
    if (!current || current.finished) return;
    current.finished = true;
    clearInterval(current.timer);
    const ms = Math.round(performance.now() - current.startAt);
    const key = current.projectId + '_' + current.mode;
    const prev = bestOf(current.projectId, current.mode);
    const rec = {
      id: current.player.id, name: current.player.name, mode: current.mode,
      ms: ms, seed: current.seed, date: new Date().toISOString(),
    };
    if (!scores[key]) scores[key] = [];
    scores[key].push(rec);
    saveScores();
    renderSide();
    $('jzWinTime').textContent = fmt(ms);
    $('jzWinNote').textContent = prev && ms < prev.ms
      ? '🎉 刷新了本项目最佳成绩！成绩已自动记入排行榜。'
      : (prev ? '成绩已自动记入排行榜（最佳 ' + fmt(prev.ms) + '）。' : '成绩已自动记入排行榜。');
    $('jzWinMask').classList.add('is-open');
  }
  function closeGame() {
    if (current) { clearInterval(current.timer); current.engine.destroy(); current = null; }
    $('jzGameView').classList.remove('is-open');
    $('jzArchiveView').style.display = '';
    $('jzWinMask').classList.remove('is-open');
  }

  /* ---------- 初始化 ---------- */
  $('jzTabArchive').onclick = () => switchTab('archive');
  $('jzTabPredict').onclick = () => switchTab('predict');
  $('jzJoinCancel').onclick = closeJoin;
  $('jzJoinGo').onclick = startPlay;
  $('jzJoinForm').onsubmit = e => { e.preventDefault(); startPlay(); };
  $('jzWinBack').onclick = () => { $('jzWinMask').classList.remove('is-open'); closeGame(); renderProjects(); };
  $('jzWinAgain').onclick = () => {
    $('jzWinMask').classList.remove('is-open');
    if (current) openJoin(current.projectId, current.mode);
  };
  $('jzBackBtn').onclick = () => { closeGame(); renderProjects(); };
  $('jzUndoBtn').onclick = () => current && current.engine.undo();
  $('jzRedoBtn').onclick = () => current && current.engine.redo();
  $('jzResetBtn').onclick = () => {
    if (!current) return;
    if (confirm('确定清空当前盘面吗？计时将继续。')) current.engine.reset();
  };
  $('jzSubmitBtn').onclick = () => {
    if (!current) return;
    if (current.engine.solved()) {
      $('jzCheckNote').textContent = '✅ 作答正确！';
    } else {
      $('jzCheckNote').textContent = '尚未满足全部规则，可继续作答。';
      setTimeout(() => { $('jzCheckNote').textContent = ''; }, 2500);
    }
  };
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && $('jzJoinMask').classList.contains('is-open')) closeJoin();
  });
  renderProjects();
  if (typeof initCommon === 'function') initCommon();
})();
