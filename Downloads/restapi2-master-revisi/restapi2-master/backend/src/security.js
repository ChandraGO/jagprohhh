const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");

const { sql, ensureSchema } = require("./db");
const { getFeatureFlag } = require("./featureFlags");

const CREATOR = "Jagoan project";

function nowISO() {
  return new Date().toISOString();
}

function randomString(len = 18) {
  const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let out = "";
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function generateApiKey(prefix = "jagoanproject_") {
  return prefix + randomString(24);
}

function getJwtSecret() {
  return process.env.JWT_SECRET || null;
}

function jsonWithCreator(payload) {
  if (!payload || typeof payload !== "object") return payload;
  if (payload.creator) return payload;
  return { creator: CREATOR, ...payload };
}

function send(res, statusCode, payload) {
  return res.status(statusCode).json(jsonWithCreator(payload));
}

function getPricelistUrl(req) {
  return "https://api.jagoanproject.web.id/pricelist";
}

function normalizeAccessKeyValue(value) {
  return String(value || "").trim();
}

async function consumeExclusiveAccessKey(accessKeyValue, meta = {}) {
  const value = normalizeAccessKeyValue(accessKeyValue);
  if (!value) {
    const err = new Error('access_key wajib diisi');
    err.statusCode = 401;
    err.code = 'MISSING_ACCESS_KEY';
    throw err;
  }

  const out = await sql`
    SELECT id, email, access_key_balance, access_key_name, access_key_value
    FROM users
    WHERE access_key_value=${value}
    LIMIT 1
  `;
  const row = out.rows[0];
  if (!row) {
    const err = new Error('Access key tidak valid');
    err.statusCode = 401;
    err.code = 'INVALID_ACCESS_KEY';
    throw err;
  }
  if (Number(row.access_key_balance || 0) <= 0) {
    const err = new Error('Saldo access key habis');
    err.statusCode = 429;
    err.code = 'ACCESS_KEY_EMPTY';
    throw err;
  }

  const upd = await sql`
    UPDATE users
    SET access_key_balance = access_key_balance - 1
    WHERE id=${Number(row.id)} AND access_key_balance > 0
    RETURNING access_key_balance
  `;
  if (!upd.rows[0]) {
    const err = new Error('Saldo access key habis');
    err.statusCode = 429;
    err.code = 'ACCESS_KEY_EMPTY';
    throw err;
  }

  return {
    userId: Number(row.id),
    email: row.email || null,
    accessKeyName: row.access_key_name || 'Access Key',
    accessKeyValue: row.access_key_value || value,
    remainingBalance: Number(upd.rows[0].access_key_balance || 0),
    meta
  };
}

// Best-effort per-minute limiter (in-memory; on serverless may reset).
const minuteBucket = new Map(); // key -> { windowStartMs, count }

function checkMinuteLimit(apiKey, limitPerMinute) {
  if (!limitPerMinute || limitPerMinute <= 0) return { ok: true };
  const now = Date.now();
  const windowMs = 60_000;
  const cur = minuteBucket.get(apiKey);
  if (!cur || now - cur.windowStartMs >= windowMs) {
    minuteBucket.set(apiKey, { windowStartMs: now, count: 1 });
    return { ok: true, remaining: Math.max(0, limitPerMinute - 1) };
  }
  if (cur.count >= limitPerMinute) return { ok: false, remaining: 0 };
  cur.count += 1;
  return { ok: true, remaining: Math.max(0, limitPerMinute - cur.count) };
}


function getWitaDayISO() {
  // Asia/Makassar (WITA) day in YYYY-MM-DD
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Makassar", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const y = parts.find(p => p.type === "year")?.value;
  const m = parts.find(p => p.type === "month")?.value;
  const d = parts.find(p => p.type === "day")?.value;
  return `${y}-${m}-${d}`;
}

function isFreeSharedKey(entry) {
  // Shared daily 1.000 request key
  return entry && (entry.key === "FreeLimit" || entry.label === "Free Plan");
}

function daysRemaining(expiresAt) {
  if (!expiresAt) return null;
  const ms = new Date(expiresAt).getTime() - Date.now();
  return Math.max(0, Math.ceil(ms / (24 * 60 * 60 * 1000)));
}

async function ensureAdminFromEnv() {
  await ensureSchema();
  const username = (process.env.ADMIN_USER || "admin").trim();
  const password = process.env.ADMIN_PASS;

  if (!password) {
    throw new Error("ADMIN_PASS env is required (set it in Vercel Environment Variables)");
  }

  const existing = await sql`SELECT id, username FROM admins WHERE username=${username} LIMIT 1`;
  if (existing.rows[0]) return { username, bootstrapped: false };

  const hash = await bcrypt.hash(password, 10);
  await sql`INSERT INTO admins (username, password_hash) VALUES (${username}, ${hash})`;
  return { username, bootstrapped: true };
}

async function verifyAdminCredentials(username, password) {
  await ensureSchema();
  const u = String(username || "").trim();
  const out = await sql`SELECT password_hash FROM admins WHERE username=${u} LIMIT 1`;
  const row = out.rows[0];
  if (!row) return false;
  return bcrypt.compare(String(password || ""), row.password_hash);
}

function issueAdminToken(username) {
  const secret = getJwtSecret();
  if (!secret) throw new Error("JWT_SECRET env is required");
  return jwt.sign({ sub: username }, secret, { expiresIn: "12h" });
}

function requireAdmin(req, res, next) {
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  const secret = getJwtSecret();
  if (!secret) return send(res, 500, { status: false, code: "JWT_SECRET_MISSING", tag: "server_error", message: "JWT_SECRET env is required" });
  if (!token) return send(res, 401, { status: false, code: "UNAUTHORIZED", tag: "unauthorized", message: "Unauthorized" });

  try {
    const payload = jwt.verify(token, secret);
    req.admin = payload;
    return next();
  } catch (e) {
    return send(res, 401, { status: false, code: "INVALID_TOKEN", tag: "unauthorized", message: "Invalid token" });
  }
}

async function requireApiKey(req, res, next) {
  try {
    await ensureSchema();

    const key = (req.query.apikey || req.query.api_key || req.headers["x-api-key"] || "").toString().trim();
    const accessKey = (req.query.access_key || req.headers["x-access-key"] || "").toString().trim();
    const endpointPath = String((req.baseUrl || '') + (req.path || '') || req.originalUrl || '').split('?')[0];
    const featureFlag = await getFeatureFlag(endpointPath);
    if (featureFlag && featureFlag.enabled === false) {
      return next();
    }
    const isExclusiveFeature = featureFlag && featureFlag.exclusive === true;

    if (isExclusiveFeature) {
      const exclusiveToken = accessKey || key;
      if (!exclusiveToken) {
        return send(res, 401, {
          status: false,
          code: 'MISSING_ACCESS_KEY',
          tag: 'missing',
          endpoint: endpointPath,
          message: 'Fitur ini eksklusif dan wajib memakai access key.',
          authMode: 'access_key',
          buyUrl: '/access-key',
          hint: 'Beli access key dulu lalu kirim parameter access_key.'
        });
      }
      try {
        const accessMeta = await consumeExclusiveAccessKey(exclusiveToken, { endpoint: endpointPath, feature: featureFlag?.name || endpointPath });
        req.apiKey = {
          mode: 'exclusive_access_key',
          authMode: 'access_key',
          endpoint: endpointPath,
          userId: accessMeta.userId,
          userName: accessMeta.accessKeyName,
          key: accessMeta.accessKeyValue,
          accessKeyName: accessMeta.accessKeyName,
          accessKeyValue: accessMeta.accessKeyValue,
          remainingBalance: accessMeta.remainingBalance,
          featureExclusive: true
        };
        return next();
      } catch (err) {
        return send(res, Number(err.statusCode || 401), {
          status: false,
          code: err.code || 'ACCESS_KEY_FAILED',
          tag: Number(err.statusCode || 401) === 429 ? 'quota_exhausted' : 'invalid',
          endpoint: endpointPath,
          authMode: 'access_key',
          message: err.message || 'Access key tidak valid',
          buyUrl: '/access-key'
        });
      }
    }

    if (!key) {
      const pricelistUrl = getPricelistUrl(req);
      return send(res, 401, {
        status: false,
        code: "MISSING_APIKEY",
        tag: "missing",
        message: "Missing API key. Silahkan beli / upgrade di " + pricelistUrl,
        buyUrl: pricelistUrl,
        hint: "Buka " + pricelistUrl
      });
    }

    // Fetch entry first (to decide reason on failure)
    const found = await sql`
      SELECT
        k.id, k.label, k.key, k.enabled, k.expires_at, k.quota_limit, k.quota_used, k.limit_per_minute, k.created_at, k.last_used_at,
        u.id AS owner_user_id, u.username AS owner_username, u.name AS owner_name, u.avatar_url AS owner_avatar_url, u.plan_key AS owner_plan_key
      FROM api_keys k
      LEFT JOIN users u ON u.api_key_id = k.id
      WHERE k.key=${key}
      LIMIT 1
    `;
    const entry = found.rows[0];
    if (!entry) {
      const pricelistUrl = getPricelistUrl(req);
      return send(res, 401, {
        status: false,
        code: "INVALID_APIKEY",
        tag: "invalid",
        message: "API key invalid / tidak terdaftar. Silahkan beli / upgrade di " + pricelistUrl,
        buyUrl: pricelistUrl,
        redirectUrl: pricelistUrl
      });
    }

    if (entry.enabled === false) {
      return send(res, 403, { status: false, code: "DISABLED_APIKEY", tag: "disabled", message: "API key disabled" });
    }

    if (entry.expires_at && new Date(entry.expires_at).getTime() <= Date.now()) {
      const pricelistUrl = getPricelistUrl(req);
      return send(res, 403, {
        status: false,
        code: "EXPIRED_APIKEY",
        tag: "expired",
        message: "API key expired. Silahkan beli / upgrade limit di " + pricelistUrl,
        expiresAt: new Date(entry.expires_at).toISOString(),
        daysRemaining: 0,
        quotaLimit: entry.quota_limit,
        quotaUsed: entry.quota_used,
        remainingQuota: entry.quota_limit != null ? Math.max(0, entry.quota_limit - entry.quota_used) : null,
        buyUrl: pricelistUrl,
        redirectUrl: pricelistUrl
      });
    }

    // per-minute check (best-effort)
    const minChk = checkMinuteLimit(entry.key, entry.limit_per_minute);
    if (!minChk.ok) {
      return send(res, 429, {
        status: false,
        code: "RATE_LIMIT_MINUTE",
        tag: "rate_limited",
        message: "Rate limit exceeded (per minute)",
        limitPerMinute: entry.limit_per_minute
      });
    }

    // quota check
    // - FreeLimit: limit 1.000 request / hari, reset otomatis jam 00:00 WITA (Asia/Makassar)
    // - Plan lain: pakai quota_limit + quota_used (lifetime / sesuai konfigurasi)
    if (isFreeSharedKey(entry)) {
      const dayISO = getWitaDayISO(); // YYYY-MM-DD
      const cur = await sql`
        SELECT count FROM api_key_usage_daily
        WHERE api_key_id=${entry.id} AND day=${dayISO}::date
        LIMIT 1
      `;
      const usedToday = Number(cur.rows?.[0]?.count || 0);
      const limit = 1000;

      if (usedToday >= limit) {
        const pricelistUrl = getPricelistUrl(req);
        return send(res, 429, {
          status: false,
          code: "QUOTA_EXHAUSTED",
          tag: "quota_exhausted",
          message: "Limit harian FreeLimit sudah habis. Silahkan beli / upgrade di " + pricelistUrl,
          quotaLimit: limit,
          quotaUsed: usedToday,
          remainingQuota: 0,
          buyUrl: pricelistUrl,
          redirectUrl: pricelistUrl
        });
      }

      // increment daily counter (atomic)
      const up = await sql`
        INSERT INTO api_key_usage_daily (api_key_id, day, count)
        VALUES (${entry.id}, ${dayISO}::date, 1)
        ON CONFLICT (api_key_id, day)
        DO UPDATE SET count = api_key_usage_daily.count + 1
        RETURNING count
      `;
      const after = Number(up.rows?.[0]?.count || (usedToday + 1));

      // still update last_used_at for bookkeeping
      await sql`UPDATE api_keys SET last_used_at=now() WHERE id=${entry.id}`;

      entry.quota_limit = limit;
      entry.quota_used = after;
    } else if (entry.quota_limit != null && entry.quota_limit >= 0) {
      const inc = await sql`
        UPDATE api_keys
        SET quota_used = quota_used + 1,
            last_used_at = now()
        WHERE id=${entry.id}
          AND (quota_used < quota_limit)
        RETURNING quota_used
      `;
      if (!inc.rows[0]) {
        const pricelistUrl = getPricelistUrl(req);
        return send(res, 429, {
          status: false,
          code: "QUOTA_EXHAUSTED",
          tag: "quota_exhausted",
          message: "Limit telah habis / limit salah. Silahkan beli / upgrade di " + pricelistUrl,
          quotaLimit: entry.quota_limit,
          quotaUsed: entry.quota_used,
          remainingQuota: 0,
          buyUrl: pricelistUrl,
          expiresAt: entry.expires_at ? new Date(entry.expires_at).toISOString() : null,
          daysRemaining: daysRemaining(entry.expires_at),
          redirectUrl: pricelistUrl
        });
      }
      entry.quota_used = Number(inc.rows[0].quota_used);
    } else {
      // unlimited quota (still update last used)
      await sql`UPDATE api_keys SET last_used_at=now() WHERE id=${entry.id}`;
    }

    // Optional daily tracking for monitoring
    // (FreeLimit sudah di-track per hari WITA di atas)
    if (!isFreeSharedKey(entry)) {
      await sql`
        INSERT INTO api_key_usage_daily (api_key_id, day, count)
        VALUES (${entry.id}, CURRENT_DATE, 1)
        ON CONFLICT (api_key_id, day)
        DO UPDATE SET count = api_key_usage_daily.count + 1
      `;
    }

    req.apiKey = {
      id: entry.id,
      name: entry.label,
      key: entry.key,
      enabled: entry.enabled,
      expiresAt: entry.expires_at ? new Date(entry.expires_at).toISOString() : null,
      daysRemaining: daysRemaining(entry.expires_at),
      quotaLimit: entry.quota_limit,
      quotaUsed: entry.quota_used,
      remainingQuota: entry.quota_limit != null ? Math.max(0, entry.quota_limit - entry.quota_used) : null,
      limitPerMinute: entry.limit_per_minute,
      lastUsedAt: entry.last_used_at ? new Date(entry.last_used_at).toISOString() : null,
      createdAt: entry.created_at ? new Date(entry.created_at).toISOString() : nowISO(),
      userId: entry.owner_user_id ? Number(entry.owner_user_id) : null,
      username: entry.owner_username || null,
      userName: entry.owner_name || null,
      avatarUrl: entry.owner_avatar_url || null,
      userPlanKey: entry.owner_plan_key || null
    };

    return next();
  } catch (e) {
    return send(res, 500, {
      status: false,
      code: "APIKEY_CHECK_FAILED",
      tag: "server_error",
      message: "Error connecting to database: " + (e.message || "fetch failed"),
      hint: "Pastikan DATABASE_URL sudah benar di Vercel Environment Variables"
    });
  }
}


async function ensureFreeLimitKey() {
  await ensureSchema();
  const exists = await sql`SELECT id FROM api_keys WHERE key='FreeLimit' LIMIT 1`;
  if (!exists.rows[0]) {
    await sql`
      INSERT INTO api_keys (label, key, enabled, quota_limit, quota_used)
      VALUES ('Free Plan', 'FreeLimit', true, 1000, 0)
      ON CONFLICT (key) DO NOTHING
    `;
    return { bootstrapped: true, key: "FreeLimit" };
  }
  return { bootstrapped: false, key: "FreeLimit" };
}


// ----------------------
// User session (Google login)
// ----------------------
function parseCookies(req) {
  const header = req.headers && req.headers.cookie ? String(req.headers.cookie) : "";
  const out = {};
  header.split(";").forEach((part) => {
    const i = part.indexOf("=");
    if (i === -1) return;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (!k) return;
    out[k] = decodeURIComponent(v);
  });
  return out;
}

function getUserSessionTtlSeconds() {
  const raw = Number(process.env.USER_SESSION_TTL_SECONDS || (6 * 60 * 60));
  if (!Number.isFinite(raw) || raw < 300) return 6 * 60 * 60;
  return Math.floor(raw);
}

function issueUserToken({ userId, email }) {
  const secret = getJwtSecret();
  if (!secret) throw new Error("JWT_SECRET env is required");
  return jwt.sign({ sub: String(userId), email, typ: "user" }, secret, { expiresIn: getUserSessionTtlSeconds() });
}

async function requireUser(req, res, next) {
  const secret = getJwtSecret();
  if (!secret) {
    return send(res, 500, {
      status: false,
      code: "JWT_SECRET_MISSING",
      tag: "server_error",
      message: "JWT_SECRET env is required"
    });
  }

  const cookies = parseCookies(req);
  const cookieToken = cookies["jg_user"] || null;

  const auth = (req.headers && req.headers.authorization) ? String(req.headers.authorization) : "";
  const bearer = auth.startsWith("Bearer ") ? auth.slice(7) : null;

  const token = cookieToken || bearer;
  if (!token) {
    return send(res, 401, {
      status: false,
      code: "UNAUTHORIZED",
      tag: "unauthorized",
      message: "Unauthorized"
    });
  }

  try {
    const payload = jwt.verify(token, secret);
    if (!payload || payload.typ !== "user") throw new Error("wrong token type");

    await ensureSchema();
    const out = await sql`
      SELECT id, email, username, last_token
      FROM users
      WHERE id=${Number(payload.sub)}
      LIMIT 1
    `;
    const row = out.rows[0];

    if (!row) {
      return send(res, 401, {
        status: false,
        code: "SESSION_REVOKED",
        tag: "unauthorized",
        message: "Sesi login sudah tidak valid. Silahkan login ulang."
      });
    }

    if (!row.last_token || String(row.last_token) !== String(token)) {
      return send(res, 401, {
        status: false,
        code: "SESSION_REVOKED",
        tag: "unauthorized",
        message: "Sesi login sudah berakhir. Silahkan login ulang."
      });
    }

    req.user = payload;
    req.userRow = row;
    return next();
  } catch (e) {
    return send(res, 401, {
      status: false,
      code: "INVALID_TOKEN",
      tag: "unauthorized",
      message: "Invalid token"
    });
  }
}


module.exports = {
  CREATOR,
  nowISO,
  generateApiKey,
  ensureAdminFromEnv,
  verifyAdminCredentials,
  issueAdminToken,
  requireAdmin,
  issueUserToken,
  requireUser,
  requireApiKey,
  ensureFreeLimitKey,
  send,
  jsonWithCreator,
  daysRemaining,
  getUserSessionTtlSeconds
};
