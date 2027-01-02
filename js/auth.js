/* 登录 / 注册 / 游客 / 转正 页逻辑 */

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
  const isLogin = mode === 'login', isRegister = mode === 'register';
  const isGuest = mode === 'guest', isConvert = mode === 'convert';
  $('tabLogin').classList.toggle('active', isLogin);
  $('tabRegister').classList.toggle('active', isRegister);
  $('tabGuest').classList.toggle('active', isGuest);
  $('authTabs').classList.toggle('hidden', isConvert);
  $('authTitle').textContent = isLogin ? '欢迎回来' : isRegister ? '创建账号'
    : isGuest ? '游客体验' : '转正为正式账号';
  $('authSubtitle').textContent = isLogin ? '登录以继续你的脑力之旅'
    : isRegister ? '加入脑力大世界，开始挑战'
    : isGuest ? '输入名字即可生成游客代码，无需邮箱、无需邮件，打开就能玩'
    : '绑定邮箱与密码后可参与全服排行（可选，不影响游客游玩）';
  $('authSubmit').textContent = isLogin ? '登录' : isRegister ? '注册'
    : isGuest ? '生成游客代码' : '转正并保存';

  const show = (id, on) => { const el = $(id); if (el) el.style.display = on ? '' : 'none'; };
  show('nameRow', isRegister || isGuest);
  show('guestCodeRow', isGuest);
  show('emailRow', !isGuest);
  show('passwordRow', !isGuest);
  $('email').required = !isGuest;
  $('password').required = !isGuest;
  $('password').autocomplete = isConvert ? 'new-password' : 'current-password';

  const hints = {
    login: `还没有账号？<a href="${modeUrl('register')}" id="switchLink">免费注册</a> · <a href="${modeUrl('guest')}">游客体验</a>`,
    register: `已有账号？<a href="${modeUrl('login')}" id="switchLink">去登录</a>`,
    guest: `免注册、免邮件，输入名字即可游玩 · <a href="${modeUrl('convert')}" id="convertLink">转正为正式账号（可选）</a>`,
    convert: `<a href="${modeUrl('guest')}">返回游客登录</a>`,
  };
  $('authHint').innerHTML = hints[mode];
  $('authError').classList.add('hidden');
  const link = $('switchLink');
  if (link) link.addEventListener('click', (e) => {
    e.preventDefault();
    setMode(mode === 'login' ? 'register' : 'login');
    history.replaceState(null, '', modeUrl(mode));
  });
}

function showError(msg) {
  $('authError').textContent = msg;
  $('authError').classList.remove('hidden');
}
function translateError(err) {
  const msg = (err && err.message) || '操作失败';
  if (msg === 'EMAIL_CONFIRM_REQUIRED') return '转正需要邮箱确认，但内置邮件额度受限。请在 Supabase 控制台 → Authentication → Providers → Email 关闭「Confirm email」后重试；不转正也完全可以继续游玩。';
  if (msg.toLowerCase().includes('email rate limit exceeded') || msg.toLowerCase().includes('over_email_send_rate_limit'))
    return '邮件发送额度已用完：Supabase 内置邮件服务每小时仅约 2 封。请在 Supabase 控制台 → Authentication → Providers → Email 关闭「Confirm email」（注册后直接登录、不再发信），或配置自定义 SMTP 提高额度。';
  if (msg.includes('Email address not authorized')) return '内置邮件服务只发给项目团队成员邮箱。请关闭「Confirm email」，或配置自定义 SMTP。';
  if (msg.includes('Invalid login credentials')) return '邮箱或密码不正确';
  if (msg.includes('User already registered')) return '该邮箱已注册，请直接登录';
  if (msg.includes('Password should be at least')) return '密码至少需要 6 位';
  if (msg.includes('Email not confirmed')) return '邮箱未确认，请在 Supabase 控制台关闭「Confirm email」';
  return msg;
}
function showGuestResult(code) {
  $('authTabs').classList.add('hidden');
  $('authForm').classList.add('hidden');
  $('authHint').classList.add('hidden');
  $('guestResultCode').textContent = code;
  $('guestResult').classList.remove('hidden');
  $('guestCopy').onclick = () => copyText(code, '游客代码已复制');
  $('guestContinue').onclick = () => { location.href = safeNext(); };
}

(async function init() {
  if (IS_DEMO_MODE) {
    const hint = document.createElement('p');
    hint.style.cssText = 'text-align:center;font-size:12px;color:#92400e;background:#fef3c7;padding:8px 12px;border-radius:8px;margin-top:16px;';
    hint.textContent = '演示模式：任意邮箱 + 6 位以上密码即可登录体验';
    document.querySelector('.auth-card').appendChild(hint);
  }

  const params = new URLSearchParams(location.search);
  const initial = params.get('mode');
  setMode(['login', 'register', 'guest', 'convert'].includes(initial) ? initial : 'login');
  $('tabLogin').addEventListener('click', () => { setMode('login'); history.replaceState(null, '', modeUrl('login')); });
  $('tabRegister').addEventListener('click', () => { setMode('register'); history.replaceState(null, '', modeUrl('register')); });
  $('tabGuest').addEventListener('click', () => { setMode('guest'); history.replaceState(null, '', modeUrl('guest')); });

  if (mode === 'convert') {
    try {
      const u = (await getSession()) || getLocalGuest();
      if (!u) { showError('请先以游客身份游玩，再转正'); setMode('guest'); }
      else if (!isGuestUser(u)) showError('当前账号已是正式账号，无需转正');
    } catch (e) { showError('无法读取当前账号，请重新登录'); }
  }

  $('authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('email').value.trim();
    const password = $('password').value;
    const btn = $('authSubmit');
    btn.disabled = true; btn.textContent = '请稍候…';
    $('authError').classList.add('hidden');
    const resetBtn = () => {
      btn.disabled = false;
      btn.textContent = mode === 'login' ? '登录' : mode === 'register' ? '注册'
        : mode === 'guest' ? '生成游客代码' : '转正并保存';
    };
    try {
      if (mode !== 'guest' && (!email || password.length < 6)) {
        showError('请输入邮箱，且密码至少 6 位'); resetBtn(); return;
      }
      if (mode === 'register') {
        const name = ($('displayName') && $('displayName').value.trim()) || '';
        if (!name) { showError('请输入名字（排行榜显示，不使用邮箱号）'); resetBtn(); return; }
        await signUp(email, password, name);
        showToast('注册成功！');
      } else if (mode === 'convert') {
        await convertGuestAccount(email, password);
        showToast('已转正，成绩已保留！');
      } else if (mode === 'guest') {
        const code = $('guestCodeInput').value.trim();
        if (code) {
          const r = await guestSignInWithCode(code);
          showToast('欢迎回来，' + userName(r.user));
          setTimeout(() => { location.href = safeNext(); }, 400);
          return;
        }
        const name = $('displayName').value.trim();
        if (!name) { showError('请输入名字'); resetBtn(); return; }
        const r = await guestSignUp(name);
        showGuestResult(r.code);
        resetBtn();
        return;
      } else { await signIn(email, password); showToast('登录成功！'); }
      setTimeout(() => { location.href = safeNext(); }, 500);
    } catch (err) {
      showError(translateError(err));
      resetBtn();
    }
  });
})();
