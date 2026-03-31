const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const nodemailer = require("nodemailer");
const os = require("os");
const bcrypt = require("bcryptjs");
const axios = require("axios");
const crypto = require("crypto");
const { execSync } = require("child_process");
const { OAuth2Client } = require("google-auth-library");

const { requireApiKey, ensureAdminFromEnv, ensureFreeLimitKey, jsonWithCreator, send, daysRemaining, CREATOR, issueUserToken, requireUser, generateApiKey, getUserSessionTtlSeconds } = require("./src/security");
const { isSafeExternalUrl } = require("./src/mediaProxy");
const adminRoutes = require("./src/adminRoutes");
const { purchaseRoutes, purchaseAdminRoutes } = require("./src/purchaseRoutes");
const { accessKeyRoutes, accessKeyAdminRoutes } = require("./src/accessKeyRoutes");
const { noticeAdminRoutes, noticeUserRoutes } = require("./src/noticeRoutes");
const { redeemAdminRoutes, redeemUserRoutes } = require("./src/redeemRoutes");
const { ensureSchema, sql } = require("./src/db");
const { getPlan, getPlanReplacePayload, buildPlanMeta } = require("./src/planConfig");
const { redis } = require("./src/redis");
const {
  buildTagsWithFeatureFlags,
  getFeatureFlag
} = require('./src/featureFlags');

const app = express();
app.get('/', (req, res) => {
  return res.status(200).json({ status: true, service: 'restapi-backend', message: 'Backend is running' });
});

const PORT = process.env.PORT || 3000;
const config = JSON.parse(fs.readFileSync(path.join(__dirname, "src", "config.json"), "utf-8"));

// ----------------------
// Runtime monitor (best-effort for serverless)
// Note: di Vercel, data ini bersifat per-instance (akan reset saat cold start)
// ----------------------
const monitorState = {
  lifetimeRequests: 0,
  okRequests: 0,
  errRequests: 0,
  latencySumMs: 0,
  latencyCount: 0,
  endpointHits: new Map(),
  liveFeed: [],
  feedMax: 120,
  dailyDayISO: getWitaDayISO(),
  dailyOkRequests: 0,
  dailyErrRequests: 0
};

// Redis-backed monitor (Upstash). Persists across Vercel cold-start.
// If env is not set, app will use in-memory monitorState.
const MON_PREFIX = "monitor:";

function normalizeMonitorEndpoint(input) {
  return String(input || '').split('?')[0].trim();
}

function isHiddenMonitorEndpoint(input) {
  const endpoint = normalizeMonitorEndpoint(input);
  if (!endpoint) return false;
  if (endpoint === '/api/free-limit-status') return true;
  if (endpoint === '/api/docs-config') return true;
  if (endpoint === '/api/dashboard/cekapikey') return true;
  if (endpoint === '/apikeys') return true;
  if (endpoint.includes('/apikeys')) return true;
  return false;
}

function shouldHideFeedItem(item) {
  const endpoint = normalizeMonitorEndpoint(item?.endpoint || item?.path || '');
  return isHiddenMonitorEndpoint(endpoint);
}

function shouldHideTopFeatureEndpoint(endpoint) {
  return isHiddenMonitorEndpoint(endpoint);
}

function getWitaDateParts(input) {
  const date = input instanceof Date ? input : new Date(input || Date.now());
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Makassar",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value || "00";
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second")
  };
}

function getWitaDayISO(input) {
  const p = getWitaDateParts(input);
  return `${p.year}-${p.month}-${p.day}`;
}

function getNextWitaResetIso(input) {
  const p = getWitaDateParts(input);
  const nextMidnightUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), 16, 0, 0, 0);
  return new Date(nextMidnightUtc).toISOString();
}

function ensureMonitorDailyState(ts) {
  const dayISO = getWitaDayISO(ts);
  if (monitorState.dailyDayISO !== dayISO) {
    monitorState.dailyDayISO = dayISO;
    monitorState.dailyOkRequests = 0;
    monitorState.dailyErrRequests = 0;
  }
  return dayISO;
}

function getInMemoryDailyMonitor(dayISO = getWitaDayISO()) {
  ensureMonitorDailyState();
  return {
    dayISO,
    okRequests: Number(monitorState.dailyOkRequests || 0),
    errRequests: Number(monitorState.dailyErrRequests || 0)
  };
}

function getMonitorDailyPrefix(dayISO) {
  return `${MON_PREFIX}daily:${dayISO}:`;
}

function resolveMonitorUserId(req) {
  if (req && req.apiKey && req.apiKey.userId) return Number(req.apiKey.userId);
  if (req && req.userRow && req.userRow.id) return Number(req.userRow.id);
  if (req && req.user && req.user.sub) return Number(req.user.sub);
  return null;
}

async function recordDailyUserHit(userId, ts) {
  const uid = Number(userId || 0);
  if (!uid) return;
  try {
    const dayISO = getWitaDayISO(ts);
    await sql`
      INSERT INTO user_activity_daily (day, user_id, hits)
      VALUES (${dayISO}::date, ${uid}, 1)
      ON CONFLICT (day, user_id)
      DO UPDATE SET hits = user_activity_daily.hits + 1
    `;
  } catch (e) {
    // ignore
  }
}

async function getTopActiveUsers(limit = 20, dayISO = getWitaDayISO()) {
  try {
    await ensureSchema();
    const out = await sql`
      SELECT a.user_id, a.hits, u.username, u.name, u.avatar_url, u.plan_key, u.email
      FROM user_activity_daily a
      JOIN users u ON u.id = a.user_id
      WHERE a.day=${dayISO}::date
      ORDER BY a.hits DESC, lower(COALESCE(u.username, u.email)) ASC
      LIMIT ${Number(limit || 20)}
    `;

    return (out.rows || []).map((row, idx) => {
      const planMeta = buildPlanMeta(row.plan_key || "free");
      const username = row.username ? String(row.username) : (row.name ? String(row.name) : String(row.email || `user-${row.user_id}`));
      return {
        rank: idx + 1,
        userId: Number(row.user_id),
        username,
        displayName: row.name ? String(row.name) : username,
        avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
        role: planMeta.planName,
        roleKey: planMeta.planKey,
        hits: Number(row.hits || 0)
      };
    });
  } catch (e) {
    return [];
  }
}

async function recordMonitorToDb(item, options = {}) {
  try {
    await ensureSchema();
    const isOk = item.status >= 200 && item.status < 400;
    const dayISO = getWitaDayISO(item.ts || Date.now());
    const endpoint = normalizeMonitorEndpoint(item.endpoint || '-');
    await sql`
      INSERT INTO monitor_totals (metric, value, updated_at)
      VALUES ('lifetimeRequests', 1, now())
      ON CONFLICT (metric)
      DO UPDATE SET value = monitor_totals.value + 1, updated_at = now()
    `;
    await sql`
      INSERT INTO monitor_totals (metric, value, updated_at)
      VALUES (${isOk ? 'okRequests' : 'errRequests'}, 1, now())
      ON CONFLICT (metric)
      DO UPDATE SET value = monitor_totals.value + 1, updated_at = now()
    `;
    await sql`
      INSERT INTO monitor_totals (metric, value, updated_at)
      VALUES ('latencySumMs', ${Number(item.timeMs || 0)}, now())
      ON CONFLICT (metric)
      DO UPDATE SET value = monitor_totals.value + EXCLUDED.value, updated_at = now()
    `;
    await sql`
      INSERT INTO monitor_totals (metric, value, updated_at)
      VALUES ('latencyCount', 1, now())
      ON CONFLICT (metric)
      DO UPDATE SET value = monitor_totals.value + 1, updated_at = now()
    `;
    await sql`
      INSERT INTO monitor_daily_counters (day, ok_requests, err_requests, updated_at)
      VALUES (${dayISO}::date, ${isOk ? 1 : 0}, ${isOk ? 0 : 1}, now())
      ON CONFLICT (day)
      DO UPDATE SET
        ok_requests = monitor_daily_counters.ok_requests + EXCLUDED.ok_requests,
        err_requests = monitor_daily_counters.err_requests + EXCLUDED.err_requests,
        updated_at = now()
    `;
    await sql`
      INSERT INTO monitor_endpoint_hits (endpoint, hits, updated_at)
      VALUES (${endpoint || '-'}, 1, now())
      ON CONFLICT (endpoint)
      DO UPDATE SET hits = monitor_endpoint_hits.hits + 1, updated_at = now()
    `;
    if (options.includeFeed !== false) {
      await sql`
        INSERT INTO monitor_live_feed (ts, method, endpoint, status, time_ms)
        VALUES (${new Date(item.ts || Date.now()).toISOString()}::timestamptz, ${String(item.method || 'GET')}, ${endpoint || '-'}, ${Number(item.status || 0)}, ${Number(item.timeMs || 0)})
      `;
      await sql`DELETE FROM monitor_live_feed WHERE ts < now() - interval '7 days'`;
    }
  } catch (e) {
    // ignore
  }
}

async function readMonitorFromDb() {
  try {
    await ensureSchema();
    const totals = await sql`
      SELECT metric, value
      FROM monitor_totals
      WHERE metric IN ('lifetimeRequests', 'okRequests', 'errRequests', 'latencySumMs', 'latencyCount')
    `;
    const endpointRows = await sql`
      SELECT endpoint, hits
      FROM monitor_endpoint_hits
      ORDER BY hits DESC, endpoint ASC
      LIMIT 200
    `;
    const feedRows = await sql`
      SELECT ts, method, endpoint, status, time_ms
      FROM monitor_live_feed
      ORDER BY ts DESC, id DESC
      LIMIT 12
    `;
    const metricMap = new Map((totals.rows || []).map((row) => [String(row.metric), Number(row.value || 0)]));
    const endpointHits = new Map((endpointRows.rows || []).map((row) => [String(row.endpoint || '-'), Number(row.hits || 0)]));
    const liveFeed = (feedRows.rows || []).map((row) => ({
      ts: row.ts ? new Date(row.ts).getTime() : Date.now(),
      method: String(row.method || 'GET'),
      endpoint: String(row.endpoint || '-'),
      status: Number(row.status || 0),
      timeMs: Number(row.time_ms || 0)
    })).filter((item) => !shouldHideFeedItem(item));
    return {
      lifetimeRequests: Number(metricMap.get('lifetimeRequests') || 0),
      okRequests: Number(metricMap.get('okRequests') || 0),
      errRequests: Number(metricMap.get('errRequests') || 0),
      latencySumMs: Number(metricMap.get('latencySumMs') || 0),
      latencyCount: Number(metricMap.get('latencyCount') || 0),
      endpointHits,
      liveFeed
    };
  } catch (e) {
    return null;
  }
}

async function readDailyMonitorFromDb(dayISO = getWitaDayISO()) {
  try {
    await ensureSchema();
    const out = await sql`
      SELECT ok_requests, err_requests
      FROM monitor_daily_counters
      WHERE day=${dayISO}::date
      LIMIT 1
    `;
    const row = out.rows?.[0] || null;
    if (!row) return null;
    return {
      dayISO,
      okRequests: Number(row.ok_requests || 0),
      errRequests: Number(row.err_requests || 0)
    };
  } catch (e) {
    return null;
  }
}

async function recordMonitorToRedis(item) {
  if (!redis) return;
  try {
    const isOk = item.status >= 200 && item.status < 400;
    const dayISO = getWitaDayISO(item.ts || Date.now());
    const dayPrefix = getMonitorDailyPrefix(dayISO);
    const ttlSeconds = Math.max(172800, Math.ceil((new Date(getNextWitaResetIso(item.ts || Date.now())).getTime() - Date.now()) / 1000) + 172800);
    const pipe = redis.pipeline();
    pipe.incr(MON_PREFIX + "lifetimeRequests");
    pipe.incr(MON_PREFIX + (isOk ? "okRequests" : "errRequests"));
    pipe.incrby(MON_PREFIX + "latencySumMs", Number(item.timeMs || 0));
    pipe.incr(MON_PREFIX + "latencyCount");
    pipe.hincrby(MON_PREFIX + "endpointHits", item.endpoint || "-", 1);
    pipe.lpush(MON_PREFIX + "liveFeed", JSON.stringify(item));
    pipe.ltrim(MON_PREFIX + "liveFeed", 0, 119);
    pipe.incr(dayPrefix + (isOk ? "okRequests" : "errRequests"));
    pipe.expire(dayPrefix + "okRequests", ttlSeconds);
    pipe.expire(dayPrefix + "errRequests", ttlSeconds);
    await pipe.exec();
  } catch (e) {
    // ignore
  }
}

async function readMonitorFromRedis() {
  if (!redis) return null;
  try {
    const pipe = redis.pipeline();
    pipe.get(MON_PREFIX + "lifetimeRequests");
    pipe.get(MON_PREFIX + "okRequests");
    pipe.get(MON_PREFIX + "errRequests");
    pipe.get(MON_PREFIX + "latencySumMs");
    pipe.get(MON_PREFIX + "latencyCount");
    pipe.hgetall(MON_PREFIX + "endpointHits");
    pipe.lrange(MON_PREFIX + "liveFeed", 0, 11);
    const out = await pipe.exec();

    const lifetimeRequests = Number(out?.[0] || 0);
    const okRequests = Number(out?.[1] || 0);
    const errRequests = Number(out?.[2] || 0);
    const latencySumMs = Number(out?.[3] || 0);
    const latencyCount = Number(out?.[4] || 0);
    const endpointHitsObj = out?.[5] || {};
    const liveFeedRaw = out?.[6] || [];

    const endpointHits = new Map(Object.entries(endpointHitsObj || {}).map(([k, v]) => [k, Number(v || 0)]));
    const liveFeed = (liveFeedRaw || []).map((s) => {
      try {
        if (s && typeof s === 'object') return s; // already deserialized
        return JSON.parse(s);
      } catch {
        return null;
      }
    }).filter(Boolean).filter((item) => !shouldHideFeedItem(item));

    return { lifetimeRequests, okRequests, errRequests, latencySumMs, latencyCount, endpointHits, liveFeed };
  } catch (e) {
    return null;
  }
}

async function readDailyMonitorFromRedis(dayISO = getWitaDayISO()) {
  if (!redis) return null;
  try {
    const dayPrefix = getMonitorDailyPrefix(dayISO);
    const pipe = redis.pipeline();
    pipe.get(dayPrefix + "okRequests");
    pipe.get(dayPrefix + "errRequests");
    const out = await pipe.exec();
    return {
      dayISO,
      okRequests: Number(out?.[0] || 0),
      errRequests: Number(out?.[1] || 0)
    };
  } catch (e) {
    return null;
  }
}

function pushFeed(item) {
  monitorState.liveFeed.unshift(item);
  if (monitorState.liveFeed.length > monitorState.feedMax) monitorState.liveFeed.pop();
}

function bumpEndpoint(pathname) {
  const k = String(pathname || "-");
  monitorState.endpointHits.set(k, (monitorState.endpointHits.get(k) || 0) + 1);
}

function shouldHideFromLiveFeed(req) {
  return shouldHideFeedItem({ method: req?.method, endpoint: req?.path });
}

app.use((req, res, next) => {
  const t0 = Date.now();
  res.on("finish", () => {
    // record only API hits (biar monitor fokus ke traffic REST API)
    if (!req.path.startsWith("/api")) return;
    if (req.path.startsWith("/api/monitor")) return;

    const ms = Math.max(0, Date.now() - t0);
    const st = res.statusCode || 0;
    ensureMonitorDailyState(Date.now());

    monitorState.lifetimeRequests += 1;
    if (st >= 200 && st < 400) {
      monitorState.okRequests += 1;
      monitorState.dailyOkRequests += 1;
    } else {
      monitorState.errRequests += 1;
      monitorState.dailyErrRequests += 1;
    }

    monitorState.latencySumMs += ms;
    monitorState.latencyCount += 1;

    bumpEndpoint(req.path);
    const feedItem = {
      ts: Date.now(),
      method: req.method,
      endpoint: req.path,
      status: st,
      timeMs: ms
    };
    const hideFeed = shouldHideFromLiveFeed(req);
    if (!hideFeed) {
      pushFeed(feedItem);
      recordMonitorToRedis(feedItem);
    }
    recordMonitorToDb(feedItem, { includeFeed: !hideFeed });
    const monitorUserId = resolveMonitorUserId(req);
    if (monitorUserId) recordDailyUserHit(monitorUserId, feedItem.ts);
  });
  next();
});

// Inject creator to every JSON response (if object)
app.use((req, res, next) => {
  const old = res.json.bind(res);
  res.json = (obj) => old(jsonWithCreator(obj));
  next();
});

app.set("trust proxy", 1);

const allowedOrigins = [
  ...(process.env.CORS_ORIGINS || "").split(","),
  process.env.FRONTEND_URL || "",
  process.env.APP_URL || "",
  "https://api.jagoanproject.web.id",
  "https://www.api.jagoanproject.web.id"
]
  .map((s) => String(s || "").trim())
  .filter(Boolean);

app.use(cors({
  origin: (origin, cb) => {
    if (!origin) return cb(null, true);
    if (allowedOrigins.length === 0) return cb(null, true);
    return cb(null, allowedOrigins.includes(origin));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"]
}));
app.options("*", cors());
app.use(express.json({ limit: "12mb" }));
app.use(express.urlencoded({ extended: true, limit: "12mb" }));
// React Channel full-auto tool
// (monorepo) frontend dipisah, backend tidak serve folder public

// ----------------------
// Media Proxy (internal URL)
// - dipakai supaya response URL tidak bocorin provider asli (Cloudinary/FlatAI/Runware dll)
// - aksesnya tetap wajib pakai apikey
// ----------------------
app.get("/api/media", requireApiKey, async (req, res) => {
  try {
    const u = String(req.query.u || "").trim();
    if (!u) return res.status(400).send("Missing u");

    const chk = isSafeExternalUrl(u);
    if (!chk.ok) return res.status(403).send("URL not allowed");

    const upstream = await axios.get(u, {
      responseType: "stream",
      headers: { "User-Agent": "JagoanProjectMediaProxy/1.0" }
    });

    const ct = upstream.headers["content-type"];
    if (ct) res.setHeader("Content-Type", ct);
    const cc = upstream.headers["cache-control"];
    if (cc) res.setHeader("Cache-Control", cc);

    upstream.data.pipe(res);
  } catch (e) {
    res.status(502).send("Failed to fetch media");
  }
});

// ----------------------
// Google Login (GIS id_token -> verify -> create session cookie)
// ----------------------
const googleClientId = process.env.GOOGLE_CLIENT_ID || null;
const oauthClient = googleClientId ? new OAuth2Client(googleClientId) : null;

function setUserCookie(res, token) {
  const maxAge = getUserSessionTtlSeconds();
  res.setHeader("Set-Cookie", [
    `jg_user=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=${maxAge}`
  ]);
}

function clearUserCookie(res) {
  res.setHeader("Set-Cookie", [
    "jg_user=; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=0"
  ]);
}

// ----------------------
// SMTP helpers (Signup/OTP/Forgot/Reset)
// ----------------------
function buildSmtpTransportFromEnv() {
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

function getPublicBaseUrl(req) {
  const proto = (req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
  const host = req.headers["x-forwarded-host"] || req.get("host");
  return `${proto}://${host}`;
}

function getFrontendBaseUrl(req) {
  const envUrl = (process.env.FRONTEND_URL || process.env.APP_URL || process.env.WEB_URL || "").trim();
  if (envUrl) return envUrl.replace(/\/$/, "");
  // Prefer Origin header (request comes from the frontend in browser)
  const origin = String(req.headers.origin || "").trim();
  if (origin && /^https?:\/\//i.test(origin)) return origin.replace(/\/$/, "");
  // Fallback: same host (works if frontend+backend are deployed together)
  return getPublicBaseUrl(req);
}

function isAllowedSignupEmail(email) {
  const e = String(email || "").toLowerCase().trim();
  const at = e.lastIndexOf("@");
  if (at <= 0) return false;
  const domain = e.slice(at + 1);
  const allowed = new Set(["gmail.com", "yahoo.com", "yahoo.co.id", "ymail.com"]);
  return allowed.has(domain);
}

function genOtp6() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function genToken(lenBytes = 32) {
  return crypto.randomBytes(lenBytes).toString("hex");
}

function normalizeUsername(value) {
  return String(value || "").trim();
}

function isValidUsername(value) {
  const username = normalizeUsername(value);
  if (username.length < 4) {
    return { ok: false, message: "Username minimal 4 karakter" };
  }
  if (/\s/.test(username)) {
    return { ok: false, message: "Username tidak boleh mengandung spasi" };
  }
  if (!/[A-Za-z]/.test(username)) {
    return { ok: false, message: "Username wajib mengandung minimal 1 huruf" };
  }
  return { ok: true, username };
}

async function isUsernameTaken(username, excludeUserId = null) {
  const normalized = normalizeUsername(username).toLowerCase();
  if (!normalized) return false;
  if (excludeUserId) {
    const out = await sql`SELECT id FROM users WHERE lower(username)=${normalized} AND id <> ${Number(excludeUserId)} LIMIT 1`;
    return !!out.rows[0];
  }
  const out = await sql`SELECT id FROM users WHERE lower(username)=${normalized} LIMIT 1`;
  return !!out.rows[0];
}

async function sendMail({ to, subject, html }) {
  const tr = buildSmtpTransportFromEnv();
  if (!tr) throw new Error("SMTP env belum di set (SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASS)");
  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  await tr.sendMail({ from, to, subject, html });
}

const SUPPORT_REPORT_LOCK_NAME = "support_reports";
const SUPPORT_REPORT_LOCK_TTL_SECONDS = 90;
const SUPPORT_REPORT_MAX_ATTACHMENTS = 3;
const SUPPORT_REPORT_MAX_FILE_BYTES = 2 * 1024 * 1024;
const SUPPORT_REPORT_MAX_TOTAL_BYTES = 6 * 1024 * 1024;
const supportReportOwner = `${os.hostname()}:${process.pid}:${crypto.randomBytes(6).toString("hex")}`;
let supportReportLoopPromise = null;

function sanitizePlainText(value, fallback = "-") {
  const out = String(value == null ? "" : value)
    .replace(/\r/g, "")
    .replace(/\u0000/g, "")
    .trim();
  return out || fallback;
}

function escapeTelegramHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatSupportReportDate(value) {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return sanitizePlainText(value);
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "long",
    year: "numeric"
  }).format(date);
}

function getRequestIp(req) {
  const forwarded = String(req.headers["x-forwarded-for"] || "").trim();
  const realIp = String(req.headers["x-real-ip"] || "").trim();
  const socketIp = req && req.socket ? req.socket.remoteAddress : "";
  const candidate = forwarded ? forwarded.split(",")[0].trim() : (realIp || String(req.ip || socketIp || "").trim());
  return sanitizePlainText(candidate || "-", "-");
}

function stripDataUrlPrefix(value) {
  const raw = String(value || "").trim();
  const m = raw.match(/^data:.*?;base64,(.*)$/i);
  return m ? m[1] : raw;
}

function normalizeSupportAttachment(item, index) {
  if (!item || typeof item !== "object") {
    throw new Error(`Lampiran #${index + 1} tidak valid`);
  }

  const nameRaw = String(item.name || `lampiran-${index + 1}`).trim();
  const typeRaw = String(item.type || "application/octet-stream").trim().toLowerCase();
  const base64Raw = stripDataUrlPrefix(item.dataBase64 || item.data || "");

  if (!base64Raw) throw new Error(`Lampiran ${nameRaw} kosong`);

  const buf = Buffer.from(base64Raw, "base64");
  if (!buf || !buf.length) throw new Error(`Lampiran ${nameRaw} gagal dibaca`);
  if (buf.length > SUPPORT_REPORT_MAX_FILE_BYTES) {
    throw new Error(`Lampiran ${nameRaw} melebihi batas 2 MB per file`);
  }

  return {
    name: nameRaw.slice(0, 160),
    type: typeRaw.slice(0, 120) || "application/octet-stream",
    size: buf.length,
    dataBase64: buf.toString("base64")
  };
}

async function telegramBotRequest(method, body) {
  const botToken = String(process.env.TELEGRAM_BOT_TOKEN || "").trim();
  if (!botToken) throw new Error("TELEGRAM_BOT_TOKEN env is required");

  const url = `https://api.telegram.org/bot${botToken}/${method}`;
  const opts = { method: "POST", body };

  if (!(body instanceof FormData)) {
    opts.headers = { "Content-Type": "application/json" };
    opts.body = JSON.stringify(body || {});
  }

  const res = await fetch(url, opts);
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || data.ok !== true) {
    const msg = data && data.description ? data.description : `Telegram API ${method} failed`;
    throw new Error(msg);
  }
  return data.result;
}

function buildSupportReportMessage(report) {
  const endpointName = sanitizePlainText(report.endpoint_name);
  const endpointPath = sanitizePlainText(report.endpoint_path);
  const endpointText = endpointName !== "-" && endpointPath !== "-"
    ? `${endpointName} (${endpointPath})`
    : (endpointName !== "-" ? endpointName : endpointPath);
  const attachmentCount = Array.isArray(report.attachments_json) ? report.attachments_json.length : 0;
  const issueHtml = escapeTelegramHtml(sanitizePlainText(report.issue_text, "-")).replace(/\n/g, "<br>");

  return [
    "🚨 <b>LAPORAN BARU API</b>",
    "",
    `<b>REPORT ID</b> : <code>#${Number(report.id || 0)}</code>`,
    `<b>IP ADDRESS</b> : <code>${escapeTelegramHtml(sanitizePlainText(report.ip_address))}</code>`,
    `<b>TANGGAL</b> : ${escapeTelegramHtml(formatSupportReportDate(report.created_at))}`,
    "",
    `<b>USERNAME</b> : ${escapeTelegramHtml(sanitizePlainText(report.username))}`,
    `<b>ROLE</b> : ${escapeTelegramHtml(sanitizePlainText(report.role_name || report.role_key))}`,
    `<b>EMAIL</b> : ${escapeTelegramHtml(sanitizePlainText(report.email))}`,
    `<b>ENDPOINT</b> : ${escapeTelegramHtml(endpointText || "-")}`,
    `<b>LAMPIRAN</b> : ${attachmentCount}`,
    "<b>ISI</b> :",
    `<blockquote>${issueHtml}</blockquote>`
  ].join("\n");
}

function buildAttachmentCaption(report, attachment, index) {
  return [
    `<b>REPORT ID</b> : <code>#${Number(report.id || 0)}</code>`,
    `<b>USERNAME</b> : ${escapeTelegramHtml(sanitizePlainText(report.username))}`,
    `<b>ENDPOINT</b> : ${escapeTelegramHtml(sanitizePlainText(report.endpoint_path))}`,
    `<b>LAMPIRAN</b> : ${Number(index || 0) + 1}/${Array.isArray(report.attachments_json) ? report.attachments_json.length : 0}`,
    `<b>FILE</b> : ${escapeTelegramHtml(sanitizePlainText(attachment.name))}`
  ].join("\n");
}

async function sendSupportReportToTelegram(report) {
  const chatId = String(process.env.TELEGRAM_REPORT_CHAT_ID || "").trim();
  if (!chatId) throw new Error("TELEGRAM_REPORT_CHAT_ID env is required");

  const message = buildSupportReportMessage(report);
  const sentMessage = await telegramBotRequest("sendMessage", {
    chat_id: chatId,
    text: message,
    parse_mode: "HTML",
    disable_web_page_preview: true
  });

  const attachments = Array.isArray(report.attachments_json) ? report.attachments_json : [];
  for (let i = 0; i < attachments.length; i++) {
    const attachment = normalizeSupportAttachment(attachments[i], i);
    const blob = new Blob([Buffer.from(attachment.dataBase64, "base64")], {
      type: attachment.type || "application/octet-stream"
    });
    const form = new FormData();
    form.append("chat_id", chatId);
    form.append("caption", buildAttachmentCaption(report, attachment, i));
    form.append("parse_mode", "HTML");
    form.append("reply_to_message_id", String(sentMessage.message_id));

    if ((attachment.type || "").startsWith("image/")) {
      form.append("photo", blob, attachment.name || `report-${report.id}-${i + 1}`);
      await telegramBotRequest("sendPhoto", form);
    } else {
      form.append("document", blob, attachment.name || `report-${report.id}-${i + 1}`);
      await telegramBotRequest("sendDocument", form);
    }
  }

  return sentMessage;
}

async function acquireSupportReportLock() {
  await ensureSchema();

  try {
    await sql`
      INSERT INTO job_locks (name, owner, locked_until, updated_at)
      VALUES (${SUPPORT_REPORT_LOCK_NAME}, NULL, NULL, now())
      ON CONFLICT (name) DO NOTHING
    `;
  } catch (e) {
    // ignore
  }

  const out = await sql`
    UPDATE job_locks
    SET owner=${supportReportOwner},
        locked_until=now() + (${SUPPORT_REPORT_LOCK_TTL_SECONDS} || ' seconds')::interval,
        updated_at=now()
    WHERE name=${SUPPORT_REPORT_LOCK_NAME}
      AND (locked_until IS NULL OR locked_until < now() OR owner=${supportReportOwner})
    RETURNING name
  `;
  return !!out.rows[0];
}

async function heartbeatSupportReportLock() {
  try {
    await sql`
      UPDATE job_locks
      SET locked_until=now() + (${SUPPORT_REPORT_LOCK_TTL_SECONDS} || ' seconds')::interval,
          updated_at=now()
      WHERE name=${SUPPORT_REPORT_LOCK_NAME}
        AND owner=${supportReportOwner}
    `;
  } catch (e) {
    // ignore
  }
}

async function releaseSupportReportLock() {
  try {
    await sql`
      UPDATE job_locks
      SET owner=NULL,
          locked_until=NULL,
          updated_at=now()
      WHERE name=${SUPPORT_REPORT_LOCK_NAME}
        AND owner=${supportReportOwner}
    `;
  } catch (e) {
    // ignore
  }
}

async function claimNextSupportReport() {
  const out = await sql`
    UPDATE support_reports
    SET status='sending',
        attempts=attempts + 1,
        started_at=now(),
        updated_at=now(),
        error_message=NULL
    WHERE id = (
      SELECT id
      FROM support_reports
      WHERE status='pending'
      ORDER BY created_at ASC, id ASC
      LIMIT 1
    )
      AND status='pending'
    RETURNING *
  `;
  return out.rows[0] || null;
}

async function markSupportReportSent(reportId, telegramMessageId) {
  await sql`
    UPDATE support_reports
    SET status='sent',
        telegram_message_id=${telegramMessageId || null},
        sent_at=now(),
        updated_at=now(),
        error_message=NULL
    WHERE id=${reportId}
  `;
}

async function markSupportReportFailed(reportId, error) {
  const msg = sanitizePlainText(error && error.message ? error.message : error || "Unknown error");
  await sql`
    UPDATE support_reports
    SET status='failed',
        error_message=${msg},
        updated_at=now()
    WHERE id=${reportId}
  `;
}

async function processSupportReportQueue() {
  if (supportReportLoopPromise) return supportReportLoopPromise;

  supportReportLoopPromise = (async () => {
    let locked = false;
    try {
      locked = await acquireSupportReportLock();
      if (!locked) return false;

      while (true) {
        await heartbeatSupportReportLock();
        const report = await claimNextSupportReport();
        if (!report) break;

        try {
          const sent = await sendSupportReportToTelegram(report);
          await markSupportReportSent(report.id, sent && sent.message_id ? Number(sent.message_id) : null);
        } catch (err) {
          await markSupportReportFailed(report.id, err);
        }
      }
      return true;
    } finally {
      if (locked) await releaseSupportReportLock();
      supportReportLoopPromise = null;
    }
  })();

  return supportReportLoopPromise;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, Number(ms || 0))));
}

async function getSupportReportRow(reportId) {
  if (!reportId) return null;
  const out = await sql`
    SELECT id, status, attempts, telegram_message_id, sent_at, started_at, error_message, created_at, updated_at
    FROM support_reports
    WHERE id=${reportId}
    LIMIT 1
  `;
  return out.rows[0] || null;
}

async function waitForSupportReportDelivery(reportId, options = {}) {
  const timeoutMs = Math.max(1000, Number(options.timeoutMs || process.env.SUPPORT_REPORT_WAIT_MS || 8000));
  const pollMs = Math.max(150, Number(options.pollMs || 400));
  const deadline = Date.now() + timeoutMs;
  let lastRow = null;
  let lastError = null;

  while (Date.now() <= deadline) {
    try {
      await processSupportReportQueue();
    } catch (err) {
      lastError = err;
    }

    try {
      lastRow = await getSupportReportRow(reportId);
    } catch (err) {
      lastError = lastError || err;
    }

    if (lastRow && lastRow.status === 'sent') {
      return { delivered: true, timedOut: false, report: lastRow, error: null };
    }

    if (lastRow && lastRow.status === 'failed') {
      return {
        delivered: false,
        timedOut: false,
        report: lastRow,
        error: lastRow.error_message || (lastError && lastError.message) || 'Gagal mengirim laporan ke Telegram'
      };
    }

    await sleep(pollMs);
  }

  try {
    lastRow = await getSupportReportRow(reportId);
  } catch (err) {
    lastError = lastError || err;
  }

  return {
    delivered: !!(lastRow && lastRow.status === 'sent'),
    timedOut: !(lastRow && lastRow.status === 'sent'),
    report: lastRow,
    error: (lastRow && lastRow.error_message) || (lastError && lastError.message) || null
  };
}

app.post("/auth/google", async (req, res) => {
  try {
    await ensureSchema();

    if (!oauthClient) {
      return send(res, 500, { status: false, code: "GOOGLE_CLIENT_ID_MISSING", tag: "server_error", message: "GOOGLE_CLIENT_ID env is required" });
    }

    const credential = String(req.body && req.body.credential ? req.body.credential : "").trim();
    if (!credential) {
      return send(res, 400, { status: false, code: "MISSING_CREDENTIAL", tag: "bad_request", message: "Missing Google credential" });
    }

    const ticket = await oauthClient.verifyIdToken({ idToken: credential, audience: googleClientId });
    const payload = ticket.getPayload();

    const email = String(payload && payload.email ? payload.email : "").toLowerCase();
    const emailVerified = !!(payload && payload.email_verified);
    const name = String(payload && payload.name ? payload.name : "");
    const picture = String(payload && payload.picture ? payload.picture : "");
    const sub = String(payload && payload.sub ? payload.sub : "");

    if (!email || !emailVerified) {
      return send(res, 401, { status: false, code: "EMAIL_NOT_VERIFIED", tag: "unauthorized", message: "Email not verified" });
    }

    const freePlan = getPlan("free");
    const freeReplace = getPlanReplacePayload(freePlan.key);

    // Upsert user + issue per-user API key dengan role free plan bawaan
    const existing = await sql`SELECT id, username, api_key_id, plan_key, quota_limit, quota_used, last_token, expires_at FROM users WHERE lower(email)=${email} LIMIT 1`;
    let userId;
    let username = null;
    let apiKeyId = null;
    let quotaLimit = Number(freeReplace.quotaLimit || 0);
    let quotaUsed = 0;
    let planKey = freePlan.key;

    if (existing.rows[0]) {
      userId = existing.rows[0].id;
      username = existing.rows[0].username ? String(existing.rows[0].username) : null;
      apiKeyId = existing.rows[0].api_key_id || null;
      planKey = String(existing.rows[0].plan_key || freePlan.key);
      quotaLimit = Number(existing.rows[0].quota_limit ?? freeReplace.quotaLimit ?? 0);
      quotaUsed = Number(existing.rows[0].quota_used || 0);
      await sql`
        UPDATE users
        SET name=${name || null}, google_sub=${sub}, email_verified=true,
            avatar_url=COALESCE(users.avatar_url, ${picture || null}),
            plan_key=COALESCE(NULLIF(users.plan_key, ''), ${freePlan.key}),
            expires_at=COALESCE(expires_at, ${freeReplace.expiresAt}), last_login_at=now()
        WHERE id=${userId}
      `;
    } else {
      const ins = await sql`
        INSERT INTO users (email, username, name, google_sub, avatar_url, email_verified, last_login_at, plan_key, quota_limit, quota_used, expires_at)
        VALUES (${email}, ${null}, ${name || null}, ${sub}, ${picture || null}, true, now(), ${freePlan.key}, ${freeReplace.quotaLimit}, 0, ${freeReplace.expiresAt})
        RETURNING id, username, plan_key, quota_limit, quota_used
      `;
      userId = ins.rows[0].id;
      username = ins.rows[0].username ? String(ins.rows[0].username) : null;
      planKey = String(ins.rows[0].plan_key || freePlan.key);
      quotaLimit = Number(ins.rows[0].quota_limit ?? freeReplace.quotaLimit ?? 0);
      quotaUsed = Number(ins.rows[0].quota_used || 0);
    }

    // Ensure user has an API key
    let apiKey = null;
    if (apiKeyId) {
      const k = await sql`SELECT id, key, quota_limit, quota_used FROM api_keys WHERE id=${apiKeyId} LIMIT 1`;
      if (k.rows[0]) {
        apiKey = k.rows[0].key;
      } else {
        apiKeyId = null;
      }
    }

    if (!apiKeyId) {
      apiKey = generateApiKey("jg_");
      const created = await sql`
        INSERT INTO api_keys (label, key, enabled, expires_at, quota_limit, quota_used)
        VALUES (${`${freePlan.name} ${email}`}, ${apiKey}, true, ${freeReplace.expiresAt}, ${quotaLimit}, 0)
        RETURNING id
      `;
      apiKeyId = created.rows[0].id;
      await sql`UPDATE users SET api_key_id=${apiKeyId} WHERE id=${userId}`;
      quotaUsed = 0;
    }

    const token = issueUserToken({ userId, email });
    await sql`UPDATE users SET last_token=${token} WHERE id=${userId}`;

    const requiresUsername = !username;

    setUserCookie(res, token);

    return send(res, 200, {
      status: true,
      message: requiresUsername ? "Login ok, username wajib diisi dulu" : "Login ok",
      token,
      requiresUsername,
      user: { id: userId, email, name, username },
      apiKey,
      quota: { limit: quotaLimit, used: quotaUsed, remaining: Math.max(0, quotaLimit - quotaUsed) }
    });
  } catch (e) {
    return send(res, 500, { status: false, code: "LOGIN_FAILED", tag: "server_error", message: String(e && e.message ? e.message : e) });
  }
});


// ----------------------
// Auth: Email/Password (Signup/Login/OTP/Forgot/Reset)
// ----------------------
app.post("/auth/signup", async (req, res) => {
  try {
    await ensureSchema();

    const emailRaw = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    const username = normalizeUsername(req.body?.username || req.body?.name || "");
    const name = String(req.body?.name || "").trim();

    if (!emailRaw || !password || !username) {
      return send(res, 400, { status: false, code: "BAD_REQUEST", tag: "bad_request", message: "Email, password, dan username wajib" });
    }
    if (!isAllowedSignupEmail(emailRaw)) {
      return send(res, 400, { status: false, code: "EMAIL_DOMAIN_NOT_ALLOWED", tag: "bad_request", message: "Signup hanya diizinkan untuk Gmail dan Yahoo" });
    }
    const usernameCheck = isValidUsername(username);
    if (!usernameCheck.ok) {
      return send(res, 400, { status: false, code: "INVALID_USERNAME", tag: "bad_request", message: usernameCheck.message });
    }
    if (password.length < 6) {
      return send(res, 400, { status: false, code: "WEAK_PASSWORD", tag: "bad_request", message: "Password minimal 6 karakter" });
    }

    const existing = await sql`SELECT id, username, email_verified, google_sub, password_hash FROM users WHERE lower(email)=${emailRaw} LIMIT 1`;
    if (existing.rows[0] && (existing.rows[0].email_verified || existing.rows[0].google_sub || existing.rows[0].password_hash)) {
      return send(res, 409, { status: false, code: "EMAIL_EXISTS", tag: "conflict", message: "Email sudah terdaftar, silahkan login." });
    }

    if (await isUsernameTaken(username, existing.rows[0]?.id || null)) {
      return send(res, 409, { status: false, code: "USERNAME_EXISTS", tag: "conflict", message: "Username sudah dipakai, silahkan pilih yang lain." });
    }

    const passHash = await bcrypt.hash(password, 10);
    const otp = genOtp6();
    const otpExpMin = Number(process.env.OTP_EXPIRES_MINUTES || 15);
    const otpExpiresAt = new Date(Date.now() + otpExpMin * 60 * 1000);

    // Upsert non-verified user (avoid duplicate unique email)
    const freePlan = getPlan('free');
    const freeReplace = getPlanReplacePayload(freePlan.key);
    const expiresAt = freeReplace.expiresAt;

    if (existing.rows[0]) {
      await sql`UPDATE users SET username=${usernameCheck.username}, name=${name || null}, password_hash=${passHash}, email_verified=false, otp_code=${otp}, otp_expires_at=${otpExpiresAt}, last_login_at=null, plan_key=COALESCE(NULLIF(plan_key, ''), 'free') WHERE lower(email)=${emailRaw}`;
    } else {
      await sql`
        INSERT INTO users (email, username, name, password_hash, email_verified, otp_code, otp_expires_at, plan_key, quota_limit, quota_used, expires_at)
        VALUES (${emailRaw}, ${usernameCheck.username}, ${name || null}, ${passHash}, false, ${otp}, ${otpExpiresAt}, ${freePlan.key}, ${freeReplace.quotaLimit}, 0, ${expiresAt})
      `;
    }

    await sendMail({
      to: emailRaw,
      subject: "Kode OTP Verifikasi",
      html: `
        <div style="font-family:Arial,sans-serif;line-height:1.5">
          <h2 style="margin:0 0 10px">Verifikasi Email</h2>
          <p>Kode OTP kamu:</p>
          <div style="font-size:28px;font-weight:700;letter-spacing:6px;margin:10px 0 18px">${otp}</div>
          <p style="opacity:.85">Berlaku ${otpExpMin} menit. Jangan bagikan kode ini ke siapa pun.</p>
        </div>
      `
    });

    return send(res, 200, { status: true, message: "OTP dikirim ke email. Silahkan verifikasi.", username: usernameCheck.username });
  } catch (e) {
    return send(res, 500, { status: false, code: "SIGNUP_FAILED", tag: "server_error", message: String(e?.message || e) });
  }
});

app.post("/auth/verify-otp", async (req, res) => {
  try {
    await ensureSchema();

    const email = String(req.body?.email || "").trim().toLowerCase();
    const otp = String(req.body?.otp || "").trim();

    if (!email || !otp) {
      return send(res, 400, { status: false, code: "BAD_REQUEST", tag: "bad_request", message: "Email dan OTP wajib" });
    }

    const u = await sql`SELECT id, email_verified, otp_code, otp_expires_at, api_key_id, plan_key, quota_limit, quota_used, expires_at FROM users WHERE email=${email} LIMIT 1`;
    const row = u.rows[0];
    if (!row) return send(res, 404, { status: false, code: "NOT_FOUND", tag: "not_found", message: "Akun tidak ditemukan" });

    if (!row.email_verified) {
      const exp = row.otp_expires_at ? new Date(row.otp_expires_at) : null;
      if (!row.otp_code || String(row.otp_code).trim() !== otp) {
        return send(res, 401, { status: false, code: "OTP_INVALID", tag: "unauthorized", message: "OTP salah" });
      }
      if (!exp || exp.getTime() < Date.now()) {
        return send(res, 401, { status: false, code: "OTP_EXPIRED", tag: "unauthorized", message: "OTP sudah expired, silahkan signup ulang" });
      }
      await sql`UPDATE users SET email_verified=true, otp_code=null, otp_expires_at=null, last_login_at=now() WHERE id=${row.id}`;
    }

    // Ensure per-user API key exists
    let apiKeyId = row.api_key_id || null;
    if (!apiKeyId) {
      const key = generateApiKey("jg_");
      const planMeta = buildPlanMeta(row.plan_key || 'free');
      const insKey = await sql`INSERT INTO api_keys (label, key, enabled, expires_at, quota_limit, quota_used) VALUES (${`${planMeta.planName} ${email}`}, ${key}, true, ${row.expires_at || null}, ${row.quota_limit || planMeta.planQuotaLimit || 0}, 0) RETURNING id`;
      apiKeyId = insKey.rows[0].id;
      await sql`UPDATE users SET api_key_id=${apiKeyId} WHERE id=${row.id}`;
    }

    const token = issueUserToken({ userId: row.id, email });
    await sql`UPDATE users SET last_token=${token} WHERE id=${row.id}`;
    setUserCookie(res, token);

    const krow = await sql`SELECT key, quota_limit, quota_used, expires_at FROM api_keys WHERE id=${apiKeyId} LIMIT 1`;
    return send(res, 200, {
      status: true,
      token,
      apiKey: krow.rows[0]?.key,
      quota: { limit: Number(krow.rows[0]?.quota_limit || 0), used: Number(krow.rows[0]?.quota_used || 0), expiresAt: krow.rows[0]?.expires_at || null }
    });
  } catch (e) {
    return send(res, 500, { status: false, code: "OTP_VERIFY_FAILED", tag: "server_error", message: String(e?.message || e) });
  }
});

app.post("/auth/login", async (req, res) => {
  try {
    await ensureSchema();

    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");

    if (!email || !password) {
      return send(res, 400, { status: false, code: "BAD_REQUEST", tag: "bad_request", message: "Email dan password wajib" });
    }

    const u = await sql`SELECT id, username, password_hash, email_verified, api_key_id, plan_key, quota_limit, quota_used, expires_at FROM users WHERE email=${email} LIMIT 1`;
    const row = u.rows[0];
    if (!row || !row.password_hash) {
      return send(res, 401, { status: false, code: "LOGIN_FAILED", tag: "unauthorized", message: "Email atau password salah" });
    }
    const ok = await bcrypt.compare(password, String(row.password_hash));
    if (!ok) return send(res, 401, { status: false, code: "LOGIN_FAILED", tag: "unauthorized", message: "Email atau password salah" });

    if (!row.email_verified) {
      return send(res, 403, { status: false, code: "EMAIL_NOT_VERIFIED", tag: "forbidden", message: "Email belum terverifikasi. Silahkan signup ulang untuk kirim OTP." });
    }

    let apiKeyId = row.api_key_id || null;
    if (!apiKeyId) {
      const key = generateApiKey("jg_");
      const planMeta = buildPlanMeta(row.plan_key || 'free');
      const insKey = await sql`INSERT INTO api_keys (label, key, enabled, expires_at, quota_limit, quota_used) VALUES (${`${planMeta.planName} ${email}`}, ${key}, true, ${row.expires_at || null}, ${row.quota_limit || planMeta.planQuotaLimit || 0}, 0) RETURNING id`;
      apiKeyId = insKey.rows[0].id;
      await sql`UPDATE users SET api_key_id=${apiKeyId} WHERE id=${row.id}`;
    }

    const token = issueUserToken({ userId: row.id, email });
    await sql`UPDATE users SET last_token=${token}, last_login_at=now() WHERE id=${row.id}`;
    setUserCookie(res, token);

    const krow = await sql`SELECT key, quota_limit, quota_used, expires_at FROM api_keys WHERE id=${apiKeyId} LIMIT 1`;
    return send(res, 200, {
      status: true,
      token,
      requiresUsername: !row.username,
      user: { id: row.id, email, username: row.username || null },
      apiKey: krow.rows[0]?.key,
      quota: { limit: Number(krow.rows[0]?.quota_limit || 0), used: Number(krow.rows[0]?.quota_used || 0), expiresAt: krow.rows[0]?.expires_at || null }
    });
  } catch (e) {
    return send(res, 500, { status: false, code: "LOGIN_FAILED", tag: "server_error", message: String(e?.message || e) });
  }
});

app.post("/auth/forgot-password", async (req, res) => {
  try {
    await ensureSchema();
    const email = String(req.body?.email || "").trim().toLowerCase();
    if (!email) return send(res, 400, { status: false, code: "BAD_REQUEST", tag: "bad_request", message: "Email wajib" });

    const u = await sql`SELECT id FROM users WHERE email=${email} LIMIT 1`;
    const row = u.rows[0];
    if (!row) {
      return send(res, 404, { status: false, code: "EMAIL_NOT_REGISTERED", tag: "not_found", message: "Email tidak terdaftar" });
    }

    const token = genToken(24);
    const expMin = Number(process.env.RESET_EXPIRES_MINUTES || 30);
    const resetExpiresAt = new Date(Date.now() + expMin * 60 * 1000);
    await sql`UPDATE users SET reset_token=${token}, reset_expires_at=${resetExpiresAt} WHERE id=${row.id}`;

    const baseUrl = getFrontendBaseUrl(req);
    const link = `${baseUrl}/docs.html#reset?token=${encodeURIComponent(token)}`;

    await sendMail({
      to: email,
      subject: "Reset Password",
      html: `
        <div style="font-family:Arial,sans-serif;line-height:1.5">
          <h2 style="margin:0 0 10px">Reset Password</h2>
          <p>Klik link di bawah untuk reset password (berlaku ${expMin} menit):</p>
          <p><a href="${link}">${link}</a></p>
          <p style="opacity:.85">Jika kamu tidak meminta reset password, abaikan email ini.</p>
        </div>
      `
    });

    return send(res, 200, { status: true, message: "Link reset password dikirim ke email." });
  } catch (e) {
    return send(res, 500, { status: false, code: "FORGOT_FAILED", tag: "server_error", message: String(e?.message || e) });
  }
});

app.post("/auth/reset-password", async (req, res) => {
  try {
    await ensureSchema();

    const token = String(req.body?.token || "").trim();
    const password = String(req.body?.password || "");

    if (!token || !password) {
      return send(res, 400, { status: false, code: "BAD_REQUEST", tag: "bad_request", message: "Token dan password wajib" });
    }
    if (password.length < 6) {
      return send(res, 400, { status: false, code: "WEAK_PASSWORD", tag: "bad_request", message: "Password minimal 6 karakter" });
    }

    const u = await sql`SELECT id, email, reset_expires_at FROM users WHERE reset_token=${token} LIMIT 1`;
    const row = u.rows[0];
    if (!row) return send(res, 401, { status: false, code: "TOKEN_INVALID", tag: "unauthorized", message: "Token reset tidak valid" });

    const exp = row.reset_expires_at ? new Date(row.reset_expires_at) : null;
    if (!exp || exp.getTime() < Date.now()) {
      return send(res, 401, { status: false, code: "TOKEN_EXPIRED", tag: "unauthorized", message: "Token reset sudah expired" });
    }

    const passHash = await bcrypt.hash(password, 10);
    await sql`UPDATE users SET password_hash=${passHash}, reset_token=null, reset_expires_at=null, last_login_at=now() WHERE id=${row.id}`;

    const tokenJwt = issueUserToken({ userId: row.id, email: row.email });
    await sql`UPDATE users SET last_token=${tokenJwt} WHERE id=${row.id}`;
    setUserCookie(res, tokenJwt);

    return send(res, 200, { status: true, token: tokenJwt, message: "Password berhasil direset" });
  } catch (e) {
    return send(res, 500, { status: false, code: "RESET_FAILED", tag: "server_error", message: String(e?.message || e) });
  }
});

app.get("/auth/me", requireUser, async (req, res) => {
  try {
    await ensureSchema();
    const userId = Number(req.user.sub);
    const out = await sql`
      SELECT
        u.id, u.email, u.username, u.name, u.avatar_url, u.created_at, u.last_login_at, u.plan_key, u.quota_limit, u.quota_used, u.api_key_id,
        u.access_key_value, u.access_key_name, u.access_key_balance,
        u.expires_at, u.last_apikey_rotated_at,
        k.key AS api_key, k.enabled AS api_key_enabled, k.expires_at AS api_key_expires_at, k.quota_limit AS api_key_quota_limit, k.quota_used AS api_key_quota_used
      FROM users u
      LEFT JOIN api_keys k ON k.id = u.api_key_id
      WHERE u.id=${userId}
      LIMIT 1
    `;
    const user = out.rows[0] || { id: userId, email: req.user.email, plan_key: 'free' };
    const userPayload = Object.assign({}, user, buildPlanMeta(user.plan_key || 'free'));
    userPayload.requires_username = !userPayload.username;
    return send(res, 200, { status: true, user: userPayload });
  } catch (e) {
    return send(res, 500, { status: false, code: "ME_FAILED", tag: "server_error", message: String(e && e.message ? e.message : e) });
  }
});

app.get("/api/transactions/history", requireUser, async (req, res) => {
  try {
    await ensureSchema();
    const userId = Number(req.user.sub || 0);
    if (!userId) {
      return send(res, 401, { status: false, code: "UNAUTHORIZED", tag: "unauthorized", message: "Unauthorized" });
    }

    await sql`
      UPDATE access_key_orders
      SET status='REJECTED',
          updated_at=now(),
          notes=COALESCE(notes, 'Auto ditolak karena tidak ada konfirmasi pembayaran dalam 10 menit'),
          result_json = coalesce(result_json, '{}'::jsonb) || ${JSON.stringify({
            checkout: {
              cancelledReason: 'manual_payment_timeout',
              cancelledAt: new Date().toISOString(),
              message: 'Tidak ada konfirmasi pembayaran dalam 10 menit. Order auto ditolak dan pembayaran dianggap tidak sah.'
            }
          })}::jsonb
      WHERE user_id=${userId}
        AND status IN ('AWAITING_MANUAL', 'PENDING')
        AND created_at <= now() - interval '10 minutes'
    `;

    const planOut = await sql`
      SELECT order_id, plan_key, amount, status, created_at, updated_at, paid_at, applied_at
      FROM plan_orders
      WHERE user_id=${userId}
        AND created_at >= now() - interval '5 months'
      ORDER BY created_at DESC
      LIMIT 100
    `;

    const accessOut = await sql`
      SELECT order_id, qty, quantity, amount, status, created_at, updated_at, paid_at, applied_at
      FROM access_key_orders
      WHERE user_id=${userId}
        AND created_at >= now() - interval '5 months'
      ORDER BY created_at DESC
      LIMIT 100
    `;

    const planRows = (planOut.rows || []).map((row) => {
      const plan = getPlan(row.plan_key);
      return {
        source: "plan_order",
        orderId: row.order_id,
        productType: "API Key",
        productName: plan && plan.name ? plan.name : (row.plan_key || 'API Key'),
        qty: 1,
        amount: Number(row.amount || 0),
        status: row.status || 'UNKNOWN',
        createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
        updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
        paidAt: row.paid_at ? new Date(row.paid_at).toISOString() : null,
        appliedAt: row.applied_at ? new Date(row.applied_at).toISOString() : null
      };
    });

    const accessRows = (accessOut.rows || []).map((row) => ({
      source: "access_key_order",
      orderId: row.order_id,
      productType: "Access Key",
      productName: "Access Key",
      qty: Number(row.qty || row.quantity || 0),
      amount: Number(row.amount || 0),
      status: row.status || 'UNKNOWN',
      createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
      updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
      paidAt: row.paid_at ? new Date(row.paid_at).toISOString() : null,
      appliedAt: row.applied_at ? new Date(row.applied_at).toISOString() : null
    }));

    const items = planRows.concat(accessRows).sort((a, b) => {
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });

    return send(res, 200, {
      status: true,
      rangeMonths: 5,
      total: items.length,
      items
    });
  } catch (e) {
    return send(res, 500, { status: false, code: "TRANSACTION_HISTORY_FAILED", tag: "server_error", message: String(e && e.message ? e.message : e) });
  }
});

app.post("/api/support/report", requireUser, async (req, res) => {
  try {
    await ensureSchema();

    const userId = Number(req.user.sub || 0);
    if (!userId) {
      return send(res, 401, { status: false, code: "UNAUTHORIZED", tag: "unauthorized", message: "Unauthorized" });
    }

    const issueText = String(req.body?.issue || "").trim();
    const endpointName = String(req.body?.endpointName || "").trim();
    const endpointPath = String(req.body?.endpointPath || "").trim();

    if (!issueText) {
      return send(res, 400, { status: false, code: "ISSUE_REQUIRED", tag: "bad_request", message: "Kendala wajib diisi" });
    }

    const rawAttachments = Array.isArray(req.body?.attachments) ? req.body.attachments : [];
    if (rawAttachments.length > SUPPORT_REPORT_MAX_ATTACHMENTS) {
      return send(res, 400, {
        status: false,
        code: "TOO_MANY_ATTACHMENTS",
        tag: "bad_request",
        message: `Maksimal ${SUPPORT_REPORT_MAX_ATTACHMENTS} lampiran`
      });
    }

    let totalBytes = 0;
    const attachments = rawAttachments.map((item, index) => {
      const normalized = normalizeSupportAttachment(item, index);
      totalBytes += Number(normalized.size || 0);
      return normalized;
    });

    if (totalBytes > SUPPORT_REPORT_MAX_TOTAL_BYTES) {
      return send(res, 400, {
        status: false,
        code: "ATTACHMENTS_TOO_LARGE",
        tag: "bad_request",
        message: "Total ukuran lampiran melebihi batas 6 MB"
      });
    }

    const out = await sql`
      SELECT u.id, u.email, u.username, u.name, u.plan_key
      FROM users u
      WHERE u.id=${userId}
      LIMIT 1
    `;
    const row = out.rows[0];
    if (!row) {
      return send(res, 404, { status: false, code: "USER_NOT_FOUND", tag: "not_found", message: "User tidak ditemukan" });
    }

    const planMeta = buildPlanMeta(row.plan_key || "free");
    const username = row.username || row.name || (row.email ? String(row.email).split("@")[0] : `user-${userId}`);

    const ins = await sql`
      INSERT INTO support_reports (
        user_id, username, role_key, role_name, email, endpoint_name, endpoint_path, issue_text, ip_address, attachments_json, status, created_at, updated_at
      )
      VALUES (
        ${userId},
        ${username},
        ${planMeta.planKey},
        ${planMeta.planName},
        ${row.email || null},
        ${endpointName || null},
        ${endpointPath || null},
        ${issueText},
        ${getRequestIp(req)},
        ${JSON.stringify(attachments)},
        'pending',
        now(),
        now()
      )
      RETURNING id, created_at
    `;

    const reportId = ins.rows[0]?.id || null;
    const delivery = await waitForSupportReportDelivery(reportId, {
      timeoutMs: Number(process.env.SUPPORT_REPORT_WAIT_MS || 8000),
      pollMs: Number(process.env.SUPPORT_REPORT_POLL_MS || 400)
    });

    if (delivery.delivered) {
      return send(res, 200, {
        status: true,
        queued: false,
        delivered: true,
        reportId,
        message: "Laporan berhasil dikirim ke Telegram."
      });
    }

    if (delivery.report && delivery.report.status === 'failed') {
      return send(res, 500, {
        status: false,
        code: "REPORT_DELIVERY_FAILED",
        tag: "server_error",
        reportId,
        message: String(delivery.error || 'Gagal mengirim laporan ke Telegram')
      });
    }

    return send(res, 202, {
      status: true,
      queued: true,
      delivered: false,
      reportId,
      message: "Laporan masuk antrean. Pengiriman Telegram masih diproses.",
      detail: delivery.error || null
    });
  } catch (e) {
    return send(res, 500, {
      status: false,
      code: "REPORT_CREATE_FAILED",
      tag: "server_error",
      message: String(e && e.message ? e.message : e)
    });
  }
});

app.post("/auth/set-username", requireUser, async (req, res) => {
  try {
    await ensureSchema();
    const userId = Number(req.user.sub);
    const username = normalizeUsername(req.body?.username || "");
    const usernameCheck = isValidUsername(username);
    if (!usernameCheck.ok) {
      return send(res, 400, { status: false, code: "INVALID_USERNAME", tag: "bad_request", message: usernameCheck.message });
    }

    const current = await sql`SELECT id, username FROM users WHERE id=${userId} LIMIT 1`;
    const row = current.rows[0];
    if (!row) {
      return send(res, 404, { status: false, code: "NOT_FOUND", tag: "not_found", message: "User tidak ditemukan" });
    }

    const currentUsername = row.username ? String(row.username) : null;
    if (currentUsername && currentUsername.toLowerCase() !== usernameCheck.username.toLowerCase()) {
      return send(res, 409, { status: false, code: "USERNAME_ALREADY_SET", tag: "conflict", message: "Username sudah pernah diatur dan tidak bisa diganti di flow ini." });
    }

    if (await isUsernameTaken(usernameCheck.username, userId)) {
      return send(res, 409, { status: false, code: "USERNAME_EXISTS", tag: "conflict", message: "Username sudah dipakai, silahkan pilih yang lain." });
    }

    await sql`UPDATE users SET username=${usernameCheck.username} WHERE id=${userId}`;
    return send(res, 200, { status: true, message: "Username berhasil disimpan", username: usernameCheck.username });
  } catch (e) {
    return send(res, 500, { status: false, code: "SET_USERNAME_FAILED", tag: "server_error", message: String(e?.message || e) });
  }
});

app.post("/auth/update-avatar", requireUser, async (req, res) => {
  try {
    await ensureSchema();
    const userId = Number(req.user.sub);
    const url = String(req.body?.avatarUrl || "").trim();

    if (url && !/^https?:\/\//i.test(url)) {
      return send(res, 400, { status: false, code: "BAD_URL", tag: "bad_request", message: "Avatar URL harus diawali http(s)://" });
    }

    await sql`UPDATE users SET avatar_url=${url || null} WHERE id=${userId}`;
    return send(res, 200, { status: true, message: "Avatar updated" });
  } catch (e) {
    return send(res, 500, { status: false, code: "AVATAR_FAILED", tag: "server_error", message: String(e?.message || e) });
  }
});

app.post("/auth/rotate-apikey", requireUser, async (req, res) => {
  try {
    await ensureSchema();
    const userId = Number(req.user.sub);

    const u = await sql`SELECT id, email, api_key_id, quota_limit, quota_used, last_apikey_rotated_at, apikey_change_day, apikey_change_count FROM users WHERE id=${userId} LIMIT 1`;
    const row = u.rows[0];
    if (!row) return send(res, 404, { status: false, code: "NOT_FOUND", tag: "not_found", message: "User tidak ditemukan" });
    if (!row.api_key_id) return send(res, 400, { status: false, code: "NO_APIKEY", tag: "bad_request", message: "User belum punya API key" });

    // Rate limit: max 3 successful changes per day (rotate/set).
    const todayRes = await sql`SELECT current_date AS d`;
    const today = todayRes.rows?.[0]?.d;
    const sameDay = row.apikey_change_day && today && String(row.apikey_change_day) === String(today);
    const usedToday = sameDay ? Number(row.apikey_change_count || 0) : 0;
    if (usedToday >= 3) {
      return send(res, 429, { status: false, code: "ROTATE_LIMIT_DAILY", tag: "rate_limited", message: "Ganti API key maksimal 3x dalam sehari. Coba lagi besok." });
    }

    const newKey = generateApiKey("jg_");
    await sql`UPDATE api_keys SET key=${newKey}, label=${row.email} WHERE id=${row.api_key_id}`;
    await sql`
      UPDATE users
      SET last_apikey_rotated_at=now(),
          apikey_change_day=current_date,
          apikey_change_count=${usedToday + 1}
      WHERE id=${userId}
    `;

    return send(res, 200, { status: true, apiKey: newKey, message: "API key berhasil diganti" });
  } catch (e) {
    return send(res, 500, { status: false, code: "ROTATE_FAILED", tag: "server_error", message: String(e?.message || e) });
  }
});

app.post("/auth/set-apikey", requireUser, async (req, res) => {
  try {
    await ensureSchema();
    const userId = Number(req.user.sub);
    const desired = String(req.body?.apiKey || '').trim();

    if (!desired) return send(res, 400, { status: false, code: 'MISSING_KEY', tag: 'bad_request', message: 'API key tidak boleh kosong' });
    // User request: min 4 chars, max bebas (we still cap very large input for safety).
    if (desired.length < 4) return send(res, 400, { status: false, code: 'BAD_KEY', tag: 'bad_request', message: 'Panjang API key minimal 4 karakter' });
    if (desired.length > 4096) return send(res, 400, { status: false, code: 'BAD_KEY', tag: 'bad_request', message: 'API key terlalu panjang' });
    if (!/^[A-Za-z0-9_\-\.]+$/.test(desired)) return send(res, 400, { status: false, code: 'BAD_KEY', tag: 'bad_request', message: 'API key hanya boleh huruf/angka/._-' });

    const u = await sql`SELECT id, email, api_key_id, last_apikey_rotated_at, apikey_change_day, apikey_change_count FROM users WHERE id=${userId} LIMIT 1`;
    const row = u.rows[0];
    if (!row) return send(res, 404, { status: false, code: 'NOT_FOUND', tag: 'not_found', message: 'User tidak ditemukan' });
    if (!row.api_key_id) return send(res, 400, { status: false, code: 'NO_APIKEY', tag: 'bad_request', message: 'User belum punya API key' });

    // If user is saving the same key, treat as no-op and don't apply cooldown.
    const curKeyRes = await sql`SELECT key FROM api_keys WHERE id=${row.api_key_id} LIMIT 1`;
    const currentKey = curKeyRes.rows?.[0]?.key ? String(curKeyRes.rows[0].key) : '';
    if (currentKey && currentKey === desired) {
      return send(res, 200, { status: true, apiKey: desired, message: 'API key tidak berubah (sudah sama)' });
    }

    // Rate limit: max 3 successful changes per day (rotate/set).
    const todayRes = await sql`SELECT current_date AS d`;
    const today = todayRes.rows?.[0]?.d;
    const sameDay = row.apikey_change_day && today && String(row.apikey_change_day) === String(today);
    const usedToday = sameDay ? Number(row.apikey_change_count || 0) : 0;
    if (usedToday >= 3) {
      return send(res, 429, { status: false, code: 'ROTATE_LIMIT_DAILY', tag: 'rate_limited', message: 'Ganti API key maksimal 3x dalam sehari. Coba lagi besok.' });
    }

    // Ensure uniqueness
    const exists = await sql`SELECT id FROM api_keys WHERE key=${desired} LIMIT 1`;
    if (exists.rows[0]) {
      return send(res, 409, { status: false, code: 'KEY_TAKEN', tag: 'conflict', message: 'API key sudah digunakan. Pilih yang lain.' });
    }

    // Only set cooldown if the key update actually succeeds.
    const upd = await sql`UPDATE api_keys SET key=${desired}, label=${row.email} WHERE id=${row.api_key_id} RETURNING id`;
    if (!upd.rows || !upd.rows[0]) {
      return send(res, 500, { status: false, code: 'SETKEY_NOUPDATE', tag: 'server_error', message: 'Gagal menyimpan API key (tidak ada perubahan)' });
    }
    await sql`
      UPDATE users
      SET last_apikey_rotated_at=now(),
          apikey_change_day=current_date,
          apikey_change_count=${usedToday + 1}
      WHERE id=${userId}
    `;
    return send(res, 200, { status: true, apiKey: desired, message: 'API key berhasil disimpan' });
  } catch (e) {
    return send(res, 500, { status: false, code: 'SETKEY_FAILED', tag: 'server_error', message: String(e?.message || e) });
  }
});

app.post("/auth/logout", async (req, res) => {
  try {
    const auth = (req.headers && req.headers.authorization) ? String(req.headers.authorization) : "";
    const bearerToken = auth.startsWith("Bearer ") ? auth.slice(7) : null;
    const cookieHeader = req.headers && req.headers.cookie ? String(req.headers.cookie) : "";
    const cookieMatch = cookieHeader.match(/(?:^|;\s*)jg_user=([^;]+)/);
    const cookieToken = cookieMatch ? decodeURIComponent(cookieMatch[1]) : null;
    const token = bearerToken || cookieToken;
    if (token) {
      await sql`UPDATE users SET last_token=null WHERE last_token=${token}`;
    }
  } catch (e) {}
  clearUserCookie(res);
  return send(res, 200, { status: true, message: "Logged out" });
});

// Serve file sementara (hasil gambar) via URL
//const tmpDir = path.join(__dirname, "public", "tmp");
//fs.mkdirSync(tmpDir, { recursive: true });
//app.use("/tmp", express.static(tmpDir, { maxAge: 0, etag: false }));

// DB init (best-effort)
ensureSchema()
  .then(() => ensureAdminFromEnv())
  .then(() => ensureFreeLimitKey())
  .then((a) => {
    if (a?.bootstrapped) {
      console.log("[ADMIN] Admin user created from ENV:", a.username);
    }
  })
  .catch((e) => {
    console.log("[WARN] Admin bootstrap skipped:", e.message);
  });

const fiturPath = path.join(__dirname, "fitur");

function countFiturEndpoints() {
  try {
    let count = 0;
    if (!fs.existsSync(fiturPath)) return 0;
    const categories = fs.readdirSync(fiturPath);
    for (const cat of categories) {
      const catPath = path.join(fiturPath, cat);
      if (!fs.existsSync(catPath) || !fs.statSync(catPath).isDirectory()) continue;
      const files = fs.readdirSync(catPath).filter((f) => f.endsWith(".js"));
      count += files.length;
    }
    // include dashboard endpoints (non-fitur)
    count += 1; // /api/dashboard/cekapikey
    return count;
  } catch (e) {
    return 0;
  }
}

function loadFitur() {
  if (!fs.existsSync(fiturPath)) return;
  const categories = fs.readdirSync(fiturPath);
  for (const cat of categories) {
    const catPath = path.join(fiturPath, cat);
    if (!fs.statSync(catPath).isDirectory()) continue;
    const files = fs.readdirSync(catPath).filter(f => f.endsWith(".js"));
    for (const file of files) {
      const name = file.replace(".js", "");
      const modulePath = path.join(catPath, file);

      // Lazy-require: kalau ada 1 fitur yang error (mis. canvas di serverless),
      // jangan bikin seluruh server crash. Fitur lain tetap jalan.
      app.get(`/api/${cat}/${name}`, requireApiKey, async (req, res) => {
        try {
          const endpointPath = `/api/${cat}/${name}`;
          const featureFlag = await getFeatureFlag(endpointPath);
          if (featureFlag && featureFlag.enabled === false) {
            return send(res, 503, {
              status: false,
              code: 'FEATURE_DISABLED',
              tag: 'maintenance',
              endpoint: endpointPath,
              message: featureFlag.maintenanceMessage || 'Fitur sedang dimatikan, kemungkinan sedang maintenance.'
            });
          }

          const handler = require(modulePath);
          return handler(req, res);
        } catch (e) {
          console.error(`[FITUR-ERROR] ${cat}/${name}:`, e?.message || e);
          return send(res, 500, {
            status: false,
            message: `Fitur ${cat}/${name} error di server.`,
          });
        }
      });
    }
  }
}

loadFitur();

// Dashboard endpoint: cek apikey (does NOT consume quota)

// Public: cek sisa limit FreeLimit hari ini (WITA)
app.get("/api/free-limit-status", async (req, res) => {
  try {
    await ensureSchema();

    // WITA day YYYY-MM-DD
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Makassar", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
    const y = parts.find(p => p.type === "year")?.value;
    const m = parts.find(p => p.type === "month")?.value;
    const d = parts.find(p => p.type === "day")?.value;
    const dayISO = `${y}-${m}-${d}`;

    const keyRow = await sql`SELECT id FROM api_keys WHERE key='FreeLimit' LIMIT 1`;
    const keyId = keyRow.rows?.[0]?.id;
    const limit = 200;

    let usedToday = 0;
    if (keyId) {
      const cur = await sql`
        SELECT count FROM api_key_usage_daily
        WHERE api_key_id=${keyId} AND day=${dayISO}::date
        LIMIT 1
      `;
      usedToday = Number(cur.rows?.[0]?.count || 0);
    }

    const remaining = Math.max(0, limit - usedToday);
    const nextResetAt = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d), 16, 0, 0, 0));

    return send(res, 200, {
      status: true,
      key: "FreeLimit",
      day: dayISO,
      quotaLimit: limit,
      quotaUsed: usedToday,
      remainingQuota: remaining,
      resetAt: "00:00 WITA",
      resetAtIso: nextResetAt.toISOString(),
      resetTimeZone: "Asia/Makassar"
    });
  } catch (e) {
    return send(res, 500, {
      status: false,
      code: "FREE_LIMIT_STATUS_FAILED",
      message: "Gagal mengambil status FreeLimit: " + (e.message || "unknown")
    });
  }
});

app.get("/api/dashboard/cekapikey", async (req, res) => {
  try {
    await ensureSchema();
    const featureFlag = await getFeatureFlag('/api/dashboard/cekapikey');
    if (featureFlag && featureFlag.enabled === false) {
      return send(res, 503, {
        status: false,
        code: 'FEATURE_DISABLED',
        tag: 'maintenance',
        endpoint: '/api/dashboard/cekapikey',
        message: featureFlag.maintenanceMessage || 'Fitur sedang dimatikan, kemungkinan sedang maintenance.'
      });
    }
    const key = (req.query.apikey || req.query.api_key || "").toString().trim();
    if (!key) {
      return send(res, 400, { status: false, code: "MISSING_APIKEY", tag: "missing", message: "Missing API key" });
    }

    const out = await sql`
      SELECT id, label, key, enabled, expires_at, quota_limit, quota_used, limit_per_minute, created_at, last_used_at
      FROM api_keys
      WHERE key=${key}
      LIMIT 1
    `;
    const r = out.rows?.[0];
    if (!r) {
      return send(res, 404, { status: false, code: "INVALID_APIKEY", tag: "invalid", message: "Invalid API key" });
    }

    const exp = r.expires_at ? new Date(r.expires_at) : null;
    const expired = exp ? exp.getTime() <= Date.now() : false;

    if (!r.enabled) {
      return send(res, 403, {
        status: false,
        code: "DISABLED_APIKEY",
        tag: "disabled",
        message: "API key disabled",
        apikey: { name: r.label, key: r.key }
      });
    }

    if (expired) {
      return send(res, 403, {
        status: false,
        code: "EXPIRED_APIKEY",
        tag: "expired",
        message: "API key expired",
        apikey: {
          name: r.label,
          key: r.key,
          quotaLimit: r.quota_limit,
          quotaUsed: r.quota_used,
          remainingQuota: r.quota_limit != null ? Math.max(0, r.quota_limit - r.quota_used) : null,
          expiresAt: exp.toISOString(),
          daysRemaining: 0
        }
      });
    }

    const remaining = r.quota_limit != null ? Math.max(0, Number(r.quota_limit) - Number(r.quota_used || 0)) : null;

    return res.json({
      status: true,
      valid: true,
      tag: "active",
      code: "APIKEY_OK",
      apikey: {
        name: r.label,
        key: r.key,
        used: Number(r.quota_used || 0),
        limit: r.quota_limit,
        remaining,
        expiresAt: exp ? exp.toISOString() : null,
        daysRemaining: daysRemaining(exp),
        limitPerMinute: r.limit_per_minute
      }
    });
  } catch (e) {
    return send(res, 500, {
      status: false,
      code: "DB_CONNECT_FAILED",
      tag: "db_error",
      message: "Error connecting to database: " + (e.message || "fetch failed"),
      hint: "Pastikan DATABASE_URL Neon sudah benar dan environment Production aktif"
    });
  }
});

// Monitor endpoint (realtime data is persisted in Redis if configured)
app.get("/api/monitor/stats", (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");

  (async () => {
    try {
      const activityDayWita = getWitaDayISO();
      const dbStats = await readMonitorFromDb();
      const r = dbStats || await readMonitorFromRedis();
      const st = r || monitorState;
      const daily = await readDailyMonitorFromDb(activityDayWita) || await readDailyMonitorFromRedis(activityDayWita) || getInMemoryDailyMonitor(activityDayWita);

      const avgLatency = st.latencyCount ? Math.round(st.latencySumMs / st.latencyCount) : 0;
      const dailyTotal = (daily.okRequests || 0) + (daily.errRequests || 0);
      const successRate = dailyTotal ? ((daily.okRequests || 0) / dailyTotal) : 0;

      const top = Array.from((st.endpointHits || new Map()).entries())
        .filter(([endpoint]) => !shouldHideTopFeatureEndpoint(endpoint))
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([endpoint, hits]) => ({ endpoint, hits }));

      const platform = os.platform();
      const node = process.version;
      const runtime = process.env.VERCEL ? "vercel" : "node";

      const mem = process.memoryUsage();
      const usedMB = Math.round((mem.rss || 0) / 1024 / 1024);
      const totalMB = Math.round((os.totalmem() || 0) / 1024 / 1024);
      const memPct = totalMB ? Math.min(100, Math.round((usedMB / totalMB) * 1000) / 10) : 0;

      let disk = null;
      try {
        const out = execSync("df -k /tmp", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim().split("\n");
        if (out.length >= 2) {
          const parts = out[1].split(/\s+/);
          const totalKb = Number(parts[1] || 0);
          const usedKb = Number(parts[2] || 0);
          const totalGb = totalKb ? Math.round((totalKb / 1024 / 1024) * 10) / 10 : 0;
          const usedGb = usedKb ? Math.round((usedKb / 1024 / 1024) * 10) / 10 : 0;
          const pct = totalKb ? Math.min(100, Math.round((usedKb / totalKb) * 1000) / 10) : 0;
          disk = { usedGb, totalGb, percent: pct };
        }
      } catch (e) {}

      let endpointsCount = countFiturEndpoints();
      const topActiveUsers = await getTopActiveUsers(20, activityDayWita);

      return res.json({
        status: true,
        persisted: Boolean(dbStats || r),
        lifetimeRequests: Number(st.lifetimeRequests || 0),
        avgLatencyMs: avgLatency,
        successRate,
        successRateDayWita: activityDayWita,
        endpoints: endpointsCount,
        resource: {
          cpuPercent: 0,
          ram: { usedMB, totalMB, percent: memPct },
          disk
        },
        environment: { platform, node, runtime },
        activityDayWita,
        resetAtWita: getNextWitaResetIso(),
        liveFeed: (st.liveFeed || []).filter((item) => !shouldHideFeedItem(item)).slice(0, 12),
        topFeatures: top,
        topActiveUsers
      });
    } catch (e) {
      return send(res, 500, { status: false, message: e.message || "monitor failed" });
    }
  })();
});

// Realtime stream (SSE). One long connection; UI updates every ~1s.
app.get('/api/monitor/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  let closed = false;
  req.on('close', () => { closed = true; });

  const sendEvent = (event, data) => {
    if (closed) return;
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  sendEvent('hello', { status: true, redis: Boolean(redis) });

  const iv = setInterval(async () => {
    if (closed) {
      clearInterval(iv);
      return;
    }
    try {
      const activityDayWita = getWitaDayISO();
      const dbStats = await readMonitorFromDb();
      const r = dbStats || await readMonitorFromRedis();
      const st = r || monitorState;
      const daily = await readDailyMonitorFromDb(activityDayWita) || await readDailyMonitorFromRedis(activityDayWita) || getInMemoryDailyMonitor(activityDayWita);
      const avgLatency = st.latencyCount ? Math.round(st.latencySumMs / st.latencyCount) : 0;
      const dailyTotal = (daily.okRequests || 0) + (daily.errRequests || 0);
      const successRate = dailyTotal ? ((daily.okRequests || 0) / dailyTotal) : 0;
      const top = Array.from((st.endpointHits || new Map()).entries())
        .filter(([endpoint]) => !shouldHideTopFeatureEndpoint(endpoint))
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([endpoint, hits]) => ({ endpoint, hits }));

      let endpointsCount = countFiturEndpoints();
      const topActiveUsers = await getTopActiveUsers(20, activityDayWita);

      const platform = os.platform();
      const node = process.version;
      const runtime = process.env.VERCEL ? "vercel" : "node";

      const mem = process.memoryUsage();
      const usedMB = Math.round((mem.rss || 0) / 1024 / 1024);
      const totalMB = Math.round((os.totalmem() || 0) / 1024 / 1024);
      const memPct = totalMB ? Math.min(100, Math.round((usedMB / totalMB) * 1000) / 10) : 0;

      let disk = null;
      try {
        const out = execSync("df -k /tmp", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim().split("\n");
        if (out.length >= 2) {
          const parts = out[1].split(/\s+/);
          const totalKb = Number(parts[1] || 0);
          const usedKb = Number(parts[2] || 0);
          const totalGb = totalKb ? Math.round((totalKb / 1024 / 1024) * 10) / 10 : 0;
          const usedGb = usedKb ? Math.round((usedKb / 1024 / 1024) * 10) / 10 : 0;
          const pct = totalKb ? Math.min(100, Math.round((usedKb / totalKb) * 1000) / 10) : 0;
          disk = { usedGb, totalGb, percent: pct };
        }
      } catch (e) {}

      sendEvent('stats', {
        status: true,
        persisted: Boolean(dbStats || r),
        lifetimeRequests: Number(st.lifetimeRequests || 0),
        avgLatencyMs: avgLatency,
        successRate,
        successRateDayWita: activityDayWita,
        endpoints: endpointsCount,
        resource: { cpuPercent: 0, ram: { usedMB, totalMB, percent: memPct }, disk },
        environment: { platform, node, runtime },
        activityDayWita,
        resetAtWita: getNextWitaResetIso(),
        liveFeed: (st.liveFeed || []).filter((item) => !shouldHideFeedItem(item)).slice(0, 12),
        topFeatures: top,
        topActiveUsers
      });
    } catch (e) {
      // ignore
    }
  }, 1000);
});

// Admin API (login + CRUD apikey)
app.use("/admin", adminRoutes);
app.use("/admin/billing", purchaseAdminRoutes);
app.use("/admin/access-key", accessKeyAdminRoutes);
app.use("/admin/notices", noticeAdminRoutes);
app.use("/admin/redeem-codes", redeemAdminRoutes);

// Public/User billing routes
app.use("/api/purchase", purchaseRoutes);
app.use("/api/access-key", accessKeyRoutes);
app.use("/api/notices", noticeUserRoutes);
app.use("/api/redeem-codes", redeemUserRoutes);

// Config untuk UI (frontend akan memanggil endpoint ini)
app.get('/config', (req,res)=>{ res.json({ status: true, ...config }); });

// Docs config (protected) - dipakai oleh docs.html setelah login
app.get('/api/docs-config', requireUser, async (req, res) => {
  await ensureSchema();
  const userId = Number(req.user.sub);
  const out = await sql`SELECT username FROM users WHERE id=${userId} LIMIT 1`;
  const username = out.rows[0]?.username ? String(out.rows[0].username).trim() : '';
  if (!username) {
    return send(res, 403, { status: false, code: 'USERNAME_REQUIRED', tag: 'forbidden', message: 'Username wajib diisi sebelum masuk ke docs.' });
  }
  const tagsWithFlags = await buildTagsWithFeatureFlags(config.tags);
  return res.json({ status: true, settings: config.settings, tags: tagsWithFlags });
});



// halaman 404 saat orang akses backend
// ======================
// Pretty 404 page for non-API direct access
// ======================
function terminal404Html() {
  const HOME = "https://api.jagoanproject.web.id/";
  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>404 (not found)</title>
  <style>
    @import url('https://fonts.googleapis.com/css?family=Inconsolata');

    html { min-height: 100%; }
    body {
      box-sizing: border-box;
      height: 100%;
      margin: 0;
      background-color: #000000;
      background-image: radial-gradient(#11581E, #041607), url("https://media.giphy.com/media/oEI9uBYSzLpBK/giphy.gif");
      background-repeat: no-repeat;
      background-size: cover;
      font-family: 'Inconsolata', Helvetica, sans-serif;
      font-size: 1.5rem;
      color: rgba(128, 255, 128, 0.8);
      text-shadow:
        0 0 1ex rgba(51, 255, 51, 1),
        0 0 2px rgba(255, 255, 255, 0.8);
    }

    .noise {
      pointer-events: none;
      position: absolute;
      width: 100%;
      height: 100%;
      background-image: url("https://media.giphy.com/media/oEI9uBYSzLpBK/giphy.gif");
      background-repeat: no-repeat;
      background-size: cover;
      z-index: -1;
      opacity: .02;
    }

    .overlay {
      pointer-events: none;
      position: absolute;
      width: 100%;
      height: 100%;
      background: repeating-linear-gradient(
        180deg,
        rgba(0, 0, 0, 0) 0,
        rgba(0, 0, 0, 0.3) 50%,
        rgba(0, 0, 0, 0) 100%
      );
      background-size: auto 4px;
      z-index: 1;
    }

    .overlay::before {
      content: "";
      pointer-events: none;
      position: absolute;
      display: block;
      top: 0; left: 0; right: 0; bottom: 0;
      width: 100%;
      height: 100%;
      background-image: linear-gradient(
        0deg,
        transparent 0%,
        rgba(32, 128, 32, 0.2) 2%,
        rgba(32, 128, 32, 0.8) 3%,
        rgba(32, 128, 32, 0.2) 3%,
        transparent 100%
      );
      background-repeat: no-repeat;
      animation: scan 7.5s linear 0s infinite;
    }

    @keyframes scan {
      0% { background-position: 0 -100vh; }
      35%, 100% { background-position: 0 100vh; }
    }

    .terminal {
      box-sizing: border-box;
      position: relative;
      z-index: 2;
      min-height: 100vh;
      width: 1000px;
      max-width: 100%;
      padding: 4rem;
      text-transform: uppercase;
    }

    .output {
      color: rgba(128, 255, 128, 0.8);
      text-shadow:
        0 0 1px rgba(51, 255, 51, 0.4),
        0 0 2px rgba(255, 255, 255, 0.8);
      line-height: 1.4;
    }
    .output::before { content: "> "; }

    a {
      color: #fff;
      text-decoration: none;
    }
    a::before { content: "["; }
    a::after { content: "]"; }

    .errorcode { color: #fff; }

    small {
      text-transform: lowercase;
      font-size: 20px;
      color: lime;
    }
  </style>
</head>
<body>
  <div class="noise"></div>
  <div class="overlay"></div>

  <div class="terminal">
    <h1>Error <span class="errorcode">404</span> <span><small>(not found)</small></span></h1>

    <p class="output">
      Mohon maaf anda salah mengakses halaman, silahkan kembali ke page awal REST API Jagoan Project.
    </p>

    <p class="output">
      Silahkan klik <a href="${HOME}">kembali ke homepage</a>.
    </p>

    <p class="output"><small>by Chandra Dwi Hafiluddin</small></p>
  </div>
</body>
</html>`;
}

// Catch-all 404:
// - kalau /api -> balikin JSON 404
// - selain itu -> tampilkan HTML terminal 404
app.use((req, res) => {
  const p = req.path || "";

  if (p.startsWith("/api")) {
    return res.status(404).json({
      status: false,
      code: "NOT_FOUND",
      message: "Endpoint tidak ditemukan"
    });
  }

  return res.status(404).type("html").send(terminal404Html());
});
// (monorepo) halaman admin & landing dipindah ke frontend

if (require.main === module) {
  const http = require('http');
  const server = http.createServer(app);

  // (Removed) WebSocket monitor: Vercel serverless doesn't support WS upgrade reliably.

  server.listen(PORT, () => {
    console.log("Server running on port " + PORT);
  });
}

module.exports = app;
