(function () {
  'use strict';

  function setTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    var icon = document.getElementById('themeIcon');
    if (icon) icon.className = t === 'dark' ? 'fa fa-moon' : 'fa fa-sun';
    try { localStorage.setItem('jg-theme', t); } catch (e) {}
  }

  // Default theme can be defined per-page via <html data-theme="...">.
  // If the user has explicitly chosen a theme before (stored), honor it.
  var savedTheme = 'light';
  try {
    savedTheme = localStorage.getItem('jg-theme') || document.documentElement.getAttribute('data-theme') || 'light';
  } catch (e) {
    savedTheme = document.documentElement.getAttribute('data-theme') || 'light';
  }
  setTheme(savedTheme);

  var themeBtn = document.getElementById('themeBtn');
  if (themeBtn) themeBtn.addEventListener('click', function () {
    var cur = document.documentElement.getAttribute('data-theme') || 'light';
    setTheme(cur === 'dark' ? 'light' : 'dark');
  });

  // Center modal menu
  var hamburger = document.getElementById('hamburgerBtn');
  var menuOverlay = document.getElementById('menuOverlay');
  var menuCloseBtn = document.getElementById('menuCloseBtn');

  function openMenu() {
    if (!menuOverlay) return;
    menuOverlay.classList.add('open');
    menuOverlay.setAttribute('aria-hidden', 'false');
  }
  function closeMenu() {
    if (!menuOverlay) return;
    menuOverlay.classList.remove('open');
    menuOverlay.setAttribute('aria-hidden', 'true');
  }

  if (hamburger) hamburger.addEventListener('click', function (e) {
    e.stopPropagation();
    openMenu();
  });
  if (menuCloseBtn) menuCloseBtn.addEventListener('click', function () { closeMenu(); });
  if (menuOverlay) menuOverlay.addEventListener('click', function (e) {
    if (e.target === menuOverlay) closeMenu();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeMenu();
  });



function getUserTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Makassar';
  } catch (e) {
    return 'Asia/Makassar';
  }
}

function getTimeZoneLabel(timeZone) {
  var tz = String(timeZone || '').trim();
  if (tz === 'Asia/Jakarta') return 'WIB';
  if (tz === 'Asia/Makassar') return 'WITA';
  if (tz === 'Asia/Jayapura') return 'WIT';

  var offsetMinutes = -new Date().getTimezoneOffset();
  if (offsetMinutes === 420) return 'WIB';
  if (offsetMinutes === 480) return 'WITA';
  if (offsetMinutes === 540) return 'WIT';

  var sign = offsetMinutes >= 0 ? '+' : '-';
  var abs = Math.abs(offsetMinutes);
  var hours = String(Math.floor(abs / 60)).padStart(2, '0');
  var mins = String(abs % 60).padStart(2, '0');
  return 'UTC' + sign + hours + ':' + mins;
}

function formatClockInZone(date, timeZone) {
  if (!date || isNaN(date.getTime())) return '--:--';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(date);
  } catch (e) {
    return '--:--';
  }
}

function formatFreeLimitResetMeta(data) {
  var resetIso = data && (data.resetAtIso || data.nextResetAt || data.resetAtUTC || data.resetAtUtc) ? String(data.resetAtIso || data.nextResetAt || data.resetAtUTC || data.resetAtUtc) : '';
  var fallback = data && data.resetAt ? String(data.resetAt) : '00:00 WITA';
  var userZone = getUserTimeZone();
  var userZoneLabel = getTimeZoneLabel(userZone);

  if (!resetIso) {
    return {
      resetIso: '',
      countdown: fallback,
      localResetLabel: fallback,
      baseResetLabel: fallback,
      userZoneLabel: userZoneLabel
    };
  }

  var resetDate = new Date(resetIso);
  if (isNaN(resetDate.getTime())) {
    return {
      resetIso: '',
      countdown: fallback,
      localResetLabel: fallback,
      baseResetLabel: fallback,
      userZoneLabel: userZoneLabel
    };
  }

  return {
    resetIso: resetDate.toISOString(),
    countdown: formatCountdown(resetDate.getTime() - Date.now()),
    localResetLabel: formatClockInZone(resetDate, userZone) + ' ' + userZoneLabel,
    baseResetLabel: formatClockInZone(resetDate, 'Asia/Makassar') + ' WITA',
    userZoneLabel: userZoneLabel
  };
}

function formatCountdown(diffMs) {
  var diff = Math.max(0, Number(diffMs || 0));
  var totalSec = Math.floor(diff / 1000);
  var hours = Math.floor(totalSec / 3600);
  var mins = Math.floor((totalSec % 3600) / 60);
  var secs = totalSec % 60;
  return String(hours).padStart(2, '0') + ':' + String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
}

function updateFreeLimitCountdowns() {
  var nodes = document.querySelectorAll('[data-free-limit-countdown]');
  if (!nodes.length) return;

  nodes.forEach(function (node) {
    var resetIso = node.getAttribute('data-reset-at-iso') || '';
    var fallback = node.getAttribute('data-reset-fallback') || '00:00 WITA';
    var noteNode = node.parentElement ? node.parentElement.querySelector('[data-free-limit-reset-note]') : null;

    if (!resetIso) {
      node.textContent = fallback;
      if (noteNode && !noteNode.textContent) noteNode.textContent = 'Waktu reset limit free.';
      return;
    }

    var target = new Date(resetIso);
    if (isNaN(target.getTime())) {
      node.textContent = fallback;
      if (noteNode && !noteNode.textContent) noteNode.textContent = 'Waktu reset limit free.';
      return;
    }

    node.textContent = formatCountdown(target.getTime() - Date.now());
  });
}

function startFreeLimitCountdownLoop() {
  if (window.__freeLimitCountdownTimer) return;
  updateFreeLimitCountdowns();
  window.__freeLimitCountdownTimer = setInterval(updateFreeLimitCountdowns, 1000);
}

function renderFreeLimitWidget(el, data) {
  if (!el || !data || data.status !== true) return;
  var used = (typeof data.quotaUsed === 'number') ? data.quotaUsed : Number(data.quotaUsed || 0);
  var limit = (typeof data.quotaLimit === 'number') ? data.quotaLimit : Number(data.quotaLimit || 0);
  var remaining = Math.max(0, limit - used);
  var progress = limit > 0 ? Math.max(0, Math.min(100, (used / limit) * 100)) : 0;
  var resetMeta = formatFreeLimitResetMeta(data);
  var mode = el.getAttribute('data-free-limit-widget') || 'panel';
  var progressLabel = progress.toFixed(1);

  if (mode === 'kpi') {
    el.classList.add('kpi', 'free-limit-kpi');
    el.innerHTML = '' +
      '<div class="k">FreeLimit</div>' +
      '<div class="v">' + remaining + '/' + limit + '</div>' +
      '<div class="s">Terpakai ' + used + ' • Reset <span data-free-limit-countdown data-reset-at-iso="' + resetMeta.resetIso + '" data-reset-fallback="' + resetMeta.baseResetLabel + '">' + resetMeta.countdown + '</span></div>';
    el.title = 'FreeLimit tersisa ' + remaining + ' dari ' + limit;
    startFreeLimitCountdownLoop();
    return;
  }

  el.innerHTML = '' +
    '<div class="free-limit-panel">' +
      '<div class="free-limit-panel-head">' +
        '<div class="free-limit-panel-title"><i class="fa fa-bolt"></i><span>FreeLimit</span></div>' +
        '<div class="free-limit-live"><span class="free-limit-live-dot"></span><span>Live Update</span></div>' +
      '</div>' +
      '<div class="free-limit-grid">' +
        '<div class="free-limit-stat free-limit-stat-emphasis">' +
          '<div class="free-limit-stat-label">Sisa</div>' +
          '<div class="free-limit-stat-value">' + remaining + '</div>' +
          '<div class="free-limit-stat-sub">Tersisa dari total ' + limit + '</div>' +
        '</div>' +
        '<div class="free-limit-stat">' +
          '<div class="free-limit-stat-label">Terpakai</div>' +
          '<div class="free-limit-stat-value">' + used + '</div>' +
          '<div class="free-limit-stat-sub">Sudah dipakai hari ini</div>' +
        '</div>' +
        '<div class="free-limit-stat free-limit-stat-reset">' +
          '<div class="free-limit-stat-label">Reset</div>' +
          '<div class="free-limit-stat-value free-limit-countdown" data-free-limit-countdown data-reset-at-iso="' + resetMeta.resetIso + '" data-reset-fallback="' + resetMeta.baseResetLabel + '">' + resetMeta.countdown + '</div>' +
          '<div class="free-limit-stat-sub" data-free-limit-reset-note>Reset lokal ' + resetMeta.localResetLabel + ' • Patokan ' + resetMeta.baseResetLabel + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="free-limit-progress">' +
        '<div class="free-limit-progress-head"><span>Pemakaian Quota</span><b>' + progressLabel + '%</b></div>' +
        '<div class="bar"><span style="width:' + progressLabel + '%"></span></div>' +
        '<div class="free-limit-progress-meta"><span>' + used + ' / ' + limit + ' quota terpakai</span><span>' + remaining + ' quota tersisa</span></div>' +
      '</div>' +
    '</div>';

  startFreeLimitCountdownLoop();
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

})();
