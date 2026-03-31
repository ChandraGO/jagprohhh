const { getData, getFlagImageBuffer } = require("../../lib/flag");

function getPublicBaseUrl(req) {
  const proto = (req.headers["x-forwarded-proto"] || req.protocol || "https")
    .split(",")[0]
    .trim();
  const host = req.headers["x-forwarded-host"] || req.get("host");
  return `${proto}://${host}`;
}

module.exports = async function handler(req, res) {
  try {
    // ==============================
    // MODE GAMBAR (proxy image)
    // ==============================
    if (req.query.img === "1") {
      const idx = Number(req.query.index);
      if (!Number.isFinite(idx)) {
        return res.status(400).send("index wajib angka");
      }

      const { buffer, contentType } = await getFlagImageBuffer(idx);

      res.setHeader("Content-Type", contentType);
      res.setHeader("Cache-Control", "public, max-age=86400");
      return res.status(200).send(buffer);
    }

    // ==============================
    // MODE JSON (tebakbendera)
    // ==============================
    const data = await getData();

    const indexParam = req.query.index;
    const random = String(req.query.random || "1") === "1";
    const limit = Math.max(1, Math.min(100, Number(req.query.limit || 1)));

    const base = getPublicBaseUrl(req);
    const apikey = encodeURIComponent(String(req.query.apikey || ""));

    const mask = (item) => ({
      ...item,
      img: `${base}/api/game/tebakbendera?apikey=${apikey}&img=1&index=${item.index}`,
    });

    if (indexParam !== undefined && indexParam !== "") {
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
        total: data.length,
        result: mask(item),
      });
    }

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
        total: data.length,
        count: out.length,
        result: limit === 1 ? out[0] : out,
      });
    }

    const out = data.slice(0, limit).map(mask);

    return res.json({
      status: true,
      total: data.length,
      count: out.length,
      result: limit === 1 ? out[0] : out,
    });
  } catch (err) {
    return res.status(500).json({
      status: false,
      message: err.message || String(err),
    });
  }
};
