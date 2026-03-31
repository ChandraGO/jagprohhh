(function () {
  'use strict';

  function esc(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function setTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    var icon = document.getElementById('themeIcon');
    if (icon) icon.className = t === 'dark' ? 'fa fa-moon' : 'fa fa-sun';
    localStorage.setItem('jg-theme', t);
  }

  var savedTheme = localStorage.getItem('jg-theme') || 'dark';
  setTheme(savedTheme);

  var __themeBtn = document.getElementById('themeBtn');
  if (__themeBtn) __themeBtn.addEventListener('click', function () {
    var cur = document.documentElement.getAttribute('data-theme');
    setTheme(cur === 'dark' ? 'light' : 'dark');
  });

  var docsApp = document.getElementById('docsApp');
  var sidebarToggleBtn = document.getElementById('sidebarToggleBtn');
  var sidebarToggleIcon = document.getElementById('sidebarToggleIcon');
  var mobileMenuBtn = document.getElementById('mobileMenuBtn');
  var mobileSideBackdrop = document.getElementById('mobileSideBackdrop');

  function isMobileSidebarMode() {
    return window.innerWidth <= 760;
  }

  function closeMobileSidebar() {
    if (!docsApp) return;
    docsApp.classList.remove('sidebar-open');
  }

  function openMobileSidebar() {
    if (!docsApp) return;
    docsApp.classList.add('sidebar-open');
  }

  function syncSidebarState(collapsed) {
    if (!docsApp) return;
    docsApp.classList.toggle('sidebar-collapsed', !!collapsed);
    if (sidebarToggleBtn) {
      sidebarToggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      sidebarToggleBtn.title = collapsed ? 'Show sidebar' : 'Hide sidebar';
      var txt = sidebarToggleBtn.querySelector('span');
      if (txt) txt.textContent = collapsed ? 'Show Sidebar' : 'Hide Sidebar';
    }
    if (sidebarToggleIcon) {
      sidebarToggleIcon.className = 'fa-solid fa-chevron-left';
    }
  }

  function getStoredDocsSidebarState() {
    var stored = localStorage.getItem('jg-docs-sidebar-collapsed');
    return stored == null ? null : stored === '1';
  }

  function getPreferredDocsCollapsed() {
    if (isMobileSidebarMode()) return false;
    var stored = getStoredDocsSidebarState();
    if (stored != null) return stored;
    return window.innerWidth <= 980;
  }

  function initProfileTabs() {
    var switcher = document.getElementById('profileSwitcher');
    if (!switcher) return;

    var buttons = Array.prototype.slice.call(switcher.querySelectorAll('[data-profile-tab]'));
    var panels = Array.prototype.slice.call(document.querySelectorAll('[data-profile-panel]'));
    if (!buttons.length || !panels.length) return;

    function setActiveTab(tabName) {
      buttons.forEach(function (btn) {
        var active = btn.getAttribute('data-profile-tab') === tabName;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });

      panels.forEach(function (panel) {
        var active = panel.getAttribute('data-profile-panel') === tabName;
        panel.classList.toggle('active', active);
        if (active) panel.removeAttribute('hidden');
        else panel.setAttribute('hidden', 'hidden');
      });
    }

    buttons.forEach(function (btn) {
      if (btn.__jgBound) return;
      btn.__jgBound = true;
      btn.addEventListener('click', function () {
        setActiveTab(btn.getAttribute('data-profile-tab') || 'overview');
      });
    });

    setActiveTab('overview');
  }

  if (docsApp) {
    docsApp.classList.remove('sidebar-open');
    syncSidebarState(getPreferredDocsCollapsed());

    if (sidebarToggleBtn) sidebarToggleBtn.addEventListener('click', function () {
      if (isMobileSidebarMode()) {
        closeMobileSidebar();
        return;
      }
      var collapsed = !docsApp.classList.contains('sidebar-collapsed');
      localStorage.setItem('jg-docs-sidebar-collapsed', collapsed ? '1' : '0');
      syncSidebarState(collapsed);
    });

    if (mobileMenuBtn) mobileMenuBtn.addEventListener('click', function () {
      if (isMobileSidebarMode()) {
        syncSidebarState(false);
        if (docsApp.classList.contains('sidebar-open')) closeMobileSidebar();
        else openMobileSidebar();
        return;
      }
      var collapsed = !docsApp.classList.contains('sidebar-collapsed');
      localStorage.setItem('jg-docs-sidebar-collapsed', collapsed ? '1' : '0');
      syncSidebarState(collapsed);
    });

    if (mobileSideBackdrop) mobileSideBackdrop.addEventListener('click', closeMobileSidebar);

    window.addEventListener('resize', function () {
      closeMobileSidebar();
      syncSidebarState(getPreferredDocsCollapsed());
    });
  }

  initProfileTabs();

  function formatFreeLimitReset(resetAt) {
    if (!resetAt) return '00:00 WITA';
    return String(resetAt);
  }

  function renderFreeLimitWidget(el, data) {
    if (!el || !data || data.status !== true) return;
    var used = (typeof data.quotaUsed === 'number') ? data.quotaUsed : Number(data.quotaUsed || 0);
    var limit = (typeof data.quotaLimit === 'number') ? data.quotaLimit : Number(data.quotaLimit || 0);
    var remaining = Math.max(0, limit - used);
    var progress = limit > 0 ? Math.max(0, Math.min(100, (used / limit) * 100)) : 0;
    var resetAt = formatFreeLimitReset(data.resetAt);
    var mode = el.getAttribute('data-free-limit-widget') || 'panel';

    if (mode === 'kpi') {
      el.classList.add('kpi', 'free-limit-kpi');
      el.innerHTML = '' +
        '<div class="k">FreeLimit</div>' +
        '<div class="v">' + remaining + '/' + limit + '</div>' +
        '<div class="s">Terpakai ' + used + ' • Reset ' + resetAt + '</div>';
      el.title = 'FreeLimit tersisa ' + remaining + ' dari ' + limit;
      return;
    }

    el.innerHTML = '' +
      '<div class="free-limit-panel">' +
        '<div class="free-limit-panel-head">' +
          '<div class="free-limit-panel-title"><i class="fa fa-bolt"></i><span>FreeLimit</span></div>' +
          '<div class="free-limit-live"><span class="free-limit-live-dot"></span><span>Live Update</span></div>' +
        '</div>' +
        '<div class="free-limit-grid">' +
          '<div class="free-limit-stat">' +
            '<div class="free-limit-stat-label">Sisa</div>' +
            '<div class="free-limit-stat-value">' + remaining + '</div>' +
            '<div class="free-limit-stat-sub">Tersisa dari total ' + limit + '</div>' +
          '</div>' +
          '<div class="free-limit-stat">' +
            '<div class="free-limit-stat-label">Terpakai</div>' +
            '<div class="free-limit-stat-value">' + used + '</div>' +
            '<div class="free-limit-stat-sub">Sudah dipakai hari ini</div>' +
          '</div>' +
          '<div class="free-limit-stat">' +
            '<div class="free-limit-stat-label">Reset</div>' +
            '<div class="free-limit-stat-value" style="font-size:22px">' + resetAt + '</div>' +
            '<div class="free-limit-stat-sub">Waktu reset limit free</div>' +
          '</div>' +
        '</div>' +
        '<div class="free-limit-progress">' +
          '<div class="free-limit-progress-head"><span>Pemakaian quota</span><b>' + progress.toFixed(1) + '%</b></div>' +
          '<div class="bar"><span style="width:' + progress.toFixed(1) + '%"></span></div>' +
        '</div>' +
      '</div>';
  }

  function loadFreeLimitWidgets() {
    var widgets = document.querySelectorAll('[data-free-limit-widget]');
    if (!widgets.length) return;
    fetch((window.API_BASE||'') + '/api/free-limit-status', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        widgets.forEach(function (el) { renderFreeLimitWidget(el, j || {}); });
      })
      .catch(function () {
        widgets.forEach(function (el) {
          if ((el.getAttribute('data-free-limit-widget') || 'panel') === 'kpi') {
            el.classList.add('kpi', 'free-limit-kpi');
            el.innerHTML = '<div class="k">FreeLimit</div><div class="v">-</div><div class="s">Data belum tersedia</div>';
          } else {
            el.innerHTML = '<div class="free-limit-panel"><div class="free-limit-panel-title"><i class="fa fa-bolt"></i><span>FreeLimit</span></div><div class="free-limit-stat-sub" style="margin-top:10px">Data live belum bisa dimuat saat ini.</div></div>';
          }
        });
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      loadFreeLimitWidgets();
      setInterval(loadFreeLimitWidgets, 30000);
    });
  } else {
    loadFreeLimitWidgets();
    setInterval(loadFreeLimitWidgets, 30000);
  }

  function toast(msg) {

    var el = document.getElementById('toast');
    var msgEl = document.getElementById('toast-msg');
    if (!el || !msgEl) return;
    msgEl.textContent = msg;
    el.classList.remove('hidden');
    setTimeout(function () { el.classList.add('hidden'); }, 2000);
  }

  function copyText(text, btn) {
    var orig = btn.textContent;
    navigator.clipboard.writeText(text).then(function () {
      btn.textContent = 'Copied!';
      toast('Copied to clipboard');
      setTimeout(function () { btn.textContent = orig; }, 1500);
    }).catch(function () {
      btn.textContent = 'Failed';
      setTimeout(function () { btn.textContent = orig; }, 1500);
    });
  }

  window.copyText = copyText;

  // ----------------------
  // Auth token helper (fallback jika cookie third-party diblok)
  // ----------------------
  function getUserToken() {
    return (localStorage.getItem('jg-user-token') || '').trim();
  }
  function setUserToken(t) {
    t = (t || '').trim();
    if (t) localStorage.setItem('jg-user-token', t);
    else localStorage.removeItem('jg-user-token');
  }
  function authHeaders(extra) {
    var h = extra ? Object.assign({}, extra) : {};
    var t = getUserToken();
    if (t) h['Authorization'] = 'Bearer ' + t;
    return h;
  }

  function normalizeApiBase(base) {
    return String(base || '').trim().replace(/\/$/, '');
  }

  function getPreferredApiBase() {
    try {
      var saved = normalizeApiBase(localStorage.getItem('jg-api-base') || '');
      if (saved) return saved;
    } catch (e) {}
    return normalizeApiBase(window.API_BASE || '');
  }

  function setPreferredApiBase(base) {
    var clean = normalizeApiBase(base);
    if (!clean) return;
    window.API_BASE = clean;
    try { localStorage.setItem('jg-api-base', clean); } catch (e) {}
  }

  function getApiBaseCandidates() {
    var bases = [];
    var primary = getPreferredApiBase();
    var sameOrigin = normalizeApiBase(window.location.origin || '');
    if (primary) bases.push(primary);
    if (sameOrigin && bases.indexOf(sameOrigin) === -1) bases.push(sameOrigin);
    return bases.filter(Boolean);
  }

  async function fetchApiWithFallback(path, options) {
    var bases = getApiBaseCandidates();
    var lastResponse = null;
    var lastBase = '';
    var lastError = null;

    for (var i = 0; i < bases.length; i++) {
      var base = bases[i];
      try {
        var res = await fetch(base + path, options);
        lastResponse = res;
        lastBase = base;
        if (res.status === 404 || res.status === 405) continue;
        setPreferredApiBase(base);
        return { response: res, base: base };
      } catch (err) {
        lastError = err;
      }
    }

    if (lastResponse) return { response: lastResponse, base: lastBase };
    throw lastError || new Error('Network request failed');
  }

  try {
    var initialApiBase = getPreferredApiBase();
    if (initialApiBase) window.API_BASE = initialApiBase;
  } catch (e) {}

  function getPostLoginRedirectPath() {
    try {
      var raw = new URLSearchParams(window.location.search || '').get('next');
      if (!raw) return '';
      raw = String(raw).trim();
      if (!raw) return '';
      if (/^javascript:/i.test(raw)) return '';
      if (/^https?:\/\//i.test(raw)) {
        var nextUrl = new URL(raw, window.location.origin);
        if (nextUrl.origin !== window.location.origin) return '';
        return nextUrl.pathname + nextUrl.search + nextUrl.hash;
      }
      if (raw.charAt(0) !== '/') raw = '/' + raw.replace(/^\/+/, '');
      return raw;
    } catch (e) {
      return '';
    }
  }

  function redirectAfterLoginIfNeeded() {
    var nextPath = getPostLoginRedirectPath();
    if (!nextPath) return false;
    window.location.href = nextPath;
    return true;
  }


  // API Key helper (stored in localStorage) — dipakai untuk header Execute
  function getApiKey() {
    return (localStorage.getItem('kzz-apikey') || '').trim();
  }
  function setApiKey(v) {
    v = (v || '').trim();
    if (v) localStorage.setItem('kzz-apikey', v);
    else localStorage.removeItem('kzz-apikey');
  }
  function renderApiKeyUI() {
    var input = document.getElementById('apiKeyInput');
    var hint = document.getElementById('apiKeyHint');
    if (!input) return;
    var k = getApiKey();
    input.value = k;
    // Jangan render result dari cache di sini (biar tidak error kalau belum ada data).
    // Result hanya akan tampil setelah user klik tombol "Cek".
    if (hint) hint.innerHTML = '';
  }

  // expose for auto-fill after login
  window.jgRenderApiKeyUI = renderApiKeyUI;

  // Wire API key buttons
  document.addEventListener('DOMContentLoaded', function () {
    var btnCheck = document.getElementById('btnCheckKey');
    var btnClear = document.getElementById('btnClearKey');
    var btnToggle = document.getElementById('btnToggleKey');
    var input = document.getElementById('apiKeyInput');

    renderApiKeyUI();

    async function checkKey() {
      if (!input) return;
      var key = (input.value || '').trim();
      if (!key) return toast('Masukkan API key dulu');

      var hint = document.getElementById('apiKeyHint');
      if (hint) hint.innerHTML = '<div class="muted">Mengecek…</div>';

      try {
        var r = await fetch((window.API_BASE||'') + '/api/dashboard/cekapikey?apikey=' + encodeURIComponent(key));
        var j = await r.json();

        if (!j || !j.status) {
          var msg = (j && j.message) ? String(j.message) : 'Gagal cek apikey';
          // Hindari double prefix "Error connecting to database"
          msg = msg.replace(/^Error connecting to database:\s*Error connecting to database:\s*/i, 'Error connecting to database: ');
          if (hint) hint.innerHTML = '<span style="color:#f87171">' + esc(msg) + '</span>';
          return;
        }

        // Normalize berbagai format response:
// 1) legacy: {status:true, data:{...}}
// 2) new: {status:true, apikey:{name,key,used,limit,remaining,expiresAt,daysRemaining,limitPerMinute}}
var a = (j && (j.data || j.apikey || (j.data && j.data.apikey))) || {};
// jika response punya "apikey" nested
if (a && a.apikey && typeof a.apikey === 'object') a = a.apikey;
        var used = Number(a.used || a.quota_used || 0);

// quota/limit bisa datang sebagai "quota", "quota_limit", atau "limit"
var quotaRaw = (a.quota !== undefined) ? a.quota
            : (a.quota_limit !== undefined) ? a.quota_limit
            : (a.limit !== undefined) ? a.limit
            : null;

var quota = (quotaRaw === null || quotaRaw === undefined || quotaRaw === '') ? null : Number(quotaRaw);

// remaining bisa datang langsung, atau dihitung
var remainingRaw = (a.remaining !== undefined) ? a.remaining
               : (a.quota_remaining !== undefined) ? a.quota_remaining
               : null;

var remaining = (remainingRaw === null || remainingRaw === undefined || remainingRaw === '') 
  ? (quota !== null ? Math.max(0, quota - used) : null)
  : Number(remainingRaw);

// enabled bisa datang sebagai enabled / status / valid
var enabled = (a.enabled !== undefined) ? !!a.enabled
           : (a.status !== undefined) ? (String(a.status).toLowerCase() !== 'disabled')
           : true;

// expired & tanggal expired
var expIso = a.expires_at || a.expiresAt || a.expired_at || a.expiredAt || null;
var expText = expIso ? (new Date(expIso)).toLocaleString() : '-';

// days remaining
var daysVal = (a.sisa_hari !== undefined) ? a.sisa_hari
           : (a.daysRemaining !== undefined) ? a.daysRemaining
           : null;
var days = (daysVal === null || daysVal === undefined) ? '-' : String(daysVal);

// expired boolean
var expired = (a.expired !== undefined) ? !!a.expired
           : (expIso ? (new Date(expIso).getTime() <= Date.now()) : false);

// name/label
var name = a.name || a.label || '-';

// apikey string (kadang field-nya 'apikey' atau 'key')
var apikeyStr = a.apikey || a.key || a.apiKey || a.api_key || key || '';
// tampilkan full kalau pendek, mask kalau panjang
var displayKey = String(apikeyStr);
if (displayKey.length > 14) {
  displayKey = displayKey.slice(0, 6) + '…' + displayKey.slice(-4);
}

        var badgeText = 'valid';
        var badgeClass = 'ok';
        if (!enabled) { badgeText = 'disabled'; badgeClass = 'warn'; }
        if (expired) { badgeText = 'expired'; badgeClass = 'warn'; }

        // persen bar
        var pct = 0;
        if (quota > 0) pct = Math.min(100, Math.max(0, (used / quota) * 100));
        var pctText = (quota !== null && quota > 0) ? (Math.round(pct) + '%') : '-';

        // kalau valid, auto pakai untuk Execute
        if (enabled && !expired) setApiKey(key);

        if (hint) {
          hint.innerHTML =
            '<div class="key-result">' +
              '<div class="kr-row">' +
                '<span class="kbadge ' + esc(badgeClass) + '">' + esc(badgeText) + '</span>' +
                '<span class="kr-title">' + esc(name) + '</span>' +
              '</div>' +

              '<div class="kr-barwrap">' +
                '<div class="kr-barhead">' +
                  '<div class="kr-barlabel">Pemakaian limit</div>' +
                  '<div class="kr-barmeta">' + esc(String(used)) + ' / ' + esc((quota !== null && quota > 0) ? String(quota) : '-') + ' • ' + esc(pctText) + '</div>' +
                '</div>' +
                '<div class="kr-bar"><span style="width:' + esc(String(pct)) + '%"></span></div>' +
                '<div class="kr-barfoot">' +
                  '<span>Terpakai: <b>' + esc(String(used)) + '</b></span>' +
                  '<span>Sisa: <b>' + esc((remaining !== null) ? String(remaining) : '-') + '</b></span>' +
                '</div>' +
              '</div>' +

              '<div class="kr-grid" style="margin-top:10px">' +
                '<div class="kr-item"><div class="kr-k">Key</div><div class="kr-v"><code>' + esc(displayKey) + '</code></div></div>' +
                '<div class="kr-item"><div class="kr-k">Expired</div><div class="kr-v"><code>' + esc(expText) + '</code></div></div>' +
                '<div class="kr-item"><div class="kr-k">Sisa hari</div><div class="kr-v"><code>' + esc(days) + '</code></div></div>' +
                '<div class="kr-item"><div class="kr-k">Status</div><div class="kr-v"><code>' + esc(enabled ? 'enabled' : 'disabled') + (expired ? ' • expired' : '') + '</code></div></div>' +
              '</div>' +
            '</div>';
        }
      } catch (e) {
        var msg2 = (e && e.message) ? String(e.message) : 'fetch failed';
        if (hint) hint.innerHTML = '<span style="color:#f87171">Gagal cek apikey: ' + esc(msg2) + '</span>';
      }
    }

    // expose for auto-run
    window.jgRunApiKeyCheck = checkKey;

    if (btnCheck && input) btnCheck.addEventListener('click', checkKey);
    if (btnClear) btnClear.addEventListener('click', function () {
      setApiKey('');
      if (input) input.value = '';
      renderApiKeyUI();
      toast('API key dihapus');
    });
    if (btnToggle && input) btnToggle.addEventListener('click', function () {
      input.type = input.type === 'password' ? 'text' : 'password';
    });
  });

  window.toggleCat = function (ci) {
    var body = document.getElementById('cb-' + ci);
    var chev = document.getElementById('cc-' + ci);
    if (!body) return;
    var open = body.classList.toggle('open');
    if (chev) chev.classList.toggle('open', open);
  };

 window.toggleEp = function (ci, ei) {
  var target = document.getElementById('eb-' + ci + '-' + ei);
  var targetChev = document.getElementById('ec-' + ci + '-' + ei);
  if (!target) return;

  var willOpen = !target.classList.contains('open');

  // ✅ tutup semua endpoint dalam category ini
  var allBodies = document.querySelectorAll('#cb-' + ci + ' .ep-body');
  var allChevs  = document.querySelectorAll('#cb-' + ci + ' .ep-chev');
  allBodies.forEach(function(b){ b.classList.remove('open'); });
  allChevs.forEach(function(c){ c.classList.remove('open'); });

  // ✅ buka target kalau sebelumnya belum open
  if (willOpen) {
    target.classList.add('open');
    if (targetChev) targetChev.classList.add('open');
  }
};

  window.clearRes = function (ci, ei) {
    var wrap = document.getElementById('rd-' + ci + '-' + ei);
    var btn = document.getElementById('clrbtn-' + ci + '-' + ei);
    if (wrap) {
      wrap.style.display = 'none';
      wrap.innerHTML = '';
    }
    if (btn) btn.style.display = 'none';
    stopDocRuntime(ci, ei, 0, true);
    var jsonBox = document.getElementById('docjson-' + ci + '-' + ei);
    var previewBox = document.getElementById('docpreview-' + ci + '-' + ei);
    if (jsonBox) { jsonBox.className = 'doc-json-panel is-empty'; jsonBox.innerHTML = 'Jalankan endpoint untuk melihat response JSON.'; }
    if (previewBox) previewBox.innerHTML = 'Jalankan endpoint untuk melihat hasil pratinjau.';
  };

  function getPreviewStrategy(endpoint) {
    var clean = String(endpoint || '').trim().toLowerCase();
    if (clean === '/api/downloader/instagram-story') return 'instagram-story';
    if (clean === '/api/downloader/instagram') return 'instagram';
    return 'default';
  }

  function getPreviewUnavailableHtml(groupId, title, message) {
    var safeGroup = esc(groupId || '');
    return '' +
      '<div class="doc-preview-empty">' +
        '<div class="doc-preview-empty__icon"><i class="fa-solid fa-code"></i></div>' +
        '<div class="doc-preview-empty__title">' + esc(title || 'Pratinjau Tidak Tersedia') + '</div>' +
        '<div class="doc-preview-empty__text">' + esc(message || 'Data hasil murni berupa teks atau struktur JSON. Silakan periksa tab JSON.') + '</div>' +
        '<button class="doc-preview-empty__action" type="button" data-doc-jump-json="' + safeGroup + '">LIHAT JSON</button>' +
      '</div>';
  }

  function extractPreviewFromJson(value) {
    var imageKeys = ['image','imageUrl','img','url','thumbnail','thumb','result','output','file','fileUrl','download','downloadUrl','src'];
    function looksLikeUrl(v) { return /^https?:\/\//i.test(String(v || '')); }
    function looksLikeImage(v) { return /\.(png|jpg|jpeg|gif|webp|svg)(\?|#|$)/i.test(String(v || '')); }
    function walk(node, depth) {
      if (depth > 4 || node == null) return null;
      if (typeof node === 'string') {
        return (looksLikeUrl(node) && looksLikeImage(node)) ? { type: 'image', src: node } : null;
      }
      if (Array.isArray(node)) {
        for (var i = 0; i < node.length; i++) {
          var found = walk(node[i], depth + 1);
          if (found) return found;
        }
        return null;
      }
      if (typeof node === 'object') {
        for (var k = 0; k < imageKeys.length; k++) {
          var key = imageKeys[k];
          if (node[key]) {
            var val = node[key];
            if (typeof val === 'string' && looksLikeUrl(val) && looksLikeImage(val)) return { type: 'image', src: val };
          }
        }
        var keys = Object.keys(node);
        for (var j = 0; j < keys.length; j++) {
          var nested = walk(node[keys[j]], depth + 1);
          if (nested) return nested;
        }
      }
      return null;
    }
    return walk(value, 0);
  }

  function extractFirstUrlFromJson(value) {
    function looksLikeUrl(v) { return /^https?:\/\//i.test(String(v || '')); }
    function walk(node, depth) {
      if (depth > 5 || node == null) return null;
      if (typeof node === 'string') return looksLikeUrl(node) ? node : null;
      if (Array.isArray(node)) {
        for (var i = 0; i < node.length; i++) {
          var fromArr = walk(node[i], depth + 1);
          if (fromArr) return fromArr;
        }
        return null;
      }
      if (typeof node === 'object') {
        var keys = Object.keys(node);
        for (var j = 0; j < keys.length; j++) {
          var fromObj = walk(node[keys[j]], depth + 1);
          if (fromObj) return fromObj;
        }
      }
      return null;
    }
    return walk(value, 0);
  }

  function renderPreviewValue(previewBox, value, label) {
    var shown = value == null ? '' : String(value);
    previewBox.innerHTML = '<div class="doc-preview-json"><div class="doc-preview-label">' + esc(label || 'Preview') + '</div><pre>' + esc(shown) + '</pre></div>';
  }

  function extractInstagramPreview(parsed, strategy) {
    if (!parsed || typeof parsed !== 'object') return null;

    if (strategy === 'instagram-story') {
      var storyItems = Array.isArray(parsed.result) ? parsed.result : (Array.isArray(parsed.data && parsed.data.result) ? parsed.data.result : []);
      for (var si = 0; si < storyItems.length; si++) {
        var storyItem = storyItems[si] || {};
        if (String(storyItem.type || '').toLowerCase() === 'image' && /^https?:\/\//i.test(String(storyItem.url || ''))) {
          return { type: 'image', src: storyItem.url };
        }
      }
      return null;
    }

    var root = parsed.result || parsed.data || parsed;
    var media = root && root.media ? root.media : {};
    var metadata = root && root.metadata ? root.metadata : {};
    var mediaType = String(metadata.type || '').toLowerCase();

    function firstImageFromSlide(slide) {
      if (!slide || !Array.isArray(slide.images) || !slide.images.length) return null;
      var first = slide.images[0] || {};
      return /^https?:\/\//i.test(String(first.url || '')) ? { type: 'image', src: first.url } : null;
    }

    if (mediaType === 'image') {
      if (Array.isArray(media.slides) && media.slides.length) {
        var singleImage = firstImageFromSlide(media.slides[0]);
        if (singleImage) return singleImage;
      }
      if (Array.isArray(media.thumbnails) && media.thumbnails.length && /^https?:\/\//i.test(String((media.thumbnails[0] || {}).url || ''))) {
        return { type: 'image', src: media.thumbnails[0].url };
      }
      return null;
    }

    if (mediaType === 'carousel' && Array.isArray(media.slides)) {
      for (var i = 0; i < media.slides.length; i++) {
        var slide = media.slides[i] || {};
        if (String(slide.type || '').toLowerCase() === 'image') {
          var foundImage = firstImageFromSlide(slide);
          if (foundImage) return foundImage;
        }
      }
    }

    return null;
  }

  function fetchPreviewUrlIntoBox(previewBox, url) {
    if (!previewBox || !url) return;
    previewBox.innerHTML = '<div class="doc-preview-placeholder">Memuat pratinjau dari URL...</div>';
    fetch(url, { method: 'GET' })
      .then(function (res) {
        if (!res.ok) throw new Error('Preview request failed');
        var type = (res.headers.get('content-type') || '').toLowerCase();
        if (type.indexOf('image/') !== -1) {
          return res.blob().then(function (blob) {
            var objUrl = URL.createObjectURL(blob);
            previewBox.innerHTML = '<div class="doc-preview-media"><img class="res-img" src="' + objUrl + '" alt="preview"></div>';
          });
        }
        if (type.indexOf('application/json') !== -1) {
          return res.text().then(function (txt) {
            var pretty = txt;
            try { pretty = JSON.stringify(JSON.parse(txt), null, 2); } catch (e) {}
            renderPreviewValue(previewBox, pretty, 'Preview URL');
          });
        }
        return res.text().then(function (txt) {
          renderPreviewValue(previewBox, txt, 'Preview URL');
        });
      })
      .catch(function () {
        previewBox.innerHTML = '<div class="doc-preview-json"><div class="doc-preview-label">Preview URL</div><div class="doc-preview-link"><a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">Buka hasil URL</a></div></div>';
      });
  }

  function syncDocPanels(ci, ei, mode, payload, endpoint) {
    var jsonBox = document.getElementById('docjson-' + ci + '-' + ei);
    var previewBox = document.getElementById('docpreview-' + ci + '-' + ei);
    var tabGroup = 'doc-' + ei;
    if (jsonBox) {
      jsonBox.className = 'doc-json-panel';
      if (mode === 'image') {
        jsonBox.innerHTML = '<div class="doc-placeholder">Response berupa image/binary. Lihat tab pratinjau untuk hasil visual.</div>';
      } else {
        jsonBox.innerHTML = '<pre class="res-code-content res-code-content--json">' + syntaxJSON(String(payload || '')) + '</pre>';
      }
    }
    if (!previewBox) return;
    if (mode === 'image') {
      previewBox.innerHTML = '<div class="doc-preview-media"><img class="res-img" src="' + payload + '" alt="preview"></div>';
      return;
    }
    var parsed = null;
    try { parsed = JSON.parse(String(payload || '{}')); } catch (e) {}
    var strategy = getPreviewStrategy(endpoint);
    if (strategy !== 'default') {
      var specialPreview = extractInstagramPreview(parsed, strategy);
      if (specialPreview && specialPreview.type === 'image') {
        previewBox.innerHTML = '<div class="doc-preview-media"><img class="res-img" src="' + esc(specialPreview.src) + '" alt="preview"></div>';
        return;
      }
      previewBox.innerHTML = getPreviewUnavailableHtml(tabGroup, 'Pratinjau Tidak Tersedia', 'Data hasil murni berupa teks atau struktur JSON. Silakan periksa tab JSON.');
      return;
    }
    var preview = parsed ? extractPreviewFromJson(parsed) : null;
    if (preview && preview.type === 'image') {
      previewBox.innerHTML = '<div class="doc-preview-media"><img class="res-img" src="' + esc(preview.src) + '" alt="preview"></div>';
      return;
    }
    var previewUrl = parsed ? extractFirstUrlFromJson(parsed) : null;
    if (previewUrl) {
      fetchPreviewUrlIntoBox(previewBox, previewUrl);
      return;
    }
    previewBox.innerHTML = getPreviewUnavailableHtml(tabGroup, 'Pratinjau Tidak Tersedia', 'Data hasil murni berupa teks atau struktur JSON. Silakan periksa tab JSON.');
  }


  var docRequestTimers = {};

  function getDocRuntimeKey(ci, ei) {
    return String(ci) + '-' + String(ei);
  }

  function setDocRuntimeState(ci, ei, ms, isRunning) {
    var el = document.getElementById('docRuntime-' + ci + '-' + ei);
    if (!el) return;
    var safeMs = Math.max(0, Math.round(Number(ms || 0)));
    el.style.display = 'inline-flex';
    el.classList.toggle('is-running', !!isRunning);
    el.innerHTML = '<i class="fa-solid ' + (isRunning ? 'fa-wave-square' : 'fa-stopwatch') + '"></i><span>' + (isRunning ? 'Processing' : 'Response') + ' • ' + safeMs + ' ms</span>';
  }

  function startDocRuntime(ci, ei) {
    stopDocRuntime(ci, ei, 0, true);
    var key = getDocRuntimeKey(ci, ei);
    var startedAt = (window.performance && performance.now) ? performance.now() : Date.now();
    setDocRuntimeState(ci, ei, 0, true);
    docRequestTimers[key] = {
      startedAt: startedAt,
      intervalId: setInterval(function(){
        var now = (window.performance && performance.now) ? performance.now() : Date.now();
        setDocRuntimeState(ci, ei, now - startedAt, true);
      }, 50)
    };
  }

  function stopDocRuntime(ci, ei, finalMs, hide) {
    var key = getDocRuntimeKey(ci, ei);
    var timer = docRequestTimers[key];
    if (timer && timer.intervalId) clearInterval(timer.intervalId);
    delete docRequestTimers[key];
    var el = document.getElementById('docRuntime-' + ci + '-' + ei);
    if (!el) return;
    if (hide) {
      el.style.display = 'none';
      el.classList.remove('is-running');
      el.innerHTML = '';
      return;
    }
    setDocRuntimeState(ci, ei, finalMs, false);
  }

  // Clear input fields (except apikey) + hide response
  window.clearFields = function (ci, ei) {
    var form = document.getElementById('frm-' + ci + '-' + ei);
    if (form) {
      Array.from(form.querySelectorAll('input')).forEach(function (inp) {
        var nm = (inp.getAttribute('name') || '').toLowerCase();
        if (nm === 'apikey') return;
        // clear to empty, user can type manual (or refresh to restore defaults)
        inp.value = '';
      });
    }
    window.clearRes(ci, ei);
  };

  function syntaxJSON(json) {
    return json
      .replace(/(\"(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*\"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g, function (match) {
        var cls = 'tk-jnum';
        if (/^"/.test(match)) {
          cls = /:$/.test(match) ? 'tk-jkey' : 'tk-jstr';
        } else if (/true|false/.test(match)) {
          cls = 'tk-jbool';
        } else if (/null/.test(match)) {
          cls = 'tk-jnull';
        }
        return '<span class="' + cls + '">' + esc(match) + '</span>';
      });
  }

  function isExclusiveFeature(item) {
    return !!(item && item.featureExclusive === true);
  }

  function getAuthFieldName(item) {
    return isExclusiveFeature(item) ? 'access_key' : 'apikey';
  }

  function getAuthFieldLabel(item) {
    return isExclusiveFeature(item) ? 'ACCESS KEY' : 'APIKEY';
  }

  function getAuthHintText(item) {
    return isExclusiveFeature(item)
      ? 'Fitur eksklusif. Wajib memakai access key dan setiap request akan memotong 1 saldo access key.'
      : 'Wajib. API key akan otomatis ditambahkan ke query request.';
  }

  function getAuthPlaceholder(item) {
    return isExclusiveFeature(item) ? 'Masukkan access key' : 'Masukkan API key';
  }

  function getSavedKeyOrPlaceholder(item) {
    if (isExclusiveFeature(item)) {
      var u = window.__JG_CURRENT_USER__ || {};
      return String(u.access_key_value || 'YOUR_ACCESS_KEY').trim();
    }
    return (localStorage.getItem('kzz-apikey') || 'YOUR_API_KEY').trim();
  }

  function findDocItemByEndpoint(endpoint) {
    var tags = window.__JG_DOCS_TAGS__ || {};
    var target = String(endpoint || '').trim();
    for (var cat in tags) {
      var items = Array.isArray(tags[cat]) ? tags[cat] : [];
      for (var i = 0; i < items.length; i++) {
        if (String(items[i] && items[i].endpoint || '').trim() === target) return items[i];
      }
    }
    return null;
  }

  function buildQueryString(params, authValue, item) {
    var parts = [];
    (params || []).forEach(function (p) {
      parts.push(p.name + '=' + (p.required ? 'VALUE' : 'opt'));
    });
    parts.push(getAuthFieldName(item) + '=' + encodeURIComponent(authValue || getSavedKeyOrPlaceholder(item)));
    return parts.length ? ('?' + parts.join('&')) : '';
  }

  function buildUrlForExamples(endpoint, params, authValue, item) {
    var base = window.location.origin;
    return base + endpoint + buildQueryString(params, authValue, item);
  }

  function buildCurlRaw(endpoint, params, method, authValue, item) {
    method = (method || 'GET').toUpperCase();
    var url = buildUrlForExamples(endpoint, params, authValue, item);
    return 'curl -X ' + method + ' "' + url + '"';
  }

  function buildJsRaw(endpoint, params, method, authValue, item) {
    method = (method || 'GET').toUpperCase();
    var url = buildUrlForExamples(endpoint, params, authValue, item);
    return [
      "// npm i node-fetch (Node < 18) / atau pakai fetch bawaan",
      "const url = '" + url.replace(/'/g, "\\'") + "';",
      "fetch(url, { method: '" + method + "' })",
      "  .then(r => r.json())",
      "  .then(console.log)",
      "  .catch(console.error);"
    ].join('\n');
  }

  function buildPythonRaw(endpoint, params, method, authValue, item) {
    method = (method || 'GET').toUpperCase();
    var base = window.location.origin + endpoint;
    var key = authValue || getSavedKeyOrPlaceholder(item);
    var dictLines = (params || []).map(function (p) {
      return "  '" + p.name + "': '" + (p.required ? 'VALUE' : 'opt') + "',";
    });
    dictLines.push("  '" + getAuthFieldName(item) + "': '" + key.replace(/'/g, "\\'") + "',");
    return [
      'import requests',
      "url = '" + base.replace(/'/g, "\\'") + "'",
      'params = {',
      dictLines.join('\n'),
      '}',
      'res = requests.request("' + method.toLowerCase() + '", url, params=params)',
      'print(res.status_code)',
      'print(res.text)'
    ].join('\n');
  }

  function buildPhpRaw(endpoint, params, method, authValue, item) {
    method = (method || 'GET').toUpperCase();
    var url = buildUrlForExamples(endpoint, params, authValue, item);
    return [
      '<?php',
      "$url = '" + url.replace(/'/g, "\\'") + "';",
      '$ch = curl_init($url);',
      'curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);',
      "curl_setopt($ch, CURLOPT_CUSTOMREQUEST, '" + method + "');",
      '$resp = curl_exec($ch);',
      '$err = curl_error($ch);',
      'curl_close($ch);',
      'if ($err) { echo $err; } else { echo $resp; }',
      '?>'
    ].join('\n');
  }

  function buildNodeAxiosRaw(endpoint, params, method, authValue, item) {
    method = (method || 'GET').toUpperCase();
    var url = buildUrlForExamples(endpoint, params, authValue, item);
    var m = method.toLowerCase();
    return [
      '// npm i axios',
      "const axios = require('axios');",
      "const url = '" + url.replace(/'/g, "\\'") + "';",
      'axios.' + m + '(url)',
      '  .then(r => console.log(r.data))',
      '  .catch(err => console.error(err.response?.data || err.message));'
    ].join('\n');
  }

  function buildSampleTabs(ci, ei, item) {
    var key = getSavedKeyOrPlaceholder(item);
    var samples = {
      CURL: { lang: 'bash', raw: buildCurlRaw(item.endpoint, item.params, item.method, key, item) },
      JS: { lang: 'javascript', raw: buildJsRaw(item.endpoint, item.params, item.method, key, item) },
      PYTHON: { lang: 'python', raw: buildPythonRaw(item.endpoint, item.params, item.method, key, item) },
      PHP: { lang: 'php', raw: buildPhpRaw(item.endpoint, item.params, item.method, key, item) },
      NODE: { lang: 'javascript', raw: buildNodeAxiosRaw(item.endpoint, item.params, item.method, key, item) },
    };

    var tabKeys = Object.keys(samples);
    var tabId = 'tabs-' + ci + '-' + ei;
    var contentId = 'tabc-' + ci + '-' + ei;

    // copy button id must be known before building tab buttons
    var copyId = 'codecopy-' + ci + '-' + ei;

    var tabsHtml = tabKeys.map(function (k, idx) {
      return '<button type="button" class="tab-btn' + (idx===0?' active':'') + '" data-tab="' + esc(k) + '" data-tid="' + tabId + '" data-content="' + contentId + '" data-copy="' + copyId + '">' + esc(k) + '</button>';
    }).join('');

    var firstKey = tabKeys[0];
    var first = samples[firstKey];
    // store samples on window for switching
    window.__samples = window.__samples || {};
    window.__samples[tabId] = samples;

    return (
      '<div class="curl-section">' +
        '<div class="section-label">Contoh kode</div>' +
        '<div class="code-box">' +
          '<div class="code-topbar">' +
            '<div class="code-dots"><div class="dot dot-r"></div><div class="dot dot-y"></div><div class="dot dot-g"></div></div>' +
            '<div class="code-tabs" id="' + tabId + '">' + tabsHtml + '</div>' +
            '<button class="copy-btn" id="' + copyId + '">Copy</button>' +
          '</div>' +
          '<div class="code-content" id="' + contentId + '">' + esc(first.raw) + '</div>' +
        '</div>' +
      '</div>'
    );
  }

  window.switchTab = function (tabId, tabName, contentId, copyId) {
    var box = document.getElementById(tabId);
    var content = document.getElementById(contentId);
    if (!box || !content) return;
    var samples = (window.__samples && window.__samples[tabId]) || {};
    var s = samples[tabName];
    if (!s) return;

    Array.from(box.querySelectorAll('.tab-btn')).forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-tab') === tabName);
    });

    content.textContent = s.raw;

    var cp = document.getElementById(copyId);
    if (cp) {
      cp.onclick = function () { copyText(s.raw, cp); };
    }
  };

  window.execReq = function (e, ci, ei, method, endpoint) {
    e.preventDefault();
    var form = document.getElementById('frm-' + ci + '-' + ei);
    var jsonPanel = document.getElementById('docjson-' + ci + '-' + ei);
    var previewPanel = document.getElementById('docpreview-' + ci + '-' + ei);
    if (!form || !jsonPanel || !previewPanel) return;

    var item = findDocItemByEndpoint(endpoint) || {};
    var authField = getAuthFieldName(item);
    var authLabel = getAuthFieldLabel(item);
    var fd = new FormData(form);
    var opts = { method: String(method || 'GET').toUpperCase() };
    var authFromForm = (fd.get(authField) || '').toString().trim();
    var authSaved = isExclusiveFeature(item)
      ? String((window.__JG_CURRENT_USER__ && window.__JG_CURRENT_USER__.access_key_value) || '').trim()
      : (localStorage.getItem('kzz-apikey') || '').trim();
    var authValue = authFromForm || authSaved;

    if (!authValue) {
      toast(authLabel + ' wajib diisi');
      return;
    }

    if (isExclusiveFeature(item)) {
      if (window.__JG_CURRENT_USER__) window.__JG_CURRENT_USER__.access_key_value = authValue;
      opts.headers = Object.assign({}, opts.headers || {}, { 'x-access-key': authValue });
    } else {
      localStorage.setItem('kzz-apikey', authValue);
      opts.headers = Object.assign({}, opts.headers || {}, { 'x-api-key': authValue });
    }

    var fullPath = endpoint;
    if (opts.method === 'GET') {
      var ps = new URLSearchParams();
      fd.forEach(function (value, key) {
        if (!value || key === 'apikey' || key === 'access_key') return;
        ps.append(key, value);
      });
      var qs = ps.toString();
      if (qs) fullPath += (fullPath.includes('?') ? '&' : '?') + qs;
      fullPath += (fullPath.includes('?') ? '&' : '?') + authField + '=' + encodeURIComponent(authValue);
    } else {
      var obj = {};
      fd.forEach(function (value, key) {
        if (key === 'apikey' || key === 'access_key' || value == null || value === '') return;
        obj[key] = value;
      });
      opts.headers['Content-Type'] = 'application/json';
      fullPath += (fullPath.includes('?') ? '&' : '?') + authField + '=' + encodeURIComponent(authValue);
      opts.body = JSON.stringify(obj);
    }

    var requestUrl = window.location.origin + fullPath;
    var startedAt = (window.performance && performance.now) ? performance.now() : Date.now();
    startDocRuntime(ci, ei);
    jsonPanel.className = 'doc-json-panel';
    jsonPanel.innerHTML = '<div class="doc-run-meta"><div><span class="doc-run-label">Request URL</span><code>' + esc(requestUrl) + '</code></div><button class="copy-btn" type="button" id="cpurl-' + ci + '-' + ei + '">Copy</button></div><div class="res-code-content"><div class="res-loader"><span class="spin-ring"></span>Processing...</div></div>';
    previewPanel.innerHTML = '<div class="doc-preview-placeholder">Menunggu hasil pratinjau...</div>';

    var cpUrl = document.getElementById('cpurl-' + ci + '-' + ei);
    if (cpUrl) cpUrl.onclick = function () { copyText(requestUrl, cpUrl); };

    fetch(fullPath, opts).then(function (r) {
      var ct = String(r.headers.get('content-type') || '').toLowerCase();
      if (ct.indexOf('image/') === 0) {
        return r.blob().then(function (b) {
          var blobUrl = URL.createObjectURL(b);
          syncDocPanels(ci, ei, 'image', blobUrl, endpoint);
          var doneMs = ((window.performance && performance.now) ? performance.now() : Date.now()) - startedAt;
          stopDocRuntime(ci, ei, doneMs, false);
        });
      }
      return r.text().then(function (t) {
        var pretty = t;
        try { pretty = JSON.stringify(JSON.parse(t), null, 2); } catch (err) {}
        syncDocPanels(ci, ei, 'json', pretty, endpoint);
        var doneMs = ((window.performance && performance.now) ? performance.now() : Date.now()) - startedAt;
        stopDocRuntime(ci, ei, doneMs, false);
      });
    }).catch(function (err) {
      var msg = String(err || 'Request gagal');
      var doneMs = ((window.performance && performance.now) ? performance.now() : Date.now()) - startedAt;
      stopDocRuntime(ci, ei, doneMs, false);
      jsonPanel.className = 'doc-json-panel';
      jsonPanel.innerHTML = '<div class="res-code-content" style="color:#f87171">' + esc(msg) + '</div>';
      previewPanel.innerHTML = '<div class="doc-preview-placeholder">Request gagal dijalankan.</div>';
    });
  };

// fungsi tab :
  function bindCodeTabs(root) {
  root = root || document;

  Array.from(root.querySelectorAll('.tab-btn')).forEach(function (btn) {
    if (btn.__tabBound) return;
    btn.__tabBound = true;

    btn.addEventListener('click', function () {
      var tabId = btn.getAttribute('data-tid');
      var tabName = btn.getAttribute('data-tab');
      var contentId = btn.getAttribute('data-content');
      var copyId = btn.getAttribute('data-copy');
      window.switchTab(tabId, tabName, contentId, copyId);
    });
  });

  Array.from(root.querySelectorAll('.code-tabs')).forEach(function (box) {
    if (box.__tabInit) return;
    box.__tabInit = true;

    var first = box.querySelector('.tab-btn.active') || box.querySelector('.tab-btn');
    if (first) first.click();
  });
}
  // ----------------------
  // Auth gate for Docs (Google Login)
  // ----------------------
  window.handleCredentialResponse = async function (response) {
    var errEl = document.getElementById('loginError') || document.getElementById('authError');
    if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }

    try {
      var res = await fetch((window.API_BASE||'') + '/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ credential: response.credential })
      });
      var data = await res.json();
      if (!data || !data.status) {
        if (errEl) { errEl.style.display = 'block'; errEl.textContent = (data && data.message) ? data.message : 'Login gagal'; }
        return;
      }

      // Persist user token (fallback kalau cookie third-party diblok)
      if (data && data.token) setUserToken(data.token);

      // Auto-fill per-user API key
      if (data && data.apiKey) {
        try { localStorage.setItem('kzz-apikey', String(data.apiKey)); } catch (e) {}
      }

      // New docs UI
      var authRoot = document.getElementById('authRoot');
      var appRoot = document.getElementById('appRoot');
      if (authRoot && appRoot) {
        authRoot.style.display = 'none';
        if (data && data.requiresUsername) {
          appRoot.style.display = 'none';
          if (window.__jgOpenUsernameModal) {
            window.__jgOpenUsernameModal((data.user && data.user.username) ? data.user.username : '');
          }
          return;
        }
        appRoot.style.display = 'block';
        if (window.__jgBindAuthUi) window.__jgBindAuthUi();
        if (redirectAfterLoginIfNeeded()) return;
        await loadApisAuthed();
        return;
      }

      // Legacy docs UI
      var gate = document.getElementById('loginGate');
      if (gate) gate.style.display = 'none';
      if (redirectAfterLoginIfNeeded()) return;

      var btn = document.getElementById('btnLogout');
      if (btn) {
        btn.style.display = 'block';
        if (!btn.__jgBound) {
          btn.__jgBound = true;
          btn.addEventListener('click', async function () {
            try { await fetch((window.API_BASE||'') + '/auth/logout', { method: 'POST', credentials: 'include', headers: authHeaders() }); } catch (e) {}
            setUserToken('');
            location.reload();
          });
        }
      }

      await loadApisAuthed();
    } catch (e) {
      if (errEl) { errEl.style.display = 'block'; errEl.textContent = String(e && e.message ? e.message : e); }
    }
  };

  async function checkLogin() {
    try {
      var res = await fetch((window.API_BASE||'') + '/auth/me', { credentials: 'include', headers: authHeaders() });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) setUserToken('');
        return false;
      }
      var data = await res.json();
      if (!(data && data.status)) {
        setUserToken('');
        return false;
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  async function initAuthGate() {
    // New Docs UI detection
    var authRoot = document.getElementById('authRoot');
    var appRoot = document.getElementById('appRoot');
    var isNewDocs = !!(authRoot && appRoot);

    // Always init Google button if present
    var onload = document.getElementById('g_id_onload');
    if (onload) {
      var cid = (window.GOOGLE_CLIENT_ID || '').trim();

      if (!cid || cid.includes('__ISI_CLIENT_ID')) {
        console.error('GOOGLE_CLIENT_ID belum benar. Pastikan /config.js sudah terupdate dan dibaca sebelum script.js');
        if (isNewDocs) {
          if (authRoot) authRoot.style.display = 'flex';
          var errX0 = document.getElementById('authError');
          if (errX0) { errX0.style.display = 'block'; errX0.textContent = 'Config Google Client ID belum kebaca. Cek /config.js'; }
        } else {
          var gate0 = document.getElementById('loginGate');
          var err0 = document.getElementById('loginError');
          if (gate0) gate0.style.display = 'block';
          if (err0) err0.textContent = 'Config Google Client ID belum kebaca. Cek /config.js dan pastikan buka /docs';
        }
      } else {
        onload.setAttribute('data-client_id', cid);

        function waitGsiReady(timeoutMs) {
          timeoutMs = timeoutMs || 6000;
          return new Promise(function (resolve, reject) {
            var start = Date.now();
            (function tick() {
              if (window.google && google.accounts && google.accounts.id) return resolve();
              if (Date.now() - start > timeoutMs) return reject(new Error('GSI library not ready'));
              setTimeout(tick, 50);
            })();
          });
        }

        (async function renderGoogleButton() {
          try {
            await waitGsiReady(8000);
            google.accounts.id.initialize({
              client_id: cid,
              callback: window.handleCredentialResponse,
              auto_select: false,
              cancel_on_tap_outside: true
            });

            var btnHost = document.querySelector('.g_id_signin');
            if (btnHost) {
              google.accounts.id.renderButton(btnHost, {
                type: 'standard',
                shape: 'pill',
                theme: 'outline',
                text: 'signin_with',
                size: 'large'
              });
            }
          } catch (e) {
            console.error('Failed to init Google Sign-In:', e);
            if (isNewDocs) {
              if (authRoot) authRoot.style.display = 'flex';
              var errX = document.getElementById('authError');
              if (errX) { errX.style.display = 'block'; errX.textContent = 'Gagal memuat tombol Google Login. Coba refresh atau nonaktifkan adblock.'; }
            } else {
              var gateX = document.getElementById('loginGate');
              var errX2 = document.getElementById('loginError');
              if (gateX) gateX.style.display = 'block';
              if (errX2) errX2.textContent = 'Gagal memuat tombol Google Login. Coba refresh atau nonaktifkan adblock.';
            }
          }
        })();
      }
    }

    // Handle reset password deep link (#reset?token=...)
    if (isNewDocs) {
      try {
        var h = String(location.hash || '');
        if (h.startsWith('#reset')) {
          if (authRoot) authRoot.style.display = 'none';
          if (appRoot) appRoot.style.display = 'block';
          if (window.__jgDocsRenderReset) window.__jgDocsRenderReset();
          return;
        }
      } catch(e) {}
    }

    var ok = await checkLogin();

    // New docs UI flow
    if (isNewDocs) {
      if (!ok) {
        if (authRoot) authRoot.style.display = 'flex';
        if (appRoot) appRoot.style.display = 'none';
        if (window.__jgBindAuthUi) window.__jgBindAuthUi();
        return;
      }
      if (authRoot) authRoot.style.display = 'none';
      if (appRoot) appRoot.style.display = 'block';
      if (window.__jgBindAuthUi) window.__jgBindAuthUi();
      await loadApisAuthed();
      return;
    }

    // Legacy docs UI flow
    var gate = document.getElementById('loginGate');
    var btn = document.getElementById('btnLogout');

    if (!ok) {
      if (gate) gate.style.display = 'block';
      if (btn) btn.style.display = 'none';
      return;
    }

    if (gate) gate.style.display = 'none';
    if (btn) btn.style.display = 'block';

    await loadApisAuthed();

    if (btn) {
      btn.addEventListener('click', async function () {
        try {
          await fetch((window.API_BASE||'') + '/auth/logout', { method: 'POST', credentials: 'include', headers: authHeaders() });
        } catch (e) {}
        setUserToken('');
        location.reload();
      });
    }
  }


  async function loadApisAuthed() {

    // New Docs UI rendering
    if (document.getElementById('catGrid')) {
      if (window.__jgLoadNewDocs) return await window.__jgLoadNewDocs();
    }
    var list = document.getElementById('apiList');
    try {
      var res = await fetch((window.API_BASE||'') + '/api/docs-config', { credentials: 'include', headers: authHeaders() });
      var cfg = await res.json();
      var s = cfg.settings || {};
      var tags = cfg.tags || {};

      if (s.apiName) {
        document.getElementById('api-name').textContent = s.apiName;
        document.getElementById('hero-name').textContent = s.apiName;
        document.title = s.apiName;
      }
      if (s.description) document.getElementById('hero-desc').textContent = s.description;
      if (s.github) document.getElementById('link-github').href = s.github;
      if (s.youtube) document.getElementById('link-youtube').href = s.youtube;
      if (s.whatsapp) document.getElementById('link-whatsapp').href = s.whatsapp;

      var html = '';
      var ci = 0;

      for (var catName in tags) {
        var routes = tags[catName];
        var catIcon = 'fa-folder';

        html += '<div class="cat-group" data-category="' + esc(catName) + '" data-ci="' + ci + '">' +
          '<div class="cat-card">' +
            '<button class="cat-btn" onclick="toggleCat(' + ci + ')">' +
              '<div class="cat-btn-left">' +
                '<div class="cat-icon"><i class="fa ' + catIcon + '"></i></div>' +
                '<span class="cat-name">' + esc(catName) + '</span>' +
                '<span class="cat-count">' + routes.length + '</span>' +
              '</div>' +
              '<i class="fa fa-chevron-down cat-chev" id="cc-' + ci + '"></i>' +
            '</button>' +
            '<div class="cat-body" id="cb-' + ci + '">';

        routes.forEach(function (item, ei) {
          var fields = '' +
            '<div class="field">' +
              '<div class="flabel">APIKEY<span class="req">*</span></div>' +
              '<input class="fi apiKeyField" type="password" name="apikey" placeholder="Masukkan API key" required>' +
              '<div class="fhint">Wajib. Dipakai untuk request URL seperti <code>&amp;apikey=KEY</code>.</div>' +
            '</div>';

          if (item.params && item.params.length) {
            item.params.forEach(function (param) {
              fields += '<div class="field">' +
                '<div class="flabel">' + esc(param.name.toUpperCase()) + (param.required ? '<span class="req">*</span>' : '') + '</div>' +
                '<input class="fi" type="text" name="' + esc(param.name) + '" placeholder="' + esc(param.description || '') + '"' + (param.required ? ' required' : '') + '>' +
                (param.description ? '<div class="fhint">' + esc(param.description) + '</div>' : '') +
              '</div>';
            });
          }

          var samplesHtml = buildSampleTabs(ci, ei, item);

          html += '<div class="ep-item" data-path="' + esc(item.endpoint) + '" data-name="' + esc(item.name) + '">' +
            '<button class="ep-btn" onclick="toggleEp(' + ci + ',' + ei + ')">' +
              '<div class="ep-btn-left">' +
                '<span class="mbadge m' + esc(item.method || 'GET') + '">' + esc(item.method || 'GET') + '</span>' +
                '<div class="ep-info">' +
                  '<span class="ep-path">' + esc(item.endpoint) + '</span>' +
                  '<span class="ep-sub">' + esc(item.name) + '</span>' +
                '</div>' +
              '</div>' +
              '<i class="fa fa-chevron-down ep-chev" id="ec-' + ci + '-' + ei + '"></i>' +
            '</button>' +
            '<div class="ep-body" id="eb-' + ci + '-' + ei + '">' +
              (item.description ? '<p class="ep-desc">' + esc(item.description) + '</p>' : '') +
              '<div class="try-panel">' +
                '<div class="try-head"><i class="fa fa-terminal"></i>Try it out</div>' +
                '<form id="frm-' + ci + '-' + ei + '" onsubmit="execReq(event,' + ci + ',' + ei + ',\'' + esc(item.method || 'GET') + '\',\'' + esc(item.endpoint) + '\')">' +
                  fields +
                  '<div class="form-acts">' +
                    '<button class="btn-exec" type="submit">Execute</button>' +
                    '<button class="btn-clr" type="button" id="clrbtn-' + ci + '-' + ei + '" style="display:none" onclick="clearRes(' + ci + ',' + ei + ')">Clear</button>' +
                  '</div>' +
                '</form>' +
              '</div>' +
              '' + samplesHtml +
              '<div class="res-wrap" id="rd-' + ci + '-' + ei + '" style="display:none"></div>' +
            '</div>' +
          '</div>';
        });

        html += '</div></div></div>';
        ci++;
      }

      list.innerHTML = html;
bindCodeTabs(list);
      // fill apiKey inputs from saved key
      var savedKey = (localStorage.getItem('kzz-apikey') || '').trim();
      document.querySelectorAll('.apiKeyField').forEach(function(inp){
        if (!inp.value && savedKey) inp.value = savedKey;
      });

      // wire tab buttons
      document.querySelectorAll('.tab-btn').forEach(function(btn){
        btn.addEventListener('click', function(){
          var tabId = btn.getAttribute('data-tid');
          var tabName = btn.getAttribute('data-tab');
          var contentId = btn.getAttribute('data-content');
          var copyId = btn.getAttribute('data-copy');
          window.switchTab(tabId, tabName, contentId, copyId);
        });
      });

      // init copy for first tabs
      document.querySelectorAll('.code-tabs').forEach(function(box){
        var first = box.querySelector('.tab-btn.active') || box.querySelector('.tab-btn');
        if (first) first.click();
      });


    } catch (err) {
      list.innerHTML = '<div style="padding:24px;text-align:center;color:#f87171;font-size:13px">Failed to load API data.</div>';
    }
  }


  // ----------------------
  // New Docs UI + Auth UI bindings (docs.html redesign)
  // ----------------------
  (function setupNewDocsUi() {
    var authRoot = document.getElementById('authRoot');
    var appRoot = document.getElementById('appRoot');
    if (!authRoot || !appRoot) return;

    function showErr(id, msg) {
      var el = document.getElementById(id);
      if (!el) return;
      el.style.display = msg ? 'block' : 'none';
      el.textContent = msg || '';
    }

    function toggleEye(btnId, inputId) {
      var btn = document.getElementById(btnId);
      var inp = document.getElementById(inputId);
      if (!btn || !inp) return;
      btn.addEventListener('click', function () {
        var isPw = inp.getAttribute('type') === 'password';
        inp.setAttribute('type', isPw ? 'text' : 'password');
        btn.innerHTML = isPw ? '<i class="fa-regular fa-eye-slash"></i>' : '<i class="fa-regular fa-eye"></i>';
      });
    }

    var __lastFocus = {};

    function syncModalBodyLock() {
      var anyOpen = Array.from(document.querySelectorAll('.modal[aria-hidden="false"]')).length > 0;
      document.body.classList.toggle('modal-open', anyOpen);
    }

    function openModal(id) {
      var m = document.getElementById(id);
      if (!m) return;
      __lastFocus[id] = document.activeElement;
      m.setAttribute('aria-hidden', 'false');
      syncModalBodyLock();
      // focus first input for accessibility
      setTimeout(function(){
        var first = m.querySelector('input,button,select,textarea');
        if (first && first.focus) first.focus();
      }, 0);
    }

    function closeModal(id) {
      var m = document.getElementById(id);
      if (!m) return;
      // if focus is inside the modal, blur before hiding
      try {
        if (m.contains(document.activeElement)) document.activeElement.blur();
      } catch (e) {}
      m.setAttribute('aria-hidden', 'true');
      syncModalBodyLock();
      // restore focus
      var lf = __lastFocus[id];
      if (lf && lf.focus) setTimeout(function(){ lf.focus(); }, 0);
    }


    function formatPanelDate(iso) {
      if (!iso) return '-';
      try {
        return new Date(iso).toLocaleString('id-ID', {
          year: 'numeric',
          month: 'short',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit'
        }).replace(/\./g, ':');
      } catch (e) {
        return String(iso);
      }
    }

    function getNoticeToneClass(label) {
      var input = String(label || '').trim().toLowerCase();
      if (!input) return 'tag-tone-1';
      if (/(disable|disabled|urgent|darurat|error|down|gangguan)/.test(input)) return 'tag-tone-5';
      if (/(maintenance|pemeliharaan|perbaikan)/.test(input)) return 'tag-tone-3';
      if (/(new|baru|endpoint|release|launch)/.test(input)) return 'tag-tone-4';
      if (/(update|upgrade|improve|improvement|patch)/.test(input)) return 'tag-tone-2';
      if (/(announcement|pengumuman|notice|info|informasi)/.test(input)) return 'tag-tone-1';
      var sum = 0;
      for (var i = 0; i < input.length; i += 1) sum += input.charCodeAt(i);
      return 'tag-tone-' + ((sum % 8) + 1);
    }

    function renderUserChangelog(items) {
      var host = document.getElementById('changelogUserList');
      if (!host) return;
      if (!items || !items.length) {
        host.innerHTML = '<div class="no-results" style="display:block"><p>Belum ada changelog terbaru.</p></div>';
        return;
      }
      host.innerHTML = items.map(function(item){
        var label = esc(item.label || 'Update');
        var title = esc(item.title || item.label || 'Changelog');
        var content = esc(item.content || '-');
        var createdAt = formatPanelDate(item.createdAt);
        var tone = getNoticeToneClass(item.label || 'Update');
        return '' +
          '<article class="changelog-card">' +
            '<div class="changelog-card-head">' +
              '<div>' +
                '<div class="changelog-card-meta"><span class="changelog-tag ' + tone + '">' + label + '</span><span>' + esc(createdAt) + '</span></div>' +
                '<h3 class="changelog-card-title">' + title + '</h3>' +
              '</div>' +
            '</div>' +
            '<div class="changelog-card-content">' + content + '</div>' +
          '</article>';
      }).join('');
    }

    async function loadUserChangelog() {
      try {
        var res = await fetch((window.API_BASE||'') + '/api/notices/changelog', { credentials:'include', headers: authHeaders() });
        var data = await res.json().catch(function(){ return null; });
        if (!res.ok || !data || data.status === false) {
          throw new Error((data && data.message) ? data.message : 'Gagal memuat changelog');
        }
        window.__JG_CHANGELOG_CACHE__ = data.changelogs || [];
        renderUserChangelog(window.__JG_CHANGELOG_CACHE__);
      } catch (e) {
        renderUserChangelog([]);
      }
    }

    function bindLoginAnnouncementModal() {
      if (window.__jgAnnouncementModalBound) return;
      window.__jgAnnouncementModalBound = true;
      var closeBtn = document.getElementById('closeLoginAnnouncement');
      var card = document.getElementById('loginAnnouncementCard');
      var overlay = document.getElementById('loginAnnouncementModal');

      function stopAutoClose() {
        if (window.__jgAnnouncementAutoCloseStopped) return;
        window.__jgAnnouncementAutoCloseStopped = true;
        if (window.__jgAnnouncementTimer) { try { clearTimeout(window.__jgAnnouncementTimer); } catch (e) {} }
        if (window.__jgAnnouncementCountdownTimer) { try { clearInterval(window.__jgAnnouncementCountdownTimer); } catch (e) {} }
        window.__jgAnnouncementTimer = null;
        window.__jgAnnouncementCountdownTimer = null;
        var note = document.getElementById('loginAnnouncementCountdown');
        if (note) note.textContent = 'Auto close dimatikan karena ada interaksi di popup.';
      }

      window.__jgStopAnnouncementAutoClose = stopAutoClose;
      window.__jgCloseAnnouncementPopup = function() {
        if (window.__jgAnnouncementTimer) { try { clearTimeout(window.__jgAnnouncementTimer); } catch (e) {} }
        if (window.__jgAnnouncementCountdownTimer) { try { clearInterval(window.__jgAnnouncementCountdownTimer); } catch (e) {} }
        window.__jgAnnouncementTimer = null;
        window.__jgAnnouncementCountdownTimer = null;
        window.__jgAnnouncementAutoCloseStopped = false;
        closeModal('loginAnnouncementModal');
      };

      if (closeBtn) closeBtn.addEventListener('click', function(){ window.__jgCloseAnnouncementPopup(); });
      if (overlay) {
        overlay.addEventListener('click', function(ev){
          if (ev.target === overlay) window.__jgCloseAnnouncementPopup();
        });
      }
      [card, document.getElementById('loginAnnouncementList')].forEach(function(node){
        if (!node) return;
        ['wheel', 'scroll', 'touchstart', 'touchmove', 'mousedown', 'keydown'].forEach(function(evt){
          node.addEventListener(evt, stopAutoClose, { passive: true });
        });
      });
    }

    function renderLoginAnnouncementPopup(payload) {
      bindLoginAnnouncementModal();
      var sub = document.getElementById('loginAnnouncementSub');
      var list = document.getElementById('loginAnnouncementList');
      var note = document.getElementById('loginAnnouncementCountdown');
      var items = Array.isArray(payload && payload.announcements) ? payload.announcements : [];
      if (sub) sub.textContent = items.length ? ('Menampilkan ' + items.length + ' pengumuman terbaru dari admin.') : 'Belum ada pengumuman terbaru.';
      if (!list) return;
      if (!items.length) {
        list.innerHTML = '<div class="login-announcement-empty">Belum ada pengumuman terbaru.</div>';
        return;
      }
      list.innerHTML = items.map(function(item){
        var tone = getNoticeToneClass(item.label || 'Pengumuman');
        return '' +
          '<article class="login-announcement-item">' +
            '<div class="login-announcement-item-meta"><span class="changelog-tag ' + tone + '">' + esc(item.label || 'Pengumuman') + '</span><span>' + esc(formatPanelDate(item.createdAt)) + '</span></div>' +
            '<h3 class="login-announcement-item-title">' + esc(item.title || 'Pengumuman') + '</h3>' +
            '<div class="login-announcement-item-content">' + esc(item.content || '-') + '</div>' +
          '</article>';
      }).join('');
      if (note) note.textContent = 'Popup akan menutup otomatis dalam 30 detik jika tidak ada interaksi.';
    }



    function setProfileRedeemMessage(text, kind) {
      var box = document.getElementById('pRedeemMsg');
      if (!box) return;
      if (!text) {
        box.className = 'profile-redeem-quick-msg';
        box.textContent = '';
        return;
      }
      box.className = 'profile-redeem-quick-msg show ' + (kind === 'err' ? 'err' : 'ok');
      box.textContent = text;
    }

    function resetProfileRedeemPreview() {
      var input = document.getElementById('pRedeemCodeInput');
      if (input) input.value = '';
      var percent = document.getElementById('pRedeemPercent'); if (percent) percent.textContent = '-';
      var applies = document.getElementById('pRedeemAppliesTo'); if (applies) applies.textContent = '-';
      var expires = document.getElementById('pRedeemExpires'); if (expires) expires.textContent = '-';
      setProfileRedeemMessage('', 'ok');
    }

    async function checkProfileRedeemCode() {
      var input = document.getElementById('pRedeemCodeInput');
      var target = document.getElementById('pRedeemTarget');
      var btn = document.getElementById('pRedeemApplyBtn');
      var code = input ? String(input.value || '').trim() : '';
      if (!code) {
        setProfileRedeemMessage('Masukkan kode redeem terlebih dahulu.', 'err');
        return;
      }
      if (btn) btn.disabled = true;
      try {
        var res = await fetch((window.API_BASE||'') + '/api/redeem-codes/preview', {
          method: 'POST',
          credentials: 'include',
          headers: Object.assign({ 'Content-Type':'application/json' }, authHeaders()),
          body: JSON.stringify({ code: code, target: target ? target.value : 'plan' })
        });
        var json = await res.json().catch(function(){ return null; });
        if (!res.ok || !json || json.status === false) throw new Error((json && json.message) ? json.message : 'Kode redeem tidak valid');
        var redeem = json.redeem || {};
        var percent = document.getElementById('pRedeemPercent'); if (percent) percent.textContent = String(redeem.percentOff || 0) + '%';
        var applies = document.getElementById('pRedeemAppliesTo');
        if (applies) {
          applies.textContent = redeem.appliesTo === 'plan' ? 'Limit / Plan' : (redeem.appliesTo === 'access_key' ? 'Access Key' : 'Semua pembelian');
        }
        var expires = document.getElementById('pRedeemExpires'); if (expires) expires.textContent = redeem.expiresLabel || 'Tanpa batas waktu';
        setProfileRedeemMessage('Kode redeem valid. Potongan harga akan diterapkan saat checkout sesuai target promo.', 'ok');
      } catch (e) {
        setProfileRedeemMessage(e.message || 'Kode redeem tidak bisa dipakai.', 'err');
      } finally {
        if (btn) btn.disabled = false;
      }
    }

    function bindProfileRedeemQuickCheck() {
      var applyBtn = document.getElementById('pRedeemApplyBtn');
      var resetBtn = document.getElementById('pRedeemResetBtn');
      var input = document.getElementById('pRedeemCodeInput');
      if (applyBtn && !applyBtn.__jgBound) {
        applyBtn.__jgBound = true;
        applyBtn.addEventListener('click', checkProfileRedeemCode);
      }
      if (resetBtn && !resetBtn.__jgBound) {
        resetBtn.__jgBound = true;
        resetBtn.addEventListener('click', resetProfileRedeemPreview);
      }
      if (input && !input.__jgBound) {
        input.__jgBound = true;
        input.addEventListener('keydown', function(ev){
          if (ev.key === 'Enter') {
            ev.preventDefault();
            checkProfileRedeemCode();
          }
        });
      }
    }

    async function maybeShowLoginAnnouncementPopup() {
      if (window.__jgAnnouncementPopupShown) return;
      window.__jgAnnouncementPopupShown = true;
      try {
        var res = await fetch((window.API_BASE||'') + '/api/notices/popup', { credentials:'include', headers: authHeaders() });
        var data = await res.json().catch(function(){ return null; });
        if (!res.ok || !data || data.status === false) return;
        if (!data.settings || data.settings.enabled === false) return;
        if (!Array.isArray(data.announcements) || !data.announcements.length) return;

        renderLoginAnnouncementPopup(data);
        openModal('loginAnnouncementModal');
        window.__jgAnnouncementAutoCloseStopped = false;
        var remaining = 30;
        var note = document.getElementById('loginAnnouncementCountdown');
        if (window.__jgAnnouncementTimer) { try { clearTimeout(window.__jgAnnouncementTimer); } catch (e) {} }
        if (window.__jgAnnouncementCountdownTimer) { try { clearInterval(window.__jgAnnouncementCountdownTimer); } catch (e) {} }
        window.__jgAnnouncementTimer = setTimeout(function(){
          if (!window.__jgAnnouncementAutoCloseStopped && window.__jgCloseAnnouncementPopup) {
            window.__jgCloseAnnouncementPopup();
          }
        }, 30000);
        window.__jgAnnouncementCountdownTimer = setInterval(function(){
          if (window.__jgAnnouncementAutoCloseStopped) {
            try { clearInterval(window.__jgAnnouncementCountdownTimer); } catch (e) {}
            window.__jgAnnouncementCountdownTimer = null;
            return;
          }
          remaining -= 1;
          if (note) note.textContent = 'Popup akan menutup otomatis dalam ' + Math.max(0, remaining) + ' detik jika tidak ada interaksi.';
          if (remaining <= 0) {
            try { clearInterval(window.__jgAnnouncementCountdownTimer); } catch (e) {}
            window.__jgAnnouncementCountdownTimer = null;
          }
        }, 1000);
      } catch (e) {
        // ignore popup failure
      }
    }

    // eye toggles
    toggleEye('loginEye', 'loginPassword');
    toggleEye('signupEye', 'signupPassword');
    toggleEye('resetEye', 'resetPassword');
    toggleEye('resetEye2', 'resetPassword2');

    // modal buttons
    var openSignup = document.getElementById('openSignup');
    if (openSignup) openSignup.addEventListener('click', function(){ showErr('signupError',''); openModal('signupModal'); });

    var openForgot = document.getElementById('openForgot');
    if (openForgot) openForgot.addEventListener('click', function(){ showErr('forgotError',''); openModal('forgotModal'); });

    var closeSignup = document.getElementById('closeSignup');
    if (closeSignup) closeSignup.addEventListener('click', function(){ closeModal('signupModal'); });

    var closeOtp = document.getElementById('closeOtp');
    if (closeOtp) closeOtp.addEventListener('click', function(){ closeModal('otpModal'); });

    var closeForgot = document.getElementById('closeForgot');
    if (closeForgot) closeForgot.addEventListener('click', function(){ closeModal('forgotModal'); });

    // click outside modal to close
    ['signupModal','otpModal','forgotModal','reportModal'].forEach(function(mid){
      var m = document.getElementById(mid);
      if (!m) return;
      m.addEventListener('click', function(e){
        if (e.target === m) closeModal(mid);
      });
    });

    function showReportErr(id, msg) {
      var el = document.getElementById(id);
      if (!el) return;
      el.style.display = msg ? 'block' : 'none';
      el.textContent = msg || '';
    }

    function formatBytes(bytes) {
      var n = Number(bytes || 0);
      if (n < 1024) return n + ' B';
      if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
      return (n / (1024 * 1024)).toFixed(2) + ' MB';
    }

    function escapeHtml(text) {
      return String(text == null ? '' : text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function readFileAsDataUrl(file) {
      return new Promise(function(resolve, reject){
        var reader = new FileReader();
        reader.onload = function(){ resolve(String(reader.result || '')); };
        reader.onerror = function(){ reject(new Error('Gagal membaca file ' + (file && file.name ? file.name : ''))); };
        reader.readAsDataURL(file);
      });
    }

    function canvasToDataUrl(canvas, mime, quality) {
      return new Promise(function(resolve, reject){
        try {
          if (canvas.toBlob) {
            canvas.toBlob(function(blob){
              if (!blob) return reject(new Error('Gagal mengolah gambar'));
              var fr = new FileReader();
              fr.onload = function(){ resolve(String(fr.result || '')); };
              fr.onerror = function(){ reject(new Error('Gagal membaca hasil kompresi')); };
              fr.readAsDataURL(blob);
            }, mime, quality);
            return;
          }
          resolve(canvas.toDataURL(mime, quality));
        } catch (e) {
          reject(e);
        }
      });
    }

    async function prepareReportAttachment(file) {
      var isImage = /^image\//i.test(String(file && file.type || ''));
      if (isImage) {
        var dataUrl = await readFileAsDataUrl(file);
        var img = await new Promise(function(resolve, reject){
          var image = new Image();
          image.onload = function(){ resolve(image); };
          image.onerror = function(){ reject(new Error('Gagal memproses gambar ' + file.name)); };
          image.src = dataUrl;
        });

        var maxSide = 1600;
        var width = img.width || 1;
        var height = img.height || 1;
        var scale = Math.min(1, maxSide / Math.max(width, height));
        var canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        var ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas tidak tersedia untuk kompres gambar');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        var compressedUrl = await canvasToDataUrl(canvas, 'image/jpeg', 0.86);
        var base64 = compressedUrl.split(',')[1] || '';
        return {
          name: (file.name || 'screenshot').replace(/\.[^.]+$/, '') + '.jpg',
          type: 'image/jpeg',
          size: Math.ceil((base64.length * 3) / 4),
          dataBase64: base64
        };
      }

      if (file.size > (2 * 1024 * 1024)) {
        throw new Error('File non-gambar maksimal 2 MB per file');
      }

      var raw = await readFileAsDataUrl(file);
      return {
        name: file.name || ('lampiran-' + Date.now()),
        type: file.type || 'application/octet-stream',
        size: Number(file.size || 0),
        dataBase64: (raw.split(',')[1] || '')
      };
    }

    var reportState = {
      catName: '',
      index: 0,
      item: null,
      attachments: []
    };

    function renderReportFileList() {
      var host = document.getElementById('reportFileList');
      if (!host) return;
      if (!reportState.attachments.length) {
        host.innerHTML = '<div class="help">Belum ada lampiran dipilih.</div>';
        return;
      }
      host.innerHTML = reportState.attachments.map(function(file, index){
        return '' +
          '<div class="report-file-item">' +
            '<div class="report-file-meta">' +
              '<div class="report-file-name">' + escapeHtml(file.name || ('Lampiran ' + (index + 1))) + '</div>' +
              '<div class="report-file-size">' + escapeHtml(file.type || 'application/octet-stream') + ' &bull; ' + escapeHtml(formatBytes(file.size || 0)) + '</div>' +
            '</div>' +
            '<button type="button" class="mini-copy" data-report-remove="' + index + '" title="Hapus"><i class="fa-solid fa-xmark"></i></button>' +
          '</div>';
      }).join('');
      Array.from(host.querySelectorAll('[data-report-remove]')).forEach(function(btn){
        if (btn.__jgBound) return;
        btn.__jgBound = true;
        btn.addEventListener('click', function(){
          var idx = Number(btn.getAttribute('data-report-remove') || -1);
          if (idx < 0) return;
          reportState.attachments.splice(idx, 1);
          renderReportFileList();
        });
      });
    }

    function resetReportModal() {
      reportState.catName = '';
      reportState.index = 0;
      reportState.item = null;
      reportState.attachments = [];
      var issue = document.getElementById('reportIssue');
      var files = document.getElementById('reportFiles');
      var endpointName = document.getElementById('reportEndpointName');
      var endpointPath = document.getElementById('reportEndpointPath');
      var sendBtn = document.getElementById('sendReportBtn');
      if (issue) issue.value = '';
      if (files) files.value = '';
      if (endpointName) endpointName.textContent = '-';
      if (endpointPath) endpointPath.textContent = '-';
      if (sendBtn) {
        sendBtn.disabled = false;
        sendBtn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Kirim laporan';
      }
      showReportErr('reportError', '');
      showReportErr('reportSendError', '');
      var formStep = document.getElementById('reportFormStep');
      var confirmStep = document.getElementById('reportConfirmStep');
      if (formStep) formStep.style.display = 'block';
      if (confirmStep) confirmStep.style.display = 'none';
      renderReportFileList();
    }

    function getCurrentDocsUser() {
      if (window.__JG_CURRENT_USER__) return Promise.resolve(window.__JG_CURRENT_USER__);
      return fetch((window.API_BASE||'') + '/auth/me', { credentials: 'include', headers: authHeaders() })
        .then(function(res){
          if (!res.ok) throw new Error('Gagal memuat profil user');
          return res.json();
        })
        .then(function(data){
          if (!data || !data.status || !data.user) throw new Error('Profil user tidak tersedia');
          window.__JG_CURRENT_USER__ = data.user;
          return data.user;
        });
    }

    function fillReportSummary(user, issueText) {
      var summaryUsername = document.getElementById('reportSummaryUsername');
      var summaryRole = document.getElementById('reportSummaryRole');
      var summaryEmail = document.getElementById('reportSummaryEmail');
      var summaryIssue = document.getElementById('reportSummaryIssue');
      var summaryFiles = document.getElementById('reportSummaryFiles');

      if (summaryUsername) summaryUsername.textContent = user.username || user.name || (user.email ? String(user.email).split('@')[0] : '-');
      if (summaryRole) summaryRole.textContent = user.planName || user.plan_name || 'Free';
      if (summaryEmail) summaryEmail.textContent = user.email || '-';
      if (summaryIssue) summaryIssue.textContent = issueText || '-';
      if (summaryFiles) {
        summaryFiles.innerHTML = reportState.attachments.length
          ? reportState.attachments.map(function(file){
              return '<div class="help">' + escapeHtml(file.name || '-') + ' &bull; ' + escapeHtml(formatBytes(file.size || 0)) + '</div>';
            }).join('')
          : 'Tidak ada lampiran';
      }
    }

    window.__jgOpenReportModal = function(catName, idx) {
      resetReportModal();
      reportState.catName = String(catName || '');
      reportState.index = Number(idx || 0);

      var tagMap = window.__JG_DOCS_TAGS__ || {};
      var items = tagMap[reportState.catName] || [];
      reportState.item = items[reportState.index] || null;

      if (reportState.item && reportState.item.featureEnabled === false) {
        toast('Fitur laporan tidak tersedia saat endpoint sedang dinonaktifkan');
        return;
      }

      var endpointName = document.getElementById('reportEndpointName');
      var endpointPath = document.getElementById('reportEndpointPath');
      if (endpointName) endpointName.textContent = (reportState.item && reportState.item.name) ? reportState.item.name : '-';
      if (endpointPath) endpointPath.textContent = (reportState.item && reportState.item.endpoint) ? reportState.item.endpoint : '-';

      openModal('reportModal');
    };

    window.__jgCloseReportModal = function() {
      closeModal('reportModal');
      resetReportModal();
    };

    var closeReportModal = document.getElementById('closeReportModal');
    if (closeReportModal) closeReportModal.addEventListener('click', function(){
      window.__jgCloseReportModal();
    });

    var cancelReportBtn = document.getElementById('cancelReportBtn');
    if (cancelReportBtn) cancelReportBtn.addEventListener('click', function(){
      window.__jgCloseReportModal();
    });

    var backToReportFormBtn = document.getElementById('backToReportFormBtn');
    if (backToReportFormBtn) backToReportFormBtn.addEventListener('click', function(){
      showReportErr('reportSendError', '');
      var formStep = document.getElementById('reportFormStep');
      var confirmStep = document.getElementById('reportConfirmStep');
      if (formStep) formStep.style.display = 'block';
      if (confirmStep) confirmStep.style.display = 'none';
    });

    var reportFilesInput = document.getElementById('reportFiles');
    if (reportFilesInput && !reportFilesInput.__jgBound) {
      reportFilesInput.__jgBound = true;
      reportFilesInput.addEventListener('change', async function(){
        showReportErr('reportError', '');
        var files = Array.from(reportFilesInput.files || []);
        if (files.length > 3) {
          reportFilesInput.value = '';
          reportState.attachments = [];
          renderReportFileList();
          showReportErr('reportError', 'Maksimal 3 file.');
          return;
        }

        try {
          var prepared = [];
          for (var i = 0; i < files.length; i++) {
            prepared.push(await prepareReportAttachment(files[i]));
          }
          reportState.attachments = prepared;
          renderReportFileList();
        } catch (err) {
          reportFilesInput.value = '';
          reportState.attachments = [];
          renderReportFileList();
          showReportErr('reportError', String(err && err.message ? err.message : err));
        }
      });
    }

    var reportForm = document.getElementById('reportForm');
    if (reportForm && !reportForm.__jgBound) {
      reportForm.__jgBound = true;
      reportForm.addEventListener('submit', async function(e){
        e.preventDefault();
        showReportErr('reportError', '');
        try {
          var issueInput = document.getElementById('reportIssue');
          var issueText = String(issueInput && issueInput.value ? issueInput.value : '').trim();
          if (!issueText) throw new Error('Kendala wajib diisi.');
          if (!reportState.item) throw new Error('Endpoint laporan tidak ditemukan.');
          var user = await getCurrentDocsUser();
          fillReportSummary(user, issueText);
          var formStep = document.getElementById('reportFormStep');
          var confirmStep = document.getElementById('reportConfirmStep');
          if (formStep) formStep.style.display = 'none';
          if (confirmStep) confirmStep.style.display = 'block';
        } catch (err) {
          showReportErr('reportError', String(err && err.message ? err.message : err));
        }
      });
    }

    var sendReportBtn = document.getElementById('sendReportBtn');
    if (sendReportBtn && !sendReportBtn.__jgBound) {
      sendReportBtn.__jgBound = true;
      sendReportBtn.addEventListener('click', async function(){
        showReportErr('reportSendError', '');
        try {
          var issueInput = document.getElementById('reportIssue');
          var issueText = String(issueInput && issueInput.value ? issueInput.value : '').trim();
          if (!issueText) throw new Error('Kendala wajib diisi.');
          if (!reportState.item) throw new Error('Endpoint laporan tidak ditemukan.');

          sendReportBtn.disabled = true;
          sendReportBtn.innerHTML = '<span class="spin-ring"></span>Mengirim...';

          var res = await fetch((window.API_BASE||'') + '/api/support/report', {
            method: 'POST',
            headers: Object.assign({ 'Content-Type':'application/json' }, authHeaders()),
            credentials: 'include',
            body: JSON.stringify({
              endpointName: reportState.item.name || '',
              endpointPath: reportState.item.endpoint || '',
              issue: issueText,
              attachments: reportState.attachments.map(function(file){
                return {
                  name: file.name,
                  type: file.type,
                  size: file.size,
                  dataBase64: file.dataBase64
                };
              })
            })
          });
          var data = await res.json().catch(function(){ return null; });
          if (!res.ok || !data || data.status === false) {
            throw new Error((data && data.message) ? data.message : 'Gagal mengirim laporan');
          }

          toast('Laporan berhasil masuk antrean Telegram');
          window.__jgCloseReportModal();
        } catch (err) {
          showReportErr('reportSendError', String(err && err.message ? err.message : err));
          sendReportBtn.disabled = false;
          sendReportBtn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Kirim laporan';
        }
      });
    }

    function allowedDomain(email) {
      email = String(email||'').toLowerCase().trim();
      var at = email.lastIndexOf('@');
      if (at <= 0) return false;
      var d = email.slice(at+1);
      return (d === 'gmail.com' || d === 'yahoo.com' || d === 'yahoo.co.id' || d === 'ymail.com');
    }

    function validateUsernameClient(username) {
      username = String(username || '').trim();
      if (username.length < 4) throw new Error('Username minimal 4 karakter');
      if (/\s/.test(username)) throw new Error('Username tidak boleh mengandung spasi');
      if (!/[A-Za-z]/.test(username)) throw new Error('Username wajib mengandung minimal 1 huruf');
      return username;
    }

    window.__jgOpenUsernameModal = function(prefill) {
      showErr('usernameError', '');
      var input = document.getElementById('usernameInput');
      if (input) {
        input.value = String(prefill || '').trim();
        setTimeout(function(){ try { input.focus(); input.select(); } catch(e) {} }, 30);
      }
      openModal('usernameModal');
    };

    window.__jgCloseUsernameModal = function() {
      closeModal('usernameModal');
    };

    async function doSetUsername(username) {
      showErr('usernameError','');
      username = validateUsernameClient(username);
      var res = await fetch((window.API_BASE||'') + '/auth/set-username', {
        method:'POST',
        headers:Object.assign({ 'Content-Type':'application/json' }, authHeaders()),
        credentials:'include',
        body: JSON.stringify({ username: username })
      });
      var data = await res.json().catch(function(){ return null; });
      if (!res.ok || !data || !data.status) {
        throw new Error((data && data.message) ? data.message : 'Gagal menyimpan username');
      }
      return data;
    }

    async function doLoginEmailPass(email, password) {
      showErr('authError','');
      var res = await fetch((window.API_BASE||'') + '/auth/login', {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        credentials:'include',
        body: JSON.stringify({ email: email, password: password })
      });
      var data = await res.json().catch(function(){ return null; });
      if (!res.ok || !data || !data.status) {
        throw new Error((data && data.message) ? data.message : 'Login gagal');
      }
      if (data && data.token) setUserToken(data.token);
      if (data && data.apiKey) {
        try { localStorage.setItem('kzz-apikey', String(data.apiKey)); } catch(e){}
      }
      return data;
    }

    async function doSignup(email, password, username) {
      showErr('signupError','');
      if (!allowedDomain(email)) throw new Error('Signup hanya diizinkan untuk Gmail dan Yahoo');
      username = validateUsernameClient(username);
      var res = await fetch((window.API_BASE||'') + '/auth/signup', {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        credentials:'include',
        body: JSON.stringify({ email: email, password: password, username: username, name: username })
      });
      var data = await res.json().catch(function(){ return null; });
      if (!res.ok || !data || !data.status) {
        throw new Error((data && data.message) ? data.message : 'Signup gagal');
      }
      return data;
    }

    async function doVerifyOtp(email, otp) {
      showErr('otpError','');
      var res = await fetch((window.API_BASE||'') + '/auth/verify-otp', {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        credentials:'include',
        body: JSON.stringify({ email: email, otp: otp })
      });
      var data = await res.json().catch(function(){ return null; });
      if (!res.ok || !data || !data.status) {
        throw new Error((data && data.message) ? data.message : 'OTP gagal');
      }
      if (data && data.token) setUserToken(data.token);
      if (data && data.apiKey) {
        try { localStorage.setItem('kzz-apikey', String(data.apiKey)); } catch(e){}
      }
      return data;
    }

    async function doForgot(email) {
      showErr('forgotError','');
      var res = await fetch((window.API_BASE||'') + '/auth/forgot-password', {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        credentials:'include',
        body: JSON.stringify({ email: email })
      });
      var data = await res.json().catch(function(){ return null; });
      if (!res.ok || !data || !data.status) {
        throw new Error((data && data.message) ? data.message : 'Gagal mengirim link reset');
      }
      return data;
    }

    async function doReset(token, password) {
      showErr('resetError','');
      var res = await fetch((window.API_BASE||'') + '/auth/reset-password', {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        credentials:'include',
        body: JSON.stringify({ token: token, password: password })
      });
      var data = await res.json().catch(function(){ return null; });
      if (!res.ok || !data || !data.status) {
        throw new Error((data && data.message) ? data.message : 'Reset gagal');
      }
      if (data && data.token) setUserToken(data.token);
      return data;
    }

    // Bind once
    window.__jgBindAuthUi = function() {
      if (window.__jgAuthBound) return;
      window.__jgAuthBound = true;

      var lf = document.getElementById('loginForm');
      if (lf) lf.addEventListener('submit', async function(e){
        e.preventDefault();
        try{
          var email = document.getElementById('loginEmail').value;
          var pw = document.getElementById('loginPassword').value;
          var loginData = await doLoginEmailPass(email, pw);
          authRoot.style.display='none';
          if (loginData && loginData.requiresUsername) {
            appRoot.style.display='none';
            if (window.__jgOpenUsernameModal) window.__jgOpenUsernameModal((loginData.user && loginData.user.username) ? loginData.user.username : '');
            return;
          }
          appRoot.style.display='grid';
          if (redirectAfterLoginIfNeeded()) return;
          await loadApisAuthed();
        }catch(err){
          showErr('authError', String(err && err.message ? err.message : err));
        }
      });

      var sf = document.getElementById('signupForm');
      if (sf) sf.addEventListener('submit', async function(e){
        e.preventDefault();
        try{
          var username = document.getElementById('signupUsername').value;
          var email = document.getElementById('signupEmail').value;
          var pw = document.getElementById('signupPassword').value;
          await doSignup(email, pw, username);
          closeModal('signupModal');
          openModal('otpModal');
          window.__jgSignupEmail = String(email||'').trim().toLowerCase();
          toast('OTP sudah dikirim. Cek email kamu.');
        }catch(err){
          showErr('signupError', String(err && err.message ? err.message : err));
        }
      });

      var uf = document.getElementById('usernameForm');
      if (uf) uf.addEventListener('submit', async function(e){
        e.preventDefault();
        try{
          var username = document.getElementById('usernameInput').value;
          await doSetUsername(username);
          closeModal('usernameModal');
          authRoot.style.display='none';
          appRoot.style.display='grid';
          if (redirectAfterLoginIfNeeded()) return;
          await loadApisAuthed();
          toast('Username berhasil disimpan');
        }catch(err){
          showErr('usernameError', String(err && err.message ? err.message : err));
        }
      });

      var of = document.getElementById('otpForm');
      if (of) of.addEventListener('submit', async function(e){
        e.preventDefault();
        try{
          var otp = document.getElementById('otpCode').value;
          var email = window.__jgSignupEmail || '';
          if (!email) throw new Error('Email signup tidak ditemukan, silahkan signup ulang');
          await doVerifyOtp(email, otp);
          closeModal('otpModal');
          authRoot.style.display='none';
          appRoot.style.display='grid';
          await loadApisAuthed();
        }catch(err){
          showErr('otpError', String(err && err.message ? err.message : err));
        }
      });

      var ff = document.getElementById('forgotForm');
      if (ff) ff.addEventListener('submit', async function(e){
        e.preventDefault();
        try{
          var email = document.getElementById('forgotEmail').value;
          await doForgot(email);
          closeModal('forgotModal');
          toast('Link reset sudah dikirim. Cek email kamu.');
        }catch(err){
          showErr('forgotError', String(err && err.message ? err.message : err));
        }
      });

      var rf = document.getElementById('resetForm');
      if (rf) rf.addEventListener('submit', async function(e){
        e.preventDefault();
        try{
          var p1 = document.getElementById('resetPassword').value;
          var p2 = document.getElementById('resetPassword2').value;
          if (p1 !== p2) throw new Error('Password tidak sama');
          var token = (window.__jgResetToken || '');
          if (!token) throw new Error('Token reset tidak ditemukan');
          await doReset(token, p1);
          toast('Password berhasil direset. Redirect...');
          location.hash = '';
          location.reload();
        }catch(err){
          showErr('resetError', String(err && err.message ? err.message : err));
        }
      });

      // Logout with confirm modal
      function openLogoutModal(){
        var m = document.getElementById('logoutModal');
        if (m) m.setAttribute('aria-hidden','false');
      }
      function closeLogoutModal(){
        var m = document.getElementById('logoutModal');
        if (m) m.setAttribute('aria-hidden','true');
      }

      var mL = document.getElementById('logoutModal');
      if (mL && !mL.__jgBound){
        mL.__jgBound = true;
        mL.addEventListener('click', function(e){ if (e.target === mL) closeLogoutModal(); });
        document.addEventListener('keydown', function(e){ if (e.key === 'Escape') closeLogoutModal(); });
      }
      var closeL = document.getElementById('closeLogout');
      if (closeL && !closeL.__jgBound){ closeL.__jgBound=true; closeL.addEventListener('click', closeLogoutModal); }
      var cancelL = document.getElementById('cancelLogout');
      if (cancelL && !cancelL.__jgBound){ cancelL.__jgBound=true; cancelL.addEventListener('click', closeLogoutModal); }

      var lo = document.getElementById('btnLogout');
      if (lo && !lo.__jgBound) {
        lo.__jgBound = true;
        lo.addEventListener('click', function(){ openLogoutModal(); });
      }

      var confirmL = document.getElementById('confirmLogout');
      if (confirmL && !confirmL.__jgBound){
        confirmL.__jgBound=true;
        confirmL.addEventListener('click', async function(){
          closeLogoutModal();
          try{ await fetch((window.API_BASE||'') + '/auth/logout', { method:'POST', credentials:'include', headers: authHeaders() }); } catch(e){}
          setUserToken('');
          location.reload();
        });
      }
    };

    // Reset view renderer
    window.__jgDocsRenderReset = function() {
      // parse token
      var h = String(location.hash || '');
      var token = '';
      try{
        var q = h.split('?')[1] || '';
        q.split('&').forEach(function(kv){
          var i = kv.indexOf('=');
          if (i<0) return;
          var k = decodeURIComponent(kv.slice(0,i));
          var v = decodeURIComponent(kv.slice(i+1));
          if (k === 'token') token = v;
        });
      }catch(e){}
      window.__jgResetToken = token;

      // show only reset view inside appRoot
      var vCats = document.getElementById('viewCategories');
      var vCat = document.getElementById('viewCategory');
      var vProf = document.getElementById('viewProfile');
      var vReset = document.getElementById('viewReset');
      if (vCats) vCats.style.display='none';
      if (vCat) vCat.style.display='none';
      if (vProf) vProf.style.display='none';
      if (vReset) vReset.style.display='block';

      // hide sidebar header? keep it.
      var pageTitle = document.getElementById('pageTitle');
      var pageSub = document.getElementById('pageSub');
      if (pageTitle) pageTitle.textContent = 'Reset Password';
      if (pageSub) pageSub.textContent = 'Masukkan password baru untuk akun kamu.';
    };

    // Docs data + router
    window.__jgLoadNewDocs = async function() {
      var meGateRes = await fetch((window.API_BASE||'') + '/auth/me', { credentials:'include', headers: authHeaders() });
      var meGate = await meGateRes.json().catch(function(){ return null; });
      if (!meGateRes.ok || !meGate || !meGate.status) {
        throw new Error((meGate && meGate.message) ? meGate.message : 'Gagal memuat profil user');
      }
      if (meGate.user && meGate.user.requires_username) {
        var authRootGate = document.getElementById('authRoot');
        var appRootGate = document.getElementById('appRoot');
        if (authRootGate) authRootGate.style.display = 'none';
        if (appRootGate) appRootGate.style.display = 'none';
        if (window.__jgOpenUsernameModal) window.__jgOpenUsernameModal(meGate.user.username || '');
        return;
      }

      // load docs-config
      var res = await fetch((window.API_BASE||'') + '/api/docs-config', { credentials: 'include', headers: authHeaders() });
      var cfg = await res.json();
      if (!res.ok || !cfg || cfg.status === false) {
        if (cfg && cfg.code === 'USERNAME_REQUIRED') {
          var authRootGate2 = document.getElementById('authRoot');
          var appRootGate2 = document.getElementById('appRoot');
          if (authRootGate2) authRootGate2.style.display = 'none';
          if (appRootGate2) appRootGate2.style.display = 'none';
          if (window.__jgOpenUsernameModal) window.__jgOpenUsernameModal((meGate.user && meGate.user.username) ? meGate.user.username : '');
          return;
        }
        throw new Error((cfg && cfg.message) ? cfg.message : 'Failed to load docs config');
      }
      var tags = cfg.tags || {};
      window.__JG_DOCS_TAGS__ = tags;

      // load user profile (apikey, quota)
      // countdown helper (auto start saat profile dimuat)
      if (typeof window.__jgStartCountdown !== 'function') {
        window.__jgStartCountdown = function(){
          if (window.__jgCountdownTimer) {
            try { clearInterval(window.__jgCountdownTimer); } catch(e) {}
            window.__jgCountdownTimer = null;
          }
          var root = document.getElementById('pCountdown');
          if (!root) return;
          var expMs = window.__jgExpiresAt;
          if (!expMs || !Number.isFinite(expMs)) { root.style.display='none'; return; }
          root.style.display='block';
  
          function tick(){
            var now = Date.now();
            var diff = Math.max(0, expMs - now);
            var totalSec = Math.floor(diff/1000);
            var days = Math.floor(totalSec / 86400);
            var hrs = Math.floor((totalSec % 86400) / 3600);
            var mins = Math.floor((totalSec % 3600) / 60);
            var secs = totalSec % 60;
            var pad2 = function(n){ return String(n).padStart(2,'0'); };
            var dEl = document.getElementById('pCdDays'); if (dEl) dEl.textContent = String(days).padStart(2,'0');
            var hEl = document.getElementById('pCdHours'); if (hEl) hEl.textContent = pad2(hrs);
            var mEl = document.getElementById('pCdMins'); if (mEl) mEl.textContent = pad2(mins);
            var sEl = document.getElementById('pCdSecs'); if (sEl) sEl.textContent = pad2(secs);
            if (diff <= 0) {
              try { clearInterval(window.__jgCountdownTimer); } catch(e) {}
              window.__jgCountdownTimer = null;
            }
          }
          tick();
          window.__jgCountdownTimer = setInterval(tick, 1000);
        };
  
      }
      try{
        await loadUserChangelog();
        maybeShowLoginAnnouncementPopup();
        var me = meGate;
        if (me && me.status && me.user) {
          var u = me.user;
          window.__JG_CURRENT_USER__ = u;
          var apiKey = u.api_key || (function(){ try{return localStorage.getItem('kzz-apikey')||'';}catch(e){return '';} })();

          var planInfo = (function(){
            try {
              if (typeof window.getPricingPlanByKey === 'function') {
                return window.getPricingPlanByKey(u.planKey || u.plan_key || 'free') || null;
              }
            } catch(e) {}
            return null;
          })();
          var planKey = String(u.planKey || u.plan_key || (planInfo && planInfo.key) || 'free').trim().toLowerCase();
          var planName = (u.planName || u.plan_name || (planInfo && planInfo.name) || 'Free Plan');
          var planIcon = (u.planIcon || u.plan_icon || (planInfo && planInfo.icon) || 'fa-leaf');
          var planKeyLabel = (function(){
            try {
              if (typeof window.getPricingPlanKeyLabel === 'function') return window.getPricingPlanKeyLabel(planKey);
            } catch(e) {}
            return (planKey || 'free') + ' plan';
          })();

          // Sidebar header: username + email + role
          try {
            var uname = (u.username && String(u.username).trim()) ? String(u.username).trim() : ((u.name && String(u.name).trim()) ? String(u.name).trim() : String(u.email || '').split('@')[0]);
            var snTitle = document.getElementById('sideUserName');
            var snRole = document.getElementById('sideUserPlan');
            var snSub = document.getElementById('sideUserEmail');
            if (snTitle) snTitle.textContent = uname || '-';
            if (snRole) {
              snRole.style.display = 'inline-flex';
              snRole.innerHTML = '<i class="fa ' + esc(planIcon) + '"></i><span>' + esc(planName) + '</span>';
            }
            if (snSub) snSub.textContent = u.email || '-';
          } catch(e) {}

          var kEl = document.getElementById('userApiKey');
          if (kEl) kEl.textContent = apiKey ? apiKey : '-';

          var pApiKey = document.getElementById('pApiKey');
          if (pApiKey) pApiKey.textContent = apiKey ? apiKey : '-';
          var pSummaryApiKey = document.getElementById('pSummaryApiKey');
          if (pSummaryApiKey) pSummaryApiKey.textContent = apiKey ? apiKey : '-';

          ['copyApiKey', 'copyApiKey2', 'copyApiKeyMain'].forEach(function(copyId){
            var copyBtn = document.getElementById(copyId);
            if (copyBtn && !copyBtn.__jgBound) {
              copyBtn.__jgBound = true;
              copyBtn.addEventListener('click', function(){
                try{
                  var liveKey = ((document.getElementById('pApiKey') && document.getElementById('pApiKey').textContent) || (document.getElementById('pSummaryApiKey') && document.getElementById('pSummaryApiKey').textContent) || apiKey || '').trim();
                  navigator.clipboard.writeText(liveKey || '');
                  toast('Copied');
                }catch(e){ toast('Copy gagal'); }
              });
            }
          });

          ['copyAccessKey2', 'copyAccessKeyMain'].forEach(function(copyId){
            var copyBtn = document.getElementById(copyId);
            if (copyBtn && !copyBtn.__jgBound) {
              copyBtn.__jgBound = true;
              copyBtn.addEventListener('click', function(){
                try{
                  var liveAccessKey = ((document.getElementById('pAccessKeyValue2') && document.getElementById('pAccessKeyValue2').textContent) || (document.getElementById('pAccessKeyValue') && document.getElementById('pAccessKeyValue').textContent) || '').trim();
                  if (!liveAccessKey || liveAccessKey === '-') throw new Error('Access key belum tersedia');
                  navigator.clipboard.writeText(liveAccessKey);
                  toast('Access key copied');
                }catch(e){ toast(e.message || 'Copy gagal'); }
              });
            }
          });

          // profile fields
          var nameVal = (u.username && String(u.username).trim()) ? String(u.username).trim() : ((u.name && String(u.name).trim()) ? String(u.name).trim() : 'Project Pemuda');
          var pName = document.getElementById('pName'); if (pName) pName.textContent = nameVal;
          var pRoleBadge = document.getElementById('pRoleBadge');
          if (pRoleBadge) {
            pRoleBadge.style.display = 'inline-flex';
            pRoleBadge.innerHTML = '<i class="fa ' + esc(planIcon) + '"></i><span>' + esc(planName) + '</span>';
          }
          var pEmail = document.getElementById('pEmail'); if (pEmail) pEmail.textContent = u.email || '-';
          var pPlanKeyLabel = document.getElementById('pPlanKeyLabel'); if (pPlanKeyLabel) pPlanKeyLabel.textContent = planKeyLabel;
          var used = Number(u.api_key_quota_used ?? u.quota_used ?? 0);
          var limit = Number(u.api_key_quota_limit ?? u.quota_limit ?? 0);
          var pQuotaUsed = document.getElementById('pQuotaUsed'); if (pQuotaUsed) pQuotaUsed.textContent = String(used);
          var pQuotaLimit = document.getElementById('pQuotaLimit'); if (pQuotaLimit) pQuotaLimit.textContent = String(limit);
          var pRem = document.getElementById('pRemaining'); if (pRem) pRem.textContent = String(Math.max(0, limit - used));
          var pBar = document.getElementById('pBar'); if (pBar) pBar.style.width = (limit > 0 ? (Math.min(100, (used/limit)*100).toFixed(1) + '%') : '0%');
          var accessBal = Number(u.access_key_balance || 0);
          var accessName = (u.access_key_name && String(u.access_key_name).trim()) ? String(u.access_key_name).trim() : ((u.email && String(u.email).split('@')[0]) ? String(u.email).split('@')[0].trim().toLowerCase() : 'access-key');
          var accessVal = (u.access_key_value && String(u.access_key_value).trim()) ? String(u.access_key_value).trim() : '-';
          var pAccessKeyValue = document.getElementById('pAccessKeyValue'); if (pAccessKeyValue) pAccessKeyValue.textContent = accessVal;
          var pAccessKeyValue2 = document.getElementById('pAccessKeyValue2'); if (pAccessKeyValue2) pAccessKeyValue2.textContent = accessVal;
          var pAccessKeyBalance = document.getElementById('pAccessKeyBalance'); if (pAccessKeyBalance) pAccessKeyBalance.textContent = String(accessBal);
          var pAccessKeyBalance2 = document.getElementById('pAccessKeyBalance2'); if (pAccessKeyBalance2) pAccessKeyBalance2.textContent = String(accessBal);
          var pAccessKeyPlanBalance = document.getElementById('pAccessKeyPlanBalance'); if (pAccessKeyPlanBalance) pAccessKeyPlanBalance.textContent = String(accessBal);
          var pOverviewAccessBalance = document.getElementById('pOverviewAccessBalance'); if (pOverviewAccessBalance) pOverviewAccessBalance.textContent = String(accessBal);
          var setAccessKeyValue = document.getElementById('setAccessKeyValue'); if (setAccessKeyValue) setAccessKeyValue.value = accessBal > 0 && accessVal !== '-' ? accessVal : '';
          var accessKeyEditorWrap = document.getElementById('accessKeyEditorWrap');
          var accessKeyEditorEmpty = document.getElementById('accessKeyEditorEmpty');
          if (accessKeyEditorWrap) accessKeyEditorWrap.style.display = accessBal > 0 ? 'block' : 'none';
          if (accessKeyEditorEmpty) accessKeyEditorEmpty.style.display = accessBal > 0 ? 'none' : 'block';
          // Account expiry (prefer API key expiry if admin updates it)
          var pExp = document.getElementById('pExpired');
          if (pExp) {
            var expSrc = (u.api_key_expires_at || u.expires_at || null);
            if (expSrc) {
              var expD = new Date(expSrc);
              var remainDays = Math.ceil((expD.getTime() - Date.now()) / (24*60*60*1000));
              pExp.textContent = expD.toLocaleDateString() + (Number.isFinite(remainDays) ? (' (' + Math.max(0, remainDays) + ' hari)') : '');

              // live countdown
              window.__jgExpiresAt = expD.getTime();
              if (typeof window.__jgStartCountdown === 'function') window.__jgStartCountdown();
            } else {
              pExp.textContent = '-';
              window.__jgExpiresAt = null;
            }
          }
          var pCreated = document.getElementById('pCreated'); if (pCreated) pCreated.textContent = u.created_at ? new Date(u.created_at).toLocaleString() : '-';
          bindProfileRedeemQuickCheck();
          async function loadTransactionHistory(){
            var tbody = document.getElementById('transactionHistoryBody');
            if (!tbody) return;
            tbody.innerHTML = '<tr><td colspan="5" class="transaction-history-empty">Memuat riwayat transaksi...</td></tr>';
            try {
              var trxReq = await fetchApiWithFallback('/api/transactions/history', {
                method: 'GET',
                credentials: 'include',
                headers: authHeaders()
              });
              var trxRes = trxReq.response;
              var trxJson = await trxRes.json().catch(function(){ return {}; });
              if (!trxRes.ok || trxJson.status === false) throw new Error(trxJson.message || ('Gagal memuat riwayat transaksi (' + trxRes.status + ')'));
              var items = Array.isArray(trxJson.items) ? trxJson.items : [];
              if (!items.length) {
                tbody.innerHTML = '<tr><td colspan="5" class="transaction-history-empty">Belum ada riwayat transaksi dalam 5 bulan terakhir.</td></tr>';
                return;
              }
              function rp(v){ return 'Rp ' + Number(v || 0).toLocaleString('id-ID'); }
              function statusMeta(status){
                var s = String(status || '').toUpperCase();
                if (s === 'DONE' || s === 'PAID' || s === 'SUCCESS' || s === 'COMPLETED') return { cls: 'ok', label: 'Berhasil' };
                if (s === 'AWAITING_MANUAL' || s === 'PENDING' || s === 'PROCESSING') return { cls: 'pending', label: 'Menunggu' };
                if (s === 'CANCELLED' || s === 'REJECTED' || s === 'FAILED') return { cls: 'err', label: s === 'REJECTED' ? 'Ditolak' : (s === 'CANCELLED' ? 'Dibatalkan' : 'Gagal') };
                return { cls: 'info', label: s || '-' };
              }
              tbody.innerHTML = items.map(function(item){
                var created = item.createdAt ? new Date(item.createdAt) : null;
                var whenMain = created && !Number.isNaN(created.getTime()) ? created.toLocaleDateString('id-ID') : '-';
                var whenSub = created && !Number.isNaN(created.getTime()) ? created.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '-';
                var st = statusMeta(item.status);
                return '<tr>' +
                  '<td data-label="Tanggal & Jam"><div class="transaction-history-meta"><strong>' + esc(whenMain) + '</strong><small>' + esc(whenSub) + '</small></div></td>' +
                  '<td data-label="Jenis Produk"><div class="transaction-history-meta"><strong>' + esc(item.productType || '-') + '</strong><small>' + esc(item.productName || '-') + '</small></div></td>' +
                  '<td data-label="Jumlah Order"><strong>' + esc(String(item.qty || 0)) + '</strong></td>' +
                  '<td data-label="Harga Total"><strong>' + esc(rp(item.amount || 0)) + '</strong></td>' +
                  '<td data-label="Status"><span class="transaction-pill ' + esc(st.cls) + '">' + esc(st.label) + '</span></td>' +
                '</tr>';
              }).join('');
            } catch(e) {
              tbody.innerHTML = '<tr><td colspan="5" class="transaction-history-empty">' + esc(e.message || 'Gagal memuat riwayat transaksi') + '</td></tr>';
            }
          }

          await loadTransactionHistory();

          var pAvatar = document.getElementById('pAvatar');
          if (pAvatar) {
            var ini = (nameVal || 'JP').split(/\s+/).filter(Boolean).slice(0,2).map(function(s){ return s[0].toUpperCase(); }).join('');
            var imgUrl = u.avatar_url ? String(u.avatar_url) : '';
            if (imgUrl) {
              pAvatar.textContent = '';
              pAvatar.style.backgroundImage = 'url(' + imgUrl + ')';
              pAvatar.style.backgroundSize = 'cover';
              pAvatar.style.backgroundPosition = 'center';
            } else {
              // default local avatar for non-google signup
              pAvatar.textContent = ini || 'JP';
              pAvatar.style.backgroundImage = 'url(/jagoanproject.jpg)';
              pAvatar.style.backgroundSize = 'cover';
              pAvatar.style.backgroundPosition = 'center';
              pAvatar.style.color = 'rgba(255,255,255,.92)';
              pAvatar.style.textShadow = '0 2px 10px rgba(0,0,0,.5)';
            }
          }

          // Sidebar avatar (top-left)
          try {
            var sideAv = document.getElementById('sideAvatarTop');
            if (sideAv) {
              var nameForIni = (u.username && String(u.username).trim()) ? String(u.username).trim() : ((u.name && String(u.name).trim()) ? String(u.name).trim() : String(u.email || '').split('@')[0]);
              var ini2 = (nameForIni || 'JP').split(/\s+/).filter(Boolean).slice(0,2).map(function(s){return s[0].toUpperCase();}).join('');
              var img2 = u.avatar_url ? String(u.avatar_url) : '';
              if (img2) {
                sideAv.textContent = '';
                sideAv.style.backgroundImage = 'url(' + img2 + ')';
              } else {
                sideAv.textContent = (ini2 || 'J');
                sideAv.style.backgroundImage = 'url(/jagoanproject.jpg)';
              }
              sideAv.style.color = 'rgba(255,255,255,.92)';
              sideAv.style.textShadow = '0 2px 10px rgba(0,0,0,.5)';
            }
          } catch(e) {}

          // Avatar edit
          var avatarInput = document.getElementById('avatarUrl');
          if (avatarInput) avatarInput.value = u.avatar_url ? String(u.avatar_url) : '';
          var btnSaveAvatar = document.getElementById('btnSaveAvatar');
          if (btnSaveAvatar && !btnSaveAvatar.__jgBound) {
            btnSaveAvatar.__jgBound = true;
            btnSaveAvatar.addEventListener('click', async function(ev){
              ev.preventDefault();
              var url = (document.getElementById('avatarUrl')?.value || '').trim();
              btnSaveAvatar.disabled = true;
              try {
                var avatarReq = await fetchApiWithFallback('/auth/update-avatar', {
                  method: 'POST',
                  credentials: 'include',
                  headers: Object.assign({ 'Content-Type':'application/json' }, authHeaders()),
                  body: JSON.stringify({ avatarUrl: url })
                });
                var r = avatarReq.response;
                var j = await r.json().catch(()=>({}));
                if (!r.ok || j.status === false) throw new Error(j.message || ('Gagal update avatar ('+r.status+')'));
                toast('Avatar updated');
                await window.__jgLoadNewDocs();
              } catch(e){ toast(e.message || 'Gagal'); }
              finally{ btnSaveAvatar.disabled = false; }
            });
          }

          var btnSetAccessKey = document.getElementById('btnSetAccessKey');
          if (btnSetAccessKey && !btnSetAccessKey.__jgBound) {
            btnSetAccessKey.__jgBound = true;
            btnSetAccessKey.addEventListener('click', async function(ev){
              ev.preventDefault();
              btnSetAccessKey.disabled = true;
              try {
                var payload = {
                  customKey: (document.getElementById('setAccessKeyValue')?.value || '').trim()
                };
                var akReq = await fetchApiWithFallback('/api/access-key/rename', {
                  method: 'POST',
                  credentials: 'include',
                  headers: Object.assign({ 'Content-Type':'application/json' }, authHeaders()),
                  body: JSON.stringify(payload)
                });
                var akRes = akReq.response;
                var akJson = await akRes.json().catch(()=>({}));
                if (!akRes.ok || akJson.status === false) throw new Error(akJson.message || ('Gagal update access key ('+akRes.status+')'));
                toast('Access key updated');
                await window.__jgLoadNewDocs();
              } catch(e){ toast(e.message || 'Gagal'); }
              finally { btnSetAccessKey.disabled = false; }
            });
          }

          // Rotate API key (1x/day)
          var btnRotate = document.getElementById('btnRotateKey');
          if (btnRotate && !btnRotate.__jgBound) {
            btnRotate.__jgBound = true;
            btnRotate.addEventListener('click', async function(){
              btnRotate.disabled = true;
              try {
                var rotateReq = await fetchApiWithFallback('/auth/rotate-apikey', { method:'POST', credentials:'include', headers: authHeaders() });
                var r2 = rotateReq.response;
                var j2 = await r2.json().catch(()=>({}));
                if (!r2.ok || j2.status === false) throw new Error(j2.message || ('Gagal ganti key ('+r2.status+')'));
                if (j2.apiKey) {
                  try { localStorage.setItem('kzz-apikey', j2.apiKey); } catch(e) {}
                }
                toast('API key diganti');
                await window.__jgLoadNewDocs();
              } catch(e){ toast(e.message || 'Gagal'); }
              finally{ btnRotate.disabled = false; }
            });
          }

          // Set API key (custom) (max 3x/day)
          var setInp = document.getElementById('setApiKey');
          if (setInp) setInp.value = (apiKey || '');
          var btnSet = document.getElementById('btnSetApiKey');
          if (btnSet && !btnSet.__jgBound) {
            btnSet.__jgBound = true;
            btnSet.addEventListener('click', async function(ev){
              ev.preventDefault();
              var newKey = (document.getElementById('setApiKey')?.value || '').trim();
              if (!newKey) { toast('API key kosong'); return; }
              if (newKey.length < 4) { toast('Panjang API key minimal 4 karakter'); return; }
              if (newKey.length > 4096) { toast('API key terlalu panjang'); return; }
              if (!/^[A-Za-z0-9_\-\.]+$/.test(newKey)) { toast('API key hanya boleh huruf/angka/._-'); return; }
              if (!confirm('Simpan API key baru?')) return;
              btnSet.disabled = true;
              try {
                var setReq = await fetchApiWithFallback('/auth/set-apikey', {
                  method:'POST',
                  credentials:'include',
                  headers: Object.assign({ 'Content-Type':'application/json' }, authHeaders()),
                  body: JSON.stringify({ apiKey: newKey })
                });
                var r3 = setReq.response;
                var j3 = await r3.json().catch(()=>({}));
                if (!r3.ok || j3.status === false) throw new Error(j3.message || ('Gagal set key ('+r3.status+')'));
                if (j3.apiKey) { try{ localStorage.setItem('kzz-apikey', j3.apiKey); }catch(e){} }
                toast('API key tersimpan');
                await window.__jgLoadNewDocs();
              } catch(e) { toast(e.message || 'Gagal'); }
              finally { btnSet.disabled = false; }
            });
          }
        }
      }catch(e){}

      function catIcon(name) {
        name = String(name||'').toLowerCase();
        if (name.includes('download')) return 'fa-folder-open';
        if (name.includes('game')) return 'fa-gamepad';
        if (name.includes('ai')) return 'fa-microchip';
         if (name.includes('dashboard')) return 'fa-house-circle-check';
        if (name.includes('search')) return 'fa-rocket';
        if (name.includes('tool')) return 'fa-screwdriver-wrench';
        if (name.includes('utility')) return 'fa-database'; 
        if (name.includes('maker')) return 'fa-crop';
        if (name.includes('stalk')) return 'fa-fingerprint';
         if (name.includes('html')) return 'fa-code';
        if (name.includes('education')) return 'fa-graduation-cap';
        return 'fa-folder';
      }

      function guessDefaultValue(endpoint, paramName) {
        var p = String(paramName || '').toLowerCase();
        var ep = String(endpoint || '').toLowerCase();

        if (p === 'url') {
          if (ep.includes('spotify')) return 'https://open.spotify.com/track/2QIQ7lvDo8swScPDF1C3Jf';
          if (ep.includes('tiktok')) return 'https://www.tiktok.com/@tiktok/video/0000000000000000000';
          if (ep.includes('youtube') || ep.includes('yt')) return 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
          return 'https://example.com';
        }
        if (p === 'q' || p === 'query' || p === 'search') return 'jagoan project';
        if (p === 'text' || p === 'prompt' || p === 'message') return 'Halo Jagoan Project';
        if (p === 'post_link' || p === 'link') return 'https://whatsapp.com/channel/0029VanhMDo42DcjiRGJOc2m/454';
        if (p === 'emoji' || p === 'emojis' || p === 'reacts') return '🥳,😍,🥰';
        if (p === 'id') return '1';
        if (p.includes('name')) return 'jagoan';
        return '';
      }

      function renderSidebarCats() {
        return;
      }

      function getDocHash(catName, ei) {
        return '#doc=' + encodeURIComponent(catName) + '|' + String(ei);
      }

      function setDocsHeader(title, sub, breadHtml, activeNav) {
        var pageTitle = document.getElementById('pageTitle');
        var pageSub = document.getElementById('pageSub');
        var breadWrap = document.getElementById('docsBreadWrap');
        if (pageTitle) pageTitle.textContent = title || 'Jagoan Project API Docs';
        if (pageSub) pageSub.textContent = sub || '';
        if (breadWrap) {
          breadWrap.innerHTML = '';
          breadWrap.style.display = 'none';
        }
        Array.from(document.querySelectorAll('[data-docs-nav]')).forEach(function(el){
          el.classList.toggle('active', el.getAttribute('data-docs-nav') === activeNav);
        });
      }

      function renderCategoryGrid() {
        var host = document.getElementById('catGrid');
        if (!host) return;
        var html = '';
        Object.keys(tags).forEach(function(cat){
          var count = (tags[cat] || []).length;
          html += '<div class="cat-tile" data-cat="'+esc(cat)+'">' +
                    '<div>' +
                      '<div class="ct-name">'+esc(cat)+'</div>' +
                      '<div class="ct-count">'+count+' Endpoints</div>' +
                    '</div>' +
                    '<div class="ct-icon"><i class="fa-solid '+catIcon(cat)+'"></i></div>' +
                  '</div>';
        });
        host.innerHTML = html;
        Array.from(host.querySelectorAll('.cat-tile')).forEach(function(el){
          el.addEventListener('click', function(){
            var c = el.getAttribute('data-cat') || '';
            location.hash = '#cat=' + encodeURIComponent(c);
          });
        });
      }

      function getFeatureExclusiveBadgeHtml(item) {
        if (!(item && item.featureExclusive === true)) return '';
        return '<span class="doc-exclusive-badge"><i class="fa-solid fa-gem"></i>eksklusif</span>';
      }

      function getFeatureBadgeHtml(item) {
        var enabled = !(item && item.featureEnabled === false);
        return '<span class="doc-status-badge ' + (enabled ? 'active' : 'disabled') + '"><i class="fa ' + (enabled ? 'fa-circle-check' : 'fa-circle-xmark') + '"></i>' + (enabled ? 'aktif' : 'disable') + '</span>' + getFeatureExclusiveBadgeHtml(item);
      }

      function getFeatureMaintenanceHtml(item) {
        var msg = esc((item && item.maintenanceMessage) || 'Fitur sedang dimatikan, kemungkinan sedang maintenance.');
        return '<div class="maintenance-box">' +
          '<div class="maintenance-title"><i class="fa-solid fa-screwdriver-wrench"></i><span>Fitur sedang dimatikan</span></div>' +
          '<div class="maintenance-sub">' + msg + '</div>' +
        '</div>';
      }

      function buildRequestFields(item, ei) {
        var authField = getAuthFieldName(item);
        var authLabel = getAuthFieldLabel(item);
        var authValue = getSavedKeyOrPlaceholder(item);
        var fields = '<div class="field">' +
          '<div class="flabel">'+authLabel+'<span class="req">*</span></div>' +
          '<input class="fi apiKeyField" type="password" name="'+authField+'" placeholder="'+getAuthPlaceholder(item)+'" value="'+esc(authValue)+'" required>' +
          '<div class="fhint">'+esc(getAuthHintText(item))+'</div>' +
        '</div>';
        if (item && item.featureExclusive === true) {
          fields += '<div class="fhint" style="margin:-4px 0 12px;color:var(--accent)"><i class="fa-solid fa-gem"></i> Fitur eksklusif ini memakai access key, bukan limit request API biasa.</div>';
        }
        if (item.params && item.params.length) {
          item.params.forEach(function(param){
            var dv = guessDefaultValue(item.endpoint, param.name);
            fields += '<div class="field">' +
              '<div class="flabel">'+esc(String(param.name||'').toUpperCase())+(param.required ? '<span class="req">*</span>' : '')+'</div>' +
              '<input class="fi" type="text" name="'+esc(param.name||'')+'" placeholder="'+esc(param.description||'')+'" value="'+esc(dv)+'"'+(param.required?' required':'')+'>' +
              (param.description ? '<div class="fhint">'+esc(param.description)+'</div>' : '') +
            '</div>';
          });
        }
        return fields;
      }

      function renderEndpoints(catName) {
        var list = document.getElementById('endpointList');
        if (!list) return;
        var items = tags[catName] || [];
        var html = '';
        items.forEach(function(item, ei){
          html += '<button class="doc-endpoint-card" type="button" data-doc-open="'+esc(catName)+'" data-doc-index="'+ei+'">' +
                    '<div class="doc-endpoint-card-left">' +
                      '<span class="doc-endpoint-method">'+esc(item.method||'GET')+'</span>' +
                      '<div>' +
                        '<div class="doc-endpoint-name-row"><strong>'+esc(item.name||'')+'</strong>'+getFeatureBadgeHtml(item)+'</div>' +
                        '<div class="doc-endpoint-path">'+esc(item.endpoint||'')+'</div>' +
                      '</div>' +
                    '</div>' +
                    '<i class="fa-solid fa-chevron-right"></i>' +
                  '</button>';
        });
        list.innerHTML = html || '<div class="no-results" style="display:block"><p>Belum ada endpoint di kategori ini.</p></div>';
        Array.from(list.querySelectorAll('[data-doc-open]')).forEach(function(btn){
          btn.addEventListener('click', function(){
            var c = btn.getAttribute('data-doc-open') || catName;
            var idx = Number(btn.getAttribute('data-doc-index') || 0);
            location.hash = getDocHash(c, idx);
          });
        });
      }

      function bindDocDetailUi(root) {
        root = root || document;
        Array.from(root.querySelectorAll('[data-doc-open]')).forEach(function(btn){
          if (btn.__jgDocBound) return;
          btn.__jgDocBound = true;
          btn.addEventListener('click', function(){
            var c = btn.getAttribute('data-doc-open') || '';
            var idx = Number(btn.getAttribute('data-doc-index') || 0);
            location.hash = getDocHash(c, idx);
          });
        });
        Array.from(root.querySelectorAll('.doc-detail-tab-btn')).forEach(function(btn){
          if (btn.__jgDocTabBound) return;
          btn.__jgDocTabBound = true;
          btn.addEventListener('click', function(){
            var tab = btn.getAttribute('data-doc-tab') || 'json';
            var group = btn.getAttribute('data-doc-tab-group') || '';
            Array.from(root.querySelectorAll('.doc-detail-tab-btn[data-doc-tab-group="'+group+'"]')).forEach(function(el){
              el.classList.toggle('active', el === btn);
            });
            Array.from(root.querySelectorAll('.doc-detail-panel[data-doc-panel-group="'+group+'"]')).forEach(function(panel){
              panel.style.display = panel.getAttribute('data-doc-panel') === tab ? 'block' : 'none';
            });
          });
        });
        Array.from(root.querySelectorAll('[data-report-open]')).forEach(function(btn){
          if (btn.__jgReportBound) return;
          btn.__jgReportBound = true;
          btn.addEventListener('click', function(){
            var catName = btn.getAttribute('data-report-cat') || '';
            var idx = Number(btn.getAttribute('data-report-index') || 0);
            if (window.__jgOpenReportModal) window.__jgOpenReportModal(catName, idx);
          });
        });
        Array.from(root.querySelectorAll('[data-doc-jump-json]')).forEach(function(btn){
          if (btn.__jgDocJumpBound) return;
          btn.__jgDocJumpBound = true;
          btn.addEventListener('click', function(){
            var group = btn.getAttribute('data-doc-jump-json') || '';
            if (!group) return;
            Array.from(root.querySelectorAll('.doc-detail-tab-btn[data-doc-tab-group="'+group+'"]')).forEach(function(tabBtn){
              tabBtn.classList.toggle('active', tabBtn.getAttribute('data-doc-tab') === 'json');
            });
            Array.from(root.querySelectorAll('.doc-detail-panel[data-doc-panel-group="'+group+'"]')).forEach(function(panel){
              panel.style.display = panel.getAttribute('data-doc-panel') === 'json' ? 'block' : 'none';
            });
          });
        });
        bindCodeTabs(root);
      }

      function renderDocDetail(catName, ei) {
        var host = document.getElementById('docDetailWrap');
        if (!host) return;
        var items = tags[catName] || [];
        var item = items[ei];
        if (!item) {
          host.innerHTML = '<div class="no-results" style="display:block"><p>Dokumentasi endpoint tidak ditemukan.</p></div>';
          return;
        }
        var rightTop = '<div class="doc-code-path"><span class="doc-code-method">'+esc(item.method||'GET')+'</span><code>'+esc(item.endpoint||'')+'</code></div>';
        var formHtml = item.featureEnabled === false
          ? getFeatureMaintenanceHtml(item)
          : ('<form id="frm-0-'+ei+'" onsubmit="execReq(event,0,'+ei+',&quot;'+esc(item.method||'GET')+'&quot;,&quot;'+esc(item.endpoint||'')+'&quot;)">' +
               buildRequestFields(item, ei) +
               '<div class="form-acts">' +
                 '<button class="btn-exec" type="submit">Jalankan</button>' +
                 '<button class="btn-clr" type="button" onclick="clearFields(0,'+ei+')">Clear</button>' +
               '</div>' +
             '</form>');
        var reportButtonHtml = item.featureEnabled === false
          ? ''
          : '<button class="doc-report-badge" type="button" data-report-open="1" data-report-cat="'+esc(catName)+'" data-report-index="'+ei+'"><i class="fa-solid fa-bug"></i><span>LAPOR</span></button>';
        var responseTimerHtml = item.featureEnabled === false
          ? ''
          : '<span class="doc-runtime-pill" id="docRuntime-0-'+ei+'" style="display:none"></span>';
        host.innerHTML = '' +
          '<div class="doc-detail-head">' +
            '<button class="back-btn" id="backToCategory"><i class="fa fa-arrow-left"></i> Back to '+esc(catName)+'</button>' +
          '</div>' +
          '<section class="doc-hero-panel">' +
            '<div>' +
              '<div class="doc-title-row"><h2>'+esc(item.name||'')+'</h2>'+getFeatureBadgeHtml(item)+reportButtonHtml+responseTimerHtml+'</div>' +
              (item.featureExclusive === true ? '<div class="fhint" style="margin-bottom:12px;color:var(--accent)"><i class="fa-solid fa-gem"></i> Endpoint eksklusif. Gunakan access key dan saldo akan berkurang 1 tiap request.</div>' : '') +
              '<p>'+esc(item.description || 'Dokumentasi endpoint API.')+'</p>' +
            '</div>' + rightTop +
          '</section>' +
          '<section class="doc-detail-content doc-detail-content--solo">' +
            '<div class="doc-request-card">' +
              '<div class="doc-section-title">FORM PERMINTAAN</div>' +
              '<div class="doc-param-wrap">' + formHtml + '</div>' +
            '</div>' +
            '<div class="doc-tabs-card">' +
              '<div class="doc-tabs-head">' +
                '<button class="doc-detail-tab-btn active" type="button" data-doc-tab-group="doc-'+ei+'" data-doc-tab="json">RESPONS JSON</button>' +
                '<button class="doc-detail-tab-btn" type="button" data-doc-tab-group="doc-'+ei+'" data-doc-tab="preview">PRATINJAU</button>' +
                '<button class="doc-detail-tab-btn" type="button" data-doc-tab-group="doc-'+ei+'" data-doc-tab="code">CONTOH KODE</button>' +
              '</div>' +
              '<div class="doc-detail-panel" data-doc-panel-group="doc-'+ei+'" data-doc-panel="json">' +
                '<div class="doc-json-panel is-empty" id="docjson-0-'+ei+'">Jalankan endpoint untuk melihat response JSON.</div>' +
              '</div>' +
              '<div class="doc-detail-panel" data-doc-panel-group="doc-'+ei+'" data-doc-panel="preview" style="display:none">' +
                '<div class="doc-preview-placeholder" id="docpreview-0-'+ei+'">Jalankan endpoint untuk melihat hasil pratinjau.</div>' +
              '</div>' +
              '<div class="doc-detail-panel" data-doc-panel-group="doc-'+ei+'" data-doc-panel="code" style="display:none">' +
                buildSampleTabs(0, ei, item) +
              '</div>' +
            '</div>' +
          '</section>';
        var back = document.getElementById('backToCategory');
        if (back && !back.__jgBound) {
          back.__jgBound = true;
          back.addEventListener('click', function(){ location.hash = '#cat=' + encodeURIComponent(catName); });
        }
        bindDocDetailUi(host);
        try {
          var k = localStorage.getItem('kzz-apikey') || '';
          Array.from(host.querySelectorAll('.apiKeyField')).forEach(function(inp){ if (!inp.value) inp.value = k; });
        } catch(e) {}
      }

      function showView(which) {
        var vCats = document.getElementById('viewCategories');
        var vCat = document.getElementById('viewCategory');
        var vDoc = document.getElementById('viewDocDetail');
        var vProf = document.getElementById('viewProfile');
        var vChangelog = document.getElementById('viewChangelog');
        var vReset = document.getElementById('viewReset');
        var docsHeader = document.querySelector('.docs-header');
        if (vCats) vCats.style.display = (which==='cats') ? 'block' : 'none';
        if (vCat) vCat.style.display = (which==='cat') ? 'block' : 'none';
        if (vDoc) vDoc.style.display = (which==='doc') ? 'block' : 'none';
        if (vProf) vProf.style.display = (which==='profile') ? 'block' : 'none';
        if (vChangelog) vChangelog.style.display = (which==='changelog') ? 'block' : 'none';
        if (vReset) vReset.style.display = (which==='reset') ? 'block' : 'none';
        if (docsHeader) docsHeader.style.display = (which === 'doc') ? 'none' : '';
      }

      function route() {
        var h = String(location.hash || '');
        if (h.startsWith('#reset')) {
          showView('reset');
          if (window.__jgDocsRenderReset) window.__jgDocsRenderReset();
          return;
        }
        if (h.startsWith('#changelog')) {
          showView('changelog');
          setDocsHeader('Changelog', 'Riwayat update admin selama 30 hari terakhir.', '<span><i class="fa-regular fa-house"></i> Beranda</span><span>&bull;</span><b id="docsBreadLabel">Changelog</b>', 'changelog');
          if (window.__JG_CHANGELOG_CACHE__) renderUserChangelog(window.__JG_CHANGELOG_CACHE__);
          return;
        }
        if (h.startsWith('#profile')) {
          showView('profile');
          setDocsHeader('Profile', 'Informasi akun & limit penggunaan.', '<span><i class="fa-regular fa-house"></i> Beranda</span><span>&bull;</span><b id="docsBreadLabel">Profile</b>', 'profile');
          return;
        }
        if (h.startsWith('#doc=')) {
          var raw = '';
          try { raw = decodeURIComponent(h.slice(5)); } catch(e){ raw = h.slice(5); }
          var sp = raw.lastIndexOf('|');
          var catName = sp >= 0 ? raw.slice(0, sp) : raw;
          var ei = sp >= 0 ? Number(raw.slice(sp + 1) || 0) : 0;
          if (!tags[catName] || !tags[catName][ei]) { location.hash = '#docs'; return; }
          showView('doc');
          var item = tags[catName][ei];
          setDocsHeader(item.name || 'Dokumentasi Endpoint', item.description || 'Dokumentasi endpoint API.', '<span><i class="fa-regular fa-house"></i> Beranda</span><span>&bull;</span><span>API Reference</span><span>&bull;</span><b id="docsBreadLabel">Playground</b>', 'docs');
          renderDocDetail(catName, ei);
          try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch(e) {}
          return;
        }
        if (h.startsWith('#cat=')) {
          var cat = '';
          try { cat = decodeURIComponent(h.slice(5)); } catch(e){ cat = h.slice(5); }
          if (!tags[cat]) { location.hash = '#docs'; return; }
          showView('cat');
          var t = document.getElementById('catTitle'); if (t) t.textContent = cat;
          setDocsHeader(cat, 'Daftar endpoint di kategori ini.', '<span><i class="fa-regular fa-house"></i> Beranda</span><span>&bull;</span><b id="docsBreadLabel">API Reference</b>', 'docs');
          renderEndpoints(cat);
          try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch(e) {}
          return;
        }
        if (h.startsWith('#docs') || h.startsWith('#reference')) {
          showView('cats');
          setDocsHeader('Dokumentasi API', 'Pilih dokumentasi API di bawah ini untuk melihat daftar endpoint.', '<span><i class="fa-regular fa-house"></i> Beranda</span><span>&bull;</span><b id="docsBreadLabel">Dokumentasi</b>', 'docs');
          return;
        }
        showView('profile');
        setDocsHeader('Profile', 'Informasi akun & limit penggunaan.', '<span><i class="fa-regular fa-house"></i> Beranda</span><span>&bull;</span><b id="docsBreadLabel">Profile</b>', 'profile');
      }

      // Scroll-to-top floating button
      (function bindScrollTop(){
        var btn = document.getElementById('scrollTopBtn');
        if (!btn || btn.__jgBound) return;
        btn.__jgBound = true;

        function onScroll(){
          var y = window.pageYOffset || document.documentElement.scrollTop || 0;
          if (y > 260) btn.classList.add('show'); else btn.classList.remove('show');
        }
        window.addEventListener('scroll', onScroll, { passive:true });
        onScroll();

        btn.addEventListener('click', function(){
          try { window.scrollTo({ top: 0, behavior: 'smooth' }); }
          catch(e){ window.scrollTo(0,0); }
        });
      })();

      // bind nav buttons
      var back = document.getElementById('backToCats');
      if (back && !back.__jgBound) {
        back.__jgBound = true;
        back.addEventListener('click', function(){ location.hash='#docs'; });
      }
      var profBtn = document.getElementById('btnProfile');
      if (profBtn && !profBtn.__jgBound) {
        profBtn.__jgBound = true;
        profBtn.addEventListener('click', function(){ location.hash = '#profile'; });
      }
      Array.from(document.querySelectorAll('.aly-nav-link,[data-docs-nav],.side-cat')).forEach(function(el){
        if (el.__jgDocsNavBound) return;
        el.__jgDocsNavBound = true;
        el.addEventListener('click', function(){
          if (docsApp) {
            if (isMobileSidebarMode()) {
              closeMobileSidebar();
            } else if (window.innerWidth <= 980) {
              docsApp.classList.add('sidebar-collapsed');
              localStorage.setItem('jg-docs-sidebar-collapsed', '1');
              syncSidebarState(true);
            }
          }
        });
      });
      var backChangelog = document.getElementById('backFromChangelog');
      if (backChangelog && !backChangelog.__jgBound) {
        backChangelog.__jgBound = true;
        backChangelog.addEventListener('click', function(){ location.hash = '#docs'; });
      }
      var backProf = document.getElementById('backFromProfile');
      if (backProf && !backProf.__jgBound) {
        backProf.__jgBound = true;
        backProf.addEventListener('click', function(){ location.hash = '#docs'; });
      }

      // render
      renderSidebarCats();
      renderCategoryGrid();
      route();

      if (!window.__jgHashBound) {
        window.__jgHashBound = true;
        window.addEventListener('hashchange', route);
      }
    };
  })();

  // Search behavior (legacy vs new docs)
  var __searchInput = document.getElementById('searchInput');
  if (__searchInput) {
    var isNewDocs = !!document.getElementById('catGrid');
    if (!isNewDocs) {
      // legacy search across all endpoints
      __searchInput.addEventListener('input', function () {
        var q = this.value.toLowerCase();
        var items = document.querySelectorAll('.ep-item');
        var groups = document.querySelectorAll('.cat-group');
        var vis = 0;

        items.forEach(function (item) {
          var path = (item.dataset.path || '').toLowerCase();
          var name = (item.dataset.name || '').toLowerCase();
          var match = !q || path.includes(q) || name.includes(q);
          item.style.display = match ? '' : 'none';
          if (match) vis++;
        });

        groups.forEach(function (g) {
          var any = Array.from(g.querySelectorAll('.ep-item')).some(function (i) {
            return i.style.display !== 'none';
          });
          g.style.display = any ? '' : 'none';
          if (q && any) {
            var idx = g.dataset.ci;
            var body = document.getElementById('cb-' + idx);
            var chev = document.getElementById('cc-' + idx);
            if (body && !body.classList.contains('open')) {
              body.classList.add('open');
              if (chev) chev.classList.add('open');
            }
          }
        });

        var __noResults = document.getElementById('noResults');
        if (__noResults) __noResults.style.display = (!q || vis > 0) ? 'none' : 'block';
      });
    } else {
      // new docs: search across ALL categories (quick find tag)
      __searchInput.addEventListener('input', function () {
        var q = String(this.value || '').toLowerCase().trim();
        // If empty, go back to current route (categories)
        if (!q) {
          if (location.hash && location.hash.startsWith('#search=')) location.hash = '#docs';
          return;
        }
        // route will render results
        location.hash = '#search=' + encodeURIComponent(q);
      });
    }
  }

  // Init auth gate setelah DOM siap
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAuthGate);
  } else {
    initAuthGate();
  }
})();
