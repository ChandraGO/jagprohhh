const axios = require("axios");

const SOURCE_URL =
  "https://raw.githubusercontent.com/ProjectPemuda/chan/refs/heads/main/games/susunkata.json";

// cache sederhana biar gak fetch terus
let cacheData = null;
let cacheAt = 0;
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 menit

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

  cacheData = r.data;
  cacheAt = now;
  return cacheData;
}

module.exports = async function handler(req, res) {
  try {
    const data = await getData();

    // query params (opsional)
    const tipe = String(req.query.tipe || "").trim(); // contoh: Profesi, Benda
    const indexParam = req.query.index;               // contoh: 0, 1, 2
    const random = String(req.query.random || "1") === "1"; // default random=1
    const limit = Math.max(1, Math.min(100, Number(req.query.limit || 1))); // max 100

    // filter by tipe kalau ada
    let filtered = data;
    if (tipe) {
      filtered = data.filter(
        (x) => String(x?.tipe || "").toLowerCase() === tipe.toLowerCase()
      );
    }

    if (filtered.length === 0) {
      return res.status(404).json({
        status: false,
        message: "Data tidak ditemukan (cek parameter tipe).",
        
      });
    }

    // kalau index dikirim → ambil by index
    if (indexParam !== undefined && indexParam !== null && String(indexParam).trim() !== "") {
      const idx = Number(indexParam);
      const item = filtered.find((x) => Number(x?.index) === idx) || null;

      if (!item) {
        return res.status(404).json({
          status: false,
          message: "Index tidak ditemukan.",
          
        });
      }

      return res.json({
        status: true,
        
        total: filtered.length,
        result: item,
      });
    }

    // default: random
    if (random) {
      // ambil 1 atau beberapa item random (pakai limit)
      const picks = [];
      const used = new Set();

      while (picks.length < Math.min(limit, filtered.length)) {
        const i = Math.floor(Math.random() * filtered.length);
        if (used.has(i)) continue;
        used.add(i);
        picks.push(filtered[i]);
      }

      return res.json({
        status: true,
        
        total: filtered.length,
        count: picks.length,
        result: limit === 1 ? picks[0] : picks,
      });
    }

    // kalau random=0 → return list (pakai limit)
    return res.json({
      status: true,
      
      total: filtered.length,
      count: Math.min(limit, filtered.length),
      result: filtered.slice(0, limit),
    });
  } catch (err) {
    return res.status(500).json({
      status: false,
      message: err.message || String(err),
    });
  }
};

