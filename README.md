# 脑力大世界 · Puzzle Hub

一个部署在 GitHub Pages 的**互动网站**：三大模块（解谜 / 脑力题目 / 团队）+ 用户登录 + 数据库。

- **前端**：纯 HTML / CSS / JavaScript，零构建工具
- **部署**：GitHub Pages（免费）
- **后端**：Supabase（免费额度，登录 + PostgreSQL 数据库 + 图片存储）

> 当前开箱即用地运行在 **演示模式**（数据存本地浏览器，功能可完整体验）。配置 Supabase 后自动切换为真实登录 + 数据库。

---

## 网站结构

| 模块 | 状态 | 功能 |
|---|---|---|
| 🧩 解谜 | ✅ 已完成 | 上传谜题（文字+图片）、做他人谜题、答案校验、解题进度 |
| 🧠 脑力题目 | 🚧 筹备中 | 预置题目、在线作答、排行榜（数据库已就绪） |
| 👥 团队 | 🚧 筹备中 | 成员积分榜、桌游对局与得分（数据库已就绪） |

---

## 目录结构

```
puzzle-hub/
├── index.html            # 门户首页（三大模块导航）
├── puzzles.html          # 解谜模块
├── challenges.html       # 脑力题目（占位）
├── teams.html            # 团队（占位）
├── login.html            # 登录/注册
├── css/style.css         # 全部样式
├── js/
│   ├── config.js         # ★ Supabase 配置
│   ├── store.js          # 数据层（封装 Supabase / 演示模式）
│   ├── common.js         # 公共逻辑（登录状态、toast）
│   ├── home.js           # 首页逻辑
│   ├── puzzles.js        # 解谜逻辑
│   └── auth.js           # 登录逻辑
├── supabase-setup.sql    # ★ 数据库建表脚本（全新版）
└── README.md
```

---

## 配置步骤

### 1. Supabase 建库

1. 打开 [supabase.com](https://supabase.com) 用 GitHub 账号登录，创建免费项目。
2. 左侧 **SQL Editor → New query**，粘贴 `supabase-setup.sql` 全部内容，点 **Run**。
3. 左侧 **Table Editor** 确认出现 10 张表：`profiles`、`puzzles`、`puzzle_solves`、`challenges`、`challenge_attempts`、`teams`、`team_members`、`point_events`、`game_sessions`、`game_scores`。
4. 左侧 **Authentication → Providers → Email**，确认 Email 登录开启；想免邮箱验证就关掉 **Confirm email**。

### 2. 创建图片存储桶（出题配图用）

1. 左侧 **Storage → New bucket**，名字填 `puzzle-images`，勾选 **Public bucket**，创建。

### 3. 填配置

打开 `js/config.js`，替换两个占位符：

```js
const SUPABASE_CONFIG = {
  url: 'https://abcdefgh.supabase.co',  // Project URL
  anonKey: 'eyJhbGciOi...',              // anon public key（不是 service_role）
  bucket: 'puzzle-images',
};
```

保存后网站从演示模式切换为真实模式。

### 4. 上传 GitHub + 开启 Pages

1. GitHub 新建**公开**仓库（如 `puzzle-hub`）。
2. 把本项目所有文件上传（含 `css`、`js` 子目录）。
3. 仓库 **Settings → Pages → Build and deployment**：Source 选 `Deploy from a branch`，Branch 选 `main`、目录 `/ (root)`，Save。
4. 几分钟后访问 `https://你的用户名.github.io/puzzle-hub/`。

---

## 本地预览

```bash
cd puzzle-hub
python3 -m http.server 8000
```

浏览器打开 `http://localhost:8000`。

---

## 常见问题

**Q：演示模式和真实模式怎么区分？**
A：页面顶部有黄色提示条就是演示模式，配好 `config.js` 后自动消失。

**Q：为什么做题时前端拿不到答案？**
A：真实模式下前端查询谜题时不查 `answer` 列，提交答案时调用数据库的 `check_puzzle_answer` 函数比对，防止偷看答案。

**Q：注册后要验证邮箱？**
A：Supabase 默认开启邮箱验证。去邮箱点确认链接，或在 Authentication → Settings 关闭 **Confirm email**。

**Q：出题传图片怎么办？**
A：演示模式填图片网址即可；真实模式目前也填图片网址，后续会升级为直接上传到 `puzzle-images` 存储桶。

---

## 后续开发路线

- 阶段 1 ✅ 解谜模块
- 阶段 2 脑力题目 + 排行榜
- 阶段 3 团队 + 积分榜 + 桌游对局记录（桌游形式待确认，参考 game.hullqin.cn 德式桌游，需对局胜负与得分记录）
