/* ============================================================
 * 石器时代（Stone Age）· 双人简化人机对战引擎
 * 纯前端，无依赖。通过 window.StoneAge.createGame({onEnd, playerName})
 * 创建对局，调用 game.start(mountEl) 开始。
 * onEnd(result) => { win, playerScore, aiScore, playerName, round }
 *
 * 规则要点：5 工人 / 12 食物开局；采集掷骰÷除数；工具最多 3 件；
 * 农田升农业、繁衍加人口；建筑 2 堆各 7 座；文明牌 36 张公开 4 张；
 * 每轮 派遣→结算→喂食；食物不足用资源抵或扣 10 分；
 * 建筑买空或文明牌无法补满时结束；文化平方套 + 人物倍率 + 资源计分。
 * 购买建筑/文明牌、喂食补缺均有二次确认。
 * ============================================================ */
(function (global) {
  'use strict';

  var esc = function (s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };
  var rnd = function (n) { return Math.floor(Math.random() * n); };
  var d6 = function () { return 1 + rnd(6); };
  var clone = function (o) { return JSON.parse(JSON.stringify(o)); };
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = rnd(i + 1); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  /* ---------- 静态数据 ---------- */
  var RES = [
    { key: 'wood', name: '木材', icon: '🌲', div: 3, pt: 3, color: '#16a34a' },
    { key: 'brick', name: '砖块', icon: '🧱', div: 4, pt: 4, color: '#ea580c' },
    { key: 'stone', name: '石材', icon: '🪨', div: 5, pt: 5, color: '#64748b' },
    { key: 'gold', name: '黄金', icon: '🟡', div: 6, pt: 6, color: '#e0a800' },
  ];
  var RESMAP = {}; RES.forEach(function (r) { RESMAP[r.key] = r; });
  var FOOD = { key: 'food', name: '食物', icon: '🍖', div: 2 };

  // 采集地点
  var GATHER = [
    { id: 'hunt', name: '狩猎场', icon: '🍖', res: 'food', div: 2, cap: 99 },
    { id: 'forest', name: '森林', icon: '🌲', res: 'wood', div: 3, cap: 7 },
    { id: 'brickyard', name: '砖场', icon: '🧱', res: 'brick', div: 4, cap: 7 },
    { id: 'quarry', name: '采石场', icon: '🪨', res: 'stone', div: 5, cap: 7 },
    { id: 'river', name: '河流淘金', icon: '🟡', res: 'gold', div: 6, cap: 7 },
  ];
  // 特殊地点
  var SPECIAL = [
    { id: 'workshop', name: '工具工坊', icon: '🔨', cap: 1, once: 1 },
    { id: 'farm', name: '农田', icon: '🌾', cap: 1, once: 1 },
    { id: 'breed', name: '繁衍小屋', icon: '👶', cap: 2, once: 2 },
  ];

  // 建筑模板（14 座，分 2 堆各 7）。指定资源建筑 + 自选资源建筑
  var BUILDING_TEMPLATES = [
    { name: '小屋', cost: { wood: 1, brick: 1 }, points: 2 },
    { name: '木屋', cost: { wood: 2, brick: 1 }, points: 3 },
    { name: '石屋', cost: { brick: 1, stone: 2 }, points: 4 },
    { name: '作坊', cost: { brick: 2, stone: 1 }, points: 4 },
    { name: '仓库', cost: { wood: 2, stone: 1 }, points: 4 },
    { name: '市场', cost: { wood: 1, brick: 1, gold: 1 }, points: 5 },
    { name: '塔楼', cost: { stone: 3 }, points: 5 },
    { name: '农场', cost: { wood: 2, brick: 2 }, points: 5 },
    { name: '神庙', cost: { stone: 2, gold: 1 }, points: 6 },
    { name: '宫殿', cost: { brick: 2, stone: 2, gold: 1 }, points: 9 },
    { name: '营地', any: 2 },
    { name: '村落', any: 4 },
    { name: '要塞', any: 4 },
    { name: '城镇', any: 5 },
  ];

  // 文明牌 reward 工厂
  function R_direct(o) { return { type: 'direct', food: o.food || 0, wood: o.wood || 0, brick: o.brick || 0, stone: o.stone || 0, gold: o.gold || 0, points: o.points || 0, agri: o.agri || 0, tool: o.tool || 0 }; }
  var CULTURES = [
    { key: 'pottery', name: '陶器' }, { key: 'medicine', name: '医药' },
    { key: 'writing', name: '文字' }, { key: 'weaving', name: '织造' },
    { key: 'sculpture', name: '雕塑' }, { key: 'sundial', name: '日晷' },
    { key: 'transport', name: '运输' }, { key: 'music', name: '音乐' },
  ];
  var CIV_REWARDS = [
    R_direct({ food: 3 }), { type: 'onetimetool', points: 2 },
    R_direct({ wood: 2 }), { type: 'anyres', count: 2 },
    R_direct({ points: 2 }), { type: 'produce', res: 'wood' },
    R_direct({ brick: 2 }), { type: 'backdraw' },
    { type: 'allpick' }, R_direct({ food: 2, points: 1 }),
    { type: 'onetimetool', points: 3 }, R_direct({ stone: 2 }),
    { type: 'anyres', count: 2 }, R_direct({ agri: 1 }),
    { type: 'produce', res: 'brick' }, R_direct({ gold: 1 }),
    { type: 'onetimetool', points: 4 }, R_direct({ food: 2, wood: 1 }),
    { type: 'produce', res: 'stone' }, { type: 'allpick' },
  ];
  // 生成 36 张文明牌
  function makeCivDeck() {
    var deck = [];
    var id = 0;
    // 16 张文化牌（8 种 ×2）
    for (var c = 0; c < CULTURES.length; c++) {
      for (var k = 0; k < 2; k++) {
        deck.push({ id: 'c' + (id++), kind: 'culture', culture: CULTURES[c].key, cname: CULTURES[c].name,
          tier: (id % 4) + 1, reward: CIV_REWARDS[id % CIV_REWARDS.length] });
      }
    }
    // 20 张人物牌：建筑/工具/农业/人口 各 5 张，倍率分布
    var personDefs = [
      { target: 'buildings', tname: '建筑家', mults: [1, 1, 2, 2, 3] },
      { target: 'tools', tname: '工匠', mults: [1, 1, 2, 2, 3] },
      { target: 'agri', tname: '农学家', mults: [1, 1, 2, 2, 3] },
      { target: 'workers', tname: '领袖', mults: [1, 1, 2, 2, 3] },
    ];
    personDefs.forEach(function (d) {
      d.mults.forEach(function (m, i) {
        deck.push({ id: 'p' + (id++), kind: 'person', target: d.target, mult: m,
          name: d.tname + (m > 1 ? '×' + m : ''), tier: ((id + i) % 4) + 1,
          reward: CIV_REWARDS[(id * 3) % CIV_REWARDS.length] });
      });
    });
    // 原版：文明牌为 36 张洗匀牌堆，费用按牌位 1~4 决定，不绑定在牌上
    return shuffle(deck);
  }

  /* ---------- 状态 ---------- */
  function makePlayer(name, isAI) {
    return {
      name: name, isAI: !!isAI,
      workers: 5, food: 12, score: 0, agriculture: 0,
      tools: [],            // 永久工具点数 [1..4]，最多 3
      oneTimeTools: [],     // 一次性工具点数
      pendingAnyRes: 0,     // 待领取任选资源
      res: { wood: 0, brick: 0, stone: 0, gold: 0 },
      buildings: [], civ: [], backCards: [],
      assign: {},           // 本轮派遣 { locId: count }
    };
  }
  function makeState(config) {
    var deck = makeCivDeck();
    var slots = [null, null, null, null];
    for (var t = 1; t <= 4; t++) {
      var initCard = deck.pop();
      if (initCard) { initCard.slotCost = t; slots[t - 1] = { card: initCard }; }
    }
    var bld = shuffle(BUILDING_TEMPLATES).slice(0, 14);
    var stacks = [ bld.slice(0, 7).map(function (b, i) { return Object.assign({ id: 'b' + i }, clone(b)); }),
                   bld.slice(7, 14).map(function (b, i) { return Object.assign({ id: 'B' + i }, clone(b)); }) ];
    var hostNm = (config.net && config.net.enabled) ? config.net.hostName || '玩家' : (config.playerName || '你');
    var guestNm = (config.net && config.net.enabled) ? config.net.guestName || '对手' : '电脑部落';
    var guestAI = !(config.net && config.net.enabled); // 联机时访客也是真人
    var lcfg = config.local && config.local.count >= 2 ? config.local : null;
    var players;
    if (lcfg) {
      var nms = (lcfg.names || []).slice(0, 5);
      while (nms.length < lcfg.count) nms.push('玩家 ' + (nms.length + 1));
      players = nms.map(function (nm, i) { return makePlayer(nm, !!(lcfg.aiSeats && lcfg.aiSeats[i])); });
    } else {
      players = [makePlayer(hostNm, false), makePlayer(guestNm, guestAI)];
    }
    return {
      round: 1, startPlayer: 0, phase: 'assign',
      players: players,
      activeIdx: 0,       // 本地多人：当前操作的真人索引
      assignIdx: 0,       // 本地多人：当前正在派遣的真人索引
      civDeck: deck, civSlots: slots, stacks: stacks,
      toolStock: { 1: 3, 2: 3, 3: 3, 4: 3 }, // 原版工具点数 1~4，取最高可用
      gameEndPending: false, ended: false,
      log: [], pendingDecision: null,
      netAssignDone: (config.net && config.net.enabled) ? [false, false] : null,
      netFeed: (config.net && config.net.enabled) ? { pi: 0, done: [false, false] } : null,
    };
  }

  /* ---------- 规则工具 ---------- */
  function totalRes(p) { return p.res.wood + p.res.brick + p.res.stone + p.res.gold; }
  function handTotal(p) { return totalRes(p) + p.food; }
  /** 原版：从工具堆取当前最高点数（1~4），永久工具上限 3 件，超出转一次性工具 */
  function takeTool(st, p) {
    var pts = 1;
    for (var v = 4; v >= 1; v--) { if (st.toolStock[v] > 0) { pts = v; break; } }
    if (st.toolStock[pts] > 0) st.toolStock[pts] -= 1;
    if (p.tools.length < 3) p.tools.push(pts);
    else p.oneTimeTools.push(pts);
    return pts;
  }
  function addTool(st, p, pts) {
    for (var i = 0; i < (pts || 1); i++) takeTool(st, p);
  }
  // 选择最优工具组合，使 floor((base+sum)/div) 最大，且用点最少
  function bestTools(base, div, p, usedPerm) {
    var perm = p.tools.map(function (v, i) { return { v: v, i: i, kind: 'p' }; }).filter(function (t) { return usedPerm.indexOf(t.i) < 0; });
    var once = p.oneTimeTools.map(function (v, i) { return { v: v, i: i, kind: 'o' }; });
    var all = perm.concat(once);
    var best = { out: Math.floor(base / div), use: [], add: 0 };
    var n = all.length;
    for (var mask = 0; mask < (1 << n); mask++) {
      var sum = 0, use = [];
      for (var b = 0; b < n; b++) if (mask & (1 << b)) { sum += all[b].v; use.push(all[b]); }
      var out = Math.floor((base + sum) / div);
      if (out > best.out || (out === best.out && sum < best.add)) {
        best = { out: out, use: use, add: sum };
      }
    }
    return best;
  }
  function consumeTools(p, use, usedPerm) {
    use.forEach(function (t) {
      if (t.kind === 'p') usedPerm.push(t.i);
      else {
        // 一次性工具：按值匹配删除
        var idx = p.oneTimeTools.indexOf(t.v); if (idx < 0) idx = 0;
        p.oneTimeTools.splice(idx, 1);
      }
    });
  }
  function cardCost(card) { return card.slotCost || card.tier || 1; }
  function canAffordCard(p, card) { return totalRes(p) >= cardCost(card); }
  function payCost(p, card) {
    var need = cardCost(card);
    var order = ['wood', 'brick', 'stone', 'gold'];
    for (var k = 0; k < need; k++) {
      var picked = null;
      for (var j = 0; j < order.length; j++) if (p.res[order[j]] > 0) { picked = order[j]; break; }
      if (picked) p.res[picked]--;
    }
    return need;
  }
  function canAffordBuilding(p, b) {
    if (!b.cost) return totalRes(p) >= b.any;
    for (var k in b.cost) if (p.res[k] < b.cost[k]) return false;
    return true;
  }
  function payBuilding(p, b, anyPlan) {
    if (b.cost) { for (var k in b.cost) p.res[k] -= b.cost[k]; return b.points; }
    var pts = 0;
    for (var r in anyPlan) { p.res[r] -= anyPlan[r]; pts += (anyPlan[r] || 0) * RESMAP[r].pt; }
    return pts;
  }
  function anyPlanScore(plan) {
    var s = 0, cnt = 0;
    for (var r in plan) { s += (plan[r] || 0) * RESMAP[r].pt; cnt += (plan[r] || 0); }
    return { score: s, count: cnt };
  }

  /* ---------- 终局计分 ---------- */
  function civEndScore(p) {
    var total = 0, detail = [];
    // 文化平方套
    var cc = {};
    p.civ.concat(p.backCards).forEach(function (c) { if (c.kind === 'culture') cc[c.culture] = (cc[c.culture] || 0) + 1; });
    var counts = Object.keys(cc).map(function (k) { return cc[k]; });
    var maxC = counts.length ? Math.max.apply(null, counts) : 0;
    var cultScore = 0;
    for (var layer = 1; layer <= maxC; layer++) {
      var kinds = counts.filter(function (n) { return n >= layer; }).length;
      cultScore += kinds * kinds;
    }
    if (cultScore) { total += cultScore; detail.push('文化 ' + cultScore); }
    // 人物倍率
    var mult = { buildings: 0, tools: 0, agri: 0, workers: 0 };
    p.civ.concat(p.backCards).forEach(function (c) { if (c.kind === 'person') mult[c.target] += c.mult; });
    var toolSum = p.tools.reduce(function (a, b) { return a + b; }, 0);
    var personScore = mult.buildings * p.buildings.length + mult.tools * toolSum +
      mult.agri * p.agriculture + mult.workers * p.workers;
    if (personScore) { total += personScore; detail.push('人物 ' + personScore); }
    // 背抽牌的文化/人物已计入上面；其直接奖励已在购买时结算
    return { score: total, detail: detail };
  }
  function finalScore(p) {
    var civ = civEndScore(p);
    var resScore = totalRes(p) + p.pendingAnyRes; // 未领任选资源按资源计分
    return {
      base: p.score,
      civ: civ.score, civDetail: civ.detail,
      res: resScore,
      total: p.score + civ.score + resScore,
      tiebreak: p.workers + p.agriculture + p.tools.reduce(function (a, b) { return a + b; }, 0),
    };
  }

  /* ============================================================
   * 游戏对象
   * ============================================================ */
  function createGame(opts) {
    var config = opts || {};
    var onEnd = typeof config.onEnd === 'function' ? config.onEnd : function () {};
    var pname = config.playerName || '你';
    var state = null, mount = null, mountWrap = null, actionBar = null, timers = [];
    var handoverBusy = false;
    // 本地多人同屏 / 联机多人：2~5 位真人，依次派遣/决策/喂食
    var local = config.local && config.local.count >= 2 ? {
      count: Math.min(5, config.local.count),
      names: (config.local.names || []).slice(0, 5),
      aiSeats: (config.local.aiSeats || []).slice(0, 5),
    } : null;
    if (local) while (local.names.length < local.count) local.names.push('玩家 ' + (local.names.length + 1));
    // 联机模式：host 为唯一权威（掷骰/结算）；guest 镜像状态并发送指令。
    var net = config.net && config.net.enabled ? {
      enabled: true,
      online: !!config.net.online,
      mySide: config.net.mySide === 'guest' ? 'guest' : 'host',
      mySeat: typeof config.net.mySeat === 'number' ? config.net.mySeat : 0,
      oppName: config.net.oppName || '对手',
      hostName: config.net.hostName || pname,
      guestName: config.net.guestName || '对手',
      onState: typeof config.net.onState === 'function' ? config.net.onState : function () {},
      onCommand: typeof config.net.onCommand === 'function' ? config.net.onCommand : function () {},
    } : null;
    var online = !!(net && net.online);
    var spectator = !!(net && net.spectator);
    var mySeat = online ? net.mySeat : 0;
    var amIOnlineGuest = !!(net && net.mySide === 'guest' && online);
    function isHost() { return !!(net && net.mySide === 'host' && !online); }
    function isGuest() { return !!(net && net.mySide === 'guest' && !online); } // 仅旧 2 人访客镜像模式
    function isNetHost() { return !!(net && net.mySide === 'host'); }
    function netEmit() { if (isNetHost() && state) net.onState(exportState()); }
    function localHandover(name, color, subtitle) {
      if (online) return Promise.resolve();
      return GameUI.handover(name, color, subtitle);
    }
    function onlineCmd(t, data) {
      if (amIOnlineGuest && net) net.onCommand(t, data);
    }
    function myActionSeat() {
      if (!state) return mySeat;
      if (state.pendingDecision && typeof state.pendingDecision.pi === 'number') return state.pendingDecision.pi;
      if (state.phase === 'assign') return state.assignIdx || 0;
      return state.activeIdx || 0;
    }

    /** 导出线路状态：guest 视角互换 players/startPlayer/resolveIdx/pendingDecision.pi */
    function exportState() {
      var s = JSON.parse(JSON.stringify(state));
      return s;
    }
    function importState(raw) {
      var s = JSON.parse(JSON.stringify(raw));
      if (isGuest()) {
        var t = s.players[0]; s.players[0] = s.players[1]; s.players[1] = t;
        if (typeof s.startPlayer === 'number') s.startPlayer = 1 - s.startPlayer;
        if (typeof s.resolveIdx === 'number') s.resolveIdx = 1 - s.resolveIdx;
        if (s.pendingDecision && typeof s.pendingDecision.pi === 'number') s.pendingDecision.pi = 1 - s.pendingDecision.pi;
        if (s.netAssignDone) { var d = s.netAssignDone[0]; s.netAssignDone[0] = s.netAssignDone[1]; s.netAssignDone[1] = d; }
        s.log = (s.log || []).map(function (m) {
          return String(m).replace(/电脑/g, '\u0001').replace(/你/g, s.players[0].name).replace(/\u0001/g, net.oppName);
        });
      }
      return s;
    }

    function later(fn, ms) { var t = setTimeout(fn, ms); timers.push(t); }
    function clearTimers() { timers.forEach(clearTimeout); timers = []; }
    function log(msg) {
      if (net && !online) msg = String(msg).replace(/你/g, (isHost() ? net.hostName : net.guestName)).replace(/电脑/g, net.oppName);
      state.log.unshift(msg); if (state.log.length > 30) state.log.pop();
    }
    function playerCount() { return state ? state.players.length : (local ? local.count : 2); }
    function P() { return state.players[state.activeIdx || 0]; }
    function A() { return state.players[1]; }
    function curName(p) { return local ? p.name : (p.isAI ? '电脑' : '你'); }

    /* ---------- 派遣合法性 ---------- */
    function locOccupant(locId) {
      // 返回 { player, count } 或 null
      for (var pi = 0; pi < playerCount(); pi++) {
        var a = state.players[pi].assign;
        if (a[locId] && a[locId] > 0) return { player: pi, count: a[locId] };
      }
      return null;
    }
    function specialUsedCount() {
      return ['workshop', 'farm', 'breed'].filter(function (id) { return !!locOccupant(id); }).length;
    }
    function locMaxFor(playerIdx, locId) {
      if (local) playerIdx = state.activeIdx || 0;
      var p = state.players[playerIdx];
      var rem = p.workers - Object.keys(p.assign).reduce(function (s, k) { return s + p.assign[k]; }, 0);
      if (rem <= 0) return 0;
      var occ = locOccupant(locId);
      var isGather = GATHER.some(function (g) { return g.id === locId; });
      var isSpecial = SPECIAL.some(function (s) { return s.id === locId; });
      var isCiv = locId.indexOf('civ') === 0;
      var isStack = locId.indexOf('stack') === 0;
      var cap;
      if (isGather) {
        if (locId === 'hunt') {
          // 狩猎场：双方共用 7 个圆环
          cap = 7 - (occ ? occ.count : 0);
        } else {
          // 2 人局：森林/泥地/采石场/河流，每位玩家每处最多 1 人（双方可同区各 1 人）
          cap = (p.assign[locId] || 0) >= 1 ? 0 : 1;
        }
      } else if (isSpecial) {
        var sp = SPECIAL.filter(function (x) { return x.id === locId; })[0];
        cap = occ ? 0 : sp.cap;
        if (!occ && specialUsedCount() >= 2) cap = 0; // 工坊/农田/繁衍合计最多占 2 处
        if (sp.id === 'breed') cap = rem >= 2 ? cap : 0; // 繁衍须一次派出 2 名
      } else if (isCiv || isStack) {
        cap = occ ? 0 : 1; // 每张文明牌/每座建筑仅容 1 人，全局独占
      } else cap = 0;
      return Math.min(rem, Math.max(0, cap));
    }

    /* ---------- 阶段：派遣 ---------- */
    function assignDone(playerIdx) {
      var p = state.players[playerIdx];
      return Object.keys(p.assign).reduce(function (s, k) { return s + p.assign[k]; }, 0) >= p.workers;
    }
    function finishAssign(fromAI) {
      if (!fromAI) {
        if (isHost()) {
          // 联机房主：等访客派遣完成再结算
          state.netAssignDone = state.netAssignDone || [false, false];
          state.netAssignDone[0] = true;
          state.message = '你已完成派遣，等待 ' + net.oppName + '…';
          render(); netEmit();
          if (state.netAssignDone[1]) startResolve();
          return;
        }
        if (isGuest()) {
          // 访客：把派遣指令发给房主
          net.onCommand('assign', { assign: P().assign });
          state.message = '已发送派遣，等待房主…';
          render();
          return;
        }
        // 本地多人：依次让每位真人派遣
        if (local) {
          var next = state.assignIdx + 1;
          if (next < playerCount()) {
            state.assignIdx = next;
            state.activeIdx = next;
            if (state.players[next].isAI) {
              render();
              later(function () { aiAssign(next); }, 350);
              return;
            }
            if (!online) handoverBusy = true;
            render();
            localHandover(state.players[next].name, GameUI.COLORS[next], '请派遣你的工人，完成后交给下一位').then(function () {
              handoverBusy = false;
              if (!state.ended) render();
            });
            return;
          }
          startResolve();
          return;
        }
        // 玩家完成派遣 → 轮到电脑派遣
        render();
        later(function () { aiAssign(); }, 350);
        return;
      }
      startResolve();
    }
    function startResolve() {
      state.phase = 'resolve';
      state.resolveIdx = 0;
      log('— 第 ' + state.round + ' 轮 · 结算行动 —');
      render();
      netEmit();
      later(resolveNext, 400);
    }

    /* ---------- 阶段：结算 ---------- */
    function resolveNext() {
      if (state.ended) return;
      if (state.resolveIdx >= playerCount()) { state.phase = 'feed'; startFeed(); return; }
      var pi = state.resolveIdx;
      if (local) state.activeIdx = pi;
      var p = state.players[pi];
      var keys = Object.keys(p.assign).filter(function (k) { return p.assign[k] > 0; });
      // 按：采集→工坊→农田→繁衍→建筑→文明 的顺序结算
      var order = { hunt: 0, forest: 1, brickyard: 2, quarry: 3, river: 4, workshop: 5, farm: 6, breed: 7 };
      keys.sort(function (a, b) {
        var oa = order[a] != null ? order[a] : (a.indexOf('stack') === 0 ? 8 : 9);
        var ob = order[b] != null ? order[b] : (b.indexOf('stack') === 0 ? 8 : 9);
        return oa - ob;
      });
      p._resolveQueue = keys.slice();
      p._usedPerm = [];
      p._resolveStep = 0;
      resolveStep(pi);
    }
    function resolveStep(pi) {
      if (state.ended) return;
      var p = state.players[pi];
      if (p._resolveStep >= p._resolveQueue.length) {
        p.assign = {};
        state.resolveIdx++;
        render();
        later(resolveNext, 350);
        return;
      }
      var locId = p._resolveQueue[p._resolveStep];
      var cnt = p.assign[locId];
      var g = GATHER.filter(function (x) { return x.id === locId; })[0];
      if (g) {
        var base = 0, dice = [];
        for (var i = 0; i < cnt; i++) { var d = d6(); dice.push(d); base += d; }
        var bt = bestTools(base, g.div, p, p._usedPerm);
        consumeTools(p, bt.use, p._usedPerm);
        var gain = bt.out;
        if (g.res === 'food') p.food += gain; else p.res[g.res] += gain;
        log((p.isAI ? '电脑' : '你') + '在' + g.name + '掷出 [' + dice.join(',') + ']=' + base +
          (bt.add ? ' +工具' + bt.add : '') + '，获得 ' + gain + ' ' + g.name.replace(/场|淘金/, ''));
      } else if (locId === 'workshop') {
        addTool(state, p, 1);
        log((p.isAI ? '电脑' : '你') + '在工坊获得/升级了工具 [' + p.tools.join(',') + ']');
      } else if (locId === 'farm') {
        p.agriculture = Math.min(10, p.agriculture + 1);
        log((p.isAI ? '电脑' : '你') + '开垦农田，农业升至 ' + p.agriculture);
      } else if (locId === 'breed') {
        p.workers = Math.min(10, p.workers + 1);
        log((p.isAI ? '电脑' : '你') + '繁衍了人口，工人增至 ' + p.workers);
      } else if (locId.indexOf('stack') === 0) {
        var si = locId === 'stack0' ? 0 : 1;
        if (p.isAI) { doBuyBuildingAI(pi, si, function () { nextResolveStep(pi); }); return; }
        state.pendingDecision = { kind: 'building', pi: pi, stackIndex: si };
        if (local) { state.activeIdx = pi; render(); localHandover(state.players[pi].name, GameUI.COLORS[pi], '轮到你做购买决策').then(function () { if (!state.ended && state.pendingDecision) render(); }); }
        else render();
        return; // 等待玩家决策
      } else if (locId.indexOf('civ') === 0) {
        var ci = parseInt(locId.slice(3), 10);
        if (p.isAI) { doBuyCivAI(pi, ci, function () { nextResolveStep(pi); }); return; }
        state.pendingDecision = { kind: 'civ', pi: pi, civIndex: ci };
        if (local) { state.activeIdx = pi; render(); localHandover(state.players[pi].name, GameUI.COLORS[pi], '轮到你做购买决策').then(function () { if (!state.ended && state.pendingDecision) render(); }); }
        else render();
        return;
      }
      nextResolveStep(pi);
    }
    function nextResolveStep(pi) {
      state.players[pi]._resolveStep++;
      render();
      later(function () { resolveStep(pi); }, 300);
    }

    /* ---------- 玩家购买决策（含二次确认） ---------- */
    function confirmBuyBuilding(stackIndex, anyPlan) {
      var d = state.pendingDecision; if (!d) return;
      var p = state.players[d.pi];
      var b = state.stacks[stackIndex][0];
      if (!b || !canAffordBuilding(p, b)) { showDecisionError('资源不足'); return; }
      if (anyPlan) {
        var ps = anyPlanScore(anyPlan);
        if (ps.count !== b.any) { showDecisionError('需支付恰好 ' + b.any + ' 个资源'); return; }
        for (var r in anyPlan) if (anyPlan[r] > p.res[r]) { showDecisionError('资源不足'); return; }
      }
      var pts = payBuilding(p, b, anyPlan);
      p.score += pts; p.buildings.push(b);
      state.stacks[stackIndex].shift();
      if (state.stacks[stackIndex].length === 0) state.gameEndPending = true;
      log('你建造了「' + b.name + '」，获得 ' + pts + ' 分');
      state.pendingDecision = null;
      nextResolveStep(d.pi);
    }
    function confirmBuyCiv(civIndex) {
      var d = state.pendingDecision; if (!d) return;
      var p = state.players[d.pi];
      var slot = state.civSlots[civIndex];
      if (!slot || !canAffordCard(p, slot.card)) { showDecisionError('资源不足'); return; }
      var card = slot.card;
      payCost(p, card);
      p.civ.push(card);
      applyReward(p, card, d.pi);
      log('你购买了文明牌「' + (card.cname || card.name) + '」');
      state.civSlots[civIndex] = null; // 本轮不补
      state.pendingDecision = null;
      nextResolveStep(d.pi);
    }
    function skipDecision() {
      var d = state.pendingDecision; if (!d) return;
      log('你放弃了这次购买');
      state.pendingDecision = null;
      nextResolveStep(d.pi);
    }
    var decisionErr = '';
    function showDecisionError(msg) { decisionErr = msg; render(); }

    /* ---------- 文明牌奖励 ---------- */
    function applyReward(p, card, pi) {
      var r = card.reward || {};
      if (r.type === 'direct') {
        p.food += r.food; RES.forEach(function (x) { p.res[x.key] += (r[x.key] || 0); });
        p.score += r.points; p.agriculture = Math.min(10, p.agriculture + r.agri);
        if (r.tool) addTool(state, p, r.tool);
      } else if (r.type === 'onetimetool') {
        p.oneTimeTools.push(r.points);
      } else if (r.type === 'anyres') {
        p.pendingAnyRes += r.count;
      } else if (r.type === 'produce') {
        var base = d6() + d6();
        var bt = bestTools(base, RESMAP[r.res].div, p, []);
        consumeTools(p, bt.use, []);
        p.res[r.res] += bt.out;
        log('掷 2 骰生产 [' + base + '] 获得 ' + bt.out + ' ' + RESMAP[r.res].name);
      } else if (r.type === 'backdraw') {
        var idx = rnd(state.civDeck.length);
        if (idx >= 0) { var c = state.civDeck.splice(idx, 1)[0]; p.backCards.push(c); }
      } else if (r.type === 'allpick') {
        // 掷玩家人数(2)骰，购买者先选，另一位后选
        var dice = [d6(), d6()];
        var myDie = dice[0]; // 玩家先选第一颗（简化：选点数较大者）
        if (dice[1] > myDie) myDie = dice[1];
        grantDie(p, myDie);
        var other = state.players[1 - pi];
        var otherDie = myDie === dice[0] ? dice[1] : dice[0];
        grantDie(other, otherDie);
        log('全员分配掷出 [' + dice.join(',') + ']');
      }
    }
    function grantDie(p, face) {
      if (face === 1) p.res.wood++;
      else if (face === 2) p.res.brick++;
      else if (face === 3) p.res.stone++;
      else if (face === 4) p.res.gold++;
      else if (face === 5) addTool(state, p, 1);
      else if (face === 6) p.agriculture = Math.min(10, p.agriculture + 1);
    }

    /* ---------- AI 购买 ---------- */
    function doBuyBuildingAI(pi, si, done) {
      var p = state.players[pi];
      var b = state.stacks[si] && state.stacks[si][0];
      if (b && canAffordBuilding(p, b)) {
        if (b.cost) { payBuilding(p, b, null); log('电脑建造了「' + b.name + '」+' + b.points + '分'); }
        else {
          var plan = {}; var left = b.any;
          ['gold', 'stone', 'brick', 'wood'].forEach(function (rk) { var take = Math.min(left, p.res[rk]); if (take > 0) { plan[rk] = take; left -= take; } });
          var pts = payBuilding(p, b, plan); log('电脑建造了「' + b.name + '」+' + pts + '分');
        }
        p.buildings.push(b); state.stacks[si].shift();
        if (state.stacks[si].length === 0) state.gameEndPending = true;
      } else log('电脑放弃了建造');
      later(done, 200);
    }
    function doBuyCivAI(pi, ci, done) {
      var p = state.players[pi];
      var slot = state.civSlots[ci];
      if (slot && canAffordCard(p, slot.card)) {
        var card = slot.card; payCost(p, card); p.civ.push(card); applyReward(p, card, pi);
        log('电脑购买了文明牌「' + (card.cname || card.name) + '」');
        state.civSlots[ci] = null;
      } else log('电脑放弃了购买文明牌');
      later(done, 200);
    }

    /* ---------- 阶段：喂食 ---------- */
    function startFeed() {
      log('— 第 ' + state.round + ' 轮 · 喂食部落 —');
      // 农业产出
      state.players.forEach(function (p) {
        var prod = p.agriculture; p.food += prod;
        if (prod) log((p.isAI ? '电脑' : '你') + '的农田产出 ' + prod + ' 食物');
      });
      if (local) {
        // 本地多人：从起始玩家开始逐个真人喂食
        state.activeIdx = state.startPlayer;
        beginFeedDecision(state.startPlayer);
        return;
      }
      if (isHost()) {
        // 联机：房主先喂自己，再由访客喂；逐个决策
        beginFeedDecision(0);
        return;
      }
      // AI 先自动决定喂食（单机）
      var ai = A();
      var aiNeed = ai.workers - ai.food;
      if (aiNeed > 0) {
        ai.food = 0;
        if (aiNeed >= 4 || totalRes(ai) < aiNeed) { ai.score -= 10; log('电脑食物不足，扣 10 分'); }
        else { payFoodWithRes(ai, aiNeed); log('电脑用 ' + aiNeed + ' 资源喂养部落'); }
      } else ai.food -= ai.workers;
      beginFeedDecision(0);
    }
    function beginFeedDecision(pi) {
      var me = state.players[pi];
      if (local) state.activeIdx = pi;
      if (me.isAI) {
        var aiNeed = me.workers - me.food;
        if (aiNeed > 0) {
          me.food = 0;
          if (aiNeed >= 4 || totalRes(me) < aiNeed) { me.score -= 10; log(me.name + '食物不足，扣 10 分'); }
          else { payFoodWithRes(me, aiNeed); log(me.name + '用 ' + aiNeed + ' 资源喂养部落'); }
        } else me.food -= me.workers;
        feedAdvance(pi);
        return;
      }
      var need = me.workers - me.food;
      if (need > 0) {
        state.pendingDecision = { kind: 'feed', need: need, pi: pi };
        render();
        if (local) localHandover(me.name, GameUI.COLORS[pi], '轮到你决定如何喂食部落').then(function () {
          if (!state.ended && state.pendingDecision) render();
        });
      } else {
        me.food -= me.workers;
        feedAdvance(pi);
      }
    }
    function feedAdvance(pi) {
      if (local) {
        var next = (pi + 1) % playerCount();
        if (next !== state.startPlayer) beginFeedDecision(next);
        else afterFeed();
        return;
      }
      if (isHost()) {
        if (pi === 0) beginFeedDecision(1); // 轮到访客喂食
        else afterFeed();
      } else afterFeed();
    }
    function payFoodWithRes(p, need) {
      var order = ['wood', 'brick', 'stone', 'gold'];
      for (var k = 0; k < need; k++) {
        for (var j = 0; j < order.length; j++) if (p.res[order[j]] > 0) { p.res[order[j]]--; break; }
      }
    }
    function confirmFeed(mode) {
      var d = state.pendingDecision; if (!d || d.kind !== 'feed') return;
      var p = state.players[d.pi];
      if (mode === 'res') {
        if (totalRes(p) < d.need) { showDecisionError('资源不足，无法全部抵食物'); return; }
        p.food = 0; payFoodWithRes(p, d.need); log('用 ' + d.need + ' 资源喂养部落');
      } else {
        p.food = 0; p.score -= 10; log('食物不足，扣 10 分');
      }
      state.pendingDecision = null;
      feedAdvance(d.pi);
    }
    function afterFeed() {
      // 检查结束
      if (state.gameEndPending) { endGame(); return; }
      // 换轮：文明牌左移 + 补满
      // 原版：保留的文明牌左移，再从牌堆依次翻开补满右侧空位，费用按牌位 1~4
      var kept = state.civSlots.filter(function (s) { return s; }).map(function (s) { return s.card; });
      var newSlots = [null, null, null, null];
      kept.forEach(function (c, i) { newSlots[i] = { card: c }; });
      var cannot = false;
      for (var i = 0; i < 4; i++) {
        if (!newSlots[i]) {
          var nextCard = state.civDeck.pop();
          if (!nextCard) { cannot = true; break; }
          nextCard.slotCost = i + 1;
          newSlots[i] = { card: nextCard };
        }
      }
      state.civSlots = newSlots;
      if (cannot) { log('文明牌无法补满，游戏结束'); endGame(); return; }
      // 换起始玩家、工具恢复（_usedPerm 每轮重置，无需额外操作）
      state.startPlayer = (state.startPlayer + 1) % playerCount();
      state.round++;
      state.phase = 'assign';
      state.gameEndPending = false;
      if (local) {
        state.assignIdx = state.startPlayer;
        state.activeIdx = state.startPlayer;
        log('— 第 ' + state.round + ' 轮 · 派遣工人 —');
        render();
        if (!online) handoverBusy = true;
        localHandover(state.players[state.startPlayer].name, GameUI.COLORS[state.startPlayer], '新一轮开始，由起始玩家先派遣').then(function () {
          handoverBusy = false;
          if (!state.ended) render();
        });
        return;
      }
      log('— 第 ' + state.round + ' 轮 · 派遣工人 —');
      render();
    }

    /* ---------- 结束 ---------- */
    function endGame() {
      if (state.ended) return;
      state.ended = true; state.phase = 'over';
      if (local) {
        var ranked = state.players.map(function (p) { return { p: p, f: finalScore(p) }; })
          .sort(function (a, b) { return b.f.total - a.f.total || b.f.tiebreak - a.f.tiebreak; });
        var mine = state.players[mySeat] || state.players[0];
        var mineF = finalScore(mine);
        state._over = true;
        render();
        later(function () {
          onEnd({ win: ranked[0].p === mine, playerScore: mineF.total,
            aiScore: ranked[0] ? ranked[0].f.total : 0,
            scoreText: ranked.map(function (r) { return r.p.name + ' ' + r.f.total; }).join(' · '),
            playerName: mine.name, round: state.round, local: !online });
        }, 400);
        return;
      }
      var f0 = finalScore(P()), f1 = finalScore(A());
      var win;
      if (f0.total !== f1.total) win = f0.total > f1.total;
      else win = f0.tiebreak >= f1.tiebreak; // 同分比人口+农业+工具
      render(); // host 端 render 会 netEmit
      if (isHost()) {
        state._over = true;
        net.onState(exportState());
      }
      onEnd({ win: win, playerScore: f0.total, aiScore: f1.total, playerName: pname, round: state.round,
        detail: { me: f0, ai: f1 } });
    }

    /** 联机访客：接收房主状态，镜像后渲染；结算时各端自行算胜负 */
    function applyState(raw) {
      if (!raw) return;
      state = importState(raw);
      if (online) {
        render();
        if (state._over && !state._endedLocal) {
          state._endedLocal = true;
          var ranked = state.players.map(function (p) { return { p: p, f: finalScore(p) }; })
            .sort(function (a, b) { return b.f.total - a.f.total || b.f.tiebreak - a.f.tiebreak; });
          var mine = state.players[mySeat] || state.players[0];
          var mineF = finalScore(mine);
          later(function () {
            onEnd({ win: ranked[0].p === mine, playerScore: mineF.total,
              aiScore: ranked[0] ? ranked[0].f.total : 0,
              scoreText: ranked.map(function (r) { return r.p.name + ' ' + r.f.total; }).join(' · '),
              playerName: mine.name, round: state.round, local: false });
          }, 400);
        }
        return;
      }
      render();
      if (state._over && !state._endedLocal) {
        state._endedLocal = true;
        var f0 = finalScore(P()), f1 = finalScore(A());
        var win = f0.total !== f1.total ? f0.total > f1.total : f0.tiebreak >= f1.tiebreak;
        onEnd({ win: win, playerScore: f0.total, aiScore: f1.total, playerName: pname, round: state.round,
          detail: { me: f0, ai: f1 } });
      }
    }

    /* ---------- AI 派遣 ---------- */
    function aiAssign(idx) {
      idx = typeof idx === 'number' ? idx : 1;
      var p = state.players[idx];
      var rem = p.workers;
      var guard = 0;
      while (rem > 0 && guard++ < 30) {
        var bestLoc = null, bestScore = -1, bestCnt = 1;
        // 候选地点评分
        GATHER.forEach(function (g) {
          var max = locMaxFor(idx, g.id); if (max <= 0) return;
          var sc = 1;
          if (g.res === 'food') { if (p.food + p.agriculture < p.workers) sc = 6; else sc = 1; }
          else sc = 3;
          // 若资源够买建筑/牌，略降采集优先
          if (sc > bestScore) { bestScore = sc; bestLoc = g.id; bestCnt = Math.min(max, g.res === 'food' ? Math.max(1, p.workers - p.food - p.agriculture) : Math.min(max, 2)); }
        });
        // 工坊
        if (p.tools.length < 3 && locMaxFor(idx, 'workshop') > 0) { if (3.5 > bestScore) { bestScore = 3.5; bestLoc = 'workshop'; bestCnt = 1; } }
        // 农田
        if (p.agriculture < 6 && locMaxFor(idx, 'farm') > 0) { if (3.2 > bestScore) { bestScore = 3.2; bestLoc = 'farm'; bestCnt = 1; } }
        // 繁衍
        if (p.workers < 7 && locMaxFor(idx, 'breed') >= 2) { if (2.8 > bestScore) { bestScore = 2.8; bestLoc = 'breed'; bestCnt = 2; } }
        // 建筑堆
        state.stacks.forEach(function (st, si) {
          if (!st.length || locMaxFor(idx, 'stack' + si) <= 0) return;
          if (canAffordBuilding(p, st[0])) { if (7 > bestScore) { bestScore = 7; bestLoc = 'stack' + si; bestCnt = 1; } }
        });
        // 文明牌
        state.civSlots.forEach(function (s, ci) {
          if (!s || locMaxFor(idx, 'civ' + ci) <= 0) return;
          if (canAffordCard(p, s.card)) { if (6.5 > bestScore) { bestScore = 6.5; bestLoc = 'civ' + ci; bestCnt = 1; } }
        });
        if (!bestLoc) break;
        p.assign[bestLoc] = (p.assign[bestLoc] || 0) + bestCnt;
        rem -= bestCnt;
      }
      log((local ? p.name : '电脑') + '完成了工人派遣');
      finishAssign(true);
    }

    /* ---------- 渲染 ---------- */
    function playerBar(p, isMe) {
      var fs = finalScore(p);
      var tools = p.tools.length ? p.tools.join('+') : '—';
      var one = p.oneTimeTools.length ? ' <span class="sa-mini">一次性:' + p.oneTimeTools.join('+') + '</span>' : '';
      var pend = p.pendingAnyRes ? ' <span class="sa-mini">待领×' + p.pendingAnyRes + '</span>' : '';
      return '<div class="sa-pbar ' + (isMe ? 'sa-me' : 'sa-ai') + (state.startPlayer === (isMe ? 0 : 1) ? ' sa-start' : '') + '">' +
        '<div class="sa-pbar-top"><span class="sa-pname">' + (net ? '👤 ' : (isMe ? '👤 ' : '🤖 ')) + esc(p.name) + '</span>' +
        '<span class="sa-pscore">' + p.score + ' <small>局中分</small></span></div>' +
        '<div class="sa-pstats">' +
        '<span title="工人">👷' + p.workers + '</span>' +
        '<span title="食物">🍖' + p.food + '</span>' +
        '<span title="农业">🌾' + p.agriculture + '</span>' +
        '<span title="工具">🔨' + tools + '</span>' +
        '<span title="建筑">🏠' + p.buildings.length + '</span>' +
        '<span title="文明牌">📜' + p.civ.length + '</span>' +
        '</div>' +
        '<div class="sa-pres">' + RES.map(function (r) { return '<span class="sa-chip" style="--c:' + r.color + '">' + r.icon + p.res[r.key] + '</span>'; }).join('') + one + pend + '</div>' +
        (state.phase === 'over' ? '<div class="sa-final">终局 <b>' + fs.total + '</b> 分 <small>(' + fs.civDetail.join('·') + ')</small></div>' : '') +
        '</div>';
    }
    function gatherLoc(p, g) {
      var max = state.phase === 'assign' ? locMaxFor(0, g.id) : 0;
      var occ = locOccupant(g.id);
      var mine = (P().assign[g.id] || 0);
      var ctrl = '';
      if (state.phase === 'assign' && !P().isAI) {
        ctrl = '<div class="sa-assign-ctrl">' +
          '<button class="sa-mini-btn" data-dec="' + g.id + '" ' + (mine <= 0 ? 'disabled' : '') + '>−</button>' +
          '<span class="sa-cnt">' + mine + '</span>' +
          '<button class="sa-mini-btn" data-inc="' + g.id + '" ' + (max <= 0 ? 'disabled' : '') + '>+</button>' +
          '</div>';
      }
      return '<div class="sa-loc sa-gather">' +
        '<div class="sa-loc-icon">' + g.icon + '</div>' +
        '<div class="sa-loc-name">' + g.name + '</div>' +
        '<div class="sa-loc-sub">每 ' + g.div + ' 点出 1</div>' + ctrl +
        (occ ? '<div class="sa-occ">' + (local ? state.players[occ.player].name : (occ.player === 0 ? '你' : '电脑')) + ' ' + occ.count + '人</div>' : '') +
        '</div>';
    }
    function specialLoc(sp) {
      var max = state.phase === 'assign' ? locMaxFor(0, sp.id) : 0;
      var mine = (P().assign[sp.id] || 0);
      var occ = locOccupant(sp.id);
      var btn = '';
      if (state.phase === 'assign') {
        var need = sp.id === 'breed' ? 2 : 1;
        btn = '<button class="sa-sp-btn" data-sp="' + sp.id + '" ' + (max < need ? 'disabled' : '') + '>+' + need + '人</button>';
        if (mine) btn += '<button class="sa-mini-btn" data-dec="' + sp.id + '">−</button>';
      }
      return '<div class="sa-loc sa-special">' +
        '<div class="sa-loc-icon">' + sp.icon + '</div>' +
        '<div class="sa-loc-name">' + sp.name + '</div>' + btn +
        (occ ? '<div class="sa-occ">' + (occ.player === 0 ? '你' : '电脑') + '</div>' : '') +
        '</div>';
    }
    var PERSON_TARGET = { buildings: '🏠建筑', tools: '🔨工具点数', agri: '🌾农业', workers: '👷工人' };
    function civRewardText(r) {
      r = r || {};
      var out = [];
      if (r.type === 'direct') {
        if (r.food) out.push('🍖+' + r.food);
        RES.forEach(function (x) { if (r[x.key]) out.push(x.icon + '+' + r[x.key]); });
        if (r.points) out.push('+' + r.points + '分');
        if (r.agri) out.push('🌾+' + r.agri);
        if (r.tool) out.push('🔨+' + r.tool);
        return out.join(' ') || '无即时奖励';
      }
      if (r.type === 'onetimetool') return '一次性工具 +' + r.points + '分';
      if (r.type === 'anyres') return '任选 ' + r.count + ' 个资源';
      if (r.type === 'produce') return '掷2骰生产 ' + RESMAP[r.res].icon + RESMAP[r.res].name;
      if (r.type === 'backdraw') return '抽 1 张背面文明牌';
      if (r.type === 'allpick') return '掷2骰全员各得 1 份';
      return '';
    }
    function civEndText(card) {
      if (!card) return '';
      if (card.kind === 'person') return '终局 ' + (PERSON_TARGET[card.target] || card.target) + ' ×' + card.mult;
      return '终局 文化平方套（' + card.cname + '）';
    }
    function civSlot(slot, i) {
      var card = slot && slot.card;
      var can = state.phase === 'assign' && card && locMaxFor(0, 'civ' + i) > 0;
      var desc = card ? (card.kind === 'culture' ? card.cname + '（文化）' : card.name) : '（空）';
      return '<button class="sa-civ-card ' + (can ? 'sa-can' : '') + '" data-confirm="确定购买这张文明牌吗？将支付资源并获得即时与终局效果。" data-civassign="' + i + '" ' + (can ? '' : 'disabled') + '>' +
        '<span class="sa-civ-cost">💰' + (i + 1) + '</span>' +
        '<span class="sa-civ-name">' + esc(desc) + '</span>' +
        (card ? '<span class="sa-civ-effect">' + esc(civRewardText(card.reward)) + '</span>' : '') +
        '<span class="sa-civ-end">' + esc(civEndText(card)) + '</span>' +
        '</button>';
    }
    function myCivList(p) {
      var cards = p.civ.concat(p.backCards || []);
      if (!cards.length) return '<div class="sa-myciv-empty">尚未获得文明牌（购买后效果与终局计分将显示在此）</div>';
      return '<div class="sa-myciv-list">' + cards.map(function (c) {
        var name = c.kind === 'culture' ? c.cname + '（文化）' : c.name;
        return '<div class="sa-myciv-item"><b>' + esc(name) + '</b>' +
          '<span>' + esc(civRewardText(c.reward)) + '</span>' +
          '<small>' + esc(civEndText(c)) + '</small></div>';
      }).join('') + '</div>';
    }
    function stackView(stack, si) {
      var top = stack[0];
      var desc = top ? (top.cost ? '需 ' + RES.filter(function (r) { return top.cost[r.key]; }).map(function (r) { return r.icon + top.cost[r.key]; }).join(' ') : '自选 ' + top.any + ' 资源') : '已买空';
      var pts = top ? (top.cost ? '+' + top.points + '分' : '按资源计分') : '';
      var can = state.phase === 'assign' && top && locMaxFor(0, 'stack' + si) > 0;
      return '<button class="sa-stack ' + (can ? 'sa-can' : '') + '" data-confirm="确定建造这栋房屋吗？将支付对应资源并获得分数。" data-stackassign="' + si + '" ' + (can ? '' : 'disabled') + '>' +
        '<span class="sa-stack-n">🏠 建筑堆' + (si + 1) + ' <small>剩' + stack.length + '</small></span>' +
        '<span class="sa-stack-top">' + esc(top ? top.name : desc) + '</span>' +
        '<span class="sa-stack-desc">' + desc + ' ' + pts + '</span>' +
        '</button>';
    }
    function decisionPanel() {
      var d = state.pendingDecision;
      if (!d) return '';
      var p = P();
      if (d.kind === 'building') {
        var b = state.stacks[d.stackIndex][0];
        var html = '<div class="sa-decision"><div class="sa-dec-title">🏠 建造「' + esc(b.name) + '」· 二次确认</div>';
        if (b.cost) {
          html += '<div class="sa-dec-desc">需支付：' + RES.filter(function (r) { return b.cost[r.key]; }).map(function (r) { return r.icon + r.name + '×' + b.cost[r.key] + (p.res[r.key] < b.cost[r.key] ? ' <b style="color:#dc2626">不足</b>' : ''); }).join('　') + '　得分 <b>+' + b.points + '</b></div>';
          html += '<div class="sa-dec-btns"><button class="btn btn-primary btn-sm" data-dec-buyb="' + d.stackIndex + '" ' + (canAffordBuilding(p, b) ? '' : 'disabled') + '>确认购买' + (canAffordBuilding(p, b) ? '' : '（资源不足）') + '</button><button class="btn btn-ghost btn-sm" data-dec-skip>放弃</button></div>';
        } else {
          html += '<div class="sa-dec-desc">自选资源：支付恰好 <b>' + b.any + '</b> 个资源，木材3/砖4/石5/金6 分</div>';
          html += '<div class="sa-anyres">' + RES.map(function (r) {
            return '<div class="sa-any-row"><span>' + r.icon + r.name + '(' + p.res[r.key] + ')</span>' +
              '<button class="sa-mini-btn" data-anydec="' + r.key + ',-1">−</button><b id="sa_any_' + r.key + '">0</b><button class="sa-mini-btn" data-anydec="' + r.key + ',1">+</button></div>';
          }).join('') + '</div>';
          html += '<div class="sa-any-total">已选 <b id="sa_any_cnt">0</b>/' + b.any + '　得分 <b id="sa_any_score">0</b></div>';
          html += '<div class="sa-dec-btns"><button class="btn btn-primary btn-sm" data-dec-buyany="' + d.stackIndex + '">确认购买</button><button class="btn btn-ghost btn-sm" data-dec-skip>放弃</button></div>';
        }
        html += '</div>';
        return html;
      }
      if (d.kind === 'civ') {
        var slot = state.civSlots[d.civIndex];
        var card = slot && slot.card;
        var afford = card && canAffordCard(p, card);
        var html2 = '<div class="sa-decision"><div class="sa-dec-title">📜 购买文明牌 · 二次确认</div>';
        html2 += '<div class="sa-dec-desc">' + (card ? esc(card.cname || card.name) + '　费用 <b>' + cardCost(card) + '</b> 资源' + (afford ? '' : ' <b style="color:#dc2626">资源不足</b>') : '此牌位为空') + '</div>';
        if (card) html2 += '<div class="sa-dec-effects"><div>即时效果：<b>' + esc(civRewardText(card.reward)) + '</b></div><div>终局效果：<b>' + esc(civEndText(card)) + '</b></div></div>';
        html2 += '<div class="sa-dec-btns"><button class="btn btn-primary btn-sm" data-dec-buyc="' + d.civIndex + '" ' + (afford ? '' : 'disabled') + '>确认购买</button><button class="btn btn-ghost btn-sm" data-dec-skip>放弃</button></div></div>';
        return html2;
      }
      if (d.kind === 'feed') {
        var canRes = totalRes(p) >= d.need;
        return '<div class="sa-decision sa-feed"><div class="sa-dec-title">🍖 喂食部落 · 食物不足 ' + d.need + ' 份</div>' +
          '<div class="sa-dec-desc">每名工人需 1 份食物。你可以用资源补足（每个抵 1 份），或扣 10 分。</div>' +
          (decisionErr ? '<div class="sa-dec-err">' + esc(decisionErr) + '</div>' : '') +
          '<div class="sa-dec-btns"><button class="btn btn-primary btn-sm" data-confirm="确定用资源补足食物喂食部落吗？" data-feed="res" ' + (canRes ? '' : 'disabled') + '>用 ' + d.need + ' 资源补</button><button class="btn btn-ghost btn-sm" data-confirm="确定选择扣 10 分代替喂食吗？" data-feed="penalty">扣 10 分</button></div></div>';
      }
      return '';
    }
    function controlPanel() {
      var phaseTxt = { assign: '派遣工人', resolve: '结算行动', feed: '喂食部落', over: '游戏结束' };
      var html = '<div class="sa-phase">当前阶段：<b>' + phaseTxt[state.phase] + '</b>　·　第 ' + state.round + ' 轮' +
        (state.phase === 'assign' ? '　·　起始玩家：' + (local ? esc(state.players[state.startPlayer].name) : (state.startPlayer === 0 ? '你' : '电脑')) : '') + '</div>';
      if (state.phase === 'assign') {
        var used = Object.keys(P().assign).reduce(function (s, k) { return s + P().assign[k]; }, 0);
        var rem = P().workers - used;
        html += '<div class="sa-assign-info">' + (local ? '<b>' + esc(P().name) + '</b> 还有' : '你还有') + ' <b>' + rem + '</b> 名工人待派遣。点击地点旁的 +/− 分配，工坊/农田/繁衍/建筑/文明每次派 1（繁衍 2）。</div>';
        html += '<div class="sa-assign-actions"><button class="btn btn-primary" data-finish-assign ' + (rem > 0 ? 'disabled' : '') + '>完成派遣' + (rem > 0 ? '（还剩' + rem + '）' : '') + '</button>' +
          '<button class="btn btn-ghost" data-skip-assign>跳过剩余工人</button></div>';
      }
      html += decisionPanel();
      html += '<div class="sa-log"><div class="sa-log-title">📜 行动记录</div>' + state.log.slice(0, 8).map(function (l) { return '<div class="sa-log-line">' + esc(l) + '</div>'; }).join('') + '</div>';
      return html;
    }
    function resultPanel() {
      if (local) {
        var ranked = state.players.map(function (p) { return { p: p, f: finalScore(p) }; })
          .sort(function (a, b) { return b.f.total - a.f.total || b.f.tiebreak - a.f.tiebreak; });
        return '<div class="sa-result"><div class="sa-result-icon">🏆</div>' +
          '<h3>' + esc(ranked[0].p.name) + ' 的部落获胜！</h3>' +
          '<div class="sa-result-score">' + ranked.map(function (x) {
            return esc(x.p.name) + ' <b>' + x.f.total + '</b>';
          }).join('　·　') + '</div>' +
          '<button class="btn btn-primary" data-restart>再来一局</button></div>';
      }
      var f0 = finalScore(P()), f1 = finalScore(A());
      var win = f0.total > f1.total || (f0.total === f1.total && f0.tiebreak >= f1.tiebreak);
      var opp = net ? net.oppName : '电脑部落';
      return '<div class="sa-result">' +
        '<div class="sa-result-icon">' + (win ? '🏆' : (net ? '😢' : '🤖')) + '</div>' +
        '<h3>' + (win ? '你的部落获胜！' : opp + ' 获胜') + '</h3>' +
        '<div class="sa-result-score">' + esc(P().name) + ' <b>' + f0.total + '</b> : <b>' + f1.total + '</b> ' + esc(opp) + '</div>' +
        '<div class="sa-result-detail"><div>你：局中 ' + f0.base + ' + 文明 ' + f0.civ + ' + 资源 ' + f0.res + '</div>' +
        '<div>电脑：局中 ' + f1.base + ' + 文明 ' + f1.civ + ' + 资源 ' + f1.res + '</div></div>' +
        '<button class="btn btn-primary" data-restart>再来一局</button>' +
        '</div>';
    }
    function render() {
      if (!mount) return;
      var localPlayersHtml = local
        ? '<div class="gu-players">' + state.players.map(function (p, i) {
            return '<div class="gu-player-chip ' + (i === state.activeIdx ? 'cur' : '') + '" style="--gu-c:' + GameUI.COLORS[i] + '">' +
              '<span class="gu-dot"></span>' + esc(p.name) +
              '<small>' + finalScore(p).total + ' 分 · 👷' + p.workers + '</small></div>';
          }).join('') + '</div>'
        : '';
      var html = '<div class="sa-game">';
      html += localPlayersHtml;
      html += local
        ? '<div class="sa-scorebar" style="justify-content:center">' + playerBar(P(), true) + '</div>'
        : '<div class="sa-scorebar">' + playerBar(P(), true) + '<div class="sa-vs">VS</div>' + playerBar(A(), false) + '</div>';
      if (state.phase === 'over') {
        html += resultPanel();
      } else {
        html += '<div class="sa-section-title">🌍 公共版图 · 采集地点</div>';
        html += '<div class="sa-gathers">' + GATHER.map(function (g) { return gatherLoc(P(), g); }).join('') + '</div>';
        html += '<div class="sa-section-title">🏡 村庄地点</div>';
        html += '<div class="sa-specials">' + SPECIAL.map(specialLoc).join('') + '</div>';
        html += '<div class="sa-board-2col">';
        html += '<div><div class="sa-section-title">🏠 建筑板块（2 堆 × 7）</div><div class="sa-stacks">' + state.stacks.map(stackView).join('') + '</div></div>';
        html += '<div><div class="sa-section-title">📜 文明牌（费用 1–4）</div><div class="sa-civs">' + state.civSlots.map(civSlot).join('') + '</div></div>';
        html += '</div>';
        html += controlPanel();
        html += '<div class="sa-myciv-panel"><div class="sa-section-title">📜 我的文明牌（' + P().civ.length + ' 张' +
          (P().backCards && P().backCards.length ? ' · 背面 ' + P().backCards.length : '') + '）</div>' +
          myCivList(P()) + '</div>';
      }
      html += '</div>';
      var contentEl = mount.querySelector('.sa-root-content') || (function () {
        mount.innerHTML = '<div class="sa-root-content"></div>';
        return mount.querySelector('.sa-root-content');
      })();
      contentEl.innerHTML = html;
      bind(contentEl);
      updateActionBar();
      // 自选资源面板初始化
      if (state.pendingDecision && state.pendingDecision.kind === 'building' && state.stacks[state.pendingDecision.stackIndex][0].any) {
        var b = state.stacks[state.pendingDecision.stackIndex][0];
        window.__saAny = {};
        RES.forEach(function (r) { window.__saAny[r.key] = 0; });
      }
      if (isNetHost()) netEmit();
    }

    /** 统一底部行动条：完成派遣 / 跳过 / 多重选择建造或文明 */
    function updateActionBar() {
      if (!actionBar) return;
      var can = !(state && state.ended) && !handoverBusy && !spectator && (!amIOnlineGuest || myActionSeat() === mySeat);
      var items = [];
      if (state.phase === 'assign') {
        var used = Object.keys(P().assign).reduce(function (s, k) { return s + P().assign[k]; }, 0);
        var rem = P().workers - used;
        items.push({ key: 'finish-assign', icon: '✅', label: '完成派遣', disabled: !can || rem > 0 });
        items.push({ key: 'skip-assign', icon: '⏭️', label: '跳过剩余工人', disabled: !can });
        items.push({ key: 'choose-loc', icon: '👷', label: '选择派遣地点', disabled: !can || rem <= 0 });
      } else if (state.pendingDecision && state.pendingDecision.kind === 'building') {
        items.push({ key: 'dec-skip', icon: '❌', label: '放弃建造', disabled: !can });
      } else if (state.pendingDecision && state.pendingDecision.kind === 'civ') {
        items.push({ key: 'dec-skip', icon: '❌', label: '放弃购买', disabled: !can });
      }
      actionBar.update(items);
    }
    function onBarPick(key) {
      if (spectator || (state && state.ended) || handoverBusy) return;
      if (amIOnlineGuest) {
        if (myActionSeat() !== mySeat) return;
        if (key === 'finish-assign') onlineCmd('ol_finish_assign', {});
        else if (key === 'skip-assign') onlineCmd('ol_skip_assign', {});
        else if (key === 'dec-skip') onlineCmd('ol_decision', { kind: 'skip' });
        else if (key === 'choose-loc') {
          var opts = [];
          GATHER.forEach(function (g) { if (locMaxFor(0, g.id) > 0) opts.push({ key: g.id, label: g.icon + ' ' + g.name, sub: '每 ' + g.div + ' 点出 1' }); });
          SPECIAL.forEach(function (sp) { if (locMaxFor(0, sp.id) > 0) opts.push({ key: sp.id, label: sp.icon + ' ' + sp.name, sub: '特殊地点' }); });
          state.stacks.forEach(function (st, si) { if (st.length && locMaxFor(0, 'stack' + si) > 0) opts.push({ key: 'stack' + si, label: '🏠 建筑堆' + (si + 1), sub: st[0].name }); });
          state.civSlots.forEach(function (s, ci) { if (s && locMaxFor(0, 'civ' + ci) > 0) opts.push({ key: 'civ' + ci, label: '📜 文明牌位' + (ci + 1), sub: s.card.cname || s.card.name }); });
          if (!opts.length) return;
          GameUI.choose({ title: '👷 选择派遣工人的地点', desc: '选一处放置 1 名工人（繁衍需 2 名）', options: opts })
            .then(function (loc) { if (loc) onlineCmd('ol_adjust', { locId: loc, delta: loc === 'breed' ? 2 : 1 }); });
        }
        return;
      }
      if (key === 'finish-assign') finishAssign();
      else if (key === 'skip-assign') { P().assign = {}; finishAssign(); }
      else if (key === 'dec-skip') skipDecision();
      else if (key === 'choose-loc') {
        var opts = [];
        GATHER.forEach(function (g) { if (locMaxFor(0, g.id) > 0) opts.push({ key: g.id, label: g.icon + ' ' + g.name, sub: '每 ' + g.div + ' 点出 1' }); });
        SPECIAL.forEach(function (sp) { if (locMaxFor(0, sp.id) > 0) opts.push({ key: sp.id, label: sp.icon + ' ' + sp.name, sub: '特殊地点' }); });
        state.stacks.forEach(function (st, si) { if (st.length && locMaxFor(0, 'stack' + si) > 0) opts.push({ key: 'stack' + si, label: '🏠 建筑堆' + (si + 1), sub: st[0].name }); });
        state.civSlots.forEach(function (s, ci) { if (s && locMaxFor(0, 'civ' + ci) > 0) opts.push({ key: 'civ' + ci, label: '📜 文明牌位' + (ci + 1), sub: s.card.cname || s.card.name }); });
        if (!opts.length) return;
        GameUI.choose({ title: '👷 选择派遣工人的地点', desc: '选一处放置 1 名工人（繁衍需 2 名）', options: opts })
          .then(function (loc) { if (loc) adjust(loc, loc === 'breed' ? 2 : 1); });
      }
    }

    /* ---------- 事件绑定 ---------- */
    // 访客把派遣变更即时发给房主；决策类动作也以指令发送（pi 已在镜像后指向访客自身=0）
    function guestAdjust(locId, delta) {
      var p = P(), cur = p.assign[locId] || 0;
      if (delta > 0) {
        if (locMaxFor(0, locId) <= 0) return;
        p.assign[locId] = cur + 1;
      } else {
        var next = cur - 1;
        if (next <= 0) delete p.assign[locId]; else p.assign[locId] = next;
      }
      render();
      net.onCommand('assign_delta', { locId: locId, delta: delta });
    }
    function bind(rootEl) {
      rootEl = rootEl || mount;
      if (spectator) return;
      var canOnlineAct = function () { return !amIOnlineGuest || (state && !state.ended && myActionSeat() === mySeat); };
      var actAdjust = function (locId, delta) {
        if (amIOnlineGuest) { if (canOnlineAct()) onlineCmd('ol_adjust', { locId: locId, delta: delta }); return; }
        if (isGuest()) guestAdjust(locId, delta); else adjust(locId, delta);
      };
      var inc = function (el) { actAdjust(el, 1); };
      var dec = function (el) { actAdjust(el, -1); };
      rootEl.querySelectorAll('[data-inc]').forEach(function (el) { el.onclick = function () { inc(el.getAttribute('data-inc')); }; });
      rootEl.querySelectorAll('[data-dec]').forEach(function (el) { el.onclick = function () { dec(el.getAttribute('data-dec')); }; });
      rootEl.querySelectorAll('[data-sp]').forEach(function (el) { el.onclick = function () {
        var id = el.getAttribute('data-sp');
        actAdjust(id, id === 'breed' ? 2 : 1);
      }; });
      rootEl.querySelectorAll('[data-civassign]').forEach(function (el) { el.onclick = function () {
        actAdjust('civ' + el.getAttribute('data-civassign'), 1);
      }; });
      rootEl.querySelectorAll('[data-stackassign]').forEach(function (el) { el.onclick = function () {
        actAdjust('stack' + el.getAttribute('data-stackassign'), 1);
      }; });
      var fa = rootEl.querySelector('[data-finish-assign]'); if (fa) fa.onclick = function () {
        if (amIOnlineGuest) { if (canOnlineAct()) onlineCmd('ol_finish_assign', {}); }
        else finishAssign();
      };
      var sa = rootEl.querySelector('[data-skip-assign]'); if (sa) sa.onclick = function () {
        if (amIOnlineGuest) { if (canOnlineAct()) onlineCmd('ol_skip_assign', {}); }
        else if (isGuest()) { net.onCommand('assign_skip', {}); P().assign = {}; render(); }
        else { P().assign = {}; finishAssign(); }
      };
      var db = rootEl.querySelector('[data-dec-buyb]'); if (db) db.onclick = function () {
        var si = +db.getAttribute('data-dec-buyb');
        if (amIOnlineGuest) { if (canOnlineAct()) onlineCmd('ol_decision', { kind: 'build', stack: si, any: null }); }
        else if (isGuest()) net.onCommand('decision', { kind: 'build', stack: si, any: null });
        else confirmBuyBuilding(si, null);
      };
      var dc = rootEl.querySelector('[data-dec-buyc]'); if (dc) dc.onclick = function () {
        var ci = +dc.getAttribute('data-dec-buyc');
        if (amIOnlineGuest) { if (canOnlineAct()) onlineCmd('ol_decision', { kind: 'civ', civ: ci }); }
        else if (isGuest()) net.onCommand('decision', { kind: 'civ', civ: ci });
        else confirmBuyCiv(ci);
      };
      var ds = rootEl.querySelector('[data-dec-skip]'); if (ds) ds.onclick = function () {
        if (amIOnlineGuest) { if (canOnlineAct()) onlineCmd('ol_decision', { kind: 'skip' }); }
        else if (isGuest()) net.onCommand('decision', { kind: 'skip' });
        else skipDecision();
      };
      rootEl.querySelectorAll('[data-anydec]').forEach(function (el) { el.onclick = function () {
        var parts = el.getAttribute('data-anydec').split(',');
        var key = parts[0], delta = +parts[1];
        var p = P();
        var cur = window.__saAny[key] || 0;
        var next = cur + delta;
        if (next < 0 || next > p.res[key]) return;
        var total = 0; RES.forEach(function (r) { total += (window.__saAny[r.key] || 0); });
        if (delta > 0 && total >= state.stacks[state.pendingDecision.stackIndex][0].any) return;
        window.__saAny[key] = next;
        updateAnyPanel();
      }; });
      var da = rootEl.querySelector('[data-dec-buyany]'); if (da) da.onclick = function () {
        var si = +da.getAttribute('data-dec-buyany');
        if (amIOnlineGuest) { if (canOnlineAct()) onlineCmd('ol_decision', { kind: 'build', stack: si, any: clone(window.__saAny) }); }
        else if (isGuest()) net.onCommand('decision', { kind: 'build', stack: si, any: clone(window.__saAny) });
        else confirmBuyBuilding(si, window.__saAny);
      };
      rootEl.querySelectorAll('[data-feed]').forEach(function (el) { el.onclick = function () {
        decisionErr = '';
        var mode = el.getAttribute('data-feed');
        if (amIOnlineGuest) { if (canOnlineAct()) onlineCmd('ol_decision', { kind: 'feed', mode: mode }); }
        else if (isGuest()) net.onCommand('decision', { kind: 'feed', mode: mode });
        else confirmFeed(mode);
      }; });
      var rs = rootEl.querySelector('[data-restart]'); if (rs) rs.onclick = function () { start(mountWrap); };
    }
    function adjust(locId, delta) {
      if (state.phase !== 'assign') return;
      var p = P();
      var cur = p.assign[locId] || 0;
      if (delta > 0) {
        // locMaxFor 返回的是「当前还能再派几人」（已扣除全局剩余工人与地点容量）
        if (locMaxFor(0, locId) <= 0) return;
        p.assign[locId] = cur + 1;
      } else {
        var next = cur - 1;
        if (next <= 0) delete p.assign[locId]; else p.assign[locId] = next;
      }
      render();
    }
    function updateAnyPanel() {
      var cnt = 0, score = 0;
      var rootEl = mount.querySelector('.sa-root-content') || mount;
      RES.forEach(function (r) {
        var v = window.__saAny[r.key] || 0;
        var el = rootEl.querySelector('#sa_any_' + r.key); if (el) el.textContent = v;
        cnt += v; score += v * RESMAP[r.key].pt;
      });
      var ce = rootEl.querySelector('#sa_any_cnt'); if (ce) ce.textContent = cnt;
      var se = rootEl.querySelector('#sa_any_score'); if (se) se.textContent = score;
    }

    /* ---------- 联机：房主接收访客指令 ---------- */
    function handleCommand(cmd) {
      if (!isNetHost() || !state || !cmd) return;
      if (online) {
        if (state.ended) return;
        if (cmd.seat !== myActionSeat()) return;
        if (cmd.t === 'ol_adjust') { adjust(cmd.locId, cmd.delta); render(); netEmit(); }
        else if (cmd.t === 'ol_finish_assign') { finishAssign(); }
        else if (cmd.t === 'ol_skip_assign') { P().assign = {}; finishAssign(); }
        else if (cmd.t === 'ol_decision') {
          if (cmd.kind === 'build') confirmBuyBuilding(cmd.stack, cmd.any || null);
          else if (cmd.kind === 'civ') confirmBuyCiv(cmd.civ);
          else if (cmd.kind === 'feed') confirmFeed(cmd.mode);
          else skipDecision();
          render(); netEmit();
        }
        return;
      }
      var d = state.pendingDecision;
      if (cmd.t === 'assign_delta') {
        if (state.phase !== 'assign') return;
        var p = A(), loc = cmd.locId, delta = cmd.delta;
        var cur = p.assign[loc] || 0;
        if (delta > 0) {
          if (locMaxFor(1, loc) <= 0) return;
          p.assign[loc] = cur + 1;
        } else {
          var next = cur - 1;
          if (next <= 0) delete p.assign[loc]; else p.assign[loc] = next;
        }
        render();
      } else if (cmd.t === 'assign') {
        if (state.phase !== 'assign') return;
        A().assign = cmd.assign || {};
        state.netAssignDone = state.netAssignDone || [false, false];
        state.netAssignDone[1] = true;
        state.message = net.oppName + ' 已完成派遣';
        render();
        if (state.netAssignDone[0]) startResolve();
      } else if (cmd.t === 'assign_skip') {
        if (state.phase !== 'assign') return;
        A().assign = {};
        state.netAssignDone = state.netAssignDone || [false, false];
        state.netAssignDone[1] = true;
        render();
        if (state.netAssignDone[0]) startResolve();
      } else if (cmd.t === 'decision') {
        if (!d || d.pi !== 1) return; // 只接受访客座位(1)的决策
        if (cmd.kind === 'build') confirmBuyBuilding(cmd.stack, cmd.any || null);
        else if (cmd.kind === 'civ') confirmBuyCiv(cmd.civ);
        else if (cmd.kind === 'skip') skipDecision();
        else if (cmd.kind === 'feed') confirmFeed(cmd.mode);
      }
    }

    /* ---------- 生命周期 ---------- */
    function start(el) {
      clearTimers();
      decisionErr = '';
      handoverBusy = false;
      mountWrap = el || mountWrap;
      if (mountWrap) {
        mountWrap.innerHTML = '';
        var content = document.createElement('div');
        mountWrap.appendChild(content);
        mount = content;
        if (typeof GameUI !== 'undefined') actionBar = GameUI.actionBar(mountWrap, onBarPick);
      } else { mount = null; actionBar = null; }
      state = makeState({ playerName: pname, net: config.net, local: local });
      if (isGuest() || amIOnlineGuest) {
        // 访客等待房主发牌
        rootGuestWait();
        return;
      }
      state.log = ['— 第 1 轮 · 派遣工人 —', '用 +/− 派遣工人，完成后点击「完成派遣」'];
      render();
      if (local) {
        if (state.players[0].isAI) { later(function () { aiAssign(0); }, 400); return; }
        if (!online) handoverBusy = true;
        render();
        localHandover(state.players[0].name, GameUI.COLORS[0], '第一位玩家请接手，开始派遣工人').then(function () {
          handoverBusy = false;
          if (!state.ended) render();
        });
      }
    }
    function rootGuestWait() {
      if (mount) mount.innerHTML = '<div class="net-wait">⏳ 等待房主开始对局…</div>';
    }
    function destroy() { clearTimers(); if (actionBar) { actionBar.destroy(); actionBar = null; } if (mountWrap) mountWrap.innerHTML = ''; }

    return { start: start, destroy: destroy, applyState: applyState, handleCommand: handleCommand, getState: exportState };
  }

  global.StoneAge = { createGame: createGame };
})(window);
