-- ============================================================
-- 脑力大世界 · 阶段五升级
--   首页轮播宣传栏（管理员可在后台增删改；首页自动轮播）
-- 在 Supabase SQL Editor 整段执行即可，可重复执行。
-- ============================================================

create table if not exists public.site_banners (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  subtitle text not null default '',
  body text not null default '',
  link_text text not null default '',
  link_url text not null default '',
  theme text not null default 'blue',
  sort integer not null default 0,
  active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.site_banners enable row level security;

drop policy if exists "轮播公开可读" on public.site_banners;
create policy "轮播公开可读" on public.site_banners for select using (true);

drop policy if exists "管理员可增改轮播" on public.site_banners;
create policy "管理员可增改轮播" on public.site_banners for all
  using (public.is_admin()) with check (public.is_admin());

grant select on public.site_banners to anon, authenticated;
grant insert, update, delete on public.site_banners to authenticated;

-- 默认宣传内容（仅当表为空时写入）
insert into public.site_banners (title, subtitle, body, link_text, link_url, theme, sort)
select * from (values
  ('脑力大世界 · 正式上线了', '出题 · 解题 · 桌游 · 联机对战，一站畅玩',
   '解谜、点灯、四款精选桌游与实时联机对战全部上线，免费注册即可开玩。', '开始探索', 'puzzles.html', 'blue', 1),
  ('四款桌游 · 在线联机', '璀璨宝石 · 石器时代 · 卡卡颂 · 展翅翱翔',
   '创建房间邀请好友，实时对战；也支持人机与本地多人同屏。', '进入联机对战', 'multiplayer.html', 'cyan', 2),
  ('团队积分榜 · 组队开黑', '零和积分，赢家通吃',
   '和队友一起参与联机对局，赢下比赛为团队加分，共享排行榜荣誉。', '查看团队', 'teams.html', 'amber', 3),
  ('点灯挑战 · 每日一题', '逻辑推理 · 计时冲榜',
   '4×4 到 14×14 自由选择盘面，一键生成新题，挑战最快通关。', '挑战点灯', 'play.html?mode=puzzle&type=lightup', 'green', 4)
) as v(title, subtitle, body, link_text, link_url, theme, sort)
where not exists (select 1 from public.site_banners);
