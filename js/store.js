/* ============================================================
 * 脑力大世界 · 数据层
 * 统一封装 Supabase 与演示模式（localStorage）。
 * 页面逻辑只调用这里的方法，不关心底层是真实数据库还是本地存储。
 * ============================================================ */

const K = {
  USER: 'ph_user',
  PUZZLES: 'ph_puzzles',
  SOLVES: 'ph_solves',
  CHALLENGES: 'ph_challenges',
  ATTEMPTS: 'ph_attempts',
  TEAMS: 'ph_teams',
  MEMBERS: 'ph_members',
  POINTS: 'ph_points',
  SESSIONS: 'ph_sessions',
  SCORES: 'ph_scores',
  PROFILES: 'ph_profiles',
  LIGHTUP: 'ph_lightup',
  LIGHTUP_ATTEMPTS: 'ph_lightup_attempts',
  HIDDEN_TEAMS: 'ph_hidden_teams',
};

/* ---------- 本地存储工具 ---------- */
function lsGet(key, fallback) {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; }
  catch (e) { return fallback; }
}
function lsSet(key, value) { localStorage.setItem(key, JSON.stringify(value)); }

/* ---------- 演示模式种子数据 ---------- */
function seedDemo() {
  if (!localStorage.getItem(K.PUZZLES)) {
    const t = Date.now();
    lsSet(K.PUZZLES, [
      { id: 'p1', creator_id: 'demo-a', author: '小明', title: '越洗越脏的东西？', category: '脑筋急转弯', difficulty: 'easy', content: '什么东西越洗越脏，不洗反而能用？', image_url: '', answer: '水', created_at: new Date(t - 3600e3).toISOString() },
      { id: 'p2', creator_id: 'demo-b', author: 'Ada', title: '数列推理', category: '数字', difficulty: 'medium', content: '1, 1, 2, 3, 5, 8, ?  下一个数字是什么？', image_url: '', answer: '13', created_at: new Date(t - 7200e3).toISOString() },
      { id: 'p3', creator_id: 'demo-c', author: '小华', title: '看图猜成语', category: '图形', difficulty: 'hard', content: '一个人站在木头旁，旁边有把斧头。（提示：四个字，形容做事效率低）', image_url: '', answer: '缘木求鱼', created_at: new Date(t - 86400e3).toISOString() },
    ]);
  }
  if (!localStorage.getItem(K.SOLVES)) lsSet(K.SOLVES, []);
  if (!localStorage.getItem(K.CHALLENGES)) {
    lsSet(K.CHALLENGES, [
      { id: 'c1', title: '经典逻辑题', description: '考验你的推理', content: '有三个开关对应隔壁房间三盏灯，你只能进房间一次。如何确定每个开关对应哪盏灯？', options: ['先开一个灯等几分钟再关，开另一个，进房间摸灯泡温度', '随便开两个', '开一个就进房间'], answer: '先开一个灯等几分钟再关，开另一个，进房间摸灯泡温度', difficulty: 'medium', points: 20, category: '逻辑', created_by: 'demo-admin' },
      { id: 'c2', title: '数列挑战', description: '找出规律', content: '2, 6, 12, 20, 30, ?  下一个数字是？', options: ['40', '42', '36', '44'], answer: '42', difficulty: 'easy', points: 10, category: '数学', created_by: 'demo-admin' },
      { id: 'c3', title: '烧脑悖论', description: '一句话的长度', content: '「这句话是假的。」这句话是真的还是假的？', options: ['真', '假', '既真又假', '无法判定'], answer: '无法判定', difficulty: 'hard', points: 30, category: '逻辑', created_by: 'demo-admin' },
      { id: 'c4', title: '概率直觉', description: '别凭感觉', content: '抛硬币连续 5 次正面，第 6 次出现反面的概率是？', options: ['大于 50%', '小于 50%', '正好 50%'], answer: '正好 50%', difficulty: 'easy', points: 10, category: '数学', created_by: 'demo-admin' },
      { id: 'c5', title: '字母推理', description: '找出下一个', content: 'A, C, F, J, O, ?  下一个字母是？', options: ['U', 'T', 'V', 'S'], answer: 'U', difficulty: 'medium', points: 20, category: '语言', created_by: 'demo-admin' },
      { id: 'c6', title: '三个开关与三盏灯', description: '经典逻辑推理', content: '房间外有三个开关对应房间内三盏灯，只能进房间一次。如何确定每个开关对应哪盏灯？', options: ['先开一个等5分钟再关，开第二个，进房间：亮的是第二个，不亮但热的是第一个，不亮且冷的是第三个', '开两个开关进房间看哪两盏亮', '随便开一个进房间看'], answer: '先开一个等5分钟再关，开第二个，进房间：亮的是第二个，不亮但热的是第一个，不亮且冷的是第三个', difficulty: 'medium', points: 20, category: '逻辑', created_by: 'demo-admin' },
      { id: 'c7', title: '狼羊菜过河', description: '经典渡河问题', content: '农夫要带狼、羊、白菜过河，船一次只能带一样。农夫不在时狼会吃羊、羊会吃白菜。怎样安排才能全部安全过河？', options: ['先带羊过河空手回，带狼过河把羊带回，带白菜过河空手回，最后带羊过河', '先带狼过河，再带羊过河', '先带白菜过河，再带羊过河'], answer: '先带羊过河空手回，带狼过河把羊带回，带白菜过河空手回，最后带羊过河', difficulty: 'hard', points: 30, category: '逻辑', created_by: 'demo-admin' },
      { id: 'c8', title: '三门问题', description: '反直觉的概率', content: '三扇门后一扇是汽车、两扇是山羊。你选一扇后，主持人打开另一扇有山羊的门，问你要不要换？换门后中奖概率是？', options: ['换门 2/3，不换 1/3', '换不换都是 1/2', '换门 1/2', '不换更高'], answer: '换门 2/3，不换 1/3', difficulty: 'hard', points: 30, category: '数学', created_by: 'demo-admin' },
      { id: 'c9', title: '生日悖论', description: '概率没有直觉', content: '一个房间里至少有多少人，就有超过 50% 的概率至少两人生日相同？（忽略闰年）', options: ['23 人', '183 人', '365 人', '12 人'], answer: '23 人', difficulty: 'medium', points: 20, category: '数学', created_by: 'demo-admin' },
      { id: 'c10', title: '天平找假币', description: '最少称量', content: '有 9 枚外观相同的硬币，其中 1 枚是假的且比真币轻。用天平最少称几次能保证找出假币？', options: ['2 次', '1 次', '3 次', '4 次'], answer: '2 次', difficulty: 'medium', points: 20, category: '逻辑', created_by: 'demo-admin' },
      { id: 'c11', title: '锯木棍', description: '别被直觉骗了', content: '把一根木棍锯成 5 段，每锯一次需要 2 分钟，一共需要多少分钟？', options: ['8 分钟', '10 分钟', '5 分钟', '6 分钟'], answer: '8 分钟', difficulty: 'easy', points: 10, category: '数学', created_by: 'demo-admin' },
      { id: 'c12', title: '蜗牛爬井', description: '最后一天不掉下来', content: '一口井深 10 米，蜗牛白天向上爬 3 米，晚上滑下 2 米。它几天能爬出井口？', options: ['8 天', '10 天', '7 天', '9 天'], answer: '8 天', difficulty: 'medium', points: 20, category: '数学', created_by: 'demo-admin' },
    ]);
  }
  if (!localStorage.getItem(K.ATTEMPTS)) lsSet(K.ATTEMPTS, []);
  if (!localStorage.getItem(K.TEAMS)) lsSet(K.TEAMS, []);
  if (!localStorage.getItem(K.MEMBERS)) lsSet(K.MEMBERS, []);
  if (!localStorage.getItem(K.POINTS)) lsSet(K.POINTS, []);
  if (!localStorage.getItem(K.SESSIONS)) lsSet(K.SESSIONS, []);
  if (!localStorage.getItem(K.SCORES)) lsSet(K.SCORES, []);
}

/* ============================================================
 * 认证
 * ============================================================ */
async function getSession() {
  if (IS_DEMO_MODE) return lsGet(K.USER, null);
  const { data } = await supabaseClient.auth.getSession();
  return data.session ? data.session.user : null;
}

async function signIn(email, password) {
  if (IS_DEMO_MODE) {
    if (!email || password.length < 6) throw new Error('请输入邮箱，且密码至少 6 位');
    const user = { id: 'demo-' + email, email, name: '玩家' };
    lsSet(K.USER, user); return user;
  }
  const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
  if (error) throw error; return data.user;
}

async function signUp(email, password, name) {
  const display = String(name || '').trim() || '玩家';
  if (IS_DEMO_MODE) {
    const user = { id: 'demo-' + email, email, name: display };
    lsSet(K.USER, user); return user;
  }
  const { data, error } = await supabaseClient.auth.signUp({
    email, password, options: { data: { name: display, username: display } },
  });
  if (error) throw error; return data.user;
}

async function signOut() {
  if (IS_DEMO_MODE) { localStorage.removeItem(K.USER); return; }
  await supabaseClient.auth.signOut();
}

function userName(user) {
  if (!user) return '匿名';
  return user.name || (user.user_metadata && user.user_metadata.name) || (user.user_metadata && user.user_metadata.username) || '玩家';
}

/* ============================================================
 * 游客渠道：输入名字 -> 生成 8 位游客代码 -> 纯本机身份
 *   不调用任何 Supabase Auth 发信接口，因此无需邮箱、无需确认邮件、
 *   也不受 email rate limit 影响；游客代码可用来回到原身份。
 * ============================================================ */
const GUEST_DOMAIN = 'puzzle-hub.local';
const GUEST_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LOCAL_GUEST_KEY = 'ph_local_guest';

function guestCodeOf(user) {
  if (!user) return '';
  const md = user.user_metadata || {};
  if (md.guest_code) return String(md.guest_code).toUpperCase();
  if (user.email && user.email.endsWith('@' + GUEST_DOMAIN)) {
    return String(user.email.split('@')[0]).replace(/^guest-/i, '').toUpperCase();
  }
  return '';
}
function isGuestUser(user) {
  return !!(user && (user.is_local_guest
    || (user.email && String(user.email).endsWith('@' + GUEST_DOMAIN))));
}
/* ---------- 本机游客：完全离线，零邮件 ---------- */
function getLocalGuest() {
  try {
    const g = JSON.parse(localStorage.getItem(LOCAL_GUEST_KEY) || 'null');
    if (g && g.code && g.is_local_guest) return g;
  } catch (e) {}
  return null;
}
function saveLocalGuest(g) {
  try { localStorage.setItem(LOCAL_GUEST_KEY, JSON.stringify(g)); } catch (e) {}
  try { localStorage.setItem('ph_guest_' + g.code, JSON.stringify(g)); } catch (e) {}
  return g;
}
function makeLocalGuest(name, code) {
  const display = String(name || '').trim().slice(0, 20) || '游客';
  const c = String(code || newGuestCode()).toUpperCase();
  return {
    id: 'local-guest-' + c, code: c, name: display, is_local_guest: true,
    user_metadata: { name: display, username: display, guest_code: c },
  };
}
function createLocalGuest(name) { return saveLocalGuest(makeLocalGuest(name)); }
function setLocalGuestName(name) {
  const g = getLocalGuest();
  if (!g) return null;
  return saveLocalGuest(makeLocalGuest(name, g.code));
}
function findLocalGuest(code) {
  const c = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (c.length !== 8) return null;
  try {
    const g = JSON.parse(localStorage.getItem('ph_guest_' + c) || 'null');
    return g && g.code === c ? g : null;
  } catch (e) { return null; }
}
function newGuestCode() {
  let code = '', bytes = new Uint8Array(8);
  if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < 8; i++) bytes[i] = Math.floor(Math.random() * 256);
  for (let i = 0; i < 8; i++) code += GUEST_CHARS[bytes[i] % GUEST_CHARS.length];
  return code;
}
function guestHash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36).toUpperCase().padStart(7, '0');
}
function guestEmail(code) { return 'guest-' + code.toLowerCase() + '@' + GUEST_DOMAIN; }
function guestPassword(code) { return 'Gz9!' + code + guestHash('BAC-' + code); }

/** 用已有游客代码回到原游客身份（本机查找，不发任何邮件） */
async function guestSignInWithCode(code) {
  const c = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (c.length !== 8) throw new Error('游客代码是 8 位字母或数字');
  const local = findLocalGuest(c);
  if (local) {
    saveLocalGuest(local);
    if (IS_DEMO_MODE) lsSet(K.USER, local);
    return { user: local, code: c };
  }
  // 兼容早期"云端隐藏游客账号"（若当时已成功创建）
  if (!IS_DEMO_MODE && typeof supabaseClient !== 'undefined' && supabaseClient) {
    try {
      const { data, error } = await supabaseClient.auth.signInWithPassword({
        email: guestEmail(c), password: guestPassword(c),
      });
      if (!error) return { user: data.user, code: c };
    } catch (e) {}
  }
  throw new Error('本机找不到这个游客代码，请确认代码或直接生成新游客代码');
}

/** 输入名字，生成新游客代码（纯本机，零邮件） */
async function guestSignUp(name) {
  const g = createLocalGuest(name);
  if (IS_DEMO_MODE) lsSet(K.USER, g);
  return { user: g, code: g.code };
}

/** 游客转正（可选）：旧云端游客保持 uid；本机游客则新建正式账号 */
async function convertGuestAccount(email, password) {
  const mail = String(email || '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) throw new Error('请输入有效邮箱');
  if (String(password || '').length < 6) throw new Error('密码至少 6 位');
  if (IS_DEMO_MODE) {
    const user = lsGet(K.USER, null) || getLocalGuest();
    if (!user) throw new Error('请先以游客身份游玩');
    user.email = mail; delete user.is_local_guest;
    lsSet(K.USER, user);
    return user;
  }
  const sessionUser = await getSession();
  if (sessionUser && isGuestUser(sessionUser)) {
    const { data, error } = await supabaseClient.auth.updateUser({ email: mail, password });
    if (error) throw error;
    return data.user;
  }
  const g = getLocalGuest();
  if (!g) throw new Error('当前不是游客账号');
  const { data, error } = await supabaseClient.auth.signUp({
    email: mail, password,
    options: { data: { name: g.name, username: g.name } },
  });
  if (error) throw error;
  let user = data.user;
  if (!data.session) {
    const { data: signed, error: signErr } = await supabaseClient.auth.signInWithPassword({ email: mail, password });
    if (signErr) {
      if (/confirm|Email not confirmed/i.test(signErr.message)) throw new Error('EMAIL_CONFIRM_REQUIRED');
      throw signErr;
    }
    user = signed.user;
  }
  try { localStorage.removeItem(LOCAL_GUEST_KEY); } catch (e) {}
  return user;
}

/* ============================================================
 * 统计（首页）
 * ============================================================ */
async function getStats() {
  if (IS_DEMO_MODE) {
    seedDemo();
    return {
      puzzles: lsGet(K.PUZZLES, []).length,
      challenges: lsGet(K.CHALLENGES, []).length,
      teams: lsGet(K.TEAMS, []).length,
      players: new Set([
        ...lsGet(K.PUZZLES, []).map(p => p.creator_id),
        ...lsGet(K.SOLVES, []).map(s => s.user_id),
        lsGet(K.USER, null) ? lsGet(K.USER).id : null,
      ].filter(Boolean)).size,
    };
  }
  const [p, c, t] = await Promise.all([
    supabaseClient.from('puzzles').select('id', { count: 'exact', head: true }),
    supabaseClient.from('challenges').select('id', { count: 'exact', head: true }),
    supabaseClient.from('teams').select('id', { count: 'exact', head: true }),
  ]);
  return { puzzles: p.count || 0, challenges: c.count || 0, teams: t.count || 0, players: '—' };
}

/* ============================================================
 * 解谜模块
 * ============================================================ */
async function fetchPuzzles() {
  if (IS_DEMO_MODE) {
    seedDemo();
    return lsGet(K.PUZZLES, []).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }
  // 不查询 answer 列，防止前端拿到答案
  let { data, error } = await supabaseClient
    .from('puzzles')
    .select('id, creator_id, title, description, content, image_url, html_code, difficulty, category, created_at')
    .order('created_at', { ascending: false });
  // 兼容尚未执行 upgrade-phase3.sql 的库（缺 html_code 列）
  if (error && error.code === '42703') {
    const fallback = await supabaseClient
      .from('puzzles')
      .select('id, creator_id, title, description, content, image_url, difficulty, category, created_at')
      .order('created_at', { ascending: false });
    data = fallback.data; error = fallback.error;
  }
  if (error) throw error;
  // 补上作者名（从 profiles）
  const ids = [...new Set((data || []).map(p => p.creator_id))];
  const { data: profiles } = await supabaseClient.from('profiles').select('id, username').in('id', ids);
  const nameMap = {}; (profiles || []).forEach(p => nameMap[p.id] = p.username);
  return (data || []).map(p => ({ ...p, author: nameMap[p.creator_id] || '玩家' }));
}

async function addPuzzle(fields, user) {
  if (IS_DEMO_MODE) {
    seedDemo();
    const puzzles = lsGet(K.PUZZLES, []);
    const item = { id: 'p' + Date.now(), creator_id: user.id, author: userName(user), ...fields, created_at: new Date().toISOString() };
    puzzles.unshift(item); lsSet(K.PUZZLES, puzzles); return item;
  }
  const payload = {
    creator_id: user.id, title: fields.title, description: fields.description || '',
    content: fields.content, image_url: fields.image_url || null,
    html_code: fields.html_code || null,
    answer: fields.answer, difficulty: fields.difficulty, category: fields.category,
  };
  let { data, error } = await supabaseClient.from('puzzles').insert(payload).select().single();
  if (error && error.code === '42703') {
    delete payload.html_code;
    const fallback = await supabaseClient.from('puzzles').insert(payload).select().single();
    data = fallback.data; error = fallback.error;
  }
  if (error) throw error; return data;
}

async function deletePuzzle(id) {
  if (IS_DEMO_MODE) {
    let puzzles = lsGet(K.PUZZLES, []).filter(p => p.id !== id);
    lsSet(K.PUZZLES, puzzles);
    lsSet(K.SOLVES, lsGet(K.SOLVES, []).filter(s => s.puzzle_id !== id));
    return;
  }
  const { error } = await supabaseClient.from('puzzles').delete().eq('id', id);
  if (error) throw error;
}

/** 校验答案：演示模式本地比对，真实模式调用数据库函数（前端拿不到答案） */
async function checkAnswer(puzzleId, answer) {
  if (IS_DEMO_MODE) {
    seedDemo();
    const p = lsGet(K.PUZZLES, []).find(x => x.id === puzzleId);
    if (!p) return false;
    return String(p.answer).trim().toLowerCase() === String(answer).trim().toLowerCase();
  }
  const { data, error } = await supabaseClient.rpc('check_puzzle_answer', { p_id: puzzleId, p_answer: answer });
  if (error) throw error; return data === true;
}

/** 记录解题：返回累计尝试次数与是否已解开 */
async function recordSolve(puzzleId, userId, solved) {
  if (IS_DEMO_MODE) {
    seedDemo();
    const solves = lsGet(K.SOLVES, []);
    let s = solves.find(x => x.puzzle_id === puzzleId && x.user_id === userId);
    if (!s) { s = { id: 's' + Date.now(), puzzle_id: puzzleId, user_id: userId, attempts: 0, is_solved: false }; solves.push(s); }
    s.attempts += 1;
    if (solved) { s.is_solved = true; s.solved_at = new Date().toISOString(); }
    lsSet(K.SOLVES, solves);
    return { attempts: s.attempts, is_solved: s.is_solved };
  }
  // 真实模式：先查已有记录，upsert
  const { data: existing } = await supabaseClient.from('puzzle_solves')
    .select('id, attempts').eq('puzzle_id', puzzleId).eq('user_id', userId).maybeSingle();
  if (existing) {
    const patch = { attempts: existing.attempts + 1 };
    if (solved) { patch.is_solved = true; patch.solved_at = new Date().toISOString(); }
    const { data } = await supabaseClient.from('puzzle_solves').update(patch).eq('id', existing.id).select().single();
    return { attempts: data.attempts, is_solved: data.is_solved };
  }
  const { data } = await supabaseClient.from('puzzle_solves').insert({
    puzzle_id: puzzleId, user_id: userId, attempts: 1, is_solved: solved,
    solved_at: solved ? new Date().toISOString() : null,
  }).select().single();
  return { attempts: data.attempts, is_solved: data.is_solved };
}

/** 获取某用户对所有谜题的解题状态 */
async function fetchMySolves(userId) {
  if (!userId) return {};
  if (IS_DEMO_MODE) {
    const solves = lsGet(K.SOLVES, []);
    const map = {};
    solves.filter(s => s.user_id === userId).forEach(s => map[s.puzzle_id] = s);
    return map;
  }
  const { data } = await supabaseClient.from('puzzle_solves').select('*').eq('user_id', userId);
  const map = {}; (data || []).forEach(s => map[s.puzzle_id] = s); return map;
}

/* ============================================================
 * 脑力题目模块
 * ============================================================ */
/** 题目列表（不含答案，防偷看） */
async function fetchChallenges() {
  if (IS_DEMO_MODE) {
    seedDemo();
    return lsGet(K.CHALLENGES, []).slice();
  }
  const { data, error } = await supabaseClient
    .from('challenges')
    .select('id, title, description, content, options, difficulty, points, category, created_at')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

/** 校验题目答案（真实模式调用数据库函数，前端拿不到 answer） */
async function checkChallengeAnswer(challengeId, answer) {
  if (IS_DEMO_MODE) {
    seedDemo();
    const c = lsGet(K.CHALLENGES, []).find(x => x.id === challengeId);
    if (!c) return false;
    return String(c.answer).trim().toLowerCase() === String(answer).trim().toLowerCase();
  }
  const { data, error } = await supabaseClient.rpc('check_challenge_answer', { p_id: challengeId, p_answer: answer });
  if (error) throw error;
  return data === true;
}

/** 提交一次答题记录，返回本次得分 */
async function submitAttempt(challengeId, userId, userAnswer, isCorrect, points) {
  const earned = isCorrect ? points : 0;
  if (IS_DEMO_MODE) {
    seedDemo();
    const attempts = lsGet(K.ATTEMPTS, []);
    attempts.push({ id: 'a' + Date.now(), challenge_id: challengeId, user_id: userId, user_answer: userAnswer, is_correct: isCorrect, points_earned: earned, created_at: new Date().toISOString() });
    lsSet(K.ATTEMPTS, attempts);
    // 演示模式维护一个本地排行榜用户档案
    const demoNames = lsGet('ph_demo_names', {});
    demoNames[userId] = demoNames[userId] || userName({ id: userId });
    lsSet('ph_demo_names', demoNames);
    return earned;
  }
  const { error } = await supabaseClient.from('challenge_attempts').insert({
    challenge_id: challengeId, user_id: userId, user_answer: userAnswer,
    is_correct: isCorrect, points_earned: earned,
  });
  if (error) throw error;
  return earned;
}

/** 我答过的题目状态（是否答对、得过分） */
async function fetchMyAttempts(userId) {
  if (!userId) return {};
  if (IS_DEMO_MODE) {
    const attempts = lsGet(K.ATTEMPTS, []);
    const map = {};
    attempts.filter(a => a.user_id === userId).forEach(a => {
      const cur = map[a.challenge_id] || { solved: false, earned: 0, attempts: 0 };
      cur.attempts += 1;
      if (a.is_correct) { cur.solved = true; cur.earned = Math.max(cur.earned, a.points_earned); }
      map[a.challenge_id] = cur;
    });
    return map;
  }
  const { data } = await supabaseClient.from('challenge_attempts').select('*').eq('user_id', userId);
  const map = {};
  (data || []).forEach(a => {
    const cur = map[a.challenge_id] || { solved: false, earned: 0, attempts: 0 };
    cur.attempts += 1;
    if (a.is_correct) { cur.solved = true; cur.earned = Math.max(cur.earned, a.points_earned); }
    map[a.challenge_id] = cur;
  });
  return map;
}

/** 排行榜 */
async function fetchLeaderboard() {
  if (IS_DEMO_MODE) {
    seedDemo();
    const attempts = lsGet(K.ATTEMPTS, []);
    const names = lsGet('ph_demo_names', {});
    const me = lsGet(K.USER, null);
    const map = {};
    // 种子排行榜（让演示模式也有内容）
    const seeds = [
      { user_id: 'seed-1', username: '脑力王者', total_points: 120, solved_count: 6 },
      { user_id: 'seed-2', username: '逻辑小天才', total_points: 90, solved_count: 5 },
      { user_id: 'seed-3', username: '阿基米德', total_points: 60, solved_count: 4 },
    ];
    seeds.forEach(s => map[s.user_id] = { ...s });
    attempts.forEach(a => {
      const row = map[a.user_id] || { user_id: a.user_id, username: names[a.user_id] || (a.user_id === (me && me.id) ? userName(me) : '玩家'), total_points: 0, solved_count: 0 };
      row.total_points += a.points_earned || 0;
      if (a.is_correct) row.solved_count += 1;
      row.username = names[a.user_id] || row.username;
      map[a.user_id] = row;
    });
    return Object.values(map).sort((a, b) => b.total_points - a.total_points || b.solved_count - a.solved_count);
  }
  const { data, error } = await supabaseClient.from('leaderboard').select('*').limit(50);
  if (error) throw error;
  return data || [];
}

/* ============================================================
 * 第二阶段：用户角色 / 昵称 / 管理 / 点灯游戏
 * ============================================================ */

/** 获取当前用户资料（含 role、is_banned） */
async function getMyProfile() {
  const user = await getSession();
  if (!user) return null;
  if (IS_DEMO_MODE) {
    seedDemo();
    const profiles = lsGet(K.PROFILES, {});
    if (!profiles[user.id]) profiles[user.id] = { id: user.id, username: userName(user), role: Object.keys(profiles).length === 0 ? 'admin' : 'member', is_banned: false };
    lsSet(K.PROFILES, profiles);
    return profiles[user.id];
  }
  const cacheKey = 'ph_profile_' + user.id;
  const { data } = await supabaseClient.from('profiles').select('id, username, role, is_banned, bio, created_at').eq('id', user.id).maybeSingle();
  if (data) {
    try { localStorage.setItem(cacheKey, JSON.stringify(data)); } catch (e) {}
    return data;
  }
  // 网络抖动或 RLS 暂时不可读时，回退到本地缓存，避免右上角昵称丢失
  try { return JSON.parse(localStorage.getItem(cacheKey) || 'null'); } catch (e) { return null; }
}

/** 是否管理员 */
async function isAdmin() {
  const p = await getMyProfile();
  return !!(p && p.role === 'admin');
}

/** 修改昵称（自己 或 管理员改他人） */
async function updateUsername(userId, newName) {
  newName = String(newName || '').trim();
  if (!newName) throw new Error('昵称不能为空');
  if (newName.length > 20) throw new Error('昵称最多 20 个字');
  if (IS_DEMO_MODE) {
    seedDemo();
    const profiles = lsGet(K.PROFILES, {});
    profiles[userId] = profiles[userId] || { id: userId, role: 'member', is_banned: false };
    profiles[userId].username = newName;
    lsSet(K.PROFILES, profiles);
    // 同步当前用户对象
    const me = lsGet(K.USER, null);
    if (me && me.id === userId) { me.name = newName; lsSet(K.USER, me); }
    return newName;
  }
  const { error } = await supabaseClient.from('profiles').update({ username: newName }).eq('id', userId);
  if (error) throw error;
  // 同步本地缓存与 Auth 用户元数据，保证右上角昵称立即刷新
  try { localStorage.setItem('ph_profile_' + userId, JSON.stringify({ id: userId, username: newName })); } catch (e) {}
  try {
    const me = await getSession();
    if (me && me.id === userId && supabaseClient.auth.updateUser) {
      await supabaseClient.auth.updateUser({ data: { username: newName } }).catch(() => {});
    }
  } catch (e) {}
  return newName;
}

/* ---------- 点灯游戏 ---------- */
/** 合并本地海量题库（与数据库按编号去重，未执行 mass SQL 时也能立即游玩） */
function mergeLocalLightupBank(list) {
  const bank = (typeof window !== 'undefined' && window.LIGHTUP_BANK) || [];
  const nums = new Set((list || []).map(x => x.number));
  const extra = bank.filter(x => !nums.has(x.number));
  return (list || []).concat(extra);
}

/** 点灯题目列表（演示模式含种子题 + 海量题库） */
async function fetchLightupPuzzles() {
  if (IS_DEMO_MODE) {
    seedDemo();
    if (!localStorage.getItem(K.LIGHTUP)) {
      lsSet(K.LIGHTUP, [
        { id: 'l1', number: 1, title: '点灯入门 ①', description: '先点亮所有白格，灯泡之间不能互相照到。', difficulty: 'easy', size: 5, points: 10, grid: [['w','w','w','w',{n:2}],['w','w','w','w','w'],['b','w','b','w','w'],['b','w','w','w','b'],[{n:1},'w','w','w','w']] },
        { id: 'l2', number: 2, title: '点灯入门 ②', description: '注意数字黑格周围的灯泡数量。', difficulty: 'easy', size: 5, points: 10, grid: [[{n:0},{n:1},{n:1},'w','w'],['w','w','w','w','w'],['b','w','w','w','w'],['b','w',{n:0},'w','w'],['w','w','w','w','w']] },
        { id: 'l3', number: 3, title: '点灯入门 ③', description: '结合数字推理，找到唯一解。', difficulty: 'easy', size: 5, points: 10, grid: [['b','w','w',{n:1},'w'],['w','w','w','w','w'],['w',{n:0},'w','w',{n:3}],['w','w','w','w','w'],['w','w','w','w','w']] },
        { id: 'l4', number: 4, title: '数字挑战 ④', description: '更大的棋盘，数字约束更多。', difficulty: 'medium', size: 6, points: 20, grid: [['w','w','w','w','w','w'],[{n:1},'w','w','w','w',{n:0}],['w',{n:2},{n:1},'w','w','w'],['w','w','w','w','w','b'],['w','w',{n:0},'w','w','b'],['w','w','w','w','w',{n:1}]] },
        { id: 'l5', number: 5, title: '数字挑战 ⑤', description: '综合照亮与数字推理。', difficulty: 'medium', size: 6, points: 20, grid: [[{n:0},{n:0},'w','w',{n:0},{n:0}],['b','w','w','w','w','w'],['w',{n:2},'w','w','w','w'],[{n:2},'w','w','w','w',{n:2}],['w','b','w','w','w','w'],['b','w','w','w','w','w']] },
        { id: 'l6', number: 6, title: '数字挑战 ⑥', description: '留意行列之间的阻挡关系。', difficulty: 'medium', size: 6, points: 20, grid: [['w',{n:2},'w','w',{n:0},'w'],['w','w','w','w','w','w'],['w','w','w','w','w','w'],['w','w','w','b','w','w'],['w',{n:2},'w','w','b','w'],['w','w','w',{n:0},'w','w']] },
        { id: 'l7', number: 7, title: '进阶棋阵 ⑦', description: '高难度：多数字组合推理。', difficulty: 'hard', size: 6, points: 30, grid: [['w','b',{n:1},'w','w','w'],['b','w',{n:1},'w','w','w'],[{n:1},'w','w','w','w','w'],['w','w',{n:1},'w','w','w'],['b','w',{n:0},'w',{n:2},'w'],['w','w','w','w','w',{n:1}]] },
        { id: 'l8', number: 8, title: '进阶棋阵 ⑧', description: '高难度：谨慎放置每一盏灯。', difficulty: 'hard', size: 6, points: 30, grid: [['w',{n:2},'w','w','w','w'],['w','w',{n:1},{n:0},{n:1},{n:1}],['w','w','w','b',{n:1},'w'],['w','w','w',{n:1},'w','w'],['w','w','w','w','w','w'],['w','w','w','w','w','b']] },
        { id: 'l9', number: 9, title: '大师棋阵 ⑨', description: '最高难度：综合运用所有规则。', difficulty: 'hard', size: 6, points: 30, grid: [[{n:0},'w',{n:0},{n:1},'w',{n:1}],['w','w',{n:0},{n:0},'w','b'],['w','w','w',{n:0},'w','w'],[{n:2},'w','w','w','w','w'],[{n:0},{n:2},{n:0},'w','w','w'],['w','w','w','w','w','b']] }
      ]);
    }
    return mergeLocalLightupBank(lsGet(K.LIGHTUP, []));
  }
  let { data, error } = await supabaseClient.from('lightup_puzzles')
    .select('id, title, description, difficulty, grid, size, points, status, number')
    .order('created_at', { ascending: false });
  if (error && /number/.test(error.message || '')) {
    // 兼容尚未执行 upgrade-phase3.sql 的数据库
    const fallback = await supabaseClient.from('lightup_puzzles')
      .select('id, title, description, difficulty, grid, size, points, status')
      .order('created_at', { ascending: false });
    data = fallback.data; error = fallback.error;
  }
  if (error) throw error;
  return mergeLocalLightupBank(data || []);
}

/** 记录点灯通关（增加用时，逐步弃用步数作为成绩） */
async function recordLightupSolve(puzzleId, userId, moves, durationMs) {
  const ms = Math.max(0, Math.round(Number(durationMs) || 0));
  const localUpsert = () => {
    const arr = lsGet(K.LIGHTUP_ATTEMPTS, []);
    let rec = arr.find(x => x.puzzle_id === puzzleId && x.user_id === userId);
    if (!rec) { rec = { puzzle_id: puzzleId, user_id: userId, moves, duration_ms: ms, is_solved: true, solved_at: new Date().toISOString() }; arr.push(rec); }
    else {
      rec.moves = moves;
      if (!rec.duration_ms || ms < rec.duration_ms) rec.duration_ms = ms;
      rec.is_solved = true;
    }
    lsSet(K.LIGHTUP_ATTEMPTS, arr);
    return rec;
  };
  // 本地题库（非 UUID）在真实模式下记入 localStorage，避免外键报错
  if (IS_DEMO_MODE || String(puzzleId).indexOf('lb-') === 0) return localUpsert();

  const { data: existing } = await supabaseClient.from('lightup_attempts')
    .select('id, moves, duration_ms').eq('puzzle_id', puzzleId).eq('user_id', userId).maybeSingle();
  const patch = { is_solved: true, solved_at: new Date().toISOString(), moves: moves };
  if (ms > 0) patch.duration_ms = ms;
  if (existing) {
    let res = await supabaseClient.from('lightup_attempts').update(patch).eq('id', existing.id).select().single();
    if (res.error && patch.duration_ms && /duration_ms/.test(res.error.message || '')) {
      delete patch.duration_ms;
      res = await supabaseClient.from('lightup_attempts').update(patch).eq('id', existing.id).select().single();
    }
    if (res.error) throw res.error;
    return res.data;
  }
  const payload = Object.assign({ puzzle_id: puzzleId, user_id: userId, is_solved: true, solved_at: new Date().toISOString() }, patch);
  let res = await supabaseClient.from('lightup_attempts').insert(payload).select().single();
  if (res.error && payload.duration_ms && /duration_ms/.test(res.error.message || '')) {
    delete payload.duration_ms;
    res = await supabaseClient.from('lightup_attempts').insert(payload).select().single();
  }
  if (res.error) throw res.error;
  return res.data;
}

/** 我的点灯通关记录（真实模式同时合并本地题库进度） */
async function fetchMyLightup(userId) {
  if (!userId) return {};
  const map = {};
  if (IS_DEMO_MODE) {
    const arr = lsGet(K.LIGHTUP_ATTEMPTS, []);
    arr.filter(a => a.user_id === userId).forEach(a => map[a.puzzle_id] = a);
    return map;
  }
  const { data } = await supabaseClient.from('lightup_attempts').select('*').eq('user_id', userId);
  (data || []).forEach(a => map[a.puzzle_id] = a);
  const local = lsGet(K.LIGHTUP_ATTEMPTS, []);
  local.filter(a => a.user_id === userId && String(a.puzzle_id).indexOf('lb-') === 0)
    .forEach(a => { if (!map[a.puzzle_id]) map[a.puzzle_id] = a; });
  return map;
}

/* ---------- 管理员专用 ---------- */
/** 所有用户资料 */
async function fetchAllProfiles() {
  if (IS_DEMO_MODE) {
    seedDemo();
    const profiles = lsGet(K.PROFILES, {});
    const me = lsGet(K.USER, null);
    const list = Object.values(profiles);
    if (!list.length && me) list.push({ id: me.id, username: me.name, role: 'admin', is_banned: false });
    return list;
  }
  const { data, error } = await supabaseClient.from('profiles').select('id, username, role, is_banned, created_at').order('created_at');
  if (error) throw error;
  return data || [];
}

/** 封禁/解封用户 */
async function setBan(userId, banned) {
  if (IS_DEMO_MODE) {
    seedDemo();
    const profiles = lsGet(K.PROFILES, {});
    profiles[userId] = profiles[userId] || { id: userId, role: 'member' };
    profiles[userId].is_banned = banned;
    lsSet(K.PROFILES, profiles); return;
  }
  const { error } = await supabaseClient.from('profiles').update({ is_banned: banned }).eq('id', userId);
  if (error) throw error;
}

/** 删除用户（真实模式：管理员调用数据库函数删除 auth 用户） */
async function deleteUser(userId) {
  if (IS_DEMO_MODE) {
    seedDemo();
    const profiles = lsGet(K.PROFILES, {}); delete profiles[userId]; lsSet(K.PROFILES, profiles); return;
  }
  const { error } = await supabaseClient.rpc('admin_delete_user', { p_user_id: userId });
  if (error) throw error;
}

/** 审核内容：approve / reject */
async function moderateContent(table, id, status) {
  if (IS_DEMO_MODE) {
    const keyMap = { puzzles: K.PUZZLES, challenges: K.CHALLENGES, lightup_puzzles: K.LIGHTUP };
    const key = keyMap[table];
    if (!key) return;
    const arr = lsGet(key, []);
    const item = arr.find(x => x.id === id);
    if (item) { item.status = status; lsSet(key, arr); }
    return;
  }
  const { error } = await supabaseClient.from(table).update({ status }).eq('id', id);
  if (error) throw error;
}

/** 管理员删除任意内容 */
async function adminDeleteContent(table, id) {
  if (IS_DEMO_MODE) {
    const keyMap = { puzzles: K.PUZZLES, challenges: K.CHALLENGES, lightup_puzzles: K.LIGHTUP };
    const key = keyMap[table];
    if (key) lsSet(key, lsGet(key, []).filter(x => x.id !== id));
    return;
  }
  const { error } = await supabaseClient.from(table).delete().eq('id', id);
  if (error) throw error;
}

/** 管理员获取所有内容（含未审核） */
async function adminFetchContent(table) {
  const keyMap = { puzzles: K.PUZZLES, challenges: K.CHALLENGES, lightup_puzzles: K.LIGHTUP, teams: K.TEAMS };
  if (IS_DEMO_MODE) {
    seedDemo();
    const rows = lsGet(keyMap[table], []).slice();
    return table === 'teams' ? rows.map(withTeamMeta) : rows;
  }
  const { data, error } = await supabaseClient.from(table)
    .select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return table === 'teams' ? (data || []).map(withTeamMeta) : (data || []);
}

/* ============================================================
 * 模块三：团队 / 积分榜 / 桌游对局
 * ============================================================ */

/** 批量取昵称映射：{ userId: username } */
async function fetchUserNames(ids) {
  const uniq = [...new Set((ids || []).filter(Boolean))];
  const map = {};
  if (!uniq.length) return map;
  if (IS_DEMO_MODE) {
    const profiles = lsGet(K.PROFILES, {});
    const me = lsGet(K.USER, null);
    uniq.forEach(id => {
      map[id] = (profiles[id] && profiles[id].username) || (me && me.id === id ? userName(me) : '玩家');
    });
    return map;
  }
  const { data } = await supabaseClient.from('profiles').select('id, username').in('id', uniq);
  (data || []).forEach(p => { map[p.id] = p.username; });
  return map;
}

/* ---------- 团队编号与隐藏状态 ---------- */
/** 由团队 id 生成稳定的 6 位编号（数据库未回填时的本地兜底） */
function teamCodeOf(id) {
  const s = String(id || 'TEAM');
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = h >>> 0;
  let out = '';
  for (let i = 0; i < 6; i++) { out += chars[h % chars.length]; h = Math.floor(h / 32) + 7; }
  return out;
}
function hiddenTeamMap() { return lsGet(K.HIDDEN_TEAMS, {}) || {}; }
function setHiddenTeamLocal(id, hidden) {
  const m = hiddenTeamMap();
  if (hidden) m[String(id)] = true; else delete m[String(id)];
  lsSet(K.HIDDEN_TEAMS, m);
}
function withTeamMeta(t) {
  const m = hiddenTeamMap();
  const code = t.team_code || teamCodeOf(t.id);
  const hidden = !!m[String(t.id)] || !!t.is_hidden;
  return { ...t, team_code: code, is_hidden: hidden };
}

/** 团队列表（含成员数、编号与隐藏状态） */
async function fetchTeams() {
  if (IS_DEMO_MODE) {
    seedDemo();
    if (!lsGet(K.TEAMS, []).length) {
      lsSet(K.TEAMS, [
        { id: 't1', name: '脑力俱乐部', description: '每周一起玩桌游，挑战最强大脑', creator_id: 'seed-u1', created_at: new Date(Date.now() - 7 * 86400e3).toISOString() },
        { id: 't2', name: '午休解谜组', description: '午休时间头脑风暴', creator_id: 'seed-u2', created_at: new Date(Date.now() - 3 * 86400e3).toISOString() },
      ]);
      lsSet(K.MEMBERS, [
        { id: 'm1', team_id: 't1', user_id: 'seed-u1', role: 'leader' },
        { id: 'm2', team_id: 't1', user_id: 'seed-u2', role: 'member' },
      ]);
      lsSet(K.POINTS, [
        { id: 'pt1', user_id: 'seed-u1', team_id: 't1', points: 80, reason: '璀璨宝石胜利', created_at: new Date(Date.now() - 2 * 86400e3).toISOString() },
        { id: 'pt2', user_id: 'seed-u2', team_id: 't1', points: 50, reason: '璀璨宝石参与', created_at: new Date(Date.now() - 1 * 86400e3).toISOString() },
      ]);
    }
    const teams = lsGet(K.TEAMS, []);
    const members = lsGet(K.MEMBERS, []);
    return teams.map(t => ({ ...withTeamMeta(t), member_count: members.filter(m => m.team_id === t.id).length }));
  }
  let { data, error } = await supabaseClient.from('teams')
    .select('id, name, description, creator_id, created_at, is_hidden, team_code').order('created_at', { ascending: false });
  if (error && error.code === '42703') {
    const fb = await supabaseClient.from('teams')
      .select('id, name, description, creator_id, created_at').order('created_at', { ascending: false });
    data = fb.data; error = fb.error;
  }
  if (error) throw error;
  const { data: mems } = await supabaseClient.from('team_members').select('team_id, user_id');
  const countMap = {}; (mems || []).forEach(m => { countMap[m.team_id] = (countMap[m.team_id] || 0) + 1; });
  return (data || []).map(t => ({ ...withTeamMeta(t), member_count: countMap[t.id] || 0 }));
}

/** 用 6 位团队编号精确查找团队（可搜到隐藏团队） */
async function fetchTeamByCode(code) {
  const all = await fetchTeams();
  const c = String(code || '').trim().toUpperCase();
  if (!c) return null;
  return all.find(t => (t.team_code || '').toUpperCase() === c) || null;
}

/** 队长切换团队隐藏状态 */
async function setTeamHidden(teamId, hidden, user) {
  hidden = !!hidden;
  setHiddenTeamLocal(teamId, hidden);
  if (IS_DEMO_MODE) return;
  const { error } = await supabaseClient.from('teams').update({ is_hidden: hidden }).eq('id', teamId);
  if (error && error.code !== '42703') throw error;
}

/** 管理员删除团队（含成员/积分/对局关联由外键级联处理） */
async function adminDeleteTeam(teamId) {
  if (IS_DEMO_MODE) {
    lsSet(K.TEAMS, lsGet(K.TEAMS, []).filter(t => t.id !== teamId));
    lsSet(K.MEMBERS, lsGet(K.MEMBERS, []).filter(m => m.team_id !== teamId));
    lsSet(K.POINTS, lsGet(K.POINTS, []).filter(p => p.team_id !== teamId));
    lsSet(K.SESSIONS, lsGet(K.SESSIONS, []).filter(s => s.team_id !== teamId));
    setHiddenTeamLocal(teamId, false);
    return;
  }
  const { error } = await supabaseClient.from('teams').delete().eq('id', teamId);
  if (error) throw error;
  setHiddenTeamLocal(teamId, false);
}

/** 创建团队（创建者自动成为 leader） */
async function createTeam(name, description, user) {
  name = String(name || '').trim();
  if (!name) throw new Error('团队名称不能为空');
  if (name.length > 30) throw new Error('团队名称最多 30 个字');
  if (IS_DEMO_MODE) {
    seedDemo();
    const id = 't' + Date.now();
    const t = { id, name, description: description || '', creator_id: user.id, created_at: new Date().toISOString(), is_hidden: false, team_code: teamCodeOf(id) };
    const teams = lsGet(K.TEAMS, []); teams.unshift(t); lsSet(K.TEAMS, teams);
    const members = lsGet(K.MEMBERS, []);
    members.push({ id: 'm' + Date.now(), team_id: t.id, user_id: user.id, role: 'leader' });
    lsSet(K.MEMBERS, members);
    return t;
  }
  let { data: team, error } = await supabaseClient.from('teams')
    .insert({ name, description: description || '', creator_id: user.id }).select().single();
  if (error && error.code === '42703') {
    const fb = await supabaseClient.from('teams')
      .insert({ name, description: description || '', creator_id: user.id }).select().single();
    team = fb.data; error = fb.error;
  }
  if (error) throw error;
  const { error: e2 } = await supabaseClient.from('team_members')
    .insert({ team_id: team.id, user_id: user.id, role: 'leader' });
  if (e2) throw e2;
  return withTeamMeta(team);
}

/** 加入团队 */
async function joinTeam(teamId, user) {
  if (IS_DEMO_MODE) {
    seedDemo();
    const members = lsGet(K.MEMBERS, []);
    if (members.some(m => m.team_id === teamId && m.user_id === user.id)) return;
    members.push({ id: 'm' + Date.now(), team_id: teamId, user_id: user.id, role: 'member' });
    lsSet(K.MEMBERS, members); return;
  }
  const { error } = await supabaseClient.from('team_members')
    .insert({ team_id: teamId, user_id: user.id, role: 'member' });
  if (error) throw error;
}

/** 退出团队 */
async function leaveTeam(teamId, user) {
  if (IS_DEMO_MODE) {
    const members = lsGet(K.MEMBERS, []).filter(m => !(m.team_id === teamId && m.user_id === user.id));
    lsSet(K.MEMBERS, members); return;
  }
  const { error } = await supabaseClient.from('team_members')
    .delete().eq('team_id', teamId).eq('user_id', user.id);
  if (error) throw error;
}

/** 我加入的团队 */
async function fetchMyTeams(userId) {
  if (!userId) return [];
  if (IS_DEMO_MODE) {
    const members = lsGet(K.MEMBERS, []).filter(m => m.user_id === userId);
    const teams = lsGet(K.TEAMS, []);
    return members.map(m => ({ ...withTeamMeta(teams.find(t => t.id === m.team_id) || {}), role: m.role })).filter(t => t.id);
  }
  const { data } = await supabaseClient.from('team_members').select('team_id, role').eq('user_id', userId);
  if (!data || !data.length) return [];
  const ids = data.map(m => m.team_id);
  let { data: teams, error } = await supabaseClient.from('teams').select('id, name, description, is_hidden, team_code').in('id', ids);
  if (error && error.code === '42703') {
    const fb = await supabaseClient.from('teams').select('id, name, description').in('id', ids);
    teams = fb.data;
  }
  const roleMap = {}; data.forEach(m => roleMap[m.team_id] = m.role);
  return (teams || []).map(t => ({ ...withTeamMeta(t), role: roleMap[t.id] }));
}

/** 团队成员（含昵称） */
async function fetchTeamMembers(teamId) {
  if (IS_DEMO_MODE) {
    const members = lsGet(K.MEMBERS, []).filter(m => m.team_id === teamId);
    const names = await fetchUserNames(members.map(m => m.user_id));
    return members.map(m => ({ ...m, username: names[m.user_id] || '玩家' }));
  }
  const { data, error } = await supabaseClient.from('team_members')
    .select('id, user_id, role, joined_at').eq('team_id', teamId);
  if (error) throw error;
  const names = await fetchUserNames((data || []).map(m => m.user_id));
  return (data || []).map(m => ({ ...m, username: names[m.user_id] || '玩家' }));
}

/** 记录积分事件 */
async function addPointEvent(userId, teamId, points, reason) {
  if (IS_DEMO_MODE) {
    seedDemo();
    const arr = lsGet(K.POINTS, []);
    arr.push({ id: 'pt' + Date.now(), user_id: userId, team_id: teamId || null, points, reason: reason || '', created_at: new Date().toISOString() });
    lsSet(K.POINTS, arr); return;
  }
  const { error } = await supabaseClient.from('point_events').insert({
    user_id: userId, team_id: teamId || null, points, reason: reason || '',
  });
  if (error) throw error;
}

/** 团队积分榜（按成员聚合 point_events） */
async function fetchTeamLeaderboard(teamId) {
  if (IS_DEMO_MODE) {
    seedDemo();
    const events = lsGet(K.POINTS, []).filter(e => e.team_id === teamId);
    const names = await fetchUserNames(events.map(e => e.user_id));
    return aggregatePoints(events, names);
  }
  const { data, error } = await supabaseClient.from('point_events')
    .select('user_id, points, reason, created_at').eq('team_id', teamId);
  if (error) throw error;
  const names = await fetchUserNames((data || []).map(e => e.user_id));
  return aggregatePoints(data || [], names);
}

/** 我的积分明细 */
async function fetchMyPointEvents(userId, teamId) {
  if (!userId) return [];
  if (IS_DEMO_MODE) {
    seedDemo();
    let arr = lsGet(K.POINTS, []).filter(e => e.user_id === userId);
    if (teamId) arr = arr.filter(e => e.team_id === teamId);
    return arr.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }
  let q = supabaseClient.from('point_events').select('id, points, reason, team_id, created_at').eq('user_id', userId);
  if (teamId) q = q.eq('team_id', teamId);
  const { data } = await q.order('created_at', { ascending: false });
  return data || [];
}

/** 聚合积分：{ user_id, username, total, count }[] */
function aggregatePoints(events, names) {
  const map = {};
  events.forEach(e => {
    const row = map[e.user_id] || { user_id: e.user_id, username: names[e.user_id] || '玩家', total: 0, count: 0 };
    row.total += e.points || 0; row.count += 1;
    map[e.user_id] = row;
  });
  return Object.values(map).sort((a, b) => b.total - a.total);
}

/** 保存一局桌游对局 + 真人玩家得分（AI 不作为 user，写入 notes） */
async function saveGameSession(gameName, teamId, user, scores, notes) {
  // scores: [{ user_id, score, rank, is_winner }]，只含真人玩家
  if (IS_DEMO_MODE) {
    const sid = 'gs' + Date.now();
    const session = { id: sid, game_name: gameName, team_id: teamId || null, creator_id: user.id,
      notes: notes || '', played_at: new Date().toISOString(), created_at: new Date().toISOString() };
    const sessions = lsGet(K.SESSIONS, []); sessions.unshift(session); lsSet(K.SESSIONS, sessions);
    const sc = lsGet(K.SCORES, []);
    scores.forEach(s => sc.push({ id: 'sc' + Date.now() + Math.random().toString(36).slice(2, 6), session_id: sid, ...s, created_at: new Date().toISOString() }));
    lsSet(K.SCORES, sc);
    return session;
  }
  const { data: session, error } = await supabaseClient.from('game_sessions').insert({
    game_name: gameName, team_id: teamId || null, creator_id: user.id, notes: notes || '',
  }).select().single();
  if (error) throw error;
  if (scores && scores.length) {
    const { error: e2 } = await supabaseClient.from('game_scores').insert(
      scores.map(s => ({ session_id: session.id, user_id: s.user_id, score: s.score, rank: s.rank, is_winner: s.is_winner }))
    );
    if (e2) throw e2;
  }
  return session;
}

/** 对局历史（含各方得分） */
async function fetchGameHistory(teamId, limit) {
  limit = limit || 20;
  if (IS_DEMO_MODE) {
    seedDemo();
    let sessions = lsGet(K.SESSIONS, []);
    if (teamId) sessions = sessions.filter(s => s.team_id === teamId);
    sessions = sessions.sort((a, b) => new Date(b.played_at) - new Date(a.played_at)).slice(0, limit);
    const allScores = lsGet(K.SCORES, []);
    return sessions.map(s => ({ ...s, scores: allScores.filter(sc => sc.session_id === s.id) }));
  }
  let q = supabaseClient.from('game_sessions').select('id, game_name, team_id, notes, played_at, creator_id');
  if (teamId) q = q.eq('team_id', teamId);
  const { data: sessions, error } = await q.order('played_at', { ascending: false }).limit(limit);
  if (error) throw error;
  if (!sessions || !sessions.length) return [];
  const ids = sessions.map(s => s.id);
  const { data: scores } = await supabaseClient.from('game_scores').select('session_id, user_id, score, rank, is_winner').in('session_id', ids);
  return sessions.map(s => ({ ...s, scores: (scores || []).filter(sc => sc.session_id === s.id) }));
}

/* ============================================================
 * 全局排行榜：分榜 + 总榜
 * 返回统一结构 [{ user_id, username, value, extra }]
 * ============================================================ */

/** 昵称映射（取所有已知用户） */
async function allUserNames() {
  if (IS_DEMO_MODE) {
    seedDemo();
    const profiles = lsGet(K.PROFILES, {});
    const names = lsGet('ph_demo_names', {});
    const me = lsGet(K.USER, null);
    const map = {};
    Object.keys(profiles).forEach(id => map[id] = profiles[id].username || '玩家');
    Object.keys(names).forEach(id => { if (!map[id]) map[id] = names[id]; });
    if (me) map[me.id] = (profiles[me.id] && profiles[me.id].username) || userName(me);
    return map;
  }
  const { data } = await supabaseClient.from('profiles').select('id, username');
  const map = {}; (data || []).forEach(p => map[p.id] = p.username);
  return map;
}

/** 解谜榜：按解开谜题数排名 */
async function fetchPuzzleRank() {
  if (IS_DEMO_MODE) {
    seedDemo();
    const solves = lsGet(K.SOLVES, []);
    const names = await allUserNames();
    const map = {};
    solves.filter(s => s.is_solved).forEach(s => {
      const r = map[s.user_id] || { user_id: s.user_id, username: names[s.user_id] || '玩家', value: 0, extra: 0 };
      r.value += 1; r.extra += 1; map[s.user_id] = r;
    });
    return Object.values(map).sort((a, b) => b.value - a.value);
  }
  const { data } = await supabaseClient.from('puzzle_solves').select('user_id, is_solved, attempts');
  const names = await allUserNames();
  const map = {};
  (data || []).filter(s => s.is_solved).forEach(s => {
    const r = map[s.user_id] || { user_id: s.user_id, username: names[s.user_id] || '玩家', value: 0, extra: 0 };
    r.value += 1; r.extra += 1; map[s.user_id] = r;
  });
  return Object.values(map).sort((a, b) => b.value - a.value);
}

/** 脑力题榜：按累计得分排名 */
async function fetchChallengeRank() {
  const rows = await fetchLeaderboard();
  return rows.map(r => ({ user_id: r.user_id, username: r.username, value: r.total_points || 0, extra: r.solved_count || 0 }));
}

/** 点灯榜：按通关关卡数排名（同数比总用时少者靠前） */
async function fetchLightupRank() {
  let arr = [];
  if (IS_DEMO_MODE) arr = lsGet(K.LIGHTUP_ATTEMPTS, []);
  else {
    let res = await supabaseClient.from('lightup_attempts').select('user_id, moves, duration_ms, is_solved');
    if (res.error && /duration_ms/.test(res.error.message || '')) {
      res = await supabaseClient.from('lightup_attempts').select('user_id, moves, is_solved');
    }
    arr = res.data || [];
  }
  const names = await allUserNames();
  const map = {};
  arr.filter(a => a.is_solved).forEach(a => {
    const r = map[a.user_id] || { user_id: a.user_id, username: names[a.user_id] || '玩家', value: 0, extra: 0 };
    r.value += 1;
    // 优先用时；旧记录没有 duration_ms 时回退用步数
    r.extra += (a.duration_ms != null ? a.duration_ms : (a.moves || 0));
    r.hasTime = r.hasTime || (a.duration_ms != null);
    map[a.user_id] = r;
  });
  return Object.values(map).sort((a, b) => b.value - a.value || a.extra - b.extra);
}

/** 团队榜：按团队总积分排名（队长代表团队） */
async function fetchTeamRank() {
  if (IS_DEMO_MODE) {
    seedDemo();
    const teams = lsGet(K.TEAMS, []);
    const points = lsGet(K.POINTS, []);
    return teams.map(t => ({
      user_id: t.creator_id,
      username: t.name,
      value: points.filter(p => p.team_id === t.id).reduce((s, p) => s + (p.points || 0), 0),
      extra: 0, isTeam: true,
    })).sort((a, b) => b.value - a.value);
  }
  const { data: teams } = await supabaseClient.from('teams').select('id, name, creator_id');
  const { data: pts } = await supabaseClient.from('point_events').select('team_id, points');
  return (teams || []).map(t => ({
    user_id: t.creator_id,
    username: t.name,
    value: (pts || []).filter(p => p.team_id === t.id).reduce((s, p) => s + (p.points || 0), 0),
    extra: 0, isTeam: true,
  })).sort((a, b) => b.value - a.value);
}

/** 总榜：脑力题积分 + 解谜数×10 + 点灯数×10 + 桌游/团队积分 */
async function fetchGlobalRank() {
  const names = await allUserNames();
  const [ch, puzzles, lightup, points] = await Promise.all([
    fetchLeaderboard().catch(() => []),
    (async () => {
      if (IS_DEMO_MODE) return lsGet(K.SOLVES, []).filter(s => s.is_solved);
      const { data } = await supabaseClient.from('puzzle_solves').select('user_id, is_solved');
      return (data || []).filter(s => s.is_solved);
    })(),
    (async () => {
      if (IS_DEMO_MODE) return lsGet(K.LIGHTUP_ATTEMPTS, []).filter(a => a.is_solved);
      const { data } = await supabaseClient.from('lightup_attempts').select('user_id, is_solved');
      return (data || []).filter(a => a.is_solved);
    })(),
    (async () => {
      if (IS_DEMO_MODE) return lsGet(K.POINTS, []);
      const { data } = await supabaseClient.from('point_events').select('user_id, points');
      return data || [];
    })(),
  ]);
  const map = {};
  const ensure = (id) => {
    if (!map[id]) map[id] = { user_id: id, username: names[id] || '玩家', brain: 0, puzzle: 0, lightup: 0, game: 0, value: 0 };
    return map[id];
  };
  ch.forEach(r => { ensure(r.user_id).brain += r.total_points || 0; });
  puzzles.forEach(s => { ensure(s.user_id).puzzle += 1; });
  lightup.forEach(a => { ensure(a.user_id).lightup += 1; });
  points.forEach(p => { ensure(p.user_id).game += p.points || 0; });
  Object.values(map).forEach(r => { r.value = r.brain + r.puzzle * 10 + r.lightup * 10 + r.game; });
  return Object.values(map).sort((a, b) => b.value - a.value);
}

/** 我的总览数据（个人主页用） */
async function fetchMyOverview(userId) {
  const names = await allUserNames();
  const [brain, puzzles, lightup, points, profile] = await Promise.all([
    fetchMyAttempts(userId).catch(() => ({})),
    fetchMySolves(userId).catch(() => ({})),
    fetchMyLightup(userId).catch(() => ({})),
    fetchMyPointEvents(userId).catch(() => []),
    (async () => {
      if (IS_DEMO_MODE) { const p = lsGet(K.PROFILES, {}); return p[userId] || null; }
      const { data } = await supabaseClient.from('profiles').select('*').eq('id', userId).maybeSingle();
      return data || null;
    })(),
  ]);
  const brainSolved = Object.values(brain).filter(a => a.solved).length;
  const brainPoints = Object.values(brain).reduce((s, a) => s + (a.earned || 0), 0);
  const puzzleSolved = Object.values(puzzles).filter(s => s.is_solved).length;
  const lightupSolved = Object.keys(lightup).filter(k => lightup[k] && lightup[k].is_solved).length;
  const gamePoints = points.reduce((s, p) => s + (p.points || 0), 0);
  return {
    profile: profile || { username: names[userId] || '玩家', bio: '', role: 'member' },
    username: (profile && profile.username) || names[userId] || '玩家',
    bio: (profile && profile.bio) || '',
    brainSolved, brainPoints, puzzleSolved, lightupSolved,
    gameCount: points.length, gamePoints,
    totalPoints: brainPoints + puzzleSolved * 10 + lightupSolved * 10 + gamePoints,
    pointEvents: points,
  };
}

/** 更新个人简介 */
async function updateBio(userId, bio) {
  bio = String(bio || '').trim();
  if (bio.length > 200) throw new Error('简介最多 200 个字');
  if (IS_DEMO_MODE) {
    const profiles = lsGet(K.PROFILES, {});
    profiles[userId] = profiles[userId] || { id: userId, role: 'member', is_banned: false };
    profiles[userId].bio = bio;
    lsSet(K.PROFILES, profiles);
    return bio;
  }
  const { error } = await supabaseClient.from('profiles').update({ bio }).eq('id', userId);
  if (error) throw error;
  return bio;
}

/* ============================================================
 * 图片上传（Supabase Storage / 演示模式 base64）
 * ============================================================ */
/** 上传谜题配图，返回可访问 URL */
async function uploadPuzzleImage(file) {
  if (!file) throw new Error('请选择图片');
  if (file.size > 5 * 1024 * 1024) throw new Error('图片不能超过 5MB');
  if (IS_DEMO_MODE) {
    // 演示模式：转 base64 dataURL 存本地
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('图片读取失败'));
      reader.readAsDataURL(file);
    });
  }
  const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '');
  const path = 'puzzle-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
  const { error } = await supabaseClient.storage
    .from(SUPABASE_CONFIG.bucket)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  const { data } = supabaseClient.storage.from(SUPABASE_CONFIG.bucket).getPublicUrl(path);
  return data.publicUrl;
}

/* ============================================================
 * 首页轮播宣传栏（真实模式 site_banners 表 / 演示模式 localStorage）
 * ============================================================ */
const BANNER_KEY = 'ph_site_banners';
const DEFAULT_BANNERS = [
  { id: 'd1', title: '脑力大世界 · 正式上线了', subtitle: '脑力题 · 桌游 · 联机对战，一站畅玩', body: '脑力题目、点灯挑战、四款精选桌游与实时联机对战全部上线，免费注册即可开玩。', link_text: '开始挑战', link_url: 'challenges.html', theme: 'blue', sort: 1, active: true },
  { id: 'd2', title: '四款桌游 · 在线联机', subtitle: '璀璨宝石 · 石器时代 · 卡卡颂 · 展翅翱翔', body: '创建房间邀请好友，实时对战；也支持人机与本地多人同屏。', link_text: '进入联机对战', link_url: 'multiplayer.html', theme: 'cyan', sort: 2, active: true },
  { id: 'd3', title: '团队积分榜 · 组队开黑', subtitle: '零和积分，赢家通吃', body: '和队友一起参与联机对局，赢下比赛为团队加分，共享排行榜荣誉。', link_text: '查看团队', link_url: 'teams.html', theme: 'amber', sort: 3, active: true },
  { id: 'd4', title: '点灯挑战 · 每日一题', subtitle: '逻辑推理 · 计时冲榜', body: '4×4 到 14×14 自由选择盘面，一键生成新题，挑战最快通关。', link_text: '挑战点灯', link_url: 'play.html?mode=puzzle&type=lightup', theme: 'green', sort: 4, active: true },
];
function bannerDemoList() {
  try {
    const raw = JSON.parse(localStorage.getItem(BANNER_KEY) || 'null');
    if (Array.isArray(raw)) return raw;
  } catch (e) {}
  return DEFAULT_BANNERS.map(x => Object.assign({}, x));
}
function bannerDemoSave(list) { try { localStorage.setItem(BANNER_KEY, JSON.stringify(list)); } catch (e) {} }
/** 首页展示用：仅启用中的轮播，按 sort 升序；失败时回退本地默认 */
async function fetchBanners() {
  if (IS_DEMO_MODE) return bannerDemoList().filter(b => b.active !== false).sort((a, b) => (a.sort || 0) - (b.sort || 0));
  try {
    const { data, error } = await supabaseClient.from('site_banners').select('*').order('sort', { ascending: true });
    if (error) throw error;
    if (data && data.length) return data.filter(b => b.active !== false);
  } catch (e) { /* 表未创建或网络失败：回退本地默认，保证首页仍有轮播 */ }
  return bannerDemoList().filter(b => b.active !== false).sort((a, b) => (a.sort || 0) - (b.sort || 0));
}
/** 管理员用：读取全部轮播（含停用） */
async function adminFetchBanners() {
  if (IS_DEMO_MODE) return bannerDemoList().sort((a, b) => (a.sort || 0) - (b.sort || 0));
  const { data, error } = await supabaseClient.from('site_banners').select('*').order('sort', { ascending: true });
  if (error) throw new Error('读取轮播失败（请先在 Supabase 执行 upgrade-phase5.sql）：' + (error.message || error));
  return data || [];
}
/** 管理员用：新增或更新一条轮播；b.id 为空时新增 */
async function adminSaveBanner(b) {
  const row = {
    title: String(b.title || '').trim(),
    subtitle: String(b.subtitle || '').trim(),
    body: String(b.body || '').trim(),
    link_text: String(b.link_text || '').trim(),
    link_url: String(b.link_url || '').trim(),
    theme: b.theme || 'blue',
    sort: parseInt(b.sort, 10) || 0,
    active: b.active !== false,
  };
  if (!row.title) throw new Error('标题不能为空');
  if (IS_DEMO_MODE) {
    const list = bannerDemoList();
    if (b.id) {
      const i = list.findIndex(x => x.id === b.id);
      if (i >= 0) list[i] = Object.assign({}, list[i], row); else list.push(Object.assign({ id: b.id }, row));
    } else {
      list.push(Object.assign({ id: 'b' + Date.now() }, row));
    }
    bannerDemoSave(list);
    return;
  }
  if (b.id) {
    const { error } = await supabaseClient.from('site_banners').update(row).eq('id', b.id);
    if (error) throw error;
  } else {
    row.created_by = currentUser ? currentUser.id : null;
    const { error } = await supabaseClient.from('site_banners').insert(row);
    if (error) throw error;
  }
}
/** 管理员用：删除轮播 */
async function adminDeleteBanner(id) {
  if (IS_DEMO_MODE) {
    bannerDemoSave(bannerDemoList().filter(x => x.id !== id));
    return;
  }
  const { error } = await supabaseClient.from('site_banners').delete().eq('id', id);
  if (error) throw error;
}
