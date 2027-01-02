/* ============================================================
 * 竞逐弈战 · 网站账号 / 题号分享 / 计时 / 独立全服排行榜
 * ============================================================ */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const STORE_KEY = 'jzyz_scores_v1';
  const CLOUD_TABLE = 'jzyz_rank_records';
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const INITIAL_SEARCH = location.search;
  const INITIAL_HASH = location.hash;
  const ARCHIVE_CODES = { warm1: 'BACW1A', warm2: 'BACW2A', warm3: 'BACW3A' };
  const PROJECTS = {
    warm1: {
      id: 'warm1', kind: 'akari', title: '热身 1《明灯迷局》', short: '明灯迷局', color: '',
      time: '1 月 02 日 09:00–19:00', diff: '★', tag: '热身预战 · 初动',
      rule: '在格网中放置灯泡，需满足：灯泡能照亮所有白格（同行/列无黑格阻挡即可照亮）；灯泡之间不能互相照亮；带数字的黑格，其四周相邻格的灯泡数量必须等于该数字。点击白格放置灯泡，再点取消点灯。',
      spec: '25 × 25 点灯盘面',
    },
    warm2: {
      id: 'warm2', kind: 'nonogram', title: '热身 2《数字迷阵》', short: '数字迷阵', color: 'green',
      time: '1 月 02 日 10:00–20:00', diff: '★', tag: '热身预战 · 缓进',
      rule: '比赛盘面每一行左边或每一列上方的数字，和该行或该列上每一组相邻的黑色方格的长度以相同顺序一一对应，最后要找出所有的黑色方格。点击白格后变为黑色方格，再次点击则变为白格。',
      spec: '15 × 15 数织盘面',
    },
    warm3: {
      id: 'warm3', kind: 'loop', title: '热身 3《珍珑棋局》', short: '珍珑棋局', color: 'gold',
      time: '1 月 02 日 11:00–21:00', diff: '★', tag: '热身预战 · 满蓄',
      rule: '选手在各圈之间画线，线段不需占满全部盘面，需形成一个没有交叉或分支的单环。环必须径直穿过白色圆圈；环必须在黑色圆圈处转弯。白圆径直穿过与黑圆转弯均无穿过格数限制，本题有多解情况，按规则完成即可。点击或连续滑动画线，再次点击线段即取消画线。',
      spec: '12 × 12 格点单环',
    },
  };

  let scores = loadScores();
  let cloudScores = {};
  let cloudState = 'loading'; // loading | ready | local
  let cloudError = '';
  let siteUser = null;
  let siteProfile = null;
  let current = null;
  let rankProject = 'warm1';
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
    toastTimer = setTimeout(() => { el.hidden = true; }, 2800);
  }
  function keyOf(projectId, mode) { return projectId + '_' + mode; }
  function recordsFor(projectId, mode) {
    const key = keyOf(projectId, mode);
    // 本机游客的成绩只存在本设备，与全服成绩合并展示，保证自己能看到刚完成的成绩
    if (cloudState === 'ready' && isLocalPlayer()) {
      return (cloudScores[key] || []).concat(scores[key] || []);
    }
    return (cloudState === 'ready' ? cloudScores[key] : scores[key]) || [];
  }
  function bestOf(projectId, mode) {
    const list = recordsFor(projectId, mode);
    return list.length ? list.reduce((a, b) => Number(b.ms) < Number(a.ms) ? b : a) : null;
  }
  function rankedOf(projectId, mode) {
    const map = new Map();
    for (const s of recordsFor(projectId, mode)) {
      const key = s.uid || s.name;
      const old = map.get(key);
      if (!old || Number(s.ms) < Number(old.ms)) map.set(key, s);
    }
    return [...map.values()].sort((a, b) => Number(a.ms) - Number(b.ms) || String(a.at || '').localeCompare(String(b.at || '')));
  }
  function accountName() {
    return (siteProfile && siteProfile.username) || (siteUser && userName(siteUser)) || '游客';
  }
  function isLocalPlayer() { return !!(siteUser && siteUser.is_local_guest); }
  function myKey() {
    if (!siteUser) return '';
    return isLocalPlayer() ? 'guest:' + guestCodeOf(siteUser) : 'user:' + siteUser.id;
  }
  function renderAccount() {
    const gcode = isGuestUser(siteUser) ? guestCodeOf(siteUser) : '';
    $('jzAccountName').textContent = accountName() + (gcode ? ' · 🎫' + gcode : '');
    $('jzLoginBtn').textContent = '账号设置';
  }
  /* 游玩不需要账号：没有网站账号时自动建立纯本机游客身份，不发任何邮件 */
  async function ensureSession() {
    if (siteUser) return siteUser;
    try {
      siteUser = await getSession();
      siteProfile = siteUser ? await getMyProfile() : null;
    } catch (e) { siteUser = null; siteProfile = null; }
    if (!siteUser) siteUser = getLocalGuest() || createLocalGuest('游客');
    renderAccount();
    return siteUser;
  }
  function cloudReason(e) {
    const msg = String((e && e.message) || e || '云端不可用');
    const code = e && e.code;
    if (code === 'PGRST205' || code === '42P01' || /Could not find the table|does not exist/i.test(msg)) {
      return '云端成绩表尚未创建，请在 Supabase SQL Editor 执行 upgrade-jzyz.sql';
    }
    if (code === '42501' || /permission denied|row-level security|JWT|Unauthorized/i.test(msg)) {
      return '云端权限未配置或登录已过期，请重新登录并检查 upgrade-jzyz.sql';
    }
    if (/Failed to fetch|NetworkError|fetch/i.test(msg)) return '无法连接 Supabase，请检查网络后重试';
    return msg;
  }

  /* ---------- 全服成绩：公开读取，仅登录账号写入 ---------- */
  async function refreshCloudScores(quiet) {
    if (IS_DEMO_MODE || typeof supabaseClient === 'undefined' || !supabaseClient) {
      cloudState = 'local'; cloudError = window.__supabaseLoadError || '演示模式未配置 Supabase';
      renderCloudStatus(); renderProjects(); renderRank();
      return false;
    }
    cloudState = 'loading';
    if (!quiet) { renderCloudStatus(); renderRank(); }
    try {
      const { data, error } = await supabaseClient.from(CLOUD_TABLE)
        .select('id, user_id, player_key, player_name, project, mode, duration_ms, puzzle_code, created_at')
        .order('duration_ms', { ascending: true }).order('created_at', { ascending: true }).limit(10000);
      if (error) throw error;
      const next = {};
      (data || []).forEach(row => {
        if (!PROJECTS[row.project] || row.mode !== 'random') return;
        const key = keyOf(row.project, row.mode);
        if (!next[key]) next[key] = [];
        next[key].push({
          uid: row.user_id ? 'user:' + row.user_id : row.player_key,
          name: row.player_name || '网站用户', ms: Number(row.duration_ms),
          seed: row.puzzle_code || '', at: row.created_at, mode: row.mode,
        });
      });
      cloudScores = next; cloudState = 'ready'; cloudError = '';
      renderCloudStatus(); renderProjects(); renderRank();
      return true;
    } catch (e) {
      cloudState = 'local'; cloudError = cloudReason(e);
      renderCloudStatus(); renderProjects(); renderRank();
      return false;
    }
  }
  async function uploadCloudScore(play, rec) {
    if (play.mode !== 'random') return false;
    if (isLocalPlayer()) return false; // 本机游客成绩只记本机，不触发任何云端认证
    if (IS_DEMO_MODE || typeof supabaseClient === 'undefined' || !supabaseClient) return false;
    if (!play.player.userId) return false;
    const payload = {
      user_id: play.player.userId,
      player_key: play.player.key,
      player_name: play.player.name,
      project: play.projectId,
      mode: play.mode,
      duration_ms: Math.max(1, Math.round(rec.ms)),
      puzzle_code: String(play.seed || ''),
    };
    const { error } = await supabaseClient.from(CLOUD_TABLE).insert(payload);
    if (error) throw error;
    return true;
  }
  function renderCloudStatus() {
    const note = $('jzCloudNote');
    note.className = 'jz-cloud-note' + (cloudState === 'ready' ? ' is-ready' : cloudState === 'local' ? ' is-local' : '');
    note.textContent = cloudState === 'ready'
      ? (isLocalPlayer() ? '免注册直接游玩 · 本机成绩与全服榜合并显示（本机成绩仅存此设备）；登录正式账号可同步到全服'
        : '全服排行榜已连接 · 每位网站账号按最佳用时排名')
      : cloudState === 'local' ? '云端未连接：' + cloudError + '。当前仅显示本机成绩，不影响游玩。' : '正在连接全服排行榜…';
    note.title = cloudError;
    if ($('jzRankMask').classList.contains('is-open')) renderRankStatus();
  }
  function renderRankStatus() {
    $('jzRankStatus').textContent = cloudState === 'ready'
      ? (isLocalPlayer() ? '全服成绩 + 本机成绩合并显示 · 本机成绩仅存在此设备' : '全服同步 · 自动记录完成成绩')
      : cloudState === 'local' ? '本机成绩 · ' + cloudError : '正在读取全服成绩…';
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
      const random = bestOf(p.id, 'random');
      const label = cloudState === 'ready' ? '全服随机最佳' : '本机随机最佳';
      return `<article class="jz-card jz-project ${p.color}">
        <div class="jz-visual"><span class="jz-category">${p.tag}</span>${previewSvg(p.kind)}</div>
        <div class="jz-content">
          <h2>${p.title}</h2>
          <div class="jz-project-meta"><span>${p.spec}</span><span>${p.time}</span></div>
          <div class="jz-best">${label} <b>${random ? fmt(random.ms) : '--:--.-'}</b></div>
          <details class="jz-rule-details"><summary>查看项目规则</summary><p>${p.rule}</p></details>
          <div class="jz-project-btns">
            <button class="jz-btn primary" data-open="${p.id}" data-mode="archive">存档盘面 →</button>
            <button class="jz-btn" data-open="${p.id}" data-mode="random">随机题目 →</button>
            <button class="jz-btn jz-card-rank" data-rank="${p.id}" title="查看${p.short}随机题排行榜">🏆<span>排行</span></button>
          </div>
        </div>
      </article>`;
    }).join('');
    host.querySelectorAll('[data-open]').forEach(btn => {
      btn.onclick = () => startPlay(btn.dataset.open, btn.dataset.mode);
    });
    host.querySelectorAll('[data-rank]').forEach(btn => {
      btn.onclick = () => openRank(btn.dataset.rank);
    });
  }

  /* ---------- 独立排行榜 ---------- */
  function openRank(projectId) {
    rankProject = projectId || (current ? current.projectId : rankProject);
    $('jzWinMask').classList.remove('is-open');
    $('jzRankMask').classList.add('is-open');
    renderRank();
  }
  function closeRank() { $('jzRankMask').classList.remove('is-open'); }
  function renderRank() {
    if (!$('jzRankMask') || !$('jzRankMask').classList.contains('is-open')) return;
    $('jzRankTitle').textContent = PROJECTS[rankProject].short + ' · 随机题最佳排行';
    renderRankStatus();
    const list = rankedOf(rankProject, 'random');
    $('jzRankList').innerHTML = list.length
      ? `<ol class="jz-score-list">${list.slice(0, 100).map((s, i) =>
          `<li class="${s.uid === myKey() ? 'is-me' : ''}" title="${escapeHtml(s.at ? new Date(s.at).toLocaleString('zh-CN') : '')}"><span class="jz-rank ${i < 3 ? 'top' : ''}">${i + 1}</span>
           <span class="jz-score-who">${escapeHtml(s.name)}${s.uid === myKey() ? ' <small>我</small>' : ''}</span>
           <span class="jz-score-code">${escapeHtml(s.seed || '')}</span><span class="jz-score-time">${fmt(s.ms)}</span></li>`).join('')}</ol>`
      : '<div class="jz-empty">暂无成绩，完成一局后自动上榜。</div>';
  }

  /* ---------- 题号、链接与账号 ---------- */
  function randomCode() {
    let out = '';
    if (window.crypto && crypto.getRandomValues) {
      const bytes = new Uint8Array(6); crypto.getRandomValues(bytes);
      for (const b of bytes) out += CODE_CHARS[b % CODE_CHARS.length];
    } else {
      for (let i = 0; i < 6; i++) out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    return out;
  }
  function codeSeed(code) {
    let h = 2166136261;
    const source = 'BAC-JZYZ|' + String(code).toUpperCase();
    for (let i = 0; i < source.length; i++) { h ^= source.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function playUrl(projectId, mode, code) {
    const url = new URL(location.href);
    url.search = ''; url.hash = '';
    url.searchParams.set('project', projectId);
    url.searchParams.set('mode', mode);
    url.searchParams.set('code', code || ARCHIVE_CODES[projectId]);
    return url.pathname + url.search;
  }
  function puzzleData(projectId, mode, code) {
    if (mode === 'archive') return window.JZYZ_ARCHIVE[projectId];
    const seed = codeSeed(code);
    if (projectId === 'warm1') return { grid: JZYZ_GEN.akari25(seed) };
    if (projectId === 'warm2') return JZYZ_GEN.nonogram15(seed);
    return JZYZ_GEN.loop12(seed);
  }
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      const input = document.createElement('textarea');
      input.value = text; input.style.position = 'fixed'; input.style.opacity = '0';
      document.body.appendChild(input); input.select(); document.execCommand('copy'); input.remove();
    }
  }
  async function sharePuzzle() {
    if (!current) return;
    const url = new URL(playUrl(current.projectId, current.mode, current.seed), location.origin).href;
    await copyText(url);
    toast('本题链接已复制，好友打开可挑战题号 ' + current.seed);
  }

  /* ---------- 账号设置：免注册、零邮件 ---------- */
  function closeAccount() { $('jzAccountMask').classList.remove('is-open'); }
  function syncPlayer() {
    if (!current) return;
    const local = isLocalPlayer();
    current.player.name = accountName();
    current.player.userId = local ? null : siteUser.id;
    current.player.key = local ? 'guest:' + guestCodeOf(siteUser) : 'user:' + siteUser.id;
  }
  function accountIdentityHtml() {
    const local = isLocalPlayer();
    return (local ? '本机游客 🎫' + escapeHtml(guestCodeOf(siteUser)) : '网站账号')
      + ' <b>' + escapeHtml(accountName()) + '</b>';
  }
  function openAccount() {
    const gcode = isGuestUser(siteUser) ? guestCodeOf(siteUser) : '';
    $('jzAccountIdentity').innerHTML = accountIdentityHtml();
    $('jzAccountNameInput').value = accountName();
    $('jzAccountNote').textContent = '';
    $('jzAccountGuestExtra').style.display = isLocalPlayer() ? '' : 'none';
    $('jzAccountCopy').style.display = gcode ? '' : 'none';
    $('jzAccountLogin').href = 'login.html?next=' + encodeURIComponent(location.pathname + location.search);
    $('jzAccountMask').classList.add('is-open');
    setTimeout(() => $('jzAccountNameInput').focus(), 30);
  }

  /* ---------- 对局与计时 ---------- */
  function destroyCurrent() {
    if (!current) return;
    clearInterval(current.timer);
    current.engine.destroy();
    current = null;
  }
  async function startPlay(projectId, mode, requestedCode) {
    if (!PROJECTS[projectId] || (mode !== 'archive' && mode !== 'random')) return;
    const code = mode === 'archive' ? ARCHIVE_CODES[projectId] : String(requestedCode || randomCode()).toUpperCase();
    await ensureSession(); // 无网站账号时自动使用本机游客，全程零邮件
    if (mode === 'random' && !/^[A-Z0-9]{6}$/.test(code)) { toast('题目码须为 6 位字母或数字'); return; }

    destroyCurrent();
    closeRank(); closeCode(); closeAccount(); $('jzWinMask').classList.remove('is-open');
    const data = puzzleData(projectId, mode, code);
    const local = isLocalPlayer();
    const player = {
      name: accountName(),
      userId: local ? null : siteUser.id,
      key: local ? 'guest:' + guestCodeOf(siteUser) : 'user:' + siteUser.id,
    };
    $('jzArchiveView').style.display = 'none';
    $('jzGameView').classList.add('is-open');
    $('jzBackLink').textContent = '← 项目列表';
    $('jzBackLink').href = 'jingzuyizhan/';
    $('jzGameTitle').textContent = PROJECTS[projectId].title;
    $('jzGameSub').textContent = (mode === 'archive' ? '存档盘面' : '随机题目') + ' · 题号 ' + code + ' · ' + PROJECTS[projectId].spec;
    $('jzGameRule').textContent = PROJECTS[projectId].rule;
    const gcode = isGuestUser(siteUser) ? guestCodeOf(siteUser) : '';
    $('jzIdentity').innerHTML = (gcode ? (local ? '本机游客' : '游客账号') + ' 🎫' + escapeHtml(gcode) : '网站账号') + ` <b>${escapeHtml(player.name)}</b>`;
    $('jzSideInfo').innerHTML = `<b>${PROJECTS[projectId].short}</b> · ${mode === 'archive' ? '存档盘面' : '随机题目'}<div>题号 <strong>${escapeHtml(code)}</strong></div><div>成绩记${local ? '本机（免注册、免邮件）' : '此网站账号'}</div>`;
    $('jzNewBtn').style.display = mode === 'random' ? '' : 'none';
    $('jzCodeBtn').style.display = mode === 'random' ? '' : 'none';
    $('jzRankBtn').style.display = mode === 'random' ? '' : 'none';
    $('jzWinRank').style.display = mode === 'random' ? '' : 'none';
    $('jzCheckNote').textContent = '';
    history.replaceState(null, '', playUrl(projectId, mode, code));

    const mount = $('jzBoardMount');
    mount.innerHTML = '';
    const engine = JZYZ_ENGINE.create(PROJECTS[projectId].kind, data, mount, onSolved);
    current = { projectId, mode, data, seed: code, engine, player, startAt: performance.now(), timer: null, finished: false };
    $('jzClock').textContent = '00:00.0';
    current.timer = setInterval(() => {
      if (current && !current.finished) $('jzClock').textContent = fmt(performance.now() - current.startAt);
    }, 100);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function onSolved() {
    if (!current || current.finished) return;
    const play = current;
    play.finished = true;
    clearInterval(play.timer);
    const ms = Math.round(performance.now() - play.startAt);
    $('jzWinTime').textContent = fmt(ms);
    if (play.mode !== 'random') {
      $('jzWinNote').textContent = '存档盘面已完成，不计入排行榜；随机题目才计入全服排行。';
      $('jzWinMask').classList.add('is-open');
      return;
    }
    const prev = bestOf(play.projectId, 'random');
    const rec = { uid: play.player.key, name: play.player.name, mode: 'random', ms, seed: play.seed, at: new Date().toISOString() };
    const key = keyOf(play.projectId, 'random');
    if (!scores[key]) scores[key] = [];
    scores[key].push(rec); saveScores();
    $('jzWinNote').textContent = isLocalPlayer() ? '正在记录本次成绩…' : '正在将本次成绩同步到全服排行榜…';
    $('jzWinMask').classList.add('is-open');
    let uploaded = false;
    try {
      uploaded = await uploadCloudScore(play, rec);
      if (uploaded) await refreshCloudScores(true);
    } catch (e) {
      cloudState = 'local'; cloudError = cloudReason(e);
      renderCloudStatus(); renderProjects(); renderRank();
    }
    if (current !== play) return;
    $('jzWinNote').textContent = uploaded
      ? (prev && ms < Number(prev.ms) ? '已刷新全服最佳成绩，并自动记入全服排行榜。' : '成绩已自动记入全服排行榜。')
      : isLocalPlayer()
        ? '成绩已保存在本机排行榜。当前为免注册游客，无需邮箱与邮件；如想参与全服排名，可在「账号设置」登录正式账号。'
        : '云端暂未连接，本次成绩已保存在本机；修复云端后完成的新成绩会自动上传。';
  }

  function closeGame() {
    destroyCurrent();
    $('jzGameView').classList.remove('is-open');
    $('jzArchiveView').style.display = '';
    $('jzWinMask').classList.remove('is-open');
    closeRank(); closeCode(); closeAccount();
    $('jzBackLink').textContent = '← 返回主页';
    $('jzBackLink').href = 'index.html';
    history.replaceState(null, '', location.pathname);
    renderProjects();
  }
  function openCode() {
    if (!current || current.mode !== 'random') return;
    $('jzCodeInput').value = current.seed;
    $('jzCodeNote').textContent = '';
    $('jzCodeMask').classList.add('is-open');
    setTimeout(() => { $('jzCodeInput').focus(); $('jzCodeInput').select(); }, 30);
  }
  function closeCode() { $('jzCodeMask').classList.remove('is-open'); }
  function switchTab(tab) {
    if (current) closeGame();
    $('jzTabArchive').classList.toggle('is-active', tab === 'archive');
    $('jzTabPredict').classList.toggle('is-active', tab === 'predict');
    $('jzTabArchive').setAttribute('aria-selected', String(tab === 'archive'));
    $('jzTabPredict').setAttribute('aria-selected', String(tab === 'predict'));
    $('jzSectionArchive').style.display = tab === 'archive' ? '' : 'none';
    $('jzSectionPredict').style.display = tab === 'predict' ? '' : 'none';
  }

  /* ---------- 事件 ---------- */
  $('jzBackLink').onclick = e => {
    if (!current) return;
    e.preventDefault(); closeGame();
  };
  $('jzLoginBtn').onclick = openAccount;
  $('jzAccountForm').onsubmit = e => {
    e.preventDefault();
    const name = $('jzAccountNameInput').value.trim();
    if (!name) { $('jzAccountNote').textContent = '请输入名字'; return; }
    if (!isLocalPlayer()) { $('jzAccountNote').textContent = '正式账号请在「个人主页 → 编辑资料」修改名字。'; return; }
    setLocalGuestName(name);
    siteUser = getLocalGuest(); siteProfile = null;
    renderAccount(); syncPlayer(); renderCloudStatus(); renderRank();
    $('jzAccountIdentity').innerHTML = accountIdentityHtml();
    if (current) $('jzIdentity').innerHTML = accountIdentityHtml();
    $('jzAccountNote').textContent = '名字已保存，无需邮箱与邮件';
    toast('名字已保存：' + name);
  };
  $('jzAccountCopy').onclick = async () => {
    const g = guestCodeOf(siteUser);
    if (!g) return;
    await copyText(g); toast('游客代码已复制：' + g);
  };
  $('jzAccountRestore').onclick = async () => {
    const code = $('jzAccountCodeInput').value.trim().toUpperCase();
    try {
      const r = await guestSignInWithCode(code);
      siteUser = r.user; siteProfile = null;
      renderAccount(); syncPlayer(); renderCloudStatus(); renderRank();
      closeAccount();
      toast('已回到游客身份：' + accountName());
    } catch (err) {
      $('jzAccountNote').textContent = (err && err.message) || '游客代码无效';
    }
  };
  $('jzAccountClose').onclick = closeAccount;
  $('jzAccountMask').onclick = e => { if (e.target === $('jzAccountMask')) closeAccount(); };
  $('jzAccountCodeInput').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); });
  $('jzTabArchive').onclick = () => { history.replaceState(null, '', location.pathname); switchTab('archive'); };
  $('jzTabPredict').onclick = () => { history.replaceState(null, '', '#predict'); switchTab('predict'); };
  $('jzNewBtn').onclick = () => current && startPlay(current.projectId, 'random');
  $('jzCodeBtn').onclick = openCode;
  $('jzCodeForm').onsubmit = e => {
    e.preventDefault();
    if (!current) return;
    const code = $('jzCodeInput').value.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) { $('jzCodeNote').textContent = '请输入 6 位字母或数字题目码。'; return; }
    startPlay(current.projectId, 'random', code);
  };
  $('jzCodeClose').onclick = $('jzCodeCancel').onclick = closeCode;
  $('jzCodeMask').onclick = e => { if (e.target === $('jzCodeMask')) closeCode(); };
  $('jzShareBtn').onclick = sharePuzzle;
  $('jzRankBtn').onclick = () => current && openRank(current.projectId);
  $('jzRankClose').onclick = closeRank;
  $('jzRankMask').onclick = e => { if (e.target === $('jzRankMask')) closeRank(); };
  $('jzWinBack').onclick = closeGame;
  $('jzWinRank').onclick = () => current && openRank(current.projectId);
  $('jzWinAgain').onclick = () => {
    if (!current) return;
    startPlay(current.projectId, current.mode, current.mode === 'archive' ? current.seed : undefined);
  };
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
    toast(ok ? '全服排行榜已刷新' : cloudError);
    $('jzRankRefresh').disabled = false;
  };
  $('jzCodeInput').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    closeCode(); closeRank(); closeAccount();
  });

  async function init() {
    renderProjects();
    const cloudPromise = refreshCloudScores();
    await ensureSession();
    const params = new URLSearchParams(INITIAL_SEARCH);
    const project = params.get('project'), mode = params.get('mode');
    if (PROJECTS[project] && (mode === 'archive' || mode === 'random') && !current) {
      await startPlay(project, mode, params.get('code') || undefined);
    } else if (INITIAL_HASH === '#predict' && !current) switchTab('predict');
    await cloudPromise;
  }
  init();
})();
