const axios = require("axios");
const AdmZip = require("adm-zip");

function createSSEParser(onEvent) {
  let buffer = "";

  return function parse(chunk) {
    buffer += chunk.toString("utf8");

    const parts = buffer.split(/\r?\n\r?\n/);
    buffer = parts.pop() || "";

    for (const part of parts) {
      const lines = part.split(/\r?\n/);

      let eventName = "message";
      const dataLines = [];

      for (const line of lines) {
        if (!line.trim()) continue;

        if (line.startsWith("event:")) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trim());
        }
      }

      if (!dataLines.length) continue;

      const rawData = dataLines.join("\n");

      let data;
      try {
        data = JSON.parse(rawData);
      } catch {
        data = rawData;
      }

      onEvent({ event: eventName, data });
    }
  };
}

function getBaseUrl(req) {
  return (process.env.PUBLIC_API_BASE_URL || `${req.protocol}://${req.get("host")}`).replace(/\/+$/, "");
}

function sanitizeFileName(name = "website-clone") {
  return String(name)
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/[^a-z0-9._-]+/gi, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80) || "website-clone";
}

module.exports = async function webClone(req, res) {
  try {
    const id = String(req.query.id || "").trim();

    // MODE DOWNLOAD FILE FINAL
    if (id) {
      const targetUrl = `https://itsave.app/website-cloner/download/${encodeURIComponent(id)}`;

      const zipResponse = await axios.get(targetUrl, {
        responseType: "arraybuffer",
        timeout: 120000,
        headers: {
          "User-Agent": "Mozilla/5.0"
        }
      });

      const zip = new AdmZip(Buffer.from(zipResponse.data));

      // HAPUS HANYA README.txt YANG ADA DI ROOT ZIP
      const rootReadmeNames = ["README.txt", "readme.txt"];

      for (const name of rootReadmeNames) {
        const entry = zip.getEntry(name);
        if (entry) {
          zip.deleteFile(entry);
        }
      }

      const finalZipBuffer = zip.toBuffer();
      const fileName = `${sanitizeFileName(req.query.filename || `clone_${id}`)}.zip`;

      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
      res.setHeader("Content-Length", finalZipBuffer.length);

      return res.status(200).send(finalZipBuffer);
    }

    // MODE CREATE JOB CLONE
    const url = String(req.query.url || "").trim();
    const depth = Number(req.query.depth || 1);
    const userApiKey = String(req.query.apikey || "").trim();

    if (!url) {
      return res.status(400).json({
        creator: "Jagoan project",
        status: false,
        message: "Parameter 'url' wajib diisi."
      });
    }

    if (!/^https?:\/\//i.test(url)) {
      return res.status(400).json({
        creator: "Jagoan project",
        status: false,
        message: "URL tidak valid. Gunakan http:// atau https://"
      });
    }

    if (Number.isNaN(depth) || depth < 1) {
      return res.status(400).json({
        creator: "Jagoan project",
        status: false,
        message: "Parameter 'depth' harus berupa angka minimal 1."
      });
    }

    const sseResponse = await axios.get("https://itsave.app/website-cloner/stream", {
      params: { url, depth },
      responseType: "stream",
      timeout: 120000,
      headers: {
        Accept: "text/event-stream",
        "User-Agent": "Mozilla/5.0"
      }
    });

    let doneData = null;

    const parseSSE = createSSEParser(({ event, data }) => {
      if (event === "done") {
        doneData = data;
      }
    });

    await new Promise((resolve, reject) => {
      sseResponse.data.on("data", (chunk) => {
        try {
          parseSSE(chunk);
        } catch (err) {
          reject(err);
        }
      });

      sseResponse.data.on("end", resolve);
      sseResponse.data.on("error", reject);
    });

    if (!doneData || !doneData.jobId) {
      return res.status(500).json({
        creator: "Jagoan project",
        status: false,
        message: "Gagal mendapatkan jobId dari website cloner."
      });
    }

    const baseUrl = getBaseUrl(req);
    const fileName = sanitizeFileName(doneData.domain || new URL(url).hostname || "website-clone");

    return res.status(200).json({
      creator: "Jagoan project",
      status: true,
      result: {
        url: `${baseUrl}/api/tools/web-clone?id=${encodeURIComponent(doneData.jobId)}&filename=${encodeURIComponent(fileName)}&apikey=${encodeURIComponent(userApiKey)}`
      }
    });
  } catch (err) {
    return res.status(500).json({
      creator: "Jagoan project",
      status: false,
      message: err?.response?.data?.message || err.message || "Terjadi kesalahan."
    });
  }
};
