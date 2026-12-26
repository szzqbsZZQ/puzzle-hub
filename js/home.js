/* 首页逻辑：统计数据 + 精选内容预览 */

const DIFF_LABEL = { easy: '简单', medium: '中等', hard: '困难' };
const DIFF_CLASS = { easy: 'diff-easy', medium: 'diff-medium', hard: 'diff-hard' };

/** 相对时间（首页轻量版） */
function shortTime(iso) {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  const day = Math.floor(diff / 86400000);
  if (day < 1) return '今天';
  if (day < 30) return day + ' 天前';
  return new Date(iso).toLocaleDateString('zh-CN');
}

/** 渲染最新谜题 */
function renderFeaturedPuzzles(list) {
  const box = $('featuredPuzzles');
  if (!box) return;
  if (!list.length) {
    box.innerHTML = `<div class="empty-state" style="padding:28px 12px">
      <span class="empty-icon">🧩</span>还没有谜题，<a href="puzzles.html" style="color:var(--primary);font-weight:600">去出第一道 →</a></div>`;
    return;
  }
  box.innerHTML = list.slice(0, 4).map(p => `
    <a href="puzzles.html" class="featured-row">
      <span class="fr-ico ico-purple">🧩</span>
      <span class="fr-main">
        <span class="fr-title">${escapeHtml(p.title || '未命名谜题')}</span>
        <span class="fr-meta">${escapeHtml(p.author || '玩家')} · ${shortTime(p.created_at)}</span>
      </span>
      <span class="fr-tag ${DIFF_CLASS[p.difficulty] || 'diff-medium'}">${DIFF_LABEL[p.difficulty] || '中等'}</span>
    </a>`).join('');
}

/** 渲染热门挑战 */
function renderFeaturedChallenges(list) {
  const box = $('featuredChallenges');
  if (!box) return;
  if (!list.length) {
    box.innerHTML = `<div class="empty-state" style="padding:28px 12px">
      <span class="empty-icon">🧠</span>题目正在准备中，<a href="challenges.html" style="color:var(--primary);font-weight:600">去看看 →</a></div>`;
    return;
  }
  // 按分值降序当作"热门"排序
  const sorted = list.slice().sort((a, b) => (b.points || 0) - (a.points || 0));
  box.innerHTML = sorted.slice(0, 4).map(c => `
    <a href="challenges.html" class="featured-row">
      <span class="fr-ico ico-cyan">🧠</span>
      <span class="fr-main">
        <span class="fr-title">${escapeHtml(c.title || '未命名题目')}</span>
        <span class="fr-meta">${escapeHtml(c.category || '脑力')} · ${shortTime(c.created_at)}</span>
      </span>
      <span class="fr-tag diff-medium">+${c.points || 0} 分</span>
    </a>`).join('');
}

/** 首页宣传轮播：多张宣传页自动翻页，可点圆点/箭头切换（内容由后台管理） */
async function initHeroCarousel() {
  const root = $('heroCarousel');
  if (!root) return;
  let list = [];
  try { list = await fetchBanners(); } catch (e) { list = []; }
  list = (list || []).filter(b => b && b.title);
  if (!list.length) return; // 无数据时保留静态首屏
  const track = $('hcTrack'), dots = $('hcDots');
  track.innerHTML = list.map(b => {
    const url = String(b.link_url || '').trim();
    const safeUrl = /^(https?:\/\/|\.?\/?[a-z0-9_\-./?=&%#]+$)/i.test(url) ? url : '#';
    return '<div class="hc-slide hc-theme-' + escapeHtml(b.theme || 'blue') + '">' +
      '<div class="hero-eyebrow"><span class="sparkle">✦</span> ' + escapeHtml(b.subtitle || '脑力大世界') + '</div>' +
      '<h1>' + escapeHtml(b.title) + '</h1>' +
      '<p>' + escapeHtml(b.body || '') + '</p>' +
      '<div class="hero-actions">' +
        (url ? '<a href="' + escapeHtml(safeUrl) + '" class="btn btn-primary btn-hero">' + escapeHtml(b.link_text || '立即前往') + ' <span>→</span></a>' : '') +
        '<a href="#how" class="btn btn-ghost btn-hero">了解玩法</a>' +
      '</div></div>';
  }).join('');
  dots.innerHTML = list.map((_, i) => '<button class="hc-dot' + (i === 0 ? ' active' : '') + '" type="button" data-i="' + i + '" aria-label="第 ' + (i + 1) + ' 张"></button>').join('');
  let cur = 0, timer = null;
  const go = (i) => {
    cur = (i + list.length) % list.length;
    track.style.transform = 'translateX(' + (-cur * 100) + '%)';
    dots.querySelectorAll('.hc-dot').forEach((d, k) => d.classList.toggle('active', k === cur));
  };
  const play = () => { clearInterval(timer); if (list.length > 1) timer = setInterval(() => go(cur + 1), 5500); };
  $('hcPrev').onclick = () => { go(cur - 1); play(); };
  $('hcNext').onclick = () => { go(cur + 1); play(); };
  dots.querySelectorAll('.hc-dot').forEach(d => { d.onclick = () => { go(+d.getAttribute('data-i')); play(); }; });
  root.addEventListener('mouseenter', () => clearInterval(timer));
  root.addEventListener('mouseleave', play);
  go(0); play();
}

(async function init() {
  await initCommon();
  try { await initHeroCarousel(); } catch (e) { console.error('加载首页轮播失败', e); }

  // 统计数据
  try {
    const stats = await getStats();
    $('statPuzzles').textContent = stats.puzzles;
    $('statChallenges').textContent = stats.challenges;
    $('statTeams').textContent = stats.teams;
    $('statPlayers').textContent = stats.players;
  } catch (e) {
    console.error('加载统计失败', e);
  }

  // 精选内容（最新谜题 / 热门挑战），各自独立失败不影响其他
  try {
    const puzzles = await fetchPuzzles();
    renderFeaturedPuzzles(puzzles);
  } catch (e) {
    console.error('加载精选谜题失败', e);
    renderFeaturedPuzzles([]);
  }
  try {
    const challenges = await fetchChallenges();
    renderFeaturedChallenges(challenges);
  } catch (e) {
    console.error('加载精选挑战失败', e);
    renderFeaturedChallenges([]);
  }
})();
