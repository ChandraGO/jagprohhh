const axios = require("axios");
const FormData = require("form-data");
const crypto = require("crypto");

const CREATOR = "Jagoan project";
const BASE_URL = "https://webappcreator.amethystlab.org";
const BUILD_ENDPOINT = `${BASE_URL}/api/build-apk`;
const STATUS_ENDPOINT = `${BASE_URL}/api/build-status`;
const QUEUE_ENDPOINT = `${BASE_URL}/api/queue-status`;

const DOWNLOAD_TTL_MS = 30 * 60 * 1000;
const MAX_ICON_SIZE = 5 * 1024 * 1024;

const DEFAULT_HEADERS = {
  Accept: "application/json, text/plain, */*",
  Origin: BASE_URL,
  Referer: `${BASE_URL}/`,
  "User-Agent":
    "Mozilla/5.0 (Linux; Android 10; JagoanProjectAPI) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Mobile Safari/537.36"
};

const PACKAGE_REGEX = /^[a-zA-Z][a-zA-Z0-9]*(\.[a-zA-Z][a-zA-Z0-9]*)+$/;
const VERSION_REGEX = /^\d+\.\d+\.\d+$/;

global.__WEB2APK_DOWNLOAD_STORE__ =
  global.__WEB2APK_DOWNLOAD_STORE__ || new Map();

const downloadStore = global.__WEB2APK_DOWNLOAD_STORE__;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeUrl(input = "") {
  let url = String(input || "").trim();
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  return url;
}

function sanitizePackageSegment(text = "") {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .replace(/^\d+/, "")
    .trim();
}

function generatePackageName(appName = "") {
  const seg = sanitizePackageSegment(appName) || "webapp";
  return `com.jagoan.${seg}`;
}

function sanitizeFilename(name = "webapp") {
  return (
    String(name || "webapp")
      .replace(/[\\/:*?"<>|]+/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80) || "webapp"
  );
}

function formatDuration(ms = 0) {
  const totalSec = Math.max(0, Math.ceil(Number(ms || 0) / 1000));
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;

  if (minutes <= 0) return `${seconds} detik`;
  if (seconds === 0) return `${minutes} menit`;
  return `${minutes} menit ${seconds} detik`;
}

function buildBaseUrl(req) {
  const proto = (req.headers["x-forwarded-proto"] || req.protocol || "https")
    .split(",")[0]
    .trim();
  const host = req.headers["x-forwarded-host"] || req.get("host");
  return `${proto}://${host}`;
}

function mimeToExt(mime = "") {
  const clean = String(mime || "").split(";")[0].trim().toLowerCase();
  const map = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/svg+xml": "svg",
    "image/x-icon": "ico",
    "image/vnd.microsoft.icon": "ico",
    "image/bmp": "bmp",
    "image/tiff": "tiff",
    "image/avif": "avif"
  };
  return map[clean] || "png";
}

function makeCacheId() {
  if (typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return crypto.randomBytes(16).toString("hex");
}

function saveDownloadCache(id, payload) {
  downloadStore.set(id, {
    ...payload,
    createdAt: Date.now()
  });
}

function getDownloadCache(id) {
  const item = downloadStore.get(id);
  if (!item) return null;

  if (!item.createdAt || Date.now() - item.createdAt > DOWNLOAD_TTL_MS) {
    downloadStore.delete(id);
    return null;
  }

  return item;
}

function cleanupExpiredCache() {
  const now = Date.now();
  for (const [key, value] of downloadStore.entries()) {
    if (!value?.createdAt || now - value.createdAt > DOWNLOAD_TTL_MS) {
      downloadStore.delete(key);
    }
  }
}

function toMs(value) {
  if (value == null) return null;

  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  const asNumber = Number(value);
  if (Number.isFinite(asNumber)) {
    return asNumber;
  }

  const asDate = Date.parse(value);
  if (!Number.isNaN(asDate)) {
    return asDate;
  }

  return null;
}

function normalizeQueueInfo(queueInfo = {}) {
  return {
    currentBuilds: Number(queueInfo?.currentBuilds || 0),
    maxConcurrent: Number(queueInfo?.maxConcurrent || 0),
    queueLength: Number(queueInfo?.queueLength || 0)
  };
}

function successResponse({
  id,
  buildStatus = "completed",
  projectId = null,
  buildTimeMs = 0,
  queueInfo = {},
  downloadUrl,
  expiresInMs = DOWNLOAD_TTL_MS
}) {
  return {
    creator: CREATOR,
    status: true,
    message: "APK berhasil dibuat",
    result: {
      id,
      build: {
        status: buildStatus,
        projectId,
        buildTimeMs: Number(buildTimeMs || 0),
        buildTimeText: formatDuration(buildTimeMs),
        queueInfo: normalizeQueueInfo(queueInfo)
      },
      downloadUrl,
      expiresInMs
    }
  };
}

function errorResponse(message) {
  return {
    creator: CREATOR,
    status: false,
    message
  };
}

async function fetchImageAsBuffer(iconUrl) {
  const res = await axios.get(iconUrl, {
    responseType: "arraybuffer",
    timeout: 60000,
    maxRedirects: 5,
    headers: {
      "User-Agent": DEFAULT_HEADERS["User-Agent"],
      Accept: "image/*,*/*;q=0.8"
    },
    validateStatus: () => true
  });

  if (res.status < 200 || res.status >= 300) {
    throw new Error(`Gagal mengambil gambar icon dari URL (HTTP ${res.status})`);
  }

  const contentType = String(res.headers["content-type"] || "")
    .split(";")[0]
    .trim();

  if (!/^image\//i.test(contentType)) {
    throw new Error("imageUrl wajib mengarah ke file gambar (content-type harus image/*)");
  }

  const iconBuffer = Buffer.from(res.data || []);
  if (!iconBuffer.length) {
    throw new Error("Gambar icon dari URL kosong atau gagal diunduh");
  }

  if (iconBuffer.length > MAX_ICON_SIZE) {
    throw new Error("Ukuran icon melebihi 5 MB");
  }

  return {
    iconBuffer,
    iconMime: contentType || "image/png",
    iconExt: mimeToExt(contentType)
  };
}

class WebToApkClient {
  constructor(baseURL = BASE_URL) {
    this.baseURL = baseURL;
  }

  absoluteUrl(path = "") {
    if (!path) return null;
    return /^https?:\/\//i.test(path)
      ? path
      : `${this.baseURL}${path.startsWith("/") ? "" : "/"}${path}`;
  }

  async getQueueStatus() {
    const res = await axios.get(QUEUE_ENDPOINT, {
      headers: DEFAULT_HEADERS,
      timeout: 30000,
      validateStatus: () => true
    });

    if (res.status !== 200) {
      throw new Error(`Gagal mengambil queue status (HTTP ${res.status})`);
    }

    return typeof res.data === "string" ? JSON.parse(res.data) : res.data;
  }

  async createBuild({
    websiteUrl,
    appName,
    packageName,
    versionName,
    versionCode,
    iconBuffer,
    iconMime,
    iconExt
  }) {
    const form = new FormData();
    form.append("websiteUrl", websiteUrl);
    form.append("appName", appName);
    form.append("icon", iconBuffer, {
      filename: `icon.${iconExt || "png"}`,
      contentType: iconMime || "image/png"
    });
    form.append("packageName", packageName);
    form.append("versionName", versionName);
    form.append("versionCode", String(versionCode));

    const res = await axios.post(BUILD_ENDPOINT, form, {
      headers: {
        ...DEFAULT_HEADERS,
        ...form.getHeaders()
      },
      timeout: 180000,
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
      validateStatus: () => true
    });

    let data = res.data;
    if (typeof data === "string") {
      try {
        data = JSON.parse(data);
      } catch {
        throw new Error(`Response build tidak valid: ${data.slice(0, 200)}`);
      }
    }

    if (res.status !== 200) {
      throw new Error(
        data?.error || data?.message || `Build request gagal (HTTP ${res.status})`
      );
    }

    return data;
  }

  async getBuildStatus(projectId) {
    const res = await axios.get(
      `${STATUS_ENDPOINT}/${encodeURIComponent(projectId)}`,
      {
        headers: DEFAULT_HEADERS,
        timeout: 30000,
        validateStatus: () => true
      }
    );

    let data = res.data;
    if (typeof data === "string") {
      try {
        data = JSON.parse(data);
      } catch {
        throw new Error(`Response status tidak valid: ${data.slice(0, 200)}`);
      }
    }

    if (res.status !== 200) {
      throw new Error(
        data?.error || data?.message || `Gagal cek status build (HTTP ${res.status})`
      );
    }

    return data;
  }

  async waitUntilComplete(projectId, maxPoll = 180, delayMs = 5000) {
    for (let i = 0; i < maxPoll; i += 1) {
      const status = await this.getBuildStatus(projectId);

      if (status?.status === "completed") {
        return status;
      }

      if (status?.status === "failed") {
        throw new Error(status?.error || "Build APK gagal di server");
      }

      await sleep(delayMs);
    }

    throw new Error("Polling build timeout. Silakan ulangi beberapa saat lagi.");
  }
}

async function handleGenerate(req, res) {
  const client = new WebToApkClient();
  cleanupExpiredCache();

  const urlRaw = req.query.url || req.query.link || req.query.websiteUrl;
  const appName = String(
    req.query.appName || req.query.nama || req.query.name || ""
  ).trim();
  const iconUrlRaw =
    req.query.imageUrl ||
    req.query.iconUrl ||
    req.query.image ||
    req.query.icon;
  const packageName = String(
    req.query.packageName ||
      req.query.package ||
      generatePackageName(appName || "webapp")
  ).trim();
  const versionName = String(
    req.query.versionName || req.query.version || "1.0.0"
  ).trim();
  const versionCode = String(
    req.query.versionCode || req.query.code || "1"
  ).trim();

  if (!urlRaw) {
    return res.status(400).json(
      errorResponse("Parameter 'url' wajib diisi. Contoh: ?url=https://example.com")
    );
  }

  if (!appName) {
    return res.status(400).json(
      errorResponse("Parameter 'appName' wajib diisi. Contoh: ?appName=My App")
    );
  }

  if (!iconUrlRaw) {
    return res.status(400).json(
      errorResponse("Parameter 'imageUrl' wajib diisi dan harus berupa URL gambar icon")
    );
  }

  let websiteUrl;
  let iconUrl;

  try {
    websiteUrl = normalizeUrl(urlRaw);
    iconUrl = normalizeUrl(iconUrlRaw);
    new URL(websiteUrl);
    new URL(iconUrl);
  } catch {
    return res.status(400).json(
      errorResponse("URL website atau imageUrl tidak valid")
    );
  }

  if (!PACKAGE_REGEX.test(packageName)) {
    return res.status(400).json(
      errorResponse("Package name tidak valid. Contoh format: com.example.app")
    );
  }

  if (!VERSION_REGEX.test(versionName)) {
    return res.status(400).json(
      errorResponse("Version name tidak valid. Gunakan format seperti 1.0.0")
    );
  }

  if (!/^\d+$/.test(versionCode) || Number(versionCode) < 1) {
    return res.status(400).json(
      errorResponse("Version code harus berupa angka bulat positif")
    );
  }

  if (appName.length > 30) {
    return res.status(400).json(
      errorResponse("Nama app maksimal 30 karakter")
    );
  }

  try {
    const icon = await fetchImageAsBuffer(iconUrl);

    const initialQueueInfo = await client.getQueueStatus().catch(() => ({
      currentBuilds: 0,
      maxConcurrent: 0,
      queueLength: 0
    }));

    const buildResponse = await client.createBuild({
      websiteUrl,
      appName,
      packageName,
      versionName,
      versionCode,
      iconBuffer: icon.iconBuffer,
      iconMime: icon.iconMime,
      iconExt: icon.iconExt
    });

    let finalDownloadUrl = buildResponse?.downloadUrl
      ? client.absoluteUrl(buildResponse.downloadUrl)
      : null;

    let finalBuildTime = Number(buildResponse?.buildTime || 0);
    let projectId =
      buildResponse?.projectId ||
      buildResponse?.id ||
      buildResponse?.buildId ||
      null;

    let finalStatus =
      buildResponse?.status || (buildResponse?.queued ? "queued" : "completed");

    let queueState = buildResponse?.queueInfo || initialQueueInfo;

    if (buildResponse?.queued) {
      if (!projectId) {
        throw new Error(
          "Server mengembalikan status queued tetapi projectId tidak ditemukan"
        );
      }

      const status = await client.waitUntilComplete(projectId);
      finalStatus = status?.status || finalStatus;
      queueState = status?.queueInfo || queueState;

      const startedAtMs = toMs(status?.startedAt);
      const completedAtMs = toMs(status?.completedAt);

      if (
        startedAtMs != null &&
        completedAtMs != null &&
        completedAtMs >= startedAtMs
      ) {
        finalBuildTime = completedAtMs - startedAtMs;
      }

      finalDownloadUrl = client.absoluteUrl(
        status?.downloadUrl || `/download/${projectId}.apk`
      );
    }

    if (!finalDownloadUrl) {
      throw new Error("Build selesai tetapi link download APK tidak ditemukan");
    }

    const latestQueueInfo = await client.getQueueStatus().catch(() => queueState);
    queueState = latestQueueInfo || queueState || {
      currentBuilds: 0,
      maxConcurrent: 0,
      queueLength: 0
    };

    const cacheId = makeCacheId();
    const safeName = sanitizeFilename(appName);

    saveDownloadCache(cacheId, {
      url: finalDownloadUrl,
      filename: `${safeName}.apk`,
      mime: "application/vnd.android.package-archive",
      appName,
      websiteUrl,
      iconUrl,
      packageName,
      versionName,
      versionCode,
      projectId,
      buildTimeMs: Number(finalBuildTime || 0)
    });

    const baseUrl = buildBaseUrl(req);
    const apiKey = encodeURIComponent(
      String(req.apiKey?.key || req.query.apikey || req.query.api_key || "")
    );
    const downloadUrl = `${baseUrl}/api/tools/web2apk?id=${encodeURIComponent(
      cacheId
    )}&apikey=${apiKey}`;

    return res.status(200).json(
      successResponse({
        id: cacheId,
        buildStatus: "completed",
        projectId: null,
        buildTimeMs: Number(finalBuildTime || 0),
        queueInfo: queueState,
        downloadUrl,
        expiresInMs: DOWNLOAD_TTL_MS
      })
    );
  } catch (err) {
    return res.status(500).json(
      errorResponse(err?.message || "Gagal membuat APK")
    );
  }
}

async function handleFile(req, res) {
  cleanupExpiredCache();

  const id = String(req.query.id || "").trim();
  if (!id) {
    return res.status(400).json(
      errorResponse("Parameter 'id' wajib diisi")
    );
  }

  const item = getDownloadCache(id);
  if (!item) {
    return res.status(404).json(
      errorResponse("File APK tidak ditemukan atau cache sudah expired")
    );
  }

  try {
    const upstream = await axios({
      url: item.url,
      method: "GET",
      responseType: "stream",
      timeout: 180000,
      maxRedirects: 5,
      headers: {
        "User-Agent": DEFAULT_HEADERS["User-Agent"],
        Referer: `${BASE_URL}/`,
        Origin: BASE_URL
      },
      validateStatus: () => true
    });

    if (upstream.status < 200 || upstream.status >= 300) {
      throw new Error(
        `Gagal mengambil file APK dari provider (HTTP ${upstream.status})`
      );
    }

    res.setHeader(
      "Content-Type",
      upstream.headers["content-type"] ||
        item.mime ||
        "application/vnd.android.package-archive"
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${item.filename || "webapp.apk"}"`
    );
    res.setHeader("Cache-Control", "no-store");

    return upstream.data.pipe(res);
  } catch (err) {
    return res.status(500).json(
      errorResponse(err?.message || "Gagal mengambil file APK")
    );
  }
}

module.exports = async function web2apk(req, res) {
  if (req.query.id) {
    return handleFile(req, res);
  }

  return handleGenerate(req, res);
};
