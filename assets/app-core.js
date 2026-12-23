/**
 * Core Frontend Library SIGURU:
 * - Dual-Mode Client (google.script.run di GAS / fetch CORS-free POST & anti-cache GET di GitHub Pages/Google Sites)
 * - SWR Cache (localStorage + sessionStorage + DATA_VERSION)
 * - App Shell (Desktop Single-Open Accordion Sidebar, Sticky Footer, Dynamic Mobile Bottom Nav per Role)
 * - Searchable ComboBox, Multi-Evidence Manager, Image Compressor & Digital Signature Pad
 */
(function (global) {
  'use strict';

  var DB_SCOPE = '_' + String((global.APP_CONFIG && global.APP_CONFIG.SPREADSHEET_ID) || 'default').replace(/[^a-zA-Z0-9]/g, '').slice(-8);
  var CACHE_PREFIX = 'siguru_cache' + DB_SCOPE + '_';
  var URL_OVERRIDE_KEY = 'siguru_webapp_url_override' + DB_SCOPE;
  var TOKEN_KEY = 'siguru_auth_token' + DB_SCOPE;
  var USER_KEY = 'siguru_auth_user' + DB_SCOPE;
  var SETTINGS_KEY = 'siguru_settings_cache' + DB_SCOPE;

  var memStorage = {};
  function safeGetItem(store, key) {
    try { return store.getItem(key); } catch (e) { return memStorage[key] || null; }
  }
  function safeSetItem(store, key, val) {
    memStorage[key] = String(val);
    try { store.setItem(key, String(val)); } catch (e) {}
  }
  function safeRemoveItem(store, key) {
    delete memStorage[key];
    try { store.removeItem(key); } catch (e) {}
  }

  (function purgeStaleCacheOnDeploy() {
    try {
      var ver = (global.APP_CONFIG && global.APP_CONFIG.APP_VERSION) || '';
      var dbId = (global.APP_CONFIG && global.APP_CONFIG.SPREADSHEET_ID) || '';
      var prev = safeGetItem(localStorage, 'siguru_app_ver') || '';
      var prevDb = safeGetItem(localStorage, 'siguru_active_db') || '';
      if ((ver && ver !== prev) || (dbId && dbId !== prevDb)) {
        for (var i = sessionStorage.length - 1; i >= 0; i--) {
          var k = sessionStorage.key(i);
          if (k && k.indexOf('siguru_apicache_') === 0) sessionStorage.removeItem(k);
        }
        Object.keys(localStorage).forEach(function (lk) {
          if (lk.indexOf(CACHE_PREFIX) === 0) localStorage.removeItem(lk);
        });
        if (dbId && dbId !== prevDb) safeSetItem(localStorage, 'siguru_active_db', dbId);
        if (ver) safeSetItem(localStorage, 'siguru_app_ver', ver);
      }
    } catch (e) {}
  })();

  function isRunningInsideGas() {
    return typeof google !== 'undefined' && google.script && google.script.run;
  }

  function isValidGasExecUrl(url) {
    if (!url || typeof url !== 'string') return false;
    return /^https:\/\/script\.google\.com\/(a\/[^/]+\/)?macros\/s\/[a-zA-Z0-9_-]+\/exec(\?.*)?$/.test(url.trim());
  }

  function getActiveWebAppUrl() {
    try {
      var ov = localStorage.getItem(URL_OVERRIDE_KEY);
      if (isValidGasExecUrl(ov)) return ov.trim();
    } catch (e) {}
    var cfg = global.APP_CONFIG || {};
    if (isValidGasExecUrl(cfg.DEFAULT_WEB_APP_URL)) return cfg.DEFAULT_WEB_APP_URL.trim();
    return '';
  }

  function setWebAppUrlOverride(url) {
    if (!url) {
      localStorage.removeItem(URL_OVERRIDE_KEY);
      return true;
    }
    if (!isValidGasExecUrl(url)) return false;
    localStorage.setItem(URL_OVERRIDE_KEY, url.trim());
    invalidateApiCache();
    return true;
  }

  var READ_CACHE_ACTIONS = {
    getPublicBootstrap: 120000,
    getBootstrap: 90000,
    getRekapAbsen: 60000,
    getHasilJurnal: 60000,
    getHasilJurnalMurid: 60000,
    getMasterData: 90000,
    getPerangkatKelas: 90000,
    getUsers: 90000,
    getPengaturan: 120000,
    getAssetDataUrl: 600000
  };
  var memApiCache = {};
  var inflightRequests = {};

  function invalidateApiCache() {
    memApiCache = {};
    try {
      for (var i = sessionStorage.length - 1; i >= 0; i--) {
        var k = sessionStorage.key(i);
        if (k && k.indexOf('siguru_apicache_') === 0) sessionStorage.removeItem(k);
      }
    } catch (e) {}
  }

  function getCachedApiResponse(cacheKey, ttl) {
    var now = Date.now();
    var m = memApiCache[cacheKey];
    if (m && now - m.ts < ttl) return m.data;
    try {
      var raw = sessionStorage.getItem('siguru_apicache_' + cacheKey);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && now - parsed.ts < ttl) {
          memApiCache[cacheKey] = parsed;
          return parsed.data;
        }
      }
    } catch (e) {}
    return null;
  }

  function setCachedApiResponse(cacheKey, data) {
    var entry = { ts: Date.now(), data: data };
    memApiCache[cacheKey] = entry;
    try {
      sessionStorage.setItem('siguru_apicache_' + cacheKey, JSON.stringify(entry));
    } catch (e) {}
  }

  async function apiCall(action, payload, options) {
    options = options || {};
    var bodyPayload = Object.assign({}, payload || {}, { action: action });
    if (options.bypassCache) bodyPayload.bypassCache = true;
    var token = getAuthToken();
    if (token && !bodyPayload.token) bodyPayload.token = token;

    var ttl = READ_CACHE_ACTIONS[action];
    var cacheKey = (action + ':' + JSON.stringify(payload || {}) + ':' + (token || '').slice(0, 8));
    if (ttl && !options.bypassCache) {
      var hit = getCachedApiResponse(cacheKey, ttl);
      if (hit) return hit;
    }
    var nonMutatingReads = ['health', 'getDataVersion', 'getExistingPresensiForClass', 'getAutoPertemuan', 'getAbsensiForJurnal', 'verifySession'];
    var isReadOnly = !!ttl || nonMutatingReads.indexOf(action) !== -1;
    if (!isReadOnly) {
      invalidateApiCache();
    } else if (!options.bypassCache && inflightRequests[cacheKey]) {
      return inflightRequests[cacheKey];
    }

    var execPromise = (async function () {
      if (isRunningInsideGas()) {
        return new Promise(function (resolve, reject) {
          google.script.run
            .withSuccessHandler(function (res) {
              if (res && res.ok === false && String(res.error || '').indexOf('AUTH_REQUIRED') === 0) {
                handleUnauthorized();
              }
              if (ttl && res && res.ok) setCachedApiResponse(cacheKey, res);
              resolve(res);
            })
            .withFailureHandler(function (err) {
              reject(new Error(err && err.message ? err.message : String(err)));
            })
            .rpcCall(action, bodyPayload);
        });
      }

      var baseUrl = getActiveWebAppUrl();
      if (!baseUrl) {
        throw new Error('URL Web App Apps Script (/exec) belum diatur. Silakan isi di halaman Login (ikon roda gigi) atau assets/config.js.');
      }

      var method = options.method || 'POST';
      var timeoutMs = options.timeoutMs || (action === 'uploadFileToDrive' ? 90000 : 28000);
      var controller = new AbortController();
      var timer = setTimeout(function () { controller.abort(); }, timeoutMs);

      try {
        var resp;
        if (method === 'GET') {
          var qs = new URLSearchParams();
          Object.keys(bodyPayload).forEach(function (k) {
            if (bodyPayload[k] !== undefined && bodyPayload[k] !== null) {
              qs.set(k, String(bodyPayload[k]));
            }
          });
          qs.set('_t', String(Date.now()));
          var sep = baseUrl.indexOf('?') === -1 ? '?' : '&';
          resp = await fetch(baseUrl + sep + qs.toString(), {
            method: 'GET',
            redirect: 'follow',
            signal: controller.signal
          });
        } else {
          // Simple Request CORS-free: hindari preflight OPTIONS ke Google Apps Script
          resp = await fetch(baseUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            redirect: 'follow',
            body: JSON.stringify(bodyPayload),
            signal: controller.signal
          });
        }

        var text = await resp.text();
        var data;
        try {
          data = JSON.parse(text);
        } catch (e) {
          if (text.indexOf('accounts.google.com') !== -1 || text.indexOf('ServiceLogin') !== -1) {
            throw new Error('Web App Apps Script memerlukan izin akses "Anyone" (belum dibuka untuk akses eksternal).');
          }
          throw new Error('Respon server bukan JSON valid.');
        }

        if (data && data.ok === false && String(data.error || '').indexOf('AUTH_REQUIRED') === 0) {
          handleUnauthorized();
        }
        if (ttl && data && data.ok) {
          setCachedApiResponse(cacheKey, data);
        }
        return data;
      } catch (err) {
        if (err && err.name === 'AbortError') {
          throw new Error('Koneksi ke server melebihi batas waktu (' + Math.round(timeoutMs / 1000) + ' dtk).');
        }
        throw err;
      } finally {
        clearTimeout(timer);
      }
    })();

    if (isReadOnly && !options.bypassCache) {
      inflightRequests[cacheKey] = execPromise;
      try {
        return await execPromise;
      } finally {
        delete inflightRequests[cacheKey];
      }
    }
    return execPromise;
  }

  function prefetchAuthData(actions) {
    var list = actions || ['getBootstrap'];
    setTimeout(function () {
      list.forEach(function (act) {
        apiCall(act, {}, { method: act === 'getPublicBootstrap' ? 'GET' : 'POST' }).catch(function () {});
      });
    }, 350);
  }

  /* ==================== SWR LOCAL CACHE ==================== */
  function readSwr(key) {
    try {
      var raw = localStorage.getItem(CACHE_PREFIX + key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function writeSwr(key, value) {
    try {
      localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ ts: Date.now(), data: value }));
    } catch (e) {}
  }

  async function swrFetch(cacheKey, fetcher, onData, opts) {
    opts = opts || {};
    var cached = readSwr(cacheKey);
    if (cached && cached.data && !opts.bypassCache) {
      onData(cached.data, true);
    }
    try {
      var fresh = await fetcher();
      if (fresh && fresh.ok) {
        if (fresh.pengaturan) setCachedSettings(fresh.pengaturan);
        writeSwr(cacheKey, fresh);
        onData(fresh, false);
      }
      return fresh;
    } catch (err) {
      if (!cached || opts.bypassCache) throw err;
      return cached.data;
    }
  }

  /* ==================== AUTH & SESSION ==================== */
  function getAuthToken() {
    return safeGetItem(localStorage, TOKEN_KEY) || '';
  }

  function getAuthUser() {
    try {
      var raw = safeGetItem(localStorage, USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function setAuthSession(token, user, settings) {
    invalidateApiCache();
    safeSetItem(localStorage, TOKEN_KEY, token);
    safeSetItem(localStorage, USER_KEY, JSON.stringify(user));
    if (settings) setCachedSettings(settings);
  }

  function clearAuthSession() {
    invalidateApiCache();
    safeRemoveItem(localStorage, TOKEN_KEY);
    safeRemoveItem(localStorage, USER_KEY);
    try {
      Object.keys(localStorage).forEach(function (k) {
        if (k.indexOf(CACHE_PREFIX) === 0 && k !== CACHE_PREFIX + 'pub_bootstrap') {
          localStorage.removeItem(k);
        }
      });
    } catch (e) {}
  }

  function getCachedSettings() {
    try {
      var raw = safeGetItem(localStorage, SETTINGS_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) { return {}; }
  }

  function setCachedSettings(settings) {
    if (settings) safeSetItem(localStorage, SETTINGS_KEY, JSON.stringify(settings));
  }

  function clearLocalDataCachesOnly() {
    invalidateApiCache();
    try {
      Object.keys(localStorage).forEach(function (k) {
        if (k.indexOf(CACHE_PREFIX) === 0) localStorage.removeItem(k);
      });
    } catch (e) {}
  }

  async function clearAllWebCacheAndReload(btnEl) {
    if (btnEl) {
      btnEl.disabled = true;
      var svg = btnEl.querySelector('svg');
      if (svg) svg.classList.add('animate-spin');
    }
    var freshSettings = null;
    try {
      if (getAuthToken()) {
        var res = await apiCall('clearCache', {}, { bypassCache: true, timeoutMs: 8000 });
        if (res && res.ok && res.pengaturan) freshSettings = res.pengaturan;
      }
    } catch (e) {}

    clearLocalDataCachesOnly();
    try {
      if (freshSettings) setCachedSettings(freshSettings);
      else localStorage.removeItem(SETTINGS_KEY);
      localStorage.removeItem('siguru_app_ver');
    } catch (e) {}

    try {
      if (global.caches && typeof global.caches.keys === 'function') {
        var names = await global.caches.keys();
        await Promise.all(names.map(function (n) { return global.caches.delete(n); }));
      }
    } catch (e) {}

    try { sessionStorage.setItem('siguru_cache_just_cleared', '1'); } catch (e) {}
    global.location.reload();
  }

  function handleUnauthorized() {
    clearAuthSession();
    var file = getCurrentPageFile();
    var publicFiles = ['index.html', 'login.html', 'rekap-absen.html', 'hasil-jurnal.html', 'hasil-jurnal-murid.html', ''];
    if (publicFiles.indexOf(file) === -1) {
      window.location.href = 'login.html?expired=1';
    }
  }

  async function requireAuthPage(allowedRoles) {
    var token = getAuthToken();
    var user = getAuthUser();
    if (!token || !user) {
      window.location.href = 'login.html?next=' + encodeURIComponent(getCurrentPageFile());
      return null;
    }
    if (user.role === 'Murid') {
      var cur = getCurrentPageFile();
      if (cur !== 'form-absen.html' && cur !== 'jurnal-murid.html' && cur !== 'profil.html') {
        window.location.href = 'form-absen.html';
        return null;
      }
    }
    if (allowedRoles && allowedRoles.length && allowedRoles.indexOf(user.role) === -1) {
      showToast('Akses ditolak untuk hak akses ' + user.role, 'error');
      setTimeout(function () {
        window.location.href = user.role === 'Murid' ? 'form-absen.html' : 'dashboard.html';
      }, 900);
      return null;
    }
    // Background session verification (non-blocking)
    apiCall('verifySession', { token: token }).then(function (res) {
      if (res && res.ok && res.user) {
        setAuthSession(token, res.user, res.pengaturan);
      } else if (res && res.ok === false) {
        handleUnauthorized();
      }
    }).catch(function () {});
    return user;
  }

  function getOptionalSessionUser() {
    var token = getAuthToken();
    var user = getAuthUser();
    if (!token || !user) {
      return { userId: '', username: '', namaGuru: 'Tamu (Publik)', namaLengkap: 'Tamu (Publik)', role: 'Guest', nip: '', kelas: '' };
    }
    if (user.role === 'Murid') {
      var cur = getCurrentPageFile();
      if (cur !== 'form-absen.html' && cur !== 'jurnal-murid.html' && cur !== 'profil.html') {
        window.location.href = 'form-absen.html';
        return null;
      }
    }
    apiCall('verifySession', { token: token }).then(function (res) {
      if (res && res.ok && res.user) {
        setAuthSession(token, res.user, res.pengaturan);
      } else if (res && res.ok === false) {
        clearAuthSession();
        window.location.reload();
      }
    }).catch(function () {});
    return user;
  }

  async function doLogout() {
    var ok = await confirmPopup('Apakah Anda yakin ingin keluar dari sesi akun saat ini?', {
      title: 'Konfirmasi Keluar',
      confirmText: 'Ya, Keluar'
    });
    if (!ok) return;
    var token = getAuthToken();
    try { if (token) await apiCall('logout', { token: token }); } catch (e) {}
    clearAuthSession();
    window.location.href = 'login.html';
  }

  /* ==================== NORMALIZATION & UTILITIES ==================== */
  function padNisn10(val) {
    var s = String(val || '').replace(/'/g, '').trim();
    if (!s) return '';
    if (/^\d+$/.test(s) && s.length < 10) {
      while (s.length < 10) s = '0' + s;
    }
    return s;
  }

  function normalizeGenderShort(val) {
    var s = String(val || '').trim().toUpperCase();
    if (s === 'L' || s === 'LAKI-LAKI' || s === 'LAKI' || s === 'PRIA') return 'L';
    if (s === 'P' || s === 'PEREMPUAN' || s === 'WANITA') return 'P';
    return String(val || '').trim();
  }

  function normalizeKetAbsen(val) {
    var s = String(val || '').trim().toLowerCase();
    if (s === 'h' || s === 'hadir') return 'Hadir';
    if (s === 's' || s === 'sakit') return 'Sakit';
    if (s === 'i' || s === 'izin' || s === 'ijin') return 'Izin';
    if (s === 'a' || s === 'alpa' || s === 'alpha') return 'Alpa';
    if (s.indexOf('dispen') !== -1 || s === 'd') return 'Dispen';
    return String(val || 'Hadir').trim() || 'Hadir';
  }

  function getAutoSemester(dateInput) {
    var m = 0;
    if (dateInput && typeof dateInput === 'string' && dateInput.indexOf('-') !== -1) {
      var parts = dateInput.split('-');
      if (parts.length >= 2) m = parseInt(parts[1], 10) || 0;
    } else if (dateInput instanceof Date && !isNaN(dateInput)) {
      m = dateInput.getMonth() + 1;
    }
    if (!m) m = new Date().getMonth() + 1;
    return (m >= 7 && m <= 12) ? 'Ganjil' : 'Genap';
  }

  function todayYmd() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function formatDateId(ymd) {
    if (!ymd) return '-';
    var parts = String(ymd).slice(0, 10).split('-');
    if (parts.length !== 3) return ymd;
    var bulan = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    var idx = parseInt(parts[1], 10) - 1;
    return parts[2] + ' ' + (bulan[idx] || parts[1]) + ' ' + parts[0];
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getDriveThumbUrl(fileIdOrUrl) {
    if (!fileIdOrUrl) return '';
    var s = String(fileIdOrUrl).trim();
    if (s.indexOf('data:image/') === 0) return s;
    var m = s.match(/\/d\/([a-zA-Z0-9_-]{15,})/) || s.match(/[?&]id=([a-zA-Z0-9_-]{15,})/);
    var id = m ? m[1] : (/^[a-zA-Z0-9_-]{20,}$/.test(s) ? s : '');
    if (id) return 'https://lh3.googleusercontent.com/d/' + id + '=w800';
    return s;
  }

  function getCurrentPageFile() {
    var p = window.location.pathname.split('/').pop() || 'index.html';
    return p.split('?')[0] || 'index.html';
  }

  /* ==================== ICONS SVG ==================== */
  function iconSvg(name, cls) {
    cls = cls || 'w-4 h-4';
    var paths = {
      dashboard: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
      students: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
      attendance: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M9 16l2 2 4-4"/>',
      recap: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
      barChart: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/><line x1="3" y1="20" x2="21" y2="20"/>',
      book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
      settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
      profile: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
      users: '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/>',
      login: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/>',
      logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
      menu: '<line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/>',
      pdf: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M12 18v-6"/><path d="M9 15l3 3 3-3"/>',
      plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
      trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
      link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
      upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
      edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
      eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
      lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
      chevron: '<polyline points="6 9 12 15 18 9"/>',
      check: '<polyline points="20 6 9 17 4 12"/>',
      download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
      refresh: '<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
      search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
      calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>'
    };
    return '<svg class="' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + (paths[name] || paths.dashboard) + '</svg>';
  }

  /* ==================== POPUP NOTIFICATIONS & LOADING ==================== */
  var activePopupTimer = null;

  function getPopupMeta(type) {
    if (type === 'success') {
      return {
        cls: 'popup-success',
        title: 'Berhasil',
        btnCls: 'flat-btn flat-btn-primary text-xs px-5',
        svg: '<svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="20 6 9 17 4 12"/></svg>'
      };
    }
    if (type === 'error') {
      return {
        cls: 'popup-error',
        title: 'Terjadi Kesalahan',
        btnCls: 'flat-btn flat-btn-danger text-xs px-5',
        svg: '<svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>'
      };
    }
    if (type === 'warn' || type === 'warning') {
      return {
        cls: 'popup-warn',
        title: 'Perhatian',
        btnCls: 'flat-btn flat-btn-primary text-xs px-5',
        svg: '<svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>'
      };
    }
    return {
      cls: 'popup-info',
      title: 'Informasi',
      btnCls: 'flat-btn flat-btn-info text-xs px-5',
      svg: '<svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>'
    };
  }

  function showToast(msg, type) {
    if (activePopupTimer) { clearTimeout(activePopupTimer); activePopupTimer = null; }
    var prev = document.getElementById('siguru-popup-backdrop');
    if (prev) prev.remove();

    var kind = type || 'info';
    var meta = getPopupMeta(kind);
    var bd = document.createElement('div');
    bd.id = 'siguru-popup-backdrop';
    bd.className = 'popup-backdrop';
    bd.setAttribute('role', 'dialog');
    bd.setAttribute('aria-modal', 'true');
    bd.innerHTML =
      '<div class="popup-dialog ' + meta.cls + '">' +
        '<div class="p-5 flex items-start gap-3.5">' +
          '<div class="popup-icon-badge">' + meta.svg + '</div>' +
          '<div class="flex-1 min-w-0">' +
            '<div class="text-sm font-extrabold text-slate-900">' + meta.title + '</div>' +
            '<div class="text-xs sm:text-sm text-slate-700 mt-1 leading-relaxed break-words">' + escapeHtml(msg || '') + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="px-5 py-3 bg-slate-50 border-t border-slate-100 flex justify-end">' +
          '<button type="button" id="siguru-popup-ok" class="' + meta.btnCls + '">OK</button>' +
        '</div>' +
      '</div>';

    document.body.appendChild(bd);
    function closePopup() {
      if (activePopupTimer) { clearTimeout(activePopupTimer); activePopupTimer = null; }
      document.removeEventListener('keydown', onKey);
      if (bd.parentNode) bd.remove();
    }
    function onKey(ev) { if (ev.key === 'Escape' || ev.key === 'Enter') closePopup(); }
    document.addEventListener('keydown', onKey);
    bd.addEventListener('click', function (ev) { if (ev.target === bd) closePopup(); });
    var okBtn = document.getElementById('siguru-popup-ok');
    if (okBtn) okBtn.addEventListener('click', closePopup);

    if (kind === 'info' || kind === 'success') {
      activePopupTimer = setTimeout(closePopup, kind === 'info' ? 2400 : 3000);
      var dlg = bd.querySelector('.popup-dialog');
      if (dlg) dlg.addEventListener('mouseenter', function () { clearTimeout(activePopupTimer); });
    }
  }

  function confirmPopup(msg, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var prev = document.getElementById('siguru-confirm-backdrop');
      if (prev) prev.remove();

      var isDanger = opts.danger || /hapus|delete|timpa|replace|keluar/i.test(String(msg || '') + ' ' + String(opts.confirmText || ''));
      var meta = getPopupMeta('warn');
      var bd = document.createElement('div');
      bd.id = 'siguru-confirm-backdrop';
      bd.className = 'popup-backdrop';
      bd.style.zIndex = '130';
      bd.setAttribute('role', 'alertdialog');
      bd.setAttribute('aria-modal', 'true');
      bd.innerHTML =
        '<div class="popup-dialog ' + (isDanger ? 'popup-error' : 'popup-warn') + '">' +
          '<div class="p-5 flex items-start gap-3.5">' +
            '<div class="popup-icon-badge">' + meta.svg + '</div>' +
            '<div class="flex-1 min-w-0">' +
              '<div class="text-sm font-extrabold text-slate-900">' + escapeHtml(opts.title || 'Konfirmasi Tindakan') + '</div>' +
              '<div class="text-xs sm:text-sm text-slate-700 mt-1 leading-relaxed break-words">' + (opts.html || escapeHtml(msg || '')) + '</div>' +
            '</div>' +
          '</div>' +
          '<div class="px-5 py-3 bg-slate-50 border-t border-slate-100 flex justify-end gap-2 flex-wrap">' +
            '<button type="button" id="siguru-confirm-cancel" class="flat-btn flat-btn-secondary text-xs px-4">' + escapeHtml(opts.cancelText || 'Batal') + '</button>' +
            (opts.altText ? '<button type="button" id="siguru-confirm-alt" class="flat-btn flat-btn-info text-xs px-4">' + escapeHtml(opts.altText) + '</button>' : '') +
            '<button type="button" id="siguru-confirm-yes" class="flat-btn ' + (isDanger ? 'flat-btn-danger' : 'flat-btn-primary') + ' text-xs px-4">' + escapeHtml(opts.confirmText || 'Ya, Lanjutkan') + '</button>' +
          '</div>' +
        '</div>';

      document.body.appendChild(bd);
      function finish(val) {
        document.removeEventListener('keydown', onKey);
        if (bd.parentNode) bd.remove();
        resolve(val);
      }
      function onKey(ev) { if (ev.key === 'Escape') finish(false); }
      document.addEventListener('keydown', onKey);
      bd.addEventListener('click', function (ev) { if (ev.target === bd) finish(false); });
      document.getElementById('siguru-confirm-cancel').addEventListener('click', function () { finish(false); });
      if (opts.altText) {
        document.getElementById('siguru-confirm-alt').addEventListener('click', function () { finish('alt'); });
      }
      document.getElementById('siguru-confirm-yes').addEventListener('click', function () { finish(true); });
    });
  }

  function showLoading(msg) {
    var existing = document.getElementById('siguru-loading-overlay');
    if (existing) {
      var lbl = existing.querySelector('[data-loading-text]');
      if (lbl) lbl.textContent = msg || 'Memproses...';
      return;
    }
    var el = document.createElement('div');
    el.id = 'siguru-loading-overlay';
    el.className = 'popup-backdrop';
    el.style.zIndex = '140';
    el.innerHTML =
      '<div class="bg-white border-2 border-slate-300 rounded-2xl p-6 max-w-xs w-full text-center space-y-3 morph-panel">' +
        '<div class="w-10 h-10 mx-auto rounded-full border-4 border-teal-100 border-t-teal-700 animate-spin"></div>' +
        '<div data-loading-text class="text-sm font-bold text-slate-800">' + escapeHtml(msg || 'Menghubungkan ke server...') + '</div>' +
        '<div class="text-xs text-slate-500">Mohon tunggu sebentar</div>' +
      '</div>';
    document.body.appendChild(el);
  }

  function hideLoading() {
    var el = document.getElementById('siguru-loading-overlay');
    if (el) el.remove();
  }

  /* ==================== APP SHELL RENDERER ==================== */
  function buildFooterHtml() {
    var cfg = global.APP_CONFIG || {};
    var ver = cfg.APP_VERSION || 'v3.3.0';
    var settings = getCachedSettings();
    var sekolah = settings.namaSekolah || cfg.DEFAULT_NAMA_SEKOLAH || 'SMK Negeri FYJ Channel';
    return '<footer class="mt-auto border-t border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">' +
      '<div class="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">' +
        '<div class="flex items-center gap-2">' +
          '<span class="w-2 h-2 rounded-full bg-teal-600 shrink-0"></span>' +
          '<span>&copy; ' + new Date().getFullYear() + ' <strong>' + escapeHtml(sekolah) + '</strong> &middot; SIGURU Absensi &amp; Jurnal KBM</span>' +
        '</div>' +
        '<button type="button" id="btn-open-version-modal" class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 hover:bg-teal-50 text-slate-800 hover:text-teal-800 font-mono-code font-bold border border-slate-300 transition cursor-pointer">' +
          '<span class="w-1.5 h-1.5 rounded-full bg-sky-600"></span>' + escapeHtml(ver) +
        '</button>' +
      '</div>' +
    '</footer>';
  }

  function bindVersionModal() {
    var btn = document.getElementById('btn-open-version-modal');
    if (!btn) return;
    if (!document.getElementById('modal-version-info')) {
      var cfg = global.APP_CONFIG || {};
      var notes = (cfg.VERSION_NOTES || []).map(function (n) {
        return '<li class="flex items-start gap-2"><span class="text-teal-700 font-bold">&bull;</span><span>' + escapeHtml(n) + '</span></li>';
      }).join('');
      var modal = document.createElement('div');
      modal.id = 'modal-version-info';
      modal.className = 'morph-backdrop';
      modal.innerHTML = '<div class="morph-modal max-w-md p-5 space-y-3">' +
        '<div class="flex items-center justify-between border-b border-slate-100 pb-2">' +
          '<div>' +
            '<h3 class="text-base font-bold text-slate-900">SIGURU ' + escapeHtml(cfg.APP_VERSION || 'v3.3.0') + '</h3>' +
            '<p class="text-[11px] text-slate-500">Pembaruan: ' + escapeHtml(cfg.VERSION_DATE || '-') + '</p>' +
          '</div>' +
          '<button type="button" id="btn-close-version-modal" class="text-slate-400 hover:text-slate-700 text-xl font-bold">&times;</button>' +
        '</div>' +
        '<ul class="text-xs text-slate-600 space-y-1.5">' + notes + '</ul>' +
        '<div class="flex justify-end pt-2 border-t border-slate-100">' +
          '<button type="button" id="btn-ok-version-modal" class="flat-btn flat-btn-primary text-xs py-1.5 px-4">Tutup</button>' +
        '</div>' +
      '</div>';
      document.body.appendChild(modal);
      var closeFn = function () { modal.classList.remove('open'); };
      document.getElementById('btn-close-version-modal').addEventListener('click', closeFn);
      document.getElementById('btn-ok-version-modal').addEventListener('click', closeFn);
      modal.addEventListener('click', function (e) { if (e.target === modal) closeFn(); });
    }
    btn.addEventListener('click', function () {
      document.getElementById('modal-version-info').classList.add('open');
    });
  }

  function renderAppShell(opts) {
    opts = opts || {};
    var user = opts.user || getAuthUser() || { namaLengkap: 'Tamu (Publik)', role: 'Guest' };
    var role = user.role || 'Guest';
    var isGuest = role === 'Guest';
    var cfg = global.APP_CONFIG || {};
    var settings = opts.pengaturan || getCachedSettings();
    var logoSrc = getDriveThumbUrl(settings.logoUrl || settings.logoFileId || cfg.DEFAULT_LOGO_ID);
    var sekolah = settings.namaSekolah || cfg.DEFAULT_NAMA_SEKOLAH || 'SMK Negeri FYJ Channel';
    var currentFile = getCurrentPageFile();
    var currentHash = window.location.hash || '';
    var currentHref = currentFile + currentHash;
    var groups = cfg.ADMIN_MENU_GROUPS || [];

    var sidebarHtml =
      '<aside id="app-sidebar" class="app-sidebar">' +
        '<a href="' + (role === 'Murid' ? 'form-absen.html' : (isGuest ? 'index.html' : 'dashboard.html')) + '" class="p-4 border-b border-teal-200 bg-[#F0FDFA] flex items-center gap-3 no-underline">' +
          '<img id="shell-sidebar-logo" src="' + escapeHtml(logoSrc) + '" alt="Logo" class="w-10 h-10 rounded-lg object-contain bg-white border border-teal-200 p-1 shrink-0" onerror="this.style.display=\'none\'">' +
          '<div class="min-w-0">' +
            '<div id="shell-sidebar-sekolah" class="font-extrabold text-sm text-slate-900 truncate">' + escapeHtml(sekolah) + '</div>' +
            '<div class="text-xs text-teal-700 font-semibold truncate">' + escapeHtml(role) + (user.kelas ? ' &middot; ' + escapeHtml(user.kelas) : '') + '</div>' +
          '</div>' +
        '</a>' +
        '<nav class="flex-1 overflow-y-auto p-3 space-y-2">';

    var activeGroupIdx = -1;
    groups.forEach(function (grp, idx) {
      if (grp.items.some(function (it) { return it.href === currentHref || currentFile === it.href.split('#')[0]; })) activeGroupIdx = idx;
    });
    if (activeGroupIdx === -1) activeGroupIdx = 1;

    groups.forEach(function (grp, idx) {
      var visibleItems = grp.items.filter(function (it) {
        return !it.roles || it.roles.indexOf(role) !== -1;
      });
      if (!visibleItems.length) return;

      if (visibleItems.length === 1 && grp.group === 'Utama') {
        var single = visibleItems[0];
        var actSingle = currentFile === single.href ? ' active' : '';
        sidebarHtml += '<div class="pb-1">' +
          '<a href="' + escapeHtml(single.href) + '" class="sidebar-link' + actSingle + '">' +
            iconSvg(single.icon, 'w-4 h-4 shrink-0') +
            '<span>' + escapeHtml(single.label) + '</span></a></div>';
        return;
      }

      var themeMap = {
        'Presensi & KBM': { cls: 'grp-theme-input', icon: 'attendance' },
        'Master Data': { cls: 'grp-theme-db', icon: 'students' },
        'Laporan & Rekap': { cls: 'grp-theme-hasil', icon: 'recap' },
        'Pengaturan': { cls: 'grp-theme-pengaturan', icon: 'settings' }
      };
      var gTheme = themeMap[grp.group] || { cls: 'grp-theme-db', icon: 'book' };
      var isOpen = idx === activeGroupIdx || role === 'Murid' || isGuest;

      sidebarHtml += '<div class="sidebar-acc-group">' +
        '<button type="button" data-acc-idx="' + idx + '" class="sidebar-group-btn ' + gTheme.cls + (isOpen ? ' open' : '') + '">' +
          '<span class="flex items-center gap-2">' +
            '<span class="grp-icon-dot">' + iconSvg(gTheme.icon, 'w-3.5 h-3.5') + '</span>' +
            '<span>' + escapeHtml(grp.group) + '</span>' +
          '</span>' +
          '<svg class="chevron w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="6 9 12 15 18 9"/></svg>' +
        '</button>' +
        '<div data-acc-panel="' + idx + '" class="morph-collapse' + (isOpen ? ' open' : '') + '">' +
          '<div class="space-y-1 pt-1 pl-1">';

      visibleItems.forEach(function (it) {
        var active = (it.href.indexOf('#') !== -1)
          ? (currentHref === it.href ? ' active' : '')
          : (currentHref === it.href || (!currentHash && currentFile === it.href) ? ' active' : '');
        sidebarHtml += '<a href="' + escapeHtml(it.href) + '" data-nav-href="' + escapeHtml(it.href) + '" class="sidebar-link' + active + '">' +
          iconSvg(it.icon, 'w-4 h-4 shrink-0') +
          '<span>' + escapeHtml(it.label) + '</span></a>';
      });
      sidebarHtml += '</div></div></div>';
    });

    sidebarHtml += '</nav><div class="p-3 border-t border-slate-200 space-y-2">';
    if (isGuest) {
      sidebarHtml += '<a href="index.html" class="sidebar-link text-xs text-slate-600">' + iconSvg('dashboard', 'w-4 h-4') + '<span>Beranda Publik</span></a>' +
        '<a href="login.html" class="w-full flat-btn flat-btn-primary text-xs py-2">' + iconSvg('login', 'w-4 h-4') + '<span>Masuk Akun</span></a>';
    } else {
      sidebarHtml += '<div class="hidden lg:block px-2 py-1 text-xs text-slate-600 truncate"><strong>' + escapeHtml(user.namaGuru || user.namaLengkap || user.username) + '</strong></div>' +
        (role === 'Admin'
          ? '<a href="index.html" class="w-full flat-btn bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 text-xs py-2">' + iconSvg('link', 'w-4 h-4') + '<span>Buka Web Publik</span></a>'
          : '') +
        '<button type="button" id="btn-sidebar-logout" class="w-full flat-btn flat-btn-danger text-xs py-2">' + iconSvg('logout', 'w-4 h-4') + '<span>Keluar</span></button>';
    }
    sidebarHtml += '</div></aside>';

    var effSem = settings.semesterAktif || getAutoSemester();
    var taLabel = settings.tahunAjaranAktif ? (effSem + ' &middot; ' + settings.tahunAjaranAktif) : effSem;
    var topbarHtml =
      '<header class="app-topbar">' +
        '<div class="flex items-center gap-2.5 min-w-0 flex-1">' +
          '<button type="button" id="btn-sidebar-toggle" class="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 shrink-0" aria-label="Buka Menu">' +
            iconSvg('menu', 'w-5 h-5') +
          '</button>' +
          '<div class="min-w-0 flex-1">' +
            '<h1 class="text-sm sm:text-lg font-extrabold text-slate-900 leading-tight truncate">' + escapeHtml(opts.title || 'SIGURU') + '</h1>' +
            (opts.subtitle ? '<p class="text-xs text-slate-500 hidden sm:block truncate">' + escapeHtml(opts.subtitle) + '</p>' : '') +
          '</div>' +
        '</div>' +
        '<div class="flex items-center gap-2 shrink-0">' +
          '<span id="shell-ta-badge" class="hidden md:inline-flex flat-badge badge-neutral">' + taLabel + '</span>' +
          '<button type="button" id="btn-header-refresh" class="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-300 text-slate-700 transition cursor-pointer shrink-0" title="Sinkronkan Data">' +
            iconSvg('refresh', 'w-4 h-4') +
          '</button>' +
          '<button type="button" id="btn-header-clear-cache" class="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 transition cursor-pointer shrink-0" title="Bersihkan Cache & Muat Ulang">' +
            iconSvg('trash', 'w-4 h-4') +
          '</button>' +
          (!isGuest && role === 'Admin'
            ? '<a href="index.html" class="hidden sm:inline-flex flat-btn bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 text-xs py-1.5 px-3" title="Buka Halaman Web Publik">' + iconSvg('link', 'w-3.5 h-3.5') + '<span>Web Publik</span></a>'
            : '') +
          (isGuest
            ? '<a href="login.html" class="flat-btn flat-btn-primary text-xs py-1.5 px-3">' + iconSvg('login', 'w-3.5 h-3.5') + '<span>Login</span></a>'
            : '<div class="action-dd-wrap" id="header-profile-dd">' +
                '<button type="button" data-dd-trigger class="flex items-center gap-2 px-2 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer transition" aria-label="Menu Profil" title="Menu Profil &amp; Akun">' +
                  '<span class="w-6 h-6 rounded-full bg-teal-700 text-white flex items-center justify-center text-[11px] font-bold shrink-0">' + escapeHtml((user.namaGuru || user.namaLengkap || user.username || 'U').charAt(0).toUpperCase()) + '</span>' +
                  '<span class="hidden sm:inline max-w-[130px] truncate">' + escapeHtml(user.namaGuru || user.namaLengkap || user.username) + '</span>' +
                  iconSvg('chevron', 'w-3.5 h-3.5 text-slate-400 shrink-0') +
                '</button>' +
                '<div class="action-dd-menu" style="min-width:225px">' +
                  '<div class="px-2.5 py-2 border-b border-slate-100 mb-1">' +
                    '<div class="text-xs font-extrabold text-slate-900 truncate">' + escapeHtml(user.namaGuru || user.namaLengkap || user.username) + '</div>' +
                    '<div class="text-[11px] text-slate-500 truncate">' + escapeHtml(role) + ' &middot; @' + escapeHtml(user.username || '-') + '</div>' +
                  '</div>' +
                  '<a href="profil.html" class="action-dd-item no-underline">' +
                    iconSvg('profile', 'w-4 h-4 text-teal-700 shrink-0') +
                    '<span>Profil &amp; TTD Saya</span>' +
                  '</a>' +
                  '<a href="profil.html#sec-keamanan-password" class="action-dd-item no-underline">' +
                    iconSvg('lock', 'w-4 h-4 text-sky-700 shrink-0') +
                    '<span>Keamanan Password</span>' +
                  '</a>' +
                  '<div class="border-t border-slate-100 my-1"></div>' +
                  '<button type="button" id="btn-header-logout" class="action-dd-item text-red-700 hover:bg-red-50">' +
                    iconSvg('logout', 'w-4 h-4 text-red-600 shrink-0') +
                    '<span>Keluar Akun</span>' +
                  '</button>' +
                '</div>' +
              '</div>') +
        '</div>' +
      '</header>';

    var mobileNavItems = (cfg.MOBILE_NAV_BY_ROLE && cfg.MOBILE_NAV_BY_ROLE[role]) || cfg.MOBILE_NAV_BY_ROLE['Guest'] || [];
    var bottomNavHtml = '<nav class="mobile-bottom-nav" aria-label="Navigasi Mobile">';
    mobileNavItems.forEach(function (it) {
      if (it.action === 'drawer') {
        bottomNavHtml += '<button type="button" id="btn-mobile-drawer" class="mobile-nav-item">' +
          '<span class="nav-pill-bg">' + iconSvg(it.icon, 'w-5 h-5') + '</span>' +
          '<span>' + escapeHtml(it.label) + '</span></button>';
      } else {
        var active = currentFile === it.href ? ' active' : '';
        bottomNavHtml += '<a href="' + escapeHtml(it.href) + '" class="mobile-nav-item' + active + '">' +
          '<span class="nav-pill-bg">' + iconSvg(it.icon, 'w-5 h-5') + '</span>' +
          '<span>' + escapeHtml(it.label) + '</span></a>';
      }
    });
    bottomNavHtml += '</nav>';

    var backdropHtml = '<div id="sidebar-backdrop" class="fixed inset-0 bg-slate-900/40 z-30 hidden lg:hidden"></div>';
    var shellContainer = document.getElementById('app-shell-root');
    if (shellContainer) {
      var pageContent = document.getElementById('page-content');
      shellContainer.className = 'app-shell';
      shellContainer.innerHTML = sidebarHtml + backdropHtml +
        '<div class="app-main-wrap">' + topbarHtml + '<main id="main-mount" class="app-content flex-1"></main>' + buildFooterHtml() + '</div>' +
        bottomNavHtml;
      if (pageContent) {
        document.getElementById('main-mount').appendChild(pageContent);
        pageContent.classList.remove('hidden');
      }

      bindVersionModal();
      initActionDropdowns();

      var btnLogout = document.getElementById('btn-sidebar-logout');
      if (btnLogout) btnLogout.addEventListener('click', doLogout);

      var btnHeaderLogout = document.getElementById('btn-header-logout');
      if (btnHeaderLogout) btnHeaderLogout.addEventListener('click', doLogout);

      var btnCache = document.getElementById('btn-header-clear-cache');
      if (btnCache) btnCache.addEventListener('click', function () { clearAllWebCacheAndReload(btnCache); });

      var btnRef = document.getElementById('btn-header-refresh');
      if (btnRef) {
        btnRef.addEventListener('click', function () {
          if (typeof opts.onRefresh === 'function') {
            opts.onRefresh(btnRef);
          } else {
            invalidateApiCache();
            clearLocalDataCachesOnly();
            window.location.reload();
          }
        });
      }

      try {
        if (sessionStorage.getItem('siguru_cache_just_cleared') === '1') {
          sessionStorage.removeItem('siguru_cache_just_cleared');
          showToast('Cache web & server berhasil dibersihkan.', 'success');
        }
      } catch (e) {}

      // Single-Open Accordion Sidebar
      shellContainer.querySelectorAll('[data-acc-idx]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var targetIdx = btn.getAttribute('data-acc-idx');
          var targetPanel = shellContainer.querySelector('[data-acc-panel="' + targetIdx + '"]');
          var willOpen = !targetPanel.classList.contains('open');
          shellContainer.querySelectorAll('[data-acc-idx]').forEach(function (b) { b.classList.remove('open'); });
          shellContainer.querySelectorAll('[data-acc-panel]').forEach(function (p) { p.classList.remove('open'); });
          if (willOpen) {
            btn.classList.add('open');
            targetPanel.classList.add('open');
          }
        });
      });

      var toggleDrawer = function (force) {
        var sb = document.getElementById('app-sidebar');
        var bd = document.getElementById('sidebar-backdrop');
        var isOpen = typeof force === 'boolean' ? force : !sb.classList.contains('open');
        sb.classList.toggle('open', isOpen);
        bd.classList.toggle('hidden', !isOpen);
      };
      var btnTgl = document.getElementById('btn-sidebar-toggle');
      var btnMob = document.getElementById('btn-mobile-drawer');
      var bd = document.getElementById('sidebar-backdrop');
      if (btnTgl) btnTgl.addEventListener('click', function () { toggleDrawer(); });
      if (btnMob) btnMob.addEventListener('click', function () { toggleDrawer(); });
      if (bd) bd.addEventListener('click', function () { toggleDrawer(false); });
    }
  }

  function updateShellBranding(pengaturan) {
    if (!pengaturan) return;
    setCachedSettings(pengaturan);
    var logoEl = document.getElementById('shell-sidebar-logo');
    var sekEl = document.getElementById('shell-sidebar-sekolah');
    var taBadge = document.getElementById('shell-ta-badge');
    if (logoEl && (pengaturan.logoUrl || pengaturan.logoFileId)) {
      logoEl.src = getDriveThumbUrl(pengaturan.logoUrl || pengaturan.logoFileId);
      logoEl.style.display = '';
    }
    if (sekEl && pengaturan.namaSekolah) sekEl.textContent = pengaturan.namaSekolah;
    if (taBadge && pengaturan.tahunAjaranAktif) {
      taBadge.textContent = (pengaturan.semesterAktif || getAutoSemester()) + ' · ' + pengaturan.tahunAjaranAktif;
    }
  }

  /* ==================== IMAGE COMPRESSOR & MULTI-EVIDENCE MANAGER ==================== */
  function compressImageFile(file, maxWidth, quality) {
    maxWidth = maxWidth || 960;
    quality = quality || 0.74;
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function (ev) {
        var img = new Image();
        img.onload = function () {
          var w = img.width;
          var h = img.height;
          if (w > maxWidth) {
            h = Math.round(h * (maxWidth / w));
            w = maxWidth;
          }
          var canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          var dataUrl = canvas.toDataURL('image/jpeg', quality);
          resolve({
            dataUrl: dataUrl,
            mimeType: 'image/jpeg',
            fileName: (file.name || 'foto').replace(/\.[^.]+$/, '') + '.jpg',
            width: w,
            height: h
          });
        };
        img.onerror = function () { reject(new Error('File bukan gambar yang valid.')); };
        img.src = ev.target.result;
      };
      reader.onerror = function () { reject(new Error('Gagal membaca berkas.')); };
      reader.readAsDataURL(file);
    });
  }

  function readBinaryFileAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function (ev) {
        resolve({
          dataUrl: ev.target.result,
          mimeType: file.type || 'application/pdf',
          fileName: file.name || ('dokumen_' + Date.now() + '.pdf')
        });
      };
      reader.onerror = function () { reject(new Error('Gagal membaca file PDF.')); };
      reader.readAsDataURL(file);
    });
  }

  function createEvidenceManager(containerId, subFolder, opts) {
    var root = document.getElementById(containerId);
    if (!root) return null;
    opts = opts || {};
    var isRequired = !!opts.required;

    var state = {
      mode: 'UPLOAD', // 'URL' | 'UPLOAD'
      urls: [''],
      uploadedFiles: [],
      uploadingCount: 0,
      uploadingText: '',
      failedFiles: []
    };

    function syncParentSubmitState() {
      var form = root.closest ? root.closest('form') : null;
      if (!form) return;
      var submitBtns = form.querySelectorAll('button[type="submit"], input[type="submit"]');
      submitBtns.forEach(function (btn) {
        if (!btn.dataset.origLabel && btn.tagName === 'BUTTON') {
          btn.dataset.origLabel = btn.innerHTML;
        }
        if (state.uploadingCount > 0) {
          btn.disabled = true;
          btn.classList.add('opacity-60', 'cursor-not-allowed');
          if (btn.tagName === 'BUTTON') {
            btn.textContent = 'Menunggu Upload Bukti Selesai...';
          }
        } else {
          btn.disabled = false;
          btn.classList.remove('opacity-60', 'cursor-not-allowed');
          if (btn.dataset.origLabel && btn.tagName === 'BUTTON') {
            btn.innerHTML = btn.dataset.origLabel;
          }
        }
      });
    }

    function render() {
      var urlCount = state.urls.map(function (u) { return u.trim(); }).filter(Boolean).length;
      var fileCount = state.uploadedFiles.length;
      var totalCount = urlCount + fileCount;
      var reqMark = isRequired ? ' <span class="text-rose-600 font-extrabold">*</span>' : '';
      var badgeCls = state.uploadingCount > 0 ? 'badge-warn' : (totalCount > 0 ? 'badge-ok' : 'badge-info');
      var badgeLabel = state.uploadingCount > 0
        ? ('Mengunggah (' + state.uploadingCount + ')...')
        : ('Total: ' + totalCount + ' lampiran');

      var html =
        '<div class="evidence-card space-y-3">' +
          '<div class="flex items-center justify-between flex-wrap gap-2">' +
            '<div class="flex items-center gap-2">' +
              '<span class="w-7 h-7 rounded-lg bg-sky-700 text-white flex items-center justify-center shrink-0">' + iconSvg('upload', 'w-4 h-4') + '</span>' +
              '<span class="flat-label mb-0 text-sky-950">Lampiran Bukti Kegiatan (URL &amp; Upload Drive digabung otomatis)' + reqMark + '</span>' +
            '</div>' +
            '<span class="flat-badge ' + badgeCls + '">' + badgeLabel + '</span>' +
          '</div>' +
          '<div class="morph-switch-track" data-mode="' + state.mode + '">' +
            '<div class="morph-switch-thumb"></div>' +
            '<button type="button" data-ev-mode="URL" class="morph-switch-option ' + (state.mode === 'URL' ? 'active' : '') + '">' +
              iconSvg('link', 'w-4 h-4') + '<span>Tautan URL' + (urlCount ? ' (' + urlCount + ')' : '') + '</span>' +
            '</button>' +
            '<button type="button" data-ev-mode="UPLOAD" class="morph-switch-option ' + (state.mode === 'UPLOAD' ? 'active' : '') + '">' +
              iconSvg('upload', 'w-4 h-4') + '<span>Unggah ke Drive' + (fileCount ? ' (' + fileCount + ')' : '') + '</span>' +
            '</button>' +
          '</div>';

      if (state.uploadingCount > 0) {
        html += '<div id="' + containerId + '-upload-status" class="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 font-bold flex items-center gap-2">' +
          '<span class="inline-block w-3.5 h-3.5 rounded-full border-2 border-amber-700 border-t-transparent animate-spin shrink-0"></span>' +
          '<span>' + escapeHtml(state.uploadingText || ('Sedang mengunggah ' + state.uploadingCount + ' file ke Drive... Belum bisa menyimpan sebelum upload selesai.')) + '</span>' +
        '</div>';
      } else if (state.failedFiles.length > 0) {
        html += '<div id="' + containerId + '-upload-status" class="p-2.5 rounded-xl bg-rose-50 border border-rose-300 text-xs text-rose-900 space-y-1">' +
          '<div class="font-extrabold">Sebagian berkas gagal diunggah ke Drive:</div>' +
          '<ul class="list-disc pl-4 space-y-0.5">' +
            state.failedFiles.map(function (ff) {
              return '<li><strong>' + escapeHtml(ff.name) + '</strong>: ' + escapeHtml(ff.reason) + '</li>';
            }).join('') +
          '</ul>' +
        '</div>';
      }

      if (state.mode === 'URL') {
        html += '<div class="space-y-2 morph-panel">';
        state.urls.forEach(function (u, idx) {
          html += '<div class="flex items-center gap-2">' +
            '<input type="url" data-url-idx="' + idx + '" value="' + escapeHtml(u) + '" placeholder="https://drive.google.com/... atau tautan dokumentasi" class="flat-input text-sm bg-white">' +
            (state.urls.length > 1 ? '<button type="button" data-del-url="' + idx + '" class="flat-btn flat-btn-danger px-2.5 py-2" title="Hapus">' + iconSvg('trash', 'w-4 h-4') + '</button>' : '') +
            '</div>';
        });
        html += '<button type="button" data-add-url class="flat-btn flat-btn-info text-xs py-1.5">' + iconSvg('plus', 'w-3.5 h-3.5') + ' Tambah Tautan</button></div>';
      } else {
        html += '<div class="space-y-3 morph-panel">' +
          '<label class="evidence-dropzone' + (state.uploadingCount > 0 ? ' opacity-60 pointer-events-none' : '') + '">' +
            '<input type="file" accept="image/*,application/pdf" multiple data-ev-file-input ' + (state.uploadingCount > 0 ? 'disabled' : '') + ' class="hidden">' +
            '<div class="text-sky-800 font-bold text-sm flex items-center justify-center gap-2">' + iconSvg('upload', 'w-4 h-4') + (state.uploadingCount > 0 ? ' Sedang Mengunggah ke Drive...' : ' Pilih Foto atau PDF Bukti KBM') + '</div>' +
            '<p class="text-xs text-slate-600 mt-1">Foto otomatis dikompres &amp; disimpan ke Google Drive sekolah (PDF maks 3 MB)</p>' +
          '</label>';

        if (state.uploadedFiles.length) {
          html += '<div class="grid grid-cols-2 sm:grid-cols-4 gap-2">';
          state.uploadedFiles.forEach(function (f, idx) {
            var isPdf = String(f.mimeType || '').indexOf('pdf') !== -1 || /\.pdf$/i.test(f.fileName || '');
            var thumb = !isPdf ? (f.thumbnailUrl || getDriveThumbUrl(f.url || f.fileId)) : '';
            html += '<div class="relative border-2 border-emerald-400 rounded-xl overflow-hidden bg-white">' +
              (thumb
                ? '<img src="' + escapeHtml(thumb) + '" alt="Bukti" class="w-full h-20 object-cover">'
                : '<div class="w-full h-20 flex flex-col items-center justify-center bg-sky-50 text-sky-700 text-xs font-bold">' + iconSvg('recap', 'w-6 h-6') + '<span>PDF</span></div>') +
              '<div class="px-1.5 py-1 text-[10px] font-bold text-emerald-800 bg-emerald-50 border-t border-emerald-200 flex items-center gap-1">' +
                '<span class="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0"></span><span class="truncate">' + escapeHtml(f.fileName || f.label || ('File ' + (idx + 1))) + '</span>' +
              '</div>' +
              '<button type="button" data-del-file="' + idx + '" class="absolute top-1.5 right-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-full p-1.5 border border-white shadow" title="Hapus &amp; Buang ke Trash Drive">' + iconSvg('trash', 'w-3.5 h-3.5') + '</button>' +
              '</div>';
          });
          html += '</div>';
        }
        html += '</div>';
      }
      html += '</div>';
      root.innerHTML = html;
      bindEvents();
      syncParentSubmitState();
    }

    function bindEvents() {
      root.querySelectorAll('[data-ev-mode]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          state.mode = btn.getAttribute('data-ev-mode');
          render();
        });
      });
      root.querySelectorAll('[data-url-idx]').forEach(function (inp) {
        inp.addEventListener('input', function () {
          state.urls[parseInt(inp.getAttribute('data-url-idx'), 10)] = inp.value;
        });
      });
      root.querySelectorAll('[data-del-url]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          state.urls.splice(parseInt(btn.getAttribute('data-del-url'), 10), 1);
          render();
        });
      });
      var addBtn = root.querySelector('[data-add-url]');
      if (addBtn) addBtn.addEventListener('click', function () { state.urls.push(''); render(); });

      root.querySelectorAll('[data-del-file]').forEach(function (btn) {
        btn.addEventListener('click', async function () {
          if (state.uploadingCount > 0) {
            showToast('Tunggu proses unggah selesai sebelum menghapus berkas.', 'warn');
            return;
          }
          var i = parseInt(btn.getAttribute('data-del-file'), 10);
          var item = state.uploadedFiles[i];
          if (!item) return;
          btn.disabled = true;
          var targetId = item.fileId || item.url || '';
          if (targetId) {
            try {
              var delRes = await apiCall('deleteFileFromDrive', { fileId: targetId });
              if (delRes && delRes.ok) showToast('Berkas dihapus & dibuang ke Trash Drive.', 'success');
              else showToast((delRes && delRes.error) || 'Dihapus dari daftar.', 'warn');
            } catch (err) {
              showToast('Dihapus dari daftar (' + err.message + ')', 'warn');
            }
          }
          state.uploadedFiles.splice(i, 1);
          render();
        });
      });

      var fileInp = root.querySelector('[data-ev-file-input]');
      if (fileInp) {
        fileInp.addEventListener('change', async function () {
          var files = Array.prototype.slice.call(fileInp.files || []);
          try { fileInp.value = ''; } catch (e) {}
          if (!files.length) return;

          state.failedFiles = [];
          state.uploadingCount += files.length;
          var successCount = 0;

          try {
            for (var fi = 0; fi < files.length; fi++) {
              var file = files[fi];
              var fName = file.name || ('berkas_' + (fi + 1));
              state.uploadingText = 'Mengunggah (' + (fi + 1) + '/' + files.length + '): ' + fName + ' ... Harap tunggu sampai aman tersimpan.';
              render();

              try {
                var isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(fName);
                var isImg = (file.type && file.type.indexOf('image/') === 0) || /\.(jpg|jpeg|png|webp|gif|bmp)$/i.test(fName);
                if (!isPdf && !isImg) {
                  throw new Error('Format file tidak didukung (hanya JPG/PNG/WEBP/PDF).');
                }
                if (isPdf && file.size > 3 * 1024 * 1024) {
                  throw new Error('Ukuran PDF melebihi batas maksimal 3 MB.');
                }

                var comp = isPdf ? await readBinaryFileAsDataUrl(file) : await compressImageFile(file, 960, 0.74);
                if (!isPdf && comp && comp.dataUrl && comp.dataUrl.length > 4200000) {
                  comp = await compressImageFile(file, 760, 0.58);
                }
                if (!comp || !comp.dataUrl || comp.dataUrl.length > 4800000) {
                  throw new Error('Ukuran file hasil kompres masih terlalu besar untuk Drive.');
                }

                var up = await apiCall('uploadFileToDrive', {
                  base64: comp.dataUrl,
                  fileName: comp.fileName,
                  mimeType: comp.mimeType,
                  subFolder: subFolder || 'BuktiJurnal'
                }, { timeoutMs: 90000 });

                if (!up || !up.ok || !up.fileId || !up.url) {
                  throw new Error((up && up.error) || 'Drive tidak mengembalikan File ID / URL yang valid.');
                }

                state.uploadedFiles.push({
                  type: 'UPLOAD',
                  fileId: up.fileId,
                  fileName: up.fileName || comp.fileName,
                  mimeType: up.mimeType || comp.mimeType,
                  url: up.url,
                  thumbnailUrl: up.thumbnailUrl || getDriveThumbUrl(up.fileId)
                });
                successCount++;
              } catch (err) {
                state.failedFiles.push({ name: fName, reason: (err && err.message) || 'Gagal upload' });
                showToast('Gagal upload "' + fName + '": ' + ((err && err.message) || 'Error'), 'error');
              } finally {
                state.uploadingCount = Math.max(0, state.uploadingCount - 1);
              }
            }
          } finally {
            state.uploadingCount = 0;
            state.uploadingText = '';
            render();
            if (successCount > 0 && !state.failedFiles.length) {
              showToast(successCount + ' file bukti terupload aman ke Google Drive.', 'success');
            } else if (state.failedFiles.length > 0 && successCount > 0) {
              showToast(successCount + ' file berhasil, ' + state.failedFiles.length + ' file gagal diunggah.', 'warn');
            }
          }
        });
      }
    }

    render();

    function buildCombined() {
      var cleanUrls = state.urls.map(function (u) { return u.trim(); }).filter(Boolean).map(function (u, i) {
        return { type: 'URL', label: 'Tautan ' + (i + 1), url: u, thumbnailUrl: getDriveThumbUrl(u) };
      });
      var cleanFiles = state.uploadedFiles.filter(function (f) { return !!(f && (f.fileId || f.url)); }).map(function (f) {
        return { type: 'UPLOAD', fileId: f.fileId || '', label: f.fileName || f.label || 'File', fileName: f.fileName || f.label, mimeType: f.mimeType || '', url: f.url, thumbnailUrl: f.thumbnailUrl || '' };
      });
      return { cleanUrls: cleanUrls, cleanFiles: cleanFiles, combined: cleanFiles.concat(cleanUrls) };
    }

    return {
      isUploading: function () { return state.uploadingCount > 0; },
      hasFailed: function () { return state.failedFiles.length > 0; },
      validate: function (vOpts) {
        vOpts = vOpts || {};
        var req = vOpts.required !== undefined ? vOpts.required : isRequired;
        if (state.uploadingCount > 0) {
          return { ok: false, error: 'Proses upload file bukti ke Google Drive belum selesai! Mohon tunggu hingga upload selesai.' };
        }
        var b = buildCombined();
        for (var i = 0; i < b.cleanUrls.length; i++) {
          if (!/^https?:\/\/[^\s]+$/i.test(b.cleanUrls[i].url)) {
            return { ok: false, error: 'Tautan URL bukti harus valid dan diawali http:// atau https://.' };
          }
        }
        if (req && b.combined.length === 0) {
          if (state.failedFiles.length > 0) {
            return { ok: false, error: 'Upload file bukti sebelumnya gagal. Silakan unggah ulang sampai aman tersimpan di Drive.' };
          }
          return { ok: false, error: 'Lampiran Bukti Kegiatan (*) wajib diisi (unggah file ke Drive atau masukkan Tautan URL).' };
        }
        if (state.failedFiles.length > 0 && b.cleanFiles.length === 0 && state.mode === 'UPLOAD') {
          return { ok: false, error: 'Terdapat berkas gagal unggah (' + state.failedFiles[0].name + '). Pastikan berkas terupload aman sebelum menyimpan.' };
        }
        return { ok: true };
      },
      getValue: function () {
        var b = buildCombined();
        return { mode: b.cleanFiles.length ? 'UPLOAD' : 'URL', list: b.combined };
      },
      setValue: function (mode, list) {
        list = Array.isArray(list) ? list : [];
        var upList = [];
        var urlList = [];
        list.forEach(function (x) {
          if (typeof x === 'string') {
            urlList.push(x);
          } else if (x && (x.type === 'UPLOAD' || (x.fileId && x.type !== 'URL'))) {
            upList.push(x);
          } else if (x && x.url) {
            urlList.push(x.url);
          }
        });
        state.uploadedFiles = upList;
        state.urls = urlList.length ? urlList : [''];
        state.uploadingCount = 0;
        state.uploadingText = '';
        state.failedFiles = [];
        state.mode = upList.length ? 'UPLOAD' : (mode === 'URL' ? 'URL' : 'UPLOAD');
        render();
      },
      reset: function () {
        state.mode = 'UPLOAD';
        state.urls = [''];
        state.uploadedFiles = [];
        state.uploadingCount = 0;
        state.uploadingText = '';
        state.failedFiles = [];
        render();
      }
    };
  }

  /* ==================== DIGITAL SIGNATURE PAD (CANVAS 360x130) ==================== */
  function createSignaturePad(canvasId, opts) {
    var canvas = document.getElementById(canvasId);
    if (!canvas) return null;
    opts = opts || {};
    var ctx = canvas.getContext('2d');
    var drawing = false;
    var hasStroke = false;

    function clearCanvas() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      hasStroke = false;
    }

    function getPos(e) {
      var rect = canvas.getBoundingClientRect();
      var scaleX = canvas.width / rect.width;
      var scaleY = canvas.height / rect.height;
      var clientX = e.touches ? e.touches[0].clientX : e.clientX;
      var clientY = e.touches ? e.touches[0].clientY : e.clientY;
      return { x: (clientX - rect.left) * scaleX, y: (clientY - rect.top) * scaleY };
    }

    function start(e) {
      e.preventDefault();
      drawing = true;
      var p = getPos(e);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
    }
    function move(e) {
      if (!drawing) return;
      e.preventDefault();
      var p = getPos(e);
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#0F172A';
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      hasStroke = true;
    }
    function stop() {
      if (!drawing) return;
      drawing = false;
      ctx.closePath();
      if (opts.onChange) opts.onChange();
    }

    canvas.addEventListener('mousedown', start);
    canvas.addEventListener('mousemove', move);
    window.addEventListener('mouseup', stop);
    canvas.addEventListener('touchstart', start, { passive: false });
    canvas.addEventListener('touchmove', move, { passive: false });
    window.addEventListener('touchend', stop);

    return {
      clear: clearCanvas,
      isEmpty: function () { return !hasStroke; },
      loadDataUrl: function (dataUrl) {
        clearCanvas();
        if (!dataUrl || String(dataUrl).indexOf('data:image/') !== 0) return;
        var img = new Image();
        img.onload = function () {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          hasStroke = true;
        };
        img.src = dataUrl;
      },
      toDataUrl: function () {
        if (!hasStroke) return '';
        var url = canvas.toDataURL('image/png');
        if (url.length > 48000) {
          url = canvas.toDataURL('image/webp', 0.85);
        }
        return url;
      }
    };
  }

  /* ==================== CUSTOM SEARCHABLE COMBOBOX ==================== */
  function createComboBox(inputEl, opts) {
    if (!inputEl) return null;
    opts = opts || {};
    var items = [];
    var wrap = inputEl.closest('.combo-wrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.className = 'combo-wrap';
      inputEl.parentNode.insertBefore(wrap, inputEl);
      wrap.appendChild(inputEl);
    }
    var chev = wrap.querySelector('.combo-chevron-btn');
    if (!chev) {
      chev = document.createElement('button');
      chev.type = 'button';
      chev.className = 'combo-chevron-btn';
      chev.setAttribute('aria-label', 'Tampilkan pilihan');
      chev.innerHTML = '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 12 15 18 9"/></svg>';
      wrap.appendChild(chev);
    }
    var menu = wrap.querySelector('.combo-dropdown');
    if (!menu) {
      menu = document.createElement('div');
      menu.className = 'combo-dropdown';
      wrap.appendChild(menu);
    }

    function normalizeItems(arr) {
      return (arr || []).map(function (it) {
        if (typeof it === 'string') return { value: it, label: it, sub: '', raw: it };
        return {
          value: String(it.value !== undefined ? it.value : (it.label || '')),
          label: String(it.label !== undefined ? it.label : (it.value || '')),
          sub: it.sub ? String(it.sub) : '',
          raw: it.raw !== undefined ? it.raw : it
        };
      });
    }

    function renderMenu(filterText) {
      var q = String(filterText || '').trim().toLowerCase();
      var matched = q ? items.filter(function (it) {
        return (it.label + ' ' + it.sub + ' ' + it.value).toLowerCase().indexOf(q) !== -1;
      }) : items;

      if (!matched.length) {
        menu.innerHTML = '<div class="combo-empty">' + escapeHtml(opts.emptyText || 'Tidak ditemukan di daftar; ketik manual tetap diterima.') + '</div>';
        return;
      }
      menu.innerHTML = matched.slice(0, 80).map(function (it, idx) {
        var subHtml = it.sub ? '<span class="combo-option-sub">' + escapeHtml(it.sub) + '</span>' : '';
        return '<button type="button" data-combo-idx="' + idx + '" class="combo-option">' +
          '<span class="font-medium whitespace-normal leading-snug">' + escapeHtml(it.label) + '</span>' + subHtml + '</button>';
      }).join('');

      menu.querySelectorAll('[data-combo-idx]').forEach(function (btn) {
        btn.addEventListener('mousedown', function (e) {
          e.preventDefault();
          var item = matched[parseInt(btn.getAttribute('data-combo-idx'), 10)];
          if (!item) return;
          inputEl.value = item.value;
          closeMenu();
          inputEl.dispatchEvent(new Event('input', { bubbles: true }));
          inputEl.dispatchEvent(new Event('change', { bubbles: true }));
          if (opts.onSelect) opts.onSelect(item.raw, item);
        });
      });
    }

    function openMenu(showAll) {
      if (inputEl.disabled || inputEl.readOnly) return;
      renderMenu(showAll ? '' : inputEl.value);
      wrap.classList.add('open');
    }
    function closeMenu() { wrap.classList.remove('open'); }

    if (!inputEl.dataset.comboBound) {
      inputEl.dataset.comboBound = '1';
      inputEl.setAttribute('autocomplete', 'off');
      inputEl.addEventListener('focus', function () { openMenu(true); });
      inputEl.addEventListener('click', function () { openMenu(true); });
      inputEl.addEventListener('input', function () {
        renderMenu(inputEl.value);
        wrap.classList.add('open');
      });
      chev.addEventListener('mousedown', function (e) {
        e.preventDefault();
        if (wrap.classList.contains('open')) closeMenu();
        else { inputEl.focus(); openMenu(true); }
      });
      document.addEventListener('mousedown', function (e) {
        if (!wrap.contains(e.target)) closeMenu();
      });
    }

    items = normalizeItems(opts.items || []);
    return {
      setItems: function (newItems) {
        items = normalizeItems(newItems);
        if (wrap.classList.contains('open')) renderMenu(inputEl.value);
      },
      open: function () { openMenu(true); },
      close: closeMenu
    };
  }

  function initActionDropdowns(scopeEl) {
    var root = scopeEl || document;
    Array.prototype.slice.call(root.querySelectorAll('.action-dd-wrap')).forEach(function (w) {
      if (w.dataset.ddBound) return;
      w.dataset.ddBound = '1';
      var trg = w.querySelector('[data-dd-trigger]');
      if (!trg) return;
      trg.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var willOpen = !w.classList.contains('open');
        document.querySelectorAll('.action-dd-wrap.open').forEach(function (o) { o.classList.remove('open'); });
        if (willOpen) w.classList.add('open');
      });
      var menu = w.querySelector('.action-dd-menu');
      if (menu) {
        menu.querySelectorAll('button, a').forEach(function (it) {
          it.addEventListener('click', function () { w.classList.remove('open'); });
        });
      }
    });
    if (!global.__siguruDdBound) {
      global.__siguruDdBound = true;
      document.addEventListener('click', function (e) {
        if (!e.target || !e.target.closest('.action-dd-wrap')) {
          document.querySelectorAll('.action-dd-wrap.open').forEach(function (w) { w.classList.remove('open'); });
        }
      });
    }
  }

  function exportToExcel(filename, sheetName, aoaOrJson, isAoa) {
    if (typeof XLSX === 'undefined') {
      showToast('Library Excel (SheetJS) belum termuat.', 'error');
      return;
    }
    var ws = isAoa ? XLSX.utils.aoa_to_sheet(aoaOrJson) : XLSX.utils.json_to_sheet(aoaOrJson);
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, sheetName || 'Data');
    XLSX.writeFile(wb, filename);
  }

  function populateSelectEl(elOrId, items, placeholder, selectedVal) {
    var el = typeof elOrId === 'string' ? document.getElementById(elOrId) : elOrId;
    if (!el) return;
    el.innerHTML = '';
    if (placeholder !== null && placeholder !== undefined) {
      var opt0 = document.createElement('option');
      opt0.value = '';
      opt0.textContent = placeholder;
      el.appendChild(opt0);
    }
    (items || []).forEach(function (it) {
      if (!it) return;
      var val = typeof it === 'string' ? it : (it.value !== undefined ? it.value : it.label);
      var lbl = typeof it === 'string' ? it : (it.label !== undefined ? it.label : it.value);
      var opt = document.createElement('option');
      opt.value = val;
      opt.textContent = lbl;
      if (selectedVal && String(selectedVal) === String(val)) opt.selected = true;
      el.appendChild(opt);
    });
    if (selectedVal && el.value !== selectedVal) el.value = selectedVal;
  }

  global.AppCore = {
    isRunningInsideGas: isRunningInsideGas,
    isValidGasExecUrl: isValidGasExecUrl,
    getActiveWebAppUrl: getActiveWebAppUrl,
    setWebAppUrlOverride: setWebAppUrlOverride,
    apiCall: apiCall,
    prefetchAuthData: prefetchAuthData,
    invalidateApiCache: invalidateApiCache,
    clearLocalDataCachesOnly: clearLocalDataCachesOnly,
    clearAllWebCacheAndReload: clearAllWebCacheAndReload,
    swrFetch: swrFetch,
    readSwr: readSwr,
    writeSwr: writeSwr,
    getAuthToken: getAuthToken,
    getAuthUser: getAuthUser,
    setAuthSession: setAuthSession,
    clearAuthSession: clearAuthSession,
    getCachedSettings: getCachedSettings,
    setCachedSettings: setCachedSettings,
    requireAuthPage: requireAuthPage,
    getOptionalSessionUser: getOptionalSessionUser,
    doLogout: doLogout,
    padNisn10: padNisn10,
    normalizeGenderShort: normalizeGenderShort,
    normalizeKetAbsen: normalizeKetAbsen,
    getAutoSemester: getAutoSemester,
    todayYmd: todayYmd,
    formatDateId: formatDateId,
    escapeHtml: escapeHtml,
    getDriveThumbUrl: getDriveThumbUrl,
    getCurrentPageFile: getCurrentPageFile,
    iconSvg: iconSvg,
    showToast: showToast,
    confirmPopup: confirmPopup,
    showLoading: showLoading,
    hideLoading: hideLoading,
    renderAppShell: renderAppShell,
    updateShellBranding: updateShellBranding,
    compressImageFile: compressImageFile,
    createEvidenceManager: createEvidenceManager,
    createSignaturePad: createSignaturePad,
    createComboBox: createComboBox,
    initActionDropdowns: initActionDropdowns,
    exportToExcel: exportToExcel,
    populateSelectEl: populateSelectEl
  };
})(window);
