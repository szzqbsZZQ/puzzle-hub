/* ============================================================
 * 联机对战 · 点灯竞速（Akari Race）
 * 2~4 位玩家各自解同一道题，实时显示进度，先解开者获胜。
 * 依赖：akari.js（normalizeGrid/computeLit/validateSolution）、net.js
 * 暴露：window.MPLightup.createRace({ room, mount, me, seats, oppName, puzzle, onEnd })
 * ============================================================ */
(function (global) {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function createRace(opts) {
    var room = opts.room;
    var mount = opts.mount;
    var me = opts.me || { id: 'me', name: '我' };
    var oppName = opts.oppName || '对手';
    var seats = Array.isArray(opts.seats) ? opts.seats : [];
    var puzzle = opts.puzzle;
    var isHost = !!opts.isHost;
    var hostSid = opts.hostSid ? String(opts.hostSid) : '';
    var pendingSubmit = false; // 访客已提交解法，等待房主验证
    var onEnd = typeof opts.onEnd === 'function' ? opts.onEnd : function () {};
    // 会话级身份：与 net.js 的 from 一致，同账号多标签也能正确区分
    var selfId = (room && room.sid) || String(me.id);
    var rivals = {};   // sid -> { name, bulbs, ms, solved }
    seats.forEach(function (s) {
      if (s && s.sid && String(s.sid) !== String(selfId)) {
        rivals[String(s.sid)] = { name: s.name || '对手', bulbs: 0, ms: 0, solved: false };
      }
    });

    var grid = normalizeGrid(puzzle.grid);
    var bulbs = new Set();
    var marks = new Set();
    var moves = 0;
    var finished = false;
    var winner = null;           // { id, name, moves, ms }
    var startTime = Date.now();
    var progressTimer = null;

    function fmtTime(ms) {
      var s = Math.floor(ms / 1000);
      return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
    }
    function myElapsed() { return winner ? winner.ms : Date.now() - startTime; }

    function myProgress() {
      return { bulbs: bulbs.size, ms: myElapsed(), solved: !!winner && winner.id === selfId };
    }

    function broadcastProgress() {
      if (!room) return;
      room.send('lu_progress', myProgress());
    }

    function litCount() {
      var lit = computeLit(grid, bulbs);
      var n = 0;
      for (var r = 0; r < grid.length; r++) {
        for (var c = 0; c < grid.length; c++) if (grid[r][c].type === 'white' && lit.has(r + ',' + c)) n++;
      }
      return n;
    }
    function whiteTotal() {
      var n = 0;
      for (var r = 0; r < grid.length; r++) for (var c = 0; c < grid.length; c++) if (grid[r][c].type === 'white') n++;
      return n;
    }

    function draw() {
      var n = grid.length;
      var lit = computeLit(grid, bulbs);
      var rivalList = Object.keys(rivals).map(function (k) { return rivals[k]; });
      var html = '<div class="lu-race-head">' +
        '<div class="lu-race-me"><span class="lu-race-avatar">😎</span><div><b>' + esc(me.name) + '</b><div class="lu-race-stat">灯泡 ' + bulbs.size + ' · 已照亮 ' + litCount() + '/' + whiteTotal() + ' · 用时 ' + fmtTime(myElapsed()) + '</div></div></div>' +
        (rivalList.length === 1 ? '<div class="lu-race-vs">VS</div>' : '') +
        rivalList.map(function (rv, i) {
          return '<div class="lu-race-opp"><span class="lu-race-avatar">' + (i === 0 ? '👤' : '🧑') + '</span><div><b>' + esc(rv.name || oppName) + '</b>' +
            '<div class="lu-race-stat">灯泡 ' + (rv.bulbs || 0) + ' · 用时 ' + fmtTime(rv.ms || 0) + (rv.solved ? ' · ✅已解开' : '') + '</div></div></div>';
        }).join('') +
        '</div>';

      html += '<div class="lu-board lu-race-board" style="grid-template-columns:repeat(' + n + ', 1fr)">';
      for (var r = 0; r < n; r++) {
        for (var c = 0; c < n; c++) {
          var cell = grid[r][c];
          var key = r + ',' + c;
          var isBulb = bulbs.has(key);
          var isMark = marks.has(key);
          if (cell.type === 'white') {
            var litClass = lit.has(key) ? 'lu-lit' : '';
            var content = isBulb ? '💡' : (isMark ? '✕' : '');
            html += '<button class="lu-cell lu-white ' + litClass + '" data-r="' + r + '" data-c="' + c + '">' + content + '</button>';
          } else if (cell.type === 'number') {
            html += '<div class="lu-cell lu-number">' + cell.value + '</div>';
          } else {
            html += '<div class="lu-cell lu-black"></div>';
          }
        }
      }
      html += '</div>';

      if (finished) {
        html += '<div class="lu-race-result ' + (winner && winner.id === selfId ? 'win' : 'lose') + '">' +
          (winner ? (winner.id === selfId ? '🏆 你赢了！' : '😢 ' + esc(winner.name) + ' 先解开') : '对局结束') +
          (winner ? ' · 用时 ' + fmtTime(winner.ms) : '') + '</div>';
      } else if (pendingSubmit) {
        html += '<div class="lu-race-result warn">⏳ 已提交，等待房主验证…</div>';
      } else {
        html += '<div class="lu-toolbar">' +
          '<span class="idea-count">用时：<strong>' + fmtTime(myElapsed()) + '</strong></span>' +
          '<button class="btn btn-ghost btn-sm" id="mpLuReset">↺ 重置</button>' +
          '<button class="btn btn-primary btn-sm" id="mpLuCheck">✓ 提交答案</button>' +
          '</div>' +
          '<p class="lu-hint">点亮所有白格，数字黑格周围灯泡数=数字，灯泡之间不能互相照到。先提交正确答案者获胜！</p>';
      }

      mount.innerHTML = html;

      mount.querySelectorAll('.lu-white').forEach(function (btn) {
        btn.onclick = function () {
          if (finished) return;
          var r = +btn.getAttribute('data-r'), c = +btn.getAttribute('data-c');
          var key = r + ',' + c;
          if (bulbs.has(key)) { bulbs.delete(key); marks.add(key); }
          else if (marks.has(key)) { marks.delete(key); }
          else bulbs.add(key);
          moves++;
          draw();
          broadcastProgress();
        };
      });
      if (!finished) {
        var reset = mount.querySelector('#mpLuReset');
        if (reset) reset.onclick = function () { bulbs.clear(); marks.clear(); moves = 0; draw(); broadcastProgress(); };
        var check = mount.querySelector('#mpLuCheck');
        if (check) check.onclick = submit;
      }
    }

    function submit() {
      if (finished || pendingSubmit) return;
      var result = validateSolution(grid, bulbs);
      if (!result.solved) {
        var box = mount.querySelector('.lu-race-result');
        if (box) { box.textContent = '❌ ' + (result.reasons[0] || '还没完成'); box.className = 'lu-race-result warn'; }
        else {
          var tip = document.createElement('div');
          tip.className = 'lu-race-result warn';
          tip.textContent = '❌ ' + (result.reasons[0] || '还没完成');
          mount.appendChild(tip);
          setTimeout(function () { if (tip.parentNode) tip.parentNode.removeChild(tip); }, 2200);
        }
        return;
      }
      var w = { id: selfId, name: me.name, moves: moves, ms: Date.now() - startTime };
      if (isHost || !room) {
        // 房主本地校验通过即定胜负，并广播权威结果
        finish(w);
        if (room) room.send('lu_verified', w);
      } else {
        // 访客不能自行宣判胜利：提交解法（灯泡位置）由房主端重新校验后广播 lu_verified
        pendingSubmit = true;
        room.send('lu_submit', {
          id: selfId, name: me.name, moves: moves, ms: w.ms, bulbs: Array.from(bulbs),
        });
        draw();
      }
    }

    function finish(w) {
      if (finished) return;
      finished = true;
      winner = w;
      if (progressTimer) { clearInterval(progressTimer); progressTimer = null; }
      if (typeof tickTimer !== 'undefined' && tickTimer) { clearInterval(tickTimer); tickTimer = null; }
      draw();
      onEnd({
        win: winner && winner.id === selfId,
        playerScore: w ? w.moves : moves,
        aiScore: w ? w.moves : 0,
        winner: winner,
      });
    }

    // 接收对手消息
    if (room) {
      room.onMessage(function (env) {
        if (env.from === selfId) return;
        if (env.t === 'lu_progress') {
          var sid = String(env.from);
          if (!rivals[sid]) rivals[sid] = { name: env.fromName || oppName, bulbs: 0, ms: 0, solved: false };
          rivals[sid] = {
            name: rivals[sid].name || env.fromName || oppName,
            bulbs: (env.data && env.data.bulbs) || 0,
            ms: (env.data && (env.data.ms || env.data.moves)) || 0,
            solved: !!(env.data && env.data.solved),
          };
          draw();
        } else if (env.t === 'lu_submit') {
          // 仅房主校验访客提交的解法；无效/伪造解法一律丢弃
          if (!isHost || finished) return;
          var seatSids = seats.map(function (s) { return s && s.sid ? String(s.sid) : ''; });
          if (seatSids.indexOf(String(env.from)) < 0) return;
          var arr = env.data && env.data.bulbs;
          if (!Array.isArray(arr) || arr.length > grid.length * grid.length) return;
          var clean = new Set();
          for (var i = 0; i < arr.length; i++) {
            if (typeof arr[i] === 'string' && /^\d+,\d+$/.test(arr[i])) clean.add(arr[i]);
          }
          if (!validateSolution(grid, clean).solved) return;
          var vw = {
            id: String((env.data && env.data.id) || env.from),
            name: String((env.data && env.data.name) || '对手').slice(0, 12),
            moves: Math.max(0, +(env.data && env.data.moves) || 0),
            ms: Math.max(0, +(env.data && env.data.ms) || 0),
          };
          finish(vw);
          if (room) room.send('lu_verified', vw);
        } else if (env.t === 'lu_verified') {
          // 访客只接受来自房主的权威胜负结果
          if (isHost || finished) return;
          if (!hostSid || String(env.from) !== hostSid) return;
          var aw = {
            id: String((env.data && env.data.id) || env.from),
            name: String((env.data && env.data.name) || oppName).slice(0, 12),
            moves: Math.max(0, +(env.data && env.data.moves) || 0),
            ms: Math.max(0, +(env.data && env.data.ms) || 0),
          };
          finish(aw);
        }
      });
    }

    // 定期同步进度 + 每秒刷新计时显示
    progressTimer = setInterval(function () { if (!finished) broadcastProgress(); }, 2500);
    var tickTimer = setInterval(function () {
      if (!finished && mount && mount.querySelector('.lu-race-me')) draw();
    }, 1000);

    return {
      start: function () { startTime = Date.now(); draw(); },
      submit: submit,
      /** 程序化设置棋盘（供测试与外部集成使用） */
      setBulbs: function (keys) {
        bulbs = new Set(Array.isArray(keys) ? keys : []);
        moves = bulbs.size;
        draw();
      },
      getState: function () {
        return { bulbs: Array.from(bulbs), finished: finished, winner: winner, pendingSubmit: pendingSubmit };
      },
      destroy: function () {
        if (progressTimer) clearInterval(progressTimer);
        if (tickTimer) clearInterval(tickTimer);
      },
    };
  }

  global.MPLightup = { createRace: createRace };
})(window);
