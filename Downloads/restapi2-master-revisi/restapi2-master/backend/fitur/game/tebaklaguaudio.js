const axios = require("axios");

module.exports = async (req, res) => {
  try {
    const id = Number(req.query.id);

    if (Number.isNaN(id)) {
      return res.status(400).json({
        creator: "Jagoan project",
        status: false,
        message: "Parameter id tidak valid."
      });
    }

    const url = "https://raw.githubusercontent.com/ProjectPemuda/chan/refs/heads/main/games/tebaklagu.json";
    const { data } = await axios.get(url);

    const mapped = data
      .map((item, index) => ({
        id: index,
        lagu: String(item?.lagu || "").trim(),
        judul: String(item?.judul || "").trim(),
        artis: String(item?.artis || "").trim()
      }))
      .filter((item) => item.lagu);

    const item = mapped.find((v) => v.id === id);

    if (!item) {
      return res.status(404).json({
        creator: "Jagoan project",
        status: false,
        message: "Audio tidak ditemukan."
      });
    }

    const audioRes = await axios.get(item.lagu, {
      responseType: "stream",
      headers: {
        "User-Agent": "Mozilla/5.0"
      }
    });

    res.setHeader("Content-Type", audioRes.headers["content-type"] || "audio/mpeg");
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.setHeader("Content-Disposition", `inline; filename="tebaklagu-${id}.mp3"`);

    audioRes.data.pipe(res);
  } catch (err) {
    return res.status(500).json({
      creator: "Jagoan project",
      status: false,
      message: "Fitur game/tebaklaguaudio error di server.",
      error: err.message
    });
  }
};
