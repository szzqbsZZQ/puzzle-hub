-- ============================================================
-- 权限修复补丁（解决 401 permission denied）
-- 使用方法：Supabase → SQL Editor → New query → 粘贴全文 → Run
-- 只需运行这一次，之后不用再跑
-- ============================================================

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant execute on all functions in schema public to anon, authenticated;
grant select on public.leaderboard to anon, authenticated;
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
