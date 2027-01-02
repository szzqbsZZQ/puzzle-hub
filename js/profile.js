/* ============================================================
 * 个人主页逻辑：成就 / 成绩 / 积分 / 简介
 * ============================================================ */

let overview = null;

/** 成就定义：condition(data) 返回是否解锁 */
const ACHIEVEMENTS = [
  { icon: '🌱', name: '初来乍到', desc: '开启脑力之旅', check: d => true },
  { icon: '🧠', name: '思考者', desc: '答对 1 道脑力题', check: d => d.brainSolved >= 1 },
  { icon: '🧠', name: '脑力达人', desc: '答对 10 道脑力题', check: d => d.brainSolved >= 10 },
  { icon: '🧩', name: '解谜新手', desc: '解开 1 道谜题', check: d => d.puzzleSolved >= 1 },
  { icon: '🧩', name: '解谜大师', desc: '解开 10 道谜题', check: d => d.puzzleSolved >= 10 },
  { icon: '💡', name: '点灯人', desc: '通关 1 个点灯关卡', check: d => d.lightupSolved >= 1 },
  { icon: '💡', name: '点亮大师', desc: '通关全部点灯关卡', check: d => d.lightupSolved >= 9 },
  { icon: '🎴', name: '桌游玩家', desc: '完成 1 局桌游', check: d => d.gameCount >= 1 },
  { icon: '🎴', name: '桌游高手', desc: '完成 10 局桌游', check: d => d.gameCount >= 10 },
  { icon: '🏆', name: '百分俱乐部', desc: '累计积分达到 100', check: d => d.totalPoints >= 100 },
  { icon: '👑', name: '积分王者', desc: '累计积分达到 500', check: d => d.totalPoints >= 500 },
  { icon: '🛡️', name: '管理员', desc: '担任站点管理员', check: d => d.profile && d.profile.role === 'admin' },
];

function renderProfile(data) {
  overview = data;
  const name = data.username || '玩家';
  $('profileName').textContent = name;
  $('profileAvatar').textContent = name.slice(0, 1).toUpperCase();
  $('profileBio').textContent = data.bio || '这个人很神秘，还没有写简介';
  $('profileTotal').textContent = data.totalPoints;
  $('stBrain').textContent = data.brainSolved;
  $('stBrainPts').textContent = data.brainPoints + ' 积分';
  $('stPuzzle').textContent = data.puzzleSolved;
  $('stLightup').textContent = data.lightupSolved;
  $('stGame').textContent = data.gameCount;
  $('stGamePts').textContent = data.gamePoints + ' 积分';

  // 身份徽章
  const badges = [];
  if (data.profile && data.profile.role === 'admin') badges.push('<span class="item-badge diff-hard">👑 管理员</span>');
  badges.push(`<span class="item-badge diff-easy">Lv.${Math.max(1, Math.floor(data.totalPoints / 50) + 1)}</span>`);
  $('profileBadges').innerHTML = badges.join(' ');

  // 成就
  const unlocked = ACHIEVEMENTS.filter(a => a.check(data));
  $('achievementGrid').innerHTML = ACHIEVEMENTS.map(a => {
    const got = a.check(data);
    return `<div class="achievement ${got ? 'achievement-got' : 'achievement-locked'}">
      <div class="achievement-icon">${got ? a.icon : '🔒'}</div>
      <div class="achievement-name">${a.name}</div>
      <div class="achievement-desc">${a.desc}</div>
    </div>`;
  }).join('');
  $('achievementGrid').insertAdjacentHTML('afterbegin',
    `<div class="achievement-summary">已解锁 <strong>${unlocked.length}/${ACHIEVEMENTS.length}</strong> 个成就</div>`);

  // 积分明细
  const events = data.pointEvents || [];
  if (!events.length) {
    $('pointHistory').innerHTML = `<div class="empty-state">还没有积分记录，去答题或玩桌游赚积分吧</div>`;
  } else {
    $('pointHistory').innerHTML = events.slice(0, 20).map(e => `
      <div class="history-row">
        <div class="history-icon" style="background:${e.points >= 0 ? '#ecfdf5' : '#fef2f2'}">${e.points >= 0 ? '➕' : '➖'}</div>
        <div class="history-info">
          <div class="history-title">${escapeHtml(e.reason || '积分变动')}</div>
          <div class="history-notes">${timeAgo(e.created_at)}</div>
        </div>
        <div style="font-weight:800;color:${e.points >= 0 ? '#059669' : '#dc2626'}">${e.points >= 0 ? '+' : ''}${e.points}</div>
      </div>`).join('');
  }
}

function openEditModal() {
  $('editName').value = (overview && overview.username) || (currentProfile && currentProfile.username) || '';
  $('editBio').value = overview ? (overview.bio || '') : '';
  $('editResult').innerHTML = '';
  $('editModal').classList.remove('hidden');
  $('editBio').focus();
}
function closeEditModal() { $('editModal').classList.add('hidden'); }

function bindEvents() {
  $('editProfileBtn').onclick = openEditModal;
  $('editClose').onclick = closeEditModal;
  $('editCancel').onclick = closeEditModal;
  $('editModal').onclick = (e) => { if (e.target === $('editModal')) closeEditModal(); };
  $('editSave').onclick = async () => {
    if (!currentUser) return;
    const bio = $('editBio').value.trim();
    const name = $('editName').value.trim();
    if (!name) { $('editResult').innerHTML = '<div class="result-box result-no">名字不能为空</div>'; return; }
    const btn = $('editSave'); btn.disabled = true;
    try {
      await updateUsername(currentUser.id, name);
      await updateBio(currentUser.id, bio);
      closeEditModal();
      showToast('资料已保存');
      const data = await fetchMyOverview(currentUser.id);
      renderProfile(data);
    } catch (e) {
      $('editResult').innerHTML = `<div class="result-box result-no">${escapeHtml(e.message || e)}</div>`;
    } finally { btn.disabled = false; }
  };
}

(async function init() {
  await initCommon();
  currentUser = await getSession();
  bindEvents();
  if (!currentUser) {
    $('profileGuest').classList.remove('hidden');
    $('profileContent').classList.add('hidden');
    return;
  }
  $('editProfileBtn').classList.remove('hidden');
  try {
    const data = await fetchMyOverview(currentUser.id);
    renderProfile(data);
  } catch (e) {
    $('profileContent').innerHTML = `<div class="panel"><div class="empty-state">加载失败：${escapeHtml(e.message || e)}</div></div>`;
  }
})();
