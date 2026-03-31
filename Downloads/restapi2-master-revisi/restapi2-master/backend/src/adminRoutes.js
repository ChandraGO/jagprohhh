const express = require("express");
const nodemailer = require("nodemailer");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const { sql, ensureSchema } = require("./db");
const { PLANS, buildPlanMeta, getPlan, getPlanReplacePayload, getPlanUpgradePayload } = require("./planConfig");
const { redis } = require("./redis");
const {
  generateApiKey,
  ensureAdminFromEnv,
  verifyAdminCredentials,
  issueAdminToken,
  requireAdmin,
  send,
  daysRemaining
} = require("./security");
const {
  listFeatureFlags,
  updateFeatureFlag,
  DEFAULT_MAINTENANCE_MESSAGE
} = require("./featureFlags");

const router = express.Router();

function uniquePaths(list) {
  return Array.from(new Set((list || []).filter(Boolean).map((item) => path.resolve(String(item)))));
}

function getTargetStats(targetPath) {
  try {
    const st = fs.statSync(targetPath);
    if (st.isFile()) return { bytes: st.size, files: 1, dirs: 0 };
    if (!st.isDirectory()) return { bytes: 0, files: 0, dirs: 0 };

    let bytes = 0;
    let files = 0;
    let dirs = 1;
    for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
      const child = path.join(targetPath, entry.name);
      const sub = getTargetStats(child);
      bytes += sub.bytes;
      files += sub.files;
      dirs += sub.dirs;
    }
    return { bytes, files, dirs };
  } catch (e) {
    return { bytes: 0, files: 0, dirs: 0 };
  }
}

function removeTargetContents(targetPath) {
  if (!targetPath || !fs.existsSync(targetPath)) {
    return { removed: false, bytes: 0, files: 0, dirs: 0, reason: 'not_found' };
  }

  const before = getTargetStats(targetPath);
  let removed = 0;

  try {
    const st = fs.statSync(targetPath);
    if (st.isFile()) {
      fs.rmSync(targetPath, { force: true });
      removed = 1;
    } else if (st.isDirectory()) {
      for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
        fs.rmSync(path.join(targetPath, entry.name), { recursive: true, force: true });
        removed += 1;
      }
    }
  } catch (e) {
    return { removed: false, bytes: 0, files: 0, dirs: 0, reason: e.message || 'remove_failed' };
  }

  return { removed: removed > 0, bytes: before.bytes, files: before.files, dirs: before.dirs, entries: removed };
}

function collectCleanupTargets() {
  const projectRoot = path.resolve(__dirname, '..', '..');
  const backendRoot = path.resolve(__dirname, '..');
  const frontendRoot = path.join(projectRoot, 'frontend');
  const envEmojiCache = process.env.EMOJI_CACHE_DIR ? path.resolve(process.env.EMOJI_CACHE_DIR) : null;

  return uniquePaths([
    envEmojiCache,
    path.join(os.tmpdir(), 'jagoanproject'),
    path.join(os.tmpdir(), 'restapi2'),
    path.join(projectRoot, 'tmp'),
    path.join(projectRoot, 'temp'),
    path.join(projectRoot, 'cache'),
    path.join(projectRoot, 'logs'),
    path.join(backendRoot, 'tmp'),
    path.join(backendRoot, 'temp'),
    path.join(backendRoot, 'cache'),
    path.join(backendRoot, 'logs'),
    path.join(frontendRoot, 'tmp'),
    path.join(frontendRoot, 'temp'),
    path.join(frontendRoot, 'cache'),
    path.join(frontendRoot, 'logs')
  ]);
}

function formatBytes(bytes) {
  const value = Number(bytes || 0);
  if (!value) return '0 B';
  if (value >= 1024 * 1024 * 1024) return `${Math.round((value / 1024 / 1024 / 1024) * 100) / 100} GB`;
  if (value >= 1024 * 1024) return `${Math.round((value / 1024 / 1024) * 100) / 100} MB`;
  if (value >= 1024) return `${Math.round((value / 1024) * 100) / 100} KB`;
  return `${value} B`;
}

function getDiskUsage(target = '/tmp') {
  try {
    const out = execFileSync('df', ['-k', String(target)], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim().split('\n');
    if (out.length < 2) return null;
    const parts = out[1].split(/\s+/);
    const totalKb = Number(parts[1] || 0);
    const usedKb = Number(parts[2] || 0);
    const availKb = Number(parts[3] || 0);
    return {
      target,
      usedGb: totalKb ? Math.round((usedKb / 1024 / 1024) * 10) / 10 : 0,
      totalGb: totalKb ? Math.round((totalKb / 1024 / 1024) * 10) / 10 : 0,
      availableGb: totalKb ? Math.round((availKb / 1024 / 1024) * 10) / 10 : 0,
      percent: totalKb ? Math.min(100, Math.round((usedKb / totalKb) * 1000) / 10) : 0
    };
  } catch (e) {
    return null;
  }
}

function buildCleanupPreview() {
  const targets = collectCleanupTargets();
  const foundTargets = [];
  let reclaimableBytes = 0;

  for (const targetPath of targets) {
    if (!fs.existsSync(targetPath)) continue;
    const stats = getTargetStats(targetPath);
    reclaimableBytes += Number(stats.bytes || 0);
    foundTargets.push({
      path: targetPath,
      bytes: stats.bytes,
      files: stats.files,
      dirs: stats.dirs,
      sizeLabel: formatBytes(stats.bytes)
    });
  }

  return {
    disk: getDiskUsage('/tmp'),
    reclaimableBytes,
    reclaimableLabel: formatBytes(reclaimableBytes),
    targets: foundTargets
  };
}

// Fallback limiter (jika Redis tidak tersedia). Catatan: di Vercel serverless ini per-instance.
const _forgotMem = global.__JAGOAN_FORGOT_LIMITER__ || (global.__JAGOAN_FORGOT_LIMITER__ = new Map());

function buildKeyRow(r) {
  const planMeta = r.user_id ? buildPlanMeta(r.user_plan_key || 'free') : null;
  return {
    id: String(r.id),
    name: r.label,
    key: r.key,
    enabled: r.enabled,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : null,
    lastUsedAt: r.last_used_at ? new Date(r.last_used_at).toISOString() : null,
    expiresAt: r.expires_at ? new Date(r.expires_at).toISOString() : null,
    daysRemaining: daysRemaining(r.expires_at),
    quotaLimit: r.quota_limit,
    quotaUsed: r.quota_used,
    remainingQuota: r.quota_limit != null ? Math.max(0, Number(r.quota_limit || 0) - Number(r.quota_used || 0)) : null,
    limitPerMinute: r.limit_per_minute,
    userId: r.user_id ? String(r.user_id) : null,
    userEmail: r.user_email || null,
    userName: r.user_name || null,
    currentPlanKey: planMeta ? planMeta.planKey : null,
    currentPlanName: planMeta ? planMeta.planName : null,
    currentPlanIcon: planMeta ? planMeta.planIcon : null,
    currentPlanRank: planMeta ? planMeta.planRank : null,
    currentPlanDurationDays: planMeta ? planMeta.planDurationDays : null,
    isUserAccount: !!r.user_id,
    accessKeyName: r.user_access_key_name || null,
    accessKeyValue: r.user_access_key_value || null,
    accessKeyBalance: Number(r.user_access_key_balance || 0)
  };
}

async function getApiKeyRowById(id) {
  const out = await sql`
    SELECT
      k.id, k.label, k.key, k.enabled, k.created_at, k.last_used_at, k.expires_at, k.quota_limit, k.quota_used, k.limit_per_minute,
      u.id AS user_id, u.email AS user_email, u.name AS user_name, u.plan_key AS user_plan_key, u.quota_limit AS user_quota_limit,
      u.quota_used AS user_quota_used, u.expires_at AS user_expires_at,
      u.access_key_name AS user_access_key_name, u.access_key_value AS user_access_key_value, u.access_key_balance AS user_access_key_balance
    FROM api_keys k
    LEFT JOIN users u ON u.api_key_id = k.id
    WHERE k.id=${Number(id)}
    LIMIT 1
  `;
  return out.rows[0] || null;
}

async function syncUserPlanFromApiKey(row, nextPlanKey, quotaLimit, quotaUsed, expiresAt) {
  if (!row || !row.user_id) return;
  await sql`
    UPDATE users
    SET plan_key=${nextPlanKey}, quota_limit=${quotaLimit}, quota_used=${quotaUsed}, expires_at=${expiresAt}
    WHERE id=${row.user_id}
  `;
}

async function applyPlanToAccount(apiKeyId, planKey, mode) {
  const row = await getApiKeyRowById(apiKeyId);
  if (!row) throw new Error('apikey tidak ditemukan');
  if (!row.user_id) throw new Error('Plan hanya bisa diterapkan ke akun user yang punya role');

  const desiredPlan = getPlan(planKey);
  if (!desiredPlan) throw new Error('Plan tidak ditemukan');

  if (mode === 'upgrade') {
    const upgrade = getPlanUpgradePayload(
      row.user_plan_key || 'free',
      row.quota_limit,
      row.expires_at,
      desiredPlan.key
    );
    await sql`
      UPDATE api_keys
      SET quota_limit=${upgrade.quotaLimit}, expires_at=${upgrade.expiresAt}
      WHERE id=${Number(apiKeyId)}
    `;
    await syncUserPlanFromApiKey(row, upgrade.nextPlanKey, upgrade.quotaLimit, Number(row.quota_used || 0), upgrade.expiresAt);
    return { nextPlanKey: upgrade.nextPlanKey, mode: 'upgrade', appliedPlanKey: desiredPlan.key };
  }

  const replace = getPlanReplacePayload(desiredPlan.key);
  await sql`
    UPDATE api_keys
    SET quota_limit=${replace.quotaLimit}, quota_used=${replace.quotaUsed}, expires_at=${replace.expiresAt}
    WHERE id=${Number(apiKeyId)}
  `;
  await syncUserPlanFromApiKey(row, replace.nextPlanKey, replace.quotaLimit, replace.quotaUsed, replace.expiresAt);
  return { nextPlanKey: replace.nextPlanKey, mode: 'replace', appliedPlanKey: desiredPlan.key };
}

function buildTransportFromEnv() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass) return null;

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass }
  });
}

// Public: admin login
router.post("/login", async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (!username || !password) {
      return send(res, 400, { status: false, code: "BAD_REQUEST", tag: "bad_request", message: "username dan password wajib" });
    }

    await ensureAdminFromEnv();

    const ok = await verifyAdminCredentials(username, password);
    if (!ok) return send(res, 401, { status: false, code: "LOGIN_FAILED", tag: "unauthorized", message: "Login gagal" });

    const token = issueAdminToken(String(username).trim());
    return res.json({ creator: "Jagoan project", status: true, token, expiresIn: "12h" });
  } catch (e) {
    return send(res, 500, { status: false, code: "SERVER_ERROR", tag: "server_error", message: e.message || "Server error" });
  }
});

// Public: forgot password (emails operator instructions)
router.post("/forgot-password", async (req, res) => {
  try {
    const email = String(req.body?.email || "").trim();
    const adminEmail = String(process.env.ADMIN_EMAIL || "").trim();
    const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "").split(",")[0].trim();

    if (!email) return send(res, 400, { status: false, code: "BAD_REQUEST", tag: "bad_request", message: "email wajib" });
    if (!adminEmail) return send(res, 500, { status: false, code: "ADMIN_EMAIL_MISSING", tag: "server_error", message: "ADMIN_EMAIL env belum diset" });
    if (email.toLowerCase() !== adminEmail.toLowerCase()) {
      return send(res, 403, { status: false, code: "FORBIDDEN", tag: "forbidden", message: "Email tidak terdaftar sebagai admin" });
    }

    // Anti-spam: hanya boleh 1x dalam 24 jam (per email + per IP)
    if (redis) {
      const keyEmail = `forgot:email:${adminEmail.toLowerCase()}`;
      const keyIp = ip ? `forgot:ip:${ip}` : null;
      const hitEmail = await redis.get(keyEmail);
      const hitIp = keyIp ? await redis.get(keyIp) : null;
      if (hitEmail || hitIp) {
        return send(res, 429, {
          status: false,
          code: "RATE_LIMITED",
          tag: "rate_limited",
          message: "Forgot password hanya bisa 1x dalam 24 jam. Coba lagi besok."
        });
      }
      await redis.set(keyEmail, "1", { ex: 86400 });
      if (keyIp) await redis.set(keyIp, "1", { ex: 86400 });
    } else {
      const now = Date.now();
      const k1 = `email:${adminEmail.toLowerCase()}`;
      const k2 = ip ? `ip:${ip}` : null;
      const t1 = _forgotMem.get(k1) || 0;
      const t2 = k2 ? (_forgotMem.get(k2) || 0) : 0;
      const day = 24 * 60 * 60 * 1000;
      if ((t1 && now - t1 < day) || (t2 && now - t2 < day)) {
        return send(res, 429, {
          status: false,
          code: "RATE_LIMITED",
          tag: "rate_limited",
          message: "Forgot password hanya bisa 1x dalam 24 jam. Coba lagi besok."
        });
      }
      _forgotMem.set(k1, now);
      if (k2) _forgotMem.set(k2, now);
    }

    const tr = buildTransportFromEnv();
    if (!tr) {
      return send(res, 500, {
        status: false,
        code: "SMTP_NOT_CONFIGURED",
        tag: "server_error",
        message: "SMTP env belum lengkap (SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASS)"
      });
    }

    const from = process.env.SMTP_FROM || process.env.SMTP_USER;
    const proj = "Jagoan project";
    const adminUser = process.env.ADMIN_USER || "admin";
    const adminPass = process.env.ADMIN_PASS || "";
    if (!adminPass) {
      return send(res, 500, {
        status: false,
        code: "ADMIN_PASS_MISSING",
        tag: "server_error",
        message: "ADMIN_PASS env belum diset"
      });
    }
    const text =
      `Permintaan reset password untuk ${proj}.\n\n` +
      `Berikut data login admin (harap simpan dengan aman):\n\n` +
      `ADMIN_USER: ${adminUser}\n` +
      `ADMIN_PASS: ${adminPass}\n`;

    await tr.sendMail({
      from,
      to: adminEmail,
      subject: `[${proj}] Forgot Password`,
      text
    });

    return res.json({ creator: "Jagoan project", status: true, message: "Instruksi reset terkirim ke email admin." });
  } catch (e) {
    return send(res, 500, { status: false, code: "SERVER_ERROR", tag: "server_error", message: e.message || "Server error" });
  }
});

// Protected routes below
router.use(requireAdmin);

router.get("/me", (req, res) => {
  return res.json({ creator: "Jagoan project", status: true, admin: { username: req.admin?.sub } });
});

router.get("/plans", (req, res) => {
  return res.json({ creator: "Jagoan project", status: true, plans: PLANS });
});

router.get('/features', async (req, res) => {
  try {
    const features = await listFeatureFlags();
    return res.json({
      creator: 'Jagoan project',
      status: true,
      total: features.length,
      active: features.filter((item) => item.enabled).length,
      disabled: features.filter((item) => !item.enabled).length,
      exclusive: features.filter((item) => item.exclusive).length,
      defaultMaintenanceMessage: DEFAULT_MAINTENANCE_MESSAGE,
      features
    });
  } catch (e) {
    return send(res, 500, { status: false, code: 'FEATURES_LOAD_FAILED', tag: 'server_error', message: e.message || 'Gagal memuat fitur' });
  }
});

router.patch('/features', async (req, res) => {
  try {
    const { endpoint, enabled, exclusive, maintenanceMessage } = req.body || {};
    const feature = await updateFeatureFlag({ endpoint, enabled, exclusive, maintenanceMessage });
    let message = feature.enabled ? 'Fitur berhasil diaktifkan' : 'Fitur berhasil dinonaktifkan';
    if (typeof exclusive === 'boolean') {
      message = exclusive ? 'Fitur berhasil dijadikan eksklusif' : 'Status eksklusif fitur berhasil dimatikan';
    }
    return res.json({
      creator: 'Jagoan project',
      status: true,
      message,
      feature
    });
  } catch (e) {
    const msg = e?.message || 'Gagal menyimpan status fitur';
    const statusCode = /tidak ditemukan|wajib/i.test(msg) ? 400 : 500;
    return send(res, statusCode, { status: false, code: 'FEATURE_UPDATE_FAILED', tag: statusCode === 400 ? 'bad_request' : 'server_error', message: msg });
  }
});

router.get('/system/cleanup-preview', async (req, res) => {
  try {
    const preview = buildCleanupPreview();
    return res.json({
      creator: 'Jagoan project',
      status: true,
      message: 'Preview cleanup berhasil diambil',
      cleanup: preview
    });
  } catch (e) {
    return send(res, 500, { status: false, code: 'CLEANUP_PREVIEW_FAILED', tag: 'server_error', message: e.message || 'Gagal mengambil preview cleanup' });
  }
});

router.post('/system/cleanup-disk', async (req, res) => {
  try {
    const before = buildCleanupPreview();
    const report = [];
    let cleanedBytes = 0;
    let cleanedFiles = 0;
    let cleanedDirs = 0;

    for (const item of before.targets || []) {
      const result = removeTargetContents(item.path);
      if (result.removed) {
        cleanedBytes += Number(result.bytes || 0);
        cleanedFiles += Number(result.files || 0);
        cleanedDirs += Number(result.dirs || 0);
      }
      report.push({
        path: item.path,
        cleaned: !!result.removed,
        bytes: Number(result.bytes || 0),
        files: Number(result.files || 0),
        dirs: Number(result.dirs || 0),
        entries: Number(result.entries || 0),
        sizeLabel: formatBytes(result.bytes || 0),
        reason: result.reason || null
      });
    }

    const after = buildCleanupPreview();
    return res.json({
      creator: 'Jagoan project',
      status: true,
      message: cleanedBytes > 0 ? 'Disk cleanup berhasil dijalankan' : 'Tidak ada cache atau file temp aplikasi yang perlu dibersihkan',
      summary: {
        cleanedBytes,
        cleanedFiles,
        cleanedDirs,
        cleanedLabel: formatBytes(cleanedBytes)
      },
      before,
      after,
      report
    });
  } catch (e) {
    return send(res, 500, { status: false, code: 'CLEANUP_DISK_FAILED', tag: 'server_error', message: e.message || 'Gagal membersihkan disk' });
  }
});

// List keys + user role info
router.get("/apikeys", async (req, res) => {
  await ensureSchema();
  const out = await sql`
    SELECT
      k.id, k.label, k.key, k.enabled, k.created_at, k.last_used_at, k.expires_at, k.quota_limit, k.quota_used, k.limit_per_minute,
      u.id AS user_id, u.email AS user_email, u.name AS user_name, u.plan_key AS user_plan_key, u.quota_limit AS user_quota_limit,
      u.quota_used AS user_quota_used, u.expires_at AS user_expires_at,
      u.access_key_name AS user_access_key_name, u.access_key_value AS user_access_key_value, u.access_key_balance AS user_access_key_balance
    FROM api_keys k
    LEFT JOIN users u ON u.api_key_id = k.id
    ORDER BY k.created_at DESC
  `;

  const keys = out.rows.map(buildKeyRow);
  return res.json({ creator: "Jagoan project", status: true, total: keys.length, keys });
});

// Create key (admin inputs: name, quotaLimit, daysActive, limitPerMinute, customKey optional)
router.post("/apikeys", async (req, res) => {
  await ensureSchema();
  const { name, quotaLimit, daysActive, limitPerMinute, customKey } = req.body || {};
  if (!name) return send(res, 400, { status: false, code: "BAD_REQUEST", tag: "bad_request", message: "name wajib" });

  const label = String(name).trim();
  const ql = (quotaLimit === null || quotaLimit === undefined) ? null : Number(quotaLimit);
  if (ql !== null && (!Number.isFinite(ql) || ql < 0)) {
    return send(res, 400, { status: false, code: "BAD_REQUEST", tag: "bad_request", message: "quotaLimit harus angka >= 0" });
  }

  const days = Number(daysActive);
  if (!Number.isFinite(days) || days <= 0) {
    return send(res, 400, { status: false, code: "BAD_REQUEST", tag: "bad_request", message: "daysActive harus angka > 0" });
  }

  const lpm = (limitPerMinute === null || limitPerMinute === undefined || limitPerMinute === "") ? null : Number(limitPerMinute);
  if (lpm !== null && (!Number.isFinite(lpm) || lpm < 0)) {
    return send(res, 400, { status: false, code: "BAD_REQUEST", tag: "bad_request", message: "limitPerMinute harus angka >= 0" });
  }

  const key = (typeof customKey === "string" && customKey.trim())
    ? customKey.trim()
    : generateApiKey("jagoanproject_");

  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

  const out = await sql`
    INSERT INTO api_keys (label, key, enabled, expires_at, quota_limit, quota_used, limit_per_minute)
    VALUES (${label}, ${key}, true, ${expiresAt}, ${ql}, 0, ${lpm})
    RETURNING id, label, key, enabled, created_at, last_used_at, expires_at, quota_limit, quota_used, limit_per_minute
  `;
  const r = out.rows[0];
  return res.status(201).json({
    creator: "Jagoan project",
    status: true,
    apikey: {
      id: String(r.id),
      name: r.label,
      key: r.key,
      enabled: r.enabled,
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : null,
      lastUsedAt: r.last_used_at ? new Date(r.last_used_at).toISOString() : null,
      expiresAt: r.expires_at ? new Date(r.expires_at).toISOString() : null,
      daysRemaining: daysRemaining(r.expires_at),
      quotaLimit: r.quota_limit,
      quotaUsed: r.quota_used,
      remainingQuota: r.quota_limit != null ? Math.max(0, r.quota_limit - r.quota_used) : null,
      limitPerMinute: r.limit_per_minute
    }
  });
});

// Update key / apply or upgrade plan
router.patch("/apikeys/:id", async (req, res) => {
  await ensureSchema();
  const { id } = req.params;
  const { enabled, name, quotaLimit, limitPerMinute, expiresAt, key, planKey, planMode, accessKeyBalance, accessKeyName, accessKeyValue } = req.body || {};

  const cur = await getApiKeyRowById(id);
  if (!cur) return send(res, 404, { status: false, code: "NOT_FOUND", tag: "not_found", message: "apikey tidak ditemukan" });

  if (planKey !== undefined) {
    const mode = String(planMode || 'replace').trim().toLowerCase();
    if (!["replace", "upgrade"].includes(mode)) {
      return send(res, 400, { status: false, code: "BAD_REQUEST", tag: "bad_request", message: "planMode harus replace atau upgrade" });
    }
    await applyPlanToAccount(id, planKey, mode);
  }

  if (typeof enabled === "boolean") await sql`UPDATE api_keys SET enabled=${enabled} WHERE id=${Number(id)}`;
  if (typeof name === "string" && name.trim()) await sql`UPDATE api_keys SET label=${name.trim()} WHERE id=${Number(id)}`;
  if (typeof key === "string" && key.trim()) {
    const desired = key.trim();
    if (desired.length < 10 || desired.length > 80) {
      return send(res, 400, { status: false, code: "BAD_REQUEST", tag: "bad_request", message: "Panjang API key harus 10-80 karakter" });
    }
    if (!/^[A-Za-z0-9_\-\.]+$/.test(desired)) {
      return send(res, 400, { status: false, code: "BAD_REQUEST", tag: "bad_request", message: "API key hanya boleh huruf/angka/._-" });
    }
    const exists = await sql`SELECT id FROM api_keys WHERE key=${desired} AND id<>${Number(id)} LIMIT 1`;
    if (exists.rows[0]) {
      return send(res, 409, { status: false, code: "CONFLICT", tag: "conflict", message: "API key sudah digunakan. Pilih yang lain." });
    }
    await sql`UPDATE api_keys SET key=${desired} WHERE id=${Number(id)}`;
  }

  if (cur.user_id) {
    if (accessKeyBalance !== undefined) {
      const bal = Number(accessKeyBalance);
      if (!Number.isFinite(bal) || bal < 0) {
        return send(res, 400, { status: false, code: "BAD_REQUEST", tag: "bad_request", message: "accessKeyBalance harus angka >= 0" });
      }
      await sql`UPDATE users SET access_key_balance=${Math.floor(bal)} WHERE id=${Number(cur.user_id)}`;
    }

    if (typeof accessKeyName === "string" && accessKeyName.trim()) {
      await sql`UPDATE users SET access_key_name=${accessKeyName.trim()} WHERE id=${Number(cur.user_id)}`;
    }

    if (accessKeyValue !== undefined) {
      const val = String(accessKeyValue || '').trim();
      if (val) {
        if (val.length < 6 || val.length > 80 || !/^[A-Za-z0-9_\-\.]+$/.test(val)) {
          return send(res, 400, { status: false, code: "BAD_REQUEST", tag: "bad_request", message: "Access key hanya boleh huruf/angka/._- dan panjang 6-80 karakter" });
        }
        const existsAccess = await sql`SELECT id FROM users WHERE access_key_value=${val} AND id<>${Number(cur.user_id)} LIMIT 1`;
        if (existsAccess.rows[0]) {
          return send(res, 409, { status: false, code: "CONFLICT", tag: "conflict", message: "Access key user sudah dipakai akun lain" });
        }
        await sql`UPDATE users SET access_key_value=${val} WHERE id=${Number(cur.user_id)}`;
      }
    }
  }

  let nextQuotaLimit = null;
  let nextQuotaUsed = null;
  let nextExpiresAt = undefined;
  if (quotaLimit !== undefined) {
    const ql = quotaLimit === null ? null : Number(quotaLimit);
    if (ql !== null && (!Number.isFinite(ql) || ql < 0)) {
      return send(res, 400, { status: false, code: "BAD_REQUEST", tag: "bad_request", message: "quotaLimit harus angka >= 0" });
    }
    await sql`UPDATE api_keys SET quota_limit=${ql} WHERE id=${Number(id)}`;
    nextQuotaLimit = ql;
  }

  if (limitPerMinute !== undefined) {
    const lpm = limitPerMinute === null ? null : Number(limitPerMinute);
    if (lpm !== null && (!Number.isFinite(lpm) || lpm < 0)) {
      return send(res, 400, { status: false, code: "BAD_REQUEST", tag: "bad_request", message: "limitPerMinute harus angka >= 0" });
    }
    await sql`UPDATE api_keys SET limit_per_minute=${lpm} WHERE id=${Number(id)}`;
  }

  if (expiresAt !== undefined) {
    const exp = expiresAt === null ? null : new Date(expiresAt);
    await sql`UPDATE api_keys SET expires_at=${exp} WHERE id=${Number(id)}`;
    nextExpiresAt = exp;
  }

  if (cur.user_id && (nextQuotaLimit !== null || nextExpiresAt !== undefined)) {
    const fresh = await getApiKeyRowById(id);
    await syncUserPlanFromApiKey(
      fresh,
      fresh.user_plan_key || 'free',
      nextQuotaLimit !== null ? nextQuotaLimit : fresh.quota_limit,
      nextQuotaUsed !== null ? nextQuotaUsed : Number(fresh.quota_used || 0),
      nextExpiresAt !== undefined ? nextExpiresAt : fresh.expires_at
    );
  }

  const out = await getApiKeyRowById(id);
  return res.json({
    creator: "Jagoan project",
    status: true,
    apikey: buildKeyRow(out)
  });
});

// Delete key
router.delete("/apikeys/:id", async (req, res) => {
  await ensureSchema();
  const { id } = req.params;
  const del = await sql`DELETE FROM api_keys WHERE id=${Number(id)} RETURNING id`;
  if (!del.rows[0]) return send(res, 404, { status: false, code: "NOT_FOUND", tag: "not_found", message: "apikey tidak ditemukan" });
  return res.json({ creator: "Jagoan project", status: true, message: "apikey dihapus" });
});

// Export API keys/users to CSV
router.get("/export-users", async (req, res) => {
  await ensureSchema();
  const out = await sql`
    SELECT
      k.id, k.label, k.key, k.enabled, k.quota_limit, k.quota_used, k.limit_per_minute, k.expires_at, k.last_used_at, k.created_at,
      u.id AS user_id, u.email AS user_email, u.name AS user_name, u.plan_key AS user_plan_key
    FROM api_keys k
    LEFT JOIN users u ON u.api_key_id = k.id
    ORDER BY k.created_at DESC
  `;

  const rows = out.rows || [];
  const header = [
    "id",
    "name",
    "user_id",
    "user_email",
    "user_name",
    "plan_key",
    "plan_name",
    "key",
    "enabled",
    "quota_limit",
    "quota_used",
    "remaining_quota",
    "limit_per_minute",
    "expires_at",
    "days_remaining",
    "last_used_at",
    "created_at"
  ];

  const esc = (v) => {
    const s = (v === null || v === undefined) ? "" : String(v);
    if (/[\n\r",]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  };

  const lines = [header.join(",")];
  for (const r of rows) {
    const rem = r.quota_limit != null ? Math.max(0, Number(r.quota_limit) - Number(r.quota_used || 0)) : "";
    lines.push([
      r.id,
      r.label,
      r.user_id || "",
      r.user_email || "",
      r.user_name || "",
      r.user_plan_key || "",
      buildPlanMeta(r.user_plan_key || 'free').planName,
      r.key,
      r.enabled,
      r.quota_limit,
      r.quota_used,
      rem,
      r.limit_per_minute,
      r.expires_at ? new Date(r.expires_at).toISOString() : "",
      daysRemaining(r.expires_at),
      r.last_used_at ? new Date(r.last_used_at).toISOString() : "",
      r.created_at ? new Date(r.created_at).toISOString() : ""
    ].map(esc).join(","));
  }

  const csv = lines.join("\n");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", "attachment; filename=users.csv");
  return res.send(csv);
});

module.exports = router;
