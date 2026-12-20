/* ============================================================
 * 谜题乐园 · 数据层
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
  if (!localStorage.getItem(K.CHALLENGES)) lsSet(K.CHALLENGES, []);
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
    const name = email.split('@')[0] || '玩家';
    const user = { id: 'demo-' + email, email, name };
    lsSet(K.USER, user); return user;
  }
  const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
  if (error) throw error; return data.user;
}

async function signUp(email, password) {
  if (IS_DEMO_MODE) return signIn(email, password);
  const { data, error } = await supabaseClient.auth.signUp({ email, password });
  if (error) throw error; return data.user;
}

async function signOut() {
  if (IS_DEMO_MODE) { localStorage.removeItem(K.USER); return; }
  await supabaseClient.auth.signOut();
}

function userName(user) {
  if (!user) return '匿名';
  return user.name || (user.user_metadata && user.user_metadata.name) || (user.email || '').split('@')[0] || '玩家';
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
  const { data, error } = await supabaseClient
    .from('puzzles')
    .select('id, creator_id, title, description, content, image_url, difficulty, category, created_at')
    .order('created_at', { ascending: false });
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
  const { data, error } = await supabaseClient.from('puzzles').insert({
    creator_id: user.id, title: fields.title, description: fields.description || '',
    content: fields.content, image_url: fields.image_url || null,
    answer: fields.answer, difficulty: fields.difficulty, category: fields.category,
  }).select().single();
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
