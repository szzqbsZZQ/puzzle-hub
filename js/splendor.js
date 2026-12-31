/* ============================================================
 * 璀璨宝石（Splendor）· 完整规则人机对战引擎
 * ------------------------------------------------------------
 * 规则：
 *  - 2 人局：五种宝石各 4 枚（玩家数+2），黄金 5 枚。
 *  - 发展卡三级牌库 40/30/20 张，每级随机翻 4 张明牌。
 *  - 贵族卡 10 张，开局抽 3 张（玩家数+1）；满足发展卡要求即自动获得。
 *  - 折扣：买 N 张某色卡，买卡时该色宝石成本减少 N。
 *  - 回合三选一：取宝石 / 购买发展卡 / 预定发展卡。
 *      · 取宝石：3 种不同颜色各 1 枚，或同色 2 枚（该色银行≥4）。
 *      · 购买：花宝石（黄金万能）买卡，得分并可能获得贵族卡。
 *      · 预定：把明牌放到面前，得 1 枚黄金（有则给），最多 3 张。
 *  - 买/预定后从同等级牌堆补 1 张到空位（牌堆空则不补）。
 *  - 手持宝石+黄金上限 10，超出需丢弃。
 *  - 所有行动二次确认。先到 15 分后等本轮结束结算，同分买卡少者胜。
 *
 * 通过 window.Splendor.createGame({ targetScore, onEnd, playerName }) 暴露。
 * onEnd(result) => { win, playerScore, aiScore, playerName, moves, targetScore }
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

  /* ---------- 立体宝石 SVG 生成 ---------- */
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

  /* ============================================================
   * 原版数据（Space Cowboys《Splendor》基础版）
   * 90 张发展卡：一级 40 / 二级 30 / 三级 20，每色各 18 张
   * 10 位贵族：5 张 4+4 型、5 张 3+3+3 型，各值 3 分
   * ============================================================ */
  /* 原版 90 张发展卡（Space Cowboys 基础版，按等级分组） */
  const ORIGINAL_CARDS = [
    { discount: "black", cost: {"green": 1, "white": 1, "red": 1, "blue": 1}, tier: 1, points: 0 },
    { discount: "black", cost: {"green": 1, "white": 1, "red": 1, "blue": 2}, tier: 1, points: 0 },
    { discount: "black", cost: {"blue": 2, "red": 1, "white": 2}, tier: 1, points: 0 },
    { discount: "black", cost: {"blue": 2, "green": 2, "white": 3}, tier: 2, points: 1 },
    { discount: "black", cost: {"green": 2, "red": 1}, tier: 1, points: 0 },
    { discount: "black", cost: {"white": 2, "green": 2}, tier: 1, points: 0 },
    { discount: "black", cost: {"green": 3}, tier: 1, points: 0 },
    { discount: "black", cost: {"green": 3, "black": 2, "white": 3}, tier: 2, points: 1 },
    { discount: "black", cost: {"red": 3, "black": 1, "green": 1}, tier: 1, points: 0 },
    { discount: "black", cost: {"blue": 4}, tier: 1, points: 1 },
    { discount: "black", cost: {"green": 4, "red": 2, "blue": 1}, tier: 2, points: 2 },
    { discount: "black", cost: {"green": 5, "red": 3}, tier: 2, points: 2 },
    { discount: "black", cost: {"green": 5, "white": 3, "red": 3, "blue": 3}, tier: 3, points: 3 },
    { discount: "black", cost: {"white": 5}, tier: 2, points: 2 },
    { discount: "black", cost: {"black": 6}, tier: 2, points: 3 },
    { discount: "black", cost: {"red": 6, "black": 3, "green": 3}, tier: 3, points: 4 },
    { discount: "black", cost: {"red": 7}, tier: 3, points: 4 },
    { discount: "black", cost: {"red": 7, "black": 3}, tier: 3, points: 5 },
    { discount: "blue", cost: {"red": 1, "white": 1, "black": 1, "green": 1}, tier: 1, points: 0 },
    { discount: "blue", cost: {"red": 1, "black": 4, "white": 2}, tier: 2, points: 2 },
    { discount: "blue", cost: {"white": 1, "black": 2}, tier: 1, points: 0 },
    { discount: "blue", cost: {"green": 2, "black": 2}, tier: 1, points: 0 },
    { discount: "blue", cost: {"green": 2, "red": 2, "white": 1}, tier: 1, points: 0 },
    { discount: "blue", cost: {"green": 2, "red": 3, "blue": 2}, tier: 2, points: 1 },
    { discount: "blue", cost: {"red": 2, "white": 1, "black": 1, "green": 1}, tier: 1, points: 0 },
    { discount: "blue", cost: {"black": 3}, tier: 1, points: 0 },
    { discount: "blue", cost: {"blue": 3, "black": 3, "white": 6}, tier: 3, points: 4 },
    { discount: "blue", cost: {"green": 3, "red": 1, "blue": 1}, tier: 1, points: 0 },
    { discount: "blue", cost: {"green": 3, "black": 3, "blue": 2}, tier: 2, points: 1 },
    { discount: "blue", cost: {"red": 3, "white": 3, "black": 5, "green": 3}, tier: 3, points: 3 },
    { discount: "blue", cost: {"red": 4}, tier: 1, points: 1 },
    { discount: "blue", cost: {"blue": 5}, tier: 2, points: 2 },
    { discount: "blue", cost: {"white": 5, "blue": 3}, tier: 2, points: 2 },
    { discount: "blue", cost: {"blue": 6}, tier: 2, points: 3 },
    { discount: "blue", cost: {"white": 7}, tier: 3, points: 4 },
    { discount: "blue", cost: {"white": 7, "blue": 3}, tier: 3, points: 5 },
    { discount: "green", cost: {"red": 1, "white": 1, "black": 1, "blue": 1}, tier: 1, points: 0 },
    { discount: "green", cost: {"red": 1, "white": 1, "black": 2, "blue": 1}, tier: 1, points: 0 },
    { discount: "green", cost: {"blue": 2, "black": 1, "white": 4}, tier: 2, points: 2 },
    { discount: "green", cost: {"blue": 2, "red": 2}, tier: 1, points: 0 },
    { discount: "green", cost: {"green": 2, "red": 3, "white": 3}, tier: 2, points: 1 },
    { discount: "green", cost: {"red": 2, "black": 2, "blue": 1}, tier: 1, points: 0 },
    { discount: "green", cost: {"white": 2, "blue": 1}, tier: 1, points: 0 },
    { discount: "green", cost: {"blue": 3, "green": 1, "white": 1}, tier: 1, points: 0 },
    { discount: "green", cost: {"blue": 3, "black": 2, "white": 2}, tier: 2, points: 1 },
    { discount: "green", cost: {"red": 3}, tier: 1, points: 0 },
    { discount: "green", cost: {"red": 3, "white": 5, "black": 3, "blue": 3}, tier: 3, points: 3 },
    { discount: "green", cost: {"black": 4}, tier: 1, points: 1 },
    { discount: "green", cost: {"blue": 5, "green": 3}, tier: 2, points: 2 },
    { discount: "green", cost: {"green": 5}, tier: 2, points: 2 },
    { discount: "green", cost: {"blue": 6, "green": 3, "white": 3}, tier: 3, points: 4 },
    { discount: "green", cost: {"green": 6}, tier: 2, points: 3 },
    { discount: "green", cost: {"blue": 7}, tier: 3, points: 4 },
    { discount: "green", cost: {"blue": 7, "green": 3}, tier: 3, points: 5 },
    { discount: "red", cost: {"green": 1, "white": 1, "black": 1, "blue": 1}, tier: 1, points: 0 },
    { discount: "red", cost: {"green": 1, "black": 2, "white": 2}, tier: 1, points: 0 },
    { discount: "red", cost: {"green": 1, "white": 2, "black": 1, "blue": 1}, tier: 1, points: 0 },
    { discount: "red", cost: {"red": 1, "black": 3, "white": 1}, tier: 1, points: 0 },
    { discount: "red", cost: {"blue": 2, "green": 1}, tier: 1, points: 0 },
    { discount: "red", cost: {"red": 2, "black": 3, "white": 2}, tier: 2, points: 1 },
    { discount: "red", cost: {"red": 2, "black": 3, "blue": 3}, tier: 2, points: 1 },
    { discount: "red", cost: {"white": 2, "red": 2}, tier: 1, points: 0 },
    { discount: "red", cost: {"green": 3, "white": 3, "black": 3, "blue": 5}, tier: 3, points: 3 },
    { discount: "red", cost: {"white": 3}, tier: 1, points: 0 },
    { discount: "red", cost: {"white": 3, "black": 5}, tier: 2, points: 2 },
    { discount: "red", cost: {"blue": 4, "green": 2, "white": 1}, tier: 2, points: 2 },
    { discount: "red", cost: {"white": 4}, tier: 1, points: 1 },
    { discount: "red", cost: {"black": 5}, tier: 2, points: 2 },
    { discount: "red", cost: {"green": 6, "red": 3, "blue": 3}, tier: 3, points: 4 },
    { discount: "red", cost: {"red": 6}, tier: 2, points: 3 },
    { discount: "red", cost: {"green": 7}, tier: 3, points: 4 },
    { discount: "red", cost: {"green": 7, "red": 3}, tier: 3, points: 5 },
    { discount: "white", cost: {"blue": 1, "black": 1, "white": 3}, tier: 1, points: 0 },
    { discount: "white", cost: {"red": 1, "blue": 1, "black": 1, "green": 1}, tier: 1, points: 0 },
    { discount: "white", cost: {"red": 1, "blue": 1, "black": 1, "green": 2}, tier: 1, points: 0 },
    { discount: "white", cost: {"blue": 2, "black": 2}, tier: 1, points: 0 },
    { discount: "white", cost: {"green": 2, "black": 1, "blue": 2}, tier: 1, points: 0 },
    { discount: "white", cost: {"red": 2, "black": 1}, tier: 1, points: 0 },
    { discount: "white", cost: {"red": 2, "black": 2, "green": 3}, tier: 2, points: 1 },
    { discount: "white", cost: {"blue": 3}, tier: 1, points: 0 },
    { discount: "white", cost: {"blue": 3, "red": 3, "white": 2}, tier: 2, points: 1 },
    { discount: "white", cost: {"red": 3, "black": 6, "white": 3}, tier: 3, points: 4 },
    { discount: "white", cost: {"white": 3, "black": 7}, tier: 3, points: 5 },
    { discount: "white", cost: {"green": 4}, tier: 1, points: 1 },
    { discount: "white", cost: {"red": 4, "black": 2, "green": 1}, tier: 2, points: 2 },
    { discount: "white", cost: {"red": 5}, tier: 2, points: 2 },
    { discount: "white", cost: {"red": 5, "black": 3}, tier: 2, points: 2 },
    { discount: "white", cost: {"red": 5, "blue": 3, "black": 3, "green": 3}, tier: 3, points: 3 },
    { discount: "white", cost: {"white": 6}, tier: 2, points: 3 },
    { discount: "white", cost: {"black": 7}, tier: 3, points: 4 },
  ];

  const NOBLE_TEMPLATES = [
    { name: '玛丽·斯图亚特',   require: { green: 4, red: 4 },          points: 3 },
    { name: '马基雅维利',     require: { white: 4, blue: 4 },         points: 3 },
    { name: '伊莎贝拉一世',   require: { black: 4, white: 4 },        points: 3 },
    { name: '苏莱曼大帝',     require: { green: 4, blue: 4 },         points: 3 },
    { name: '亨利八世',       require: { red: 4, black: 4 },          points: 3 },
    { name: '查理五世',       require: { white: 3, red: 3, black: 3 },points: 3 },
    { name: '凯瑟琳·德·美第奇', require: { blue: 3, green: 3, red: 3 }, points: 3 },
    { name: '布列塔尼的安妮', require: { white: 3, blue: 3, green: 3 },points: 3 },
    { name: '伊丽莎白',       require: { white: 3, blue: 3, black: 3 },points: 3 },
    { name: '弗朗索瓦一世',   require: { green: 3, red: 3, black: 3 }, points: 3 },
  ];

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  /** 从原版卡表按等级取牌并洗牌 */
  function buildDeck(tier) {
    return shuffle(ORIGINAL_CARDS.filter(c => c.tier === tier).map((c, i) =>
      Object.assign({}, c, { id: 't' + tier + '-' + i, cost: Object.assign({}, c.cost) })));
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
    // 联机模式：旧 2 人 mySide='player'/'ai'；新多人 net.online=true，mySide='host'/'guest'
    const net = opts.net && opts.net.enabled ? {
      enabled: true,
      online: !!opts.net.online,
      mySide: opts.net.mySide === 'ai' ? 'ai' : (opts.net.mySide === 'guest' ? 'guest' : 'host'),
      mySeat: typeof opts.net.mySeat === 'number' ? opts.net.mySeat : 0,
      oppName: opts.net.oppName || '对手',
      spectator: !!opts.net.spectator,
      onState: typeof opts.net.onState === 'function' ? opts.net.onState : function () {},
      onCommand: typeof opts.net.onCommand === 'function' ? opts.net.onCommand : function () {},
    } : null;
    const online = !!(net && net.online);
    const isGuest = !!(net && (net.mySide === 'ai' || net.mySide === 'guest'));
    const isHost = !isGuest;
    const mySeat = online ? net.mySeat : 0;
    const spectator = !!(net && net.spectator);

    // 本地多人同屏 / 联机多人：2~4 位玩家轮流坐「当前行动者」席位，aiSeats 指定由 AI 托管的空席
    const local = opts.local && opts.local.count >= 2 ? {
      count: Math.min(4, opts.local.count),
      names: (opts.local.names || []).slice(0, 4),
      seat: 0,
      seats: [],
      online: online,
      aiSeats: (opts.local.aiSeats || []).slice(0, 4),
    } : null;
    if (local) {
      while (local.names.length < local.count) local.names.push('玩家 ' + (local.names.length + 1));
    }

    let state = null;
    let root = null;
    let mountEl = null;
    let actionBar = null;
    let ended = false;
    let timers = [];
    const oppLabel = net ? net.oppName : '电脑';
    function curName() { return local ? local.names[local.seat] : playerName; }
    function oppText() { return local ? (local.count > 2 ? '其他玩家' : local.names[(local.seat + 1) % local.count]) : oppLabel; }
    function blankSeat() { return { gems: emptyGems(), cards: [], reserved: [], nobles: [], score: 0 }; }
    function syncLocalSeat() {
      if (!local) return;
      state.player.score = scoreOf('player');
      local.seats[local.seat] = JSON.parse(JSON.stringify(state.player));
    }
    function loadLocalSeat(i) {
      state.player = JSON.parse(JSON.stringify(local.seats[i] || blankSeat()));
      state.ai = blankSeat();
    }
    function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
    function clearTimers() { timers.forEach(clearTimeout); timers = []; }

    /** 导出到线路：旧 2 人 guest 互换 player/ai；新多人携带当前席位与私有座位快照 */
    function exportState() {
      if (online && local) syncLocalSeat();
      const s = JSON.parse(JSON.stringify(state));
      if (online && local) {
        s._seat = local.seat;
        s._seats = JSON.parse(JSON.stringify(local.seats));
        return s;
      }
      if (net && net.mySide === 'ai') {
        const t = s.player; s.player = s.ai; s.ai = t;
        s.turn = s.turn === 'player' ? 'ai' : 'player';
      }
      return s;
    }
    /** 从线路导入 */
    function importState(raw) {
      const s = JSON.parse(JSON.stringify(raw));
      if (online && local) return s;
      if (net && net.mySide === 'ai') {
        const t = s.player; s.player = s.ai; s.ai = t;
        s.turn = s.turn === 'player' ? 'ai' : 'player';
      }
      return s;
    }

    function newState() {
      const bank = {}; COLOR_KEYS.forEach(k => bank[k] = 4); bank.gold = 5;
      return {
        bank: bank,
        decks: { 1: buildDeck(1), 2: buildDeck(2), 3: buildDeck(3) },
        market: { 1: [], 2: [], 3: [] },
        nobles: shuffle(NOBLE_TEMPLATES).slice(0, 3).map((n, i) => Object.assign({}, n, { id: 'n' + i })),
        player: { gems: emptyGems(), cards: [], reserved: [], nobles: [], score: 0 },
        ai:     { gems: emptyGems(), cards: [], reserved: [], nobles: [], score: 0 },
        turn: 'player',
        phase: 'normal',       // normal | take | reserve | discard
        takeMode: null,        // 'diff' | 'same'
        takeSel: [],
        pending: null,         // { type:'buy'|'reserve'|'take', ... } 二次确认
        discardLeft: 0,
        pendingWin: false,
        moves: 0,
        log: [],
        message: '你的回合：取宝石 / 购买发展卡 / 预定发展卡',
      };
    }

    function fillMarket(tier) {
      // 固定 4 个槽位：买走/预定哪一格就只补那一格，其余牌留在原位，不整体进位
      const mk = state.market[tier];
      while (mk.length < 4) mk.push(null);
      for (let i = 0; i < 4; i++) {
        if (!mk[i] && state.decks[tier].length) mk[i] = state.decks[tier].pop();
      }
    }
    function fillAllMarkets() { [1, 2, 3].forEach(fillMarket); }

    function discounts(side) {
      const d = {}; COLOR_KEYS.forEach(k => d[k] = 0);
      state[side].cards.forEach(c => { if (c.discount) d[c.discount] += 1; });
      return d;
    }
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
      let short = 0;
      COLOR_KEYS.forEach(k => { short += Math.max(0, need[k] - (gems[k] || 0)); });
      return short <= (gems.gold || 0);
    }
    // 支付：普通宝石与黄金都归还银行（真实规则）。返回是否成功
    function payForCard(side, card) {
      if (!canAfford(side, card)) return false;
      const need = payableCost(side, card);
      const gems = state[side].gems;
      let goldNeeded = 0;
      COLOR_KEYS.forEach(k => {
        const use = Math.min(gems[k] || 0, need[k]);
        gems[k] -= use; state.bank[k] += use;
        goldNeeded += need[k] - use;
      });
      if (goldNeeded > 0) {
        const useGold = Math.min(gems.gold, goldNeeded);
        gems.gold -= useGold; state.bank.gold += useGold;
      }
      return true;
    }
    function scoreOf(side) {
      return state[side].cards.reduce((s, c) => s + (c.points || 0), 0) +
             state[side].nobles.reduce((s, n) => s + (n.points || 0), 0);
    }
    function addLog(text) {
      // 联机/本地多人：把“你/电脑”换成真实昵称，日志与视角无关
      if (net && !local) {
        text = String(text).replace(/你/g, playerName).replace(/电脑/g, net.oppName);
      } else if (local) {
        text = String(text).replace(/你/g, curName());
      }
      state.log.unshift(text);
      if (state.log.length > 8) state.log.pop();
    }

    /* ---------- 贵族卡：满足条件自动获得 / 多重选择 ---------- */
    function eligibleNobles(side, extraCard) {
      const owned = state[side];
      const colorCount = {}; COLOR_KEYS.forEach(k => colorCount[k] = 0);
      owned.cards.forEach(c => { if (c.discount) colorCount[c.discount] += 1; });
      if (extraCard && extraCard.discount) colorCount[extraCard.discount] += 1;
      return state.nobles.filter(n => Object.keys(n.require).every(k => colorCount[k] >= n.require[k]));
    }
    function checkNobles(side, extraCard, chosenId) {
      const elig = eligibleNobles(side, extraCard);
      if (!elig.length) return [];
      // 原版：每回合最多获得 1 位贵族（同时满足多位时任选其一）
      const n = (chosenId && elig.find(x => x.id === chosenId)) || elig[0];
      const i = state.nobles.indexOf(n);
      if (i >= 0) state.nobles.splice(i, 1);
      state[side].nobles.push(n);
      return [n];
    }

    /* ---------- 核心动作 ---------- */
    function takeGems(side, keys, countEach) {
      keys.forEach(k => {
        const take = Math.min(countEach, state.bank[k]);
        state.bank[k] -= take; state[side].gems[k] += take;
      });
    }
    function buyCard(side, card, fromReserved, chosenNobleId) {
      if (!payForCard(side, card)) return false;
      if (fromReserved) {
        const idx = state[side].reserved.findIndex(r => r.id === card.id);
        if (idx >= 0) state[side].reserved.splice(idx, 1);
      } else {
        const tier = card.tier;
        const idx = state.market[tier].findIndex(c => c && c.id === card.id);
        if (idx >= 0) { state.market[tier][idx] = null; fillMarket(tier); }
      }
      state[side].cards.push(card);
      const got = checkNobles(side, card, chosenNobleId);
      state[side].score = scoreOf(side);
      got.forEach(n => addLog((side === 'player' ? '你' : '电脑') + '获得贵族卡 +' + n.points + ' 分'));
      return true;
    }
    /** 预定发展卡：card 为市场明牌；若传 tier 则从该等级牌堆顶盲抽一张 */
    function reserveCard(side, card, blindTier) {
      if (state[side].reserved.length >= 3) return false;
      let picked = card;
      if (blindTier) {
        if (!state.decks[blindTier] || !state.decks[blindTier].length) return false;
        picked = state.decks[blindTier].pop();
      } else {
        const tier = picked && picked.tier;
        const idx = state.market[tier] ? state.market[tier].findIndex(c => c && c.id === picked.id) : -1;
        if (idx < 0) return false;
        state.market[tier][idx] = null;
        fillMarket(tier);
      }
      state[side].reserved.push(picked);
      // 原版：预定是获得黄金的唯一途径；黄金不足时仍可预定
      if (state.bank.gold > 0) { state.bank.gold -= 1; state[side].gems.gold += 1; }
      return picked;
    }

    /* ---------- 10 枚上限：AI 自动丢弃 ---------- */
    function aiTrimGems(side) {
      side = side || 'ai';
      const ai = state[side];
      while (gemTotal(ai.gems) > 10) {
        const d = discounts(side);
        let best = null, bestScore = Infinity;
        COLOR_KEYS.concat(['gold']).forEach(k => {
          if (ai.gems[k] <= 0) return;
          const useless = (k === 'gold' ? 0 : d[k]) - ai.gems[k];
          if (useless < bestScore) { bestScore = useless; best = k; }
        });
        if (!best) break;
        ai.gems[best] -= 1; state.bank[best] += 1;
      }
    }

    /* ---------- AI（side 可为 'ai' 或本地/联机 'player' 席位） ---------- */
    function aiChooseAction(side) {
      side = side || 'ai';
      const ai = state[side];
      const who = side === 'ai' && !local ? '电脑' : curName();
      // 1) 买能买得起的高分卡（含预留牌）
      const candidates = [];
      [1, 2, 3].forEach(t => state.market[t].forEach(c => { if (c && canAfford(side, c)) candidates.push({ card: c, from: 'market' }); }));
      ai.reserved.forEach(c => { if (canAfford(side, c)) candidates.push({ card: c, from: 'reserved' }); });
      if (candidates.length) {
        candidates.sort((a, b) => b.card.points - a.card.points);
        const pick = candidates[0];
        buyCard(side, pick.card, pick.from === 'reserved');
        addLog(who + '买下一张 ' + pick.card.points + ' 分卡');
        return;
      }
      // 2) 预留高价值卡（分数≥2，预留位未满，黄金有，随机）
      const high = [];
      [1, 2, 3].forEach(t => state.market[t].forEach(c => { if (c && c.points >= 2) high.push(c); }));
      if (ai.reserved.length < 3 && state.bank.gold > 0 && high.length && Math.random() < 0.4) {
        const pick = high.sort((a, b) => b.points - a.points)[0];
        if (reserveCard(side, pick)) { addLog(who + '预留了一张 ' + pick.points + ' 分卡'); return; }
      }
      // 3) 取宝石
      const want = {}; COLOR_KEYS.forEach(k => want[k] = 0);
      [1, 2, 3].forEach(t => state.market[t].forEach(c => {
        if (!c) return;
        const need = payableCost(side, c);
        COLOR_KEYS.forEach(k => { if (need[k] > (ai.gems[k] || 0)) want[k] += c.points + 1; });
      }));
      const sameCandidates = COLOR_KEYS.filter(k => state.bank[k] >= 4 && want[k] >= 3);
      if (sameCandidates.length && gemTotal(ai.gems) <= 8) {
        const k = sameCandidates.sort((a, b) => want[b] - want[a])[0];
        takeGems(side, [k], 2);
        addLog(who + '拿走 2 枚' + GEM_MAP[k].name);
      } else {
        const avail = COLOR_KEYS.filter(k => state.bank[k] > 0);
        avail.sort((a, b) => want[b] - want[a]);
        const picks = avail.slice(0, 3);
        if (picks.length) takeGems(side, picks, 1);
        // 原版：黄金只能通过「保留发展卡」获得，不能直接拿取
        addLog(who + '拿走了 ' + (picks.length ? picks.map(k => GEM_MAP[k].name).join('、') : '宝石'));
      }
      aiTrimGems(side);
    }

    /* ---------- 回合推进 ---------- */
    function endTurn() {
      state.moves += 1;
      state.player.score = scoreOf('player');
      state.ai.score = scoreOf('ai');
      if (state.player.score >= targetScore) state.pendingWin = true;
      state.pending = null;
      if (local) {
        syncLocalSeat();
        // 本地多人：任一玩家达目标分或牌堆空 → 结算
        const reached = local.seats.some(s => s.score >= targetScore);
        if (reached || noCardsLeft()) { finishLocal(); return; }
        // 交接给下一位真人
        const nextSeat = (local.seat + 1) % local.count;
        state.turn = 'player';
        state.phase = 'normal'; state.takeMode = null; state.takeSel = [];
        state.message = local.names[nextSeat] + ' 的回合';
        const goNext = () => {
          if (ended) return;
          local.seat = nextSeat;
          loadLocalSeat(nextSeat);
          state._seat = local.seat;
          if (local.aiSeats && local.aiSeats[local.seat]) {
            state.message = curName() + '（电脑托管）思考中…';
            render();
            later(() => {
              if (ended) return;
              aiChooseAction('player');
              state.player.score = scoreOf('player');
              addLog(curName() + '完成行动');
              endTurn();
            }, 420);
            return;
          }
          state.message = curName() + ' 的回合：取宝石 / 购买发展卡 / 预定发展卡';
          render();
        };
        if (online) { goNext(); return; }
        render();
        GameUI.handover(local.names[nextSeat], GameUI.COLORS[nextSeat], '下一位玩家请接手，其余人暂时回避屏幕').then(goNext);
        return;
      }
      if (net) {
        // 联机：把回合交给对手，广播状态，不运行 AI。
        const wasFinal = !!state._netFinal; // 对手上一步已达目标分
        state.turn = 'ai';
        state.phase = 'normal'; state.takeMode = null; state.takeSel = [];
        if (wasFinal || noCardsLeft()) { finish(); return; } // 对手已完成最后一轮 → 结算
        if (state.pendingWin) state._netFinal = true;        // 本方达目标，给对手最后一轮
        state.message = '等待 ' + net.oppName + ' 行动…';
        render();
        net.onState(exportState());
        return;
      }
      state.turn = 'ai';
      render();
      later(function () {
        if (ended) return;
        aiChooseAction();
        state.ai.score = scoreOf('ai');
        state.moves += 1;
        if (state.pendingWin || state.ai.score >= targetScore) { finish(); return; }
        if (noCardsLeft()) { finish(); return; }
        state.turn = 'player';
        state.phase = 'normal'; state.takeMode = null; state.takeSel = [];
        state.message = '你的回合：取宝石 / 购买发展卡 / 预定发展卡';
        render();
      }, 560);
    }
    function noCardsLeft() {
      return [1, 2, 3].every(t => state.decks[t].length === 0 && state.market[t].filter(Boolean).length === 0);
    }
    /** 原版胜负：分高者胜；同分买卡少者胜；再同则手牌宝石少者胜 */
    function decideWinner() {
      const p = scoreOf('player');
      const a = scoreOf('ai');
      if (p !== a) return p > a;
      const pc = state.player.cards.length, ac = state.ai.cards.length;
      if (pc !== ac) return pc < ac;
      const pg = gemTotal(state.player.gems), ag = gemTotal(state.ai.gems);
      if (pg !== ag) return pg < ag;
      return true; // 完全相同视为平局，双方都判胜
    }
    function finish() {
      if (ended) return;
      ended = true;
      const p = scoreOf('player');
      const a = scoreOf('ai');
      const win = decideWinner();
      state.message = win ? '🎉 你赢了！' : (net ? net.oppName : '电脑') + '获胜，再接再厉！';
      render();
      if (net) {
        // 只标记结束；各端用镜像后的本地 state 自行计算胜负，避免视角串味
        state._over = true;
        net.onState(exportState());
      }
      later(function () {
        onEnd({ win: win, playerScore: p, aiScore: a, playerName: playerName, moves: state.moves, targetScore: targetScore });
      }, 300);
    }

    /** 本地多人 / 联机多人：按所有座位分数决出胜者 */
    function finishLocal() {
      if (ended) return;
      ended = true;
      syncLocalSeat();
      const ranked = local.seats.map((s, i) => ({ i: i, score: scoreOfSeat(s), name: local.names[i] }))
        .sort((a, b) => b.score - a.score);
      state.message = '🏆 ' + ranked[0].name + ' 获胜！';
      state._over = true;
      render();
      notifyLocalEnd(ranked);
    }
    function notifyLocalEnd(ranked) {
      const mine = ranked.find(r => r.i === mySeat) || ranked[0];
      later(function () {
        onEnd({
          win: ranked[0].i === mySeat,
          playerScore: mine.score,
          aiScore: ranked[0] ? ranked[0].score : 0,
          scoreText: ranked.map(r => r.name + ' ' + r.score).join(' · '),
          playerName: mine.name, moves: state.moves, targetScore: targetScore, local: !online,
        });
      }, 300);
    }
    function scoreOfSeat(s) {
      return s.cards.reduce((a, c) => a + (c.points || 0), 0) + s.nobles.reduce((a, n) => a + (n.points || 0), 0);
    }

    /** 联机：接收房主广播的状态，渲染；若含结算标记则触发 onEnd */
    function applyState(raw) {
      if (!raw) return;
      state = importState(raw);
      if (online && local) {
        local.seat = typeof raw._seat === 'number' ? raw._seat : 0;
        local.seats = raw._seats ? JSON.parse(JSON.stringify(raw._seats)) : [];
        render();
        if (state._over && !ended) {
          ended = true;
          const ranked = local.seats.map((s, i) => ({ i: i, score: scoreOfSeat(s), name: local.names[i] }))
            .sort((a, b) => b.score - a.score);
          notifyLocalEnd(ranked);
        }
        return;
      }
      render();
      if (state._over && !ended) {
        ended = true;
        const p = scoreOf('player');
        const a = scoreOf('ai');
        const win = decideWinner();
        later(function () {
          onEnd({ win: win, playerScore: p, aiScore: a, playerName: playerName, moves: state.moves, targetScore: targetScore });
        }, 300);
      }
    }

    /** 玩家完成动作后统一检查 10 枚上限 */
    function afterPlayerAction() {
      if (gemTotal(state.player.gems) > 10) {
        state.discardLeft = gemTotal(state.player.gems) - 10;
        state.phase = 'discard';
        state.message = '宝石超过 10 枚，请丢弃 ' + state.discardLeft + ' 枚';
        render();
        return false;
      }
      endTurn();
      return true;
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
    function requireChips(req) {
      return COLOR_KEYS.filter(k => req[k] > 0).map(k => gemChip(k, req[k])).join('');
    }
    /* 内联矢量图标：贵族皇冠 / 发展卡牌（替代 emoji，避免与宝石混淆） */
    const SVG_CROWN = '<svg class="sg-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18h18L22.5 7l-5.5 4L12 4 7 11 1.5 7 3 18z" fill="currentColor"/><rect x="4" y="19" width="16" height="2" rx="1" fill="currentColor"/></svg>';
    const SVG_CARD = '<svg class="sg-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="13" height="18" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M19 6l1 1v13a2 2 0 0 1-2 2H7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="10.5" cy="13" r="2.2" fill="currentColor"/></svg>';
    function discBadge(k, n) {
      const g = GEM_MAP[k] || { color: '#94a3b8', name: k };
      return '<span class="sg-disc-chip" style="--dc:' + g.color + (n ? '' : ';opacity:.28') + '" title="' + g.name + '折扣 ×' + n + '">' + n + '</span>';
    }
    function cardHtml(card, idx, ctx) {
      const where = ctx.where; // 'market' | 'reserved' | 'noble'
      if (where === 'noble') {
        return '<div class="sg-noble ' + (ctx.claimed ? 'sg-noble-claimed' : '') + '">' +
          '<div class="sg-noble-head"><span class="sg-noble-pts">' + SVG_CROWN + ' +' + card.points + '</span></div>' +
          (card.name ? '<div class="sg-noble-name">' + esc(card.name) + '</div>' : '') +
          '<div class="sg-noble-req">需要 ' + requireChips(card.require) + '</div>' +
          (ctx.claimed ? '<div class="sg-noble-tag">已获得</div>' : '') + '</div>';
      }
      if (!card) return '<div class="sg-card sg-slot">牌库已空</div>';
      const need = payableCost('player', card);
      const afford = canAfford('player', card);
      const costHtml = COLOR_KEYS.filter(k => need[k] > 0).map(k => {
        const owned = state.player.gems[k] || 0;
        const short = owned < need[k];
        return gemChip(k, need[k], short ? 'sg-need' : 'sg-have');
      }).join('');
      const dColor = GEM_MAP[card.discount] ? GEM_MAP[card.discount].color : '#cbd5e1';
      const act = where === 'reserved' ? 'data-act="buy-reserved" data-idx="' + idx + '"'
        : 'data-act="buy-market" data-tier="' + card.tier + '" data-idx="' + idx + '"';
      const clickable = state.turn === 'player' && state.phase === 'normal' && !spectator ? '' : 'sg-locked';
      return '<div class="sg-card ' + (afford ? 'sg-afford' : '') + ' ' + clickable + '" ' + act + '>' +
        '<div class="sg-card-top"><span class="sg-pts">' + card.points + ' 分</span>' +
        '<span class="sg-disc" title="' + (GEM_MAP[card.discount] ? GEM_MAP[card.discount].name : '') + '折扣 −1">' +
        '<span class="sg-disc-ico" style="--dc:' + dColor + '">−1</span></span></div>' +
        '<div class="sg-card-cost">' + (costHtml || '<span class="sg-free">免费</span>') + '</div>' +
        '<div class="sg-card-tier">Lv.' + card.tier + '</div>' +
        '</div>';
    }

    function render() {
      if (online && local) state._seat = local.seat;
      if (!root || !state) return;
      let contentEl = root.querySelector('.sg-root-content');
      if (!contentEl) { root.innerHTML = '<div class="sg-root-content"></div>'; contentEl = root.querySelector('.sg-root-content'); }
      const bank = state.bank, player = state.player, ai = state.ai;

      const bankGems = GEM_KEYS.map(k => {
        const g = GEM_MAP[k];
        const sel = state.takeSel.indexOf(k) >= 0;
        const disabled = bank[k] <= 0 ? 'sg-empty' : '';
        let pickable = '';
        if (state.phase === 'take' && k !== 'gold' && bank[k] > 0) pickable = 'sg-pickable';
        return '<button class="sg-gem sg-bank-gem ' + disabled + ' ' + pickable + ' ' + (sel ? 'sg-selected' : '') + '" ' +
          'data-act="take" data-gem="' + k + '" title="' + g.name + ' ×' + bank[k] + '">' +
          gemSvg(k) + '<b>' + bank[k] + '</b></button>';
      }).join('');

      // 参考图3：Lv3 在上、Lv1 在下；最左列可随机预定对应等级发展卡
      const tierHtml = [3, 2, 1].map(t => {
        const cards = state.market[t].map((c, i) => cardHtml(c, i, { where: 'market' })).join('');
        const left = state.decks[t].length;
        const canRand = state.turn === 'player' && state.phase === 'normal' && !spectator &&
          state.player.reserved.length < 3 && left > 0;
        const randBtn = '<button class="sg-card sg-random-card" data-act="reserve-random" data-tier="' + t + '"' +
          (canRand ? '' : ' disabled') + ' title="从 Lv.' + t + ' 牌堆随机预定一张发展卡，并获得 1 枚黄金">' +
          '<span class="sg-random-head">随机预定</span>' +
          '<span class="sg-random-back">Lv.' + t + '</span>' +
          '<span class="sg-random-left">余 ' + left + '</span>' +
          '</button>';
        return '<div class="sg-tier"><div class="sg-tier-title">Lv.' + t + ' <span class="sg-sub">牌库 ' + left + ' · 每级翻 4 张</span></div>' +
          '<div class="sg-tier-cards">' + randBtn + cards + '</div></div>';
      }).join('');

      const nobleHtml = state.nobles.length
        ? state.nobles.map((n, i) => cardHtml(n, i, { where: 'noble', claimed: false })).join('')
        : '<div class="sg-empty-hint">贵族卡已被领取</div>';
      const myNobleHtml = player.nobles.length
        ? player.nobles.map((n, i) => cardHtml(n, i, { where: 'noble', claimed: true })).join('') : '';
      const aiNobleHtml = ai.nobles.length
        ? ai.nobles.map((n, i) => cardHtml(n, i, { where: 'noble', claimed: true })).join('') : '';

      const reservedHtml = player.reserved.length
        ? player.reserved.map((c, i) => cardHtml(c, i, { where: 'reserved' })).join('')
        : '<div class="sg-empty-hint">暂无预留牌（最多 3 张）</div>';

      let actionHtml = '';
      if (state.turn === 'player' && !ended) {
        if (state.phase === 'normal') {
          actionHtml =
            '<button class="btn btn-ghost" data-act="phase-take">💎 取宝石</button>' +
            '<button class="btn btn-ghost" data-act="phase-reserve">🃏 预定发展卡</button>' +
            '<span class="sg-tip">直接点发展卡购买</span>';
        } else if (state.phase === 'take') {
          const sel = state.takeSel || [];
          const isSame = state.takeMode === 'same' && sel.length === 1;
          let hint;
          if (isSame) hint = '已选同色 2 枚（' + GEM_MAP[sel[0]].name + '×2）';
          else if (sel.length >= 3) hint = '已选 3 种不同颜色各 1 枚';
          else hint = '点宝石选择：不同色最多 3 种，再点同色一次可改拿 2 枚（银行≥4）· 已选 ' + sel.length + '/3';
          actionHtml =
            '<span class="sg-tip sg-take-hint">' + hint + '</span>' +
            '<button class="btn btn-primary" data-act="ask-take">确认拿取</button>' +
            '<button class="btn btn-ghost" data-act="cancel-phase">取消</button>';
        } else if (state.phase === 'reserve') {
          actionHtml = '<button class="btn btn-ghost" data-act="cancel-phase">取消</button>' +
            '<span class="sg-tip">点一张明牌预定，或盲抽牌堆顶：</span>' +
            '<button class="btn btn-ghost btn-sm" data-act="reserve-deck" data-tier="1">盲抽 Lv1</button>' +
            '<button class="btn btn-ghost btn-sm" data-act="reserve-deck" data-tier="2">盲抽 Lv2</button>' +
            '<button class="btn btn-ghost btn-sm" data-act="reserve-deck" data-tier="3">盲抽 Lv3</button>';
        } else if (state.phase === 'discard') {
          actionHtml = '<button class="btn btn-primary" data-act="discard-done" ' + (state.discardLeft > 0 ? 'disabled' : '') + '>完成丢弃</button>' +
            '<span class="sg-tip">还需丢弃 ' + state.discardLeft + ' 枚</span>';
        }
      } else if (!ended) {
        actionHtml = '<span class="sg-tip">' + (net ? '等待 ' + oppLabel + ' 行动…' : '电脑思考中…') + '</span>';
      }

      // 本地多人玩家条
      const localPlayersHtml = local
        ? '<div class="gu-players">' + local.names.map((nm, i) =>
            '<div class="gu-player-chip ' + (i === local.seat ? 'cur' : '') + '" style="--gu-c:' + GameUI.COLORS[i] + '">' +
              '<span class="gu-dot"></span>' + esc(nm) +
              '<small>' + (i === local.seat ? scoreOf('player') : scoreOfSeat(local.seats[i] || blankSeat())) + ' 分</small>' +
            '</div>').join('') + '</div>'
        : '';

      let confirmHtml = '';
      if (state.pending) {
        const p = state.pending;
        let desc = '';
        if (p.type === 'buy') desc = '确认花宝石购买这张 <b>' + p.card.points + ' 分</b>发展卡？';
        else if (p.type === 'reserve') desc = p.blindTier
          ? '确认从 <b>Lv.' + p.blindTier + '</b> 牌堆顶盲抽一张预定？' + (p.hadGold ? '将获得 1 枚黄金。' : '（黄金已空）')
          : '确认预定这张 <b>' + p.card.points + ' 分</b>发展卡？' + (p.hadGold ? '将获得 1 枚黄金。' : '（黄金已空）');
        else if (p.type === 'take') desc = '确认拿取 <b>' + p.keys.map(k => GEM_MAP[k].name + '×' + p.countEach).join('、') + '</b>？';
        confirmHtml = '<div class="sg-confirm"><span>⚠️ ' + desc + '</span>' +
          '<div><button class="btn btn-ghost btn-sm" data-act="confirm-no">取消</button>' +
          '<button class="btn btn-primary btn-sm" data-act="confirm-yes">确认执行</button></div></div>';
      }

      let discardHtml = '';
      if (state.phase === 'discard') {
        const chips = GEM_KEYS.filter(k => player.gems[k] > 0).map(k =>
          '<button class="sg-discard-chip" data-act="discard-gem" data-gem="' + k + '" title="点击丢弃 1 枚' + GEM_MAP[k].name + '">' +
          gemSvg(k) + '<b>' + player.gems[k] + '</b></button>').join('');
        discardHtml = '<div class="sg-discard-zone"><div class="panel-title">🗑️ 选择要丢弃的宝石（当前 ' + gemTotal(player.gems) + '/10）</div>' +
          '<div class="sg-discard-chips">' + chips + '</div></div>';
      }

      const logHtml = state.log.slice(0, 4).map(l => '<div class="sg-log-line">' + esc(l) + '</div>').join('');

      // 参考图4：下方展示所有玩家的宝石与发展卡折扣（上排折扣、下排手持宝石）
      const overviewSeats = local
        ? local.names.map((nm, i) => ({
            name: nm, isCur: i === local.seat,
            seat: i === local.seat ? player : (local.seats[i] || blankSeat()),
            score: i === local.seat ? scoreOf('player') : scoreOfSeat(local.seats[i] || blankSeat()),
          }))
        : [
            { name: playerName, isCur: true, seat: player, score: scoreOf('player') },
            { name: oppLabel, isCur: false, seat: ai, score: scoreOf('ai') },
          ];
      const overviewHtml = '<div class="sg-overview"><div class="sg-overview-title">玩家资源总览 <span class="sg-sub">左 · 贵族 ｜ 中 · 发展卡折扣（小卡片） / 手持宝石 ｜ 右 · 已预定发展卡</span></div>' +
        overviewSeats.map(s => {
          const d = {}; COLOR_KEYS.forEach(k => d[k] = 0);
          (s.seat.cards || []).forEach(c => { if (c.discount) d[c.discount] = (d[c.discount] || 0) + 1; });
          const reserved = (s.seat.reserved || []);
          const reservedN = reserved.length;
          const nobles = (s.seat.nobles || []);
          const nobleText = nobles.length ? nobles.map(n => n.name || '贵族卡').join('、') : '无';
          const reservedCards = reserved.map(c => {
            const col = GEM_MAP[c.discount] ? GEM_MAP[c.discount].color : '#64748b';
            return '<span class="sg-ov-card" style="--dc:' + col + '" title="预定发展卡：' + c.points + ' 分 · ' + (c.tier ? 'Lv.' + c.tier : '') + '">' +
              '<b>' + c.points + '</b><i>' + (c.tier ? 'Lv' + c.tier : '') + '</i></span>';
          }).join('');
          return '<div class="sg-overview-row ' + (s.isCur ? 'is-me' : '') + '">' +
            '<div class="sg-overview-who">' + esc(s.name) + ' <b>' + s.score + ' 分</b>' +
              '<div class="sg-overview-extra">' + SVG_CROWN + ' 贵族卡 ' + nobles.length + ' 张' + (nobles.length ? '：' + esc(nobleText) : '（无）') + '</div></div>' +
            '<div class="sg-overview-cols">' +
              '<div class="sg-overview-line sg-overview-disc" title="发展卡折扣（小卡片数量）">' + COLOR_KEYS.map(k => discBadge(k, d[k] || 0)).join('') + '</div>' +
              '<div class="sg-overview-line" title="手持宝石">' + GEM_KEYS.map(k => gemChip(k, (s.seat.gems && s.seat.gems[k]) || 0)).join('') + '</div>' +
            '</div>' +
            '<div class="sg-overview-reserved"><span class="sg-ovr-label">' + SVG_CARD + ' 预定 ' + reservedN + '/3</span>' +
              (reservedCards || '<span class="sg-empty-hint">暂无预定</span>') + '</div>' +
            '</div>';
        }).join('') + '</div>';

      contentEl.innerHTML =
        '<div class="sg-game">' +
          localPlayersHtml +
          '<div class="sg-scorebar">' +
            '<div class="sg-score-side"><span class="sg-who">' + (local ? '⏭️ 下一位 ' : (net ? '👤 ' : '🤖 ')) + esc(local ? local.names[(local.seat + 1) % local.count] : oppLabel) + '</span><span class="sg-score-num">' + (local ? scoreOfSeat(local.seats[(local.seat + 1) % local.count] || blankSeat()) : ai.score) + '</span>' +
              '<span class="sg-noble-mini">' + (local ? '' : (ai.nobles.length ? '👑×' + ai.nobles.length : '') + ' · 卡×' + ai.cards.length) + '</span></div>' +
            '<div class="sg-score-mid"><div class="sg-target">先到 ' + targetScore + ' 分获胜</div><div class="sg-vs">VS</div></div>' +
            '<div class="sg-score-side sg-score-me"><span class="sg-who">' + (local ? '🎴 ' : '😎 ') + esc(curName()) + '</span><span class="sg-score-num">' + player.score + '</span>' +
              '<span class="sg-noble-mini">' + (player.nobles.length ? '👑×' + player.nobles.length : '') + ' · 卡×' + player.cards.length + '</span></div>' +
          '</div>' +

          '<div class="sg-section sg-noble-section">' +
            '<div class="sg-section-title"><span class="sg-ico-crown">' + SVG_CROWN + '</span> 贵族卡 <span class="sg-sub">本局 3 张 · 满足条件自动获得 +3 分</span></div>' +
            '<div class="sg-nobles">' + nobleHtml + '</div>' +
          '</div>' +

          '<div class="sg-section sg-bank-section">' +
            '<div class="sg-section-title">宝石堆 <span class="sg-sub">五宝石各 4 · 黄金 5</span></div>' +
            '<div class="sg-bank">' + bankGems + '</div>' +
          '</div>' +

          '<div class="sg-section sg-tier-section">' +
            '<div class="sg-section-title">发展卡市场 <span class="sg-sub">三级牌库 · 每级翻 4 张 · 点卡购买</span></div>' +
            '<div class="sg-tiers">' + tierHtml + '</div>' +
          '</div>' +

          '<div class="sg-actionbar">' + actionHtml + '</div>' +
          overviewHtml +
          confirmHtml +
          '<div class="sg-message">' + esc(state.message) + '</div>' +
          discardHtml +

          '<div class="sg-panels">' +
            '<div class="sg-panel">' +
              '<div class="sg-panel-title">我的宝石 (' + gemTotal(player.gems) + '/10)</div>' +
              '<div class="sg-gems">' + gemRow(player.gems, true) + '</div>' +
              '<div class="sg-panel-title">我的发展卡 (' + player.cards.length + ') · 折扣</div>' +
              '<div class="sg-discounts">' + discountChips('player') + '</div>' +
              '<div class="sg-panel-title">我的贵族卡 (' + player.nobles.length + ')</div>' +
              '<div class="sg-nobles sg-nobles-small">' + (myNobleHtml || '<span class="sg-empty-hint">暂无</span>') + '</div>' +
              '<div class="sg-panel-title">预留牌 (' + player.reserved.length + '/3)</div>' +
              '<div class="sg-reserved">' + reservedHtml + '</div>' +
            '</div>' +
            '<div class="sg-panel sg-panel-ai">' +
              (local
                ? '<div class="sg-panel-title">🏆 各玩家积分</div>' +
                  local.names.map((nm, i) =>
                    '<div class="gu-player-chip ' + (i === local.seat ? 'cur' : '') + '" style="--gu-c:' + GameUI.COLORS[i] + ';margin:0 6px 6px 0">' +
                      '<span class="gu-dot"></span>' + esc(nm) +
                      '<small>' + (i === local.seat ? scoreOf('player') : scoreOfSeat(local.seats[i] || blankSeat())) + ' 分 · 卡×' + (i === local.seat ? player.cards.length : (local.seats[i] || blankSeat()).cards.length) + '</small>' +
                    '</div>').join('')
                : '<div class="sg-panel-title">' + esc(oppLabel) + '状态（宝石 ' + gemTotal(ai.gems) + '/10）</div>' +
                  '<div class="sg-gems">' + gemRow(ai.gems, false) + '</div>' +
                  '<div class="sg-panel-title">' + esc(oppLabel) + '发展卡 (' + ai.cards.length + ') · 折扣</div>' +
                  '<div class="sg-discounts">' + discountChips('ai') + '</div>' +
                  '<div class="sg-panel-title">' + esc(oppLabel) + '贵族卡 (' + ai.nobles.length + ')</div>' +
                  '<div class="sg-nobles sg-nobles-small">' + (aiNobleHtml || '<span class="sg-empty-hint">暂无</span>') + '</div>') +
              '<div class="sg-panel-title">对局动态</div>' +
              '<div class="sg-log">' + (logHtml || '<div class="sg-log-line">对局开始</div>') + '</div>' +
            '</div>' +
          '</div>' +
        '</div>';

      bindEvents();
      updateActionBar();
      if (online && isHost && state) net.onState(exportState());
    }

    /** 统一底部行动条点击分发 */
    function onBarPick(key) {
      if (spectator || ended || !state || state.turn !== 'player' || state.pending) return;
      if (online && isGuest) { net.onCommand('__bar', { key: key }); return; }
      handleBarPick(key);
    }
    function handleBarPick(key) {
      if (key === 'phase-take') {
        state.phase = 'take'; state.takeMode = null; state.takeSel = [];
        state.message = '点宝石选不同色（最多 3 种），再点已选色可改拿同色 2 枚（银行≥4）'; render();
      } else if (key === 'phase-buy') {
        state.phase = 'normal'; state.takeMode = null; state.takeSel = [];
        state.message = '点一张可购买的明牌，或点自己的预留牌购买'; render();
      } else if (key === 'phase-reserve') {
        if (state.player.reserved.length >= 3) { state.message = '预定已达上限（3 张）'; render(); return; }
        state.phase = 'reserve'; state.message = '点击一张明牌预定，或盲抽牌堆顶'; render();
      } else if (key === 'cancel-phase') {
        state.phase = 'normal'; state.takeMode = null; state.takeSel = [];
        state.message = '你的回合：取宝石 / 购买发展卡 / 预定发展卡'; render();
      }
    }

    /** 统一底部行动条（参考 game.hullqin.cn 的操作手感） */
    function updateActionBar() {
      if (!actionBar) return;
      const can = state && state.turn === 'player' && !ended && !state.pending && !spectator &&
        (!online || !isGuest || state._seat === mySeat);
      const ph = state ? state.phase : 'normal';
      const items = [
        { key: 'phase-take', icon: '💎', label: '取宝石', active: ph === 'take', disabled: !can },
        { key: 'phase-buy', icon: '💰', label: '购买发展卡', active: ph === 'normal', disabled: !can },
        { key: 'phase-reserve', icon: '💳', label: '预定发展卡', active: ph === 'reserve', disabled: !can || (state && state.player.reserved.length >= 3) },
      ];
      if (ph !== 'normal') items.push({ key: 'cancel-phase', icon: '❌', label: '放弃', disabled: !can || ph === 'discard' });
      actionBar.update(items);
    }

    function discountChips(side) {
      const d = discounts(side);
      const parts = COLOR_KEYS.filter(k => d[k] > 0).map(k => gemChip(k, '−' + d[k]));
      return parts.length ? parts.join('') : '<span class="sg-empty-hint">暂无折扣</span>';
    }
    function esc(s) {
      return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    /* ---------- 事件绑定 ---------- */
    function bindEvents() {
      const contentEl = root.querySelector('.sg-root-content') || root;
      contentEl.querySelectorAll('[data-act]').forEach(el => {
        el.onclick = function () {
          if (ended) return;
          const act = el.getAttribute('data-act');
          const attrs = {
            'data-gem': el.getAttribute('data-gem'),
            'data-tier': el.getAttribute('data-tier'),
            'data-idx': el.getAttribute('data-idx'),
          };
          if (spectator) return;
          if (online && isGuest) {
            if (!state || state._seat !== mySeat) return;
            net.onCommand(act, attrs);
            return;
          }
          handleClick(act, attrs);
        };
      });
    }
    function handleClick(act, attrs) {
      if (!state || ended || spectator) return;
      const el = { getAttribute: (k) => (attrs && attrs[k] != null ? attrs[k] : null) };

          // 二次确认：确认 / 取消（不需要轮到玩家也能点）
          if (act === 'confirm-yes') {
            const p = state.pending;
            if (!p) return;
            state.pending = null;
            if (p.type === 'buy') {
              const doBuy = (chosenNobleId) => {
                const ok = buyCard('player', p.card, p.from === 'reserved', chosenNobleId);
                if (ok) {
                  addLog('你买下一张 ' + p.card.points + ' 分卡');
                  state.message = '购买成功，轮到' + oppText();
                  afterPlayerAction();
                }
              };
              // 多重选择：同时满足多位贵族时，任选其一
              const elig = eligibleNobles('player', p.card);
              if (elig.length > 1) {
                GameUI.choose({
                  title: '👑 同时满足 ' + elig.length + ' 位贵族',
                  desc: '按原版规则每回合最多获得 1 位贵族，请选择要获得的贵族',
                  options: elig.map(n => ({
                    key: n.id, label: (n.name || '贵族') + ' · +' + n.points + ' 分',
                    sub: '需要 ' + Object.keys(n.require).map(k => GEM_MAP[k].name + '×' + n.require[k]).join('、'),
                  })),
                }).then(chosen => { if (chosen) doBuy(chosen); else render(); });
              } else {
                doBuy(null);
              }
            } else if (p.type === 'reserve') {
              const got = reserveCard('player', p.card, p.blindTier);
              if (got) {
                const goldTxt = state.bank.gold >= 0 && p.hadGold ? '并获得 1 枚黄金' : '';
                addLog('你预定了一张 ' + got.points + ' 分卡' + goldTxt);
                state.message = '预定成功，轮到' + oppText();
                state.phase = 'normal';
                afterPlayerAction();
              }
            } else if (p.type === 'take') {
              takeGems('player', p.keys, p.countEach);
              addLog('你拿走了 ' + p.keys.map(k => GEM_MAP[k].name + '×' + p.countEach).join('、'));
              state.phase = 'normal'; state.takeMode = null; state.takeSel = [];
              state.message = '已拿取宝石，轮到' + oppText();
              afterPlayerAction();
            }
            return;
          }
          if (act === 'confirm-no') { state.pending = null; render(); return; }

          if (state.turn !== 'player' || state.pending) return;

          if (act === 'phase-take') {
            state.phase = 'take'; state.takeMode = null; state.takeSel = [];
            state.message = '点宝石选不同色（最多 3 种），再点已选色可改拿同色 2 枚（银行≥4）'; render();
          } else if (act === 'phase-reserve') {
            if (state.player.reserved.length >= 3) { state.message = '预定已达上限（3 张）'; render(); return; }
            state.phase = 'reserve'; state.message = '点击一张明牌预定它'; render();
          } else if (act === 'cancel-phase') {
            state.phase = 'normal'; state.takeMode = null; state.takeSel = [];
            state.message = '你的回合：取宝石 / 购买发展卡 / 预定发展卡'; render();
          } else if (act === 'take') {
            // 统一拿宝石行动：点不同色凑 3 种；再次点已选色（银行≥4）自动切为同色 2 枚
            if (state.phase !== 'take') return;
            const k = el.getAttribute('data-gem');
            if (k === 'gold' || state.bank[k] <= 0) return;
            const sel = state.takeSel;
            const i = sel.indexOf(k);
            if (i >= 0) {
              if (state.bank[k] >= 4) { state.takeMode = 'same'; state.takeSel = [k]; }
              else { state.takeMode = 'diff'; sel.splice(i, 1); }
            } else {
              if (state.takeMode === 'same') { state.takeMode = 'diff'; state.takeSel = [k]; }
              else if (sel.length < 3) { state.takeMode = 'diff'; sel.push(k); }
              else { state.message = '最多选 3 种不同颜色；再点已选颜色可改为拿 2 枚'; }
            }
            render();
          } else if (act === 'ask-take') {
            // 单次确认：点「确认拿取」直接结算，不再叠加通用确认条
            const sel = state.takeSel || [];
            if (!sel.length) { state.message = '请先点选宝石'; render(); return; }
            let keys, countEach;
            if (state.takeMode === 'same' && sel.length === 1) {
              if (state.bank[sel[0]] < 4) { state.message = '该色银行不足 4 枚，不能拿 2 枚'; render(); return; }
              keys = [sel[0]]; countEach = 2;
            } else {
              // 原版：若场上不足 3 种颜色，可只取 2 种甚至 1 种
              const availColors = COLOR_KEYS.filter(k => state.bank[k] > 0).length;
              const need = Math.min(3, availColors);
              if (sel.length < need) { state.message = '需选满 ' + need + ' 种不同颜色（场上仅剩 ' + availColors + ' 种）'; render(); return; }
              keys = sel.slice(); countEach = 1;
            }
            takeGems('player', keys, countEach);
            addLog('你拿走了 ' + keys.map(k => GEM_MAP[k].name + '×' + countEach).join('、'));
            state.phase = 'normal'; state.takeMode = null; state.takeSel = [];
            state.message = '已拿取宝石，轮到' + oppText();
            afterPlayerAction();
          } else if (act === 'buy-market') {
            const t = parseInt(el.getAttribute('data-tier'), 10);
            const idx = parseInt(el.getAttribute('data-idx'), 10);
            const card = state.market[t][idx];
            if (!card) return;
            if (state.phase === 'reserve') {
              if (state.player.reserved.length >= 3) { state.message = '预定已达上限（3 张）'; render(); return; }
              state.pending = { type: 'reserve', card: card, from: 'market', hadGold: state.bank.gold > 0 };
              render();
              return;
            }
            if (state.phase !== 'normal') return;
            if (!canAfford('player', card)) { state.message = '宝石不够，买不起这张牌'; render(); return; }
            state.pending = { type: 'buy', card: card, from: 'market' };
            render();
          } else if (act === 'reserve-deck') {
            if (state.phase !== 'reserve') return;
            if (state.player.reserved.length >= 3) { state.message = '预定已达上限（3 张）'; render(); return; }
            const tier = parseInt(el.getAttribute('data-tier'), 10);
            if (!state.decks[tier] || !state.decks[tier].length) { state.message = '该等级牌库已空'; render(); return; }
            state.pending = { type: 'reserve', card: null, blindTier: tier, hadGold: state.bank.gold > 0 };
            render();
          } else if (act === 'reserve-random') {
            // 最左列的「随机预定」：无需先进入预定阶段，一键盲抽该等级牌堆顶
            if (state.phase !== 'normal') return;
            if (state.player.reserved.length >= 3) { state.message = '预定已达上限（3 张）'; render(); return; }
            const tier = parseInt(el.getAttribute('data-tier'), 10);
            if (!state.decks[tier] || !state.decks[tier].length) { state.message = '该等级牌库已空'; render(); return; }
            state.pending = { type: 'reserve', card: null, blindTier: tier, hadGold: state.bank.gold > 0 };
            render();
          } else if (act === 'buy-reserved') {
            if (state.phase !== 'normal') return;
            const idx = parseInt(el.getAttribute('data-idx'), 10);
            const card = state.player.reserved[idx];
            if (!card) return;
            if (!canAfford('player', card)) { state.message = '宝石不够，买不起这张预留牌'; render(); return; }
            state.pending = { type: 'buy', card: card, from: 'reserved' };
            render();
          } else if (act === 'discard-gem') {
            if (state.phase !== 'discard') return;
            const k = el.getAttribute('data-gem');
            if (player.gems[k] > 0 && state.discardLeft > 0) {
              player.gems[k] -= 1; state.bank[k] += 1; state.discardLeft -= 1;
              render();
            }
          } else if (act === 'discard-done') {
            if (state.phase !== 'discard' || state.discardLeft > 0) return;
            endTurn();
          }
    }

    /** 联机多人：房主执行访客命令 */
    function handleCommand(cmd) {
      if (!online || !isHost || !state || ended || !cmd) return;
      if (state._seat !== cmd.seat) return;
      if (cmd.t === '__bar') handleBarPick(cmd.key);
      else handleClick(cmd.t, cmd);
    }

    return {
      start: function (mountEl) {
        clearTimers();
        ended = false;
        if (mountEl) {
          mountEl.innerHTML = '';
          root = document.createElement('div');
          mountEl.appendChild(root);
          if (typeof GameUI !== 'undefined') actionBar = GameUI.actionBar(mountEl, onBarPick);
        } else { root = null; actionBar = null; }
        if (isGuest) {
          // 访客：等待房主发牌，不自行创建随机初始状态
          state = null;
          if (root) root.innerHTML = '<div class="net-wait">⏳ 等待房主开始对局…</div>';
          return;
        }
        state = newState();
        if (local) {
          local.seats = [];
          for (let i = 0; i < local.count; i++) local.seats.push(blankSeat());
          local.seat = 0;
          loadLocalSeat(0);
        }
        fillAllMarkets();
        state.message = curName() + ' 的回合：取宝石 / 购买发展卡 / 预定发展卡';
        render();
        if (net && !online) net.onState(exportState());
        if (local && !online) GameUI.handover(local.names[0], GameUI.COLORS[0], '第一位玩家请接手，开始本局').then(() => render());
      },
      applyState: applyState,
      handleCommand: handleCommand,
      getState: exportState,
      destroy: function () { clearTimers(); ended = true; if (actionBar) { actionBar.destroy(); actionBar = null; } if (root && root.parentNode) root.parentNode.innerHTML = ''; root = null; },
    };
  }

  global.Splendor = { createGame: createGame };
})(window);
