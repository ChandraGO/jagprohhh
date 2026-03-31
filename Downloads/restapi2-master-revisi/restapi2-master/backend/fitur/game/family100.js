const axios = require("axios");

module.exports = async (req, res) => {
  try {
    const url = "https://raw.githubusercontent.com/ProjectPemuda/chan/refs/heads/main/games/family100.json";
    const { data } = await axios.get(url);

    const mapped = data
      .map((item) => {
        const result = item?.result || {};
        const soal = String(result.soal || "").trim();
        const jawaban = String(result.jawaban || "")
          .split(/\r?\n/)
          .map((v) => v.trim())
          .filter(Boolean);

        return {
          soal,
          jawaban,
          jumlah_jawaban: jawaban.length,
        };
      })
      .filter((item) => item.soal && item.jawaban.length);

    const indexParam = req.query.index;
    const random = String(req.query.random || "1") === "1";
    const limit = Math.max(1, Math.min(100, Number(req.query.limit || 1)));

    if (
      indexParam !== undefined &&
      indexParam !== null &&
      String(indexParam).trim() !== ""
    ) {
      const idx = Number(indexParam);
      const item = mapped[idx];

      if (!item) {
        return res.json({
          creator: "Jagoan project",
          status: false,
          message: "Index tidak ditemukan.",
        });
      }

      return res.json({
        creator: "Jagoan project",
        status: true,
        result: item,
      });
    }

    if (random) {
      const picks = [];
      const used = new Set();

      while (picks.length < Math.min(limit, mapped.length)) {
        const i = Math.floor(Math.random() * mapped.length);
        if (used.has(i)) continue;
        used.add(i);
        picks.push(mapped[i]);
      }

      return res.json({
        creator: "Jagoan project",
        status: true,
        result: limit === 1 ? picks[0] : picks,
      });
    }

    const out = mapped.slice(0, limit);

    return res.json({
      creator: "Jagoan project",
      status: true,
      result: limit === 1 ? out[0] : out,
    });
  } catch (err) {
    return res.json({
      creator: "Jagoan project",
      status: false,
      message: "Fitur game/family100 error di server.",
      error: err.message,
    });
  }
};
