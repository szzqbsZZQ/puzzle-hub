-- 竞逐弈战：全服计时排行榜（仅网站账号登录后可写入）
-- 在 Supabase SQL Editor 执行一次；若表已存在会补齐策略。
create table if not exists public.jzyz_rank_records (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  player_key text not null,
  player_name text not null default '玩家',
  project text not null check (project in ('warm1', 'warm2', 'warm3')),
  mode text not null check (mode in ('archive', 'random')),
  duration_ms integer not null check (duration_ms between 1 and 21600000),
  puzzle_code text not null default '',
  created_at timestamptz not null default now(),
  constraint jzyz_player_key_length check (char_length(player_key) between 3 and 100),
  constraint jzyz_player_name_length check (char_length(player_name) between 1 and 40),
  constraint jzyz_puzzle_code_length check (char_length(puzzle_code) <= 64)
);

create index if not exists jzyz_rank_project_mode_time_idx
  on public.jzyz_rank_records (project, mode, duration_ms, created_at);
create index if not exists jzyz_rank_player_idx
  on public.jzyz_rank_records (player_key, project, mode);

alter table public.jzyz_rank_records enable row level security;

-- 所有人可查看全服成绩；仅登录用户可提交本人成绩，不能改删他人成绩。
drop policy if exists "jzyz_rank_read" on public.jzyz_rank_records;
create policy "jzyz_rank_read" on public.jzyz_rank_records
  for select to anon, authenticated using (true);

drop policy if exists "jzyz_rank_insert" on public.jzyz_rank_records;
create policy "jzyz_rank_insert" on public.jzyz_rank_records
  for insert to authenticated
  with check (auth.uid() = user_id and player_key = 'user:' || auth.uid()::text);

revoke insert on public.jzyz_rank_records from anon;
grant select on public.jzyz_rank_records to anon, authenticated;
grant insert on public.jzyz_rank_records to authenticated;
