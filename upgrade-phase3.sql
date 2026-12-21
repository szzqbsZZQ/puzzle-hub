-- ============================================================
-- 脑力大世界 · 第三阶段数据库升级脚本
-- 功能：点灯编号 / 个人简介 / 交互题代码 / 图片存储桶
-- 使用：Supabase → SQL Editor → New query → 粘贴全文 → Run
-- 可重复运行（均用 if not exists / add column if not exists）
-- 依赖：先运行 supabase-setup.sql、upgrade-phase2.sql
-- ============================================================

-- ---------- 1. 点灯关卡加编号 ----------
alter table public.lightup_puzzles add column if not exists number integer;

-- 给已有旧关卡补编号（按创建顺序），新种子 SQL 会按编号幂等插入
update public.lightup_puzzles l
set number = sub.rn
from (
  select id, row_number() over (order by created_at asc) as rn
  from public.lightup_puzzles
  where number is null
) sub
where l.id = sub.id;

-- ---------- 2. profiles 加个人简介 ----------
alter table public.profiles add column if not exists bio text not null default '';

-- ---------- 3. puzzles 加交互题 HTML 代码 ----------
alter table public.puzzles add column if not exists html_code text;

-- 让管理员/任何人能读到新字段（GRANT 在末尾统一处理）

-- ---------- 4. 图片存储桶 puzzle-images ----------
insert into storage.buckets (id, name, public)
values ('puzzle-images', 'puzzle-images', true)
on conflict (id) do update set public = true;

-- 存储桶权限策略（公开读、登录用户可上传）
drop policy if exists "puzzle_images_public_read" on storage.objects;
create policy "puzzle_images_public_read" on storage.objects
  for select using (bucket_id = 'puzzle-images');

drop policy if exists "puzzle_images_auth_upload" on storage.objects;
create policy "puzzle_images_auth_upload" on storage.objects
  for insert to authenticated with check (bucket_id = 'puzzle-images');

drop policy if exists "puzzle_images_owner_delete" on storage.objects;
create policy "puzzle_images_owner_delete" on storage.objects
  for delete to authenticated using (bucket_id = 'puzzle-images' and owner = auth.uid());

-- ---------- 5. 重新授权（覆盖新增列/函数） ----------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant execute on all functions in schema public to anon, authenticated;
grant select on public.leaderboard to anon, authenticated;
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all tables in schema storage to anon, authenticated, service_role;
grant all on all functions in schema storage to anon, authenticated, service_role;

-- 完成。之后运行 seed-lightup.sql 插入 9 关点灯题目。
