/* ============================================================
 * 公共逻辑：认证状态、导航、toast、演示提示、用户菜单
 * 所有页面共用
 * ============================================================ */

const $ = (id) => document.getElementById(id);

// 全局共享：当前用户与角色（各页面可读）
let currentUser = null;
let currentProfile = null;

/* ============================================================
 * 开屏特效：每个会话只播放一次（sessionStorage），可点击跳过
 * 全新视觉：星云光晕 + 旋转星轨 + 上升粒子 + 逐字标题 + 能量汇聚
 * ============================================================ */
(function playSplash() {
  try {
    if (sessionStorage.getItem('ph_splash_played') === '1') return;
  } catch (e) { /* 隐私模式下忽略 */ }

  // 漂浮星尘（上升动画）
  let dust = '';
  for (let i = 0; i < 30; i++) {
    const left = (Math.random() * 100).toFixed(1);
    const delay = (Math.random() * 3).toFixed(2);
    const dur = (2.5 + Math.random() * 2.5).toFixed(2);
    const size = (2 + Math.random() * 3).toFixed(1);
    dust += `<span class="sp-dust" style="left:${left}%;width:${size}px;height:${size}px;animation-delay:${delay}s;animation-duration:${dur}s"></span>`;
  }
  // 轨道上的装饰星
  let orbitStars = '';
  for (let i = 0; i < 8; i++) {
    const deg = i * 45;
    orbitStars += `<span class="sp-orbit-dot" style="transform:rotate(${deg}deg)"></span>`;
  }
  // 标题逐字（品牌名）
  const brand = '脑力大世界';
  let brandChars = '';
  for (let i = 0; i < brand.length; i++) {
    brandChars += `<span style="animation-delay:${(0.6 + i * 0.12).toFixed(2)}s">${brand[i]}</span>`;
  }

  const splash = document.createElement('div');
  splash.className = 'splash';
  splash.innerHTML =
    '<div class="sp-nebula"></div>' +
    '<div class="sp-aurora"></div>' +
    '<div class="sp-grid"></div>' +
    '<div class="sp-dusts">' + dust + '</div>' +
    '<div class="sp-core">' +
      '<div class="sp-orbit sp-orbit-a"></div>' +
      '<div class="sp-orbit sp-orbit-b"></div>' +
      '<div class="sp-orbit-dots">' + orbitStars + '</div>' +
      '<div class="sp-halo"></div>' +
      '<div class="sp-emblem"><img src="assets/sft-logo.svg" alt="SFT" /></div>' +
    '</div>' +
    '<div class="sp-content">' +
      '<div class="sp-welcome">W E L C O M E&nbsp;&nbsp;T O</div>' +
      '<div class="sp-title">' + brandChars + '</div>' +
      '<div class="sp-subtitle">开启你的脑力冒险</div>' +
      '<div class="sp-divider"><i></i><span>✦</span><i></i></div>' +
      '<div class="sp-by">SFT 团队 · 出品</div>' +
    '</div>' +
    '<div class="sp-progress"><i></i></div>' +
    '<div class="sp-skip">点击任意处跳过 <span>›</span></div>';
  (document.body || document.documentElement).appendChild(splash);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    splash.classList.add('hide');
    try { sessionStorage.setItem('ph_splash_played', '1'); } catch (e) {}
    setTimeout(() => { if (splash.parentNode) splash.parentNode.removeChild(splash); }, 900);
  };
  splash.addEventListener('click', close);
  splash.addEventListener('touchstart', close, { passive: true });
  setTimeout(close, 3600);
})();

function showToast(msg) {
  const toast = $('toast');
  if (!toast) return;
  toast.textContent = msg;
  toast.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toast.classList.add('hidden'), 2600);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function timeAgo(iso) {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return min + ' 分钟前';
  const hour = Math.floor(min / 60);
  if (hour < 24) return hour + ' 小时前';
  const day = Math.floor(hour / 24);
  if (day < 30) return day + ' 天前';
  return new Date(iso).toLocaleDateString('zh-CN');
}

/** 打开改名弹窗（自己或管理员改他人） */
function openRenameModal(targetUserId, targetName, onDone) {
  let mask = $('renameModal');
  if (!mask) {
    mask = document.createElement('div');
    mask.id = 'renameModal';
    mask.className = 'modal-mask hidden';
    mask.innerHTML = `<div class="modal">
      <button class="modal-close" id="renameClose">×</button>
      <h3>✏️ 修改昵称</h3>
      <div class="form-row"><label>新昵称</label><input id="renameInput" maxlength="20" placeholder="输入新昵称"></div>
      <div id="renameResult"></div>
      <div class="form-foot" style="margin-top:18px">
        <button class="btn btn-ghost" id="renameCancel">取消</button>
        <button class="btn btn-primary" id="renameSave">保存</button>
      </div>
    </div>`;
    document.body.appendChild(mask);
  }
  $('renameInput').value = targetName || '';
  $('renameResult').innerHTML = '';
  mask.classList.remove('hidden');
  $('renameClose').onclick = $('renameCancel').onclick = () => mask.classList.add('hidden');
  mask.onclick = (e) => { if (e.target === mask) mask.classList.add('hidden'); };
  $('renameSave').onclick = async () => {
    const val = $('renameInput').value.trim();
    const btn = $('renameSave'); btn.disabled = true;
    try {
      await updateUsername(targetUserId, val);
      mask.classList.add('hidden');
      showToast('昵称已更新');
      // 立即刷新右上角昵称与二级菜单，不依赖整页重载
      await renderAuthUI();
      if (currentUser && targetUserId === currentUser.id) renderUserMenuOnly();
      if (onDone) onDone(val);
    } catch (e) {
      $('renameResult').innerHTML = `<div class="result-box result-no">${escapeHtml(e.message || e)}</div>`;
    } finally { btn.disabled = false; }
  };
}

/** 当前显示名：优先 profiles.username，其次 Auth 元数据 */
function displayName() {
  return (currentProfile && currentProfile.username) || (currentUser ? userName(currentUser) : '玩家');
}

/** 渲染顶部登录状态 + 用户菜单 */
async function renderAuthUI() {
  currentUser = await getSession();
  currentProfile = currentUser ? await getMyProfile() : null;
  const loggedIn = !!currentUser;
  const set = (id, show) => { const el = $(id); if (el) el.classList.toggle('hidden', !show); };
  set('loginLink', !loggedIn);
  set('registerLink', !loggedIn);
  set('logoutBtn', false); // 用菜单里的退出，隐藏旧的
  set('userChip', loggedIn);
  if (loggedIn) {
    const chip = $('userChip');
    if (chip) {
      chip.textContent = '👋 ' + displayName() + (currentProfile && currentProfile.role === 'admin' ? ' 👑' : '');
      chip.title = displayName();
      chip.classList.add('user-menu-trigger');
      chip.onclick = (e) => { e.stopPropagation(); toggleUserMenu(); };
    }
  }
  buildUserMenu(loggedIn);
  buildNavMenus();
  return currentUser;
}

/** 仅刷新用户下拉菜单（改名后同步） */
function renderUserMenuOnly() {
  buildUserMenu(!!currentUser);
  buildNavMenus();
}

/** 顶部二级菜单：收纳全部功能 + 管理员操作栏 */
function buildNavMenus() {
  const actions = document.querySelector('.nav-actions');
  if (!actions) return;
  const isAdminUser = !!(currentProfile && currentProfile.role === 'admin');
  let more = $('navMoreDrop');
  if (!more) {
    more = document.createElement('div');
    more.id = 'navMoreDrop';
    more.className = 'nav-dropdown';
    actions.insertBefore(more, actions.firstChild);
  }
  // 兼容房间子级路径 multiplayer.html/XXXXXX：取路径中的 .html 文件名而非最后一段
  const segs = location.pathname.split('/').filter(Boolean);
  const here = (segs.find(s => /\.html$/i.test(s)) || 'index.html').toLowerCase();
  const siteRoot = location.pathname.indexOf('/puzzle-hub/') === 0 ? '/puzzle-hub/' : '/';
  const jzUrl = siteRoot + 'jingzuyizhan/';
  const jzHere = location.pathname.indexOf('/jingzuyizhan') >= 0;

  // 顶部二级菜单：竞逐弈战（项目存档 / 排名预测）
  let jz = $('navJzDrop');
  if (!jz) {
    jz = document.createElement('div');
    jz.id = 'navJzDrop';
    jz.className = 'nav-dropdown';
    actions.insertBefore(jz, more);
  }
  jz.innerHTML =
    '<button class="btn btn-ghost nav-drop-btn" id="navJzBtn" aria-haspopup="true">⚔️ 竞逐弈战 <span class="nav-caret">▾</span></button>' +
    '<div class="nav-drop-menu" id="navJzMenu">' +
      `<a href="${jzUrl}" class="nav-drop-item ${jzHere ? 'cur' : ''}"><span>📁</span>项目存档</a>` +
      `<a href="${jzUrl}#predict" class="nav-drop-item"><span>🔮</span>排名预测（暂不开放）</a>` +
    '</div>';
  bindDropdown(jz, $('navJzBtn'));

  const links = [
    ['index.html', '🏠', '首页'],
    ['challenges.html', '🧠', '益智游戏 / 脑力题目'],
    ['play.html?mode=puzzle&type=lightup', '💡', '点灯游戏'],
    ['teams.html', '👥', '团队'],
    ['teams.html?tab=game', '🎴', '桌游对战'],
    ['multiplayer.html', '🌐', '联机对战'],
    ['rank.html', '🏆', '排行榜'],
    ['profile.html', '👤', '个人主页'],
  ];
  more.innerHTML =
    '<button class="btn btn-ghost nav-drop-btn" id="navMoreBtn" aria-haspopup="true">☰ 全部功能 <span class="nav-caret">▾</span></button>' +
    '<div class="nav-drop-menu" id="navMoreMenu">' +
      `<a href="${jzUrl}" class="nav-drop-item ${jzHere ? 'cur' : ''}"><span>⚔️</span>竞逐弈战</a>` +
      '<div class="nav-drop-sep"></div>' +
      links.map(([href, ico, text]) => `<a href="${href}" class="nav-drop-item ${href.split('?')[0] === here ? 'cur' : ''}"><span>${ico}</span>${text}</a>`).join('') +
      '<div class="nav-drop-sep"></div>' +
      '<a href="diagnose.html" class="nav-drop-item"><span>🩺</span>诊断工具</a>' +
      '<a href="README.md" target="_blank" class="nav-drop-item"><span>📘</span>项目说明</a>' +
    '</div>';
  bindDropdown(more, $('navMoreBtn'));

  let admin = $('navAdminDrop');
  if (isAdminUser) {
    if (!admin) {
      admin = document.createElement('div');
      admin.id = 'navAdminDrop';
      admin.className = 'nav-dropdown';
      actions.insertBefore(admin, more.nextSibling);
    }
    const adminHere = here === 'admin.html';
    admin.innerHTML =
      '<button class="btn btn-primary btn-sm nav-drop-btn" id="navAdminBtn" aria-haspopup="true">🛡️ 管理 <span class="nav-caret">▾</span></button>' +
      '<div class="nav-drop-menu nav-drop-menu-right" id="navAdminMenu">' +
        `<a href="admin.html" class="nav-drop-item ${adminHere ? 'cur' : ''}"><span>🛡️</span>管理后台</a>` +
        '<a href="admin.html?tab=review" class="nav-drop-item"><span>⏳</span>内容审核</a>' +
        '<a href="admin.html?tab=content" class="nav-drop-item"><span>🗑️</span>内容管理</a>' +
        '<a href="admin.html?tab=users" class="nav-drop-item"><span>👥</span>用户管理</a>' +
      '</div>';
    bindDropdown(admin, $('navAdminBtn'));
  } else if (admin) {
    admin.remove();
  }
}

function bindDropdown(wrap, btn) {
  if (!wrap || !btn) return;
  btn.onclick = (e) => {
    e.stopPropagation();
    const wasOpen = wrap.classList.contains('open');
    document.querySelectorAll('.nav-dropdown.open').forEach(d => d.classList.remove('open'));
    if (!wasOpen) wrap.classList.add('open');
  };
}

function buildUserMenu(loggedIn) {
  let menu = $('userMenu');
  if (!menu) {
    menu = document.createElement('div');
    menu.id = 'userMenu';
    menu.className = 'user-menu hidden';
    document.body.appendChild(menu);
  }
  if (!loggedIn) { menu.classList.add('hidden'); return; }
  const adminLinks = (currentProfile && currentProfile.role === 'admin')
    ? `<a href="admin.html" class="user-menu-item">🛡️ 管理后台</a>` : '';
  menu.innerHTML = `
    <div class="user-menu-head">${escapeHtml((currentProfile && currentProfile.username) || userName(currentUser))}</div>
    <a href="profile.html" class="user-menu-item">👤 个人主页</a>
    <button class="user-menu-item" id="menuRename">✏️ 修改昵称</button>
    ${adminLinks}
    <button class="user-menu-item" id="menuLogout">🚪 退出登录</button>
  `;
  $('menuRename').onclick = () => {
    menu.classList.add('hidden');
    openRenameModal(currentUser.id, (currentProfile && currentProfile.username) || userName(currentUser));
  };
  $('menuLogout').onclick = async () => {
    await signOut(); showToast('已退出登录'); setTimeout(() => location.reload(), 400);
  };
}

function toggleUserMenu() {
  const menu = $('userMenu');
  if (!menu) return;
  menu.classList.toggle('hidden');
  if (!menu.classList.contains('hidden')) {
    const chip = $('userChip');
    if (chip) {
      const r = chip.getBoundingClientRect();
      menu.style.top = (r.bottom + 8) + 'px';
      menu.style.right = Math.max(8, window.innerWidth - r.right) + 'px';
    }
  }
}

/** 初始化演示提示条 */
function initDemoBanner() {
  const banner = $('demoBanner');
  if (banner && IS_DEMO_MODE) banner.classList.remove('hidden');
}

/* ============================================================
 * 二次确认：对带 data-confirm 的按钮在捕获阶段拦截，弹美观确认框
 * ============================================================ */
let _confirmResolve = null;
function showConfirmModal(msg) {
  let mask = $('phConfirmModal');
  if (!mask) {
    mask = document.createElement('div');
    mask.id = 'phConfirmModal';
    mask.className = 'modal-mask hidden';
    mask.innerHTML = `<div class="modal pp-modal-sm">
      <h3>⚠️ 操作二次确认</h3>
      <p id="phConfirmMsg" style="font-size:14px;line-height:1.7;margin:14px 0 20px"></p>
      <div class="form-foot" style="justify-content:flex-end">
        <button class="btn btn-ghost" id="phConfirmCancel">再想想</button>
        <button class="btn btn-primary" id="phConfirmOk">确认执行</button>
      </div>
    </div>`;
    document.body.appendChild(mask);
    $('phConfirmCancel').onclick = () => closeConfirm(false);
    $('phConfirmOk').onclick = () => closeConfirm(true);
    mask.onclick = (e) => { if (e.target === mask) closeConfirm(false); };
  }
  $('phConfirmMsg').textContent = msg || '确定要执行此操作吗？';
  mask.classList.remove('hidden');
  return new Promise(resolve => { _confirmResolve = resolve; });
}
function closeConfirm(ok) {
  const mask = $('phConfirmModal');
  if (mask) mask.classList.add('hidden');
  const fn = _confirmResolve; _confirmResolve = null;
  if (fn) fn(!!ok);
}
function initActionConfirm() {
  if (initActionConfirm._done) return;
  initActionConfirm._done = true;
  document.addEventListener('click', (e) => {
    const btn = e.target.closest && e.target.closest('[data-confirm]');
    if (!btn || btn.dataset.confirmed === '1') return;
    const msg = btn.getAttribute('data-confirm');
    e.preventDefault();
    e.stopImmediatePropagation();
    showConfirmModal(msg).then(ok => {
      if (!ok) return;
      btn.dataset.confirmed = '1';
      try { btn.click(); } finally { setTimeout(() => { delete btn.dataset.confirmed; }, 60); }
    });
  }, true);
}

/** 复制文本到剪贴板（全站通用） */
function copyText(text, okMsg) {
  const done = () => showToast(okMsg || '链接已复制，发给好友即可一起玩 🔗');
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    } else fallbackCopy(text, done);
  } catch (e) { fallbackCopy(text, done); }
}
function fallbackCopy(text, done) {
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); done(); } catch (e) { showToast('复制失败，请手动复制地址栏链接'); }
  document.body.removeChild(ta);
}

/** 页面通用初始化 */
async function initCommon() {
  initActionConfirm();
  initDemoBanner();
  await renderAuthUI();
  document.addEventListener('click', (e) => {
    const menu = $('userMenu');
    if (menu && !menu.classList.contains('hidden') && !menu.contains(e.target) && e.target.id !== 'userChip') {
      menu.classList.add('hidden');
    }
    if (!e.target.closest || !e.target.closest('.nav-dropdown')) {
      document.querySelectorAll('.nav-dropdown.open').forEach(d => d.classList.remove('open'));
    }
  });
}
