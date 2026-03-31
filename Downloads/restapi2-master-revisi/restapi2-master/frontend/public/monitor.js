(function () {
  function $(id) { return document.getElementById(id); }

  function pct(v) {
    if (v === null || v === undefined || isNaN(v)) return '0%';
    return (Math.round(v * 1000) / 10).toFixed(1) + '%';
  }

  function clsForRate(p) {
    if (p >= 0.9) return { text: 'OK', cls: 'ok' };
    if (p >= 0.75) return { text: 'Warn', cls: 'warn' };
    return { text: 'Bad', cls: 'bad' };
  }

  function statusChip(v) {
    if (v >= 200 && v < 400) return 'ok';
    if (v >= 400 && v < 500) return 'warn';
    return 'bad';
  }

  function renderFeed(rows) {
    var tb = $('monFeedBody');
    if (!tb) return;
    if (!rows || !rows.length) {
      tb.innerHTML = '<tr><td colspan="4" class="mini">Belum ada request API</td></tr>';
      return;
    }
    tb.innerHTML = rows.map(function (r) {
      var stCls = statusChip(Number(r.status || 0));
      var stCell = '<td class="feed-status ' + stCls + '">' + (r.status || '-') + '</td>';
      return '<tr>' +
        '<td><span class="pill">' + esc(r.method || '-') + '</span></td>' +
        '<td><code>' + esc(r.endpoint || '-') + '</code></td>' +
        stCell +
        '<td>' + Number(r.timeMs || 0) + 'ms</td>' +
      '</tr>';
    }).join('');
  }

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatActivityDay(dayIso) {
    if (!dayIso) return 'Hari ini (WITA)';
    var d = new Date(dayIso + 'T00:00:00+08:00');
    if (isNaN(d.getTime())) return dayIso + ' (WITA)';
    return d.toLocaleDateString('id-ID', { timeZone: 'Asia/Makassar', day: '2-digit', month: 'long', year: 'numeric' }) + ' (WITA)';
  }

  function formatResetAt(iso) {
    if (!iso) return 'Reset 00.00 WITA';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return 'Reset 00.00 WITA';
    return 'Reset ' + d.toLocaleString('id-ID', { timeZone: 'Asia/Makassar', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' WITA';
  }

  function avatarFallback(name) {
    var v = String(name || '?').trim();
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><rect width="96" height="96" rx="48" fill="#e5e7eb"/><text x="48" y="56" text-anchor="middle" font-size="34" font-family="Arial, sans-serif" fill="#111827">' +
      esc(v.charAt(0).toUpperCase() || '?') +
      '</text></svg>'
    );
  }

  function renderActiveUsers(rows, dayIso, resetAtIso) {
    var wrap = $('monActiveUsers');
    if (!wrap) return;
    setText('monActivityDay', formatActivityDay(dayIso));
    setText('monActivityReset', formatResetAt(resetAtIso));
    if (!rows || !rows.length) {
      wrap.innerHTML = '<div class="activity-empty">Belum ada data user aktif hari ini.</div>';
      return;
    }
    wrap.innerHTML = rows.map(function (r, idx) {
      var name = r.username || r.displayName || 'User';
      var role = r.role || '-';
      var avatar = r.avatarUrl || avatarFallback(name);
      var hits = Number(r.hits || 0);
      return '<div class="activity-item">' +
        '<div class="activity-rank">' + (r.rank || (idx + 1)) + '</div>' +
        '<img class="activity-avatar" src="' + esc(avatar) + '" alt="' + esc(name) + '" referrerpolicy="no-referrer">' +
        '<div class="activity-body">' +
          '<div class="activity-name">' + esc(name) + '</div>' +
          '<div class="activity-role">' + esc(role) + '</div>' +
        '</div>' +
        '<div class="activity-hits"><span>Jumlah hit</span><b>' + hits + '</b></div>' +
      '</div>';
    }).join('');
  }

  function renderTop(rows) {
    var tb = $('monTopBody');
    if (!tb) return;
    if (!rows || !rows.length) {
      tb.innerHTML = '<tr><td colspan="2" class="mini">Belum ada data</td></tr>';
      return;
    }
    tb.innerHTML = rows.map(function (r) {
      return '<tr><td><code>' + esc(r.endpoint || '-') + '</code></td><td><b>' + Number(r.hits || 0) + '</b></td></tr>';
    }).join('');
  }

  function setBar(id, percent) {
    var el = $(id);
    if (!el) return;
    var p = Math.max(0, Math.min(100, Number(percent || 0)));
    el.style.width = p + '%';
  }

  function setText(id, val) {
    var el = $(id);
    if (el) el.textContent = val;
  }

  function setHTML(id, html) {
    var el = $(id);
    if (el) el.innerHTML = html;
  }

  var __monitorPollInterval = null;

  function startMonitorPolling() {
    if (__monitorPollInterval) return;
    tick();
    __monitorPollInterval = setInterval(tick, 2000);
  }

  async function tick() {
    try {
      var r = await fetch((window.API_BASE||'') + '/api/monitor/stats');
      var j = await r.json();
      if (!j || !j.status) return;

      setText('monLifetime', String(j.lifetimeRequests || 0));
      setText('monLatency', String(j.avgLatencyMs || 0) + 'ms');
      setText('monEndpoints', String(j.endpoints || 0));

      var sr = Number(j.successRate || 0);
      setText('monSuccess', pct(sr));
      var er = Math.max(0, 1 - sr);
      var chip = clsForRate(sr);
      setHTML('monSuccessSub', '<span class="' + chip.cls + '">' + chip.text + '</span> · ' + (Math.round(er * 1000) / 10).toFixed(1) + '% error · ' + esc(j.successRateDayWita || j.activityDayWita || 'hari ini') + ' (WITA)');

      // environment
      setText('envPlatform', (j.environment && j.environment.platform) ? j.environment.platform : '-');
      setText('envNode', (j.environment && j.environment.node) ? j.environment.node : '-');
      setText('envRuntime', (j.environment && j.environment.runtime) ? j.environment.runtime : '-');

      // resource
      var cpu = (j.resource && j.resource.cpuPercent != null) ? Number(j.resource.cpuPercent) : 0;
      setText('monCpuVal', cpu.toFixed(1) + '%');
      setText('monCpuStatus', cpu < 20 ? 'Idle' : (cpu < 70 ? 'Normal' : 'High'));
      setBar('monCpuBar', cpu);

      var ram = j.resource && j.resource.ram ? j.resource.ram : null;
      if (ram) {
        setText('monRamLabel', 'RAM (' + (ram.usedMB || 0) + '/' + (ram.totalMB || 0) + ' MB)');
        var rp = Number(ram.percent || 0);
        setText('monRamVal', rp.toFixed(1) + '%');
        var rs = rp < 70 ? { t: 'Normal', c: 'mini' } : (rp < 90 ? { t: 'Warn', c: 'mini warn' } : { t: 'High', c: 'mini bad' });
        var el = $('monRamStatus');
        if (el) {
          el.className = rs.c;
          el.textContent = rs.t;
        }
        setBar('monRamBar', rp);
      }

      var disk = j.resource && j.resource.disk ? j.resource.disk : null;
      if (disk) {
        setText('monDiskLabel', 'Disk (' + (disk.usedGb || 0) + 'G/' + (disk.totalGb || 0) + 'G)');
        var dp = Number(disk.percent || 0);
        setText('monDiskVal', dp.toFixed(1) + '%');
        var ds = dp < 70 ? { t: 'Normal', c: 'mini' } : (dp < 90 ? { t: 'Warn', c: 'mini warn' } : { t: 'High', c: 'mini bad' });
        var el2 = $('monDiskStatus');
        if (el2) {
          el2.className = ds.c;
          el2.textContent = ds.t;
        }
        setBar('monDiskBar', dp);
      } else {
        setText('monDiskLabel', 'Disk');
        setText('monDiskVal', '-');
        setText('monDiskStatus', '-');
        setBar('monDiskBar', 0);
      }

      renderActiveUsers(j.topActiveUsers || [], j.activityDayWita, j.resetAtWita);
      renderFeed(j.liveFeed || []);
      renderTop(j.topFeatures || []);
    } catch (e) {
      // ignore
    }
  }

  function applyStats(j) {
    if (!j || !j.status) return;

    setText('monLifetime', String(j.lifetimeRequests || 0));
    setText('monLatency', String(j.avgLatencyMs || 0) + 'ms');
    setText('monEndpoints', String(j.endpoints || 0));

    var sr = Number(j.successRate || 0);
    setText('monSuccess', pct(sr));
    var er = Math.max(0, 1 - sr);
    var chip = clsForRate(sr);
    setHTML('monSuccessSub', '<span class="' + chip.cls + '">' + chip.text + '</span> · ' + (Math.round(er * 1000) / 10).toFixed(1) + '% error · ' + esc(j.successRateDayWita || j.activityDayWita || 'hari ini') + ' (WITA)');

    setText('envPlatform', (j.environment && j.environment.platform) ? j.environment.platform : '-');
    setText('envNode', (j.environment && j.environment.node) ? j.environment.node : '-');
    setText('envRuntime', (j.environment && j.environment.runtime) ? j.environment.runtime : '-');

    if (j.resource) {
      var cpu = (j.resource && j.resource.cpuPercent != null) ? Number(j.resource.cpuPercent) : 0;
      setText('monCpuVal', cpu.toFixed(1) + '%');
      setText('monCpuStatus', cpu < 20 ? 'Idle' : (cpu < 70 ? 'Normal' : 'High'));
      setBar('monCpuBar', cpu);

      var ram = j.resource && j.resource.ram ? j.resource.ram : null;
      if (ram) {
        setText('monRamLabel', 'RAM (' + (ram.usedMB || 0) + '/' + (ram.totalMB || 0) + ' MB)');
        var rp = Number(ram.percent || 0);
        setText('monRamVal', rp.toFixed(1) + '%');
        var rs = rp < 70 ? { t: 'Normal', c: 'mini' } : (rp < 90 ? { t: 'Warn', c: 'mini warn' } : { t: 'High', c: 'mini bad' });
        var el = $('monRamStatus');
        if (el) { el.className = rs.c; el.textContent = rs.t; }
        setBar('monRamBar', rp);
      }

      var disk = j.resource && j.resource.disk ? j.resource.disk : null;
      if (disk) {
        setText('monDiskLabel', 'Disk (' + (disk.usedGb || 0) + 'G/' + (disk.totalGb || 0) + 'G)');
        var dp = Number(disk.percent || 0);
        setText('monDiskVal', dp.toFixed(1) + '%');
        var ds = dp < 70 ? { t: 'Normal', c: 'mini' } : (dp < 90 ? { t: 'Warn', c: 'mini warn' } : { t: 'High', c: 'mini bad' });
        var el2 = $('monDiskStatus');
        if (el2) { el2.className = ds.c; el2.textContent = ds.t; }
        setBar('monDiskBar', dp);
      }
    }

    renderActiveUsers(j.topActiveUsers || [], j.activityDayWita, j.resetAtWita);
    renderFeed(j.liveFeed || []);
    renderTop(j.topFeatures || []);
  }

  function connectRealtime() {
    // Try WebSocket first (non-serverless). On Vercel it may fail and fallback.
    try {
      var proto = (location.protocol === 'https:') ? 'wss://' : 'ws://';
      var ws = new WebSocket(proto + location.host + '/api/monitor/ws');
      var opened = false;
      ws.onopen = function () { opened = true; };
      ws.onmessage = function (ev) {
        try {
          var msg = JSON.parse(ev.data || '{}');
          if (msg && msg.type === 'stats') applyStats(msg.data);
        } catch (e) {}
      };
      ws.onerror = function () { try { ws.close(); } catch (e) {} };
      ws.onclose = function () { if (!opened) connectSSE(); };
      setTimeout(function () { if (!opened) { try { ws.close(); } catch (e) {} } }, 800);
      return;
    } catch (e) {}

    connectSSE();
  }

  function connectSSE() {
    try {
      var es = new EventSource((window.API_BASE||'') + '/api/monitor/stream');
      es.addEventListener('stats', function (ev) {
        try {
          var j = JSON.parse(ev.data || '{}');
          applyStats(j);
        } catch (e) {}
      });
      es.onerror = function () {
        try { es.close(); } catch (e) {}
        startMonitorPolling();
      };
    } catch (e) {
      startMonitorPolling();
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    tick();
    connectRealtime();
  });
})();
