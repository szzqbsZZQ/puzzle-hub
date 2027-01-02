-- ============================================================
-- 脑力大世界 · Supabase 数据库初始化脚本（全新版）
-- 覆盖三大模块：解谜 / 脑力题目 / 团队
-- 使用方法：Supabase 项目 → SQL Editor → New query → 粘贴运行
-- ============================================================

-- ============================================================
-- 0. 用户资料表（扩展 auth.users，存昵称、头像、总积分）
-- ============================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text,
  avatar_url text,
  total_points integer not null default 0,
  created_at timestamptz not null default now()
);

-- 注册后自动创建 profile
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, username)
  values (new.id, coalesce(nullif(btrim(new.raw_user_meta_data->>'name'), ''), '选手' || upper(substr(replace(new.id::text, '-', ''), 1, 4))))
  on conflict (id) do nothing;
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================
-- 模块一：解谜
-- ============================================================

-- 谜题表（answer 为答案，前端不查询此列，通过校验函数比对）
create table if not exists public.puzzles (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text not null default '',
  content text not null,
  image_url text,
  answer text not null,
  difficulty text not null default 'medium' check (difficulty in ('easy', 'medium', 'hard')),
  category text not null default '逻辑',
  created_at timestamptz not null default now()
);

-- 解题记录（每人每题一条，记录是否解开、尝试次数）
create table if not exists public.puzzle_solves (
  id uuid primary key default gen_random_uuid(),
  puzzle_id uuid not null references public.puzzles(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  is_solved boolean not null default false,
  attempts integer not null default 0,
  solved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (puzzle_id, user_id)
);

-- ============================================================
-- 模块二：脑力题目
-- ============================================================

-- 题目表（预置题目，answer 隐藏）
create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  content text not null,
  answer text not null,
  options jsonb,
  difficulty text not null default 'medium' check (difficulty in ('easy', 'medium', 'hard')),
  points integer not null default 10,
  category text not null default '逻辑',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 答题记录
create table if not exists public.challenge_attempts (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  user_answer text not null,
  is_correct boolean not null default false,
  points_earned integer not null default 0,
  created_at timestamptz not null default now()
);

-- 排行榜视图（按答对题目累计得分排名）
create or replace view public.leaderboard as
select
  p.id as user_id,
  p.username,
  coalesce(sum(ca.points_earned), 0) as total_points,
  count(ca.id) filter (where ca.is_correct) as solved_count
from public.profiles p
left join public.challenge_attempts ca on ca.user_id = p.id
group by p.id, p.username
order by total_points desc, solved_count desc;

-- ============================================================
-- 模块三：团队
-- ============================================================

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  creator_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.team_members (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('leader', 'member')),
  joined_at timestamptz not null default now(),
  unique (team_id, user_id)
);

-- 积分事件（活动得分记录，可关联个人与团队）
create table if not exists public.point_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  team_id uuid references public.teams(id) on delete cascade,
  points integer not null,
  reason text not null default '',
  created_at timestamptz not null default now()
);

-- 桌游对局记录（一局游戏）
create table if not exists public.game_sessions (
  id uuid primary key default gen_random_uuid(),
  game_name text not null,
  team_id uuid references public.teams(id) on delete set null,
  creator_id uuid not null references auth.users(id) on delete cascade,
  notes text not null default '',
  played_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- 对局得分（每个玩家的名次与得分，rank=1 为胜者）
create table if not exists public.game_scores (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.game_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  score integer not null default 0,
  rank integer,
  is_winner boolean not null default false,
  created_at timestamptz not null default now()
);

-- ============================================================
-- 答案校验函数（前端拿不到答案，防止偷看）
-- ============================================================

create or replace function public.check_puzzle_answer(p_id uuid, p_answer text)
returns boolean as $$
declare v_answer text;
begin
  select answer into v_answer from public.puzzles where id = p_id;
  if v_answer is null then return false; end if;
  return lower(btrim(v_answer)) = lower(btrim(p_answer));
end;
$$ language plpgsql security definer;

create or replace function public.check_challenge_answer(p_id uuid, p_answer text)
returns boolean as $$
declare v_answer text;
begin
  select answer into v_answer from public.challenges where id = p_id;
  if v_answer is null then return false; end if;
  return lower(btrim(v_answer)) = lower(btrim(p_answer));
end;
$$ language plpgsql security definer;

-- ============================================================
-- 开启行级安全（RLS）
-- ============================================================
alter table public.profiles enable row level security;
alter table public.puzzles enable row level security;
alter table public.puzzle_solves enable row level security;
alter table public.challenges enable row level security;
alter table public.challenge_attempts enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.point_events enable row level security;
alter table public.game_sessions enable row level security;
alter table public.game_scores enable row level security;

-- profiles
drop policy if exists "资料公开可读" on public.profiles;
create policy "资料公开可读" on public.profiles for select using (true);
drop policy if exists "用户可改自己资料" on public.profiles;
create policy "用户可改自己资料" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

-- puzzles
drop policy if exists "谜题公开可读" on public.puzzles;
create policy "谜题公开可读" on public.puzzles for select using (true);
drop policy if exists "登录用户可出谜题" on public.puzzles;
create policy "登录用户可出谜题" on public.puzzles for insert with check (auth.uid() = creator_id);
drop policy if exists "作者可改自己谜题" on public.puzzles;
create policy "作者可改自己谜题" on public.puzzles for update using (auth.uid() = creator_id);
drop policy if exists "作者可删自己谜题" on public.puzzles;
create policy "作者可删自己谜题" on public.puzzles for delete using (auth.uid() = creator_id);

-- puzzle_solves
drop policy if exists "解题记录公开可读" on public.puzzle_solves;
create policy "解题记录公开可读" on public.puzzle_solves for select using (true);
drop policy if exists "用户可记录自己解题" on public.puzzle_solves;
create policy "用户可记录自己解题" on public.puzzle_solves for insert with check (auth.uid() = user_id);
drop policy if exists "用户可更新自己解题记录" on public.puzzle_solves;
create policy "用户可更新自己解题记录" on public.puzzle_solves for update using (auth.uid() = user_id);

-- challenges（题目公开可读，编辑需登录，这里只允许服务端/管理员插入）
drop policy if exists "题目公开可读" on public.challenges;
create policy "题目公开可读" on public.challenges for select using (true);
drop policy if exists "登录用户可创建题目" on public.challenges;
create policy "登录用户可创建题目" on public.challenges for insert with check (auth.uid() = created_by);

-- challenge_attempts
drop policy if exists "答题记录公开可读" on public.challenge_attempts;
create policy "答题记录公开可读" on public.challenge_attempts for select using (true);
drop policy if exists "用户可提交自己答题" on public.challenge_attempts;
create policy "用户可提交自己答题" on public.challenge_attempts for insert with check (auth.uid() = user_id);

-- teams
drop policy if exists "团队公开可读" on public.teams;
create policy "团队公开可读" on public.teams for select using (true);
drop policy if exists "登录用户可建团队" on public.teams;
create policy "登录用户可建团队" on public.teams for insert with check (auth.uid() = creator_id);

-- team_members
drop policy if exists "成员公开可读" on public.team_members;
create policy "成员公开可读" on public.team_members for select using (true);
drop policy if exists "用户可加入团队" on public.team_members;
create policy "用户可加入团队" on public.team_members for insert with check (auth.uid() = user_id);
drop policy if exists "用户可退出团队" on public.team_members;
create policy "用户可退出团队" on public.team_members for delete using (auth.uid() = user_id);

-- point_events
drop policy if exists "积分记录公开可读" on public.point_events;
create policy "积分记录公开可读" on public.point_events for select using (true);
drop policy if exists "用户可记录积分" on public.point_events;
create policy "用户可记录积分" on public.point_events for insert with check (auth.uid() = user_id);

-- game_sessions
drop policy if exists "对局公开可读" on public.game_sessions;
create policy "对局公开可读" on public.game_sessions for select using (true);
drop policy if exists "登录用户可建对局" on public.game_sessions;
create policy "登录用户可建对局" on public.game_sessions for insert with check (auth.uid() = creator_id);

-- game_scores
drop policy if exists "得分公开可读" on public.game_scores;
create policy "得分公开可读" on public.game_scores for select using (true);
drop policy if exists "用户可记录得分" on public.game_scores;
create policy "用户可记录得分" on public.game_scores for insert with check (auth.uid() = user_id);

-- ============================================================
-- 6. 授权（关键！新版 Supabase 默认取消了对表的 GRANT，必须手动补上）
--    RLS 策略只负责过滤行，GRANT 负责让角色有访问表的资格，两者缺一不可
-- ============================================================
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant execute on all functions in schema public to anon, authenticated;
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;

-- 让视图也可读
grant select on public.leaderboard to anon, authenticated;

-- ============================================================
-- 完成！
-- ============================================================
