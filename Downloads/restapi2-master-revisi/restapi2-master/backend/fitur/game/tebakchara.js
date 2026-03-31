const axios = require("axios");

const SOURCE_URL =
  "https://raw.githubusercontent.com/ProjectPemuda/chan/refs/heads/main/games/tebakchara.json";

let cacheData = null;
let cacheAt = 0;
const CACHE_TTL_MS = 5 * 60 * 1000;

function getPublicBaseUrl(req) {
  const proto = (req.headers["x-forwarded-proto"] || req.protocol || "https")
    .split(",")[0]
    .trim();
  const host = req.headers["x-forwarded-host"] || req.get("host");
  return `${proto}://${host}`;
}

async function getData() {
  const now = Date.now();
  if (cacheData && now - cacheAt < CACHE_TTL_MS) return cacheData;

  const resp = await axios.get(SOURCE_URL, {
    timeout: 15000,
    headers: {
      "User-Agent": "JagoanProject-API/1.0",
    },
  });

  if (!Array.isArray(resp.data)) {
    throw new Error("Format JSON tidak valid.");
  }

  const normalized = resp.data
    .map((item, i) => {
      const result = item?.result || {};

      return {
        index: Number.isFinite(Number(item?.index)) ? Number(item.index) : i,
        image: String(result?.image || item?.image || "").trim(),
        name: String(result?.name || item?.name || "").trim(),
        desc: String(result?.desc || item?.desc || "").trim(),
        url: String(result?.url || item?.url || "").trim(),
      };
    })
    .filter((item) => item.image && item.name && item.desc);

  if (!normalized.length) {
    throw new Error("Data tebakchara kosong atau field tidak valid.");
  }

  cacheData = normalized;
  cacheAt = now;
  return cacheData;
}

async function getImageBuffer(index) {
  const data = await getData();
  const item = data.find((x) => x.index === index);

  if (!item) {
    throw new Error("Index tidak ditemukan.");
  }

  const resp = await axios.get(item.image, {
    responseType: "arraybuffer",
    timeout: 20000,
    maxRedirects: 5,
    headers: {
      "User-Agent": "JagoanProject-API/1.0",
    },
  });

  return {
    buffer: Buffer.from(resp.data),
    contentType: resp.headers["content-type"] || "image/jpeg",
  };
}

module.exports = async function handler(req, res) {
  try {
    // =====================
    // PROXY IMAGE
    // =====================
    if (req.query.img === "1") {
      const idx = Number(req.query.index);

      if (!Number.isFinite(idx)) {
        return res.status(400).send("index wajib angka");
      }

      const { buffer, contentType } = await getImageBuffer(idx);

      res.setHeader("Content-Type", contentType);
      res.setHeader("Cache-Control", "public, max-age=86400");
      return res.status(200).send(buffer);
    }

    // =====================
    // JSON RESPONSE
    // =====================
    const data = await getData();

    const indexParam = req.query.index;
    const random = String(req.query.random || "1") === "1";
    const limit = Math.max(1, Math.min(100, Number(req.query.limit || 1)));

    const base = getPublicBaseUrl(req);
    const apikey = encodeURIComponent(String(req.query.apikey || ""));

    const mask = (item) => ({
      img: `${base}/api/game/tebakchara?apikey=${apikey}&img=1&index=${item.index}`,
      name: item.name,
      desc: item.desc,
      url: item.url,
    });

    // =====================
    // BY INDEX
    // =====================
    if (
      indexParam !== undefined &&
      indexParam !== null &&
      String(indexParam).trim() !== ""
    ) {
      const idx = Number(indexParam);
      const item = data.find((x) => x.index === idx);

      if (!item) {
        return res.status(404).json({
          status: false,
          message: "Index tidak ditemukan.",
        });
      }

      return res.json({
        status: true,
        result: mask(item),
      });
    }

    // =====================
    // RANDOM
    // =====================
    if (random) {
      const picks = [];
      const used = new Set();

      while (picks.length < Math.min(limit, data.length)) {
        const i = Math.floor(Math.random() * data.length);
        if (used.has(i)) continue;
        used.add(i);
        picks.push(data[i]);
      }

      const out = picks.map(mask);

      return res.json({
        status: true,
        result: limit === 1 ? out[0] : out,
      });
    }

    // =====================
    // LIST
    // =====================
    const out = data.slice(0, limit).map(mask);

    return res.json({
      status: true,
      result: limit === 1 ? out[0] : out,
    });
  } catch (err) {
    return res.status(500).json({
      status: false,
      message: err.message || String(err),
    });
  }
};
