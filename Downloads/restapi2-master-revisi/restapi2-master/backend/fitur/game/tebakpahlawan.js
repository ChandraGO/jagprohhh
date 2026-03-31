const axios = require("axios");

const SOURCE_URL =
  "https://raw.githubusercontent.com/ProjectPemuda/chan/refs/heads/main/games/tebakpahlawan.json";

// cache sederhana
let cacheData = null;
let cacheAt = 0;
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 menit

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

  const r = await axios.get(SOURCE_URL, {
    timeout: 15000,
    headers: { "User-Agent": "JagoanProject-API/1.0" },
  });

  if (!Array.isArray(r.data)) {
    throw new Error("Format JSON tidak sesuai (harus array).");
  }

  const normalized = r.data
    .map((item, i) => ({
      index: Number.isFinite(Number(item?.index)) ? Number(item.index) : i,
      nama_pahlawan:
        String(item?.nama_pahlawan || item?.nama || item?.name || "").trim(),
      image_url:
        String(item?.image_url || item?.img || item?.image || "").trim(),
      uploaded_at: item?.uploaded_at || null,
    }))
    .filter((item) => item.nama_pahlawan && item.image_url);

  if (!normalized.length) {
    throw new Error("Data pahlawan kosong atau field nama_pahlawan/image_url tidak valid.");
  }

  cacheData = normalized;
  cacheAt = now;
  return cacheData;
}

async function getHeroImageBuffer(index) {
  const data = await getData();
  const item = data.find((x) => x.index === index);

  if (!item) {
    throw new Error("Index tidak ditemukan.");
  }

  if (!item.image_url) {
    throw new Error("image_url tidak ditemukan pada data.");
  }

  const resp = await axios.get(item.image_url, {
    responseType: "arraybuffer",
    timeout: 20000,
    headers: { "User-Agent": "JagoanProject-API/1.0" },
    maxRedirects: 5,
  });

  const contentType =
    resp.headers["content-type"] || "image/png";

  return {
    buffer: Buffer.from(resp.data),
    contentType,
  };
}

module.exports = async function handler(req, res) {
  try {
    // ==============================
    // MODE GAMBAR (proxy image by index)
    // ==============================
    if (req.query.img === "1") {
      const idx = Number(req.query.index);

      if (!Number.isFinite(idx)) {
        return res.status(400).send("index wajib angka");
      }

      const { buffer, contentType } = await getHeroImageBuffer(idx);

      res.setHeader("Content-Type", contentType);
      res.setHeader("Cache-Control", "public, max-age=86400");
      return res.status(200).send(buffer);
    }

    // ==============================
    // MODE JSON
    // ==============================
    const data = await getData();

    const indexParam = req.query.index;
    const random = String(req.query.random || "1") === "1";
    const limit = Math.max(1, Math.min(100, Number(req.query.limit || 1)));

    const base = getPublicBaseUrl(req);
    const apikey = encodeURIComponent(String(req.query.apikey || ""));

    const mask = (item) => ({
      index: item.index,
      nama: item.nama_pahlawan,
      img: `${base}/api/game/tebakpahlawan?apikey=${apikey}&img=1&index=${item.index}`,
    });

    // ambil berdasarkan index
    if (
      indexParam !== undefined &&
      indexParam !== null &&
      String(indexParam).trim() !== ""
    ) {
      const idx = Number(indexParam);
      const item = data.find((x) => x.index === idx);

      if (!item) {
        return res.status(404).json({
          creator: "Jagoan project",
          status: false,
          message: "Index tidak ditemukan.",
        });
      }

      return res.json({
        creator: "Jagoan project",
        status: true,
        total: data.length,
        result: mask(item),
      });
    }

    // random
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
        creator: "Jagoan project",
        status: true,
        total: data.length,
        count: out.length,
        result: limit === 1 ? out[0] : out,
      });
    }

    // list biasa
    const out = data.slice(0, limit).map(mask);

    return res.json({
      creator: "Jagoan project",
      status: true,
      total: data.length,
      count: out.length,
      result: limit === 1 ? out[0] : out,
    });
  } catch (err) {
    return res.status(500).json({
      creator: "Jagoan project",
      status: false,
      message: err.message || String(err),
    });
  }
};
