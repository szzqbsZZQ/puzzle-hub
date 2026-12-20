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
  if (!localStorage.getItem(K.CHALLENGES)) {
    lsSet(K.CHALLENGES, [
      { id: 'c1', title: '经典逻辑题', description: '考验你的推理', content: '有三个开关对应隔壁房间三盏灯，你只能进房间一次。如何确定每个开关对应哪盏灯？', options: ['先开一个灯等几分钟再关，开另一个，进房间摸灯泡温度', '随便开两个', '开一个就进房间'], answer: '先开一个灯等几分钟再关，开另一个，进房间摸灯泡温度', difficulty: 'medium', points: 20, category: '逻辑', created_by: 'demo-admin' },
      { id: 'c2', title: '数列挑战', description: '找出规律', content: '2, 6, 12, 20, 30, ?  下一个数字是？', options: ['40', '42', '36', '44'], answer: '42', difficulty: 'easy', points: 10, category: '数学', created_by: 'demo-admin' },
      { id: 'c3', title: '烧脑悖论', description: '一句话的长度', content: '「这句话是假的。」这句话是真的还是假的？', options: ['真', '假', '既真又假', '无法判定'], answer: '无法判定', difficulty: 'hard', points: 30, category: '逻辑', created_by: 'demo-admin' },
      { id: 'c4', title: '概率直觉', description: '别凭感觉', content: '抛硬币连续 5 次正面，第 6 次出现反面的概率是？', options: ['大于 50%', '小于 50%', '正好 50%'], answer: '正好 50%', difficulty: 'easy', points: 10, category: '数学', created_by: 'demo-admin' },
      { id: 'c5', title: '字母推理', description: '找出下一个', content: 'A, C, F, J, O, ?  下一个字母是？', options: ['U', 'T', 'V', 'S'], answer: 'U', difficulty: 'medium', points: 20, category: '语言', created_by: 'demo-admin' },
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
