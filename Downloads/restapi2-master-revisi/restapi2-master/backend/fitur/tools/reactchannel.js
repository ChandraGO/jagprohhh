const axios = require("axios");
const puppeteer = require("puppeteer-core");
const chromium = require("@sparticuz/chromium");
const { consumeAccessKeyByValue } = require("../../src/accessKeyRoutes");

const REACTCHANNEL_CONFIG = {
  baseApiUrl: "https://back.asitha.top/api",
  siteOrigin: "https://asitha.top",
  siteReferer: "https://asitha.top/",
  recaptchaSiteKey: "6LemKk8sAAAAAH5PB3f1EspbMlXjtwv5C8tiMHSm",
  bearerToken: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6IjY5MTkxNTcyNTljMTljMWZlZTU1YzExMyIsImlhdCI6MTc3NDY1NzU1MywiZXhwIjoxNzc1MjYyMzUzfQ.ulNwwkX3ju996-1xcplnXZcd4Fhp_JOdh0rYngOhvVk",
  apiKey: "8187ab8a0addedd5490795133f14f821f56e0fa8d1a6bb3de0a9a344f221728f",
  userAgent:
    "Mozilla/5.0 (Linux; Android 6.0; Nexus 5 Build/MRA58N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Mobile Safari/537.36",
  actionName: "post_react",
  timeoutMs: 120000
};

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
    const err = new Error("Parameter 'post_link' wajib diisi.");
    err.statusCode = 400;
    throw err;
  }
  if (!/^https:\/\/((www\.)?whatsapp\.com)\/channel\/.+/i.test(value)) {
    const err = new Error("Parameter 'post_link' harus berupa link post WhatsApp Channel yang valid.");
    err.statusCode = 400;
    throw err;
  }
  return value;
}

function normalizeReacts(input) {
  const raw = String(input || "").trim();
  if (!raw) {
    const err = new Error("Parameter 'emoji' wajib diisi.");
    err.statusCode = 400;
    throw err;
  }
  const parts = raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  if (!parts.length) {
    const err = new Error("Parameter 'emoji' tidak valid.");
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

async function resolveExecutablePath() {
  const explicit =
    process.env.PUPPETEER_EXECUTABLE_PATH ||
    process.env.CHROME_PATH ||
    "";

  if (explicit.trim()) {
    return explicit.trim();
  }

  const packLocation =
    process.env.REACTCHANNEL_CHROMIUM_PACK_URL ||
    process.env.CHROMIUM_PACK_URL ||
    undefined;

  return chromium.executablePath(packLocation);
}

async function launchBrowser() {
  chromium.setGraphicsMode = false;
  const executablePath = await resolveExecutablePath();
  const headless = "shell";

  return puppeteer.launch({
    args: puppeteer.defaultArgs({
      args: chromium.args,
      headless
    }),
    executablePath,
    headless,
    defaultViewport: {
      width: 412,
      height: 915,
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
      isLandscape: false
    },
    ignoreHTTPSErrors: true
  });
}

async function generateRecaptchaToken() {
  const browser = await launchBrowser();
  let page;

  try {
    page = await browser.newPage();
    await page.setUserAgent(REACTCHANNEL_CONFIG.userAgent);
    await page.setExtraHTTPHeaders({
      "accept-language": "en-US,en;q=0.9,id;q=0.8"
    });

    await page.goto(REACTCHANNEL_CONFIG.siteReferer, {
      waitUntil: "networkidle2",
      timeout: REACTCHANNEL_CONFIG.timeoutMs
    });

    const token = await page.evaluate(
      async ({ siteKey, actionName, timeoutMs }) => {
        function injectRecaptchaScript(baseUrl) {
          return new Promise((resolve, reject) => {
            const fullSrc = `${baseUrl}?render=${encodeURIComponent(siteKey)}`;
            const existing = Array.from(document.scripts).find(
              (script) => script.src && script.src.includes(baseUrl)
            );

            if (existing) {
              if (window.grecaptcha) return resolve();
              existing.addEventListener("load", () => resolve(), { once: true });
              existing.addEventListener(
                "error",
                () => reject(new Error(`Gagal memuat script reCAPTCHA dari ${baseUrl}`)),
                { once: true }
              );
              return;
            }

            const script = document.createElement("script");
            script.src = fullSrc;
            script.async = true;
            script.defer = true;
            script.onload = () => resolve();
            script.onerror = () =>
              reject(new Error(`Gagal memuat script reCAPTCHA dari ${baseUrl}`));
            document.head.appendChild(script);
          });
        }

        async function ensureRecaptchaLoaded() {
          const scriptCandidates = [
            "https://www.google.com/recaptcha/api.js",
            "https://www.recaptcha.net/recaptcha/api.js"
          ];

          let lastError = null;

          for (const candidate of scriptCandidates) {
            try {
              await injectRecaptchaScript(candidate);
              lastError = null;
              break;
            } catch (err) {
              lastError = err;
            }
          }

          if (lastError) throw lastError;

          const startedAt = Date.now();
          while (Date.now() - startedAt < timeoutMs) {
            const normal = window.grecaptcha;
            const enterprise = normal && normal.enterprise;
            const hasNormalExecute = normal && typeof normal.execute === "function";
            const hasEnterpriseExecute =
              enterprise && typeof enterprise.execute === "function";
            const hasReady = normal && typeof normal.ready === "function";

            if (hasReady && (hasNormalExecute || hasEnterpriseExecute)) {
              return {
                api: hasEnterpriseExecute ? enterprise : normal,
                mode: hasEnterpriseExecute ? "enterprise" : "normal"
              };
            }

            await new Promise((resolve) => setTimeout(resolve, 100));
          }

          throw new Error("reCAPTCHA script termuat tetapi execute belum siap");
        }

        const recaptchaState = await ensureRecaptchaLoaded();
        const recaptchaApi = recaptchaState.api;

        await new Promise((resolve, reject) => {
          try {
            window.grecaptcha.ready(resolve);
          } catch (err) {
            reject(err);
          }
        });

        const result = await Promise.race([
          recaptchaApi.execute(siteKey, { action: actionName }),
          new Promise((_, reject) => {
            setTimeout(() => reject(new Error("Generate reCAPTCHA timeout")), timeoutMs);
          })
        ]);

        if (!result || typeof result !== "string") {
          throw new Error("Token reCAPTCHA kosong");
        }

        return result;
      },
      {
        siteKey: REACTCHANNEL_CONFIG.recaptchaSiteKey,
        actionName: REACTCHANNEL_CONFIG.actionName,
        timeoutMs: REACTCHANNEL_CONFIG.timeoutMs
      }
    );

    return token;
  } finally {
    if (page) {
      try {
        await page.close();
      } catch (_) {}
    }

    try {
      await browser.close();
    } catch (_) {}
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

module.exports = async function reactchannel(req, res) {
  try {
    const postLink = normalizePostLink(req.query.post_link || req.query.link);
    const reacts = normalizeReacts(
      req.query.emoji || req.query.emojis || req.query.reacts
    );

    const accessKey = String(req.query.access_key || "").trim();

    const accessMeta =
      req.apiKey && req.apiKey.mode === "exclusive_access_key"
        ? {
            accessKeyName: req.apiKey.accessKeyName || "Access Key",
            remainingBalance: Number(req.apiKey.remainingBalance || 0),
            accessKeyValue: req.apiKey.accessKeyValue || accessKey
          }
        : accessKey
          ? await consumeAccessKeyByValue(accessKey, { feature: "reactchannel" })
          : null;

    const recaptchaToken = await generateRecaptchaToken();
    const tempToken = await exchangeTempToken(recaptchaToken);
    const result = await sendReactToPost({
      postLink,
      reacts,
      tempToken
    });

    return res.json({
      creator: "Jagoan project",
      status: true,
      input: {
        post_link: postLink,
        emoji: reacts
      },
      result: {
        message: result?.message || "Reactions sent! 1 COIN deducted.",
        botResponse: result?.botResponse || "hari ,react karaa!!🥱"
      },
      sisa_saldo: accessMeta ? accessMeta.remainingBalance : null,
      note: "Sukses kak, terimaksih sudah menggunaan layanan Jagoan Project."
    });
  } catch (error) {
    const statusCode = Number(error.statusCode || error.response?.status || 500);

    return res.status(statusCode).json({
      creator: "Jagoan project",
      status: false,
      input: {
        post_link: req.query.post_link || req.query.link || null,
        emoji: req.query.emoji || req.query.emojis || req.query.reacts || null
      },
      result: {
        message: extractMessage(error),
        botResponse: "yahh, gagal react kak 😵"
      },
      sisa_saldo: null,
      note: "Coba cek lagi link post, emoji, atau access key kamu ya kak."
    });
  }
};
