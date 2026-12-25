-- ============================================================
-- 脑力大世界 · 阶段四升级
--   1) 团队隐藏（仅队长可设置，隐藏后仅用 6 位团队编号可搜索）
--   2) 管理员删除团队
-- 在 Supabase SQL Editor 中整段执行即可，可重复执行。
-- ============================================================

-- 1. 团队新增隐藏标记与团队编号
alter table public.teams add column if not exists is_hidden boolean not null default false;
alter table public.teams add column if not exists team_code text;

-- 为已有团队回填唯一 6 位编号（基于 id 的稳定哈希，保证可复现）
create or replace function public.ph_team_code(uid text) returns text language plpgsql immutable as $$
declare
  h bigint;
  chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  s text := '';
  i int;
begin
  h := abs(hashtextextended(uid, 42));
  for i in 1..6 loop
    s := s || substr(chars, (mod(h, 32) + 1)::int, 1);
    h := h / 32;
  end loop;
  return s;
end;
$$;

update public.teams set team_code = public.ph_team_code(id::text)
  where team_code is null or team_code = '';

create unique index if not exists teams_team_code_uidx on public.teams (team_code);

-- 2. 团队 RLS：队长可修改自己团队的隐藏状态；管理员可删除任意团队
alter table public.teams enable row level security;

drop policy if exists "队长可隐藏团队" on public.teams;
create policy "队长可隐藏团队" on public.teams for update
  using (auth.uid() = creator_id or (select role from public.profiles where id = auth.uid()) = 'admin')
  with check (auth.uid() = creator_id or (select role from public.profiles where id = auth.uid()) = 'admin');

drop policy if exists "管理员可删除团队" on public.teams;
create policy "管理员可删除团队" on public.teams for delete
  using ((select role from public.profiles where id = auth.uid()) = 'admin');

-- 3. 授予必要权限（与 GRANT-FIX.sql 保持一致）
grant select, insert, update, delete on public.teams to authenticated, anon;
