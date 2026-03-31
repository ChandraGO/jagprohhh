const axios = require("axios");

module.exports = async (req, res) => {
  try {
    const url = "https://raw.githubusercontent.com/ProjectPemuda/chan/refs/heads/main/games/caklontong.json";
    const { data } = await axios.get(url);

    const mapped = data
      .map((item) => {
        const soal = String(item?.soal || "").trim();
        const jawaban = String(item?.jawaban || "").trim();
        const desc = String(item?.desc || "").trim();

        return {
          soal,
          jawaban,
          desc
        };
      })
      .filter((item) => item.soal && item.jawaban);

    const limit = Math.max(1, Math.min(100, Number(req.query.limit || 1)));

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

  } catch (err) {
    return res.json({
      creator: "Jagoan project",
      status: false,
      message: "Fitur game/caklontong error di server.",
      error: err.message
    });
  }
};
