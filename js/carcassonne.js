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
  const TILE_DEFS = [
    // —— 修道院 6 ——
    { edges: 'FFFF', mono: 'M', n: 4, name: '修道院' },
    { edges: 'FFRF', mono: 'M', n: 2, name: '修道院带路' },
    // —— 只有路 22 ——
    { edges: 'RFRF', n: 8, name: '直路' },
    { edges: 'FRRF', n: 9, name: '弯路' },
    { edges: 'FRRR', n: 4, name: '三岔路' },
    { edges: 'RRRR', n: 1, name: '十字路' },
    // —— 只有城 23 ——
    { edges: 'CFFF', cityGroups: [[0]], n: 5, name: '单边城' },
    { edges: 'CCFF', cityGroups: [[0, 1]], n: 3, name: '相邻连城' },
    { edges: 'CCFF', cityGroups: [[0, 1]], shield: 1, n: 2, name: '相邻连城(盾)' },
    { edges: 'CCFF', cityGroups: [[0], [1]], n: 2, name: '相邻双城' },
    { edges: 'CFCF', cityGroups: [[0, 2]], n: 2, name: '对角连城' },
    { edges: 'CFCF', cityGroups: [[0, 2]], shield: 1, n: 1, name: '对角连城(盾)' },
    { edges: 'CFCF', cityGroups: [[0], [2]], n: 3, name: '对角双城' },
    { edges: 'CCCF', cityGroups: [[0, 1, 2]], n: 3, name: '三边城' },
    { edges: 'CCCF', cityGroups: [[0, 1, 2]], shield: 1, n: 1, name: '三边城(盾)' },
    { edges: 'CCCC', cityGroups: [[0, 1, 2, 3]], shield: 1, n: 1, name: '四边城' },
    // —— 城+路 21 ——
    { edges: 'CRFR', cityGroups: [[0]], n: 4, name: '单边城+直路', start: true },
    { edges: 'CRRF', cityGroups: [[0]], n: 3, name: '单边城+右弯' },
    { edges: 'CFRR', cityGroups: [[0]], n: 3, name: '单边城+左弯' },
    { edges: 'CRRR', cityGroups: [[0]], n: 3, name: '单边城+三岔' },
    { edges: 'CCRR', cityGroups: [[0, 1]], n: 3, name: '连城+弯' },
    { edges: 'CCRR', cityGroups: [[0, 1]], shield: 1, n: 1, name: '连城+弯(盾)' },
    { edges: 'CCRR', cityGroups: [[0, 1]], shield: 2, n: 1, name: '连城+弯(双盾)' },
    { edges: 'CCCR', cityGroups: [[0, 1, 2]], n: 1, name: '三边城+路' },
    { edges: 'CCCR', cityGroups: [[0, 1, 2]], shield: 1, n: 2, name: '三边城+路(盾)' },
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

  const COLOR = { F: '#a8d98a', R: '#e9c46a', C: '#c94f4f' };

  function createGame(opts) {
    opts = opts || {};
    const onEnd = typeof opts.onEnd === 'function' ? opts.onEnd : function () {};
    const pname = opts.playerName || '你';
    const net = opts.net && opts.net.enabled ? {
      enabled: true,
      mySide: opts.net.mySide === 'guest' ? 'guest' : 'host',
      oppName: opts.net.oppName || '对手',
      hostName: opts.net.hostName || pname,
      guestName: opts.net.guestName || '对手',
      onState: typeof opts.net.onState === 'function' ? opts.net.onState : function () {},
      onCommand: typeof opts.net.onCommand === 'function' ? opts.net.onCommand : function () {},
    } : null;
    const isHost = !net || net.mySide === 'host';
    const isGuest = !!(net && net.mySide === 'guest');
    // 统一使用房主坐标系：players[0]=房主/单人玩家(绿)，players[1]=访客/AI(蓝)
    const myIdx = isGuest ? 1 : 0;
    const oppIdx = 1 - myIdx;

    let state = null;
    let mount = null;
    let ended = false;
    let timers = [];

    function later(fn, ms) { const t = setTimeout(fn, ms); timers.push(t); }
    function clearTimers() { timers.forEach(clearTimeout); timers = []; }
    function key(x, y) { return x + ',' + y; }
    function netEmit() { if (net && isHost && state) net.onState(exportState()); }
    function exportState() { return JSON.parse(JSON.stringify(state)); }
    function importState(raw) { return JSON.parse(JSON.stringify(raw)); }
    function myTurnLocal() { return !!state && !ended && state.phase !== 'ended' && state.turn === myIdx; }
    function tileKeysArr() { return Object.keys(state.board); }
    function tileAt(x, y) { return state.board[key(x, y)] || null; }
    function meepleColor(owner) { return owner === 0 ? '#2f9e44' : '#1971c2'; }

    function newState() {
      const built = buildDeck();
      const players = [
        { name: isHost ? (net ? net.hostName : pname) : (net ? net.guestName : '电脑部落'), isAI: !net && !isGuest, score: 0, meeple: 7 },
        { name: isHost ? (net ? net.guestName : '电脑部落') : (net ? net.hostName : pname), isAI: !net && !isGuest, score: 0, meeple: 7 },
      ];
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
      tileKeys.forEach(k => {
        const t = state.board[k];
        const [x, y] = k.split(',').map(Number);
        [0, 1, 2, 3].forEach(e => {
          if (t.edges[e] !== 'R') return;
          const root = roadDsu.find(roadNode(k, e));
          if (!roadRootInfo[root]) roadRootInfo[root] = { tiles: {}, open: false };
          roadRootInfo[root].tiles[k] = true;
          const nb = neighbors(x, y)[e];
          const nt = tileAt(nb.x, nb.y);
          if (!nt || nt.edges[(e + 2) % 4] !== 'R') roadRootInfo[root].open = true;
        });
      });
      Object.keys(roadRootInfo).forEach(root => {
        const info = roadRootInfo[root];
        const id = 'r:' + Object.keys(info.tiles).sort().join('|');
        features.road[id] = { id: id, type: 'road', tiles: info.tiles, complete: !info.open };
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
      Object.keys(fieldRootInfo).forEach(root => {
        const info = fieldRootInfo[root];
        const id = 'f:' + Object.keys(info.tiles).sort().join('|');
        features.field[id] = { id: id, type: 'field', tiles: info.tiles, corners: info.corners, complete: false };
      });

      return { features: features, cityEdgeMap: cityEdgeMap };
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
        opts.push({ id: list[0].id, type: type });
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
        state.board[k].meeples = (state.board[k].meeples || []).filter(m => m.fid !== fid);
      });
    }

    /** 结算所有已完成且有米宝的特征，并回收米宝 */
    function scoreCompleted() {
      const feats = analyzeFeatures().features;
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
      if (!net && state.turn === 1) later(aiTurn, 420);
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
      t.meeples.push({ owner: state.turn, fid: fid });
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
      state.turn = state.turn === 0 ? 1 : 0;
      beginTurn(); // 抽下一张牌（牌堆空则在 drawTile 内触发 endGame）
    }

    /* ---------- AI ---------- */
    function aiTurn() {
      if (ended || state.turn !== 1 || state.phase !== 'place') return;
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
      if (state.players[1].meeple > 0 && opts.length) {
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

      log('终局：' + state.players[0].name + ' ' + state.players[0].score + ' 分 : ' +
        state.players[1].name + ' ' + state.players[1].score + ' 分');
      render();
      netEmit();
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
      let s = '<svg viewBox="0 0 100 100" width="' + size + '" height="' + size + '" class="ca-tile-svg">';
      s += '<rect x="0" y="0" width="100" height="100" fill="' + COLOR.F + '" stroke="#5b8c3a" stroke-width="2"/>';
      const cityEdges = {
        0: 'M12,0 H88 V28 H12 Z',
        1: 'M100,12 V88 H72 V12 Z',
        2: 'M12,100 H88 V72 H12 Z',
        3: 'M0,12 V88 H28 V12 Z',
      };
      [0, 1, 2, 3].forEach(e => { if (t.edges[e] === 'C') s += '<path d="' + cityEdges[e] + '" fill="' + COLOR.C + '" stroke="#8f2f2f" stroke-width="1.5"/>'; });
      // 相邻城市边之间补一块连接，让连城视觉上是一整座
      const cornerCity = [
        { a: 0, b: 1, d: 'M72,0 H88 V28 H72 Z' },
        { a: 1, b: 2, d: 'M72,72 H100 V88 H72 Z' },
        { a: 2, b: 3, d: 'M12,72 H28 V100 H12 Z' },
        { a: 3, b: 0, d: 'M0,0 H28 V28 H12 Z' },
      ];
      cornerCity.forEach(c => { if (t.edges[c.a] === 'C' && t.edges[c.b] === 'C') s += '<path d="' + c.d + '" fill="' + COLOR.C + '"/>'; });
      // 四边全城填满中心
      if (t.edges.every(e => e === 'C')) s += '<rect x="26" y="26" width="48" height="48" fill="' + COLOR.C + '"/>';
      const roadPaths = { 0: 'M50,50 V0', 1: 'M50,50 H100', 2: 'M50,50 V100', 3: 'M50,50 H0' };
      // 先画城市再画路：道路通进城时在城边截断更自然，这里统一中心放射
      [0, 1, 2, 3].forEach(e => {
        if (t.edges[e] !== 'R') return;
        s += '<path d="' + roadPaths[e] + '" stroke="' + COLOR.R + '" stroke-width="12" fill="none"/>';
        s += '<path d="' + roadPaths[e] + '" stroke="#b8860b" stroke-width="1.5" fill="none" stroke-dasharray="4,3"/>';
      });
      if (t.shield) {
        for (let i = 0; i < t.shield; i++) {
          const cx = t.shield === 1 ? 50 : (30 + i * 40);
          s += '<circle cx="' + cx + '" cy="16" r="7" fill="#ffd166" stroke="#b8860b" stroke-width="1.5"/>';
        }
      }
      if (t.mono === 'M') {
        s += '<rect x="38" y="38" width="24" height="24" rx="3" fill="#f4e3c1" stroke="#8b5a2b" stroke-width="2"/>';
        s += '<path d="M34,38 L50,26 L66,38 Z" fill="#a94442"/>';
        s += '<rect x="46" y="48" width="8" height="14" fill="#8b5a2b"/>';
      }
      s += '</svg>';
      return s;
    }

    function meepleSVG(color) {
      return '<svg viewBox="0 0 30 34" width="20" height="23"><circle cx="15" cy="8" r="6" fill="' + color + '"/><path d="M5,30 Q5,16 15,16 Q25,16 25,30 Z" fill="' + color + '"/></svg>';
    }

    function render() {
      if (!mount) return;
      if (!state) {
        mount.innerHTML = '<div class="net-wait">⏳ 等待房主开始对局…</div>';
        return;
      }
      const me = state.players[myIdx], opp = state.players[oppIdx];
      const keys = Object.keys(state.board);
      let minX = 0, maxX = 0, minY = 0, maxY = 0;
      keys.forEach(k => {
        const [x, y] = k.split(',').map(Number);
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      });
      const CELL = 66;
      const cols = maxX - minX + 1, rows = maxY - minY + 1;

      let boardHtml = '';
      keys.forEach(k => {
        const [x, y] = k.split(',').map(Number);
        const t = state.board[k];
        const left = (x - minX) * CELL, top = (y - minY) * CELL;
        boardHtml += '<div class="ca-board-tile" style="left:' + left + 'px;top:' + top + 'px">' + tileSVG(t, CELL - 2);
        (t.meeples || []).forEach(m => {
          boardHtml += '<span class="ca-meeple ca-m-' + m.owner + '" title="' + esc(state.players[m.owner].name) + '">' + meepleSVG(meepleColor(m.owner)) + '</span>';
        });
        boardHtml += '</div>';
      });

      let spotsHtml = '';
      if (state.phase === 'place' && state.current && myTurnLocal()) {
        // 同一格只显示当前朝向的一个按钮，避免不同旋转方向互相遮挡
        state.validSpots.filter(s => s.rot === state.currentRot).forEach(s => {
          const left = (s.x - minX) * CELL, top = (s.y - minY) * CELL;
          spotsHtml += '<button class="ca-spot ca-spot-cur" data-spot="' + s.x + ',' + s.y + ',' + s.rot +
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
          (myIdx === 0 ? '绿色' : '蓝色') + '米宝属于你。</div></div></div>';
      } else if (state.phase === 'meeple' && myTurnLocal()) {
        const opts = state._meepleOpts || [];
        handHtml = '<div class="ca-hand ca-meeple-phase"><div class="ca-hand-info">' +
          '<div class="ca-hand-name">🗿 是否派出米宝？</div>' +
          '<div class="ca-meeple-opts">' + (opts.length ? opts.map(o =>
            '<button class="btn btn-ghost btn-sm" data-meeple="' + esc(o.id) + '">' + (ROLE_NAME[o.type] || o.type) + '</button>'
          ).join('') : '<span class="ca-hand-tip">该地块无可占领特征</span>') + '</div>' +
          '<button class="btn btn-primary btn-sm" data-act="skip">跳过</button>' +
          '</div></div>';
      } else if (state.ended || ended) {
        handHtml = '<div class="ca-hand"><div class="ca-hand-info"><div class="ca-hand-name">🏁 对局结束 · ' +
          esc(me.name) + ' ' + me.score + ' : ' + opp.score + ' ' + esc(opp.name) + '</div></div></div>';
      } else {
        handHtml = '<div class="ca-hand"><div class="ca-hand-info"><div class="ca-hand-name">⏳ 等待 ' + esc(opp.name) + ' 行动…</div></div></div>';
      }

      const myTurn = myTurnLocal();
      mount.innerHTML =
        '<div class="ca-game">' +
          '<div class="ca-scorebar">' +
            '<div class="ca-score-side"><span>🟢 ' + esc(state.players[0].name) + '</span><b>' + state.players[0].score + '</b><small>米宝 ' + state.players[0].meeple + '</small></div>' +
            '<div class="ca-score-mid">VS</div>' +
            '<div class="ca-score-side"><span>🔵 ' + esc(state.players[1].name) + '</span><b>' + state.players[1].score + '</b><small>米宝 ' + state.players[1].meeple + '</small></div>' +
          '</div>' +
          '<div class="ca-status">' + (state.ended ? '对局结束' : (myTurn ? '你的回合 · ' + (state.phase === 'place' ? '放置地块' : '派出米宝') : '等待 ' + esc(opp.name) + ' 行动…')) +
            ' · 剩余地块 ' + state.deck.length + '</div>' +
          '<div class="ca-board-wrap"><div class="ca-board" style="width:' + bw + 'px;height:' + bh + 'px">' + boardHtml + spotsHtml + '</div></div>' +
          handHtml +
          '<div class="ca-log">' + state.log.slice(0, 4).map(l => '<div>' + esc(l) + '</div>').join('') + '</div>' +
        '</div>';
      bindEvents();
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
      if (isGuest) { net.onCommand(t, data); return true; }
      let ok = false;
      if (t === 'place' && state.phase === 'place') ok = placeTile(data.x, data.y, data.rot);
      else if (t === 'meeple' && state.phase === 'meeple') ok = placeMeeple(data.fid);
      else if (t === 'skip' && state.phase === 'meeple') ok = skipMeeple();
      if (ok) { render(); netEmit(); }
      return ok;
    }

    function bindEvents() {
      mount.querySelectorAll('[data-spot]').forEach(el => {
        el.onclick = function () {
          const p = el.getAttribute('data-spot').split(',').map(Number);
          act('place', { x: p[0], y: p[1], rot: p[2] });
        };
      });
      const rot = mount.querySelector('[data-act="rot"]');
      if (rot) rot.onclick = function () { act('rot'); };
      const skip = mount.querySelector('[data-act="skip"]');
      if (skip) skip.onclick = function () { act('skip'); };
      mount.querySelectorAll('[data-meeple]').forEach(el => {
        el.onclick = function () { act('meeple', { fid: el.getAttribute('data-meeple') }); };
      });
    }

    /* ---------- 联机：房主执行访客指令 ---------- */
    function handleCommand(cmd) {
      if (!net || !isHost || !state || ended || !cmd) return;
      if (state.turn !== 1) return;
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
        const me = state.players[myIdx].score, opp = state.players[oppIdx].score;
        later(function () {
          onEnd({ win: me >= opp, playerScore: me, aiScore: opp, playerName: state.players[myIdx].name, tiles: state.placed });
        }, 300);
      }
    }

    /* ---------- 生命周期 ---------- */
    function start(el) {
      clearTimers();
      ended = false;
      mount = el || mount;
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
    }

    function destroy() { clearTimers(); if (mount) mount.innerHTML = ''; }

    return {
      start: start, destroy: destroy,
      applyState: applyState, handleCommand: handleCommand,
      act: act, getState: function () { return state; },
    };
  }

  global.Carcassonne = { createGame: createGame };
  if (typeof module !== 'undefined' && module.exports) module.exports = { Carcassonne: global.Carcassonne };
})(typeof window !== 'undefined' ? window : globalThis);
