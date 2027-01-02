-- ============================================================
-- 竞逐弈战升级脚本（可重复执行）
-- 1. 账户名字不再使用邮箱号
-- 2. 仅统计随机题目排行榜，移除存档成绩
-- 3. 创建全服排行榜表与登录账号写入权限
-- ============================================================

-- ---------- 1. 注册触发器：优先使用注册填写的名字，绝不回退邮箱 ----------
create or replace function public.handle_new_user()
returns trigger as $$
declare
  user_count integer;
  new_role text;
  display_name text;
begin
  select count(*) into user_count from public.profiles;
  new_role := case when user_count = 0 then 'admin' else 'member' end;
  display_name := coalesce(
    nullif(btrim(new.raw_user_meta_data->>'name'), ''),
    nullif(btrim(new.raw_user_meta_data->>'username'), ''),
    nullif(btrim(new.raw_user_meta_data->>'full_name'), ''),
    '选手' || upper(substr(replace(new.id::text, '-', ''), 1, 4))
  );
  insert into public.profiles (id, username, role)
  values (new.id, display_name, new_role)
  on conflict (id) do nothing;
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 修正此前以邮箱前缀作为名字的旧账号（自定义名字不受影响）
update public.profiles p
set username = coalesce(
  nullif(btrim(u.raw_user_meta_data->>'name'), ''),
  nullif(btrim(u.raw_user_meta_data->>'username'), ''),
  '选手' || upper(substr(replace(p.id::text, '-', ''), 1, 4))
)
from auth.users u
where p.id = u.id
  and (
    p.username is null or btrim(p.username) = ''
    or p.username = split_part(u.email, '@', 1)
    or position('@' in p.username) > 0
  );

-- ---------- 2. 仅随机题目计入排行榜 ----------
create table if not exists public.jzyz_rank_records (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  player_key text not null,
  player_name text not null default '玩家',
  project text not null check (project in ('warm1', 'warm2', 'warm3')),
  mode text not null default 'random',
  duration_ms integer not null check (duration_ms between 1 and 21600000),
  puzzle_code text not null default '',
  created_at timestamptz not null default now(),
  constraint jzyz_player_key_length check (char_length(player_key) between 3 and 100),
  constraint jzyz_player_name_length check (char_length(player_name) between 1 and 40),
  constraint jzyz_puzzle_code_length check (char_length(puzzle_code) <= 64)
);

-- 若已建过允许 archive 的表，删除旧存档成绩并收紧为仅 random
delete from public.jzyz_rank_records where mode is distinct from 'random';
do $$
begin
  if exists (
    select 1 from pg_constraint
    where conname = 'jzyz_rank_records_mode_check'
      and conrelid = 'public.jzyz_rank_records'::regclass
  ) then
    alter table public.jzyz_rank_records drop constraint jzyz_rank_records_mode_check;
  end if;
  alter table public.jzyz_rank_records
    add constraint jzyz_rank_records_mode_check check (mode = 'random');
end $$;

create index if not exists jzyz_rank_project_mode_time_idx
  on public.jzyz_rank_records (project, mode, duration_ms, created_at);
create index if not exists jzyz_rank_player_idx
  on public.jzyz_rank_records (player_key, project, mode);

-- 写入成绩时统一取 profiles.username，避免提交邮箱或其他名字
create or replace function public.jzyz_rank_set_name()
returns trigger as $$
begin
  new.player_name := coalesce(
    nullif(btrim((select username from public.profiles where id = new.user_id)), ''),
    '玩家'
  );
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists jzyz_rank_set_name_trigger on public.jzyz_rank_records;
create trigger jzyz_rank_set_name_trigger
  before insert on public.jzyz_rank_records
  for each row execute function public.jzyz_rank_set_name();

update public.jzyz_rank_records r
set player_name = coalesce(nullif(btrim(p.username), ''), '玩家')
from public.profiles p
where r.user_id = p.id;

-- ---------- 3. 权限与行级安全 ----------
alter table public.jzyz_rank_records enable row level security;

drop policy if exists "jzyz_rank_read" on public.jzyz_rank_records;
create policy "jzyz_rank_read" on public.jzyz_rank_records
  for select to anon, authenticated using (true);

drop policy if exists "jzyz_rank_insert" on public.jzyz_rank_records;
create policy "jzyz_rank_insert" on public.jzyz_rank_records
  for insert to authenticated
  with check (auth.uid() = user_id and player_key = 'user:' || auth.uid()::text and mode = 'random');

revoke insert on public.jzyz_rank_records from anon;
grant select on public.jzyz_rank_records to anon, authenticated;
grant insert on public.jzyz_rank_records to authenticated;

-- 完成：刷新竞逐弈战页面即可看到「全服排行榜已连接」
