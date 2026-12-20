-- ============================================================
-- 点灯游戏（Akari）种子题目
-- 使用方法：Supabase → SQL Editor → New query → 粘贴全文 → Run
-- 需先运行 upgrade-phase2.sql（创建 lightup_puzzles 表）
-- 格子类型：{"t":"w"}=白格  {"t":"b"}=黑格  {"t":"n","v":N}=数字黑格
-- ============================================================

insert into public.lightup_puzzles (title, description, difficulty, grid, size, points, status)
select * from (values
  (
    '点灯入门 · 5×5',
    '放灯泡照亮所有白格：同行同列可照到（黑格阻挡），灯泡之间不能互相照到。',
    'easy',
    '[[{"t":"w"},{"t":"w"},{"t":"b"},{"t":"w"},{"t":"w"}],[{"t":"w"},{"t":"b"},{"t":"w"},{"t":"w"},{"t":"w"}],[{"t":"b"},{"t":"w"},{"t":"w"},{"t":"w"},{"t":"b"}],[{"t":"w"},{"t":"w"},{"t":"w"},{"t":"b"},{"t":"w"}],[{"t":"w"},{"t":"w"},{"t":"b"},{"t":"w"},{"t":"w"}]]'::jsonb,
    5, 10, 'approved'
  ),
  (
    '数字挑战 · 5×5',
    '数字黑格表示它上下左右相邻的灯泡数量，注意结合数字推理。',
    'medium',
    '[[{"t":"w"},{"t":"w"},{"t":"w"},{"t":"w"},{"t":"w"}],[{"t":"w"},{"t":"n","v":2},{"t":"w"},{"t":"b"},{"t":"w"}],[{"t":"w"},{"t":"w"},{"t":"w"},{"t":"w"},{"t":"w"}],[{"t":"b"},{"t":"w"},{"t":"n","v":1},{"t":"w"},{"t":"w"}],[{"t":"w"},{"t":"w"},{"t":"w"},{"t":"w"},{"t":"b"}]]'::jsonb,
    5, 20, 'approved'
  ),
  (
    '进阶棋阵 · 6×6',
    '更大的棋盘，综合运用照亮、阻挡与数字约束。',
    'hard',
    '[[{"t":"w"},{"t":"w"},{"t":"b"},{"t":"w"},{"t":"w"},{"t":"w"}],[{"t":"w"},{"t":"w"},{"t":"w"},{"t":"n","v":2},{"t":"w"},{"t":"w"}],[{"t":"b"},{"t":"w"},{"t":"w"},{"t":"w"},{"t":"w"},{"t":"b"}],[{"t":"w"},{"t":"w"},{"t":"w"},{"t":"w"},{"t":"w"},{"t":"w"}],[{"t":"w"},{"t":"n","v":1},{"t":"w"},{"t":"w"},{"t":"b"},{"t":"w"}],[{"t":"w"},{"t":"w"},{"t":"w"},{"t":"w"},{"t":"w"},{"t":"w"}]]'::jsonb,
    6, 30, 'approved'
  )
) as v(title, description, difficulty, grid, size, points, status)
where not exists (select 1 from public.lightup_puzzles l where l.title = v.title);

-- 完成后到 Table Editor 的 lightup_puzzles 表确认有 3 行数据
