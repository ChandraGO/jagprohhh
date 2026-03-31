const axios = require("axios");

const SOURCE_URL =
  "https://raw.githubusercontent.com/ProjectPemuda/chan/refs/heads/main/games/siapakahaku.json";

let cacheData = null;
let cacheAt = 0;
const CACHE_TTL_MS = 5 * 60 * 1000;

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
    .map((item, i) => ({
      index: Number.isFinite(Number(item?.index)) ? Number(item.index) : i,
      soal: String(item?.soal || "").trim(),
      jawaban: String(item?.jawaban || "").trim(),
    }))
    .filter((item) => item.soal && item.jawaban);

  if (!normalized.length) {
    throw new Error("Data siapakahaku kosong atau field tidak valid.");
  }

  cacheData = normalized;
  cacheAt = now;
  return cacheData;
}

module.exports = async function handler(req, res) {
  try {
    const data = await getData();

    const indexParam = req.query.index;
    const random = String(req.query.random || "1") === "1";
    const limit = Math.max(1, Math.min(100, Number(req.query.limit || 1)));

    const mask = (item) => ({
      soal: item.soal,
      jawaban: item.jawaban,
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
