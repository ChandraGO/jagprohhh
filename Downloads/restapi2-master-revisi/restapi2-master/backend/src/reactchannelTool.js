const axios = require("axios");
const { consumeAccessKeyByValue } = require("./accessKeyRoutes");

const REACTCHANNEL_CONFIG = {
  baseApiUrl: "https://back.asitha.top/api",
  siteOrigin: "https://asitha.top",
  siteReferer: "https://asitha.top/",
  recaptchaSiteKey: "6LemKk8sAAAAAH5PB3f1EspbMlXjtwv5C8tiMHSm",
  bearerToken: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6IjY5MTkxNTcyNTljMTljMWZlZTU1YzExMyIsImlhdCI6MTc3Mzg5OTY2MywiZXhwIjoxNzc0NTA0NDYzfQ.BGStg5v6p9DsPDH_KOoztTce8IXN6LnvwFTHZp8IDuM",
  apiKey: "8187ab8a0addedd5490795133f14f821f56e0fa8d1a6bb3de0a9a344f221728f",
  userAgent: "Mozilla/5.0 (Linux; Android 6.0; Nexus 5 Build/MRA58N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Mobile Safari/537.36",
  actionName: "post_react",
  timeoutMs: 45000
};

function loadPuppeteer() {
  try {
    return require("puppeteer");
  } catch (firstErr) {
    try {
      return require("puppeteer-core");
    } catch (secondErr) {
      const err = new Error(
        "Puppeteer not found. Install with: npm install puppeteer (or puppeteer-core + executablePath)."
      );
      err.cause = secondErr || firstErr;
      throw err;
    }
  }
}

function buildBrowserLaunchOptions() {
  const executablePath = process.env.PUPPETEER_EXECUTABLE_PATH || process.env.CHROME_PATH || undefined;
  const browser = process.env.PUPPETEER_BROWSER || undefined;
  return {
    headless: true,
    executablePath,
    browser,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
      "--disable-features=site-per-process"
    ]
  };
}

function baseHeaders() {
  return {
    Accept: "application/json, text/plain, */*",
    Authorization: `Bearer ${REACTCHANNEL_CONFIG.bearerToken}`,
    Origin: REACTCHANNEL_CONFIG.siteOrigin,
    Referer: REACTCHANNEL_CONFIG.siteReferer,
    "Content-Type": "application/json",
    "User-Agent": REACTCHANNEL_CONFIG.userAgent,
    "sec-ch-ua": '"Chromium";v="146", "Not-A.Brand";v="24", "Google Chrome";v="146"',
    "sec-ch-ua-mobile": "?1",
    "sec-ch-ua-platform": '"Android"'
  };
}

function normalizePostLink(input) {
  const value = String(input || "").trim();
  if (!value) {
    const err = new Error("post_link wajib diisi");
    err.statusCode = 400;
    throw err;
  }
  if (!/^https:\/\/((www\.)?whatsapp\.com)\/channel\/.+/i.test(value)) {
    const err = new Error("post_link harus berupa link post WhatsApp Channel yang valid");
    err.statusCode = 400;
    throw err;
  }
  return value;
}

function normalizeReacts(input) {
  const raw = String(input || "").trim();
  if (!raw) {
    const err = new Error("emoji/reacts wajib diisi");
    err.statusCode = 400;
    throw err;
  }
  const parts = raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (!parts.length) {
    const err = new Error("emoji/reacts tidak valid");
    err.statusCode = 400;
    throw err;
  }
  return parts.join(",");
}

function extractMessage(error) {
  if (!error) return "Unknown error";
  const upstream = error.response?.data;
  if (typeof upstream === "string" && upstream.trim()) return upstream.trim();
  return upstream?.message || error.message || "Unknown error";
}

async function generateRecaptchaToken() {
  const puppeteer = loadPuppeteer();
  const browser = await puppeteer.launch(buildBrowserLaunchOptions());
  let page;

  try {
    page = await browser.newPage();
    await page.setUserAgent(REACTCHANNEL_CONFIG.userAgent);
    await page.setViewport({ width: 412, height: 915, isMobile: true, hasTouch: true });
    await page.setExtraHTTPHeaders({
      "accept-language": "en-US,en;q=0.9,id;q=0.8"
    });

    await page.goto(REACTCHANNEL_CONFIG.siteReferer, {
      waitUntil: "domcontentloaded",
      timeout: REACTCHANNEL_CONFIG.timeoutMs
    });

    const token = await page.evaluate(async ({ siteKey, actionName, timeoutMs }) => {
      function waitForScriptLoad(src) {
        return new Promise((resolve, reject) => {
          const existing = Array.from(document.scripts).find((script) => script.src && script.src.includes(src));
          if (existing && window.grecaptcha) return resolve();

          const script = existing || document.createElement("script");
          if (!existing) {
            script.src = src;
            script.async = true;
            script.defer = true;
            document.head.appendChild(script);
          }
          script.onload = () => resolve();
          script.onerror = () => reject(new Error("Gagal memuat script reCAPTCHA"));
        });
      }

      await waitForScriptLoad(`https://www.google.com/recaptcha/api.js?render=${siteKey}`);

      const recaptcha = window.grecaptcha && typeof window.grecaptcha.execute === "function"
        ? window.grecaptcha
        : window.grecaptcha?.enterprise;

      if (!recaptcha || typeof recaptcha.execute !== "function") {
        throw new Error("grecaptcha.execute tidak tersedia di halaman");
      }

      await new Promise((resolve) => recaptcha.ready(resolve));

      const result = await Promise.race([
        recaptcha.execute(siteKey, { action: actionName }),
        new Promise((_, reject) => {
          setTimeout(() => reject(new Error("Generate reCAPTCHA timeout")), timeoutMs);
        })
      ]);

      if (!result || typeof result !== "string") {
        throw new Error("Token reCAPTCHA kosong");
      }

      return result;
    }, {
      siteKey: REACTCHANNEL_CONFIG.recaptchaSiteKey,
      actionName: REACTCHANNEL_CONFIG.actionName,
      timeoutMs: REACTCHANNEL_CONFIG.timeoutMs
    });

    return token;
  } finally {
    if (page) {
      try { await page.close(); } catch (_) {}
    }
    try { await browser.close(); } catch (_) {}
  }
}

async function exchangeTempToken(recaptchaToken) {
  const response = await axios.post(
    `${REACTCHANNEL_CONFIG.baseApiUrl}/user/get-temp-token`,
    { recaptcha_token: recaptchaToken },
    {
      headers: baseHeaders(),
      timeout: REACTCHANNEL_CONFIG.timeoutMs
    }
  );

  const token = response?.data?.token;
  if (!token) {
    throw new Error("Temp token tidak ditemukan dari response get-temp-token");
  }
  return token;
}

async function sendReactToPost({ postLink, reacts, tempToken }) {
  const response = await axios.post(
    `${REACTCHANNEL_CONFIG.baseApiUrl}/channel/react-to-post`,
    {
      post_link: postLink,
      reacts
    },
    {
      params: { apiKey: tempToken },
      headers: baseHeaders(),
      timeout: REACTCHANNEL_CONFIG.timeoutMs
    }
  );

  return response.data;
}

async function runReactChannel({ postLink, reacts }) {
  const recaptchaToken = await generateRecaptchaToken();
  const tempToken = await exchangeTempToken(recaptchaToken);
  const result = await sendReactToPost({ postLink, reacts, tempToken });

  return {
    ok: true,
    postLink,
    reacts,
    tempTokenPreview: `${String(tempToken).slice(0, 16)}...`,
    result
  };
}

function getInput(req) {
  return {
    postLink: normalizePostLink(req.body?.post_link || req.body?.link || req.query?.post_link || req.query?.link),
    reacts: normalizeReacts(req.body?.reacts || req.body?.emoji || req.body?.emojis || req.query?.reacts || req.query?.emoji || req.query?.emojis),
    accessKey: String(req.body?.access_key || req.query?.access_key || '').trim()
  };
}

async function reactChannelHandler(req, res) {
  try {
    const input = getInput(req);
    let accessMeta = null;
    if (req.apiKey && req.apiKey.mode === 'exclusive_access_key') {
      accessMeta = {
        accessKeyName: req.apiKey.accessKeyName || 'Access Key',
        remainingBalance: Number(req.apiKey.remainingBalance || 0),
        accessKeyValue: req.apiKey.accessKeyValue || input.accessKey
      };
    } else if (input.accessKey) {
      accessMeta = await consumeAccessKeyByValue(input.accessKey, { feature: 'reactchannel' });
    }
    const output = await runReactChannel(input);
    return res.json({
      status: true,
      feature: "reactchannel",
      input: {
        post_link: output.postLink,
        reacts: output.reacts
      },
      tempToken: output.tempTokenPreview,
      upstream: output.result,
      accessKey: accessMeta ? { name: accessMeta.accessKeyName, remainingBalance: accessMeta.remainingBalance } : null,
      note: "Semua auth, bearer, api key, dan flow reCAPTCHA dijalankan server-side."
    });
  } catch (error) {
    const statusCode = Number(error.statusCode || error.response?.status || 500);
    return res.status(statusCode).json({
      status: false,
      feature: "reactchannel",
      message: extractMessage(error),
      detail: error.stack ? String(error.stack).split("\n")[0] : String(error),
      hint: "Pastikan puppeteer dan browser Chrome/Chromium tersedia di server."
    });
  }
}

function reactChannelDocsHandler(req, res) {
  return res.json({
    status: true,
    feature: "reactchannel",
    method: "POST",
    endpoint: "/api/tools/reactchannel",
    auth: "Fitur eksklusif. Wajib gunakan access_key, bukan apikey biasa. Setiap request akan memotong 1 saldo access key.",
    body: {
      post_link: "https://whatsapp.com/channel/xxxx/123",
      emoji: "🥳,😍,🥰",
      access_key: "custom_key_anda"
    },
    aliases: ["reacts", "emojis", "link"],
    note: "Bearer, API key target, reCAPTCHA site key, dan browser flow sudah ditanam di server-side tool ini."
  });
}

module.exports = {
  reactChannelHandler,
  reactChannelDocsHandler,
  REACTCHANNEL_CONFIG
};
