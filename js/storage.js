/**
 * storage.js — 数据持久化层
 * 
 * 数据存储策略（两级）:
 *   主存储:  服务器 data/project-data.json（通过 /api/data 读写）
 *   缓存层:  浏览器 localStorage（快速读取 + 离线兜底）
 * 
 * 启动时自动从服务器加载数据到内存缓存，localStorage 作为快速回退。
 * 管理员修改数据时同步写入服务器 + 更新 localStorage 缓存。
 * file:// 协议下仅使用 localStorage。
 */
(function (global) {
  "use strict";

  const DEFAULTS = global.YG_DEFAULTS;
  const DATA_KEY = DEFAULTS.config.storage.dataKey;
  const CONFIG_KEY = DEFAULTS.config.storage.configKey;
  const SESSION_KEY = "yg_admin_session";

  // ========== 工具函数 ==========

  // 检测是否运行在 HTTP 服务器上
  function isServerMode() {
    var p = window.location.protocol;
    return p === "http:" || p === "https:";
  }

  // 是否运行在本地开发服务器（localhost / 127.0.0.1）
  // Cloudflare Pages 等云端部署下返回 false，此时不应调用 /api/data
  function isLocalDev() {
    var h = window.location.hostname;
    return h === "localhost" || h === "127.0.0.1" || h === "[::1]";
  }

  // 获取管理员认证 token
  function getAdminToken() {
    try {
      var stored = localStorage.getItem(CONFIG_KEY);
      if (stored) {
        var cfg = JSON.parse(stored);
        if (cfg.admin && cfg.admin.passwordHash) return cfg.admin.passwordHash;
      }
    } catch (e) {}
    return (DEFAULTS.config.admin && DEFAULTS.config.admin.passwordHash) || null;
  }

  // 带认证的请求头
  function authHeaders() {
    var token = getAdminToken();
    var h = { "Content-Type": "application/json" };
    if (token) h["X-Admin-Token"] = token;
    return h;
  }

  // 安全 JSON 解析
  function safeParse(raw, fallback) {
    if (!raw) return fallback;
    try { return JSON.parse(raw); } catch (e) { return fallback; }
  }

  // SHA-256 哈希（优先 Web Crypto，非安全上下文回退纯 JS）
  async function sha256(text) {
    try {
      const buf = new TextEncoder().encode(text);
      const hash = await crypto.subtle.digest("SHA-256", buf);
      return Array.from(new Uint8Array(hash))
        .map(function (b) { return b.toString(16).padStart(2, "0"); })
        .join("");
    } catch (e) {
      // crypto.subtle 不可用（如通过 IP 访问的 HTTP 页面）→ 纯 JS 回退
      return sha256js(text);
    }
  }

  // 纯 JS SHA-256 实现（用于非安全上下文回退）
  function sha256js(msg) {
    function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }
    function ch(x, y, z) { return (x & y) ^ (~x & z); }
    function maj(x, y, z) { return (x & y) ^ (x & z) ^ (y & z); }
    function bsig0(x) { return rotr(x, 2) ^ rotr(x, 13) ^ rotr(x, 22); }
    function bsig1(x) { return rotr(x, 6) ^ rotr(x, 11) ^ rotr(x, 25); }
    function ssig0(x) { return rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3); }
    function ssig1(x) { return rotr(x, 17) ^ rotr(x, 19) ^ (x >>> 10); }

    var K = [
      0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
      0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
      0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
      0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
      0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
      0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
      0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
      0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
    ];

    // UTF-8 编码（与 Web Crypto 的 TextEncoder 行为一致，非 ASCII 密码也能匹配）
    var bytes = [];
    for (var i = 0; i < msg.length; i++) {
      var cc = msg.charCodeAt(i);
      if (cc < 0x80) bytes.push(cc);
      else if (cc < 0x800) { bytes.push(0xC0 | (cc >> 6)); bytes.push(0x80 | (cc & 0x3F)); }
      else { bytes.push(0xE0 | (cc >> 12)); bytes.push(0x80 | ((cc >> 6) & 0x3F)); bytes.push(0x80 | (cc & 0x3F)); }
    }
    var bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    // 64 位大端长度。JS 位移按 mod 32 计算，>>>32 会变成 >>>0，
    // 因此必须拆成高/低两个 32 位字分别处理，否则高 32 位会被污染。
    var hi = Math.floor(bitLen / 0x100000000);
    var lo = bitLen >>> 0;
    bytes.push((hi >>> 24) & 0xff, (hi >>> 16) & 0xff, (hi >>> 8) & 0xff, hi & 0xff);
    bytes.push((lo >>> 24) & 0xff, (lo >>> 16) & 0xff, (lo >>> 8) & 0xff, lo & 0xff);

    var H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    for (var b = 0; b < bytes.length; b += 64) {
      var W = [];
      for (var t = 0; t < 16; t++) {
        W[t] = (bytes[b + t * 4] << 24) | (bytes[b + t * 4 + 1] << 16) | (bytes[b + t * 4 + 2] << 8) | bytes[b + t * 4 + 3];
      }
      for (var t = 16; t < 64; t++) {
        W[t] = (ssig1(W[t - 2]) + W[t - 7] + ssig0(W[t - 15]) + W[t - 16]) | 0;
      }
      var a = H[0], b2 = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (var t = 0; t < 64; t++) {
        var T1 = (h + bsig1(e) + ch(e, f, g) + K[t] + W[t]) | 0;
        var T2 = (bsig0(a) + maj(a, b2, c)) | 0;
        h = g; g = f; f = e; e = (d + T1) | 0; d = c; c = b2; b2 = a; a = (T1 + T2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b2) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    var hex = "";
    for (var i = 0; i < 8; i++) {
      hex += ((H[i] >>> 24) & 0xff).toString(16).padStart(2, "0");
      hex += ((H[i] >>> 16) & 0xff).toString(16).padStart(2, "0");
      hex += ((H[i] >>> 8) & 0xff).toString(16).padStart(2, "0");
      hex += (H[i] & 0xff).toString(16).padStart(2, "0");
    }
    return hex;
  }

  // 深拷贝默认数据
  function cloneDefaults() {
    return JSON.parse(JSON.stringify(DEFAULTS.data));
  }

  // ========== 内存缓存 ==========
  var _dataCache = null;
  var _dataLoaded = false;

  // ========== 服务端数据同步 ==========

  // 从服务器或远程 URL 加载数据，失败时从 localStorage 回退
  async function loadFromServer() {
    // 1️⃣ 优先尝试远程数据 URL（当配置了 remoteDataUrl）
    var cfg = Storage.getConfig();
    if (cfg && cfg.remoteDataUrl) {
      try {
        var remoteRes = await fetch(cfg.remoteDataUrl);
        if (remoteRes.ok) {
          var remoteData = await remoteRes.json();
          if (remoteData && Array.isArray(remoteData.creators) && remoteData.creators.length > 0) {
            // 远程数据有效 → 更新缓存和本地 storage
            _dataCache = remoteData;
            localStorage.setItem(DATA_KEY, JSON.stringify(remoteData));
            _dataLoaded = true;
            return remoteData;
          }
        }
      } catch (e) {
        console.warn("Failed to load remote data, falling back to server:", e.message);
      }
    }

    // 2️⃣ 本地开发 → 尝试服务器 API；云端部署 → 跳过（无 Node 服务）
    if (isLocalDev()) {
      try {
        var res = await fetch("/api/data");
        if (res.ok) {
          var serverData = await res.json();
          if (serverData && Array.isArray(serverData.creators) && serverData.creators.length > 0) {
            _dataCache = serverData;
            localStorage.setItem(DATA_KEY, JSON.stringify(serverData));
            _dataLoaded = true;
            return serverData;
          }
        }
      } catch (e) {
        console.warn("Failed to load data from server, using localStorage:", e.message);
      }
    }

    // 3️⃣ 服务器无有效数据 → 尝试从 localStorage 读取
    var local = safeParse(localStorage.getItem(DATA_KEY), null);
    if (local && Array.isArray(local.creators) && local.creators.length > 0) {
      // localStorage 有数据但服务器没有 → 自动迁移到服务器（静默）
      _dataCache = local;
      _dataLoaded = true;
      migrateToServer(local);
      return local;
    }

    // 4️⃣ 都没有 → 使用默认数据 → 写入服务器
    var def = cloneDefaults();
    _dataCache = def;
    _dataLoaded = true;
    migrateToServer(def);
    return def;
  }

  // 从 localStorage 加载（file:// 协议）
  function loadFromLocal() {
    var local = safeParse(localStorage.getItem(DATA_KEY), null);
    if (local && Array.isArray(local.creators) && local.creators.length > 0) {
      _dataCache = local;
    } else {
      _dataCache = cloneDefaults();
    }
    _dataLoaded = true;
  }

  // 静默迁移 localStorage 数据到服务器（仅本地开发环境）
  function migrateToServer(data) {
    if (!isLocalDev()) return;
    if (!isServerMode()) return;
    try {
      fetch("/api/data", {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify(data)
      }).catch(function () {}); // 静默失败
    } catch (e) {}
  }

  // 同步完整前端配置到服务器（site + nav + appearance）
  function syncSiteConfig(cfg) {
    if (!cfg) return;
    try {
      var payload = {};
      if (cfg.site) payload.site = cfg.site;
      if (cfg.nav) payload.nav = cfg.nav;
      if (cfg.appearance) payload.appearance = cfg.appearance;
      fetch("/api/site-config", {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify(payload)
      }).catch(function () {}); // 静默失败
    } catch (e) {}
  }

  // 从服务器加载完整前端配置到 localStorage
  function loadSiteConfig() {
    return new Promise(function (resolve) {
      if (!isServerMode()) { resolve(); return; }
      fetch("/api/site-config")
        .then(function (res) { return res.json(); })
        .then(function (serverCfg) {
          if (!serverCfg || !Object.keys(serverCfg).length) { resolve(); return; }
          var current = safeParse(localStorage.getItem(CONFIG_KEY), {});
          // 合并服务端配置：site / nav / appearance
          if (serverCfg.site) current.site = Object.assign(current.site || {}, serverCfg.site);
          if (serverCfg.nav) current.nav = Object.assign(current.nav || {}, serverCfg.nav);
          if (serverCfg.appearance) current.appearance = Object.assign(current.appearance || {}, serverCfg.appearance);
          // 写入当前版本号，避免 getConfig 版本校验误清除
          current._configVersion = DEFAULTS.configVersion || 0;
          localStorage.setItem(CONFIG_KEY, JSON.stringify(current));
          resolve();
        })
        .catch(function () { resolve(); });
    });
  }

  const Storage = {
    /* ---------- 初始化（应用启动时调用） ---------- */
    init: function () {
      if (isServerMode()) {
        // 并行加载数据和站点配置
        return Promise.all([loadFromServer(), loadSiteConfig()]).then(function (r) { return r[0]; });
      } else {
        loadFromLocal();
        return Promise.resolve(_dataCache);
      }
    },

    /* ---------- 配置 ---------- */
    getConfig: function () {
      var localCfg = safeParse(localStorage.getItem(CONFIG_KEY), {});
      // 版本校验：缓存版本低于当前版本时才清除（避免服务器配置被误删）
      var currentVer = DEFAULTS.configVersion || 0;
      var cachedVer = localCfg._configVersion || 0;
      if (cachedVer < currentVer) {
        console.log("[Storage] 配置版本过期（缓存 v" + cachedVer + " → 当前 v" + currentVer + "），清除旧配置缓存");
        localCfg = {};
        localStorage.removeItem(CONFIG_KEY);
      }
      return Object.assign({}, DEFAULTS.config, localCfg);
    },
    saveConfig: function (cfg) {
      // 写入当前版本号，供下次启动时校验
      cfg._configVersion = DEFAULTS.configVersion || 0;
      localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg));
      // 异步同步站点配置到服务器
      if (isServerMode()) {
        syncSiteConfig(cfg);
      }
    },
    resetConfig: function () {
      localStorage.removeItem(CONFIG_KEY);
    },

    /* ---------- 数据 ---------- */
    getData: function () {
      if (_dataLoaded && _dataCache && _dataCache.creators) return _dataCache;
      // 兜底：直接从 localStorage 读
      var local = safeParse(localStorage.getItem(DATA_KEY), null);
      if (local && Array.isArray(local.creators) && local.creators.length > 0) {
        // 数据版本校验：默认值更新后旧数据缓存自动失效
        var currentDataVer = (DEFAULTS.data && DEFAULTS.data.version) || 1;
        var cachedDataVer = local.version || 0;
        if (cachedDataVer < currentDataVer) {
          console.log("[Storage] 数据版本过期（缓存 v" + cachedDataVer + " → 当前 v" + currentDataVer + "），使用新默认数据");
          localStorage.removeItem(DATA_KEY);
          return cloneDefaults();
        }
        _dataCache = local;
        _dataLoaded = true;
        return local;
      }
      return cloneDefaults();
    },

    saveData: function (data) {
      // 更新内存缓存
      _dataCache = JSON.parse(JSON.stringify(data));
      _dataLoaded = true;
      // 更新 localStorage 缓存
      localStorage.setItem(DATA_KEY, JSON.stringify(data));
      // 异步同步到服务器
      if (isServerMode()) {
        migrateToServer(data);
      }
    },

    resetData: function () {
      var def = cloneDefaults();
      _dataCache = def;
      _dataLoaded = true;
      localStorage.setItem(DATA_KEY, JSON.stringify(def));
      if (isServerMode()) {
        migrateToServer(def);
      }
    },

    /* ---------- 管理员认证 ---------- */
    verifyPassword: async function (pwd) {
      var cfg = this.getConfig();
      var hash = await sha256(pwd);
      return hash === cfg.admin.passwordHash;
    },
    setPassword: async function (newPwd) {
      var cfg = this.getConfig();
      cfg.admin = cfg.admin || {};
      cfg.admin.passwordHash = await sha256(newPwd);
      cfg.admin.hint = "密码已自定义";
      this.saveConfig(cfg);
    },
    isAdmin: function () {
      return sessionStorage.getItem(SESSION_KEY) === "1";
    },
    setAdmin: function (on) {
      if (on) sessionStorage.setItem(SESSION_KEY, "1");
      else sessionStorage.removeItem(SESSION_KEY);
    },

    /* ---------- 导入 / 导出 ---------- */
    exportAll: function () {
      return {
        exportedAt: new Date().toISOString(),
        config: this.getConfig(),
        data: this.getData()
      };
    },
    importAll: function (payload) {
      if (payload.config) this.saveConfig(payload.config);
      if (payload.data && Array.isArray(payload.data.creators)) this.saveData(payload.data);
    },

    /* ---------- 工具 ---------- */
    genId: function (prefix) {
      return (prefix || "id") + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    },
    sha256: sha256
  };

  global.Storage = Storage;
})(window);
