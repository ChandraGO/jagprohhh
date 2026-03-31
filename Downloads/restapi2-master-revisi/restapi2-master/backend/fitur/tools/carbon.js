// backend/fitur/tools/carbon.js
const axios = require("axios");
const cloudinary = require("cloudinary").v2;
const { makeProxyUrl } = require("../../src/mediaProxy");

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

function toBool(v, def = false) {
  if (v === undefined || v === null || v === "") return def;
  if (typeof v === "boolean") return v;
  return String(v).toLowerCase() === "true";
}

async function uploadToCloudinary(buffer) {
  return await new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream(
        { folder: "tmp-carbon", resource_type: "image", format: "png" },
        (err, result) => (err ? reject(err) : resolve(result))
      )
      .end(buffer);
  });
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function postCarbonara(url, payload, timeoutMs) {
  const r = await axios.post(url, payload, {
    responseType: "arraybuffer",
    timeout: timeoutMs,
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "JagoanProject-API/1.0",
    },
  });
  return Buffer.from(r.data);
}

async function cookWithFallback(payload) {
  const endpoints = [
    "https://carbonara.vercel.app/api/cook",
    "https://carbonara.solopov.dev/api/cook",
  ];

  const timeoutMs = 60000;
  let lastErr;

  for (const ep of endpoints) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        return await postCarbonara(ep, payload, timeoutMs);
      } catch (e) {
        lastErr = e;
        await sleep(700 * attempt);
      }
    }
  }
  throw lastErr || new Error("Gagal generate carbon");
}

module.exports = async function carbon(req, res) {
  try {
    if (
      !process.env.CLOUDINARY_CLOUD_NAME ||
      !process.env.CLOUDINARY_API_KEY ||
      !process.env.CLOUDINARY_API_SECRET
    ) {
      return res.status(500).json({
        creator: "Jagoan project",
        status: false,
        message:
          "Cloudinary env belum diset (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET).",
      });
    }

    const text = String(req.query.text || "").trim();
    if (!text) {
      return res.status(400).json({
        creator: "Jagoan project",
        status: false,
        message: "Parameter 'text' wajib diisi.",
      });
    }

    // optional overrides (sesuai parameter Carbonara) :contentReference[oaicite:1]{index=1}
    const theme = String(req.query.t || "seti").trim();
    const fontFamily = String(req.query.fm || "Hack").trim();
    const bg = String(req.query.bg || "rgba(171, 184, 195, 1)").trim();
    const width = Number(req.query.width || 680);
    const ln = toBool(req.query.ln, false);

    // tambahan opsional
    const widthAdjustment = toBool(req.query.wa, true); // default true :contentReference[oaicite:2]{index=2}
    const windowControls = toBool(req.query.wc, true);  // default true :contentReference[oaicite:3]{index=3}
    const windowTheme = String(req.query.wt || "none").trim(); // none/sharp/bw :contentReference[oaicite:4]{index=4}

    const payload = {
      code: text,                                // required :contentReference[oaicite:5]{index=5}
      backgroundColor: bg,                       // string :contentReference[oaicite:6]{index=6}
      theme,                                     // string :contentReference[oaicite:7]{index=7}
      fontFamily,                                // string :contentReference[oaicite:8]{index=8}
      language: "auto",                          // string :contentReference[oaicite:9]{index=9}
      lineNumbers: ln,                           // boolean :contentReference[oaicite:10]{index=10}
      width: Number.isFinite(width) ? width : 680, // number :contentReference[oaicite:11]{index=11}
      widthAdjustment,                           // boolean :contentReference[oaicite:12]{index=12}
      windowControls,                            // boolean :contentReference[oaicite:13]{index=13}
      windowTheme,                               // enum :contentReference[oaicite:14]{index=14}

      // styling tambahan yang valid :contentReference[oaicite:15]{index=15}
      paddingVertical: "56px",
      paddingHorizontal: "56px",
      dropShadow: true,
      dropShadowBlurRadius: "68px",
      dropShadowOffsetY: "20px",
      exportSize: "2x",
      // fontSize: "14px",
      // lineHeight: "133%",
      // watermark: false,
      // prettify: false,
    };

    const buf = await cookWithFallback(payload);

    // debug: lihat base64 dari /docs (tanpa cloudinary) pakai &debug=1
    if (String(req.query.debug || "") === "1") {
      return res.json({
        creator: "Jagoan project",
        status: true,
        result: { mime: "image/png", base64: buf.toString("base64") },
      });
    }

    const uploaded = await uploadToCloudinary(buf);

    const expiresAt = Math.floor(Date.now() / 1000) + 30 * 60;
    const signedUrl = cloudinary.url(uploaded.public_id, {
      secure: true,
      sign_url: true,
      expires_at: expiresAt,
      resource_type: "image",
      format: "png",
    });

    const proxied = makeProxyUrl(req, signedUrl);

    return res.json({
      creator: "Jagoan project",
      status: true,
      result: { url: proxied, expiresInMinutes: 30 },
    });
  } catch (e) {
    return res.status(500).json({
      creator: "Jagoan project",
      status: false,
      message: e?.message || "Gagal membuat carbon",
    });
  }
};