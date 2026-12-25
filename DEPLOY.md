# 脑力大世界 · 接管与部署规范

## 1. 系统拓扑

| 层 | 实现 | 说明 |
|---|---|---|
| 前端 | 纯静态 HTML / CSS / 原生 JS，零构建 | GitHub Pages 从 `main` 根目录部署 |
| 数据/认证 | Supabase（Auth + PostgreSQL + Storage + Realtime） | `js/config.js` 配置生产项目；未配置时自动降级为 localStorage 演示模式 |
| 联机 | Supabase Realtime Broadcast（主）+ BroadcastChannel（同浏览器兜底） | 房主客户端充当权威状态源，无服务端状态机 |

## 2. 发布前必检

```bash
node scripts/test-mp.cjs                                        # 联机协议与反作弊回归（12 项）
node scripts/verify.cjs --live https://szzqbszzq.github.io/puzzle-hub
```

检查项：JS 语法、HTML 资源引用、脚本加载顺序契约、Supabase 配置形态（不输出密钥）、SQL 脚本齐备性、线上与本地一致性。退出码非 0 时禁止推送。

本地预览：

```bash
python -m http.server 8000 --bind 127.0.0.1
```

## 3. 数据库变更顺序

全新库按以下顺序在 Supabase SQL Editor 执行；升级脚本均声明可重复执行：

1. `supabase-setup.sql`（10 张基础表 + RLS + 答案校验函数 + 视图）
2. `upgrade-phase2.sql`（管理员、审核、封禁、`lightup_puzzles`、`lightup_attempts`）
3. `upgrade-phase3.sql`（点灯编号、简介、交互题、图片存储桶策略）
4. `upgrade-phase4.sql`（团队隐藏、团队编号、管理员删团队）
5. 种子数据：`seed-challenges.sql`、`seed-lightup.sql`、`seed-lightup-mass.sql`（均按唯一键幂等）
6. `GRANT-FIX.sql`：仅在出现 401 permission denied 时执行一次

**注意**：`supabase-setup.sql` / `upgrade-phase*.sql` / `GRANT-FIX.sql` 均对 `anon, authenticated` 授予了全表 CRUD 权限，实际隔离完全依赖 RLS 策略。任何新增表必须同时配置 RLS 与最小 GRANT，不得只建表。

## 4. 发布与回滚

- 发布：仅在 `scripts/verify.cjs` 通过后推送 `main`；GitHub Pages 通常在 1–2 分钟内生效，用 `--live` 复核关键文件。
- 回滚：Pages 无独立制品，回滚即 `git revert` 对应提交并推送 `main`；如涉及数据库结构变更，需先备份并在 SQL Editor 执行逆向 DDL，不可仅回滚前端。
- 前端与数据库必须成对发布：先执行向后兼容的数据库迁移（只加列/加策略，不删列），再推送前端，避免旧前端访问新结构报错。

## 5. 凭据与权限边界

- `js/config.js` 中的 `anonKey` / `sb_publishable_` 是设计上可公开的客户端 key，安全边界由 PostgreSQL RLS 承担；**严禁**把 `service_role` 或数据库密码写入前端或提交到仓库。
- 管理员权限通过 `profiles.role = 'admin'` 与 `is_admin()` 判断；生产数据库权限变更需双人确认并留痕。

## 6. 联机加固与残余风险（对抗式审查）

### 已加固（分支 `handoff/mp-hardening`，待合并 `main`）

1. `net.js`：信封携带单调 `seq`，接收端按 `from#seq` 去重（600 条窗口），抑制重复投递与消息重放。
2. `multiplayer.js`：`state` 携带 `seq`，访客只应用严格递增版本，丢弃乱序/迟到快照；房主快照记录 `stateSeq`，重连后 `start.reconnect` 重置访客基线。
3. `multiplayer.js`：`room_info` / `start` 锚定 `hostSid`（且须与发送者一致），访客只接受同一 `hostSid` 的配置、开局与状态；`seat_leave` / `nick` / `cap` / `timer` / `first` / `started` 仅接受已入座 sid；`cmd` 座位只由发送者 sid 推导，观战者与越界座位被丢弃。
4. `mp-lightup.js`：点灯竞速改为房主权威——访客只能提交 `lu_submit`（灯泡集合），由房主重新 `validateSolution` 后广播 `lu_verified`；删除可被任意客户端伪造的 `lu_solved` 胜负入口。
5. `akari.js`：`validateSolution` 增加「灯泡必须落在白格」约束，封堵把灯泡放到黑格/越界坐标伪造满足数字条件的伪解。

### 残余风险（P2P 架构性限制，需服务端权威才能根治）

- **身份不可认证**：消息 `from` 由客户端自报，未与 Supabase 会话绑定；知道房间码的恶意加入者可冒充其他已入座者（但仍无法伪造合法解法），也可抢先发送 `room_info`/`start` 占用房主锚点（先到先得信任）。
- **答案泄露**：`challenges`、`puzzles` 含 `answer` 列且 RLS `select using (true)`，匿名客户端可直接读取；`check_*_answer` 只约束前端查询方式，不是安全边界。
- **积分刷分**：`point_events` / `game_scores` 允许登录用户写入 `user_id = auth.uid()` 的记录，排行榜可被脚本刷分。
- **GRANT 过宽**：全表 CRUD 与 `storage` schema 的 `all` 授权依赖 RLS 兜底，属高风险默认值。

根治路径：为联机与计分引入 Supabase Edge Function 作为权威状态机（房间成员校验 + 状态落库 + 胜负裁定），前端降级为渲染层；答案列改走独立校验函数与列级权限。
