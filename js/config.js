/* ============================================================
 * 谜题乐园 · Supabase 配置
 * ------------------------------------------------------------
 * 使用步骤：
 *   1. 打开 https://supabase.com 注册并创建一个免费项目
 *   2. 项目 → Settings → API Keys，复制 Publishable key（sb_publishable_...）
 *      Project URL = https://<Project ID>.supabase.co（ID 在 Settings → General）
 *   3. 替换下面两个占位符
 *   4. 在 SQL Editor 运行 supabase-setup.sql（全新版）
 *   5. 在 Storage 创建一个名为 puzzle-images 的公开存储桶（上传谜题图片用）
 *
 * 未配置时自动进入演示模式（数据存本地浏览器，功能可完整体验）。
 * ============================================================ */
const SUPABASE_CONFIG = {
  url: 'https://gutofxkdilkirzfeum.supabase.co',
  anonKey: 'sb_publishable_48mo0By3R7tCBHEZG6e32A_yyS-R81V',
  // 谜题配图存储桶名称（需在 Supabase → Storage 创建并设为 public）
  bucket: 'puzzle-images',
};

const IS_DEMO_MODE =
  !SUPABASE_CONFIG.url ||
  !SUPABASE_CONFIG.anonKey ||
  SUPABASE_CONFIG.url.includes('YOUR_') ||
  SUPABASE_CONFIG.anonKey.includes('YOUR_');

let supabaseClient = null;
if (!IS_DEMO_MODE && typeof window.supabase !== 'undefined') {
  supabaseClient = window.supabase.createClient(
    SUPABASE_CONFIG.url,
    SUPABASE_CONFIG.anonKey
  );
}
