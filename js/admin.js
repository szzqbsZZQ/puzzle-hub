/* ============================================================
 * 管理后台逻辑
 * 依赖：store.js / common.js
 * ============================================================ */

let adminOk = false;
let currentContentType = 'puzzles';

(async function init() {
  await initCommon();
  const isAdminUser = currentProfile && currentProfile.role === 'admin';
  if (!isAdminUser) {
    $('adminDenied').classList.remove('hidden');
    return;
  }
  adminOk = true;
  $('adminPanel').classList.remove('hidden');

  // 主 Tab
  const sections = { review: $('adminReview'), content: $('adminContent'), teams: $('adminTeams'), users: $('adminUsers') };
  const openAdminTab = (key) => {
    if (!sections[key]) key = 'review';
    document.querySelectorAll('#adminPanel > .auth-tabs .auth-tab').forEach(b => b.classList.toggle('active', b.getAttribute('data-tab') === key));
    Object.values(sections).forEach(s => s.classList.add('hidden'));
    sections[key].classList.remove('hidden');
    if (key === 'review') loadReview();
    if (key === 'content') loadContent();
    if (key === 'teams') loadTeamAdmin();
    if (key === 'users') loadUsers();
  };
  document.querySelectorAll('#adminPanel > .auth-tabs .auth-tab').forEach(btn => {
    btn.onclick = () => openAdminTab(btn.getAttribute('data-tab'));
  });

  // 内容类型子 Tab
  document.querySelectorAll('[data-ctype]').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('[data-ctype]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentContentType = btn.getAttribute('data-ctype');
      loadContent();
    };
  });

  const paramTab = new URLSearchParams(location.search).get('tab');
  openAdminTab(paramTab || 'review');
})();

/** 加载待审核内容 */
async function loadReview() {
  const box = $('reviewList');
  box.innerHTML = `<div class="loading">加载中…</div>`;
  try {
    const sources = [
      { table: 'puzzles', label: '谜题' },
      { table: 'challenges', label: '脑力题目' },
      { table: 'lightup_puzzles', label: '点灯关卡' },
    ];
    let pending = [];
    for (const s of sources) {
      const items = await adminFetchContent(s.table);
      items.filter(x => x.status === 'pending').forEach(x => pending.push({ ...x, _table: s.table, _label: s.label }));
    }
    $('pendingCount').textContent = pending.length ? `${pending.length} 条待审` : '无待审';
    if (!pending.length) {
      box.innerHTML = `<div class="empty-state">👍 没有待审核的内容</div>`;
      return;
    }
    box.innerHTML = `<table class="rank-table"><thead><tr><th>类型</th><th>标题</th><th>操作</th></tr></thead><tbody>` +
      pending.map(x => `<tr>
        <td><span class="item-badge diff-medium">${x._label}</span></td>
        <td>${escapeHtml(x.title || '无标题')}</td>
        <td>
          <button class="btn btn-primary btn-sm" data-act="approve" data-table="${x._table}" data-id="${x.id}">通过</button>
          <button class="btn btn-ghost btn-sm" data-act="reject" data-table="${x._table}" data-id="${x.id}">拒绝</button>
        </td>
      </tr>`).join('') + `</tbody></table>`;
    box.querySelectorAll('button[data-act]').forEach(b => {
      b.onclick = async () => {
        const status = b.getAttribute('data-act') === 'approve' ? 'approved' : 'rejected';
        b.disabled = true;
        try {
          await moderateContent(b.getAttribute('data-table'), b.getAttribute('data-id'), status);
          showToast(status === 'approved' ? '已通过' : '已拒绝');
          loadReview();
        } catch (e) { showToast('操作失败：' + (e.message || e)); b.disabled = false; }
      };
    });
  } catch (e) {
    box.innerHTML = `<div class="empty-state">加载失败：${escapeHtml(e.message || e)}</div>`;
  }
}

/** 加载所有内容（可删除） */
async function loadContent() {
  const box = $('contentList');
  box.innerHTML = `<div class="loading">加载中…</div>`;
  try {
    const items = await adminFetchContent(currentContentType);
    if (!items.length) {
      box.innerHTML = `<div class="empty-state">暂无内容</div>`;
      return;
    }
    const statusBadge = (s) => s === 'approved' ? '<span class="item-badge diff-easy">已通过</span>'
      : s === 'pending' ? '<span class="item-badge diff-medium">待审核</span>'
      : '<span class="item-badge diff-hard">已拒绝</span>';
    box.innerHTML = `<table class="rank-table"><thead><tr><th>标题</th><th>状态</th><th>操作</th></tr></thead><tbody>` +
      items.map(x => `<tr>
        <td>${escapeHtml(x.title || '无标题')}</td>
        <td>${statusBadge(x.status || 'approved')}</td>
        <td><button class="btn btn-ghost btn-sm" data-del="${x.id}">🗑️ 删除</button></td>
      </tr>`).join('') + `</tbody></table>`;
    box.querySelectorAll('button[data-del]').forEach(b => {
      b.onclick = async () => {
        if (!confirm('确定删除这条内容？此操作不可恢复。')) return;
        b.disabled = true;
        try {
          const id = b.getAttribute('data-del');
          if (currentContentType === 'teams') await adminDeleteTeam(id);
          else await adminDeleteContent(currentContentType, id);
          showToast('已删除');
          loadContent();
        } catch (e) { showToast('删除失败：' + (e.message || e)); b.disabled = false; }
      };
    });
  } catch (e) {
    box.innerHTML = `<div class="empty-state">加载失败：${escapeHtml(e.message || e)}</div>`;
  }
}

/** 加载团队管理列表（可删除团队） */
async function loadTeamAdmin() {
  const box = $('teamAdminList');
  if (!box) return;
  box.innerHTML = `<div class="loading">加载中…</div>`;
  try {
    const teams = await adminFetchContent('teams');
    $('teamAdminCount').textContent = `共 ${teams.length} 个团队`;
    if (!teams.length) { box.innerHTML = `<div class="empty-state">暂无团队</div>`; return; }
    box.innerHTML = `<table class="rank-table"><thead><tr><th>团队名称</th><th>编号</th><th>人数</th><th>状态</th><th>操作</th></tr></thead><tbody>` +
      teams.map(t => `<tr>
        <td>${escapeHtml(t.name)}</td>
        <td><code>${escapeHtml(t.team_code || '')}</code></td>
        <td>${t.member_count || 0} 人</td>
        <td>${t.is_hidden ? '<span class="item-badge diff-hard">已隐藏</span>' : '<span class="item-badge diff-easy">公开</span>'}</td>
        <td><button class="btn btn-ghost btn-sm" data-delteam="${t.id}">🗑️ 删除团队</button></td>
      </tr>`).join('') + `</tbody></table>`;
    box.querySelectorAll('button[data-delteam]').forEach(b => {
      b.onclick = async () => {
        if (!confirm('确定删除这个团队？团队成员与积分记录将一并移除，不可恢复。')) return;
        b.disabled = true;
        try {
          await adminDeleteTeam(b.getAttribute('data-delteam'));
          showToast('团队已删除');
          loadTeamAdmin();
        } catch (e) { showToast('删除失败：' + (e.message || e)); b.disabled = false; }
      };
    });
  } catch (e) {
    box.innerHTML = `<div class="empty-state">加载失败：${escapeHtml(e.message || e)}</div>`;
  }
}

/** 加载用户列表 */
async function loadUsers() {
  const box = $('userList');
  box.innerHTML = `<div class="loading">加载中…</div>`;
  try {
    const users = await fetchAllProfiles();
    $('userCount').textContent = `共 ${users.length} 人`;
    if (!users.length) { box.innerHTML = `<div class="empty-state">暂无用户</div>`; return; }
    box.innerHTML = `<table class="rank-table"><thead><tr><th>用户</th><th>角色</th><th>状态</th><th>操作</th></tr></thead><tbody>` +
      users.map(u => `<tr>
        <td>${escapeHtml(u.username || '未命名')}${u.id === (currentUser && currentUser.id) ? ' <span class="item-badge diff-easy">我</span>' : ''}</td>
        <td>${u.role === 'admin' ? '<span class="item-badge diff-hard">👑 管理员</span>' : '<span class="item-badge diff-medium">成员</span>'}</td>
        <td>${u.is_banned ? '<span class="item-badge diff-hard">已封禁</span>' : '<span class="item-badge diff-easy">正常</span>'}</td>
        <td>
          <button class="btn btn-ghost btn-sm" data-rename="${u.id}" data-name="${escapeHtml(u.username || '')}">✏️ 改名</button>
          <button class="btn btn-ghost btn-sm" data-ban="${u.id}" data-banned="${!!u.is_banned}">${u.is_banned ? '解封' : '封禁'}</button>
          ${u.id !== (currentUser && currentUser.id) ? `<button class="btn btn-ghost btn-sm" data-deluser="${u.id}">🗑️ 删除</button>` : ''}
        </td>
      </tr>`).join('') + `</tbody></table>`;
    box.querySelectorAll('button[data-rename]').forEach(b => {
      b.onclick = () => openRenameModal(b.getAttribute('data-rename'), b.getAttribute('data-name'), () => loadUsers());
    });
    box.querySelectorAll('button[data-ban]').forEach(b => {
      b.onclick = async () => {
        const banned = b.getAttribute('data-banned') !== 'true';
        b.disabled = true;
        try {
          await setBan(b.getAttribute('data-ban'), banned);
          showToast(banned ? '已封禁' : '已解封');
          loadUsers();
        } catch (e) { showToast('操作失败：' + (e.message || e)); b.disabled = false; }
      };
    });
    box.querySelectorAll('button[data-deluser]').forEach(b => {
      b.onclick = async () => {
        if (!confirm('确定删除这个用户？其所有数据将被删除，不可恢复。')) return;
        b.disabled = true;
        try {
          await deleteUser(b.getAttribute('data-deluser'));
          showToast('用户已删除');
          loadUsers();
        } catch (e) { showToast('删除失败：' + (e.message || e)); b.disabled = false; }
      };
    });
  } catch (e) {
    box.innerHTML = `<div class="empty-state">加载失败：${escapeHtml(e.message || e)}</div>`;
  }
}
