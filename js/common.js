/* ============================================================
 * 公共逻辑：认证状态、导航、toast、演示提示
 * 所有页面共用
 * ============================================================ */

const $ = (id) => document.getElementById(id);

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

/** 渲染顶部登录状态（各页面调用） */
async function renderAuthUI() {
  const user = await getSession();
  const loggedIn = !!user;
  const set = (id, show) => { const el = $(id); if (el) el.classList.toggle('hidden', !show); };
  set('loginLink', !loggedIn);
  set('registerLink', !loggedIn);
  set('logoutBtn', loggedIn);
  set('userChip', loggedIn);
  if (loggedIn) {
    const chip = $('userChip');
    if (chip) chip.textContent = '👋 ' + userName(user);
  }
  const logoutBtn = $('logoutBtn');
  if (logoutBtn) {
    logoutBtn.onclick = async () => {
      await signOut();
      showToast('已退出登录');
      setTimeout(() => location.reload(), 400);
    };
  }
  return user;
}

/** 初始化演示提示条 */
function initDemoBanner() {
  const banner = $('demoBanner');
  if (banner && IS_DEMO_MODE) banner.classList.remove('hidden');
}

/** 页面通用初始化 */
async function initCommon() {
  initDemoBanner();
  await renderAuthUI();
}
