/* ============================================================
 * 排行榜页逻辑：总榜 + 四个分榜
 * ============================================================ */

const RANK_CONFIG = {
  global: {
    title: '综合总榜', icon: '🌟',
    desc: '脑力题得分 + 解谜/点灯每关 10 分 + 桌游积分，全面衡量脑力实力。',
    unit: '总分', fetch: fetchGlobalRank,
    cols: (r) => `<div class="rank-breakdown">🧠${r.brain || 0} · 🧩${(r.puzzle || 0) * 10} · 💡${(r.lightup || 0) * 10} · 🎴${r.game || 0}</div>`,
  },
  brain: {
    title: '脑力题榜', icon: '🧠', desc: '按答题累计得分排名，答对越多分越高。',
    unit: '积分', fetch: fetchChallengeRank,
    cols: (r) => `<div class="rank-breakdown">答对 ${r.extra || 0} 题</div>`,
  },
  puzzle: {
    title: '解谜榜', icon: '🧩', desc: '按解开的谜题数量排名。',
    unit: '解谜数', fetch: fetchPuzzleRank,
    cols: () => '',
  },
  lightup: {
    title: '点灯榜', icon: '💡', desc: '按通关关卡数排名，同关数比总用时少者靠前。',
    unit: '通关数', fetch: fetchLightupRank,
    cols: (r) => `<div class="rank-breakdown">${r.hasTime ? '总用时 ' + (r.extra / 1000).toFixed(1) + ' 秒' : '总步数 ' + (r.extra || 0)}</div>`,
  },
  team: {
    title: '团队榜', icon: '👥', desc: '按团队累计积分排名。',
    unit: '团队积分', fetch: fetchTeamRank,
    cols: () => '',
  },
};

let activeTab = 'global';

function renderRankRows(rows, cfg) {
  const box = $('rankBox');
  if (!rows.length) {
    box.innerHTML = `<div class="empty-state"><span class="empty-icon">${cfg.icon}</span>还没有人上榜，快去参与拿第一吧</div>`;
    return;
  }
  const me = currentUser;
  let html = `<table class="rank-table"><thead><tr>
    <th style="width:80px">排名</th><th>玩家</th><th>${cfg.unit}</th><th>明细</th>
  </tr></thead><tbody>`;
  rows.forEach((r, i) => {
    const rank = i + 1;
    const medal = rank <= 3 ? ['🥇', '🥈', '🥉'][rank - 1] : '#' + rank;
    const isMe = me && r.user_id === me.id;
    html += `<tr style="${isMe ? 'background:var(--bg)' : ''}">
      <td><span class="rank-num ${rank <= 3 ? 'rank-' + rank : ''}">${medal}</span></td>
      <td><span class="avatar" style="width:28px;height:28px;font-size:11px;margin-right:8px">${escapeHtml((r.username || '玩').slice(0, 1))}</span>
        <strong>${escapeHtml(r.username || '玩家')}</strong>${isMe ? ' <span class="item-badge diff-easy">我</span>' : ''}</td>
      <td><strong class="rank-value">${r.value}</strong></td>
      <td>${cfg.cols(r)}</td>
    </tr>`;
  });
  html += `</tbody></table>`;
  box.innerHTML = html;
}

async function loadRank(tab) {
  activeTab = tab;
  const cfg = RANK_CONFIG[tab];
  // 更新头部
  $('rankIntro').querySelector('.rank-hero-icon').textContent = cfg.icon;
  $('rankIntro').querySelector('h2').textContent = cfg.title;
  $('rankIntro').querySelector('p').textContent = cfg.desc;
  $('rankBox').innerHTML = `<div class="loading">加载中…</div>`;
  try {
    const rows = await cfg.fetch();
    renderRankRows(rows, cfg);
  } catch (e) {
    $('rankBox').innerHTML = `<div class="empty-state">加载失败：${escapeHtml(e.message || e)}</div>`;
  }
}

function initRankTabs() {
  const tabBar = $('rankTabs');
  tabBar.querySelectorAll('.tab-btn').forEach(btn => {
    btn.onclick = () => {
      tabBar.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      loadRank(btn.getAttribute('data-tab'));
    };
  });
}

(async function init() {
  await initCommon();
  currentUser = await getSession();
  initRankTabs();
  await loadRank('global');
})();
