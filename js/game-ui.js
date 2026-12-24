/* ============================================================
 * 通用桌游交互组件（底部行动条 / 多重选择弹窗 / 交接遮罩）
 * 参考 game.hullqin.cn 的操作手感，用本站原生实现，无外部依赖。
 * 暴露 window.GameUI
 * ============================================================ */
window.GameUI = (function () {
  const COLORS = ['#2f9e44', '#1971c2', '#e8590c', '#9c36b5', '#c92a2a'];

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* ---------- 多重选择弹窗 ----------
   * opts: { title, desc, options:[{key,label,sub,html}], cancelText }
   * 返回 Promise<key>；点击遮罩或取消返回 null
   */
  function choose(opts) {
    return new Promise(resolve => {
      const mask = document.createElement('div');
      mask.className = 'modal-mask gu-choose-mask';
      const options = opts.options || [];
      mask.innerHTML =
        '<div class="gu-choose-box">' +
          '<h3>' + esc(opts.title || '请选择一个选项') + '</h3>' +
          (opts.desc ? '<p class="gu-choose-desc">' + esc(opts.desc) + '</p>' : '') +
          '<div class="gu-choose-list">' +
            options.map((o, i) =>
              '<button class="gu-choose-item" data-key="' + esc(o.key) + '">' +
                (o.html ? '<div class="gu-choose-html">' + o.html + '</div>' : '') +
                '<div class="gu-choose-txt"><b>' + esc(o.label) + '</b>' +
                  (o.sub ? '<small>' + esc(o.sub) + '</small>' : '') + '</div>' +
                '<span class="gu-choose-arrow">›</span>' +
              '</button>'
            ).join('') +
          '</div>' +
          '<button class="btn btn-ghost btn-sm gu-choose-cancel">' + esc(opts.cancelText || '取消') + '</button>' +
        '</div>';
      document.body.appendChild(mask);
      const done = (val) => { mask.remove(); resolve(val); };
      mask.querySelectorAll('.gu-choose-item').forEach(btn => {
        btn.onclick = () => done(btn.getAttribute('data-key'));
      });
      mask.querySelector('.gu-choose-cancel').onclick = () => done(null);
      mask.onclick = (e) => { if (e.target === mask) done(null); };
    });
  }

  /* ---------- 本地多人交接遮罩 ----------
   * 防止上一位玩家的操作被下一位看到，点击「我是 XX，开始」后继续
   * 串行队列：连续多个交接请求依次展示，避免遮罩叠加
   */
  let _handoverQueue = Promise.resolve();
  function handover(name, color, subtitle) {
    const task = () => new Promise(resolve => {
      const mask = document.createElement('div');
      mask.className = 'modal-mask gu-handover';
      mask.innerHTML =
        '<div class="gu-handover-box" style="--gu-p:' + (color || COLORS[0]) + '">' +
          '<div class="gu-handover-logo">🎴</div>' +
          '<div class="gu-handover-tag">本地多人 · 轮流同屏</div>' +
          '<h2>请把设备交给 <span>' + esc(name) + '</span></h2>' +
          '<p>' + esc(subtitle || '其他玩家请暂时回避屏幕，确认后再开始你的回合') + '</p>' +
          '<button class="btn btn-primary gu-handover-go">我是 ' + esc(name) + '，开始行动 ›</button>' +
        '</div>';
      document.body.appendChild(mask);
      const done = () => { mask.remove(); resolve(); };
      mask.querySelector('.gu-handover-go').onclick = done;
    });
    const next = _handoverQueue.then(task, task);
    _handoverQueue = next.catch(() => {});
    return next;
  }

  /* ---------- 底部行动条 ----------
   * items: [{ key, label, icon, active, disabled, confirm, title }]
   * 返回 { el, update(items), destroy() }
   */
  function actionBar(mount, onPick) {
    const bar = document.createElement('div');
    bar.className = 'gu-actionbar';
    mount.appendChild(bar);
    let items = [];
    function update(next) {
      items = next || [];
      bar.innerHTML = items.map(it =>
        '<button class="gu-act-btn ' + (it.active ? 'active' : '') + '" data-key="' + esc(it.key) + '"' +
          (it.disabled ? ' disabled' : '') + (it.title ? ' title="' + esc(it.title) + '"' : '') + '>' +
          (it.icon ? '<span class="gu-act-ico">' + it.icon + '</span>' : '') +
          '<span>' + esc(it.label) + '</span>' +
        '</button>'
      ).join('');
      bar.querySelectorAll('.gu-act-btn').forEach(btn => {
        btn.onclick = () => {
          const it = items.find(x => x.key === btn.getAttribute('data-key'));
          if (!it || it.disabled) return;
          onPick(it.key, it);
        };
      });
    }
    return { el: bar, update: update, destroy: () => bar.remove() };
  }

  /* ---------- 本地多人设置弹窗 ----------
   * 返回 Promise<{count, names}|null>
   */
  function setupLocal(gameName, maxCount) {
    return new Promise(resolve => {
      const mask = document.createElement('div');
      mask.className = 'modal-mask gu-local-setup';
      const max = Math.min(5, Math.max(2, +maxCount || 4));
      const counts = [];
      for (let n = 2; n <= max; n++) counts.push(n);
      const defaultNames = ['玩家 1', '玩家 2', '玩家 3', '玩家 4', '玩家 5'];
      mask.innerHTML =
        '<div class="gu-local-box">' +
          '<h3>👥 本地多人同屏 · ' + esc(gameName || '') + '</h3>' +
          '<p class="gu-choose-desc">在同一台设备上轮流操作，无需联网或注册</p>' +
          '<div class="gu-local-count">' +
            counts.map(n => '<button class="gu-local-cnt" data-n="' + n + '">' + n + ' 人</button>').join('') +
          '</div>' +
          '<div class="gu-local-names" id="guLocalNames"></div>' +
          '<div class="gu-local-btns">' +
            '<button class="btn btn-ghost gu-local-cancel">取消</button>' +
            '<button class="btn btn-primary gu-local-start">开始本地对战 ›</button>' +
          '</div>' +
        '</div>';
      document.body.appendChild(mask);
      let count = 2;
      const names = defaultNames.slice();
      const cntWrap = mask.querySelector('.gu-local-count');
      const nameWrap = mask.querySelector('#guLocalNames');
      function render() {
        cntWrap.querySelectorAll('.gu-local-cnt').forEach(b => b.classList.toggle('active', +b.getAttribute('data-n') === count));
        nameWrap.innerHTML = names.slice(0, count).map((n, i) =>
          '<label class="gu-local-name-row"><span class="gu-dot" style="background:' + COLORS[i] + '"></span>' +
            '<input type="text" maxlength="10" value="' + esc(n) + '" data-i="' + i + '" placeholder="玩家 ' + (i + 1) + '"></label>'
        ).join('');
        nameWrap.querySelectorAll('input').forEach(inp => {
          inp.oninput = () => { names[+inp.getAttribute('data-i')] = inp.value.trim() || defaultNames[+inp.getAttribute('data-i')]; };
        });
      }
      cntWrap.querySelectorAll('.gu-local-cnt').forEach(b => {
        b.onclick = () => { count = +b.getAttribute('data-n'); render(); };
      });
      render();
      const done = (val) => { mask.remove(); resolve(val); };
      mask.querySelector('.gu-local-cancel').onclick = () => done(null);
      mask.onclick = (e) => { if (e.target === mask) done(null); };
      mask.querySelector('.gu-local-start').onclick = () => done({ count: count, names: names.slice(0, count) });
    });
  }

  /* ---------- 本地多人轮转控制器 ----------
   * 供引擎在回合交给下一位时调用：
   *   const lm = GameUI.localMulti({ count, names, onReady });
   *   lm.handover().then(() => { ... 引擎继续渲染 ... });
   *   lm.next();  // 切换当前真人索引
   */
  function localMulti(cfg) {
    const count = cfg.count || 2;
    const names = (cfg.names || []).slice(0, count);
    while (names.length < count) names.push('玩家 ' + (names.length + 1));
    let seat = 0;
    return {
      count: count,
      names: names,
      get seat() { return seat; },
      get name() { return names[seat]; },
      color(i) { return COLORS[(i == null ? seat : i) % COLORS.length]; },
      next() { seat = (seat + 1) % count; return seat; },
      handover(subtitle) {
        return handover(this.name, this.color(seat), subtitle);
      },
    };
  }

  return { COLORS, esc, choose, handover, actionBar, setupLocal, localMulti };
})();
