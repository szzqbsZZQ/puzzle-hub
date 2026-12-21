/* ============================================================
 * 璀璨宝石（Splendor）· 简化人机对战引擎
 * ------------------------------------------------------------
 * 德式策略桌游。玩家 vs 电脑，先到目标分（默认 15）者获胜。
 * 每回合三选一：① 拿 3 个不同颜色宝石 ② 买发展卡 ③ 预留 1 张卡
 * 买到的卡提供永久折扣（同色宝石抵扣）；黄金为万能筹码。
 *
 * 本文件不依赖任何外部库，纯前端逻辑。通过 window.Splendor 暴露：
 *   Splendor.createGame({ targetScore, onEnd, playerName })
 *     -> { start(), destroy() }
 *   onEnd(result) 回调：{ win, playerScore, aiScore, playerName, moves }
 * ============================================================ */
(function (global) {
  'use strict';

  // 五种宝石 + 黄金万能（base = 切面主色，border = 轮廓暗色）
  const GEMS = [
    { key: 'white',  name: '白玉',   color: '#dbe3ef', border: '#94a3b8' },
    { key: 'blue',   name: '蓝晶',   color: '#3b82f6', border: '#1d4ed8' },
    { key: 'green',  name: '绿玉',   color: '#22c55e', border: '#15803d' },
    { key: 'red',    name: '红宝',   color: '#ef4444', border: '#b91c1c' },
    { key: 'black',  name: '黑曜',   color: '#475569', border: '#0f172a' },
    { key: 'gold',   name: '黄金',   color: '#fbbf24', border: '#c2870b' },
  ];
  const GEM_KEYS = GEMS.map(g => g.key);
  const COLOR_KEYS = GEM_KEYS.filter(k => k !== 'gold');
  const GEM_MAP = {}; GEMS.forEach(g => GEM_MAP[g.key] = g);

  /* ---------- 立体宝石 SVG 生成（八边形明亮切割，无外部依赖） ---------- */
  function hex2rgb(h) {
    h = h.replace('#', '');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function rgb2hex(r) {
    return '#' + r.map(x => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
  }
  function shade(hex, t) {
    const target = t >= 0 ? [255, 255, 255] : [0, 0, 0];
    const c = hex2rgb(hex), k = Math.abs(t);
    return rgb2hex(c.map((v, i) => v + (target[i] - v) * k));
  }
  // 每个宝石的切面配色：光从左上照射
  const GEM_FACETS = {};
  GEMS.forEach(g => {
    const base = g.color;
    GEM_FACETS[g.key] = {
      outline: g.border,
      f: [
        shade(base, 0.26), shade(base, 0.10), shade(base, -0.18), shade(base, -0.42),
        shade(base, -0.30), shade(base, 0.04), shade(base, 0.28), shade(base, 0.55),
      ],
      table: shade(base, 0.40),
      shine: shade(base, 0.85),
    };
  });
  const GEM_OUTER = [[20, 3], [32, 8], [37, 20], [32, 32], [20, 37], [8, 32], [3, 20], [8, 8]];
  const GEM_INNER = [[20, 12], [26, 14], [28, 20], [26, 26], [20, 28], [14, 26], [12, 20], [14, 14]];
  function pts(arr) { return arr.map(p => p[0] + ',' + p[1]).join(' '); }
  function gemSvg(key) {
    const F = GEM_FACETS[key];
    let s = '<svg class="sg-gem-svg" viewBox="0 0 40 40" aria-hidden="true">';
    s += '<polygon points="' + pts(GEM_OUTER) + '" fill="' + F.outline + '"/>';
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      s += '<polygon points="' + pts([GEM_OUTER[i], GEM_OUTER[j], GEM_INNER[j], GEM_INNER[i]]) + '" fill="' + F.f[i] + '"/>';
    }
    s += '<polygon points="' + pts(GEM_INNER) + '" fill="' + F.table + '"/>';
    s += '<polygon points="' + pts([GEM_INNER[7], GEM_INNER[0], [20, 20]]) + '" fill="' + F.shine + '" opacity="0.9"/>';
    s += '<polygon points="' + pts([GEM_INNER[6], GEM_INNER[7], [20, 20]]) + '" fill="' + F.shine + '" opacity="0.45"/>';
    if (key === 'gold') {
      s += '<polygon points="20,13 22,18 27,20 22,22 20,27 18,22 13,20 18,18" fill="' + F.shine + '" opacity="0.95"/>';
    }
    s += '</svg>';
    return s;
  }

  // 每张牌模板：cost=成本(颜色->数量), discount=买到后永久抵扣的颜色, points=胜利分
  const CARD_POOL = [
    // 1 分牌
    { cost: { white: 1, blue: 1, green: 1 }, discount: 'red',   points: 1 },
    { cost: { blue: 1, green: 1, red: 1 },   discount: 'black', points: 1 },
    { cost: { green: 1, red: 1, black: 1 },  discount: 'white', points: 1 },
    { cost: { red: 1, black: 1, white: 1 },  discount: 'blue',  points: 1 },
    { cost: { black: 1, white: 1, blue: 1 }, discount: 'green', points: 1 },
    { cost: { white: 2, blue: 1 },           discount: 'green', points: 1 },
    { cost: { blue: 2, red: 1 },             discount: 'black', points: 1 },
    { cost: { green: 2, black: 1 },          discount: 'white', points: 1 },
    { cost: { red: 2, white: 1 },            discount: 'blue',  points: 1 },
    { cost: { black: 2, green: 1 },          discount: 'red',   points: 1 },
    // 2 分牌
    { cost: { white: 2, blue: 2, green: 1 }, discount: 'red',   points: 2 },
    { cost: { blue: 2, green: 2, red: 1 },   discount: 'black', points: 2 },
    { cost: { green: 2, red: 2, black: 1 },  discount: 'white', points: 2 },
    { cost: { red: 2, black: 2, white: 1 },  discount: 'blue',  points: 2 },
    { cost: { black: 2, white: 2, blue: 1 }, discount: 'green', points: 2 },
    { cost: { white: 3, green: 2 },          discount: 'blue',  points: 2 },
    { cost: { blue: 3, red: 2 },             discount: 'green', points: 2 },
    { cost: { green: 3, black: 2 },          discount: 'red',   points: 2 },
    // 3 分牌
    { cost: { white: 3, blue: 3, green: 2 }, discount: 'red',   points: 3 },
    { cost: { blue: 3, green: 3, red: 2 },   discount: 'black', points: 3 },
    { cost: { green: 3, red: 3, black: 2 },  discount: 'white', points: 3 },
    { cost: { red: 3, black: 3, white: 2 },  discount: 'blue',  points: 3 },
    { cost: { black: 3, white: 3, blue: 2 }, discount: 'green', points: 3 },
    { cost: { white: 4, green: 3 },          discount: 'blue',  points: 3 },
  ];

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function emptyGems() {
    const o = {}; GEM_KEYS.forEach(k => o[k] = 0); return o;
  }
  function gemTotal(gems) {
    return GEM_KEYS.reduce((s, k) => s + (gems[k] || 0), 0);
  }

  function createGame(opts) {
    opts = opts || {};
    const targetScore = opts.targetScore || 15;
    const playerName = opts.playerName || '你';
    const onEnd = typeof opts.onEnd === 'function' ? opts.onEnd : function () {};

    let state = null;
    let root = null;
    let ended = false;

    function newState() {
      return {
        bank: { white: 7, blue: 7, green: 7, red: 7, black: 7, gold: 5 },
        deck: shuffle(CARD_POOL).map((c, i) => Object.assign({}, c, { id: 'c' + i })),
        market: [],           // 场上 4 张明牌
        player: { gems: emptyGems(), cards: [], reserved: [], score: 0 },
        ai:     { gems: emptyGems(), cards: [], reserved: [], score: 0 },
        turn: 'player',
        phase: 'normal',      // normal | take | reserve
        takeSel: [],
        reserveFrom: null,    // 'market' | 'reserved'
        moves: 0,
        log: [],
        message: '你的回合：拿宝石 / 买卡 / 预留卡牌',
      };
    }

    function drawToMarket() {
      while (state.market.length < 4 && state.deck.length) {
        state.market.push(state.deck.pop());
      }
    }

    function discounts(side) {
      const d = {}; COLOR_KEYS.forEach(k => d[k] = 0);
      state[side].cards.forEach(c => { if (c.discount) d[c.discount] += 1; });
      return d;
    }

    // 实际需要支付的宝石（已扣折扣）
    function payableCost(side, card) {
      const d = discounts(side);
      const need = {};
      COLOR_KEYS.forEach(k => {
        const base = (card.cost && card.cost[k]) || 0;
        need[k] = Math.max(0, base - (d[k] || 0));
      });
      return need;
    }

    function canAfford(side, card) {
      const need = payableCost(side, card);
      const gems = state[side].gems;
      let total = 0;
      COLOR_KEYS.forEach(k => { total += Math.max(0, need[k] - (gems[k] || 0)); });
      return total <= (gems.gold || 0);
    }

    function payForCard(side, card) {
      const need = payableCost(side, card);
      const gems = state[side].gems;
      let goldNeeded = 0;
      COLOR_KEYS.forEach(k => {
        const use = Math.min(gems[k] || 0, need[k]);
        gems[k] -= use;
        state.bank[k] += use;
        goldNeeded += need[k] - use;
      });
      gems.gold -= goldNeeded; // 黄金不归还银行（万能筹码消耗）
    }

    function scoreOf(side) {
      return state[side].cards.reduce((s, c) => s + c.points, 0);
    }

    function addLog(text) {
      state.log.unshift(text);
      if (state.log.length > 8) state.log.pop();
    }

    /* ---------- 玩家动作 ---------- */
    function takeGems(side, keys) {
      // 拿不同颜色的宝石，每种银行需 >=1
      keys.forEach(k => {
        if (state.bank[k] > 0) { state.bank[k] -= 1; state[side].gems[k] += 1; }
      });
    }

    function buyCard(side, card, fromReserved) {
      if (!canAfford(side, card)) return false;
      payForCard(side, card);
      state[side].cards.push(card);
      if (fromReserved) {
        const idx = state[side].reserved.findIndex(r => r.id === card.id);
        if (idx >= 0) state[side].reserved.splice(idx, 1);
      } else {
        const idx = state.market.findIndex(c => c && c.id === card.id);
        if (idx >= 0) state.market.splice(idx, 1);
        drawToMarket();
      }
      state[side].score = scoreOf(side);
      return true;
    }

    function reserveCard(side, card, fromReserved) {
      if (state[side].reserved.length >= 3) return false;
      if (fromReserved) return false;
      const idx = state.market.findIndex(c => c && c.id === card.id);
      if (idx < 0) return false;
      state.market.splice(idx, 1);
      state[side].reserved.push(card);
      if (state.bank.gold > 0) { state.bank.gold -= 1; state[side].gems.gold += 1; }
      drawToMarket();
      return true;
    }

    /* ---------- AI ---------- */
    function aiChooseAction() {
      const ai = state.ai;
      // 1) 先尝试买能买得起的、分数最高的卡（含预留牌）
      const candidates = [];
      state.market.forEach(c => { if (c && canAfford('ai', c)) candidates.push({ card: c, from: 'market' }); });
      ai.reserved.forEach(c => { if (canAfford('ai', c)) candidates.push({ card: c, from: 'reserved' }); });
      if (candidates.length) {
        candidates.sort((a, b) => b.card.points - a.card.points);
        const pick = candidates[0];
        buyCard('ai', pick.card, pick.from === 'reserved');
        addLog('电脑买下一张 ' + pick.card.points + ' 分卡' + (pick.from === 'reserved' ? '（预留牌）' : ''));
        return;
      }
      // 2) 预留高价值卡（分数>=2 且预留位未满）
      const high = state.market.filter(c => c && c.points >= 2);
      if (ai.reserved.length < 3 && high.length && Math.random() < 0.35) {
        const pick = high.sort((a, b) => b.points - a.points)[0];
        reserveCard('ai', pick, false);
        addLog('电脑预留了一张 ' + pick.points + ' 分卡');
        return;
      }
      // 3) 拿 3 个不同颜色宝石：优先自己买得起的卡所缺的颜色
      const want = {};
      COLOR_KEYS.forEach(k => want[k] = 0);
      const targets = state.market.filter(Boolean);
      targets.forEach(c => {
        const need = payableCost('ai', c);
        COLOR_KEYS.forEach(k => { if (need[k] > (ai.gems[k] || 0)) want[k] += c.points; });
      });
      const avail = COLOR_KEYS.filter(k => state.bank[k] > 0);
      // 黄金不足时优先补黄金
      avail.sort((a, b) => want[b] - want[a]);
      let picks = avail.slice(0, 3);
      if (!picks.length && state.bank.gold > 0) picks = ['gold'];
      takeGems('ai', picks);
      addLog('电脑拿走了 ' + picks.map(k => GEM_MAP[k].name).join('、'));
    }

    function endTurn() {
      state.moves += 1;
      state.player.score = scoreOf('player');
      state.ai.score = scoreOf('ai');
      if (state.player.score >= targetScore || state.ai.score >= targetScore) {
        finish(); return;
      }
      // 电脑回合
      state.turn = 'ai';
      render();
      setTimeout(function () {
        if (ended) return;
        aiChooseAction();
        state.ai.score = scoreOf('ai');
        state.turn = 'player';
        state.moves += 1;
        if (state.ai.score >= targetScore || state.player.score >= targetScore) {
          finish(); return;
        }
        if (state.deck.length === 0 && state.market.filter(Boolean).length === 0) {
          finish(); return;
        }
        state.phase = 'normal';
        state.takeSel = [];
        state.message = '你的回合：拿宝石 / 买卡 / 预留卡牌';
        render();
      }, 520);
    }

    function finish() {
      ended = true;
      const p = scoreOf('player');
      const a = scoreOf('ai');
      const win = p > a || (p === a && state.player.cards.length <= state.ai.cards.length);
      state.message = win ? '🎉 你赢了！' : '电脑获胜，再接再厉！';
      render();
      // 触发结算回调
      setTimeout(function () {
        onEnd({ win: win, playerScore: p, aiScore: a, playerName: playerName, moves: state.moves, targetScore: targetScore });
      }, 300);
    }

    /* ---------- 渲染 ---------- */
    function gemChip(k, count, extraClass) {
      const g = GEM_MAP[k];
      return '<span class="sg-gem ' + (extraClass || '') + '" title="' + g.name + '">' +
        gemSvg(k) + (count != null ? '<b>' + count + '</b>' : '') + '</span>';
    }

    function gemRow(gems, showZero) {
      return GEM_KEYS.map(k => {
        const n = gems[k] || 0;
        if (!showZero && n === 0) return '';
        return gemChip(k, n);
      }).join('');
    }

    function cardHtml(card, idx, context) {
      if (!card) return '<div class="sg-card sg-slot">牌库已空</div>';
      const need = payableCost('player', card);
      const afford = canAfford('player', card);
      const costHtml = COLOR_KEYS.filter(k => need[k] > 0).map(k => {
        const owned = state.player.gems[k] || 0;
        const short = owned < need[k];
        return gemChip(k, need[k], short ? 'sg-need' : 'sg-have');
      }).join('');
      const dColor = GEM_MAP[card.discount] ? GEM_MAP[card.discount].color : '#cbd5e1';
      const act = context === 'reserved' ? 'data-act="buy-reserved" data-idx="' + idx + '"'
        : 'data-act="buy-market" data-idx="' + idx + '"';
      const clickable = state.turn === 'player' && state.phase === 'normal' ? '' : 'sg-locked';
      return '<div class="sg-card ' + (afford ? 'sg-afford' : '') + ' ' + clickable + '" ' + act + '>' +
        '<div class="sg-card-top"><span class="sg-pts">' + card.points + ' 分</span>' +
        '<span class="sg-disc" title="买到后永久抵扣 ' + (GEM_MAP[card.discount] ? GEM_MAP[card.discount].name : '') + '">' +
        '<span class="sg-disc-dot" style="background:' + dColor + '"></span>−1</span></div>' +
        '<div class="sg-card-cost">' + (costHtml || '<span class="sg-free">免费</span>') + '</div>' +
        '</div>';
    }

    function render() {
      if (!root) return;
      const bank = state.bank;
      const player = state.player;
      const ai = state.ai;

      const bankGems = GEM_KEYS.map(k => {
        const g = GEM_MAP[k];
        const sel = state.takeSel.indexOf(k) >= 0;
        const disabled = bank[k] <= 0 ? 'sg-empty' : '';
        const pickable = (state.phase === 'take' && bank[k] > 0) ? 'sg-pickable' : '';
        return '<button class="sg-gem sg-bank-gem ' + disabled + ' ' + pickable + ' ' + (sel ? 'sg-selected' : '') + '" ' +
          'data-act="take" data-gem="' + k + '" title="' + g.name + '">' +
          gemSvg(k) + '<b>' + bank[k] + '</b></button>';
      }).join('');

      const marketHtml = state.market.map((c, i) => cardHtml(c, i, 'market')).join('');
      const reservedHtml = player.reserved.length
        ? player.reserved.map((c, i) => cardHtml(c, i, 'reserved')).join('')
        : '<div class="sg-empty-hint">暂无预留牌</div>';

      let actionHtml = '';
      if (state.turn === 'player') {
        if (state.phase === 'normal') {
          actionHtml =
            '<button class="btn btn-ghost" data-act="phase-take">💎 拿宝石</button>' +
            '<button class="btn btn-ghost" data-act="phase-reserve">🃏 预留卡牌</button>' +
            '<span class="sg-tip">直接点下方明牌即可购买</span>';
        } else if (state.phase === 'take') {
          actionHtml =
            '<button class="btn btn-primary" data-act="confirm-take">确认拿取 (' + state.takeSel.length + '/3)</button>' +
            '<button class="btn btn-ghost" data-act="cancel-phase">取消</button>' +
            '<span class="sg-tip">选择 1–3 个不同颜色的宝石</span>';
        } else if (state.phase === 'reserve') {
          actionHtml =
            '<button class="btn btn-ghost" data-act="cancel-phase">取消</button>' +
            '<span class="sg-tip">点击上方一张明牌进行预留（含 1 枚黄金）</span>';
        }
      } else {
        actionHtml = '<span class="sg-tip">电脑思考中…</span>';
      }

      const logHtml = state.log.slice(0, 4).map(l => '<div class="sg-log-line">' + esc(l) + '</div>').join('');

      root.innerHTML =
        '<div class="sg-game">' +
          '<div class="sg-scorebar">' +
            '<div class="sg-score-side"><span class="sg-who">🤖 电脑</span><span class="sg-score-num">' + ai.score + '</span></div>' +
            '<div class="sg-score-mid"><div class="sg-target">先到 ' + targetScore + ' 分获胜</div><div class="sg-vs">VS</div></div>' +
            '<div class="sg-score-side sg-score-me"><span class="sg-who">😎 ' + esc(playerName) + '</span><span class="sg-score-num">' + player.score + '</span></div>' +
          '</div>' +

          '<div class="sg-section sg-bank-section">' +
            '<div class="sg-section-title">宝石堆 <span class="sg-sub">点「拿宝石」后选择</span></div>' +
            '<div class="sg-bank">' + bankGems + '</div>' +
          '</div>' +

          '<div class="sg-section sg-market-section">' +
            '<div class="sg-section-title">明牌市场 <span class="sg-sub">点击购买 · 亮框=买得起</span></div>' +
            '<div class="sg-market">' + marketHtml + '</div>' +
          '</div>' +

          '<div class="sg-actionbar">' + actionHtml + '</div>' +
          '<div class="sg-message">' + esc(state.message) + '</div>' +

          '<div class="sg-panels">' +
            '<div class="sg-panel">' +
              '<div class="sg-panel-title">我的宝石</div>' +
              '<div class="sg-gems">' + gemRow(player.gems, true) + '</div>' +
              '<div class="sg-panel-title">我的卡牌 (' + player.cards.length + ') · 折扣</div>' +
              '<div class="sg-discounts">' + discountChips('player') + '</div>' +
              '<div class="sg-panel-title">预留牌 (' + player.reserved.length + '/3)</div>' +
              '<div class="sg-reserved">' + reservedHtml + '</div>' +
            '</div>' +
            '<div class="sg-panel sg-panel-ai">' +
              '<div class="sg-panel-title">电脑状态</div>' +
              '<div class="sg-gems">' + gemRow(ai.gems, false) + '</div>' +
              '<div class="sg-panel-title">电脑卡牌 (' + ai.cards.length + ') · 折扣</div>' +
              '<div class="sg-discounts">' + discountChips('ai') + '</div>' +
              '<div class="sg-panel-title">对局动态</div>' +
              '<div class="sg-log">' + (logHtml || '<div class="sg-log-line">对局开始</div>') + '</div>' +
            '</div>' +
          '</div>' +
        '</div>';

      bindEvents();
    }

    function discountChips(side) {
      const d = discounts(side);
      const parts = COLOR_KEYS.filter(k => d[k] > 0).map(k => gemChip(k, '−' + d[k]));
      return parts.length ? parts.join('') : '<span class="sg-empty-hint">暂无折扣</span>';
    }

    function esc(s) {
      return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function bindEvents() {
      root.querySelectorAll('[data-act]').forEach(el => {
        el.onclick = function () {
          if (state.turn !== 'player' || ended) return;
          const act = el.getAttribute('data-act');
          if (act === 'phase-take') {
            state.phase = 'take'; state.takeSel = [];
            state.message = '选择要拿的宝石（1–3 个不同颜色）';
            render();
          } else if (act === 'phase-reserve') {
            if (state.player.reserved.length >= 3) { state.message = '预留牌已达上限（3 张）'; render(); return; }
            state.phase = 'reserve';
            state.message = '点击一张明牌预留它';
            render();
          } else if (act === 'cancel-phase') {
            state.phase = 'normal'; state.takeSel = [];
            state.message = '你的回合：拿宝石 / 买卡 / 预留卡牌';
            render();
          } else if (act === 'take') {
            const k = el.getAttribute('data-gem');
            if (state.bank[k] <= 0) return;
            const i = state.takeSel.indexOf(k);
            if (i >= 0) state.takeSel.splice(i, 1);
            else if (state.takeSel.length < 3) state.takeSel.push(k);
            render();
          } else if (act === 'confirm-take') {
            if (!state.takeSel.length) { state.message = '请至少选择 1 个宝石'; render(); return; }
            takeGems('player', state.takeSel);
            addLog('你拿走了 ' + state.takeSel.map(k => GEM_MAP[k].name).join('、'));
            state.phase = 'normal'; state.takeSel = [];
            state.message = '已拿取宝石，轮到电脑';
            endTurn();
          } else if (act === 'buy-market') {
            const idx = parseInt(el.getAttribute('data-idx'), 10);
            const card = state.market[idx];
            if (!card || !canAfford('player', card)) { state.message = '宝石不够，买不起这张牌'; render(); return; }
            if (state.phase === 'reserve') {
              if (reserveCard('player', card, false)) {
                addLog('你预留了一张 ' + card.points + ' 分卡');
                state.message = '预留成功，轮到电脑';
                state.phase = 'normal';
                endTurn();
              }
              return;
            }
            if (state.phase !== 'normal') return;
            if (buyCard('player', card, false)) {
              addLog('你买下一张 ' + card.points + ' 分卡');
              state.message = '购买成功，轮到电脑';
              endTurn();
            }
          } else if (act === 'buy-reserved') {
            if (state.phase !== 'normal') return;
            const idx = parseInt(el.getAttribute('data-idx'), 10);
            const card = state.player.reserved[idx];
            if (!card || !canAfford('player', card)) { state.message = '宝石不够，买不起这张预留牌'; render(); return; }
            if (buyCard('player', card, true)) {
              addLog('你买下一张预留的 ' + card.points + ' 分卡');
              state.message = '购买成功，轮到电脑';
              endTurn();
            }
          }
        };
      });
    }

    return {
      start: function (mountEl) {
        root = mountEl;
        ended = false;
        state = newState();
        drawToMarket();
        state.message = '你的回合：拿宝石 / 买卡 / 预留卡牌';
        render();
      },
      destroy: function () { ended = true; if (root) root.innerHTML = ''; root = null; },
    };
  }

  global.Splendor = { createGame: createGame };
})(window);
