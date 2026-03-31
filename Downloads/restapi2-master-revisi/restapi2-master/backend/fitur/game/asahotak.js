const axios = require("axios");

module.exports = async (req, res) => {
  try {

    const url = "https://raw.githubusercontent.com/ProjectPemuda/chan/refs/heads/main/games/asahotak.json";
    const { data } = await axios.get(url);

    const random = data[Math.floor(Math.random() * data.length)];

    res.json({
      creator: "Jagoan project",
      status: true,
      result: {
        soal: random.soal,
        jawaban: random.jawaban
      }
    });

  } catch (err) {
    res.json({
      creator: "Jagoan project",
      status: false,
      message: "Fitur game/asahotak error di server."
    });
  }
};
