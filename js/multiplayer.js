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

// 房间配置
let mpCap = 2;              // 本局人数
let mpTimer = false;        // 操作计时开关
let mpFirst = 0;            // 先手座位索引
let mpSeats = [];           // [{ sid, name, isAI }]，长度 = mpCap；sid=null 表示空位/AI
let mpMySeat = -1;          // 我在座位中的索引，-1 表示观战
let mpGameInfoGot = false;  // 访客是否已收到房主的 room_info

const MP_GAME_META = {
  splendor:    { name: '璀璨宝石', logo: '💎', min: 2, max: 4, def: 2 },
  stoneage:    { name: '石器时代', logo: '🗿', min: 2, max: 5, def: 2 },
  carcassonne: { name: '卡卡颂',   logo: '🏰', min: 2, max: 5, def: 2 },
  wingspan:    { name: '展翅翱翔', logo: '🐦', min: 2, max: 5, def: 2 },
  lightup:     { name: '点灯竞速', logo: '💡', min: 2, max: 4, def: 2 },
};
const MP_GAME_NAMES = Object.fromEntries(Object.entries(MP_GAME_META).map(([k, v]) => [k, v.name]));
const MP_GAME_LOGOS = Object.fromEntries(Object.entries(MP_GAME_META).map(([k, v]) => [k, v.logo]));
const MP_SEAT_COLORS = ['#2f9e44', '#1971c2', '#e8590c', '#9c36b5', '#c92a2a'];

let _joinRetry = null;
let _startRetry = null;
let _startAck = {};
let _timerTick = null;
let mpPendingState = null; // 访客在 start 前收到的权威状态缓存

/* ---------- 初始化 ---------- */
(async function init() {
  await initCommon();
  currentUser = await getSession();
  currentProfile = currentUser ? await getMyProfile() : null;
  mpMe = netIdentity(currentUser, currentProfile);

  $('mpCreateBtn').onclick = createRoom;
  $('mpJoinBtn').onclick = joinRoom;
  $('mpCopyCode').onclick = copyCode;
  const inviteBtn = $('mpCopyInvite');
  if (inviteBtn) inviteBtn.onclick = () => {
    const code = $('mpRoomCode').textContent;
    const url = location.origin + location.pathname.replace(/[^/]*$/, '') + 'play.html?mode=room&code=' + code + '&game=' + (mpGameType || '');
    copyText(url, '邀请链接已复制，好友打开即可加入房间 🔗');
  };
  $('mpLeaveBtn').onclick = leaveRoom;
  $('mpStartBtn').onclick = hostStart;
  $('mpGameSelect').onchange = onGameSelectChange;
  $('mpRoomNick').oninput = onNickInput;
  $('mpTimerSwitch').onclick = onTimerSwitch;

  // 支持 ?room=XXXXXX&game=xxx / ?mode=room&code=XXXXXX&seat=N
  try {
    const params = new URLSearchParams(location.search);
    const code = (params.get('room') || params.get('code') || '').toUpperCase();
    if (code.length === 6) {
      $('mpJoinCode').value = code;
      const g = params.get('game');
      if (g && MP_GAME_META[g]) $('mpGameSelect').value = g;
      onGameSelectChange();
      if (params.get('mode') === 'room') joinRoom();
    }
  } catch (e) {}

  // 预加载点灯题目
  try {
    mpLightupList = await fetchLightupPuzzles();
    mpLightupList.sort((a, b) => (a.number || 999) - (b.number || 999));
    const sel = $('mpLightupLevel');
    if (sel) sel.innerHTML = mpLightupList.map((l, i) =>
      `<option value="${l.id}">${l.number || i + 1}. ${escapeHtml(l.title)}（${l.size}×${l.size}）</option>`).join('');
  } catch (e) {}
  onGameSelectChange();
})();

function onGameSelectChange() {
  const g = $('mpGameSelect') ? $('mpGameSelect').value : mpGameType;
  const row = $('mpLightupLevelRow');
  if (row) row.style.display = g === 'lightup' ? '' : 'none';
}

/* ---------- 创建 / 加入房间 ---------- */
function makeSeats(count, hostSid, hostName) {
  const arr = [{ sid: hostSid, name: hostName || '房主', isAI: false }];
  for (let i = 1; i < count; i++) arr.push({ sid: null, name: '电脑 ' + i, isAI: true });
  return arr;
}

function createRoom() {
  const game = $('mpGameSelect').value;
  const meta = MP_GAME_META[game] || MP_GAME_META.splendor;
  const name = ($('mpCreateName').value || '').trim() || mpMe.name;
  mpMe.name = name;
  mpRole = 'host';
  mpGameType = game;
  mpCap = meta.def;
  mpTimer = false;
  mpFirst = 0;
  mpStarted = false;
  mpGameInfoGot = true;
  const code = makeRoomCode();
  mpRoom = new NetRoom(code, mpMe, 'host');
  mpSeats = makeSeats(mpCap, mpRoom.sid, name);
  mpMySeat = 0;
  bindRoomEvents();
  // 立即显示房间码与界面，不等待 Realtime 订阅完成
  enterRoomUI();
  $('mpRoomCode').textContent = code;
  $('mpRoomLogo').textContent = meta.logo;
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

function joinRoom() {
  const code = ($('mpJoinCode').value || '').trim().toUpperCase();
  if (code.length !== 6) { showToast('请输入 6 位房间码'); return; }
  const name = ($('mpJoinName').value || '').trim() || mpMe.name;
  mpMe.name = name;
  mpRole = 'guest';
  mpStarted = false;
  mpGameInfoGot = false;
  const params = new URLSearchParams(location.search);
  const g = params.get('game');
  if (g && MP_GAME_META[g]) mpGameType = g;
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
  mpRoom.send('room_info', {
    game: mpGameType, cap: mpCap, timer: mpTimer, first: mpFirst,
    seats: mpSeats, hostSid: mpRoom.sid,
  });
}

/* ---------- 房间事件 ---------- */
function bindRoomEvents() {
  mpRoom.onPeers(() => {
    if (mpRole === 'host') hostSyncPeers();
    renderSeatUI();
    updateStatus();
  });
  mpRoom.onMessage((env) => {
    const from = String(env.from || '');
    const isMe = from === String(mpRoom ? mpRoom.sid : '');
    if (isMe) return;
    const d = env.data || {};

    if (env.t === 'hello') {
      // 对方握手：房主立刻回 room_info，避免对方一直等加入确认
      if (mpRole === 'host') broadcastRoomInfo();
      else if (!mpGameInfoGot) mpRoom.send('join', { name: mpMe.name });
      return;
    }
    if (env.t === 'join') {
      if (mpRole === 'host') {
        hostSeatGuest(from, d.name || '访客');
        broadcastRoomInfo();
        mpRoom.send('welcome', { seat: seatOfSid(from), name: mpMe.name });
      }
      return;
    }
    if (env.t === 'welcome') {
      if (mpRole === 'guest') {
        if (typeof d.seat === 'number') mpMySeat = d.seat;
        if (d.name && !mpGameInfoGot) mpMe.name = d.name;
        renderSeatUI();
      }
      return;
    }
    if (env.t === 'room_info') {
      if (mpRole === 'guest') {
        if (mpGameType !== d.game) mpGameType = d.game;
        mpCap = d.cap || 2;
        mpTimer = !!d.timer;
        mpFirst = d.first || 0;
        mpSeats = Array.isArray(d.seats) ? d.seats : [];
        mpMySeat = mpSeats.findIndex(s => s.sid === mpRoom.sid);
        const meta = MP_GAME_META[mpGameType] || MP_GAME_META.splendor;
        $('mpRoomLogo').textContent = meta.logo;
        $('mpRoomGame').textContent = meta.name;
        mpGameInfoGot = true;
        stopJoinRetry();
        renderSeatUI();
        updateStatus();
      }
      return;
    }
    if (env.t === 'seat_take') {
      if (mpRole === 'host') {
        hostSeatGuest(from, d.name || '访客', d.seat);
        broadcastRoomInfo();
      }
      return;
    }
    if (env.t === 'seat_leave') {
      if (mpRole === 'host') {
        mpSeats.forEach((s, i) => { if (s.sid === from) mpSeats[i] = { sid: null, name: '电脑 ' + i, isAI: true }; });
        broadcastRoomInfo();
        mpRoom.send('welcome', { seat: -1 });
      }
      return;
    }
    if (env.t === 'nick') {
      if (mpRole === 'host') {
        mpSeats.forEach((s, i) => { if (s.sid === from) s.name = (d.name || '玩家').slice(0, 12); });
        broadcastRoomInfo();
      }
      return;
    }
    if (env.t === 'cap') {
      if (mpRole === 'host') {
        const meta = MP_GAME_META[mpGameType] || MP_GAME_META.splendor;
        const n = Math.max(meta.min, Math.min(meta.max, +d.cap || 2));
        resizeSeats(n);
        broadcastRoomInfo();
      }
      return;
    }
    if (env.t === 'timer') {
      if (mpRole === 'host') { mpTimer = !!d.timer; broadcastRoomInfo(); }
      return;
    }
    if (env.t === 'first') {
      if (mpRole === 'host') { mpFirst = Math.max(0, Math.min(mpCap - 1, +d.first || 0)); broadcastRoomInfo(); }
      return;
    }
    if (env.t === 'start') {
      if (mpRole === 'guest' && !isMe && !mpStarted) {
        mpRoom.send('started', { ok: true });
        stopJoinRetry();
        mpGameType = d.game || mpGameType;
        if (Array.isArray(d.seats)) mpSeats = d.seats;
        if (typeof d.cap === 'number') mpCap = d.cap;
        mpTimer = !!d.timer;
        mpFirst = d.first || 0;
        if (mpMySeat < 0) mpMySeat = mpSeats.findIndex(s => s.sid === mpRoom.sid);
        startGame(d.payload);
      }
      return;
    }
    if (env.t === 'started') {
      if (mpRole === 'host') _startAck[from] = true;
      return;
    }
    if (env.t === 'state') {
      if (mpRole === 'guest' && !isMe) {
        if (mpGame && mpGame.applyState) mpGame.applyState(d.state);
        else mpPendingState = d.state;
      }
      return;
    }
    if (env.t === 'cmd') {
      if (mpRole === 'host' && !isMe && mpGame && mpGame.handleCommand) {
        mpGame.handleCommand(Object.assign({}, d, { seat: typeof d.seat === 'number' ? d.seat : seatOfSid(from) }));
      }
      return;
    }
  });
}

function seatOfSid(sid) { return mpSeats.findIndex(s => s && s.sid === sid); }

function hostSeatGuest(sid, name, wantSeat) {
  const existing = seatOfSid(sid);
  if (existing >= 0) {
    mpSeats[existing].name = (name || mpSeats[existing].name).slice(0, 12);
    mpSeats[existing].isAI = false;
    return;
  }
  let idx = -1;
  if (typeof wantSeat === 'number' && wantSeat >= 0 && wantSeat < mpCap && !mpSeats[wantSeat].sid) idx = wantSeat;
  if (idx < 0) idx = mpSeats.findIndex(s => !s.sid);
  if (idx < 0) return; // 座位已满 → 观战
  mpSeats[idx] = { sid: sid, name: (name || '访客').slice(0, 12), isAI: false };
}

function hostSyncPeers() {
  const peers = mpRoom.getPeers();
  const live = new Set(peers.map(p => String(p.id)));
  if (mpRoom) live.add(String(mpRoom.sid)); // 房主自身席位始终有效
  // 掉线玩家席位转回 AI
  mpSeats.forEach((s, i) => {
    if (s.sid && !live.has(String(s.sid))) mpSeats[i] = { sid: null, name: '电脑 ' + i, isAI: true };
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
  $('mpMySeatHint').textContent = mySeatNow >= 0 ? '你已入座第 ' + (mySeatNow + 1) + ' 席' : '尚未入座（观战中）';
  $('mpStageTitle').textContent = mySeatNow >= 0 ? '已入座 · 等待开始' : '观战中';
  $('mpStageSub').textContent = mySeatNow >= 0
    ? '可修改昵称，或等待房主开始对局'
    : '选择座位加入游戏';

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
    const sel = $('mpLightupLevel');
    const pid = sel ? sel.value : '';
    const puzzle = mpLightupList.find(l => l.id === pid) || mpLightupList[0];
    payload = { puzzle: puzzle || null };
  }
  const msg = {
    game: game, payload: payload, cap: mpCap, timer: mpTimer, first: mpFirst,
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
  const mount = $('mpGameMount');
  mount.innerHTML = '';
  window.scrollTo({ top: 0, behavior: 'smooth' });

  const isHost = mpRole === 'host';
  const mySeat = mpMySeat >= 0 ? mpMySeat : 0;
  const seats = (mpSeats.length ? mpSeats : makeSeats(mpCap, mpRoom ? mpRoom.sid : 'host', mpMe.name))
    .map(s => ({ sid: s.sid, name: s.name, isAI: !s.sid }));
  const names = seats.map((s, i) => s.name || ('玩家 ' + (i + 1)));
  // 联机统一走 local 多人分支：房主权威执行，访客发 cmd，状态全量同步
  const localCfg = { count: seats.length, names: names, online: true, seat: mySeat };
  const netCfg = {
    enabled: true,
    online: true,
    mySide: isHost ? 'host' : 'guest',
    mySeat: mySeat,
    seats: seats,
    oppName: seats[(mySeat + 1) % seats.length].name,
    hostName: names[0],
    onState: (s) => { if (isHost && mpRoom) mpRoom.send('state', { state: s }); },
    onCommand: (t, d) => { if (!isHost && mpRoom) mpRoom.send('cmd', Object.assign({ t: t, seat: mySeat }, d || {})); },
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
  mpGame = MPLightup.createRace({
    room: mpRoom,
    mount: mount,
    me: mpMe,
    oppName: (seats.find((s, i) => i !== mySeat && s.sid) || {}).name || '对手',
    seats: seats,
    puzzle: puzzle,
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
  $('mpResultBack').onclick = leaveRoom;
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
  $('mpLobby').classList.add('hidden');
  $('mpRoom').classList.remove('hidden');
  document.body.classList.add('mp-in-room');
  $('mpSeatStage').classList.remove('hidden');
  $('mpGameArea').classList.add('hidden');
  $('mpStatus').classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function leaveRoom() {
  stopJoinRetry();
  if (_startRetry) { clearInterval(_startRetry); _startRetry = null; }
  if (_timerTick) { clearInterval(_timerTick); _timerTick = null; }
  if (mpRoom) { mpRoom.close(); mpRoom = null; }
  if (mpGame && mpGame.destroy) { try { mpGame.destroy(); } catch (e) {} }
  mpGame = null;
  mpStarted = false;
  mpGameInfoGot = false;
  mpMySeat = -1;
  document.body.classList.remove('mp-in-room');
  if ($('mpRoom')) $('mpRoom').classList.add('hidden');
  if ($('mpLobby')) $('mpLobby').classList.remove('hidden');
  $('mpSeatStage').classList.remove('hidden');
  $('mpGameArea').classList.add('hidden');
  $('mpStatus').classList.remove('hidden');
  $('mpStatus').textContent = '等待好友加入房间…';
  $('mpGameMount').innerHTML = '';
}

window.addEventListener('beforeunload', () => { if (mpRoom) mpRoom.close(); });
