/* ============================================================
 * 团队模块逻辑
 * 团队管理 / 桌游对战 / 积分榜
 * ============================================================ */

let allTeams = [];
let myTeams = [];
let teamSearchCode = '';
let splendorGame = null;
let stoneageGame = null;
let carcassonneGame = null;
let wingspanGame = null;
let activeGame = 'splendor';

/* ---------- Tab 切换 ---------- */
function initTabs() {
  const tabs = {
    team: { btn: $('tabTeam'), view: $('viewTeam') },
    game: { btn: $('tabGame'), view: $('viewGame') },
    rank: { btn: $('tabRank'), view: $('viewRank') },
  };
  const activate = (key) => {
    Object.values(tabs).forEach(t => { t.btn.classList.remove('active'); t.view.classList.add('hidden'); });
    tabs[key].btn.classList.add('active');
    tabs[key].view.classList.remove('hidden');
    if (key === 'rank') { renderRank(); renderHistory(); }
  };
  tabs.team.btn.onclick = () => activate('team');
  tabs.game.btn.onclick = () => activate('game');
  tabs.rank.btn.onclick = () => activate('rank');
  window.__activateTeamTab = activate;
  // 支持从顶部二级菜单深链进入，如 teams.html?tab=game
  try {
    const tab = new URLSearchParams(location.search).get('tab');
    if (tab && tabs[tab]) activate(tab);
  } catch (e) {}
}

/* ---------- 桌游切换与独立页面入口 ---------- */
function initGameSwitch() {
  document.querySelectorAll('.game-switch-btn').forEach(btn => {
    btn.onclick = () => switchGame(btn.getAttribute('data-game'));
  });
  // 填充完整原版规则
  if (window.GAME_RULES_HTML) {
    Object.keys(GAME_RULES_HTML).forEach(g => {
      const el = $('rules-' + g);
      if (el) el.innerHTML = GAME_RULES_HTML[g];
    });
  }
  // 对局进入独立页面，不在当前页面内嵌
  document.querySelectorAll('[data-launch]').forEach(btn => {
    btn.onclick = () => gotoGamePage(btn.getAttribute('data-launch'));
  });
  document.querySelectorAll('[data-copy]').forEach(btn => {
    btn.onclick = () => copyGameInvite(btn.getAttribute('data-copy'));
  });
}
function gamePageUrl(name) {
  const tid = $('gameTeamSelect') ? $('gameTeamSelect').value : '';
  return 'play.html?mode=game&game=' + encodeURIComponent(name) + (tid ? '&team=' + encodeURIComponent(tid) : '');
}
function gotoGamePage(name) {
  location.href = gamePageUrl(name);
}
function copyGameInvite(name) {
  const url = location.origin + location.pathname.replace(/[^/]*$/, '') + gamePageUrl(name);
  const done = () => showToast('邀请链接已复制，发给好友即可一起玩 🔗');
  try {
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(done).catch(() => fallback(url, done));
    else fallback(url, done);
  } catch (e) { fallback(url, done); }
}
function fallback(url, done) {
  const ta = document.createElement('textarea'); ta.value = url; document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); done(); } catch (e) { showToast('复制失败，请手动复制地址栏链接'); }
  document.body.removeChild(ta);
}
function switchGame(name) {
  activeGame = name;
  document.querySelectorAll('.game-switch-btn').forEach(b => b.classList.toggle('active', b.getAttribute('data-game') === name));
  $('gameSplendor').classList.toggle('hidden', name !== 'splendor');
  $('gameStoneage').classList.toggle('hidden', name !== 'stoneage');
  $('gameCarcassonne').classList.toggle('hidden', name !== 'carcassonne');
  $('gameWingspan').classList.toggle('hidden', name !== 'wingspan');
}

/* ---------- 我的团队 ---------- */
async function loadTeams() {
  try {
    allTeams = await fetchTeams();
    myTeams = currentUser ? await fetchMyTeams(currentUser.id) : [];
    renderTeams();
    renderMyTeams();
    fillTeamSelects();
  } catch (e) {
    $('teamsList').innerHTML = `<div class="empty-state">加载失败：${escapeHtml(e.message || e)}</div>`;
  }
}

function renderTeams() {
  const list = $('teamsList');
  const uid = currentUser && currentUser.id;
  const search = teamSearchCode.trim().toUpperCase();
  const shown = search
    ? allTeams.filter(t => (t.team_code || '').toUpperCase() === search)
    : allTeams.filter(t => !t.is_hidden || t.creator_id === uid);
  $('teamCount').textContent = search
    ? `编号 ${search}：找到 ${shown.length} 个团队`
    : `共 ${shown.length} 个团队`;
  if (!shown.length) {
    list.innerHTML = search
      ? `<div class="empty-state"><span class="empty-icon">🔍</span>没有编号为 ${escapeHtml(search)} 的团队</div>`
      : `<div class="empty-state"><span class="empty-icon">👥</span>还没有团队，来创建第一个吧</div>`;
    return;
  }
  const myIds = new Set(myTeams.map(t => t.id));
  list.innerHTML = shown.map(t => {
    const joined = myIds.has(t.id);
    const isLeader = t.creator_id === uid;
    return `
      <div class="item-card team-card">
        <div class="item-head">
          <span class="item-badge diff-easy">👥 ${t.member_count} 人</span>
          <span class="item-badge diff-medium">NO.${escapeHtml(t.team_code || '')}</span>
          ${joined ? '<span class="item-badge diff-easy">已加入</span>' : ''}
          ${isLeader ? '<span class="item-badge diff-hard">队长</span>' : ''}
          ${t.is_hidden ? '<span class="item-badge diff-hard">🙈 已隐藏</span>' : ''}
        </div>
        <div class="item-title">${escapeHtml(t.name)}</div>
        <div class="item-desc">${escapeHtml(t.description || '这个团队很神秘，还没有简介')}</div>
        <div class="item-foot">
          <span>${timeAgo(t.created_at)}创建</span>
          <span class="spacer"></span>
          ${isLeader ? `<button class="btn btn-ghost btn-sm" data-hide="${t.id}">${t.is_hidden ? '👁 设为公开' : '🙈 隐藏团队'}</button>` : ''}
          <button class="btn btn-ghost btn-sm" data-view="${t.id}">详情</button>
          ${joined
            ? `<button class="btn btn-primary btn-sm" data-battle="${t.id}">⚔️ 团队对战</button><button class="btn btn-ghost btn-sm" data-leave="${t.id}">退出</button>`
            : `<button class="btn btn-primary btn-sm" data-join="${t.id}">加入</button>`}
        </div>
      </div>`;
  }).join('');

  list.querySelectorAll('button[data-view]').forEach(b => b.onclick = () => openTeamDetail(b.getAttribute('data-view')));
  list.querySelectorAll('button[data-join]').forEach(b => b.onclick = () => doJoin(b.getAttribute('data-join')));
  list.querySelectorAll('button[data-leave]').forEach(b => b.onclick = () => doLeave(b.getAttribute('data-leave')));
  list.querySelectorAll('button[data-battle]').forEach(b => b.onclick = () => startTeamBattle(b.getAttribute('data-battle')));
  list.querySelectorAll('button[data-hide]').forEach(b => b.onclick = () => doToggleHide(b.getAttribute('data-hide')));
}

/** 队长切换隐藏状态（隐藏后仅用 6 位编号可搜索） */
async function doToggleHide(teamId) {
  const t = allTeams.find(x => x.id === teamId);
  if (!t) return;
  if (t.creator_id !== (currentUser && currentUser.id)) { showToast('只有队长可以隐藏团队'); return; }
  const nextHidden = !t.is_hidden;
  if (!confirm(nextHidden ? '确定隐藏这个团队吗？隐藏后团队不会出现在列表中，他人仅能用团队编号搜索到。' : '确定将这个团队设为公开吗？')) return;
  try {
    await setTeamHidden(teamId, nextHidden, currentUser);
    showToast(nextHidden ? '团队已隐藏，仅用编号 ' + (t.team_code || '') + ' 可搜索' : '团队已设为公开');
    await loadTeams();
  } catch (e) { showToast('设置失败：' + (e.message || e)); }
}

function renderMyTeams() {
  const box = $('myTeamsBox');
  const hint = $('createTeamHint');
  if (!currentUser) {
    box.innerHTML = `<div class="empty-state">登录后查看</div>`;
    hint.textContent = '登录后即可创建团队';
    $('createTeamBtn').disabled = true;
    return;
  }
  $('createTeamBtn').disabled = false;
  hint.textContent = `当前身份：${escapeHtml((currentProfile && currentProfile.username) || userName(currentUser))}`;
  if (!myTeams.length) {
    box.innerHTML = `<div class="empty-state">你还没加入任何团队<br>创建一个或加入右边的团队吧</div>`;
    return;
  }
  box.innerHTML = myTeams.map(t => `
    <div class="my-team-row" data-rank="${t.id}">
      <div class="my-team-name">${escapeHtml(t.name)} ${t.role === 'leader' ? '👑' : ''}
        <div class="my-team-code">编号 ${escapeHtml(t.team_code || '')}${t.is_hidden ? ' · 🙈 已隐藏' : ''}</div>
      </div>
      <div class="my-team-actions">
        <button class="btn btn-primary btn-sm" data-battle="${t.id}">⚔️ 对战</button>
        <button class="btn btn-ghost btn-sm" data-gorank="${t.id}">看积分榜</button>
        ${t.role === 'leader' ? `<button class="btn btn-ghost btn-sm" data-hide="${t.id}">${t.is_hidden ? '👁 公开' : '🙈 隐藏'}</button>` : ''}
      </div>
    </div>`).join('');
  box.querySelectorAll('button[data-battle]').forEach(b => b.onclick = () => startTeamBattle(b.getAttribute('data-battle')));
  box.querySelectorAll('button[data-gorank]').forEach(b => b.onclick = () => {
    $('rankTeamSelect').value = b.getAttribute('data-gorank');
    window.__activateTeamTab('rank');
  });
  box.querySelectorAll('button[data-hide]').forEach(b => b.onclick = () => doToggleHide(b.getAttribute('data-hide')));
}

async function doJoin(teamId) {
  if (!currentUser) { showToast('请先登录再加入团队'); return; }
  try {
    await joinTeam(teamId, currentUser);
    showToast('加入团队成功 🎉');
    await loadTeams();
  } catch (e) { showToast('加入失败：' + (e.message || e)); }
}

async function doLeave(teamId) {
  if (!currentUser) return;
  if (!confirm('确定退出这个团队吗？')) return;
  try {
    await leaveTeam(teamId, currentUser);
    showToast('已退出团队');
    await loadTeams();
  } catch (e) { showToast('退出失败：' + (e.message || e)); }
}

$('createTeamBtn').onclick = async () => {
  if (!currentUser) { showToast('请先登录'); return; }
  const name = $('teamNameInput').value.trim();
  const desc = $('teamDescInput').value.trim();
  if (!name) { showToast('请输入团队名称'); return; }
  const btn = $('createTeamBtn'); btn.disabled = true;
  try {
    const team = await createTeam(name, desc, currentUser);
    $('teamNameInput').value = ''; $('teamDescInput').value = '';
    showToast('团队创建成功 🎉');
    await loadTeams();
    openTeamDetail(team.id);
  } catch (e) {
    showToast('创建失败：' + (e.message || e));
  } finally { btn.disabled = false; }
};

/* ---------- 团队详情弹窗 ---------- */
async function openTeamDetail(teamId) {
  const team = allTeams.find(t => t.id === teamId);
  if (!team) return;
  const body = $('teamModalBody');
  body.innerHTML = `<h3>${escapeHtml(team.name)}</h3>
    <p class="item-desc">${escapeHtml(team.description || '暂无简介')}</p>
    <div class="panel-title" style="margin-top:18px">👥 成员</div>
    <div id="teamMembersBox"><div class="loading">加载中…</div></div>`;
  $('teamModal').classList.remove('hidden');
  try {
    const members = await fetchTeamMembers(teamId);
    const box = $('teamMembersBox');
    box.innerHTML = members.length ? members.map(m => `
      <div class="member-row">
        <span class="avatar avatar-md">${escapeHtml((m.username || '玩').slice(0, 1))}</span>
        <span class="member-name">${escapeHtml(m.username)} ${m.user_id === team.creator_id ? '<span class="item-badge diff-hard">队长</span>' : ''}</span>
      </div>`).join('') : `<div class="empty-state">暂无成员</div>`;
  } catch (e) {
    $('teamMembersBox').innerHTML = `<div class="empty-state">加载失败：${escapeHtml(e.message || e)}</div>`;
  }
}
$('teamModalClose').onclick = () => $('teamModal').classList.add('hidden');
$('teamModal').onclick = (e) => { if (e.target === $('teamModal')) $('teamModal').classList.add('hidden'); };

/* ---------- 填充团队下拉框 ---------- */
function fillTeamSelects() {
  const gameSel = $('gameTeamSelect');
  const rankSel = $('rankTeamSelect');
  const myOptions = myTeams.map(t => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join('');
  gameSel.innerHTML = `<option value="">不计入团队（纯娱乐）</option>` + myOptions;
  const allOptions = allTeams.map(t => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join('');
  const prev = rankSel.value;
  rankSel.innerHTML = `<option value="">请先选择一个团队</option>` + allOptions;
  if (prev && [...rankSel.options].some(o => o.value === prev)) rankSel.value = prev;
  renderTeamBattleBanner();
}

/* ---------- 团队对战 ---------- */
function renderTeamBattleBanner() {
  const sel = $('gameTeamSelect');
  if (!sel) return;
  const team = myTeams.find(t => t.id === sel.value);
  const desc = $('teamBattleDesc');
  if (desc) desc.textContent = team
    ? `正在为「${team.name}」而战 · 本局胜负与积分将计入该团队积分榜，可邀请队友联机同场竞技`
    : '选择你所在的团队，对战积分将计入该团队积分榜（不选则纯娱乐）';
  const invite = $('teamBattleInvite');
  if (invite) invite.disabled = !team;
}
function startTeamBattle(teamId) {
  if (!teamId) return;
  $('gameTeamSelect').value = teamId;
  renderTeamBattleBanner();
  window.__activateTeamTab('game');
  const team = myTeams.find(t => t.id === teamId);
  showToast('已进入团队对战：' + (team ? team.name : ''));
}
$('gameTeamSelect').onchange = renderTeamBattleBanner;
$('teamBattleInvite').onclick = () => {
  const tid = $('gameTeamSelect').value;
  if (!tid) { showToast('请先选择对战团队'); return; }
  const game = ['splendor', 'stoneage', 'carcassonne', 'wingspan'].indexOf(activeGame) >= 0 ? activeGame : 'splendor';
  location.href = 'multiplayer.html?team=' + encodeURIComponent(tid) + '&game=' + game;
};

/* ---------- 桌游 ---------- */
function playerDisplayName() {
  return (currentProfile && currentProfile.username) || (currentUser ? userName(currentUser) : '你');
}
function ensureGame() {
  if (splendorGame) return; // 已创建，保留对局状态
  splendorGame = Splendor.createGame({
    targetScore: 15,
    playerName: playerDisplayName(),
    onEnd: (r) => onGameEnd(r, '璀璨宝石'),
  });
  splendorGame.start($('splendorMount'));
}
function ensureStoneage() {
  if (stoneageGame) return;
  stoneageGame = StoneAge.createGame({
    playerName: playerDisplayName(),
    onEnd: (r) => onGameEnd(r, '石器时代'),
  });
  stoneageGame.start($('stoneageMount'));
}
function ensureCarcassonne() {
  if (carcassonneGame) return;
  carcassonneGame = Carcassonne.createGame({
    playerName: playerDisplayName(),
    onEnd: (r) => onGameEnd(r, '卡卡颂'),
  });
  carcassonneGame.start($('carcassonneMount'));
}
function ensureWingspan() {
  if (wingspanGame) return;
  wingspanGame = Wingspan.createGame({
    playerName: playerDisplayName(),
    onEnd: (r) => onGameEnd(r, '展翅翱翔'),
  });
  wingspanGame.start($('wingspanMount'));
}

/** 一局结束：记录对局 + 积分（通用） */
async function onGameEnd(result, gameName) {
  gameName = gameName || '璀璨宝石';
  let earned = 0;
  const teamId = $('gameTeamSelect').value || null;

  if (currentUser && teamId) {
    earned = result.win ? 30 : 10;
    const notes = `${gameName} · ${result.win ? '胜利' : '参与'} · 你 ${result.playerScore}:${result.aiScore} 电脑`;
    try {
      await       saveGameSession(gameName, teamId, currentUser,
        [{ user_id: currentUser.id, score: result.playerScore, rank: result.win ? 1 : 2, is_winner: result.win }],
        notes);
      await addPointEvent(currentUser.id, teamId, earned, notes);
      showToast(`对局已记录，${earned} 分计入团队积分榜 ✅`);
    } catch (e) {
      showToast('对局记录失败：' + (e.message || e));
    }
  } else if (currentUser && !teamId) {
    // 未选团队也记录对局历史（不计积分）
    const notes = `${gameName} · ${result.win ? '胜利' : '参与'} · 你 ${result.playerScore}:${result.aiScore} 电脑`;
    try {
      await saveGameSession(gameName, null, currentUser,
        [{ user_id: currentUser.id, score: result.playerScore, rank: result.win ? 1 : 2, is_winner: result.win }], notes);
    } catch (e) { /* 静默 */ }
  }

  // 弹出结算框
  const box = $('teamModalBody');
  box.innerHTML = `
    <div class="game-result">
      <div class="game-result-icon">${result.win ? '🏆' : '🤖'}</div>
      <h3>${result.win ? '恭喜获胜！' : '电脑获胜'}</h3>
      <div class="game-result-score">你 ${result.playerScore} <span>:</span> ${result.aiScore} 电脑</div>
      ${earned ? `<div class="result-box result-ok">本局获得 ${earned} 积分，已计入「${escapeHtml((myTeams.find(t => t.id === teamId) || {}).name || '')}」团队积分榜</div>`
        : (currentUser ? `<p class="game-result-tip">选择团队后再开一局，即可把积分计入积分榜</p>` : `<p class="game-result-tip">登录后并选择团队，即可把积分计入积分榜</p>`)}
      <div class="form-foot" style="margin-top:20px;justify-content:center">
        <button class="btn btn-ghost" id="resultClose">关闭</button>
        <button class="btn btn-primary" id="resultAgain">再来一局</button>
      </div>
    </div>`;
  $('teamModal').classList.remove('hidden');
  $('resultClose').onclick = () => $('teamModal').classList.add('hidden');
  $('resultAgain').onclick = () => {
    $('teamModal').classList.add('hidden');
    if (gameName === '石器时代' && stoneageGame) stoneageGame.start($('stoneageMount'));
    else if (gameName === '卡卡颂' && carcassonneGame) carcassonneGame.start($('carcassonneMount'));
    else if (gameName === '展翅翱翔' && wingspanGame) wingspanGame.start($('wingspanMount'));
    else if (splendorGame) splendorGame.start($('splendorMount'));
  };
}

/* ---------- 积分榜 ---------- */
$('rankTeamSelect').onchange = () => renderRank();

async function renderRank() {
  const teamId = $('rankTeamSelect').value;
  const box = $('rankBox');
  if (!teamId) {
    box.innerHTML = `<div class="empty-state"><span class="empty-icon">📊</span>选择团队后显示成员积分榜</div>`;
    return;
  }
  box.innerHTML = `<div class="loading">加载中…</div>`;
  try {
    const rows = await fetchTeamLeaderboard(teamId);
    if (!rows.length) {
      box.innerHTML = `<div class="empty-state">这个团队还没有积分记录，快去玩桌游刷分吧 🎴</div>`;
      return;
    }
    let html = `<table class="rank-table"><thead><tr><th>排名</th><th>成员</th><th>积分</th><th>对局</th></tr></thead><tbody>`;
    rows.forEach((r, i) => {
      const rank = i + 1;
      const medal = rank <= 3 ? ['🥇', '🥈', '🥉'][rank - 1] : `#${rank}`;
      const isMe = currentUser && r.user_id === currentUser.id;
      html += `<tr style="${isMe ? 'background:var(--bg)' : ''}">
        <td><span class="rank-num ${rank <= 3 ? 'rank-' + rank : ''}">${medal}</span></td>
        <td><strong>${escapeHtml(r.username)}</strong>${isMe ? ' <span class="item-badge diff-easy">我</span>' : ''}</td>
        <td><strong>${r.total}</strong></td>
        <td>${r.count}</td>
      </tr>`;
    });
    html += `</tbody></table>`;
    box.innerHTML = html;
  } catch (e) {
    box.innerHTML = `<div class="empty-state">加载失败：${escapeHtml(e.message || e)}</div>`;
  }
}

/* ---------- 最近对局 ---------- */
async function renderHistory() {
  const teamId = $('rankTeamSelect').value || null;
  const box = $('historyBox');
  try {
    const sessions = await fetchGameHistory(teamId, 15);
    if (!sessions.length) {
      box.innerHTML = `<div class="empty-state">还没有对局记录</div>`;
      return;
    }
    box.innerHTML = sessions.map(s => {
      let winner = '';
      try {
        const w = (s.scores || []).find(x => x.is_winner);
        if (w) winner = w.user_id === (currentUser && currentUser.id) ? '你获胜' : '玩家获胜';
      } catch (e) {}
      const icon = /展翅翱翔/.test(s.game_name || '') ? '🐦' : (/卡卡颂/.test(s.game_name || '') ? '🏰' : (/石器时代/.test(s.game_name || '') ? '🗿' : '💎'));
      return `<div class="history-row">
        <div class="history-icon">${icon}</div>
        <div class="history-info">
          <div class="history-title">${escapeHtml(s.game_name)} ${winner ? `<span class="item-badge diff-easy">${winner}</span>` : ''}</div>
          <div class="history-notes">${escapeHtml(s.notes || '')}</div>
        </div>
        <div class="history-time">${timeAgo(s.played_at)}</div>
      </div>`;
    }).join('');
  } catch (e) {
    box.innerHTML = `<div class="empty-state">加载失败：${escapeHtml(e.message || e)}</div>`;
  }
}
$('rankTeamSelect').addEventListener('change', renderHistory);

/* ---------- 初始化 ---------- */
(async function init() {
  await initCommon();
  currentUser = await getSession();
  initTabs();
  initGameSwitch();
  const searchBtn = $('teamCodeSearchBtn');
  const searchInput = $('teamCodeSearch');
  if (searchBtn && searchInput) {
    const doSearch = () => { teamSearchCode = searchInput.value.trim().toUpperCase(); renderTeams(); };
    searchBtn.onclick = doSearch;
    searchInput.oninput = doSearch;
    searchInput.onkeydown = (e) => { if (e.key === 'Enter') doSearch(); };
  }
  await loadTeams();
})();
