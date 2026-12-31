/* ============================================================
 * 脑力大世界 · 卡卡颂（Carcassonne）完整规则引擎
 * ------------------------------------------------------------
 * 依据 Klaus-Jürgen Wrede 原版基础游戏（72 张地形板块，含起始牌）：
 *  - 板块分布严格按原版 72 张：6 修道院 / 22 纯路 / 23 纯城 / 21 城+路，共 10 枚盾徽
 *  - 地形衔接：草原接草原、道路接道路、城市接城市
 *  - 米宝：每人 7 枚，可派骑士(城)/路霸(路)/僧侣(修道院)/农夫(草原)
 *  - 即时计分：完成道路每块 1 分；完成城市每块 2 分 + 盾徽 2 分；修道院 9 分
 *  - 终局计分：未完成道路/城市/修道院每块 1 分（城市盾徽 1 分）；草原每接触 1 座完成城市 3 分
 *  - 多数判定：某特征上米宝最多者独得全额，并列则并列者各得全额
 *
 * 暴露：window.Carcassonne.createGame({ playerName, onEnd, net }).start(mount)
 * onEnd(result) => { win, playerScore, aiScore, playerName, tiles }
 * ============================================================ */
(function (global) {
  'use strict';

  const DIR_D = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // 北 东 南 西
  const TYPE_NAME = { road: '道路', city: '城市', mono: '修道院' };
  const ROLE_NAME = { city: '🏰 骑士(城)', road: '🛤️ 路霸(路)', mono: '⛪ 僧侣(修道院)', field: '🌾 农夫(草原)' };

  /* ---------- 原版 72 张地块 ----------
   * edges: [北,东,南,西] 地形，F=草原 R=道路 C=城市
   * cityGroups: 城市边分组，同组边属于同一座城（索引 0-3）
   * mono: 'M' 修道院（位于块中心）
   * shield: 盾徽数；start: 起始牌；n: 张数
   */
  /* 原版 72 张地块清单（24 种图案，数量严格对应图5，4 行 × 6 列）：
   * edges: [北,东,南,西] 地形，F=草原 R=道路 C=城市
   * cityGroups: 城市边分组，同组边属于同一座城（索引 0-3）
   * mono: 'M' 修道院（位于块中心）；shield: 盾徽数；start: 起始牌；n: 张数
   * 数量：2,4,1,4,5,2 / 1,3,2,3,3,3 / 2,3,2,3,1,3 / 2,1,8,9,4,1 = 72
   * 盾徽：1+2+2+2+1+2 = 10 枚（与原版一致）
   */
  const TILE_DEFS = [
    // —— 第 1 行 ——
    { edges: 'FFRF', mono: 'M', n: 2, name: '修道院+南路' },
    { edges: 'FFFF', mono: 'M', n: 4, name: '修道院' },
    { edges: 'CCCC', cityGroups: [[0, 1, 2, 3]], shield: 1, n: 1, name: '四边城(盾)' },
    { edges: 'CRFR', cityGroups: [[0]], n: 4, name: '北城+东西横路' },
    { edges: 'CFFF', cityGroups: [[0]], n: 5, name: '单边城' },
    { edges: 'FCFC', cityGroups: [[1, 3]], shield: 1, n: 2, name: '东西双边直城(盾)' },
    // —— 第 2 行 ——
    { edges: 'FCFC', cityGroups: [[1, 3]], n: 1, name: '东西双边直城' },
    { edges: 'CFCF', cityGroups: [[0], [2]], n: 3, name: '南北分离双城' },
    { edges: 'CCFF', cityGroups: [[0, 1]], n: 2, name: '相邻连城' },
    { edges: 'CRRF', cityGroups: [[0]], n: 3, name: '北城+东南拐路' },
    { edges: 'CFFR', cityGroups: [[0]], n: 3, name: '北城+西南拐路' },
    { edges: 'CRRR', cityGroups: [[0]], mono: 'M', n: 3, name: '北城+修道院+三岔路' },
    // —— 第 3 行 ——
    { edges: 'CFFC', cityGroups: [[0, 3]], shield: 1, n: 2, name: '西北斜城(盾)' },
    { edges: 'CFFC', cityGroups: [[0, 3]], n: 3, name: '西北斜城' },
    { edges: 'CRRC', cityGroups: [[0, 3]], shield: 1, n: 2, name: '西北斜城+东南拐路(盾)' },
    { edges: 'CRRC', cityGroups: [[0, 3]], n: 3, name: '西北斜城+东南拐路' },
    { edges: 'CCFC', cityGroups: [[0, 1, 3]], shield: 1, n: 1, name: '三边城(盾)' },
    { edges: 'CCFC', cityGroups: [[0, 1, 3]], n: 3, name: '三边城' },
    // —— 第 4 行 ——
    { edges: 'CCRC', cityGroups: [[0, 1, 3]], shield: 1, n: 2, name: '三边城+南路(盾)' },
    { edges: 'CCRC', cityGroups: [[0, 1, 3]], n: 1, name: '三边城+南路' },
    { edges: 'FRFR', n: 8, name: '道路直段' },
    { edges: 'FFRR', n: 9, name: '道路转角' },
    { edges: 'RRRR', mono: 'M', n: 4, name: '修道院+十字路' },
    { edges: 'RRRR', mono: 'M', n: 1, name: '修道院+十字路(起始)', start: true },
  ];

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  /** 生成原版 72 张牌堆（起始牌单独返回） */
  function buildDeck() {
    const startTiles = [];
    const deck = [];
    let id = 0;
    TILE_DEFS.forEach(def => {
      for (let k = 0; k < def.n; k++) {
        const tile = {
          id: 't' + (id++),
          edges: def.edges.split(''),
          cityGroups: (def.cityGroups || []).map(g => g.slice()),
          roadLinks: [],
          mono: def.mono || null,
          shield: def.shield || 0,
          name: def.name,
          rot: 0,
          meeples: [],
        };
        if (def.start && k === 0) { startTiles.push(tile); continue; }
        deck.push(tile);
      }
    });
    return { start: startTiles[0], deck: shuffle(deck) };
  }

  /** 顺时针旋转地块 rot×90°：edges / cityGroups / roadLinks 索引同步旋转 */
  function rotated(tile, rot) {
    const r = ((rot % 4) + 4) % 4;
    const ri = i => (i + r) % 4;
    const edges = tile.edges.slice();
    const newEdges = edges.slice();
    for (let i = 0; i < 4; i++) newEdges[ri(i)] = edges[i];
    return {
      id: tile.id,
      edges: newEdges,
      cityGroups: tile.cityGroups.map(g => g.map(ri)),
      roadLinks: tile.roadLinks.map(g => g.map(ri)),
      mono: tile.mono,
      shield: tile.shield,
      name: tile.name,
      rot: r,
      meeples: (tile.meeples || []).slice(),
    };
  }

  // BGA 风格配色：柔和草原绿、米白道路、沙色城镇、浅天蓝底
  const COLOR = { F: '#8cc46a', F_LINE: '#7eb65d', ROAD_OUT: '#d9c3a5', ROAD_IN: '#f7f7f2', CITY: '#e8c497', CITY_LINE: '#b48955', MONO: '#f4e3c1' };

  function createGame(opts) {
    opts = opts || {};
    const onEnd = typeof opts.onEnd === 'function' ? opts.onEnd : function () {};
    const pname = opts.playerName || '你';
    const net = opts.net && opts.net.enabled ? {
      enabled: true,
      online: !!opts.net.online,
      mySide: opts.net.mySide === 'guest' ? 'guest' : 'host',
      mySeat: typeof opts.net.mySeat === 'number' ? opts.net.mySeat : 0,
      oppName: opts.net.oppName || '对手',
      hostName: opts.net.hostName || pname,
      guestName: opts.net.guestName || '对手',
      spectator: !!opts.net.spectator,
      onState: typeof opts.net.onState === 'function' ? opts.net.onState : function () {},
      onCommand: typeof opts.net.onCommand === 'function' ? opts.net.onCommand : function () {},
    } : null;
    const online = !!(net && net.online);
    const isHost = !net || net.mySide === 'host';
    const isGuest = !!(net && net.mySide === 'guest');
    const spectator = !!(net && net.spectator);
    // 本地多人同屏 / 联机多人：2~5 位玩家轮流，aiSeats 指定由 AI 托管的空席
    const local = opts.local && opts.local.count >= 2 ? {
      count: Math.min(5, opts.local.count),
      names: (opts.local.names || []).slice(0, 5),
      online: online,
      seat: online ? net.mySeat : 0,
      aiSeats: (opts.local.aiSeats || []).slice(0, 5),
    } : null;
    if (local) while (local.names.length < local.count) local.names.push('玩家 ' + (local.names.length + 1));
    let handoverBusy = false;
    // 统一使用房主坐标系：players[0]=房主/单人玩家(绿)，players[1]=访客/AI(蓝)
    const myIdx = online ? net.mySeat : (isGuest ? 1 : 0);
    const oppIdx = online ? (myIdx + 1) % Math.max(2, local ? local.count : 2) : 1 - myIdx;

    let state = null;
    let mount = null;
    let mountWrap = null;
    let actionBar = null;
    let ended = false;
    let timers = [];

    function later(fn, ms) { const t = setTimeout(fn, ms); timers.push(t); }
    function clearTimers() { timers.forEach(clearTimeout); timers = []; }
    function key(x, y) { return x + ',' + y; }
    function netEmit() { if (net && isHost && state) net.onState(exportState()); }
    function exportState() { return JSON.parse(JSON.stringify(state)); }
    function importState(raw) { return JSON.parse(JSON.stringify(raw)); }
    function myTurnLocal() {
      return !!state && !ended && !handoverBusy && !spectator && state.phase !== 'ended' &&
        (online ? state.turn === myIdx : (local ? true : state.turn === myIdx));
    }
    function tileKeysArr() { return Object.keys(state.board); }
    function tileAt(x, y) { return state.board[key(x, y)] || null; }
    function meepleColor(owner) {
      return local ? GameUI.COLORS[owner % GameUI.COLORS.length] : (owner === 0 ? '#2f9e44' : '#1971c2');
    }

    function newState() {
      const built = buildDeck();
      const count = local ? local.count : 2;
      const players = [];
      for (let i = 0; i < count; i++) {
        const nm = local ? local.names[i] : (i === myIdx
          ? (isHost ? (net ? net.hostName : pname) : (net ? net.hostName : pname))
          : (isHost ? (net ? net.guestName : '电脑部落') : (net ? net.guestName : '电脑部落')));
        players.push({ name: nm, isAI: !local && !net && !isGuest, score: 0, meeple: 7 });
      }
      return {
        board: {},
        placed: 0,
        deck: built.deck,
        start: built.start,
        current: null,
        currentRot: 0,
        turn: 0,
        phase: 'place',      // place | meeple | ended
        validSpots: [],
        _meepleOpts: [],
        _lastPlace: null,
        log: [],
        ended: false,
        players: players,
      };
    }

    function log(msg) {
      if (!state) return;
      state.log.unshift(msg);
      if (state.log.length > 12) state.log.pop();
      state.lastEvent = msg;
    }

    /* ---------- 相邻与放置合法性 ---------- */
    function neighbors(x, y) {
      return DIR_D.map((d, i) => ({ x: x + d[0], y: y + d[1], dir: i }));
    }

    function checkPlacement(x, y, tile, rot) {
      const t = rotated(tile, rot);
      let ok = true;
      neighbors(x, y).forEach(nb => {
        const nt = tileAt(nb.x, nb.y);
        if (!nt) return;
        if (t.edges[nb.dir] !== nt.edges[(nb.dir + 2) % 4]) ok = false;
      });
      return ok;
    }

    function computeValidSpots(rot) {
      const tile = state.current;
      if (!tile) return [];
      const spots = [];
      const cand = new Set();
      const occupied = Object.keys(state.board);
      if (!occupied.length) cand.add('0,0');
      occupied.forEach(k => {
        const [x, y] = k.split(',').map(Number);
        neighbors(x, y).forEach(nb => { if (!tileAt(nb.x, nb.y)) cand.add(key(nb.x, nb.y)); });
      });
      cand.forEach(k => {
        const [x, y] = k.split(',').map(Number);
        const rots = (rot === undefined) ? [0, 1, 2, 3] : [((rot % 4) + 4) % 4];
        rots.forEach(r => { if (checkPlacement(x, y, tile, r)) spots.push({ x: x, y: y, rot: r }); });
      });
      return spots;
    }

    /* ---------- 连通特征分析 ----------
     * features.city / road / mono / field，另返回 cityEdgeMap: 'x,y:dir' -> cityFeatureId
     */
    function makeDSU() {
      const parent = {};
      function find(a) { if (!(a in parent)) parent[a] = a; if (parent[a] !== a) parent[a] = find(parent[a]); return parent[a]; }
      function union(a, b) { const ra = find(a), rb = find(b); if (ra !== rb) parent[ra] = rb; }
      return { find: find, union: union };
    }

    function analyzeFeatures() {
      const features = { city: {}, road: {}, mono: {}, field: {} };
      const cityEdgeMap = {};
      const tileKeys = tileKeysArr();

      // —— 城市 ——
      const cityDsu = makeDSU();
      const cityNode = (k, gi) => 'c:' + k + ':' + gi;
      tileKeys.forEach(k => {
        const t = state.board[k];
        const [x, y] = k.split(',').map(Number);
        t.cityGroups.forEach((g, gi) => g.forEach(e => {
          const nb = neighbors(x, y)[e];
          const nt = tileAt(nb.x, nb.y);
          const theirDir = (e + 2) % 4;
          if (nt && nt.cityGroups.some(ng => ng.indexOf(theirDir) >= 0)) {
            const ngi = nt.cityGroups.findIndex(ng => ng.indexOf(theirDir) >= 0);
            cityDsu.union(cityNode(k, gi), cityNode(key(nb.x, nb.y), ngi));
          }
        }));
      });
      const cityRootInfo = {};
      tileKeys.forEach(k => {
        const t = state.board[k];
        const [x, y] = k.split(',').map(Number);
        t.cityGroups.forEach((g, gi) => {
          const root = cityDsu.find(cityNode(k, gi));
          if (!cityRootInfo[root]) cityRootInfo[root] = { tiles: {}, shields: 0, open: false, edges: [] };
          const info = cityRootInfo[root];
          info.tiles[k] = true;
          g.forEach(e => {
            const nb = neighbors(x, y)[e];
            const nt = tileAt(nb.x, nb.y);
            const connected = nt && nt.cityGroups.some(ng => ng.indexOf((e + 2) % 4) >= 0);
            if (!connected) info.open = true;
            info.edges.push(k + ':' + e);
          });
        });
      });
      // 盾徽计入所在块的第一个城市组（原版带盾地块均只有一个城市组）
      tileKeys.forEach(k => {
        const t = state.board[k];
        if (!t.shield || !t.cityGroups.length) return;
        const root = cityDsu.find(cityNode(k, 0));
        if (cityRootInfo[root]) cityRootInfo[root].shields += t.shield;
      });
      Object.keys(cityRootInfo).forEach(root => {
        const info = cityRootInfo[root];
        const id = 'c:' + Object.keys(info.tiles).sort().join('|');
        features.city[id] = { id: id, type: 'city', tiles: info.tiles, shields: info.shields, complete: !info.open };
        info.edges.forEach(ke => { cityEdgeMap[ke] = id; });
      });

      // —— 道路 ——
      const roadDsu = makeDSU();
      const roadNode = (k, e) => 'r:' + k + ':' + e;
      tileKeys.forEach(k => {
        const t = state.board[k];
        const redges = [0, 1, 2, 3].filter(e => t.edges[e] === 'R');
        for (let i = 1; i < redges.length; i++) roadDsu.union(roadNode(k, redges[0]), roadNode(k, redges[i]));
      });
      tileKeys.forEach(k => {
        const t = state.board[k];
        const [x, y] = k.split(',').map(Number);
        [0, 1, 2, 3].forEach(e => {
          if (t.edges[e] !== 'R') return;
          const nb = neighbors(x, y)[e];
          const nt = tileAt(nb.x, nb.y);
          if (nt && nt.edges[(e + 2) % 4] === 'R') roadDsu.union(roadNode(k, e), roadNode(key(nb.x, nb.y), (e + 2) % 4));
        });
      });
      const roadRootInfo = {};
      const roadEdgeMap = {};
      tileKeys.forEach(k => {
        const t = state.board[k];
        const [x, y] = k.split(',').map(Number);
        [0, 1, 2, 3].forEach(e => {
          if (t.edges[e] !== 'R') return;
          const root = roadDsu.find(roadNode(k, e));
          if (!roadRootInfo[root]) roadRootInfo[root] = { tiles: {}, open: false, edges: [] };
          roadRootInfo[root].tiles[k] = true;
          roadRootInfo[root].edges.push(k + ':' + e);
          const nb = neighbors(x, y)[e];
          const nt = tileAt(nb.x, nb.y);
          if (!nt || nt.edges[(e + 2) % 4] !== 'R') roadRootInfo[root].open = true;
        });
      });
      Object.keys(roadRootInfo).forEach(root => {
        const info = roadRootInfo[root];
        const id = 'r:' + Object.keys(info.tiles).sort().join('|');
        features.road[id] = { id: id, type: 'road', tiles: info.tiles, complete: !info.open };
        info.edges.forEach(ke => { roadEdgeMap[ke] = id; });
      });

      // —— 修道院 ——
      tileKeys.forEach(k => {
        const t = state.board[k];
        if (t.mono !== 'M') return;
        const [x, y] = k.split(',').map(Number);
        const tiles = {};
        let complete = true;
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
          const nk = key(x + dx, y + dy);
          if (tileAt(x + dx, y + dy)) tiles[nk] = true; else complete = false;
        }
        features.mono['m:' + k] = { id: 'm:' + k, type: 'mono', tiles: tiles, complete: complete };
      });

      // —— 草原（以块+四角为节点）——
      const fieldDsu = makeDSU();
      const cornerNode = (k, c) => 'f:' + k + ':' + c; // 0=NE 1=SE 2=SW 3=NW
      const edgeCorners = [[0, 3], [0, 1], [1, 2], [2, 3]]; // N,E,S,W 各自连接的角对
      tileKeys.forEach(k => {
        const t = state.board[k];
        [0, 1, 2, 3].forEach(e => {
          if (t.edges[e] === 'F') {
            const [a, b] = edgeCorners[e];
            fieldDsu.union(cornerNode(k, a), cornerNode(k, b));
          }
        });
      });
      // 相邻公共草原边的两侧角一一对应
      const cornerMaps = {
        0: [[0, 1], [3, 2]], // 北邻：本NE↔邻SE，本NW↔邻SW
        1: [[0, 3], [1, 2]], // 东邻：本NE↔邻NW，本SE↔邻SW
        2: [[1, 0], [2, 3]], // 南邻：本SE↔邻NE，本SW↔邻NW
        3: [[3, 0], [2, 1]], // 西邻：本NW↔邻NE，本SW↔邻SE
      };
      tileKeys.forEach(k => {
        const t = state.board[k];
        const [x, y] = k.split(',').map(Number);
        [0, 1, 2, 3].forEach(e => {
          if (t.edges[e] !== 'F') return;
          const nb = neighbors(x, y)[e];
          const nt = tileAt(nb.x, nb.y);
          if (!nt || nt.edges[(e + 2) % 4] !== 'F') return;
          const nk = key(nb.x, nb.y);
          cornerMaps[e].forEach(pair => fieldDsu.union(cornerNode(k, pair[0]), cornerNode(nk, pair[1])));
        });
      });
      const fieldRootInfo = {};
      tileKeys.forEach(k => {
        for (let c = 0; c < 4; c++) {
          const root = fieldDsu.find(cornerNode(k, c));
          if (!fieldRootInfo[root]) fieldRootInfo[root] = { tiles: {}, corners: [] };
          fieldRootInfo[root].tiles[k] = true;
          fieldRootInfo[root].corners.push(k + ':' + c);
        }
      });
      const cornerFieldMap = {};
      Object.keys(fieldRootInfo).forEach(root => {
        const info = fieldRootInfo[root];
        const id = 'f:' + Object.keys(info.tiles).sort().join('|');
        features.field[id] = { id: id, type: 'field', tiles: info.tiles, corners: info.corners, complete: false };
        info.corners.forEach(cc => { cornerFieldMap[cc] = id; });
      });

      return { features: features, cityEdgeMap: cityEdgeMap, roadEdgeMap: roadEdgeMap, cornerFieldMap: cornerFieldMap };
    }

    /** 特征 ID 由所属地块集合拼成，棋盘扩张后会变化。
     * 每枚米宝记录不可变的 anchor（地块 + 边/角/修道院），据此精确重算当前 fid，
     * 彻底解决特征扩张后 fid 失配导致米宝无法收回的问题。 */
    function remapMeeples(analysis) {
      const cityEdgeMap = analysis.cityEdgeMap || {};
      const roadEdgeMap = analysis.roadEdgeMap || {};
      const cornerFieldMap = analysis.cornerFieldMap || {};
      const feats = analysis.features || analysis;
      tileKeysArr().forEach(k => {
        (state.board[k].meeples || []).forEach(m => {
          const a = m.anchor;
          if (a) {
            let fid = null;
            if (a.type === 'city') fid = cityEdgeMap[a.k + ':' + a.e];
            else if (a.type === 'road') fid = roadEdgeMap[a.k + ':' + a.e];
            else if (a.type === 'mono') fid = 'm:' + a.k;
            else if (a.type === 'field') fid = cornerFieldMap[a.k + ':' + a.c];
            if (fid) { m.fid = fid; m.type = a.type; return; }
          }
          // 兼容旧存档（无 anchor）：按类型与旧 tile 集合匹配
          const type = m.type || String(m.fid).split(':')[0];
          const bucket = feats[type];
          if (!bucket) return;
          if (bucket[m.fid]) { m.type = type; return; }
          const oldList = String(m.fid).split(':')[1] ? String(m.fid).split(':')[1].split('|') : [];
          const match = Object.values(bucket).find(f =>
            oldList.length && oldList.every(t => (type === 'mono' ? f.id === 'm:' + t : !!f.tiles[t])));
          if (match) { m.fid = match.id; m.type = type; }
        });
      });
    }

    function featuresWithMeeple(feats) {
      const occupied = {};
      tileKeysArr().forEach(k => {
        (state.board[k].meeples || []).forEach(m => { occupied[m.fid] = (occupied[m.fid] || 0) + 1; });
      });
      return occupied;
    }

    /** 新放置地块上可派米宝的特征（已被引用的特征不可再派） */
    function meepleOptions(x, y, tile) {
      const analysis = analyzeFeatures();
      const feats = analysis.features;
      remapMeeples(analysis);
      const k = key(x, y);
      const occupied = featuresWithMeeple(feats);
      const byType = { city: [], road: [], mono: [], field: [] };
      Object.values(feats.city).forEach(f => { if (f.tiles[k]) byType.city.push(f); });
      Object.values(feats.road).forEach(f => { if (f.tiles[k]) byType.road.push(f); });
      if (tile.mono === 'M' && feats.mono['m:' + k]) byType.mono.push(feats.mono['m:' + k]);
      Object.values(feats.field).forEach(f => {
        if (f.corners.some(c => c.indexOf(k + ':') === 0)) byType.field.push(f);
      });
      // 每种角色只给一个候选（草原取面积最大的一片），简化界面且符合直觉
      const opts = [];
      ['city', 'road', 'mono', 'field'].forEach(type => {
        const list = byType[type].filter(f => !occupied[f.id]);
        if (!list.length) return;
        list.sort((a, b) => Object.keys(b.tiles).length - Object.keys(a.tiles).length);
        const f = list[0];
        let anchor = { k: k, type: type };
        if (type === 'city') {
          // 找属于该城市特征的一条城市边
          for (let e = 0; e < 4; e++) {
            if (analysis.cityEdgeMap[k + ':' + e] === f.id) { anchor.e = e; break; }
          }
        } else if (type === 'road') {
          for (let e = 0; e < 4; e++) {
            if (analysis.roadEdgeMap[k + ':' + e] === f.id) { anchor.e = e; break; }
          }
        } else if (type === 'field') {
          const corner = f.corners.find(c => c.indexOf(k + ':') === 0);
          if (corner) anchor.c = +corner.split(':')[1];
        }
        opts.push({ id: f.id, type: type, anchor: anchor });
      });
      return opts;
    }

    function claimsOn(feat) {
      const claims = [];
      tileKeysArr().forEach(k => (state.board[k].meeples || []).forEach(m => {
        if (m.fid === feat.id) claims.push(m.owner);
      }));
      return claims;
    }

    function payClaim(claims, pts, events, type) {
      const counts = {};
      claims.forEach(o => { counts[o] = (counts[o] || 0) + 1; });
      const max = Math.max.apply(null, Object.values(counts));
      Object.keys(counts).filter(o => counts[o] === max).forEach(o => {
        state.players[+o].score += pts;
        if (events) events.push({ owner: +o, pts: pts, type: type });
      });
    }

    function releaseMeeple(fid) {
      tileKeysArr().forEach(k => {
        const arr = state.board[k].meeples || [];
        arr.forEach(m => {
          if (m.fid === fid && state.players[m.owner]) state.players[m.owner].meeple += 1;
        });
        state.board[k].meeples = arr.filter(m => m.fid !== fid);
      });
    }

    /** 结算所有已完成且有米宝的特征，并回收米宝 */
    function scoreCompleted() {
      const analysis = analyzeFeatures();
      const feats = analysis.features;
      remapMeeples(analysis);
      const events = [];
      ['road', 'city', 'mono'].forEach(type => {
        Object.values(feats[type]).forEach(f => {
          if (!f.complete) return;
          const claims = claimsOn(f);
          if (!claims.length) return;
          const n = Object.keys(f.tiles).length;
          const pts = type === 'city' ? n * 2 + (f.shields || 0) * 2 : n;
          payClaim(claims, pts, events, type);
          releaseMeeple(f.id);
        });
      });
      return events;
    }

    /* ---------- 回合流程（统一由房主/单机驱动） ---------- */
    function drawTile() {
      if (!state.deck.length) { endGame(); return false; }
      let guard = 0;
      while (state.deck.length) {
        state.current = state.deck.pop();
        state.currentRot = 0;
        state.validSpots = computeValidSpots();
        if (state.validSpots.length) return true;
        log((state.current.name || '地块') + '无处可放，弃掉重抽');
        state.current = null;
        if (++guard > 72) break;
      }
      endGame();
      return false;
    }

    function beginTurn() {
      if (ended) return;
      state.phase = 'place';
      state._meepleOpts = [];
      if (!drawTile()) return;
      render();
      netEmit();
      if (local && local.aiSeats && local.aiSeats[state.turn]) later(() => aiTurn(state.turn), 420);
      else if (!net && !local && state.turn === 1) later(aiTurn, 420);
    }

    function placeTile(x, y, rot) {
      if (state.phase !== 'place' || !state.current || ended) return false;
      const legal = state.validSpots.some(s => s.x === x && s.y === y && s.rot === rot);
      if (!legal) return false;
      const t = rotated(state.current, rot);
      t.meeples = [];
      t.owner = state.turn;
      state.board[key(x, y)] = t;
      state.placed += 1;
      state.current = null;
      state.validSpots = [];
      state.phase = 'meeple';
      state._meepleOpts = state.players[state.turn].meeple > 0 ? meepleOptions(x, y, t) : [];
      state._lastPlace = { x: x, y: y };
      log(state.players[state.turn].name + '放置了' + t.name);
      return true;
    }

    function placeMeeple(fid) {
      if (state.phase !== 'meeple' || ended) return false;
      const p = state.players[state.turn];
      if (p.meeple <= 0) return false;
      const allowed = state._meepleOpts || [];
      if (!allowed.some(o => o.id === fid)) return false;
      const t = state.board[key(state._lastPlace.x, state._lastPlace.y)];
      t.meeples = t.meeples || [];
      const opt = allowed.find(o => o.id === fid);
      t.meeples.push({ owner: state.turn, fid: fid, type: opt ? opt.type : undefined, anchor: opt ? opt.anchor : undefined });
      p.meeple -= 1;
      log(state.players[state.turn].name + '派出 1 枚米宝');
      finishTurn();
      return true;
    }

    function skipMeeple() {
      if (state.phase !== 'meeple' || ended) return false;
      finishTurn();
      return true;
    }

    function finishTurn() {
      if (ended) return;
      const evs = scoreCompleted();
      evs.forEach(e => {
        log(state.players[e.owner].name + '完成' + TYPE_NAME[e.type] + ' +' + e.pts + ' 分');
      });
      const count = local ? local.count : 2;
      const next = (state.turn + 1) % count;
      state.turn = next;
      if (local && !online) {
        // AI 托管席位无需交接遮罩，直接抽牌并触发 AI 行动
        if (local.aiSeats && local.aiSeats[next]) { beginTurn(); return; }
        // 本地多人交接遮罩，防止上一位的棋盘被偷看
        handoverBusy = true;
        render();
        GameUI.handover(local.names[next], GameUI.COLORS[next], '请把设备交给下一位玩家').then(() => {
          handoverBusy = false;
          if (ended) return;
          beginTurn();
        });
        return;
      }
      beginTurn(); // 抽下一张牌（牌堆空则在 drawTile 内触发 endGame）
    }

    /* ---------- AI ---------- */
    function aiTurn(seat) {
      seat = typeof seat === 'number' ? seat : 1;
      if (ended || state.turn !== seat || state.phase !== 'place') return;
      // 评估每个合法放置点：优先完成可得分特征
      let best = null, bestScore = -1;
      state.validSpots.forEach(s => {
        const t = rotated(state.current, s.rot);
        const k = key(s.x, s.y);
        state.board[k] = t;
        const feats = analyzeFeatures().features;
        let sc = Math.random() * 0.6;
        ['city', 'road', 'mono'].forEach(type => {
          Object.values(feats[type]).forEach(f => {
            if (f.complete && f.tiles[k]) {
              const n = Object.keys(f.tiles).length;
              const pts = type === 'city' ? n * 2 + (f.shields || 0) * 2 : n;
              sc += pts + 2;
            }
          });
        });
        delete state.board[k];
        if (sc > bestScore) { bestScore = sc; best = s; }
      });
      if (!best) { skipMeeple(); return; }
      placeTile(best.x, best.y, best.rot);

      // 米宝决策：优先能立即完成的特征，其次占城/修道院/道路，偶尔务农
      const opts = state._meepleOpts || [];
      const feats = analyzeFeatures().features;
      let pick = null;
      if (state.players[seat].meeple > 0 && opts.length) {
        opts.forEach(o => {
          const f = feats[o.type][o.id];
          if (f && f.complete) pick = o.id;
        });
        if (!pick && Math.random() < 0.55) {
          const mono = opts.find(o => o.type === 'mono');
          const city = opts.find(o => o.type === 'city');
          const road = opts.find(o => o.type === 'road');
          const field = opts.find(o => o.type === 'field');
          const chosen = (mono || city || road || (Math.random() < 0.25 ? field : null));
          if (chosen) pick = chosen.id;
        }
      }
      if (pick) placeMeeple(pick); else skipMeeple();
    }

    /* ---------- 终局计分 ---------- */
    function endGame() {
      if (ended) return;
      ended = true;
      state.phase = 'ended';
      state.ended = true;
      state.current = null;
      state.validSpots = [];
      const analysis = analyzeFeatures();
      const feats = analysis.features;
      remapMeeples(analysis);

      // 未完成道路/修道院：每块 1 分；未完成城市：每块 1 分 + 盾徽 1 分
      ['road', 'mono', 'city'].forEach(type => {
        Object.values(feats[type]).forEach(f => {
          if (f.complete) return;
          const claims = claimsOn(f);
          if (!claims.length) return;
          let pts = Object.keys(f.tiles).length;
          if (type === 'city') pts += (f.shields || 0);
          payClaim(claims, pts, null, type);
        });
      });

      // 草原：每接触 1 座已完成城市 3 分
      const completeCityIds = Object.keys(feats.city).filter(id => feats.city[id].complete);
      const completeSet = {};
      completeCityIds.forEach(id => { completeSet[id] = true; });
      Object.values(feats.field).forEach(f => {
        const claims = claimsOn(f);
        if (!claims.length) return;
        const touched = {};
        Object.keys(f.tiles).forEach(k => {
          const t = state.board[k];
          t.cityGroups.forEach(g => g.forEach(e => {
            const cid = analysis.cityEdgeMap[k + ':' + e];
            if (cid && completeSet[cid]) touched[cid] = true;
          }));
        });
        const pts = Object.keys(touched).length * 3;
        if (pts > 0) payClaim(claims, pts, null, 'field');
      });

      // 终局兜底：回收所有仍留在版图上的米宝，保证 手牌米宝 + 场上米宝 = 7 守恒
      tileKeysArr().forEach(k => {
        (state.board[k].meeples || []).forEach(m => {
          if (state.players[m.owner]) state.players[m.owner].meeple += 1;
        });
        state.board[k].meeples = [];
      });

      log('终局：' + state.players.map(p => p.name + ' ' + p.score + ' 分').join(' : '));
      render();
      netEmit();
      if (local) {
        const ranked = state.players.slice().sort((a, b) => b.score - a.score);
        const mine = state.players[myIdx] || state.players[0];
        later(function () {
          onEnd({
            win: ranked[0] === mine,
            playerScore: mine.score,
            aiScore: ranked[0] ? ranked[0].score : 0,
            scoreText: ranked.map(p => p.name + ' ' + p.score).join(' · '),
            playerName: mine.name,
            tiles: state.placed,
            local: !online,
          });
        }, 400);
        return;
      }
      later(function () {
        onEnd({
          win: state.players[myIdx].score >= state.players[oppIdx].score,
          playerScore: state.players[myIdx].score,
          aiScore: state.players[oppIdx].score,
          playerName: state.players[myIdx].name,
          tiles: state.placed,
        });
      }, 400);
    }

    /* ---------- 渲染 ---------- */
    function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

    function tileSVG(t, size) {
      size = size || 64;
      const uid = 'ca' + String(t.id || 'x').replace(/[^a-zA-Z0-9]/g, '') + 'r' + (t.rot || 0);
      let s = '<svg viewBox="0 0 100 100" width="' + size + '" height="' + size + '" class="ca-tile-svg">';
      s += '<defs><clipPath id="' + uid + '"><rect x="0" y="0" width="100" height="100"/></clipPath></defs>';
      // 草原底 + 极淡网格，相邻地块自然连成大片
      s += '<g clip-path="url(#' + uid + ')">';
      s += '<rect x="0" y="0" width="100" height="100" fill="' + COLOR.F + '"/>';
      s += '<path d="M50,0 V100 M0,50 H100" stroke="' + COLOR.F_LINE + '" stroke-width="0.7" opacity="0.5"/>';
      // 道路：外框(沙棕) + 内芯(米白)，相邻道路在边处无缝衔接
      const roadOuter = { 0: 'M40,0 H60 V54 H40 Z', 1: 'M46,40 H100 V60 H46 Z', 2: 'M40,46 H60 V100 H40 Z', 3: 'M0,40 H54 V60 H0 Z' };
      const roadInner = { 0: 'M44,0 H56 V52 H44 Z', 1: 'M48,44 H100 V56 H48 Z', 2: 'M44,48 H56 V100 H44 Z', 3: 'M0,44 H52 V56 H0 Z' };
      [0, 1, 2, 3].forEach(e => { if (t.edges[e] === 'R') s += '<path d="' + roadOuter[e] + '" fill="' + COLOR.ROAD_OUT + '"/>'; });
      [0, 1, 2, 3].forEach(e => { if (t.edges[e] === 'R') s += '<path d="' + roadInner[e] + '" fill="' + COLOR.ROAD_IN + '"/>'; });
      if (t.edges.some(e => e === 'R')) s += '<rect x="44" y="44" width="12" height="12" fill="' + COLOR.ROAD_IN + '"/>';
      // 城市：以每条城市边中点为中心的沙色圆形城镇，连城自动融合
      const cityCenter = [[50, 0], [100, 50], [50, 100], [0, 50]];
      const cityEdges = [0, 1, 2, 3].filter(e => t.edges[e] === 'C');
      cityEdges.forEach(e => {
        s += '<circle cx="' + cityCenter[e][0] + '" cy="' + cityCenter[e][1] + '" r="34" fill="' + COLOR.CITY + '" stroke="' + COLOR.CITY_LINE + '" stroke-width="2.2"/>';
      });
      // 城镇小屋（每个城市组画一个）
      (t.cityGroups || []).forEach(g => {
        const e = g[0];
        if (e == null) return;
        const housePos = [[50, 16], [84, 50], [50, 84], [16, 50]][e];
        s += '<g transform="translate(' + (housePos[0] - 7) + ',' + (housePos[1] - 6) + ')">' +
          '<rect x="1" y="5" width="12" height="9" rx="1" fill="#fff7e6" stroke="#9c7446" stroke-width="1.2"/>' +
          '<path d="M0,6 L7,0 L14,6 Z" fill="#c8644b" stroke="#9c7446" stroke-width="1"/>' +
          '<rect x="5" y="9" width="4" height="5" fill="#9c7446"/></g>';
      });
      // 盾徽：小盾形
      if (t.shield) {
        const se = cityEdges.length ? cityEdges[0] : 0;
        const sp = cityCenter[se];
        const sx = se === 1 ? sp[0] - 18 : (se === 3 ? sp[0] + 18 : sp[0]);
        const sy = se === 2 ? sp[1] - 18 : (se === 0 ? sp[1] + 18 : sp[1]);
        for (let i = 0; i < t.shield; i++) {
          const cx = sx + (i ? (se === 1 || se === 3 ? 0 : 14) : 0);
          const cy = sy + (i ? (se === 1 || se === 3 ? 14 : 0) : 0);
          s += '<path d="M' + (cx - 5) + ',' + (cy - 5) + ' H' + (cx + 5) + ' V' + (cy + 2) +
            ' L' + cx + ',' + (cy + 8) + ' L' + (cx - 5) + ',' + (cy + 2) + ' Z" fill="#f2c14e" stroke="#a9761f" stroke-width="1.2"/>';
        }
      }
      // 修道院：红顶小教堂
      if (t.mono === 'M') {
        s += '<g transform="translate(36,36)">' +
          '<rect x="2" y="12" width="24" height="18" rx="2" fill="#fbf3e2" stroke="#9c7446" stroke-width="1.8"/>' +
          '<path d="M0,13 L14,2 L28,13 Z" fill="#c85448" stroke="#8e3a31" stroke-width="1.6"/>' +
          '<rect x="11" y="20" width="6" height="10" rx="3" fill="#9c7446"/>' +
          '<rect x="12" y="5" width="4" height="6" fill="#e8d8be"/></g>';
      }
      s += '</g></svg>';
      return s;
    }

    function meepleSVG(color, lying) {
      if (lying) return '<svg viewBox="0 0 30 22" width="20" height="15"><ellipse cx="15" cy="11" rx="11" ry="8" fill="' + color + '" stroke="#ffffff" stroke-width="1.5"/></svg>';
      return '<svg viewBox="0 0 30 34" width="20" height="23"><circle cx="15" cy="8" r="6" fill="' + color + '" stroke="#ffffff" stroke-width="1.4"/><path d="M5,30 Q5,16 15,16 Q25,16 25,30 Z" fill="' + color + '" stroke="#ffffff" stroke-width="1.4"/></svg>';
    }

    /** 米宝按所在特征落在城市/道路/修道院/草原的典型位置 */
    function meeplePos(t, m) {
      const type = (m.fid || '')[0];
      if (type === 'c') {
        const e = t.edges.findIndex(x => x === 'C');
        const p = [[50, 18], [82, 50], [50, 82], [18, 50]][e < 0 ? 0 : e];
        return { left: (p[0] - 10) + '%', top: (p[1] - 12) + '%', lying: false };
      }
      if (type === 'r') return { left: '40%', top: '40%', lying: false };
      if (type === 'm') return { left: '40%', top: '44%', lying: false };
      return { left: '5%', top: '5%', lying: true };
    }

    function render() {
      if (!mount) return;
      if (!state) {
        mount.innerHTML = '<div class="net-wait">⏳ 等待房主开始对局…</div>';
        return;
      }
      const me = local ? state.players[state.turn] : state.players[myIdx];
      const opp = local ? state.players[(state.turn + 1) % state.players.length] : state.players[oppIdx];
      const keys = Object.keys(state.board);
      let minX = 0, maxX = 0, minY = 0, maxY = 0;
      keys.forEach(k => {
        const [x, y] = k.split(',').map(Number);
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      });
      // 将所有合法放置点纳入边界并留出 1 格外边距，避免负坐标格溢出被状态条遮挡
      if (state.validSpots) state.validSpots.forEach(s => {
        minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
        minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
      });
      minX -= 1; maxX += 1; minY -= 1; maxY += 1;
      const CELL = 66;
      const cols = maxX - minX + 1, rows = maxY - minY + 1;

      let boardHtml = '';
      keys.forEach(k => {
        const [x, y] = k.split(',').map(Number);
        const t = state.board[k];
        const left = (x - minX) * CELL, top = (y - minY) * CELL;
        boardHtml += '<div class="ca-board-tile" style="left:' + left + 'px;top:' + top + 'px">' + tileSVG(t, CELL - 2);
        (t.meeples || []).forEach(m => {
          const pos = meeplePos(t, m);
          boardHtml += '<span class="ca-meeple ca-m-' + m.owner + '" style="left:' + pos.left + ';top:' + pos.top +
            '" title="' + esc(state.players[m.owner].name) + '">' + meepleSVG(meepleColor(m.owner), pos.lying) + '</span>';
        });
        boardHtml += '</div>';
      });

      let spotsHtml = '';
      if (state.phase === 'place' && state.current && myTurnLocal()) {
        // 同一格只显示当前朝向的一个按钮，避免不同旋转方向互相遮挡
        state.validSpots.filter(s => s.rot === state.currentRot).forEach(s => {
          const left = (s.x - minX) * CELL, top = (s.y - minY) * CELL;
          spotsHtml += '<button class="ca-spot ca-spot-cur" data-confirm="确定把这块地放到此位置吗？放置后不可撤销。" data-spot="' + s.x + ',' + s.y + ',' + s.rot +
            '" style="left:' + left + 'px;top:' + top + 'px" title="放置此方向"></button>';
        });
      }

      const bw = cols * CELL, bh = rows * CELL;
      let handHtml = '';
      if (state.phase === 'place' && state.current && myTurnLocal()) {
        const t = rotated(state.current, state.currentRot);
        const curCount = state.validSpots.filter(s => s.rot === state.currentRot).length;
        handHtml = '<div class="ca-hand">' +
          '<div class="ca-hand-tile">' + tileSVG(t, 96) + '</div>' +
          '<div class="ca-hand-info"><div class="ca-hand-name">' + esc(t.name) + '</div>' +
          '<div class="ca-hand-rot">旋转：<button class="btn btn-ghost btn-sm" data-act="rot">↻ 转 90°</button>' +
          '<span class="ca-hand-tip">当前朝向可放 ' + curCount + ' 处</span></div>' +
          '<div class="ca-hand-tip">' + (curCount ? '点击棋盘绿色虚线格放置。' : '当前朝向无合法位置，点「转 90°」换个方向。') +
          (local ? '当前由 <b>' + esc(me.name) + '</b> 行动' : (myIdx === 0 ? '绿色' : '蓝色') + '米宝属于你') + '</div></div></div>';
      } else if (state.phase === 'meeple' && myTurnLocal()) {
        const opts = state._meepleOpts || [];
        handHtml = '<div class="ca-hand ca-meeple-phase"><div class="ca-hand-info">' +
          '<div class="ca-hand-name">🗿 是否派出米宝？</div>' +
          '<div class="ca-meeple-opts">' + (opts.length ? opts.map(o =>
            '<button class="btn btn-ghost btn-sm" data-confirm="确定把米宝派到这个地形吗？" data-meeple="' + esc(o.id) + '">' + (ROLE_NAME[o.type] || o.type) + '</button>'
          ).join('') : '<span class="ca-hand-tip">该地块无可占领特征</span>') + '</div>' +
          '<button class="btn btn-primary btn-sm" data-act="skip" data-confirm="确定本回合不派米宝吗？">跳过</button>' +
          '</div></div>';
      } else if (state.ended || ended) {
        const ranked = state.players.slice().sort((a, b) => b.score - a.score);
        handHtml = '<div class="ca-hand"><div class="ca-hand-info"><div class="ca-hand-name">🏁 对局结束 · ' +
          (local ? '🏆 ' + esc(ranked[0].name) + ' 获胜（' + ranked.map(p => esc(p.name) + ' ' + p.score + ' 分').join(' / ') + '）'
            : esc(me.name) + ' ' + me.score + ' : ' + opp.score + ' ' + esc(opp.name)) + '</div></div></div>';
      } else {
        handHtml = '<div class="ca-hand"><div class="ca-hand-info"><div class="ca-hand-name">' +
          (local && handoverBusy ? '🔄 正在交接设备，请下一位玩家接手…'
            : (online ? '⏳ 等待 ' + esc(me.name) + ' 行动…' : '⏳ 等待 ' + esc(opp.name) + ' 行动…')) +
          '</div></div></div>';
      }

      // 本地多人玩家条
      const localPlayersHtml = local
        ? '<div class="gu-players">' + state.players.map((p, i) =>
            '<div class="gu-player-chip ' + (i === state.turn ? 'cur' : '') + '" style="--gu-c:' + GameUI.COLORS[i] + '">' +
              '<span class="gu-dot"></span>' + esc(p.name) +
              '<small>' + p.score + ' 分 · 米宝 ' + p.meeple + '</small>' +
            '</div>').join('') + '</div>'
        : '';

      const myTurn = myTurnLocal();
      const scorebarHtml = local
        ? localPlayersHtml
        : '<div class="ca-scorebar">' +
            '<div class="ca-score-side"><span>🟢 ' + esc(state.players[0].name) + '</span><b>' + state.players[0].score + '</b><small>米宝 ' + state.players[0].meeple + '</small></div>' +
            '<div class="ca-score-mid">VS</div>' +
            '<div class="ca-score-side"><span>🔵 ' + esc(state.players[1].name) + '</span><b>' + state.players[1].score + '</b><small>米宝 ' + state.players[1].meeple + '</small></div>' +
          '</div>';
      const content = mount.querySelector('.ca-root-content') || (() => {
        mount.innerHTML = '<div class="ca-root-content"></div>';
        return mount.querySelector('.ca-root-content');
      })();
      content.innerHTML =
        '<div class="ca-game">' +
          scorebarHtml +
          '<div class="ca-status">' + (state.ended ? '对局结束' : (myTurn
            ? ((local ? esc(me.name) + ' 的回合' : '你的回合') + ' · ' + (state.phase === 'place' ? '放置地块' : '派出米宝'))
            : '等待 ' + esc(opp.name) + ' 行动…')) +
            ' · 剩余地块 ' + state.deck.length + '</div>' +
          '<div class="ca-board-wrap"><div class="ca-board" style="width:' + bw + 'px;height:' + bh + 'px">' + boardHtml + spotsHtml + '</div></div>' +
          handHtml +
          '<div class="ca-log">' + state.log.slice(0, 4).map(l => '<div>' + esc(l) + '</div>').join('') + '</div>' +
        '</div>';
      bindEvents();
      updateActionBar();
    }

    /** 底部行动条：旋转 / 派米宝（多重选择弹窗） / 跳过 */
    function updateActionBar() {
      if (!actionBar) return;
      const can = myTurnLocal();
      const ph = state ? state.phase : '';
      const items = [];
      if (ph === 'place') {
        items.push({ key: 'rot', icon: '↻', label: '旋转 90°', disabled: !can });
      } else if (ph === 'meeple') {
        const opts = (state && state._meepleOpts) || [];
        items.push({ key: 'choose-meeple', icon: '🗿', label: '派出米宝', disabled: !can || !opts.length });
        items.push({ key: 'skip', icon: '⏭️', label: '跳过', disabled: !can });
      }
      actionBar.update(items);
    }
    function onBarPick(key) {
      if (!myTurnLocal()) return;
      if (key === 'rot') { act('rot'); return; }
      if (key === 'skip') { act('skip'); return; }
      if (key === 'choose-meeple') {
        const opts = state._meepleOpts || [];
        if (!opts.length) return;
        if (opts.length === 1) { act('meeple', { fid: opts[0].id }); return; }
        GameUI.choose({
          title: '🗿 选择米宝放置的地形',
          desc: '可占领 ' + opts.length + ' 处特征，选择一处派出米宝',
          options: opts.map(o => ({ key: o.id, label: ROLE_NAME[o.type] || o.type, sub: '占领后完成该特征即可得分' })),
        }).then(fid => { if (fid) act('meeple', { fid: fid }); });
      }
    }

    /** 统一动作入口：单机/房主直接执行并广播，访客转换为联机指令 */
    function act(t, data) {
      if (!state || ended || !myTurnLocal()) return false;
      data = data || {};
      if (t === 'rot' && state.phase === 'place') {
        state.currentRot = (state.currentRot + 1) % 4;
        render();
        return true;
      }
      if (spectator) return false;
      if (isGuest) { net.onCommand(t, data); return true; }
      let ok = false;
      if (t === 'place' && state.phase === 'place') ok = placeTile(data.x, data.y, data.rot);
      else if (t === 'meeple' && state.phase === 'meeple') ok = placeMeeple(data.fid);
      else if (t === 'skip' && state.phase === 'meeple') ok = skipMeeple();
      if (ok) { render(); netEmit(); }
      return ok;
    }

    function bindEvents() {
      const content = mount.querySelector('.ca-root-content') || mount;
      content.querySelectorAll('[data-spot]').forEach(el => {
        el.onclick = function () {
          const p = el.getAttribute('data-spot').split(',').map(Number);
          act('place', { x: p[0], y: p[1], rot: p[2] });
        };
      });
      const rot = content.querySelector('[data-act="rot"]');
      if (rot) rot.onclick = function () { act('rot'); };
      const skip = content.querySelector('[data-act="skip"]');
      if (skip) skip.onclick = function () { act('skip'); };
      content.querySelectorAll('[data-meeple]').forEach(el => {
        el.onclick = function () { act('meeple', { fid: el.getAttribute('data-meeple') }); };
      });
    }

    /* ---------- 联机：房主执行访客指令 ---------- */
    function handleCommand(cmd) {
      if (!net || !isHost || !state || ended || !cmd) return;
      if (online) {
        if (cmd.seat !== state.turn) return;
      } else if (state.turn !== 1) return;
      if (cmd.t === 'place' && state.phase === 'place') placeTile(cmd.x, cmd.y, cmd.rot);
      else if (cmd.t === 'meeple' && state.phase === 'meeple') placeMeeple(cmd.fid);
      else if (cmd.t === 'skip' && state.phase === 'meeple') skipMeeple();
      else return;
      render();
      netEmit();
    }

    function applyState(raw) {
      if (!raw) return;
      state = importState(raw);
      render();
      if (state.ended && !ended) {
        ended = true;
        const ranked = state.players.slice().sort((a, b) => b.score - a.score);
        const me = state.players[myIdx] ? state.players[myIdx].score : 0;
        const opp = state.players[oppIdx] ? state.players[oppIdx].score : 0;
        later(function () {
          onEnd({
            win: online ? ranked[0] === state.players[myIdx] : me >= opp,
            playerScore: me,
            aiScore: online ? (ranked[0] ? ranked[0].score : 0) : opp,
            scoreText: ranked.map(p => p.name + ' ' + p.score).join(' · '),
            playerName: state.players[myIdx].name, tiles: state.placed,
          });
        }, 300);
      }
    }

    /* ---------- 生命周期 ---------- */
    function start(el) {
      clearTimers();
      ended = false;
      handoverBusy = false;
      mountWrap = el || mount;
      if (mountWrap) {
        mountWrap.innerHTML = '';
        const content = document.createElement('div');
        mountWrap.appendChild(content);
        mount = content;
        if (typeof GameUI !== 'undefined') actionBar = GameUI.actionBar(mountWrap, onBarPick);
      } else { mount = null; actionBar = null; }
      if (isGuest) {
        // 访客牌堆由房主生成，等待房主广播权威状态
        state = null;
        render();
        return;
      }
      state = newState();
      const st = state.start || buildDeck().start;
      const placed = rotated(st, 0);
      placed.meeples = [];
      placed.owner = null;
      state.board['0,0'] = placed;
      state.placed = 1;
      log('起始牌已放置，' + state.players[0].name + ' 先手');
      beginTurn();
      if (local && !online) GameUI.handover(local.names[0], GameUI.COLORS[0], '第一位玩家请接手').then(() => render());
    }

    function destroy() { clearTimers(); if (actionBar) { actionBar.destroy(); actionBar = null; } if (mountWrap) mountWrap.innerHTML = ''; }

    return {
      start: start, destroy: destroy,
      applyState: applyState, handleCommand: handleCommand,
      act: act, getState: function () { return state; },
    };
  }

  global.Carcassonne = { createGame: createGame };
  if (typeof module !== 'undefined' && module.exports) module.exports = { Carcassonne: global.Carcassonne };
})(typeof window !== 'undefined' ? window : globalThis);
