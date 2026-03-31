const express = require('express');
const { sql, ensureSchema } = require('./db');
const { requireAdmin, requireUser, send } = require('./security');

const DEFAULT_ANNOUNCEMENT_LABELS = ['Pengumuman', 'Update', 'Maintenance', 'Disable'];
const DEFAULT_CHANGELOG_LABELS = ['Maintenance', 'Update', 'New Endpoint'];
const MAX_POPUP_ITEMS = 10;
const MAX_ANNOUNCEMENT_ROWS = 100;
const MAX_CHANGELOG_ROWS = 200;

const adminRouter = express.Router();
const userRouter = express.Router();

function clampPopupMax(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 5;
  return Math.min(MAX_POPUP_ITEMS, Math.max(1, Math.floor(n)));
}

function normalizeLabels(values, fallback) {
  const arr = Array.isArray(values)
    ? values
    : String(values || '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);

  const out = [];
  const seen = new Set();
  for (const raw of arr) {
    const value = String(raw || '').trim();
    const key = value.toLowerCase();
    if (!value || seen.has(key)) continue;
    seen.add(key);
    out.push(value.slice(0, 60));
  }
  return out.length ? out : fallback.slice();
}

function trimText(value, maxLen = 5000) {
  return String(value || '').trim().slice(0, maxLen);
}

function mapAnnouncement(row) {
  return {
    id: String(row.id),
    label: String(row.label || 'Pengumuman'),
    title: String(row.title || 'Pengumuman'),
    content: String(row.content || ''),
    enabled: row.is_enabled !== false,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null
  };
}

function mapChangelog(row) {
  const createdAt = row.created_at ? new Date(row.created_at) : null;
  const expiresAt = createdAt ? new Date(createdAt.getTime() + (30 * 24 * 60 * 60 * 1000)) : null;
  return {
    id: String(row.id),
    label: String(row.label || 'Update'),
    title: row.title ? String(row.title) : '',
    content: String(row.content || ''),
    createdAt: createdAt ? createdAt.toISOString() : null,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
    expiresAt: expiresAt ? expiresAt.toISOString() : null
  };
}

async function getAnnouncementSettings() {
  await ensureSchema();
  const out = await sql`SELECT value_json FROM app_settings WHERE key='announcement_popup' LIMIT 1`;
  const raw = out.rows[0] && out.rows[0].value_json ? out.rows[0].value_json : {};
  return {
    enabled: raw.enabled !== false,
    maxItems: clampPopupMax(raw.maxItems),
    labels: normalizeLabels(raw.labels, DEFAULT_ANNOUNCEMENT_LABELS)
  };
}

async function saveAnnouncementSettings(payload) {
  const next = {
    enabled: payload.enabled !== false,
    maxItems: clampPopupMax(payload.maxItems),
    labels: normalizeLabels(payload.labels, DEFAULT_ANNOUNCEMENT_LABELS)
  };
  await sql`
    INSERT INTO app_settings (key, value_json, updated_at)
    VALUES ('announcement_popup', ${JSON.stringify(next)}::jsonb, now())
    ON CONFLICT (key)
    DO UPDATE SET value_json=EXCLUDED.value_json, updated_at=now()
  `;
  return next;
}

async function cleanupExpiredChangelogEntries() {
  await ensureSchema();
  await sql`DELETE FROM changelog_entries WHERE created_at < now() - interval '30 days'`;
}

async function listAnnouncements(limit = MAX_ANNOUNCEMENT_ROWS, enabledOnly = false) {
  await ensureSchema();
  const size = Math.min(MAX_ANNOUNCEMENT_ROWS, Math.max(1, Number(limit || MAX_ANNOUNCEMENT_ROWS)));
  const out = enabledOnly
    ? await sql`SELECT * FROM announcements WHERE is_enabled=true ORDER BY created_at DESC LIMIT ${size}`
    : await sql`SELECT * FROM announcements ORDER BY created_at DESC LIMIT ${size}`;
  return out.rows.map(mapAnnouncement);
}

async function listChangelogEntries(limit = 31) {
  await cleanupExpiredChangelogEntries();
  const size = Math.min(MAX_CHANGELOG_ROWS, Math.max(1, Number(limit || 31)));
  const out = await sql`SELECT * FROM changelog_entries ORDER BY created_at DESC LIMIT ${size}`;
  return out.rows.map(mapChangelog);
}

adminRouter.use(requireAdmin);
userRouter.use(requireUser);

adminRouter.get('/settings', async (req, res) => {
  try {
    const settings = await getAnnouncementSettings();
    return res.json({ status: true, settings });
  } catch (e) {
    return send(res, 500, { status: false, code: 'ANNOUNCEMENT_SETTINGS_LOAD_FAILED', tag: 'server_error', message: String(e.message || e) });
  }
});

adminRouter.patch('/settings', async (req, res) => {
  try {
    const current = await getAnnouncementSettings();
    const settings = await saveAnnouncementSettings({
      enabled: req.body && req.body.enabled !== undefined ? !!req.body.enabled : current.enabled,
      maxItems: req.body && req.body.maxItems !== undefined ? req.body.maxItems : current.maxItems,
      labels: req.body && req.body.labels !== undefined ? req.body.labels : current.labels
    });
    return res.json({ status: true, message: 'Setting popup pengumuman berhasil disimpan', settings });
  } catch (e) {
    return send(res, 500, { status: false, code: 'ANNOUNCEMENT_SETTINGS_SAVE_FAILED', tag: 'server_error', message: String(e.message || e) });
  }
});

adminRouter.get('/', async (req, res) => {
  try {
    const settings = await getAnnouncementSettings();
    const items = await listAnnouncements(MAX_ANNOUNCEMENT_ROWS, false);
    return res.json({ status: true, settings, total: items.length, announcements: items });
  } catch (e) {
    return send(res, 500, { status: false, code: 'ANNOUNCEMENT_LIST_FAILED', tag: 'server_error', message: String(e.message || e) });
  }
});

adminRouter.post('/', async (req, res) => {
  try {
    await ensureSchema();
    const title = trimText(req.body && req.body.title, 160);
    const content = trimText(req.body && req.body.content, 4000);
    const label = trimText(req.body && req.body.label, 60) || 'Pengumuman';
    const enabled = req.body && req.body.enabled !== undefined ? !!req.body.enabled : true;

    if (!title) return send(res, 400, { status: false, code: 'BAD_REQUEST', tag: 'bad_request', message: 'Judul pengumuman wajib diisi' });
    if (!content) return send(res, 400, { status: false, code: 'BAD_REQUEST', tag: 'bad_request', message: 'Isi pengumuman wajib diisi' });

    const out = await sql`
      INSERT INTO announcements (label, title, content, is_enabled, created_at, updated_at)
      VALUES (${label}, ${title}, ${content}, ${enabled}, now(), now())
      RETURNING *
    `;
    return res.status(201).json({ status: true, message: 'Pengumuman berhasil dibuat', announcement: mapAnnouncement(out.rows[0]) });
  } catch (e) {
    return send(res, 500, { status: false, code: 'ANNOUNCEMENT_CREATE_FAILED', tag: 'server_error', message: String(e.message || e) });
  }
});

adminRouter.delete('/:id', async (req, res) => {
  try {
    await ensureSchema();
    const out = await sql`DELETE FROM announcements WHERE id=${Number(req.params.id)} RETURNING id`;
    if (!out.rows[0]) return send(res, 404, { status: false, code: 'NOT_FOUND', tag: 'not_found', message: 'Pengumuman tidak ditemukan' });
    return res.json({ status: true, message: 'Pengumuman berhasil dihapus' });
  } catch (e) {
    return send(res, 500, { status: false, code: 'ANNOUNCEMENT_DELETE_FAILED', tag: 'server_error', message: String(e.message || e) });
  }
});

adminRouter.get('/changelog/list', async (req, res) => {
  try {
    const items = await listChangelogEntries(MAX_CHANGELOG_ROWS);
    return res.json({ status: true, total: items.length, changelogs: items, labels: DEFAULT_CHANGELOG_LABELS.slice() });
  } catch (e) {
    return send(res, 500, { status: false, code: 'CHANGELOG_LIST_FAILED', tag: 'server_error', message: String(e.message || e) });
  }
});

adminRouter.post('/changelog/list', async (req, res) => {
  try {
    await cleanupExpiredChangelogEntries();
    const label = trimText(req.body && req.body.label, 60) || 'Update';
    const title = trimText(req.body && req.body.title, 160);
    const content = trimText(req.body && req.body.content, 4000);
    if (!content) return send(res, 400, { status: false, code: 'BAD_REQUEST', tag: 'bad_request', message: 'Isi changelog wajib diisi' });

    const out = await sql`
      INSERT INTO changelog_entries (label, title, content, created_at, updated_at)
      VALUES (${label}, ${title || null}, ${content}, now(), now())
      RETURNING *
    `;
    return res.status(201).json({ status: true, message: 'Changelog berhasil dibuat', changelog: mapChangelog(out.rows[0]) });
  } catch (e) {
    return send(res, 500, { status: false, code: 'CHANGELOG_CREATE_FAILED', tag: 'server_error', message: String(e.message || e) });
  }
});

adminRouter.delete('/changelog/list/:id', async (req, res) => {
  try {
    await ensureSchema();
    const out = await sql`DELETE FROM changelog_entries WHERE id=${Number(req.params.id)} RETURNING id`;
    if (!out.rows[0]) return send(res, 404, { status: false, code: 'NOT_FOUND', tag: 'not_found', message: 'Changelog tidak ditemukan' });
    return res.json({ status: true, message: 'Changelog berhasil dihapus' });
  } catch (e) {
    return send(res, 500, { status: false, code: 'CHANGELOG_DELETE_FAILED', tag: 'server_error', message: String(e.message || e) });
  }
});

userRouter.get('/popup', async (req, res) => {
  try {
    const settings = await getAnnouncementSettings();
    const limit = clampPopupMax(settings.maxItems);
    const items = await listAnnouncements(limit, true);
    return res.json({ status: true, settings, total: items.length, announcements: items.slice(0, limit) });
  } catch (e) {
    return send(res, 500, { status: false, code: 'ANNOUNCEMENT_POPUP_FAILED', tag: 'server_error', message: String(e.message || e) });
  }
});

userRouter.get('/changelog', async (req, res) => {
  try {
    const items = await listChangelogEntries(31);
    return res.json({ status: true, total: items.length, labels: DEFAULT_CHANGELOG_LABELS.slice(), changelogs: items });
  } catch (e) {
    return send(res, 500, { status: false, code: 'CHANGELOG_PUBLIC_LIST_FAILED', tag: 'server_error', message: String(e.message || e) });
  }
});

module.exports = {
  noticeAdminRoutes: adminRouter,
  noticeUserRoutes: userRouter
};
