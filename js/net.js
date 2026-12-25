/* ============================================================
 * 脑力大世界 · 联机对战传输层
 * ------------------------------------------------------------
 * 统一封装两种传输通道：
 *   1) 真实模式：Supabase Realtime broadcast channel（跨设备）
 *   2) 演示/兜底模式：浏览器 BroadcastChannel（同一浏览器多标签页）
 *
 * 页面逻辑只面向 NetRoom 接口编程，不关心底层通道。
 * 消息信封：{ from, fromName, role, t, data, ts }
 * ============================================================ */

/** 生成 6 位房间码（去掉易混淆字符） */
function makeRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

/** 判断是否可以走 Supabase Realtime */
function canUseRealtime() {
  return !IS_DEMO_MODE && typeof supabaseClient !== 'undefined' && supabaseClient &&
    typeof supabaseClient.channel === 'function';
}

/**
 * NetRoom：一个房间的实时通道
 * @param {string} code   房间码
 * @param {object} user   { id, name } 当前用户
 * @param {string} role   'host' | 'guest'
 */
class NetRoom {
  constructor(code, user, role) {
    this.code = String(code || '').toUpperCase().trim();
    this.user = user || { id: 'anon-' + Math.random().toString(36).slice(2), name: '玩家' };
    this.role = role || 'guest';
    // 稳定会话 ID：同一账号/游客在同一渠道重进同一房间时复用，刷新后仍能回到原座位
    this.sid = stableRoomSid(this.code, this.user);
    this._helloReplied = {};
    this._msgHandlers = [];
    this._peerHandlers = [];
    this._peers = {};            // id -> {id, name, role, lastSeen}
    this._seq = 0;               // 出站消息单调序号，用于接收端去重
    this._seen = new Map();      // from#seq -> 首次到达时间，抑制重放与重复投递
    this._channel = null;
    this._bc = null;
    this._useRealtime = canUseRealtime();
    this._closed = false;
    this._pingTimer = null;
    this._readyResolve = null;
    this.ready = new Promise((res) => { this._readyResolve = res; });
  }

  /** 初始化并订阅通道，返回的 promise 在订阅成功后 resolve */
  async init() {
    if (this._useRealtime) {
      await this._initRealtime();
    } else {
      this._initBroadcastChannel();
    }
    //  announce 自己 + 心跳（握手丢失时快速重发，避免房间一直显示「等待好友加入」）
    this._sendHello();
    this._helloTimers = [350, 1000, 2200].map(ms => setTimeout(() => {
      if (!this._closed) this._sendHello();
    }, ms));
    this._pingTimer = setInterval(() => {
      this.send('ping', {});
      this._prunePeers();
    }, 2500);
    return this;
  }

  async _initRealtime() {
    const self = this;
    const channelName = 'puzzlehub-room-' + this.code;
    this._channel = supabaseClient.channel(channelName, {
      config: { broadcast: { self: false }, presence: { key: this.sid } },
    });
    this._channel.on('broadcast', { event: 'sig' }, (payload) => {
      const env = payload && payload.payload;
      if (env && env.from !== self.sid) self._handleEnvelope(env);
    });
    this._channel.on('presence', { event: 'sync' }, () => {
      try {
        const states = self._channel.presenceState();
        Object.keys(states).forEach((key) => {
          const arr = states[key];
          if (!arr || !arr.length) return;
          const st = arr[0];
          if (st && st.uid && st.uid !== self.sid) {
            self._touchPeer({ id: st.uid, name: st.name, role: st.role });
          }
        });
        self._emitPeers();
      } catch (e) { /* 忽略 presence 解析异常 */ }
    });
    await new Promise((resolve) => {
      let settled = false;
      const finish = (fallback) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (fallback) {
          self._useRealtime = false;
          self._initBroadcastChannel();
        }
        resolve();
      };
      const timer = setTimeout(() => finish(true), 5000);
      this._channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          this._channel.track({
            uid: this.sid, name: this.user.name, role: this.role,
          }).then(() => finish(false)).catch(() => finish(false));
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          finish(true);
        }
      });
    });
    this._readyResolve && this._readyResolve();
  }

  _initBroadcastChannel() {
    const self = this;
    try {
      this._bc = new BroadcastChannel('puzzlehub-room-' + this.code);
      this._bc.onmessage = (ev) => {
        const env = ev && ev.data;
        if (env && env.from !== self.sid) self._handleEnvelope(env);
      };
    } catch (e) {
      // 极老浏览器：用 localStorage 事件兜底
      this._lsKey = 'ph-net-' + this.code;
      window.addEventListener('storage', (ev) => {
        if (ev.key !== this._lsKey || !ev.newValue) return;
        try {
          const env = JSON.parse(ev.newValue);
          if (env.from !== self.sid) self._handleEnvelope(env);
        } catch (e) {}
      });
    }
    this._readyResolve && this._readyResolve();
  }

  _rawSend(env) {
    if (this._closed) return;
    if (this._useRealtime && this._channel) {
      this._channel.send({ type: 'broadcast', event: 'sig', payload: env });
    } else if (this._bc) {
      this._bc.postMessage(env);
    } else if (this._lsKey) {
      try { localStorage.setItem(this._lsKey, JSON.stringify(env)); } catch (e) {}
    }
  }

  _sendHello() {
    this.send('hello', { name: this.user.name, role: this.role });
  }

  /** 发送业务消息 */
  send(t, data) {
    this._rawSend({
      from: this.sid, fromName: this.user.name, role: this.role,
      t: t, data: data || {}, ts: Date.now(), seq: ++this._seq,
    });
  }

  _handleEnvelope(env) {
    if (!env || this._closed) return;
    // 序号去重：Supabase Realtime 重连/重试可能重复投递同一消息，避免重复执行指令或状态覆盖
    if (typeof env.seq === 'number' && typeof env.from === 'string') {
      const key = env.from + '#' + env.seq;
      if (this._seen.has(key)) return;
      this._seen.set(key, Date.now());
      if (this._seen.size > 600) {
        let trim = 100;
        for (const k of this._seen.keys()) {
          this._seen.delete(k);
          if (--trim <= 0) break;
        }
      }
    }
    // 维护 peer 表
    if (env.t === 'hello' || env.t === 'ping' || env.from) {
      this._touchPeer({
        id: env.from,
        name: env.fromName || (env.data && env.data.name) || '玩家',
        role: env.role || (env.data && env.data.role) || 'guest',
      });
    }
    if (env.t === 'hello' && !this._helloReplied[env.from]) {
      // 首次收到对方 hello 时回应一次，避免无限互发
      this._helloReplied[env.from] = true;
      this._sendHello();
    }
    if (env.t === 'bye') {
      // 主动离开不立即清空席位：保留 60 秒宽限，方便玩家退出后重新回到原座位
      if (this._peers[env.from]) {
        this._peers[env.from].lastSeen = Date.now();
        this._peers[env.from].byeAt = Date.now();
      }
      delete this._helloReplied[env.from];
      this._emitPeers();
    }
    this._msgHandlers.forEach((fn) => { try { fn(env); } catch (e) {} });
  }

  _touchPeer(p) {
    if (!p || !p.id) return;
    this._peers[p.id] = { id: p.id, name: p.name, role: p.role, lastSeen: Date.now() };
    this._emitPeers();
  }

  _prunePeers() {
    const now = Date.now();
    let changed = false;
    Object.keys(this._peers).forEach((id) => {
      const p = this._peers[id];
      // 主动离开的席位保留 65 秒（略大于房主的 60 秒宽限），在线心跳仍按 9 秒清理
      const ttl = p.byeAt ? 65000 : 9000;
      if (now - p.lastSeen > ttl) { delete this._peers[id]; changed = true; }
    });
    if (changed) this._emitPeers();
  }

  _emitPeers() {
    const list = Object.values(this._peers);
    this._peerHandlers.forEach((fn) => { try { fn(list); } catch (e) {} });
  }

  onMessage(fn) { this._msgHandlers.push(fn); return this; }
  onPeers(fn) { this._peerHandlers.push(fn); fn(Object.values(this._peers)); return this; }

  getPeers() { return Object.values(this._peers); }
  getOpponent() {
    return Object.values(this._peers).find((p) => p.id !== this.sid) || null;
  }

  /** 关闭房间（离开时调用） */
  close() {
    if (this._closed) return;
    this._closed = true;
    try { this.send('bye', {}); } catch (e) {}
    if (this._pingTimer) clearInterval(this._pingTimer);
    (this._helloTimers || []).forEach(clearTimeout);
    this._helloTimers = [];
    if (this._channel) {
      try { supabaseClient.removeChannel(this._channel); } catch (e) {}
    }
    if (this._bc) { try { this._bc.close(); } catch (e) {} }
    this._msgHandlers = [];
    this._peerHandlers = [];
  }
}

/** 同一标签页/渠道的稳定 sid：刷新或断线重连后复用，回到原座位；不同标签页互不冲突 */
function stableRoomSid(code, user) {
  const uid = String((user && user.id) || 'anon');
  const key = 'ph_mp_sid_' + String(code || '').toUpperCase() + '_' + uid;
  try {
    const old = sessionStorage.getItem(key);
    if (old && old.length > 6) return old;
    const sid = 'sid-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    sessionStorage.setItem(key, sid);
    return sid;
  } catch (e) {
    return 'sid-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  }
}

/** 房间用户：优先用登录信息，否则生成游客身份（存 localStorage 稳定） */
function netIdentity(currentUser, currentProfile) {
  if (currentUser) {
    const name = (currentProfile && currentProfile.username) || userName(currentUser);
    return { id: String(currentUser.id), name: name };
  }
  let g = null;
  try { g = JSON.parse(localStorage.getItem('ph_guest_identity') || 'null'); } catch (e) {}
  if (!g) {
    g = { id: 'guest-' + Math.random().toString(36).slice(2, 10), name: '游客' + Math.floor(100 + Math.random() * 900) };
    try { localStorage.setItem('ph_guest_identity', JSON.stringify(g)); } catch (e) {}
  }
  return g;
}
