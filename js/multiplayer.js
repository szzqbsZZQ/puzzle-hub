/* ============================================================
 * 联机对战房间控制器
 * 流程：大厅创建/加入 → 房间等待 → 双方就绪 → 开始游戏 → 结算
 *
 * 璀璨宝石：对称状态同步（双方各自 applyState 对端广播的镜像状态）
 * 石器时代 / 卡卡颂：房主权威（访客发 cmd，房主广播 state，访客 applyState）
 * 点灯竞速：各自独立解题，广播进度与答案
 * ============================================================ */

let mpRoom = null;          // NetRoom 实例
let mpGame = null;          // 当前游戏实例
let mpMe = null;            // { id, name }
let mpRole = null;          // 'host' | 'guest'
let mpGameType = null;      // splendor | stoneage | carcassonne | wingspan | lightup
let mpStarted = false;
let mpOpponent = null;      // { id, name, role }
let mpOppReady = false;
let mpMyReady = false;
let mpLightupList = [];

const MP_GAME_NAMES = { splendor: '璀璨宝石', stoneage: '石器时代', carcassonne: '卡卡颂', wingspan: '展翅翱翔', lightup: '点灯竞速' };

/* ---------- 初始化 ---------- */
(async function init() {
  await initCommon();
  currentUser = await getSession();
  mpMe = netIdentity(currentUser, currentProfile);

  $('mpCreateBtn').onclick = createRoom;
  $('mpJoinBtn').onclick = joinRoom;
  $('mpCopyCode').onclick = copyCode;
  const inviteBtn = $('mpCopyInvite');
  if (inviteBtn) inviteBtn.onclick = () => {
    const code = $('mpRoomCode').textContent;
    const url = location.origin + location.pathname.replace(/[^/]*$/, '') + 'play.html?mode=room&code=' + code + '&game=' + (mpGameType || '');
    try {
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => showToast('邀请链接已复制，好友打开即可进房间 🔗'));
      else throw new Error('fallback');
    } catch (e) {
      const ta = document.createElement('textarea'); ta.value = url; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); showToast('邀请链接已复制，好友打开即可进房间 🔗'); } catch (e2) { showToast('复制失败，请手动复制地址栏链接'); }
      document.body.removeChild(ta);
    }
  };
  $('mpLeaveBtn').onclick = leaveRoom;
  $('mpGameSelect').onchange = onGameSelectChange;

  // 支持 ?room=XXXXXX&game=xxx 直接加入；?mode=room&code=XXXXXX 在独立游玩页自动进房
  try {
    const params = new URLSearchParams(location.search);
    const code = (params.get('room') || params.get('code') || '').toUpperCase();
    if (code.length === 6) {
      $('mpJoinCode').value = code;
      const g = params.get('game');
      if (g && MP_GAME_NAMES[g]) $('mpGameSelect').value = g;
      onGameSelectChange();
      if (params.get('mode') === 'room') joinRoom();
    }
  } catch (e) {}

  // 预加载点灯题目（用于创建房间选择）
  try {
    mpLightupList = await fetchLightupPuzzles();
    mpLightupList.sort((a, b) => (a.number || 999) - (b.number || 999));
    const sel = $('mpLightupLevel');
    sel.innerHTML = mpLightupList.map((l, i) =>
      `<option value="${l.id}">${l.number || i + 1}. ${escapeHtml(l.title)}（${l.size}×${l.size}）</option>`).join('');
  } catch (e) {}
  onGameSelectChange();
})();

function onGameSelectChange() {
  const g = $('mpGameSelect').value;
  $('mpLightupLevelRow').style.display = g === 'lightup' ? '' : 'none';
}

/* ---------- 昵称输入 ---------- */
function resolveName(inputId) {
  const v = ($(inputId).value || '').trim();
  return v || mpMe.name;
}

/* ---------- 创建房间 ---------- */
function createRoom() {
  const game = $('mpGameSelect').value;
  const name = resolveName('mpCreateName');
  mpMe.name = name;
  mpRole = 'host';
  mpGameType = game;
  mpStarted = false;
  const code = makeRoomCode();
  mpRoom = new NetRoom(code, mpMe, 'host');
  bindRoomEvents();
  mpRoom.init().then(() => {
    enterRoomUI();
    $('mpRoomCode').textContent = code;
    $('mpRoomGame').textContent = MP_GAME_NAMES[game];
    $('mpTransport').textContent = mpRoom._useRealtime ? '实时通道（跨设备）' : '本地通道（同浏览器多标签）';
    updatePlayersUI();
    checkBothReady();
  });
}

/* ---------- 加入房间 ---------- */
function joinRoom() {
  const code = ($('mpJoinCode').value || '').trim().toUpperCase();
  if (code.length !== 6) { showToast('请输入 6 位房间码'); return; }
  const name = resolveName('mpJoinName');
  mpMe.name = name;
  mpRole = 'guest';
  mpStarted = false;
  mpRoom = new NetRoom(code, mpMe, 'guest');
  bindRoomEvents();
  mpRoom.init().then(() => {
    // 通过 URL 带入 game 时先记录，等房主广播 game 信息校准
    const params = new URLSearchParams(location.search);
    const g = params.get('game');
    if (g && MP_GAME_NAMES[g]) mpGameType = g;
    enterRoomUI();
    $('mpRoomCode').textContent = code;
    $('mpTransport').textContent = mpRoom._useRealtime ? '实时通道（跨设备）' : '本地通道（同浏览器多标签）';
    updatePlayersUI();
    // 通知房主我加入了
    mpRoom.send('join', { name: name });
    $('mpStatus').textContent = '已加入，等待房主开始…';
  });
}

/* ---------- 房间事件 ---------- */
function bindRoomEvents() {
  mpRoom.onPeers(() => updatePlayersUI());
  mpRoom.onMessage((env) => {
    const from = String(env.from || '');
    const isMe = from === String(mpRoom ? mpRoom.sid : '');
    if (env.t === 'join') {
      // 访客加入 → 房主记录并回 game 信息
      if (mpRole === 'host' && !isMe) {
        mpOpponent = { id: from, name: env.data.name || '访客', role: 'guest' };
        mpRoom.send('game_info', { game: mpGameType, name: mpMe.name });
        updatePlayersUI();
        checkBothReady();
      }
    } else if (env.t === 'game_info') {
      // 访客收到房主的游戏信息
      if (mpRole === 'guest' && !isMe) {
        mpGameType = env.data.game;
        mpOpponent = { id: from, name: env.data.name || '房主', role: 'host' };
        $('mpRoomGame').textContent = MP_GAME_NAMES[mpGameType];
        updatePlayersUI();
      }
    } else if (env.t === 'ready') {
      if (!isMe) { mpOppReady = !!env.data.ready; checkBothReady(); }
    } else if (env.t === 'start') {
      // 房主通知开始（携带必要参数）
      if (mpRole === 'guest' && !isMe) {
        mpGameType = env.data.game || mpGameType;
        startGame(env.data.payload);
      }
    } else if (env.t === 'state') {
      // 石器时代 / 卡卡颂：房主权威状态 → 访客镜像渲染
      if (mpRole === 'guest' && !isMe && mpGame && mpGame.applyState) mpGame.applyState(env.data.state);
    } else if (env.t === 'sp_state') {
      // 璀璨宝石：对端广播的镜像状态
      if (!isMe && mpGame && mpGame.applyState) mpGame.applyState(env.data.state);
    } else if (env.t === 'cmd') {
      // 石器时代 / 卡卡颂：访客指令 → 房主执行
      if (mpRole === 'host' && !isMe && mpGame && mpGame.handleCommand) mpGame.handleCommand(env.data);
    }
  });
}

function updatePlayersUI() {
  const peers = mpRoom ? mpRoom.getPeers() : [];
  const opp = peers.find(p => String(p.id) !== String(mpRoom ? mpRoom.sid : ''));
  if (opp && !mpOpponent) mpOpponent = opp;
  const hostSlot = mpRole === 'host' ? mpMe : (mpOpponent || { name: '房主' });
  const guestSlot = mpRole === 'guest' ? mpMe : (mpOpponent || { name: '访客' });
  fillSlot('mpSlotHost', hostSlot.name || '房主', mpRole === 'host' ? '你（房主）' : '房主', mpRole === 'host');
  fillSlot('mpSlotGuest', guestSlot.name || '访客', mpRole === 'guest' ? '你（访客）' : (opp ? '已加入' : '等待加入…'), mpRole === 'guest');
}

function fillSlot(id, name, role, isMe) {
  const el = $(id);
  if (!el) return;
  el.querySelector('.mp-player-name').textContent = name;
  el.querySelector('.mp-player-role').textContent = role;
  el.classList.toggle('is-me', !!isMe);
}

/* ---------- 双方就绪 ---------- */
function checkBothReady() {
  if (mpRole !== 'host') return;
  const opp = mpRoom.getPeers().find(p => String(p.id) !== String(mpRoom.sid));
  if (!opp) {
    $('mpStatus').textContent = '等待好友加入房间…';
    return;
  }
  mpOpponent = mpOpponent || opp;
  $('mpStatus').innerHTML = `好友 <b>${escapeHtml(opp.name)}</b> 已加入，点击下方开始对战`;
  if (!$('mpStartBtn')) {
    const btn = document.createElement('button');
    btn.className = 'btn btn-primary';
    btn.id = 'mpStartBtn';
    btn.textContent = '▶ 开始对战';
    btn.onclick = hostStart;
    $('mpStatus').appendChild(btn);
  }
}

function hostStart() {
  if (mpStarted) return;
  mpStarted = true;
  const game = mpGameType;
  let payload = {};
  if (game === 'lightup') {
    const sel = $('mpLightupLevel');
    const pid = sel.value;
    const puzzle = mpLightupList.find(l => l.id === pid) || mpLightupList[0];
    payload = { puzzle: puzzle };
  }
  mpRoom.send('start', { game: game, payload: payload });
  startGame(payload);
}

/* ---------- 开始游戏 ---------- */
function startGame(payload) {
  mpStarted = true;
  const mount = $('mpGameMount');
  mount.innerHTML = '';
  $('mpStatus').classList.add('hidden');
  const oppName = (mpOpponent && mpOpponent.name) || '对手';

  if (mpGameType === 'splendor') {
    startSplendor(mount, oppName);
  } else if (mpGameType === 'stoneage') {
    startStoneage(mount, oppName);
  } else if (mpGameType === 'carcassonne') {
    startCarcassonne(mount, oppName);
  } else if (mpGameType === 'wingspan') {
    startWingspan(mount, oppName);
  } else if (mpGameType === 'lightup') {
    startLightup(mount, oppName, payload && payload.puzzle);
  }
}

function startSplendor(mount, oppName) {
  const isHost = mpRole === 'host';
  mpGame = Splendor.createGame({
    targetScore: 15,
    playerName: mpMe.name,
    onEnd: (r) => onGameEnd(r, 'splendor'),
    net: {
      enabled: true,
      mySide: isHost ? 'player' : 'ai',
      oppName: oppName,
      onState: (s) => mpRoom && mpRoom.send('sp_state', { state: s }),
    },
  });
  mpGame.start(mount);
}

function startStoneage(mount, oppName) {
  const isHost = mpRole === 'host';
  mpGame = StoneAge.createGame({
    playerName: mpMe.name,
    onEnd: (r) => onGameEnd(r, 'stoneage'),
    net: {
      enabled: true,
      mySide: isHost ? 'host' : 'guest',
      oppName: oppName,
      hostName: isHost ? mpMe.name : oppName,
      guestName: isHost ? oppName : mpMe.name,
      onState: (s) => { if (isHost && mpRoom) mpRoom.send('state', { state: s }); },
      onCommand: (t, d) => { if (!isHost && mpRoom) mpRoom.send('cmd', Object.assign({ t: t }, d || {})); },
    },
  });
  mpGame.start(mount);
}

function startCarcassonne(mount, oppName) {
  const isHost = mpRole === 'host';
  mpGame = Carcassonne.createGame({
    playerName: mpMe.name,
    onEnd: (r) => onGameEnd(r, 'carcassonne'),
    net: {
      enabled: true,
      mySide: isHost ? 'host' : 'guest',
      oppName: oppName,
      hostName: isHost ? mpMe.name : oppName,
      guestName: isHost ? oppName : mpMe.name,
      onState: (s) => { if (isHost && mpRoom) mpRoom.send('state', { state: s }); },
      onCommand: (t, d) => { if (!isHost && mpRoom) mpRoom.send('cmd', Object.assign({ t: t }, d || {})); },
    },
  });
  mpGame.start(mount);
}

function startWingspan(mount, oppName) {
  const isHost = mpRole === 'host';
  mpGame = Wingspan.createGame({
    playerName: mpMe.name,
    onEnd: (r) => onGameEnd(r, 'wingspan'),
    net: {
      enabled: true,
      mySide: isHost ? 'host' : 'guest',
      oppName: oppName,
      hostName: isHost ? mpMe.name : oppName,
      guestName: isHost ? oppName : mpMe.name,
      onState: (s) => { if (isHost && mpRoom) mpRoom.send('state', { state: s }); },
      onCommand: (t, d) => { if (!isHost && mpRoom) mpRoom.send('cmd', Object.assign({ t: t }, d || {})); },
    },
  });
  mpGame.start(mount);
}

function startLightup(mount, oppName, puzzle) {
  if (!puzzle) { mount.innerHTML = '<div class="empty-state">题目数据缺失，无法开始</div>'; return; }
  mpGame = MPLightup.createRace({
    room: mpRoom,
    mount: mount,
    me: mpMe,
    oppName: oppName,
    puzzle: puzzle,
    onEnd: (r) => onGameEnd(r, 'lightup'),
  });
  mpGame.start();
}

/* ---------- 结算 ---------- */
function onGameEnd(result, gameType) {
  const win = !!result.win;
  const box = $('mpGameMount');
  const scoreLine = gameType === 'lightup'
    ? `${result.playerScore} 步`
    : `${result.playerScore} : ${result.aiScore}`;
  const modal = document.createElement('div');
  modal.className = 'mp-result-overlay';
  modal.innerHTML = `
    <div class="mp-result-card">
      <div class="mp-result-icon">${win ? '🏆' : '🤝'}</div>
      <h3>${win ? '恭喜获胜！' : '再接再厉！'}</h3>
      <div class="mp-result-score">${escapeHtml(scoreLine)}</div>
      <p>${win ? '本局胜利' : '本局惜败'} · ${MP_GAME_NAMES[gameType]}</p>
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
      startGame(gameType === 'lightup' ? { puzzle: mpLightupList.find(l => l.id === ($('mpLightupLevel').value)) || mpLightupList[0] } : {});
      mpRoom.send('start', { game: gameType, payload: gameType === 'lightup' ? { puzzle: mpLightupList.find(l => l.id === ($('mpLightupLevel').value)) || mpLightupList[0] } : {} });
      mpStarted = true;
    };
  }
  // 记录积分（登录 + 选团队时才计入；这里对局结果不自动计入团队，避免与团队页重复）
}

/* ---------- 工具 ---------- */
function copyCode() {
  const code = $('mpRoomCode').textContent;
  try {
    if (navigator.clipboard) navigator.clipboard.writeText(code);
    else {
      const ta = document.createElement('textarea'); ta.value = code; document.body.appendChild(ta); ta.select();
      document.execCommand('copy'); document.body.removeChild(ta);
    }
    showToast('房间码已复制：' + code);
  } catch (e) { showToast('房间码：' + code); }
}

function enterRoomUI() {
  $('mpLobby').classList.add('hidden');
  $('mpRoom').classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function leaveRoom() {
  if (mpRoom) { mpRoom.close(); mpRoom = null; }
  if (mpGame && mpGame.destroy) { try { mpGame.destroy(); } catch (e) {} }
  mpGame = null;
  mpStarted = false;
  mpOpponent = null;
  mpOppReady = false;
  mpMyReady = false;
  $('mpRoom').classList.add('hidden');
  $('mpLobby').classList.remove('hidden');
  $('mpStatus').classList.remove('hidden');
  $('mpStatus').textContent = '等待好友加入房间…';
  const btn = $('mpStartBtn'); if (btn) btn.remove();
  $('mpGameMount').innerHTML = '<div class="empty-state">两位玩家都进入后即可开始对战</div>';
}

window.addEventListener('beforeunload', () => { if (mpRoom) mpRoom.close(); });
