/* 登录/注册页逻辑 */

let mode = 'login';

function modeUrl(next) {
  const p = new URLSearchParams(location.search);
  p.set('mode', next);
  return '?' + p.toString();
}
function safeNext() {
  const raw = new URLSearchParams(location.search).get('next');
  if (!raw) return 'index.html';
  try {
    const url = new URL(raw, location.origin);
    return url.origin === location.origin ? (url.pathname + url.search + url.hash) : 'index.html';
  } catch (e) { return 'index.html'; }
}

function setMode(next) {
  mode = next;
  const isLogin = mode === 'login';
  $('tabLogin').classList.toggle('active', isLogin);
  $('tabRegister').classList.toggle('active', !isLogin);
  $('authTitle').textContent = isLogin ? '欢迎回来' : '创建账号';
  $('authSubtitle').textContent = isLogin ? '登录以继续你的脑力之旅' : '加入脑力大世界，开始挑战';
  $('authSubmit').textContent = isLogin ? '登录' : '注册';
  const nameRow = $('nameRow');
  if (nameRow) nameRow.style.display = isLogin ? 'none' : '';
  $('authHint').innerHTML = isLogin
    ? `还没有账号？<a href="${modeUrl('register')}" id="switchLink">免费注册</a>`
    : `已有账号？<a href="${modeUrl('login')}" id="switchLink">去登录</a>`;
  $('authError').classList.add('hidden');
  $('switchLink').addEventListener('click', (e) => {
    e.preventDefault();
    setMode(mode === 'login' ? 'register' : 'login');
    history.replaceState(null, '', modeUrl(mode));
  });
}

function showError(msg) {
  $('authError').textContent = msg;
  $('authError').classList.remove('hidden');
}

(async function init() {
  if (IS_DEMO_MODE) {
    const hint = document.createElement('p');
    hint.style.cssText = 'text-align:center;font-size:12px;color:#92400e;background:#fef3c7;padding:8px 12px;border-radius:8px;margin-top:16px;';
    hint.textContent = '演示模式：任意邮箱 + 6 位以上密码即可登录体验';
    document.querySelector('.auth-card').appendChild(hint);
  }

  const params = new URLSearchParams(location.search);
  setMode(params.get('mode') === 'register' ? 'register' : 'login');
  $('tabLogin').addEventListener('click', () => { setMode('login'); history.replaceState(null, '', modeUrl('login')); });
  $('tabRegister').addEventListener('click', () => { setMode('register'); history.replaceState(null, '', modeUrl('register')); });

  $('authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('email').value.trim();
    const password = $('password').value;
    const btn = $('authSubmit');
    btn.disabled = true; btn.textContent = '请稍候…';
    $('authError').classList.add('hidden');
    try {
      if (mode === 'register') {
        const name = ($('displayName') && $('displayName').value.trim()) || '';
        if (!name) { showError('请输入名字（排行榜显示，不使用邮箱号）'); btn.disabled = false; btn.textContent = '注册'; return; }
        await signUp(email, password, name);
        showToast('注册成功！');
      } else { await signIn(email, password); showToast('登录成功！'); }
      setTimeout(() => { location.href = safeNext(); }, 500);
    } catch (err) {
      let msg = err.message || '操作失败';
      if (msg.includes('Invalid login credentials')) msg = '邮箱或密码不正确';
      else if (msg.includes('User already registered')) msg = '该邮箱已注册，请直接登录';
      else if (msg.includes('Password should be at least')) msg = '密码至少需要 6 位';
      showError(msg);
      btn.disabled = false; btn.textContent = mode === 'login' ? '登录' : '注册';
    }
  });
})();
