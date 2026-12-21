/* ============================================================
 * 脑力大世界 · Supabase 配置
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
  url: 'https://gutofkxddlkilrzfeeum.supabase.co',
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
if (!IS_DEMO_MODE) {
  if (typeof window.supabase === 'undefined' || !window.supabase.createClient) {
    // SDK 未加载：给出可读提示，而不是让后续代码报 null is not an object
    console.error('Supabase SDK 未加载成功，请检查 js/vendor/supabase.js 是否存在');
    window.__supabaseLoadError = '数据库组件加载失败，请刷新页面重试';
  } else {
    try {
      supabaseClient = window.supabase.createClient(
        SUPABASE_CONFIG.url,
        SUPABASE_CONFIG.anonKey
      );
    } catch (e) {
      console.error('Supabase 初始化失败:', e);
      window.__supabaseLoadError = '数据库初始化失败：' + (e.message || e);
    }
  }
}
