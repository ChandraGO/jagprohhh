const crypto = require("crypto");

function base64urlEncode(str) {
  return Buffer.from(str).toString("base64url");
}

function base64urlDecode(str) {
  return Buffer.from(str, "base64url").toString("utf8");
}

function sanitizePhone(input) {
  return String(input || "").replace(/[^\d]/g, "");
}

function escHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escJsString(value) {
  return String(value || "")
    .replace(/\\/g, "\\\\")
    .replace(/`/g, "\\`")
    .replace(/\$\{/g, "\\${")
    .replace(/<\/script/gi, "<\\/script")
    .replace(/\r?\n/g, "\\n");
}

function getSecret() {
  return process.env.HTML_SIGN_SECRET || process.env.JWT_SECRET || "jagoanproject_html_secret";
}

function signPayload(payloadObj) {
  const payload = base64urlEncode(JSON.stringify(payloadObj));
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

function verifyToken(token) {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  const expected = crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");

  if (sig !== expected) return null;

  try {
    return JSON.parse(base64urlDecode(payload));
  } catch {
    return null;
  }
}

function buildBaseUrl(req) {
  const proto = (req.headers["x-forwarded-proto"] || req.protocol || "https")
    .split(",")[0]
    .trim();
  const host = req.headers["x-forwarded-host"] || req.get("host");
  return `${proto}://${host}`;
}

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-+|-+$/g, "");
}

function buildHtml({
  judul,
  pesan1,
  pesan2,
  pesan3,
  pesan4,
  pesan5,
  nomor,
  nama
}) {
  const musik = "https://raw.githubusercontent.com/typographuniverse/uploader-Jagpro/main/Uploads/file-1752324733301.mpeg";

  const daftarPesan = [pesan1, pesan2, pesan3, pesan4, pesan5]
    .filter((item) => String(item || "").trim() !== "");

  const pesanHtml = daftarPesan
    .map((p) => `<p data-aos="zoom-in">${escHtml(p)}</p>`)
    .join("\n  ") + `
  <p data-aos="zoom-in">💓 Pencet Love dulu 
    <i onclick="tanya()">"💓"</i>
  </p>`;

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>${escHtml(judul)}</title>
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link href="https://fonts.googleapis.com/css2?family=Ubuntu:wght@400;500;700&display=swap" rel="stylesheet" />
  <link href="https://unpkg.com/aos@2.3.1/dist/aos.css" rel="stylesheet" />
  <script src="https://unpkg.com/aos@2.3.1/dist/aos.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/sweetalert2@11.4.4/dist/sweetalert2.all.min.js"></script>
  <style>
    html { scroll-behavior: smooth; }
    * { padding: 0; margin: 0; font-family: "Ubuntu", sans-serif; color: rgb(56, 56, 56); box-sizing: border-box; }
    body {
      background: linear-gradient(#ff71c0, #b983ff, #5aaeff);
      background-position: center;
      background-size: cover;
      overflow: hidden;
      min-height: 100vh;
    }
    .open {
      background-image: linear-gradient(#ff71c0, #b983ff);
      height: 100vh;
      width: 100vw;
      position: fixed;
      top: 0;
      left: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      z-index: 10;
      padding: 20px;
    }
    .open .card {
      background: white;
      padding: 30px;
      border-radius: 16px;
      box-shadow: 10px 10px 30px rgba(0, 0, 0, 0.123);
      text-align: center;
      max-width: 420px;
      width: 100%;
    }
    .open .card img {
      height: 100px;
      background: white;
      border-radius: 20px;
      margin: 14px 0;
      cursor: pointer;
    }
    .atas {
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      padding: 20px;
    }
    .atas img {
      height: 200px;
      margin-bottom: 30px;
      padding: 20px 30px;
      background: white;
      border-radius: 20px;
      box-shadow: 10px 10px 30px rgba(0, 0, 0, 0.123);
      cursor: pointer;
      max-width: 100%;
      object-fit: contain;
    }
    .atas h2 {
      font-size: 1.5em;
      padding: 20px 30px;
      background: white;
      border-radius: 20px;
      box-shadow: 10px 10px 30px rgba(0, 0, 0, 0.123);
      text-align: center;
    }
    p {
      text-align: center;
      background: white;
      font-weight: bold;
      font-size: 1.5em;
      padding: 50px 30px;
      margin: 40px 20px;
      border-radius: 20px;
      box-shadow: 10px 10px 30px rgba(0, 0, 0, 0.123);
      line-height: 1.5;
    }
    p.wm {
      margin-top: 70px;
      padding: 25px;
      border-radius: 20px 20px 0 0;
      font-weight: 500;
      font-size: 1.1em;
      color: red;
      text-align: center;
    }
    p.wm a {
      color: red;
      text-decoration: none;
    }
    i {
      cursor: pointer;
      font-style: normal;
      color: red;
      font-size: 1.2em;
      animation: kenyal 2s ease infinite;
    }
    @keyframes kenyal {
      0%, 100% { transform: scale(1); }
      50% { transform: scale(1.2); }
    }
    @media (max-width: 768px) {
      .open .card {
        padding: 24px 18px;
      }
      .atas img {
        height: 160px;
      }
      .atas h2 {
        font-size: 1.15em;
        padding: 16px 18px;
      }
      p {
        font-size: 1.1em;
        padding: 28px 18px;
        margin: 24px 14px;
      }
    }
  </style>
</head>
<body class="body">
  <audio class="audio" src="${escHtml(musik)}" autoplay loop></audio>

  <div class="open">
    <div class="card">
      <h2>📩 Ada pesan buat kamu</h2>
      <img onclick="mulai()" src="https://raw.githubusercontent.com/typographuniverse/uploader-Jagpro/main/Uploads/file-1752326174084.png" alt="buka pesan" />
      <h3>👇 Tekan untuk membuka 👇</h3>
    </div>
  </div>

  <div class="atas" id="atas">
    <img onclick="mulai()" src="https://raw.githubusercontent.com/typographuniverse/uploader-Jagpro/main/Uploads/file-1752326347175.gif" alt="gift" />
    <h2>🌸 Scroll ke bawah yaa 🥰</h2>
  </div>

  ${pesanHtml}

  <p class="wm"><a href="https://wa.me/${escHtml(nomor)}">From : ${escHtml(nama)}</a></p>

  <script>
    AOS.init({ once: true });

    const nomorWa = "${escJsString(nomor)}";
    const audio = document.querySelector(".audio");

    function mulai() {
      audio.play().catch(() => {});
      document.querySelector(".open").style.display = "none";
      document.querySelector(".body").style.overflowY = "scroll";
    }

    function wa(isi) {
      window.open("https://wa.me/" + nomorWa + "?text=" + encodeURIComponent(isi), "_blank");
    }

    async function tanya() {
      const { value: kado } = await Swal.fire({
        title: "💌 Pastikan yang buka ini Sayangnya Akuuu",
        input: "text",
        inputPlaceholder: "Tulis jawaban kamu di sini",
        confirmButtonText: "Kirim ke WA aku",
        showCancelButton: false
      });

      if (kado) {
        await Swal.fire("🎁 Kirim jawabannya ke wa aku ya 😍");
        wa(kado);
      } else {
        await Swal.fire("😢 Jangan dikosongin dong 😭");
        tanya();
      }
    }
  </script>
</body>
</html>`;
}

module.exports = async function hbd(req, res) {
  try {
    const isDownload = String(req.query.download || "").trim() === "1";

    if (isDownload) {
      const token = String(req.query.token || "").trim();

      if (!token) {
        return res.status(400).json({
          status: false,
          message: "Parameter 'token' wajib diisi untuk download."
        });
      }

      const data = verifyToken(token);
      if (!data) {
        return res.status(401).json({
          status: false,
          message: "Token download tidak valid."
        });
      }

      const judul = String(data.judul || "").trim();
      const pesan1 = String(data.pesan1 || "").trim();
      const pesan2 = String(data.pesan2 || "").trim();
      const pesan3 = String(data.pesan3 || "").trim();
      const pesan4 = String(data.pesan4 || "").trim();
      const pesan5 = String(data.pesan5 || "").trim();
      const nomor = sanitizePhone(data.nomor || "");
      const nama = String(data.nama || "").trim();

      if (!judul || !pesan1 || !pesan2 || !pesan3 || !nomor || !nama) {
        return res.status(400).json({
          status: false,
          message: "Data token tidak lengkap. Field wajib: judul, pesan1, pesan2, pesan3, nomor, nama."
        });
      }

      const html = buildHtml({
        judul,
        pesan1,
        pesan2,
        pesan3,
        pesan4,
        pesan5,
        nomor,
        nama
      });

      const fileName = `hbd-${slugify(judul) || "ulang-tahun"}.html`;

      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
      return res.status(200).send(html);
    }

    const judul = String(req.query.judul || "").trim();
    const pesan1 = String(req.query.pesan1 || "").trim();
    const pesan2 = String(req.query.pesan2 || "").trim();
    const pesan3 = String(req.query.pesan3 || "").trim();
    const pesan4 = String(req.query.pesan4 || "").trim();
    const pesan5 = String(req.query.pesan5 || "").trim();
    const nomor = sanitizePhone(req.query.nomor || req.query.nohp || req.query.phone || "");
    const nama = String(req.query.nama || "").trim();

    if (!judul) {
      return res.status(400).json({
        status: false,
        message: "Parameter 'judul' wajib diisi."
      });
    }

    if (!pesan1 || !pesan2 || !pesan3) {
      return res.status(400).json({
        status: false,
        message: "Parameter 'pesan1', 'pesan2', dan 'pesan3' wajib diisi."
      });
    }

    if (!nomor) {
      return res.status(400).json({
        status: false,
        message: "Parameter 'nomor' wajib diisi dan harus berupa angka."
      });
    }

    if (!nama) {
      return res.status(400).json({
        status: false,
        message: "Parameter 'nama' wajib diisi."
      });
    }

    const token = signPayload({
      judul,
      pesan1,
      pesan2,
      pesan3,
      pesan4,
      pesan5,
      nomor,
      nama,
      ts: Date.now()
    });

    const baseUrl = buildBaseUrl(req);
    const apikey = encodeURIComponent(String(req.query.apikey || req.query.api_key || ""));
    const encodedToken = encodeURIComponent(token);

    const downloadUrl = `${baseUrl}/api/html/hbd?download=1&token=${encodedToken}&apikey=${apikey}`;
   // const previewUrl = `${baseUrl}/api/html/hbd?download=1&token=${encodedToken}&apikey=${apikey}`;

    return res.status(200).json({
      status: true,
      message: "Berhasil membuat link download HTML hbd.",
      result: {
        category: "html",
        feature: "hbd",
        input: {
          judul,
          pesan1,
          pesan2,
          pesan3,
          pesan4,
          pesan5,
          nomor,
          nama
        },
        downloadUrl,
      //  previewUrl,
       // note: "Buka downloadUrl untuk auto download file HTML."
      }
    });
  } catch (e) {
    return res.status(500).json({
      status: false,
      message: e?.message || "Terjadi kesalahan saat membuat HTML hbd."
    });
  }
};
