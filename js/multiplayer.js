/* ============================================================
 * 脑力大世界 · 联机对战房间控制器（多席位版）
 * ------------------------------------------------------------
 * 参考 game.hullqin.cn 的席位/配置交互，采用本站原生实现：
 *   · 官方人数：璀璨宝石 2-4、卡卡颂 2-5、石器时代 2-5、展翅翱翔 2-5、点灯竞速 2-4
 *   · 房主权威：房主运行引擎并把完整状态广播给所有访客；
 *               访客把操作作为 cmd 发回房主执行，保证多端完全一致
 *   · 空席位由 AI 补位，2 人也能开 3-5 人局
 *   · 可靠握手：hello 重发 + join 重发 + start 确认重试 + peer 回调触发就绪
 * ============================================================ */

let mpRoom = null;          // NetRoom 实例
let mpGame = null;          // 当前游戏引擎实例
let mpMe = null;            // { id, name }
let mpRole = null;          // 'host' | 'guest'
let mpGameType = null;      // splendor | stoneage | carcassonne | wingspan | lightup
let mpStarted = false;
let mpLightupList = [];
let mpLastPayload = {};

// 房间配置
let mpCap = 2;              // 本局人数
let mpTimer = false;        // 操作计时开关
let mpFirst = 0;            // 先手座位索引
let mpSeats = [];           // [{ sid, name, isAI }]，长度 = mpCap；sid=null 表示空位/AI
let mpMySeat = -1;          // 我在座位中的索引，-1 表示观战
let mpGameInfoGot = false;  // 访客是否已收到房主的 room_info
let mpSpectator = false;    // 是否处于观战模式
let mpPickedGame = 'splendor';
let mpCat = '全部';
let mpLastActivity = Date.now();
let mpActivityTimer = null;
let mpSeatTimer = null;
const MP_ROOM_KEY = 'ph_mp_last_room';
const MP_SNAP_PREFIX = 'ph_mp_snap_';
const MP_IDLE_LIMIT = 6 * 60 * 60 * 1000; // 6 小时无行动自动刷新

const MP_GAME_META = {
  splendor:    { name: '璀璨宝石', logo: '💎', min: 2, max: 4, def: 2, cat: '德式', tag: '策略 · 收集',   desc: '发展卡与贵族加成，先到 15 分获胜', css: 'mc-blue' },
  stoneage:    { name: '石器时代', logo: '🗿', min: 2, max: 5, def: 2, cat: '德式', tag: '策略 · 采集',   desc: '派遣工人、掷骰采集、建造与文明牌', css: 'mc-amber' },
  carcassonne: { name: '卡卡颂',   logo: '🏰', min: 2, max: 5, def: 2, cat: '德式', tag: '拼图 · 占地',   desc: '72 张原版地块拼接，米宝争夺积分', css: 'mc-green' },
  wingspan:    { name: '展翅翱翔', logo: '🐦', min: 2, max: 5, def: 2, cat: '卡牌', tag: '引擎 · 鸟类',   desc: '4 回合 26 步，构筑你的鸟类引擎', css: 'mc-teal' },
  lightup:     { name: '点灯竞速', logo: '💡', min: 2, max: 4, def: 2, cat: '聚会', tag: '逻辑 · 竞速',   desc: '同桌解同一道题，谁先解开谁赢', css: 'mc-cyan' },
};
const MP_GAME_NAMES = Object.fromEntries(Object.entries(MP_GAME_META).map(([k, v]) => [k, v.name]));
const MP_GAME_LOGOS = Object.fromEntries(Object.entries(MP_GAME_META).map(([k, v]) => [k, v.logo]));
/* 桌游矢量图标（替代 emoji 表情，统一蓝色系视觉） */
const MP_GAME_ICONS = {
  splendor: 'assets/games/splendor.svg', stoneage: 'assets/games/stoneage.svg',
  carcassonne: 'assets/games/carcassonne.svg', wingspan: 'assets/games/wingspan.svg',
  lightup: 'assets/games/lightup.svg',
};
/* 原版桌游封面（用于联机大厅卡片与房间图标） */
const MP_COVERS = {
  splendor: 'assets/games/cover_splendor.png', stoneage: 'assets/games/cover_stoneage.jpg',
  carcassonne: 'assets/games/cover_carcassonne.jpg', wingspan: 'assets/games/cover_wingspan.jpg',
};
function gameIconImg(key, cls) {
  const src = MP_COVERS[key] || MP_GAME_ICONS[key] || MP_GAME_ICONS.splendor;
  return '<img class="game-ico ' + (cls || '') + '" src="' + src + '" alt="" loading="lazy">';
}
const MP_SEAT_COLORS = ['#2f9e44', '#1971c2', '#e8590c', '#9c36b5', '#c92a2a'];

// 桌游目录：仅陈列已上线的桌游（未上线的一律不展示）
const MP_CATALOG = [
  { title: '璀璨宝石',       key: 'splendor',   emoji: '💎', people: '2–4 人', cat: '德式', badge: '新', css: 'mc-blue',  sub: '策略 · 收集' },
  { title: '石器时代',       key: 'stoneage',   emoji: '🗿', people: '2–5 人', cat: '德式', badge: '新', css: 'mc-amber', sub: '策略 · 采集' },
  { title: '卡卡颂',         key: 'carcassonne',emoji: '🏰', people: '2–5 人', cat: '德式', badge: '新', css: 'mc-green', sub: '拼图 · 占地' },
  { title: '展翅翱翔',       key: 'wingspan',   emoji: '🐦', people: '2–5 人', cat: '卡牌', badge: '新', css: 'mc-teal',  sub: '引擎 · 鸟类' },
];

let _joinRetry = null;
let _startRetry = null;
let _startAck = {};
let _timerTick = null;
let mpPendingState = null; // 访客在 start 前收到的权威状态缓存
let mpHostSid = null;      // 房主 sid 锚点：访客只接受来自该身份的权威消息
let mpHostUid = null;      // 房主账号锚点：房主刷新换 sid 后仍能识别同一房主
let mpStateSeq = 0;        // 房主出站状态版本号
let mpLastStateSeq = 0;    // 访客已应用的最新状态版本号，丢弃乱序/迟到状态
let mpEngineSpectator = false; // 当前对局引擎是否以观战模式创建

/* ---------- 初始化 ---------- */
(async function init() {
  await initCommon();
  currentUser = await getSession();
  currentProfile = currentUser ? await getMyProfile() : null;
  mpMe = netIdentity(currentUser, currentProfile);

  // 仅在联机大厅页 / 房间页初始化房间逻辑。
  // 点灯/桌游独立页也会加载本脚本，而独立的点灯题目码参数也叫 code（6 位），
  // 若不拦截会被误当作房间码自动 joinRoom，把「璀璨宝石」房间界面挂到点灯页下面。
  const _pgName0 = (location.pathname.split('/').pop() || '').toLowerCase();
  const _mode0 = new URLSearchParams(location.search).get('mode') || '';
  const IS_ROOM_PAGE = _pgName0 === 'multiplayer.html' || _mode0 === 'room';
  if (!IS_ROOM_PAGE) return;

  $('mpCreateBtn').onclick = createRoom;
  $('mpJoinBtn').onclick = () => joinRoom(false);
  $('mpCopyCode').onclick = copyCode;
  const inviteBtn = $('mpCopyInvite');
  if (inviteBtn) inviteBtn.onclick = () => {
    const code = $('mpRoomCode').textContent;
    copyText(mpRoomUrl(code), '房间链接已复制，好友打开即可进入房间 🔗');
  };
  $('mpLeaveBtn').onclick = () => leaveRoom(false);
  $('mpStartBtn').onclick = hostStart;
  $('mpRoomNick').oninput = onNickInput;
  $('mpTimerSwitch').onclick = onTimerSwitch;

  if ($('mpGameGrid')) initPicker();
  else if ($('mpGameSelect')) $('mpGameSelect').onchange = onGameSelectChange;

  // 房间子级路径 multiplayer.html/XXXXXX，同时兼容 ?room= / ?code= 参数
  try {
    const params = new URLSearchParams(location.search);
    const code = mpCodeFromUrl();
    const g = (params.get('game') || '').toLowerCase();
    if (g && MP_GAME_META[g]) selectGame(g, !$('mpGameGrid'));
    else if ($('mpGameGrid')) showPicker();
    if (code) {
      $('mpJoinCode').value = code;
      const snap = mpCanRestore(code);
      if (snap) restoreHostRoom(snap, true);
      else joinRoom(true);
      if (params.get('frompath') === '1') mpSetUrl(code, true);
    }
  } catch (e) {}

  // 预加载点灯题目
  try {
    mpLightupList = await fetchLightupPuzzles();
    mpLightupList.sort((a, b) => (a.number || 999) - (b.number || 999));
    const sel = $('mpLightupSize');
    if (sel) {
      const sizes = Array.from(new Set(mpLightupList.map(l => +l.size || (l.grid ? l.grid.length : 6))))
        .filter(n => n >= 4).sort((a, b) => a - b);
      const list = sizes.length ? sizes : [5, 6, 8, 10];
      sel.innerHTML = list.map(n => `<option value="${n}">${n}×${n}${n >= 8 ? ' · 大棋盘' : ''}</option>`).join('');
      if (list.indexOf(8) >= 0) sel.value = '8'; // 联机默认大一点的盘面
    }
  } catch (e) {}
  onGameSelectChange();
  // 仅显式进入房间页（play.html?mode=room）时才自动恢复上次主持的房间；
  // 点灯单人页/独立桌游页不得挂出旧房间界面；联机大厅页改为在「最近进入的房间」里手动返回。
  const _allowRoomRestore = new URLSearchParams(location.search).get('mode') === 'room';
  if (_allowRoomRestore && !mpRoom) {
    try {
      const info = JSON.parse(localStorage.getItem(MP_ROOM_KEY) || 'null');
      const snap = info && info.code ? mpCanRestore(info.code) : null;
      if (snap) restoreHostRoom(snap);
    } catch (e) {}
  }
  renderRecentRoom();
  startIdleWatch();
  startSeatWatch();
})();

/* ---------- 桌游选择页（参考图1/图2） ---------- */
function initPicker() {
  const tabs = $('mpCatTabs');
  if (tabs) tabs.querySelectorAll('.mp-cat-btn').forEach(b => {
    b.onclick = () => { mpCat = b.getAttribute('data-cat'); tabs.querySelectorAll('.mp-cat-btn').forEach(x => x.classList.toggle('active', x === b)); renderGamePicker(); };
  });
  const search = $('mpGameSearch');
  if (search) search.oninput = renderGamePicker;
  const back = $('mpBackPicker');
  if (back) back.onclick = showPicker;
  renderGamePicker();
}
function renderGamePicker() {
  const grid = $('mpGameGrid');
  if (!grid) return;
  const q = (($('mpGameSearch') && $('mpGameSearch').value) || '').trim().toLowerCase();
  // 点灯对战已移至「脑力题目」栏，此处仅陈列桌游
  const list = MP_CATALOG.filter(x => x.key !== 'lightup')
    .filter(x => mpCat === '全部' || x.cat === mpCat)
    .filter(x => !q || (x.title + x.cat + (x.sub || '') + (x.people || '')).toLowerCase().includes(q));
  $('mpTotalCount').textContent = String(MP_CATALOG.length);
  $('mpShownCount').textContent = String(list.length);
  grid.innerHTML = list.map(x =>
    '<button type="button" class="mp-game-tile ' + x.css + '" data-game="' + x.key + '">' +
      '<div class="mp-tile-cover">' +
        '<span class="mp-tile-badge is-new">' + escapeHtml(x.badge) + '</span>' +
        '<img class="mp-tile-cover-img" src="' + (MP_COVERS[x.key] || MP_GAME_ICONS[x.key]) + '" alt="' + escapeHtml(x.title) + ' 封面" loading="lazy">' +
        '<span class="mp-tile-en">' + escapeHtml(x.sub || '') + '</span>' +
      '</div>' +
      '<div class="mp-tile-info">' +
        '<div class="mp-tile-name">' + escapeHtml(x.title) + '</div>' +
        '<div class="mp-tile-foot"><span>' + escapeHtml(x.people) + '</span><span class="mp-tile-cat">' + escapeHtml(x.cat) + '</span></div>' +
      '</div>' +
    '</button>'
  ).join('') || '<div class="empty-state">没有找到匹配的桌游</div>';
  grid.querySelectorAll('[data-game]').forEach(b => b.onclick = () => selectGame(b.getAttribute('data-game')));
}
function showPicker() {
  if ($('mpPicker')) $('mpPicker').classList.remove('hidden');
  if ($('mpRoomSetup')) $('mpRoomSetup').classList.add('hidden');
}
function showSetup() {
  if ($('mpPicker')) $('mpPicker').classList.add('hidden');
  if ($('mpRoomSetup')) $('mpRoomSetup').classList.remove('hidden');
  renderRecentRoom();
}
function selectGame(key, silent) {
  if (!MP_GAME_META[key]) return;
  mpPickedGame = key;
  const meta = MP_GAME_META[key];
  if ($('mpGameSelect')) $('mpGameSelect').value = key;
  if ($('mpChosenCover')) $('mpChosenCover').innerHTML = gameIconImg(key, 'game-ico-xl');
  if ($('mpChosenTitle')) $('mpChosenTitle').textContent = meta.name;
  if ($('mpChosenSub')) $('mpChosenSub').textContent = meta.min + '–' + meta.max + ' 人 · ' + meta.cat + ' · ' + meta.tag;
  if ($('mpCreateGameName')) $('mpCreateGameName').textContent = meta.logo + ' ' + meta.name;
  if ($('mpChosenBanner')) $('mpChosenBanner').className = 'mp-chosen-banner panel ' + meta.css;
  // 房间页顶部标题/图标同步所选游戏（play.html?mode=room&game=lightup 之前会停留成默认的璀璨宝石）
  if ($('mpRoomLogo')) $('mpRoomLogo').innerHTML = gameIconImg(key, 'game-ico-sm');
  if ($('mpRoomGame')) $('mpRoomGame').textContent = meta.name;
  onGameSelectChange();
  if (!silent) showSetup();
}
function currentGame() {
  return $('mpGameSelect') ? $('mpGameSelect').value : mpPickedGame;
}
function onGameSelectChange() {
  const g = currentGame();
  const row = $('mpLightupLevelRow');
  if (row) row.style.display = g === 'lightup' ? '' : 'none';
}

/* ---------- 房间子级 URL 路由 ----------
 * 房间地址形如 multiplayer.html/XXXXXX，而非为每个房间生成独立 html 文件。
 * 直接访问该路径时由 404.html 转到 multiplayer.html?code=XXXXXX&frompath=1，
 * 页面识别后 replaceState 还原为 multiplayer.html/XXXXXX 并进入房间。
 */
function mpBasePath() {
  try { return new URL('.', document.baseURI).pathname; } catch (e) { return '/puzzle-hub/'; }
}
function mpRoomPath(code) { return mpBasePath() + 'multiplayer.html/' + String(code || '').toUpperCase(); }
function mpLobbyPath() { return mpBasePath() + 'multiplayer.html'; }
function mpRoomUrl(code) { return location.origin + mpRoomPath(code); }
function mpCodeFromUrl() {
  const m = location.pathname.match(/multiplayer\.html\/([A-Za-z0-9]{6})\/?$/i);
  if (m) return m[1].toUpperCase();
  try {
    const c = (new URLSearchParams(location.search).get('code') || '').trim().toUpperCase();
    if (/^[A-Z0-9]{6}$/.test(c)) return c;
  } catch (e) {}
  return '';
}
function mpSetUrl(code, replace) {
  // 仅联机页使用子级路径；play.html 等复用本脚本的页面保持自身 URL
  if (!/multiplayer\.html/i.test(location.pathname)) return;
  const target = code ? mpRoomPath(code) : mpLobbyPath();
  try {
    if (location.pathname + location.search === target) return;
    if (replace) history.replaceState({ phRoom: code || '' }, '', target);
    else history.pushState({ phRoom: code || '' }, '', target);
  } catch (e) {}
}

/* ---------- 房间记忆与 6 小时空闲自动刷新 ---------- */
const MP_RECENT_KEY = 'ph_mp_recent_rooms';
function mpSaveRoom(code, game) {
  try {
    const item = { code: code, game: game, at: Date.now() };
    localStorage.setItem(MP_ROOM_KEY, JSON.stringify(item));
    let list = [];
    try { list = JSON.parse(localStorage.getItem(MP_RECENT_KEY) || '[]'); } catch (e) {}
    if (!Array.isArray(list)) list = [];
    list = list.filter(x => x && x.code && String(x.code).toUpperCase() !== String(code).toUpperCase());
    list.unshift(item);
    localStorage.setItem(MP_RECENT_KEY, JSON.stringify(list.slice(0, 6)));
  } catch (e) {}
}
function mpClearRoom() {
  try { localStorage.removeItem(MP_ROOM_KEY); } catch (e) {}
}
/** 记住访客上次入座的席位，刷新/重进后即使通道短暂未同步也能自动抢回原座位 */
function mpSeatMemoKey(code) {
  return 'ph_mp_seat_' + String(code || '').toUpperCase() + '_' + String((mpMe && mpMe.id) || 'anon');
}
function mpSaveMySeat(code, seat) {
  if (seat == null || seat < 0) return;
  try { localStorage.setItem(mpSeatMemoKey(code), String(seat)); } catch (e) {}
}
function mpGetMySeat(code) {
  try { const v = localStorage.getItem(mpSeatMemoKey(code)); return v == null ? -1 : +v; } catch (e) { return -1; }
}
let mpReclaimAt = 0;
function mpTryReclaimSeat() {
  if (mpRole !== 'guest' || !mpRoom || mpMySeat >= 0) return;
  const saved = mpGetMySeat(mpRoom.code);
  if (saved < 0 || saved >= mpCap) return;
  const s = mpSeats[saved];
  if (s && s.sid) return; // 该座位已被其他真人占用，保持观战
  const now = Date.now();
  if (now - mpReclaimAt < 800) return;
  mpReclaimAt = now;
  mpRoom.send('seat_take', { seat: saved, name: mpMe.name });
}
/** 房主对局快照：刷新/关闭/退出后可从原房间恢复权威状态与棋局 */
function mpSnapKey(code) { return MP_SNAP_PREFIX + String(code || '').toUpperCase(); }
function mpGetSnapshot(code) {
  try { return JSON.parse(localStorage.getItem(mpSnapKey(code)) || 'null'); } catch (e) { return null; }
}
function mpSaveSnapshot(payload) {
  // 未开始的房间也要保存快照：房主创建房间后刷新仍能恢复主持与席位，而不是被当成访客踢出
  if (mpRole !== 'host' || !mpRoom) return;
  try {
    const snap = {
      code: mpRoom.code, game: mpGameType, cap: mpCap, timer: mpTimer, first: mpFirst,
      seats: mpSeats, started: !!mpStarted, payload: payload || mpLastPayload || {},
      hostSid: mpRoom.sid, hostUid: String((mpMe && mpMe.id) || 'anon'), stateSeq: mpStateSeq,
      state: (mpGame && typeof mpGame.getState === 'function') ? mpGame.getState() : null,
      at: Date.now(),
    };
    localStorage.setItem(mpSnapKey(mpRoom.code), JSON.stringify(snap));
    mpSaveRoom(mpRoom.code, mpGameType);
    mpLastActivity = snap.at;
  } catch (e) {}
}
function mpCanRestore(code) {
  const snap = mpGetSnapshot(code);
  if (!snap || !snap.code) return null;
  // 仅房主本人可恢复；登录状态变化时按账号 uid 兼容
  if (snap.hostSid !== stableRoomSid(code, mpMe) &&
      !(snap.hostUid && snap.hostUid === String((mpMe && mpMe.id) || 'anon'))) return null;
  if (Date.now() - (snap.at || 0) > MP_IDLE_LIMIT) return null; // 超过 6 小时失效
  return snap;
}
function mpTouch() { mpLastActivity = Date.now(); }
function renderRecentRoom() {
  const panel = $('mpRecentPanel');
  const box = $('mpRecentRoom');
  if (!panel || !box) return;
  let list = [];
  try { list = JSON.parse(localStorage.getItem(MP_RECENT_KEY) || '[]'); } catch (e) {}
  if (!Array.isArray(list)) list = [];
  if (!list.length) {
    // 兼容旧版单条记录
    try {
      const info = JSON.parse(localStorage.getItem(MP_ROOM_KEY) || 'null');
      if (info && info.code) list = [info];
    } catch (e) {}
  }
  const now = Date.now();
  list = list.filter(x => x && x.code).slice(0, 5);
  if (!list.length) { panel.style.display = 'none'; return; }
  panel.style.display = '';
  box.innerHTML = list.map((info) => {
    const meta = MP_GAME_META[info.game] || MP_GAME_META.splendor;
    const canRestore = !!mpCanRestore(info.code);
    return '<div class="mp-recent-row"><span>' + meta.logo + ' ' + escapeHtml(meta.name) +
      ' · 房间号 <strong>' + escapeHtml(info.code) + '</strong> · ' + timeAgo(info.at) + '进入' +
      (canRestore ? ' · <em class="mp-recent-saved">可恢复原对局</em>' : '') + '</span>' +
      '<button class="btn btn-primary btn-sm mp-return-room-btn" data-code="' + escapeHtml(info.code) + '">↩ 返回该房间</button></div>';
  }).join('');
  box.querySelectorAll('.mp-return-room-btn').forEach(btn => {
    btn.onclick = () => returnToRoom(btn.getAttribute('data-code'));
  });
}
function returnToRoom(code) {
  const snap = mpCanRestore(code);
  if (snap) { restoreHostRoom(snap, false); return; }
  $('mpJoinCode').value = code;
  joinRoom(false);
}
/** 房主恢复：重建通道、恢复座位与棋局，并向在线访客补发权威状态 */
function restoreHostRoom(snap, replaceUrl) {
  if (!snap || !snap.code) return;
  mpSetUrl(snap.code, replaceUrl !== false);
  stopJoinRetry();
  if (_startRetry) { clearInterval(_startRetry); _startRetry = null; }
  if (_timerTick) { clearInterval(_timerTick); _timerTick = null; }
  if (mpRoom) { try { mpRoom.close(); } catch (e) {} }
  if (mpGame && mpGame.destroy) { try { mpGame.destroy(); } catch (e) {} }
  mpGame = null;
  mpRole = 'host';
  mpHostSid = null;
  mpHostUid = null;
  mpStateSeq = +snap.stateSeq || 0;
  mpLastStateSeq = 0;
  mpGameType = snap.game || 'splendor';
  mpCap = snap.cap || 2;
  mpTimer = !!snap.timer;
  mpFirst = snap.first || 0;
  // 保留席位真实最后活跃时间：在线访客依然有效，已离线的旧身份不会被人为续命，便于新身份接管
  mpSeats = Array.isArray(snap.seats)
    ? snap.seats.map(s => (s && s.sid ? Object.assign({}, s, { lastSeen: s.lastSeen || Date.now() }) : s))
    : [];
  mpStarted = !!snap.started;
  mpGameInfoGot = true;
  mpSpectator = false;
  mpMySeat = 0;
  mpLastPayload = snap.payload || {};
  const meta = MP_GAME_META[mpGameType] || MP_GAME_META.splendor;
  if (mpSeats[0] && mpSeats[0].name) mpMe.name = mpSeats[0].name;
  mpRoom = new NetRoom(snap.code, mpMe, 'host');
  mpHostSid = mpRoom.sid;
  mpSeats[0] = { sid: mpRoom.sid, name: mpMe.name, isAI: false };
  mpSaveRoom(snap.code, mpGameType);
  mpTouch();
  bindRoomEvents();
  enterRoomUI();
  $('mpRoomCode').textContent = snap.code;
  $('mpRoomLogo').innerHTML = gameIconImg(mpGameType, 'game-ico-sm');
  $('mpRoomGame').textContent = meta.name;
  $('mpTransport').textContent = '连接中…';
  $('mpRoomNick').value = mpMe.name;
  renderSeatUI();
  mpRoom.init().then(() => {
    if (!mpRoom) return;
    $('mpTransport').textContent = mpRoom._useRealtime ? '实时通道（跨设备）' : '本地通道（同浏览器多标签）';
    broadcastRoomInfo();
    if (mpStarted) {
      startGame(mpLastPayload);
      if (snap.state && mpGame && mpGame.applyState) {
        try { mpGame.applyState(snap.state); } catch (e) {}
      }
      mpSaveSnapshot(mpLastPayload); // 用恢复后的棋局覆盖快照，避免丢失
      hostPushLive(''); // 向在线访客补发 start + 最新状态
    }
    updateStatus();
  });
}
function startIdleWatch() {
  if (mpActivityTimer) clearInterval(mpActivityTimer);
  mpActivityTimer = setInterval(() => {
    if (!mpRoom) { mpLastActivity = Date.now(); return; }
    if (Date.now() - mpLastActivity > MP_IDLE_LIMIT) {
      mpClearRoom();
      try { localStorage.removeItem(mpSnapKey(mpRoom.code)); } catch (e) {}
      mpSetUrl('', true); // 清掉房间子级路径，刷新后回到大厅而非失效房间
      try { showToast('房间超过 6 小时无操作，已自动刷新 🔄'); } catch (e) {}
      location.reload();
    }
  }, 30000);
}
/** 席位巡检兜底：握手消息偶发丢失时，房主按在线 peer 自动补座并补发权威状态 */
const mpPeerSeenAt = {};
const mpPeerPushAt = {};
const mpPeerPushCount = {};
function startSeatWatch() {
  if (mpSeatTimer) clearInterval(mpSeatTimer);
  mpSeatTimer = setInterval(() => {
    if (!mpRoom) return;
    const now = Date.now();
    if (mpRole === 'host') {
      const peers = mpRoom.getPeers();
      let changed = false;
      peers.forEach(p => {
        const sid = String(p.id || '');
        if (!sid || p.byeAt || sid === mpRoom.sid || now - (p.lastSeen || 0) > 30000) return;
        if (mpStarted && seatOfSid(sid) < 0) {
          hostSeatGuest(sid, p.name || '访客');
          changed = true;
        }
        // 对方重连（心跳时间明显推进）时重置补发次数，重新补发权威 start
        if (mpPeerSeenAt[sid] && p.lastSeen - mpPeerSeenAt[sid] > 2000) {
          delete _startAck[sid];
          mpPeerPushCount[sid] = 0;
        }
        mpPeerSeenAt[sid] = p.lastSeen;
      });
      broadcastRoomInfo();
      if (mpStarted) peers.forEach(p => {
        const sid = String(p.id || '');
        if (!sid || sid === mpRoom.sid) return;
        const needPush = changed || (!_startAck[sid] && (mpPeerPushCount[sid] || 0) < 3);
        if (!needPush || now - (mpPeerPushAt[sid] || 0) <= 1500) {
          if (changed && mpGame && mpGame.getState) {
            try { mpRoom.send('state', { to: sid, state: mpGame.getState(), seq: ++mpStateSeq, hostUid: String((mpMe && mpMe.id) || 'anon') }); } catch (e) {}
          }
          return;
        }
        mpPeerPushAt[sid] = now;
        if (!changed) mpPeerPushCount[sid] = (mpPeerPushCount[sid] || 0) + 1;
        hostPushLive(sid);
      });
    } else if (mpRole === 'guest' && mpMySeat < 0) {
      mpTryReclaimSeat();
    }
  }, 1000);
}

/* ---------- 创建 / 加入房间 ---------- */
function makeSeats(count, hostSid, hostName) {
  const arr = [{ sid: hostSid, name: hostName || '房主', isAI: false }];
  for (let i = 1; i < count; i++) arr.push({ sid: null, name: '电脑 ' + i, isAI: true });
  return arr;
}

function createRoom() {
  const game = currentGame();
  const meta = MP_GAME_META[game] || MP_GAME_META.splendor;
  const name = ($('mpCreateName').value || '').trim() || mpMe.name;
  mpMe.name = name;
  mpRole = 'host';
  mpHostSid = null;
  mpHostUid = null;
  mpStateSeq = 0;
  mpLastStateSeq = 0;
  mpGameType = game;
  mpCap = meta.def;
  mpTimer = false;
  mpFirst = 0;
  mpStarted = false;
  mpGameInfoGot = true;
  mpSpectator = false;
  const code = makeRoomCode();
  mpSaveRoom(code, game);
  mpTouch();
  mpSetUrl(code, false);
  mpRoom = new NetRoom(code, mpMe, 'host');
  mpHostSid = mpRoom.sid;
  mpSeats = makeSeats(mpCap, mpRoom.sid, name);
  mpMySeat = 0;
  mpSaveSnapshot(); // 创建即落盘，未开局刷新可恢复主持
  bindRoomEvents();
  // 立即显示房间码与界面，不等待 Realtime 订阅完成
  enterRoomUI();
  $('mpRoomCode').textContent = code;
  $('mpRoomLogo').innerHTML = gameIconImg(mpGameType, 'game-ico-sm');
  $('mpRoomGame').textContent = meta.name;
  $('mpTransport').textContent = '连接中…';
  $('mpRoomNick').value = name;
  renderSeatUI();
  mpRoom.init().then(() => {
    if (!mpRoom) return;
    $('mpTransport').textContent = mpRoom._useRealtime ? '实时通道（跨设备）' : '本地通道（同浏览器多标签）';
    broadcastRoomInfo();
    updateStatus();
  });
}

function joinRoom(keepUrl) {
  const code = ($('mpJoinCode').value || '').trim().toUpperCase();
  if (code.length !== 6) { showToast('请输入 6 位房间码'); return; }
  const name = ($('mpJoinName').value || '').trim() || mpMe.name;
  mpMe.name = name;
  mpRole = 'guest';
  mpHostSid = null;
  mpHostUid = null;
  mpStateSeq = 0;
  mpLastStateSeq = 0;
  mpStarted = false;
  mpGameInfoGot = false;
  mpSpectator = false;
  const params = new URLSearchParams(location.search);
  const g = params.get('game');
  if (g && MP_GAME_META[g]) mpGameType = g;
  mpSaveRoom(code, mpGameType || mpPickedGame);
  mpTouch();
  if (!keepUrl) mpSetUrl(code, false);
  mpRoom = new NetRoom(code, mpMe, 'guest');
  mpSeats = [];
  mpMySeat = -1;
  bindRoomEvents();
  enterRoomUI();
  $('mpRoomCode').textContent = code;
  $('mpRoomNick').value = name;
  $('mpTransport').textContent = '连接中…';
  renderSeatUI();
  mpRoom.init().then(() => {
    if (!mpRoom) return;
    $('mpTransport').textContent = mpRoom._useRealtime ? '实时通道（跨设备）' : '本地通道（同浏览器多标签）';
    startJoinRetry();
  });
}

function startJoinRetry() {
  stopJoinRetry();
  let n = 0;
  const send = () => {
    if (!mpRoom || mpStarted) { stopJoinRetry(); return; }
    mpRoom.send('join', { name: mpMe.name });
    if (++n >= 12) stopJoinRetry();
  };
  send();
  _joinRetry = setInterval(send, 1500);
}
function stopJoinRetry() { if (_joinRetry) { clearInterval(_joinRetry); _joinRetry = null; } }

function broadcastRoomInfo() {
  if (!mpRoom || mpRole !== 'host') return;
  // 座位/配置变更即同步房主快照，避免刷新恢复时读回访客尚未入座的旧座位表
  mpSaveSnapshot(mpLastPayload);
  mpRoom.send('room_info', {
    game: mpGameType, cap: mpCap, timer: mpTimer, first: mpFirst,
    seats: mpSeats, hostSid: mpRoom.sid, hostUid: String((mpMe && mpMe.id) || 'anon'),
    started: mpStarted, payload: mpLastPayload || {},
  });
}

/** 房主向新加入/重连/观战的玩家补发当前对局与权威状态 */
function hostPushLive(toSid) {
  if (!mpRoom || mpRole !== 'host' || !mpStarted) return;
  const hostUid = String((mpMe && mpMe.id) || 'anon');
  mpRoom.send('start', {
    to: toSid, reconnect: true, game: mpGameType, cap: mpCap, timer: mpTimer, first: mpFirst,
    hostSid: mpRoom.sid, hostUid: hostUid,
    seats: mpSeats.map(s => ({ sid: s.sid, name: s.name, isAI: !s.sid })),
    payload: mpLastPayload || {},
  });
  if (mpGame && typeof mpGame.getState === 'function') {
    try { mpRoom.send('state', { to: toSid, state: mpGame.getState(), seq: ++mpStateSeq, hostUid: hostUid }); } catch (e) {}
  }
}

/* ---------- 房间事件 ---------- */
function bindRoomEvents() {
  mpRoom.onPeers(() => {
    if (mpRole === 'host') hostSyncPeers();
    renderSeatUI();
    updateStatus();
  });
  mpRoom.onMessage((env) => {
    mpTouch();
    const from = String(env.from || '');
    const isMe = from === String(mpRoom ? mpRoom.sid : '');
    if (isMe) return;
    const d = env.data || {};
    // 房主收到任一席位消息即刷新其活跃时间，防止刷新/弱网期间被误判为掉线
    if (mpRole === 'host' && from) {
      const si = seatOfSid(from);
      if (si >= 0) mpSeats[si].lastSeen = Date.now();
    }

    if (env.t === 'hello') {
      // 对方握手：房主立刻回 room_info，若已在局中则恢复其席位并补发 start + state
      if (mpRole === 'host') {
        if (mpStarted && seatOfSid(from) < 0) hostSeatGuest(from, d.name || '访客');
        broadcastRoomInfo();
        hostPushLive(from);
      } else if (!mpGameInfoGot) mpRoom.send('join', { name: mpMe.name });
      return;
    }
    if (env.t === 'join') {
      if (mpRole === 'host') {
        hostSeatGuest(from, d.name || '访客');
        broadcastRoomInfo();
        mpRoom.send('welcome', { seat: seatOfSid(from), name: mpMe.name });
        hostPushLive(from);
      }
      return;
    }
    if (env.t === 'welcome') {
      if (mpRole === 'guest' && (!mpHostSid || from === mpHostSid)) {
        if (typeof d.seat === 'number') mpMySeat = d.seat;
        if (d.name && !mpGameInfoGot) mpMe.name = d.name;
        renderSeatUI();
      }
      return;
    }
    if (env.t === 'room_info') {
      // 首次 room_info 锚定房主身份；房主刷新换了 sid 但账号 uid 不变时仍视为同一房主
      const sameHost = !!(mpHostUid && d.hostUid && String(d.hostUid) === String(mpHostUid));
      if (mpRole === 'guest' && (!mpHostSid || from === mpHostSid || sameHost) && (!d.hostSid || String(d.hostSid) === from || sameHost)) {
        if (d.hostUid) mpHostUid = String(d.hostUid);
        if (d.hostSid) mpHostSid = String(d.hostSid);
        if (mpGameType !== d.game) mpGameType = d.game;
        mpCap = d.cap || 2;
        mpTimer = !!d.timer;
        mpFirst = d.first || 0;
        mpSeats = Array.isArray(d.seats) ? d.seats : [];
        mpMySeat = mpSeats.findIndex(s => s.sid === mpRoom.sid);
        mpSaveMySeat(mpRoom.code, mpMySeat);
        const meta = MP_GAME_META[mpGameType] || MP_GAME_META.splendor;
        $('mpRoomLogo').innerHTML = gameIconImg(mpGameType, 'game-ico-sm');
        $('mpRoomGame').textContent = meta.name;
        mpSaveRoom(mpRoom.code, mpGameType);
        mpGameInfoGot = true;
        stopJoinRetry();
        // 房主已开局而本地仍停在大厅（刷新/退出重进后 start 消息偶发丢失）：按权威房间信息恢复对局
        if (d.started && !mpStarted) {
          mpLastPayload = d.payload || mpLastPayload || {};
          mpLastStateSeq = 0; // 重新同步权威状态基线
          mpSpectator = mpMySeat < 0;
          startGame(mpLastPayload);
          mpRoom.send('started', { ok: true });
        }
        renderSeatUI();
        updateStatus();
        syncSpectatorEngine();
      }
      return;
    }
    if (env.t === 'seat_take') {
      if (mpRole === 'host') {
        hostSeatGuest(from, d.name || '访客', d.seat);
        broadcastRoomInfo();
        if (mpStarted) hostPushLive(from); // 对局中抢回座位后补发权威 start + 状态
      }
      return;
    }
    if (env.t === 'seat_leave') {
      if (mpRole === 'host' && seatOfSid(from) >= 0) {
        mpSeats.forEach((s, i) => { if (s.sid === from) mpSeats[i] = { sid: null, name: '电脑 ' + i, isAI: true }; });
        broadcastRoomInfo();
        mpRoom.send('welcome', { seat: -1 });
      }
      return;
    }
    if (env.t === 'bye') {
      // 玩家关闭页面/身份重置时立即释放席位：同身份刷新会凭房间链接秒速坐回原座位，
      // 身份彻底变化的新访客也不必等 60 秒宽限才能入座
      if (mpRole === 'host' && seatOfSid(from) >= 0) {
        mpSeats.forEach((s, i) => { if (s.sid === from) mpSeats[i] = { sid: null, name: '电脑 ' + i, isAI: true }; });
        broadcastRoomInfo();
      }
      return;
    }
    if (env.t === 'nick') {
      if (mpRole === 'host' && seatOfSid(from) >= 0) {
        mpSeats.forEach((s, i) => { if (s.sid === from) s.name = (d.name || '玩家').slice(0, 12); });
        broadcastRoomInfo();
      }
      return;
    }
    if (env.t === 'cap') {
      if (mpRole === 'host' && seatOfSid(from) >= 0) {
        const meta = MP_GAME_META[mpGameType] || MP_GAME_META.splendor;
        const n = Math.max(meta.min, Math.min(meta.max, +d.cap || 2));
        resizeSeats(n);
        broadcastRoomInfo();
      }
      return;
    }
    if (env.t === 'timer') {
      if (mpRole === 'host' && seatOfSid(from) >= 0) { mpTimer = !!d.timer; broadcastRoomInfo(); }
      return;
    }
    if (env.t === 'first') {
      if (mpRole === 'host' && seatOfSid(from) >= 0) { mpFirst = Math.max(0, Math.min(mpCap - 1, +d.first || 0)); broadcastRoomInfo(); }
      return;
    }
    if (env.t === 'start') {
      // 仅接受已锚定房主的 start，避免第三方伪造开局覆盖本地对局；房主刷新换 sid 时按账号 uid 识别
      const sameHost = !!(mpHostUid && d.hostUid && String(d.hostUid) === String(mpHostUid));
      if (mpRole === 'guest' && (!mpHostSid || from === mpHostSid || sameHost) && (!d.hostSid || String(d.hostSid) === from || sameHost) && !isMe && (!mpStarted || d.reconnect) && (!d.to || d.to === mpRoom.sid)) {
        if (d.hostUid) mpHostUid = String(d.hostUid);
        if (d.hostSid) mpHostSid = String(d.hostSid);
        mpRoom.send('started', { ok: true });
        stopJoinRetry();
        mpGameType = d.game || mpGameType;
        if (Array.isArray(d.seats)) mpSeats = d.seats;
        if (typeof d.cap === 'number') mpCap = d.cap;
        mpTimer = !!d.timer;
        mpFirst = d.first || 0;
        if (d.reconnect) mpLastStateSeq = 0; // 房主恢复后状态序号可能回退，重连时重新基线
        mpMySeat = mpSeats.findIndex(s => s.sid === mpRoom.sid);
        mpSpectator = mpMySeat < 0;
        mpSaveMySeat(mpRoom.code, mpMySeat);
        if (mpSpectator) mpTryReclaimSeat(); // 刷新后若座位表暂未同步，主动抢回原座位
        startGame(d.payload);
        syncSpectatorEngine();
      }
      return;
    }
    if (env.t === 'started') {
      // 忽略未入座身份的确认，避免重试循环被无关广播提前终止
      if (mpRole === 'host' && seatOfSid(from) >= 0) {
        _startAck[from] = true;
        mpPeerPushCount[from] = 0;
      }
      return;
    }
    if (env.t === 'state') {
      const sameHost = !!(mpHostUid && d.hostUid && String(d.hostUid) === String(mpHostUid));
      if (mpRole === 'guest' && (!mpHostSid || from === mpHostSid || sameHost) && !isMe && (!d.to || d.to === mpRoom.sid)) {
        // 状态按版本号单调应用：丢弃乱序/迟到的旧快照，防止重连期间状态回退
        if (typeof d.seq === 'number') {
          if (d.seq <= mpLastStateSeq) return;
          mpLastStateSeq = d.seq;
        }
        if (mpGame && mpGame.applyState) mpGame.applyState(d.state);
        else mpPendingState = d.state;
      }
      return;
    }
    if (env.t === 'cmd') {
      if (mpRole === 'host' && !isMe && mpGame && mpGame.handleCommand) {
        // 座位只由发送者 sid 推导，拒绝观战者/未入座者与越界座位指令
        const seat = seatOfSid(from);
        if (seat < 0 || seat >= mpCap) return;
        mpGame.handleCommand(Object.assign({}, d, { seat }));
      }
      return;
    }
  });
}

function seatOfSid(sid) { return mpSeats.findIndex(s => s && s.sid === sid); }

/** 席位占用者是否明显离线（重开页面后旧 sid 尚未被 60 秒宽限清理时，允许新身份直接接管） */
function seatIsStale(s, now, live) {
  if (!s || !s.sid) return false;
  const seen = Math.max(s.lastSeen || 0, live.get(String(s.sid)) || 0);
  return !seen || now - seen > 12000;
}
function hostSeatGuest(sid, name, wantSeat) {
  const existing = seatOfSid(sid);
  if (existing >= 0) {
    mpSeats[existing].name = (name || mpSeats[existing].name).slice(0, 12);
    mpSeats[existing].isAI = false;
    mpSeats[existing].lastSeen = Date.now();
    return;
  }
  const now = Date.now();
  const live = new Map((mpRoom ? mpRoom.getPeers() : []).filter(p => !p.byeAt).map(p => [String(p.id), p.lastSeen || 0]));
  let idx = -1;
  if (typeof wantSeat === 'number' && wantSeat >= 0 && wantSeat < mpCap &&
      (!mpSeats[wantSeat].sid || seatIsStale(mpSeats[wantSeat], now, live))) idx = wantSeat;
  if (idx < 0) idx = mpSeats.findIndex(s => !s.sid || seatIsStale(s, now, live));
  if (idx < 0) return; // 座位均被在线真人占用 → 观战
  mpSeats[idx] = { sid: sid, name: (name || '访客').slice(0, 12), isAI: false, lastSeen: now };
}
/** 访客从观战恢复入座后，重建可操作引擎（原先以 spectator 启动的引擎会禁止一切操作） */
function syncSpectatorEngine() {
  if (mpRole !== 'guest' || !mpStarted) return;
  if (mpEngineSpectator && !mpSpectator && mpMySeat >= 0) {
    mpSpectator = false;
    const specLive = $('mpSpectatorLive');
    if (specLive) specLive.classList.add('hidden');
    if (mpGame && mpGame.destroy) { try { mpGame.destroy(); } catch (e) {} }
    mpGame = null;
    mpPendingState = null;
    mpLastStateSeq = 0;
    startGame(mpLastPayload);
    if (mpRoom) mpRoom.send('started', { ok: true });
  }
}

function hostSyncPeers() {
  if (!mpRoom) return;
  const peers = mpRoom.getPeers();
  const now = Date.now();
  const live = new Map(peers.filter(p => !p.byeAt).map(p => [String(p.id), p.lastSeen || now]));
  live.set(String(mpRoom.sid), now); // 房主自身席位始终有效
  // 掉线 60 秒宽限：按「席位最后一次活跃时间」判定，
  // 房主刚恢复房间、通道尚未收到对方 hello 时不清空真人席位，避免玩家刷新后变观战
  mpSeats.forEach((s, i) => {
    if (!s.sid) return;
    const seen = Math.max(s.lastSeen || 0, live.get(String(s.sid)) || 0) || now;
    s.lastSeen = seen;
    if (now - seen > 60000) mpSeats[i] = { sid: null, name: '电脑 ' + i, isAI: true };
  });
}

function resizeSeats(n) {
  mpCap = n;
  const humans = mpSeats.filter(s => s && s.sid);
  mpSeats = [];
  for (let i = 0; i < n; i++) {
    mpSeats.push(humans[i] ? { sid: humans[i].sid, name: humans[i].name, isAI: false } : { sid: null, name: '电脑 ' + i, isAI: true });
  }
  mpMySeat = seatOfSid(mpRoom.sid);
  if (mpFirst >= n) mpFirst = 0;
}

/* ---------- 席位与配置 UI ---------- */
function onNickInput() {
  const v = ($('mpRoomNick').value || '').trim().slice(0, 12);
  if (!v) return;
  mpMe.name = v;
  if (mpRole === 'guest' && mpMySeat >= 0 && mpSeats[mpMySeat]) {
    mpSeats[mpMySeat].name = v; // 本地即时反馈
    renderSeatUI();
    if (mpRoom) mpRoom.send('nick', { name: v });
  }
}

function onTimerSwitch() {
  if (mpRole === 'host') { mpTimer = !mpTimer; broadcastRoomInfo(); renderSeatUI(); }
  else if (mpRoom) mpRoom.send('timer', { timer: !mpTimer });
}

function renderSeatUI() {
  const meta = MP_GAME_META[mpGameType] || MP_GAME_META.splendor;
  const wrap = $('mpSeats');
  if (!wrap) return;
  const cnt = mpCap || meta.def;
  let html = '';
  for (let i = 0; i < cnt; i++) {
    const s = mpSeats[i] || { sid: null, name: '电脑 ' + i, isAI: true };
    const isMe = !!s.sid && s.sid === (mpRoom ? mpRoom.sid : '');
    const taken = !!s.sid;
    const color = MP_SEAT_COLORS[i % MP_SEAT_COLORS.length];
    const initial = taken ? (s.name || '玩').slice(0, 1) : '＋';
    html += '<div class="mp-seat ' + (taken ? 'taken' : 'empty') + '" data-seat="' + i + '" style="--gu-c:' + color + '">' +
      '<div class="mp-seat-ring" data-take="' + i + '">' + escapeHtml(initial) + '</div>' +
      '<span class="mp-seat-num">' + (i + 1) + '</span>' +
      (i === 0 ? '<span class="mp-seat-flag">房主</span>' : '') +
      '<div class="mp-seat-name">' + escapeHtml(taken ? s.name : '空位 · AI') + '</div>' +
      '<div class="mp-seat-tag">' + (isMe ? '我' : (taken ? '已入座' : (mpRole === 'host' ? 'AI 补位' : '点击加入'))) + '</div>' +
      (taken && isMe && !mpStarted && mpRole === 'guest' ? '<button class="mp-seat-join-btn" data-leave="1">离开座位</button>' : '') +
      '</div>';
  }
  wrap.innerHTML = html;

  wrap.querySelectorAll('[data-take]').forEach(el => {
    el.onclick = () => {
      const i = +el.getAttribute('data-take');
      if (mpSeats[i] && mpSeats[i].sid === (mpRoom && mpRoom.sid)) return;
      if (mpRole === 'host') {
        // 房主点击空位：切换为 AI / 空位提示
        showToast('空位在对局开始时由电脑补位，也可分享房间码邀请好友入座');
      } else if (mpRoom) {
        mpRoom.send('seat_take', { seat: i, name: mpMe.name });
      }
    };
  });
  wrap.querySelectorAll('[data-leave]').forEach(el => {
    el.onclick = () => { if (mpRoom && mpRole === 'guest') mpRoom.send('seat_leave', {}); };
  });

  // 状态文字
  const mySeatNow = mpRoom ? mpSeats.findIndex(s => s && s.sid === mpRoom.sid) : -1;
  mpMySeat = mySeatNow;
  mpSpectator = mpRole === 'guest' && mySeatNow < 0;
  const specBanner = $('mpSpectatorBanner');
  if (specBanner) specBanner.classList.toggle('hidden', !mpSpectator);
  $('mpMySeatHint').textContent = mySeatNow >= 0 ? '你已入座第 ' + (mySeatNow + 1) + ' 席' : '尚未入座（观战中）';
  $('mpStageTitle').textContent = mySeatNow >= 0 ? '已入座 · 等待开始' : '观战中 · 可随时入座';
  $('mpStageSub').textContent = mySeatNow >= 0
    ? '可修改昵称，或等待房主开始对局'
    : '对局开始后仍可实时观战；点击空位即可入座参战';

  // 人数选项
  const capWrap = $('mpCapOpts');
  const opts = [];
  for (let n = meta.min; n <= meta.max; n++) opts.push(n);
  capWrap.innerHTML = opts.map(n =>
    '<button class="mp-cap-btn ' + (n === mpCap ? 'active' : '') + '" data-cap="' + n + '"' + (mpRole === 'host' ? '' : ' disabled') + '>' +
      (n === mpCap ? '◉ ' : '○ ') + n + ' 人</button>').join('');
  capWrap.querySelectorAll('[data-cap]').forEach(b => {
    b.onclick = () => {
      if (mpRole !== 'host') return;
      resizeSeats(+b.getAttribute('data-cap'));
      broadcastRoomInfo();
      renderSeatUI();
    };
  });

  $('mpTimerSwitch').classList.toggle('on', !!mpTimer);
  $('mpConfigHint').textContent = mpRole === 'host' ? '房主可以修改' : '由房主设置';
  $('mpFirstPlayer').textContent = '玩家 ' + ((mpFirst >= 0 ? mpFirst : 0) + 1) + ' 先手';
  $('mpStartRow').style.display = mpRole === 'host' ? '' : 'none';
  mpTryReclaimSeat(); // 刷新/重连后若席位表尚未同步，自动尝试抢回上次座位
}

function updateStatus() {
  const el = $('mpStatus');
  if (!el) return;
  if (mpStarted) { el.classList.add('hidden'); return; }
  const humans = mpSeats.filter(s => s && s.sid).length;
  if (mpRole === 'host') {
    el.textContent = humans >= 2
      ? '已有 ' + humans + ' 位真人入座，点击「开始对战」即可开始（空位由电脑补位）'
      : '等待好友加入房间…（也可直接开始人机对局）';
    const btn = $('mpStartBtn');
    if (btn) btn.disabled = false;
  } else {
    el.textContent = mpGameInfoGot
      ? (mpMySeat >= 0 ? '已入座，等待房主开始对局…' : '已加入房间，点击上方空位入座或观战…')
      : '正在连接房间…';
  }
}

/* ---------- 开始对局 ---------- */
function hostStart() {
  if (mpStarted) return;
  mpStarted = true;
  const game = mpGameType;
  let payload = {};
  if (game === 'lightup') {
    // 联机点灯：按选定盘面大小，从对应编号题库中随机抽一题（编号随机）
    const sizeSel = $('mpLightupSize');
    const want = sizeSel ? +sizeSel.value : 8;
    const sizeOf = (l) => +l.size || (l.grid ? l.grid.length : 0);
    let pool = mpLightupList.filter(l => sizeOf(l) === want);
    if (!pool.length) pool = mpLightupList.filter(l => sizeOf(l) === 6);
    if (!pool.length) pool = mpLightupList;
    const pick = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
    payload = { puzzle: pick || null };
  }
  mpLastPayload = payload;
  mpSaveSnapshot(payload);
  const msg = {
    game: game, payload: payload, cap: mpCap, timer: mpTimer, first: mpFirst,
    hostSid: mpRoom.sid, hostUid: String((mpMe && mpMe.id) || 'anon'),
    seats: mpSeats.map(s => ({ sid: s.sid, name: s.name, isAI: !s.sid })),
  };
  _startAck = {};
  const sendStart = () => { if (mpRoom) mpRoom.send('start', msg); };
  sendStart();
  _startRetry = setInterval(() => {
    const pending = mpSeats.some(s => s.sid && !_startAck[s.sid]);
    if (!pending || !mpRoom) { clearInterval(_startRetry); _startRetry = null; }
    else sendStart();
  }, 1200);
  setTimeout(() => { if (_startRetry) { clearInterval(_startRetry); _startRetry = null; } }, 8000);
  startGame(payload);
}

function startGame(payload) {
  mpStarted = true;
  stopJoinRetry();
  document.body.classList.add('mp-in-room');
  $('mpSeatStage').classList.add('hidden');
  $('mpGameArea').classList.remove('hidden');
  $('mpStatus').classList.add('hidden');
  const rg = $('mpGameRoomCode'); if (rg && mpRoom) rg.textContent = mpRoom.code;
  const lgb = $('mpLeaveGameBtn'); if (lgb) lgb.onclick = () => leaveRoom(false);
  const mount = $('mpGameMount');
  mount.innerHTML = '';
  window.scrollTo({ top: 0, behavior: 'smooth' });

  const isHost = mpRole === 'host';
  const mySeat = mpMySeat >= 0 ? mpMySeat : 0;
  const seats = (mpSeats.length ? mpSeats : makeSeats(mpCap, mpRoom ? mpRoom.sid : 'host', mpMe.name))
    .map(s => ({ sid: s.sid, name: s.name, isAI: !s.sid }));
  const names = seats.map((s, i) => s.name || ('玩家 ' + (i + 1)));
  mpEngineSpectator = mpSpectator;
  const specLive = $('mpSpectatorLive');
  if (specLive) specLive.classList.toggle('hidden', !mpSpectator);
  // 联机统一走 local 多人分支：房主权威执行（含空席 AI 补位），访客发 cmd，状态全量同步
  const localCfg = {
    count: seats.length, names: names, online: true, seat: mySeat,
    aiSeats: seats.map(s => !!s.isAI),
  };
  const netCfg = {
    enabled: true,
    online: true,
    mySide: isHost ? 'host' : 'guest',
    mySeat: mySeat,
    seats: seats,
    spectator: mpSpectator,
    oppName: seats[(mySeat + 1) % seats.length].name,
    hostName: names[0],
    onState: (s) => { if (isHost && mpRoom) { mpRoom.send('state', { state: s, seq: ++mpStateSeq, hostUid: String((mpMe && mpMe.id) || 'anon') }); mpSaveSnapshot(mpLastPayload); } },
    onCommand: (t, d) => { if (!isHost && !mpSpectator && mpRoom) mpRoom.send('cmd', Object.assign({ t: t, seat: mySeat }, d || {})); },
  };
  const onEnd = (r) => onGameEnd(r, mpGameType);

  if (mpGameType === 'splendor') {
    mpGame = Splendor.createGame({ targetScore: 15, playerName: mpMe.name, onEnd, local: localCfg, net: netCfg });
  } else if (mpGameType === 'stoneage') {
    mpGame = StoneAge.createGame({ playerName: mpMe.name, onEnd, local: localCfg, net: netCfg });
  } else if (mpGameType === 'carcassonne') {
    mpGame = Carcassonne.createGame({ playerName: mpMe.name, onEnd, local: localCfg, net: netCfg });
  } else if (mpGameType === 'wingspan') {
    mpGame = Wingspan.createGame({ playerName: mpMe.name, onEnd, local: localCfg, net: netCfg });
  } else if (mpGameType === 'lightup') {
    startLightup(mount, payload && payload.puzzle, seats, mySeat);
    mpSaveSnapshot(payload);
    return;
  }
  if (mpGame) {
    mpGame.start(mount);
    if (mpPendingState && mpGame.applyState) {
      const pending = mpPendingState; mpPendingState = null;
      mpGame.applyState(pending);
    }
  }
  if (mpTimer) startGameClock(mount);
  mpSaveSnapshot(payload);
}

function startGameClock(mount) {
  const bar = document.createElement('div');
  bar.className = 'mp-clock-bar';
  mount.insertBefore(bar, mount.firstChild);
  const t0 = Date.now();
  if (_timerTick) clearInterval(_timerTick);
  _timerTick = setInterval(() => {
    if (!document.body.contains(bar)) { clearInterval(_timerTick); _timerTick = null; return; }
    const s = Math.floor((Date.now() - t0) / 1000);
    bar.textContent = '⏱️ 本局用时 ' + String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }, 1000);
}

function startLightup(mount, puzzle, seats, mySeat) {
  if (!puzzle) { mount.innerHTML = '<div class="empty-state">题目数据缺失，无法开始</div>'; return; }
  const hostSeatSid = (mpSeats.find(s => s && s.sid) || {}).sid || '';
  mpGame = MPLightup.createRace({
    room: mpRoom,
    mount: mount,
    me: mpMe,
    oppName: (seats.find((s, i) => i !== mySeat && s.sid) || {}).name || '对手',
    seats: seats,
    puzzle: puzzle,
    isHost: mpRole === 'host',
    hostSid: mpHostSid || hostSeatSid,
    onEnd: (r) => onGameEnd(r, 'lightup'),
  });
  mpGame.start();
  if (mpTimer) startGameClock(mount);
}

/* ---------- 结算 ---------- */
function onGameEnd(result, gameType) {
  mpStarted = false; // 本局结束，允许房主「再来一局」时访客接收新的 start
  const win = !!result.win;
  const box = $('mpGameMount');
  const scoreLine = gameType === 'lightup'
    ? (result.winner ? `${result.winner.name} · ${(result.winner.ms / 1000).toFixed(1)} 秒` : `${result.playerScore}`)
    : (result.scoreText || `${result.playerScore} : ${result.aiScore}`);
  const modal = document.createElement('div');
  modal.className = 'mp-result-overlay';
  modal.innerHTML = `
    <div class="mp-result-card">
      <div class="mp-result-icon">${win ? '🏆' : '🤝'}</div>
      <h3>${win ? '恭喜获胜！' : '对局结束'}</h3>
      <div class="mp-result-score">${escapeHtml(scoreLine)}</div>
      <p>${MP_GAME_NAMES[gameType] || ''} · ${win ? '本局胜利' : '再接再厉'}</p>
      <div class="mp-result-btns">
        <button class="btn btn-ghost" id="mpResultBack">返回大厅</button>
        <button class="btn btn-ghost" id="mpResultRematch" ${mpRole === 'host' ? '' : 'disabled title="由房主重开"'}>再来一局</button>
      </div>
    </div>`;
  box.appendChild(modal);
  $('mpResultBack').onclick = () => leaveRoom(false);
  if (mpRole === 'host') {
    $('mpResultRematch').onclick = () => {
      modal.remove();
      mpStarted = false;
      hostStart();
    };
  }
}

/* ---------- 工具 ---------- */
function copyCode() {
  const code = $('mpRoomCode').textContent;
  copyText(code, '房间码已复制：' + code);
}

function enterRoomUI() {
  if ($('mpLobby')) $('mpLobby').classList.add('hidden');
  if ($('mpRoom')) $('mpRoom').classList.remove('hidden');
  document.body.classList.add('mp-in-room');
  $('mpSeatStage').classList.remove('hidden');
  $('mpGameArea').classList.add('hidden');
  $('mpStatus').classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function leaveRoom(silentUrl) {
  stopJoinRetry();
  if (_startRetry) { clearInterval(_startRetry); _startRetry = null; }
  if (_timerTick) { clearInterval(_timerTick); _timerTick = null; }
  // 房主退出前保存最新房间/棋局快照，保证从「最近进入的房间」或房间链接能回到原对局
  if (mpRole === 'host') mpSaveSnapshot(mpLastPayload);
  // 访客主动离开：通知房主释放座位（60 秒宽限内仍可凭房间码回到原座位）
  if (mpRoom && mpRole === 'guest') {
    try { mpRoom.send('seat_leave', {}); } catch (e) {}
  }
  if (mpRoom) { mpRoom.close(); mpRoom = null; }
  if (mpGame && mpGame.destroy) { try { mpGame.destroy(); } catch (e) {} }
  mpGame = null;
  mpStarted = false;
  mpGameInfoGot = false;
  mpMySeat = -1;
  mpSpectator = false;
  mpEngineSpectator = false;
  // 保留最近房间与房主快照，退出后可随时回到原对局
  const specBanner = $('mpSpectatorBanner');
  if (specBanner) specBanner.classList.add('hidden');
  const specLive = $('mpSpectatorLive');
  if (specLive) specLive.classList.add('hidden');
  document.body.classList.remove('mp-in-room');
  if ($('mpRoom')) $('mpRoom').classList.add('hidden');
  if ($('mpLobby')) $('mpLobby').classList.remove('hidden');
  $('mpSeatStage').classList.remove('hidden');
  $('mpGameArea').classList.add('hidden');
  $('mpStatus').classList.remove('hidden');
  $('mpStatus').textContent = '等待好友加入房间…';
  $('mpGameMount').innerHTML = '';
  if (!silentUrl) mpSetUrl('', false);
  renderRecentRoom();
  try { showToast('已离开房间，可从「最近进入的房间」返回对局 🔙'); } catch (e) {}
}

/* 浏览器前进/后退：按 URL 子级路径自动进/出房间 */
window.addEventListener('popstate', () => {
  const code = mpCodeFromUrl();
  if (code) {
    if (mpRoom && mpRoom.code === code) return;
    const snap = mpCanRestore(code);
    if (snap) { restoreHostRoom(snap, true); return; }
    $('mpJoinCode').value = code;
    joinRoom(true);
  } else {
    if (mpRoom) leaveRoom(true);
  }
});

window.addEventListener('beforeunload', () => {
  if (mpRole === 'host') mpSaveSnapshot(mpLastPayload);
  if (mpRoom) mpRoom.close();
});
