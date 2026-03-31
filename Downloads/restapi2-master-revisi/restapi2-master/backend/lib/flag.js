const axios = require("axios");

const SOURCE_URL =
  "https://raw.githubusercontent.com/ProjectPemuda/chan/refs/heads/main/games/flag.json";

let cacheData = null;
let cacheAt = 0;
const CACHE_TTL_MS = 5 * 60 * 1000;

async function getData() {
  const now = Date.now();
  if (cacheData && now - cacheAt < CACHE_TTL_MS) return cacheData;

  const r = await axios.get(SOURCE_URL, {
    timeout: 15000,
    headers: { "User-Agent": "JagoanProject-API/1.0" },
  });

  cacheData = r.data.map((x, i) => ({
    index: i,
    img: x?.img,
    name: x?.name,
  }));

  cacheAt = now;
  return cacheData;
}

async function getFlagImageBuffer(index) {
  const data = await getData();
  const item = data.find((x) => x.index === index);

  if (!item || !item.img) {
    throw new Error("gambar tidak ditemukan");
  }

  const imgResp = await axios.get(item.img, {
    responseType: "arraybuffer",
    timeout: 20000,
  });

  return {
    buffer: Buffer.from(imgResp.data),
    contentType: imgResp.headers["content-type"] || "image/png",
  };
}

module.exports = {
  getData,
  getFlagImageBuffer,
};
