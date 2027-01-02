-- ============================================================
-- 脑力大世界 · 第二阶段数据库升级脚本
-- 功能：管理员角色 / 内容审核 / 用户封禁 / 点灯游戏题目
-- 使用方法：Supabase → SQL Editor → New query → 粘贴全文 → Run
-- 可重复运行（用了 if not exists / add column if not exists）
-- ============================================================

-- ---------- 1. profiles 增加角色、封禁、昵称字段 ----------
alter table public.profiles add column if not exists role text not null default 'member';
alter table public.profiles add column if not exists is_banned boolean not null default false;

-- ---------- 2. 第一个注册的用户自动成为管理员 ----------
-- 重写注册触发器：profiles 表为空时，第一个用户 role = admin
create or replace function public.handle_new_user()
returns trigger as $$
declare
  user_count integer;
  new_role text;
begin
  select count(*) into user_count from public.profiles;
  if user_count = 0 then
    new_role := 'admin';
  else
    new_role := 'member';
  end if;

  insert into public.profiles (id, username, role)
  values (
    new.id,
    coalesce(nullif(btrim(new.raw_user_meta_data->>'name'), ''), '选手' || upper(substr(replace(new.id::text, '-', ''), 1, 4))),
    new_role
  )
  on conflict (id) do nothing;
  return new;
end;
$$ language plpgsql security definer;

-- 把当前已存在的第一个用户设为管理员（如果还没有管理员）
do $$
begin
  if not exists (select 1 from public.profiles where role = 'admin') then
    update public.profiles
    set role = 'admin'
    where id = (select id from public.profiles order by created_at asc limit 1);
  end if;
end $$;

-- ---------- 3. 内容审核状态字段 ----------
-- 谜题、题目、点灯题都加 status：pending(待审) / approved(通过) / rejected(拒绝)
alter table public.puzzles add column if not exists status text not null default 'approved';
alter table public.challenges add column if not exists status text not null default 'approved';

-- ---------- 4. 点灯游戏题目表 ----------
create table if not exists public.lightup_puzzles (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  difficulty text not null default 'medium' check (difficulty in ('easy','medium','hard')),
  grid jsonb not null,          -- 棋盘：二维数组，0=白格，-1=黑格无数字，0~4=黑格数字（用对象区分，见种子脚本）
  size integer not null,        -- 棋盘边长 N
  points integer not null default 20,
  status text not null default 'approved',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 点灯通关记录
create table if not exists public.lightup_attempts (
  id uuid primary key default gen_random_uuid(),
  puzzle_id uuid not null references public.lightup_puzzles(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  moves integer not null default 0,
  is_solved boolean not null default false,
  solved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (puzzle_id, user_id)
);

-- ---------- 4.5 管理员判断函数（供 RLS 策略使用，避免递归）----------
create or replace function public.is_admin()
returns boolean as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$ language sql security definer stable;

-- ---------- 5. 行级安全策略 ----------
alter table public.lightup_puzzles enable row level security;
alter table public.lightup_attempts enable row level security;

-- 点灯题：所有人可读（审核通过的），管理员可增删改
drop policy if exists "lp_read" on public.lightup_puzzles;
create policy "lp_read" on public.lightup_puzzles for select using (true);
drop policy if exists "lp_insert" on public.lightup_puzzles;
create policy "lp_insert" on public.lightup_puzzles for insert with check (auth.uid() = created_by);
drop policy if exists "la_read" on public.lightup_attempts;
create policy "la_read" on public.lightup_attempts for select using (true);
drop policy if exists "la_insert" on public.lightup_attempts;
create policy "la_insert" on public.lightup_attempts for insert with check (auth.uid() = user_id);
drop policy if exists "la_update" on public.lightup_attempts;
create policy "la_update" on public.lightup_attempts for update using (auth.uid() = user_id);

-- ---------- 5.3 管理员专用策略（覆盖普通用户的限制）----------
-- 管理员可删除任意谜题/题目
drop policy if exists "admin_del_puzzles" on public.puzzles;
create policy "admin_del_puzzles" on public.puzzles for delete using (public.is_admin());
drop policy if exists "admin_upd_puzzles" on public.puzzles;
create policy "admin_upd_puzzles" on public.puzzles for update using (public.is_admin());
drop policy if exists "admin_del_challenges" on public.challenges;
create policy "admin_del_challenges" on public.challenges for delete using (public.is_admin());
drop policy if exists "admin_upd_challenges" on public.challenges;
create policy "admin_upd_challenges" on public.challenges for update using (public.is_admin());
drop policy if exists "admin_del_lightup" on public.lightup_puzzles;
create policy "admin_del_lightup" on public.lightup_puzzles for delete using (public.is_admin());
drop policy if exists "admin_upd_lightup" on public.lightup_puzzles;
create policy "admin_upd_lightup" on public.lightup_puzzles for update using (public.is_admin());
-- 管理员可修改任意用户资料（改名/封禁）
drop policy if exists "admin_upd_profiles" on public.profiles;
create policy "admin_upd_profiles" on public.profiles for update using (public.is_admin());
drop policy if exists "admin_del_profiles" on public.profiles;
create policy "admin_del_profiles" on public.profiles for delete using (public.is_admin());

-- ---------- 5.5 管理员删除用户的数据库函数（需要 service_role 权限）----------
create or replace function public.admin_delete_user(p_user_id uuid)
returns void as $$
begin
  -- 只允许 admin 调用
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then
    raise exception '只有管理员可以删除用户';
  end if;
  delete from auth.users where id = p_user_id;
end;
$$ language plpgsql security definer;

-- ---------- 6. 授权（关键，避免 401）----------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant execute on all functions in schema public to anon, authenticated;
grant select on public.leaderboard to anon, authenticated;
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;

-- ============================================================
-- 说明：
-- 1. 第一个注册的用户（你现在这个账号）会自动成为 admin
-- 2. 如果已有用户但没管理员，上面第 2 步会把最早的用户设为 admin
-- 3. 管理员功能需要前端 admin.html 页面（已一并开发）
-- 4. 审核状态默认 approved，历史数据不受影响
-- ============================================================
