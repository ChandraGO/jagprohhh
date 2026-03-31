const axios = require("axios");

module.exports = async (req, res) => {
  try {
    const url = "https://raw.githubusercontent.com/ProjectPemuda/chan/refs/heads/main/games/tebaklagu.json";
    const { data } = await axios.get(url);

    const mapped = data
      .map((item, index) => {
        const lagu = String(item?.lagu || "").trim();
        const judul = String(item?.judul || "").trim();
        const artis = String(item?.artis || "").trim();

        return {
          id: index,
          lagu,
          judul,
          artis
        };
      })
      .filter((item) => item.lagu && item.judul);

    const limit = Math.max(1, Math.min(100, Number(req.query.limit || 1)));
    const host = `${req.protocol}://${req.get("host")}`;
    const apikey = req.query.apikey ? `&apikey=${encodeURIComponent(req.query.apikey)}` : "";

    const picks = [];
    const used = new Set();

    while (picks.length < Math.min(limit, mapped.length)) {
      const i = Math.floor(Math.random() * mapped.length);
      if (used.has(i)) continue;
      used.add(i);

      const item = mapped[i];

      picks.push({
        lagu: `${host}/api/game/tebaklaguaudio?id=${item.id}${apikey}`,
        judul: item.judul,
        artis: item.artis
      });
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
      message: "Fitur game/tebaklagu error di server.",
      error: err.message
    });
  }
};
