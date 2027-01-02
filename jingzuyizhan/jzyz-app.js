/* ============================================================
 * 竞逐弈战 · 独立页面流程 / 计时 / 全服最佳排行榜
 * ============================================================ */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const STORE_KEY = 'jzyz_scores_v1';
  const CLOUD_TABLE = 'jzyz_rank_records';
  const PROJECTS = {
    warm1: {
      id: 'warm1', kind: 'akari', title: '热身 1《明灯迷局》', short: '明灯迷局', color: '',
      time: '1 月 02 日 09:00–19:00', diff: '★', tag: '热身预战 · 初动',
      rule: '在格网中放置灯泡，需满足：灯泡能照亮所有白格（同行/列无黑格阻挡即可照亮）；灯泡之间不能互相照亮；带数字的黑格，其四周相邻格的灯泡数量必须等于该数字。点击白格放置灯泡，再点取消点灯。',
      spec: '25 × 25 点灯盘面',
      url: 'https://ocw5n5wupz2py5fbegcm262y7i.srv.us/p/1553011231a844aeaeb52decd53e7742/',
    },
    warm2: {
      id: 'warm2', kind: 'nonogram', title: '热身 2《数字迷阵》', short: '数字迷阵', color: 'green',
      time: '1 月 02 日 10:00–20:00', diff: '★', tag: '热身预战 · 缓进',
      rule: '比赛盘面每一行左边或每一列上方的数字，和该行或该列上每一组相邻的黑色方格的长度以相同顺序一一对应，最后要找出所有的黑色方格。点击白格后变为黑色方格，再次点击则变为白格。',
      spec: '15 × 15 数织盘面',
      url: 'https://agbgzwwefspeijxwjunuhywozu.srv.us/b8de1ef4ca3c48729555e507/',
    },
    warm3: {
      id: 'warm3', kind: 'loop', title: '热身 3《珍珑棋局》', short: '珍珑棋局', color: 'gold',
      time: '1 月 02 日 11:00–21:00', diff: '★', tag: '热身预战 · 满蓄',
      rule: '选手在各圈之间画线，线段不需占满全部盘面，需形成一个没有交叉或分支的单环。环必须径直穿过白色圆圈；环必须在黑色圆圈处转弯。白圆径直穿过与黑圆转弯均无穿过格数限制，本题有多解情况，按规则完成即可。点击或连续滑动画线，再次点击线段即取消画线。',
      spec: '12 × 12 格点单环',
      url: 'https://ndrcnu6gl4qucu4fkxyt3gqare.srv.us/p/2ae4afdf4bc2481a80cdfd6f690061be/',
    },
  };

  let scores = loadScores();                 // 本机记录，仅作离线回退
  let cloudScores = {};                      // 全服原始成绩
  let cloudState = 'loading';                // loading | ready | local
  let cloudError = '';
  let current = null;
  let pending = null;
  let toastTimer = null;

  function loadScores() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; }
    catch (e) { return {}; }
  }
  function saveScores() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(scores)); } catch (e) {}
  }
  function fmt(ms) {
    const s = Math.max(0, Number(ms) || 0) / 1000;
    const m = Math.floor(s / 60), r = (s - m * 60).toFixed(1).padStart(4, '0');
    return String(m).padStart(2, '0') + ':' + r;
  }
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function toast(text) {
    const el = $('toast');
    el.textContent = text; el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
  }
  function keyOf(projectId, mode) { return projectId + '_' + mode; }
  function recordsFor(projectId, mode) {
    const key = keyOf(projectId, mode);
    return (cloudState === 'ready' ? cloudScores[key] : scores[key]) || [];
  }
  function bestOf(projectId, mode) {
    const list = recordsFor(projectId, mode);
    return list.length ? list.reduce((a, b) => Number(b.ms) < Number(a.ms) ? b : a) : null;
  }
  function rankedOf(projectId, mode) {
    const map = new Map();
    for (const s of recordsFor(projectId, mode)) {
      const key = s.uid || (String(s.id) + '|' + String(s.name));
      const old = map.get(key);
      if (!old || Number(s.ms) < Number(old.ms)) map.set(key, s);
    }
    return [...map.values()].sort((a, b) => Number(a.ms) - Number(b.ms) || String(a.at || '').localeCompare(String(b.at || '')));
  }

  /* ---------- 全服成绩：公开读、登记选手写入；口令绝不上传 ---------- */
  async function refreshCloudScores(quiet) {
    if (IS_DEMO_MODE || typeof supabaseClient === 'undefined' || !supabaseClient) {
      cloudState = 'local'; cloudError = '演示模式';
      renderCloudStatus(); renderProjects(); renderSide();
      return false;
    }
    cloudState = 'loading';
    if (!quiet) { renderCloudStatus(); renderSide(); }
    try {
      const { data, error } = await supabaseClient.from(CLOUD_TABLE)
        .select('id, user_id, player_key, player_no, player_name, project, mode, duration_ms, puzzle_code, created_at')
        .order('duration_ms', { ascending: true }).order('created_at', { ascending: true }).limit(10000);
      if (error) throw error;
      const next = {};
      (data || []).forEach(row => {
        if (!PROJECTS[row.project] || (row.mode !== 'archive' && row.mode !== 'random')) return;
        const key = keyOf(row.project, row.mode);
        if (!next[key]) next[key] = [];
        next[key].push({
          uid: row.user_id ? 'user:' + row.user_id : row.player_key,
          id: row.player_no || '0', name: row.player_name || '0',
          ms: Number(row.duration_ms), seed: row.puzzle_code || '', at: row.created_at,
          mode: row.mode,
        });
      });
      cloudScores = next; cloudState = 'ready'; cloudError = '';
      renderCloudStatus(); renderProjects(); renderSide();
      return true;
    } catch (e) {
      cloudState = 'local'; cloudError = (e && e.message) || '云端不可用';
      renderCloudStatus(); renderProjects(); renderSide();
      return false;
    }
  }
  async function uploadCloudScore(play, rec) {
    if (IS_DEMO_MODE || typeof supabaseClient === 'undefined' || !supabaseClient) return false;
    const payload = {
      user_id: play.player.userId || null,
      player_key: play.player.key,
      player_no: play.player.id,
      player_name: play.player.name,
      project: play.projectId,
      mode: play.mode,
      duration_ms: Math.max(1, Math.round(rec.ms)),
      puzzle_code: play.mode === 'archive' ? 'archive' : String(play.seed || ''),
    };
    const { error } = await supabaseClient.from(CLOUD_TABLE).insert(payload);
    if (error) throw error;
    return true;
  }
  function renderCloudStatus() {
    const note = $('jzCloudNote');
    note.className = 'jz-cloud-note' + (cloudState === 'ready' ? ' is-ready' : cloudState === 'local' ? ' is-local' : '');
    note.textContent = cloudState === 'ready'
      ? '全服排行榜已连接 · 每位选手按最佳用时排名'
      : cloudState === 'local' ? '云端排行榜暂未连接 · 当前显示本机成绩，联网成绩不会丢失' : '正在连接全服排行榜…';
    if (current) {
      $('jzRankStatus').textContent = cloudState === 'ready' ? '全服同步 · 自动记录每次完成成绩'
        : cloudState === 'local' ? '云端未连接，暂时显示本机成绩' : '正在读取全服成绩…';
    }
  }

  /* ---------- 卡片图形预览 ---------- */
  function previewSvg(kind) {
    if (kind === 'akari') {
      let cells = '';
      const walls = { 2: '2', 5: '', 11: '1', 18: '', 26: '0', 33: '', 38: '3' };
      const lamps = [0, 7, 13, 21, 29, 36];
      for (let i = 0; i < 40; i++) {
        const x = 48 + (i % 8) * 26, y = 14 + Math.floor(i / 8) * 26;
        const wall = Object.prototype.hasOwnProperty.call(walls, i);
        cells += `<rect x="${x}" y="${y}" width="25" height="25" rx="2" fill="${wall ? '#263a4c' : '#d5ecf4'}" fill-opacity="${wall ? '1' : '.14'}" stroke="currentColor" stroke-opacity=".28"/>`;
        if (wall && walls[i]) cells += `<text x="${x + 12.5}" y="${y + 17}" text-anchor="middle" fill="currentColor" font-size="11" font-weight="700">${walls[i]}</text>`;
        if (lamps.includes(i)) cells += `<circle cx="${x + 12.5}" cy="${y + 12.5}" r="5" fill="currentColor"/><circle cx="${x + 12.5}" cy="${y + 12.5}" r="9" fill="none" stroke="currentColor" stroke-opacity=".25"/>`;
      }
      return `<svg class="jz-preview" viewBox="0 0 300 170" aria-hidden="true">${cells}</svg>`;
    }
    if (kind === 'nonogram') {
      let cells = '';
      const black = [0, 1, 5, 8, 12, 13, 16, 18, 19, 22, 25, 26, 27, 30, 34, 37, 38, 39];
      for (let i = 0; i < 40; i++) {
        const x = 62 + (i % 8) * 23, y = 13 + Math.floor(i / 8) * 23;
        cells += `<rect x="${x}" y="${y}" width="21" height="21" rx="2" fill="${black.includes(i) ? 'currentColor' : '#d4eee2'}" fill-opacity="${black.includes(i) ? '.85' : '.1'}" stroke="currentColor" stroke-opacity=".22"/>`;
      }
      return `<svg class="jz-preview" viewBox="0 0 300 160" aria-hidden="true"><g fill="currentColor" font-size="10" font-weight="700" text-anchor="middle"><text x="73" y="9">2</text><text x="119" y="9">1</text><text x="165" y="9">3</text><text x="211" y="9">2</text></g><g fill="currentColor" font-size="10" text-anchor="end"><text x="53" y="31">2 1</text><text x="53" y="77">1 2</text><text x="53" y="123">3</text></g>${cells}</svg>`;
    }
    return `<svg class="jz-preview" viewBox="0 0 300 170" aria-hidden="true"><g stroke="currentColor" stroke-opacity=".18" fill="none"><path d="M55 25H245M55 55H245M55 85H245M55 115H245M55 145H245M75 15V155M115 15V155M155 15V155M195 15V155M235 15V155"/></g><path d="M75 85V55H155V25H235V85H195V145H115V115H75Z" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><g stroke-width="2"><circle cx="75" cy="55" r="7" fill="#152535" stroke="currentColor"/><circle cx="155" cy="25" r="7" fill="currentColor"/><circle cx="235" cy="85" r="7" fill="#152535" stroke="currentColor"/><circle cx="195" cy="145" r="7" fill="currentColor"/><circle cx="115" cy="115" r="7" fill="#152535" stroke="currentColor"/></g></svg>`;
  }

  function renderProjects() {
    const host = $('jzProjects');
    if (!host) return;
    host.innerHTML = Object.values(PROJECTS).map(p => {
      const archive = bestOf(p.id, 'archive'), random = bestOf(p.id, 'random');
      const label = cloudState === 'ready' ? '全服最佳' : '本机最佳';
      return `<article class="jz-card jz-project ${p.color}">
        <div class="jz-visual"><span class="jz-category">${p.tag}</span>${previewSvg(p.kind)}</div>
        <div class="jz-content">
          <h2>${p.title}</h2>
          <div class="jz-project-meta"><span>${p.spec}</span><span>${p.time}</span><a href="${p.url}" target="_blank" rel="noopener">官方原页 ↗</a></div>
          <div class="jz-best">${label} · 存档 <b>${archive ? fmt(archive.ms) : '--:--.-'}</b>　随机 <b>${random ? fmt(random.ms) : '--:--.-'}</b></div>
          <details class="jz-rule-details"><summary>查看项目规则</summary><p>${p.rule}</p></details>
          <div class="jz-project-btns">
            <button class="jz-btn primary" data-open="${p.id}" data-mode="archive">存档盘面 →</button>
            <button class="jz-btn" data-open="${p.id}" data-mode="random">随机题目 →</button>
          </div>
        </div>
      </article>`;
    }).join('');
    host.querySelectorAll('[data-open]').forEach(btn => {
      btn.onclick = () => openJoin(btn.dataset.open, btn.dataset.mode);
    });
  }

  function renderSide() {
    if (!current || !$('jzSideRank')) return;
    const list = rankedOf(current.projectId, current.mode);
    $('jzSideRank').innerHTML = list.length
      ? `<ol class="jz-score-list">${list.slice(0, 50).map((s, i) =>
          `<li title="${escapeHtml(s.at ? new Date(s.at).toLocaleString('zh-CN') : '')}"><span class="jz-rank ${i < 3 ? 'top' : ''}">${i + 1}</span>
           <span class="jz-score-who">${escapeHtml(s.name)} <small>#${escapeHtml(s.id)}</small></span>
           <span class="jz-score-time">${fmt(s.ms)}</span></li>`).join('')}</ol>`
      : '<div class="jz-empty">暂无成绩，完成一局后自动上榜。</div>';
    const all = recordsFor(current.projectId, 'archive').length + recordsFor(current.projectId, 'random').length;
    $('jzSideInfo').innerHTML = `<b>${PROJECTS[current.projectId].short}</b> · ${current.mode === 'archive' ? '存档盘面' : '随机题目'}
      <div>${current.seed ? '题号 ' + escapeHtml(current.seed) : '官方比赛存档盘面'}</div>
      <div>${cloudState === 'ready' ? '全服' : '本机'}累计记录 ${all} 局 · 同一选手只取最佳名次</div>`;
    renderCloudStatus();
  }

  function switchTab(tab) {
    $('jzTabArchive').classList.toggle('is-active', tab === 'archive');
    $('jzTabPredict').classList.toggle('is-active', tab === 'predict');
    $('jzTabArchive').setAttribute('aria-selected', String(tab === 'archive'));
    $('jzTabPredict').setAttribute('aria-selected', String(tab === 'predict'));
    $('jzSectionArchive').style.display = tab === 'archive' ? '' : 'none';
    $('jzSectionPredict').style.display = tab === 'predict' ? '' : 'none';
    if (tab === 'predict') closeGame(false);
  }

  /* ---------- 入场与计时 ---------- */
  function openJoin(projectId, mode) {
    pending = { projectId, mode };
    $('jzJoinTitle').textContent = PROJECTS[projectId].title;
    $('jzJoinMode').textContent = mode === 'archive' ? '官方比赛存档盘面' : '同规格随机题目';
    $('jzJoinNote').textContent = '';
    $('jzJoinMask').classList.add('is-open');
    setTimeout(() => $('jzInId').focus(), 30);
  }
  function closeJoin() { $('jzJoinMask').classList.remove('is-open'); pending = null; }
  async function makePlayerKey(id, pass, user) {
    if (user) return 'user:' + user.id;
    const source = 'jzyz-v1|' + id + '|' + pass;
    try {
      const bytes = new TextEncoder().encode(source);
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      return 'guest:' + [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, '0')).join('');
    } catch (e) {
      let h = 2166136261;
      for (let i = 0; i < source.length; i++) { h ^= source.charCodeAt(i); h = Math.imul(h, 16777619); }
      return 'guest:' + (h >>> 0).toString(16);
    }
  }
  async function startPlay() {
    if (!pending || $('jzJoinGo').disabled) return;
    const next = pending;
    $('jzJoinGo').disabled = true;
    try {
      let user = null;
      try { user = await getSession(); } catch (e) {}
      const id = $('jzInId').value.trim() || '0';
      const name = $('jzInName').value.trim() || '0';
      const pass = $('jzInPass').value || '0';
      const player = { id, name, userId: user ? user.id : null, key: await makePlayerKey(id, pass, user) };
      const projectId = next.projectId, mode = next.mode;
      closeJoin();
      let data, seed = '';
      if (mode === 'archive') data = window.JZYZ_ARCHIVE[projectId];
      else {
        seed = String(Date.now() % 1000000000);
        const n = Number(seed);
        if (projectId === 'warm1') data = { grid: JZYZ_GEN.akari25(n) };
        else if (projectId === 'warm2') data = JZYZ_GEN.nonogram15(n);
        else data = JZYZ_GEN.loop12(n);
      }
      if (current) { clearInterval(current.timer); current.engine.destroy(); current = null; }
      $('jzArchiveView').style.display = 'none';
      $('jzGameView').classList.add('is-open');
      $('jzGameTitle').textContent = PROJECTS[projectId].title;
      $('jzGameSub').textContent = (mode === 'archive' ? '官方存档盘面' : '随机题目 · 题号 ' + seed) + ' · ' + PROJECTS[projectId].spec;
      $('jzGameRule').textContent = PROJECTS[projectId].rule;
      $('jzIdentity').innerHTML = `编号 <b>${escapeHtml(player.id)}</b> · 名字 <b>${escapeHtml(player.name)}</b>`;
      const mount = $('jzBoardMount');
      mount.innerHTML = '';
      const engine = JZYZ_ENGINE.create(PROJECTS[projectId].kind, data, mount, onSolved);
      current = { projectId, mode, data, seed, engine, player, startAt: performance.now(), timer: null, finished: false };
      renderSide();
      $('jzClock').textContent = '00:00.0';
      current.timer = setInterval(() => {
        if (current && !current.finished) $('jzClock').textContent = fmt(performance.now() - current.startAt);
      }, 100);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      $('jzJoinGo').disabled = false;
    }
  }

  async function onSolved() {
    if (!current || current.finished) return;
    const play = current;
    play.finished = true;
    clearInterval(play.timer);
    const ms = Math.round(performance.now() - play.startAt);
    const prev = bestOf(play.projectId, play.mode);
    const rec = {
      uid: play.player.key, id: play.player.id, name: play.player.name, mode: play.mode,
      ms, seed: play.seed, at: new Date().toISOString(),
    };
    const key = keyOf(play.projectId, play.mode);
    if (!scores[key]) scores[key] = [];
    scores[key].push(rec);
    saveScores();
    renderSide();
    $('jzWinTime').textContent = fmt(ms);
    $('jzWinNote').textContent = '正在将本次成绩同步到全服排行榜…';
    $('jzWinMask').classList.add('is-open');
    let uploaded = false;
    try {
      uploaded = await uploadCloudScore(play, rec);
      if (uploaded) await refreshCloudScores(true);
    } catch (e) {
      cloudState = 'local'; cloudError = (e && e.message) || '上传失败';
      renderCloudStatus(); renderProjects(); renderSide();
    }
    if (current !== play) return;
    $('jzWinNote').textContent = uploaded
      ? (prev && ms < Number(prev.ms) ? '已刷新全服最佳成绩，并自动记入全服排行榜。' : '成绩已自动记入全服排行榜。')
      : '云端暂未连接，本次成绩已保存在本机；连接后可查看全服排行。';
  }

  function closeGame(showList = true) {
    if (current) { clearInterval(current.timer); current.engine.destroy(); current = null; }
    $('jzGameView').classList.remove('is-open');
    if (showList) $('jzArchiveView').style.display = '';
    $('jzWinMask').classList.remove('is-open');
  }

  /* ---------- 事件 ---------- */
  $('jzTabArchive').onclick = () => { history.replaceState(null, '', location.pathname); switchTab('archive'); };
  $('jzTabPredict').onclick = () => { history.replaceState(null, '', '#predict'); switchTab('predict'); };
  $('jzJoinCancel').onclick = closeJoin;
  $('jzJoinForm').onsubmit = e => { e.preventDefault(); startPlay(); };
  $('jzWinBack').onclick = () => { closeGame(); renderProjects(); };
  $('jzWinAgain').onclick = () => {
    if (!current) return;
    const next = { projectId: current.projectId, mode: current.mode };
    $('jzWinMask').classList.remove('is-open');
    openJoin(next.projectId, next.mode);
  };
  $('jzBackBtn').onclick = () => { closeGame(); renderProjects(); };
  $('jzUndoBtn').onclick = () => current && current.engine.undo();
  $('jzRedoBtn').onclick = () => current && current.engine.redo();
  $('jzResetBtn').onclick = () => {
    if (current && confirm('确定清空当前盘面吗？计时将继续。')) current.engine.reset();
  };
  $('jzSubmitBtn').onclick = () => {
    if (!current) return;
    $('jzCheckNote').textContent = current.engine.solved() ? '作答正确！' : '尚未满足全部规则，可继续作答。';
    if (!current.engine.solved()) setTimeout(() => { $('jzCheckNote').textContent = ''; }, 2500);
  };
  $('jzRankRefresh').onclick = async () => {
    $('jzRankRefresh').disabled = true;
    const ok = await refreshCloudScores();
    toast(ok ? '全服排行榜已刷新' : '云端暂未连接，仍显示本机成绩');
    $('jzRankRefresh').disabled = false;
  };
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && $('jzJoinMask').classList.contains('is-open')) closeJoin();
  });

  renderProjects();
  refreshCloudScores();
  if (location.hash === '#predict') switchTab('predict');
})();
