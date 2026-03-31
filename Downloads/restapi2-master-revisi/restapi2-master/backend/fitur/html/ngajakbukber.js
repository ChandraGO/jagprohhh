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

function buildHtml({ namaPenerima, nomorWa, pesanWa }) {
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Ngajak Bukber - ${escHtml(namaPenerima)}</title>
  <script src="https://unpkg.com/typeit@8.7.0/dist/index.umd.js"></script>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Montserrat:ital,wght@0,100..900;1,100..900&family=Sriracha&display=swap');
    *{margin:0;padding:0;box-sizing:border-box}
    :root{--color-flap:#d46a84;--color-env:#f8e1e9;--color-env2:#D4AFB8;--color-heart:#ff6f91;--color-sparkle:#ffd1dc}
    body{color:#fff;overflow-x:hidden;position:relative;font-family:'Montserrat',sans-serif;background:rgba(0,0,0,1);z-index:1}
    .background-overlay{animation:jj 8s infinite alternate;position:fixed;top:0;left:0;width:100%;height:100%;background-size:cover;opacity:.5;z-index:0}
    @keyframes jj{0%{transform:scale(1)}50%{transform:scale(1.2)}100%{transform:scale(1)}}
    .kotak{margin:0 auto;margin-top:130px;transform:scale(0);transition:all .7s ease;background:rgba(0,0,0,.33);backdrop-filter:blur(9px);border-radius:18px 33px 18px 33px;box-shadow:0 8px 32px rgba(0,0,0,.3);border:2.5px solid white;padding:0;text-align:center;max-width:100%;width:300px;min-height:200px;position:relative;z-index:1}
    .decor{position:absolute;width:12px;height:12px;border:3.3px solid #ff80ab;border-radius:3px;z-index:3}
    .decor-tl{top:10px;left:10px;border-right:none;border-bottom:none}
    .decor-br{bottom:10px;right:10px;border-left:none;border-top:none}
    #envelope{margin:0 auto;margin-top:150px;position:relative;width:160px;height:110px;border-bottom-left-radius:6px;border-bottom-right-radius:6px;top:160px;background-color:var(--color-flap);box-shadow:0 4px 20px rgba(0,0,0,.1);cursor:pointer}
    .front{position:absolute;width:0;height:0;z-index:3}
    .flap{border-left:80px solid transparent;border-right:80px solid transparent;border-bottom:55px solid transparent;border-top:55px solid var(--color-flap);transform-origin:top;pointer-events:none}
    .pocket{border-left:80px solid var(--color-env);border-right:8px solid var(--color-env);border-bottom:55px solid var(--color-env2);border-top:55px solid transparent;border-bottom-left-radius:6px;border-bottom-right-radius:6px}
    .letter{position:relative;background-color:#e0d9dd;width:90%;margin:0 auto;height:100%;top:0%;border-radius:6px;box-shadow:0 2px 26px rgba(0,0,0,.08);padding:15px;box-sizing:border-box}
    .letter:after{content:'';position:absolute;top:0;bottom:0;left:0;right:0;background-image:linear-gradient(180deg,rgba(255,255,255,0) 25%,rgba(255,231,236,.7) 55%,rgba(255,231,236,1) 100%)}
    .message{position:relative;z-index:2;font-family:'Handlee',cursive;color:#d46a84;text-align:center;line-height:1;padding-top:0}
    .message p{margin:10px 0;font-size:1.4em;text-shadow:0 2px 3px rgba(0,0,0,.1)}
    .open .flap{transform:rotateX(180deg);transition:transform .4s ease,z-index .6s;z-index:1}
    .close .flap{transform:rotateX(0deg);transition:transform .4s .6s ease,z-index 1s;z-index:5}
    .close .letter{transform:translateY(0);transition:transform .4s ease,z-index 1s;z-index:1}
    .open .letter{transform:translateY(-40px) rotate(-2.5deg);transition:transform .4s .2s ease,z-index .6s;z-index:2}
    .letter-corner{position:absolute;width:10px;height:10px;border:1px solid #ffd1dc;border-radius:2.5px;z-index:3}
    .corner-tl{top:5px;left:5px;border-right:none;border-bottom:none}
    .corner-br{bottom:5px;right:5px;border-left:none;border-top:none}
    .hearts,.sparkles{position:absolute;top:55px;left:0;right:0;z-index:2}
    .heart,.sparkle{position:absolute;bottom:0;pointer-events:none}
    .heart:before,.heart:after{content:"";position:absolute;left:12.5px;top:0;width:12.5px;height:25px;background:var(--color-heart);border-radius:12.5px 12.5px 0 0;transform:rotate(-45deg);transform-origin:0 100%}
    .heart:after{left:0;transform:rotate(45deg);transform-origin:100% 100%}
    .sparkle{width:4px;height:4px;background:var(--color-sparkle);border-radius:50%;animation:sparkleTwinkle 1s infinite}
    .close .heart,.close .sparkle{opacity:0;animation:none}
    .a1{left:20%;transform:scale(.6);animation:slideUp 4s linear infinite,sideSway 2s ease-in-out infinite alternate}
    .a2{left:55%;animation:slideUp 5s linear infinite,sideSway 4s ease-in-out infinite alternate}
    .a3{left:10%;transform:scale(.8);animation:slideUp 7s linear infinite,sideSway 2s ease-in-out infinite alternate}
    .s1{left:30%;animation:sparkleUp 3s linear infinite}
    .s2{left:60%;animation:sparkleUp 4s linear infinite}
    .s3{left:45%;animation:sparkleUp 5s linear infinite}
    @keyframes slideUp{0%{top:0}100%{top:-600px}}
    @keyframes sideSway{0%{margin-left:0}50%{margin-left:50px}100%{margin-left:0}}
    @keyframes sparkleUp{0%{transform:translateY(0);opacity:1}100%{transform:translateY(-500px) rotate(360deg);opacity:0}}
    @keyframes sparkleTwinkle{0%,100%{transform:scale(1)}50%{transform:scale(1.5)}}
    .tombol{position:relative;text-align:center;margin-top:100px;transform:scale(0);opacity:0;transition:all .7s ease;z-index:99}
    .tombol button{font-family:'Sriracha',serif;font-weight:600;transition:all .3s ease;background-color:#B4425E;border:3px solid white;border-radius:18px 33px 18px 33px;color:#fff;text-shadow:0 2px 2px rgba(0,0,0,.5);padding:6px 14px;margin:10px;font-size:16px;box-shadow:0 5px 20px rgba(0,0,0,.15)}
    .tombol button:hover{background-color:#B4838F;transform:translateY(-3px) scale(1.05);box-shadow:0 7px 25px rgba(0,0,0,.2)}
    canvas{position:absolute;top:0;left:0;width:100%;height:100%;z-index:-1}
    #containerPesan{padding:0;display:block;width:100%;overflow:auto;min-height:100px;max-height:400px;justify-content:left;text-align:left}
    #teksCinta,#teksLucu,#pesanAkhir{font-size:15.3px;text-align:left;text-shadow:0 2px 3px rgba(0,0,0,.5);white-space:pre-line}
    p{font-size:13.5px;margin-bottom:1rem;font-weight:500}
    button{font-family:'Montserrat',sans-serif;background:#f43f5e;color:#fff;border:2px solid white;padding:.3rem 1.2rem;border-radius:999px;font-size:1rem;transition:background .3s;font-weight:700}
    button:hover{background:#e11d48;opacity:.8}
    .sembunyi,#linkmp3{display:none}
    .stiker{display:flex;justify-content:center;align-items:center;gap:20px;margin-left:auto;margin-right:auto;margin-bottom:20px;transform:scale(0);transition:all .7s ease}
    .stiker img{width:100px;height:100px;box-shadow:0 4px 30px rgba(255,255,255,.3);background:rgba(255,255,255,.7);border:3px solid rgba(255,255,255,1);border-radius:50%;padding:6px;object-fit:cover}
    .hati{position:fixed;width:26px;height:26px;opacity:.7;animation:ngelayang 5s ease-in-out forwards;z-index:0}
    @keyframes ngelayang{0%{transform:translateY(15vh);opacity:0}20%{opacity:.7}80%{opacity:.7}100%{transform:translateY(-100vh);opacity:0}}
    .hati svg{width:100%;height:100%;fill:#ff1744;stroke:none;filter:drop-shadow(0 0 8px #ff4081)}
    .wrapper{position:fixed}.circ div{position:fixed;width:60px;height:60px;background-color:transparent;border:6px solid rgba(255,255,255,.35);border-radius:50%}.circ div:nth-child(1){top:12%;left:42%;animation:animate 10s linear infinite}.circ div:nth-child(2){top:70%;left:50%;animation:animate 7s linear infinite}.circ div:nth-child(3){top:17%;left:6%;animation:animate 9s linear infinite}.circ div:nth-child(4){top:20%;left:60%;animation:animate 10s linear infinite}.circ div:nth-child(5){top:67%;left:10%;animation:animate 6s linear infinite}.circ div:nth-child(6){top:80%;left:70%;animation:animate 12s linear infinite}.circ div:nth-child(7){top:60%;left:80%;animation:animate 15s linear infinite}.circ div:nth-child(8){top:32%;left:25%;animation:animate 16s linear infinite}.circ div:nth-child(9){top:90%;left:25%;animation:animate 9s linear infinite}.circ div:nth-child(10){top:20%;left:80%;animation:animate 5s linear infinite}@keyframes animate{0%{transform:scale(0) translateY(0) rotate(0);opacity:.8}100%{transform:scale(1.3) translateY(-90px) rotate(360deg);opacity:0}}
    @media (max-width:600px){.tombol{margin-top:20px}.kotak{width:85%;padding:1rem}#envelope{width:120px;height:82.5px;top:100px}.flap,.pocket{border-left-width:60px;border-right-width:60px;border-bottom-width:41.25px;border-top-width:41.25px}.letter{padding:10px}.message p{font-size:1.2em}#containerPesan{max-height:270px}.kotak{width:400px}}
    #gameArea{width:100%;height:220px;background:rgba(255,255,255,.08);border:2px solid #fff;border-radius:16px;position:relative;overflow:hidden;margin:20px auto;padding:100px}
    #statusGame{font-size:14px;color:#ffd1dc;margin:8px 0}
    .heart-catch{position:absolute;font-size:42px;user-select:none;pointer-events:auto;cursor:none;transition:transform .2s}
    .heart-catch:active{transform:scale(1.4)}
    .particle{position:absolute;font-size:20px;pointer-events:none;opacity:0;animation:particlePop .8s forwards}
    @keyframes particlePop{0%{transform:scale(.2);opacity:0}50%{opacity:.8}100%{transform:scale(1.6) translateY(-60px);opacity:0}}
  </style>
</head>
<body>
  <audio id="linkmp3" preload="auto" src="https://github.com/ChandraGO/Data-Jagoan-Project/raw/refs/heads/master/panda/paulyudin-kids-happy-happy-kids-475338.mp3"></audio>

  <div class="background-overlay" data-src="https://raw.githubusercontent.com/feeldreams/htmlku/refs/heads/main/0/new2.jpg"></div>

  <div id="hal1">
    <div class="envlope-wrapper">
      <div id="envelope" class="close" onclick="bukaEnvelope()">
        <div class="front flap"></div>
        <div class="front pocket"></div>
        <div class="letter">
          <div class="letter-corner corner-tl"></div>
          <div class="letter-corner corner-br"></div>
          <div class="message">
            <p>Alooo Kamuu! ✨</p>
          </div>
        </div>
        <div class="hearts">
          <div class="heart a1"></div>
          <div class="heart a2"></div>
          <div class="heart a3"></div>
        </div>
        <div class="sparkles">
          <div class="sparkle s1"></div>
          <div class="sparkle s2"></div>
          <div class="sparkle s3"></div>
        </div>
      </div>
    </div>
  </div>

  <div id="hal2" class="kotak sembunyi">
    <div class="decor decor-tl"></div>
    <div class="decor decor-br"></div>
    <canvas id="game-canvas"></canvas>
    <h2 style="font-size:18.5px">Hai, <span id="namaPenerima1"></span>. Challenge buat Kamuu 🫵</h2>
    <p style="font-size:14px">Tangkap <b>50 emoji</b> random<br>ini sebelum waktu abis yaa! 🤣</p>
    <div id="statusGame">⏳: <b>10</b> detik ― Skor: 0</div>
    <div id="gameArea"></div>
    <button id="tomMulai" style="margin-top:0;padding:6px 16px" onclick="mulaiCatchGame()">Mulai Main! 😋</button>
  </div>

  <div id="hal3" class="kotak sembunyi">
    <div class="decor decor-tl"></div>
    <div class="decor decor-br"></div>
    <div id="stiker3" class="stiker">
      <img id="stiker3a" src="https://raw.githubusercontent.com/ChandraGO/Data-Jagoan-Project/refs/heads/master/panda/ledekin.gif" alt="gif 1">
      <img id="stiker3b" class="sembunyi" src="https://raw.githubusercontent.com/ChandraGO/Data-Jagoan-Project/refs/heads/master/panda/terlope2.gif" alt="gif 2">
    </div>
    <div id="containerPesan">
      <p id="teksCinta"></p>
      <p id="pesanAkhir"></p>
      <p id="teksLucu"></p>
    </div>
  </div>

  <div class="tombol">
    <button style="border-radius:30px;padding:4px 12px" onclick="balasWa()">Balas 💌</button>
  </div>

  <div><div><div id="buletan" class="circ"><div></div><div></div><div></div><div></div><div></div><div></div><div></div><div></div><div></div><div></div></div></div></div>

  <script>
    const nomorWa = "${escJsString(nomorWa)}";
    const namaPenerima = "${escJsString(namaPenerima)}";
    const pesanWa = "${escJsString(pesanWa)}";

    const txtDoa = "Yaahh.. " + namaPenerima + " Waktunya Abis nih! 🤪 — 𖹭.ᐟ";
    const isiPesanWeb = "Karena kamu gagal nangkep 50 hati dalam waktu 10 detik, maka sore ini kamu wajib bukber sama aku yaa wkwk~ 😝🫶";
    const isiPesanWeb2 = "── ᯓᡣ𐭩\\nBtw, menu berbukanya\\nmau pake apa nih? 🤭\\n\\n— Mau sate sapi, kambing, atau ...\\nSaterusnya Sama Akuu? 𖹭.ᐟ😆🫵";
  </script>

  <script>
    document.getElementById('namaPenerima1').textContent = namaPenerima;

    const audioElement = document.getElementById('linkmp3');
    const audio = new Audio(audioElement.src);

    const backgroundOverlay = document.querySelector('.background-overlay');
    const bgImageUrl = backgroundOverlay.getAttribute('data-src');
    backgroundOverlay.style.background = "url('" + bgImageUrl + "') no-repeat center center fixed";
    backgroundOverlay.style.backgroundSize = 'cover';

    let intervalHati;
    let catchScore = 0;
    let catchTimeLeft = 10;
    let catchTimerId = null;
    let heartSpawner = null;
    let gameRunning = false;

    function hatiJatuh() {
      const hati = document.createElement('div');
      hati.className = 'hati';
      hati.innerHTML = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><g transform='translate(2.550170, 3.550158)'><path d='M0.371729633,8.89614246 C-0.701270367,5.54614246 0.553729633,1.38114246 4.07072963,0.249142462 C5.92072963,-0.347857538 8.20372963,0.150142462 9.50072963,1.93914246 C10.7237296,0.0841424625 13.0727296,-0.343857538 14.9207296,0.249142462 C18.4367296,1.38114246 19.6987296,5.54614246 18.6267296,8.89614246 C16.9567296,14.2061425 11.1297296,16.9721425 9.50072963,16.9721425 C7.87272963,16.9721425 2.09772963,14.2681425 0.371729633,8.89614246 Z'></path></g></svg>";
      hati.style.left = Math.random() * 100 + 'vw';
      hati.addEventListener('animationend', () => hati.remove());
      document.body.appendChild(hati);
    }

    function bukaEnvelope() {
      audio.play().catch(() => {});
      const envelope = document.getElementById('envelope');
      envelope.classList.remove('close');
      envelope.classList.add('open');
      setTimeout(() => {
        document.querySelector("#envelope").style = "transform:scale(0);opacity:0;transition:all .7s ease";
        setTimeout(() => {
          pindahHal(2);
          envelope.classList.remove('open');
          envelope.classList.add('close');
        }, 700);
      }, 1200);
    }

    function mulaiCatchGame() {
      if (gameRunning) return;
      catchScore = 0;
      catchTimeLeft = 10;
      gameRunning = true;
      const status = document.getElementById('statusGame');
      const area = document.getElementById('gameArea');
      status.innerHTML = "⏳: <b>" + catchTimeLeft + "</b> detik ― Skor: " + catchScore;
      area.innerHTML = '';
      document.getElementById('tomMulai').style = "opacity:0;transform:scale(0);pointer-events:none;transition:all .5s ease";
      setTimeout(() => {
        document.getElementById('tomMulai').style = "display:none;opacity:0;transform:scale(0);pointer-events:none;transition:all .5s ease";
      }, 450);

      const heartEmojis = ['💖','💕','💗','🩷'];
      let heartIndex = 0;

      catchTimerId = setInterval(() => {
        catchTimeLeft--;
        status.innerHTML = "⏳: <b>" + catchTimeLeft + "</b> detik ― Skor: " + catchScore;
        if (catchTimeLeft <= 0) {
          clearInterval(catchTimerId);
          clearInterval(heartSpawner);
          gameRunning = false;
          setTimeout(() => {
            document.getElementById('hal2').style = "transform:scale(0);transition:all .6s ease";
            setTimeout(() => pindahHal(3), 450);
          }, 730);
        }
      }, 1000);

      heartSpawner = setInterval(() => {
        if (!gameRunning) return;
        const currentHearts = area.querySelectorAll('.heart-catch').length;
        if (currentHearts >= 4) return;

        const padding = 10;
        const effectiveHeartSize = 70;
        const minCenterDistance = 50;
        const safeWidth = area.offsetWidth - effectiveHeartSize - (padding * 2);
        const safeHeight = area.offsetHeight - effectiveHeartSize - (padding * 2);
        if (safeWidth <= 0 || safeHeight <= 0) return;

        let attempts = 0;
        let pos;
        let valid = false;
        while (attempts < 50 && !valid) {
          pos = {
            left: Math.random() * safeWidth + padding + (effectiveHeartSize / 2),
            top: Math.random() * safeHeight + padding + (effectiveHeartSize / 2)
          };
          const hearts = area.querySelectorAll('.heart-catch');
          let tooClose = false;
          for (const h of hearts) {
            const rect = h.getBoundingClientRect();
            const areaRect = area.getBoundingClientRect();
            const hX = (rect.left - areaRect.left) + (rect.width / 2);
            const hY = (rect.top - areaRect.top) + (rect.height / 2);
            const distance = Math.sqrt((pos.left - hX) ** 2 + (pos.top - hY) ** 2);
            if (distance < minCenterDistance) {
              tooClose = true;
              break;
            }
          }
          if (!tooClose) valid = true;
          attempts++;
        }

        const heart = document.createElement('div');
        heart.className = 'heart-catch';
        const emoji = heartEmojis[heartIndex % heartEmojis.length];
        heart.innerHTML = emoji;
        heart.style.left = (pos.left - effectiveHeartSize / 2) + 'px';
        heart.style.top = (pos.top - effectiveHeartSize / 2) + 'px';

        heart.onclick = () => {
          catchScore++;
          status.innerHTML = "⏳: <b>" + catchTimeLeft + "</b> detik ― Skor: " + catchScore;
          const particle = document.createElement('div');
          particle.className = 'particle';
          particle.innerHTML = emoji;
          particle.style.opacity = '.35';
          particle.style.left = heart.style.left;
          particle.style.top = heart.style.top;
          area.appendChild(particle);
          setTimeout(() => particle.remove(), 900);
          heart.remove();

          if (catchScore === 50) {
            clearInterval(catchTimerId);
            clearInterval(heartSpawner);
            gameRunning = false;
            setTimeout(() => {
              document.getElementById('hal2').style = "transform:scale(0);transition:all .6s ease";
              setTimeout(() => pindahHal(3), 450);
            }, 730);
          }
        };

        area.appendChild(heart);
        setTimeout(() => { if (heart.parentNode) heart.remove(); }, 2200);
        heartIndex++;
      }, 375);
    }

    function mulaiHal3() {
      const stiker3 = document.getElementById('stiker3');
      const stiker3a = document.getElementById('stiker3a');
      const stiker3b = document.getElementById('stiker3b');
      stiker3.style = "transform:scale(1)";

      new TypeIt("#teksCinta", {
        strings: txtDoa,
        speed: 26,
        cursorChar: '_',
        startDelay: 250,
        afterComplete: function () {
          const c1 = document.querySelector("#teksCinta .ti-cursor");
          if (c1) c1.style.display = "none";
          new TypeIt("#pesanAkhir", {
            strings: "Karena kamu gagal nangkep 50 hati dalam waktu 10 detik, maka sore ini kamu wajib bukber sama aku yaa wkwk~ 😝🫶",
            speed: 28,
            cursorChar: '_',
            waitUntilVisible: true,
            afterComplete: function () {
              const c2 = document.querySelector("#pesanAkhir .ti-cursor");
              if (c2) c2.style.display = "none";
              new TypeIt("#teksLucu", {
                strings: "── ᯓᡣ𐭩\\nBtw, menu berbukanya\\nmau pake apa nih? 🤭\\n\\n— Mau sate sapi, kambing, atau ...\\nSaterusnya Sama Akuu? 𖹭.ᐟ😆🫵",
                speed: 28,
                cursorChar: '_',
                waitUntilVisible: true,
                afterComplete: function () {
                  const c3 = document.querySelector("#teksLucu .ti-cursor");
                  if (c3) c3.style.display = "none";
                  intervalHati = setInterval(hatiJatuh, 200);
                  document.querySelector("#buletan").style.display = "none";
                  document.querySelector(".tombol").style = "transform:scale(1);opacity:1;";
                  stiker3.style = "transform:scale(0)";
                  setTimeout(() => { stiker3a.src = stiker3b.src; }, 220);
                  setTimeout(() => {
                    stiker3a.style = "display:block;";
                    stiker3.style = "transform:scale(1.15)";
                    clearInterval(scrollInterval);
                  }, 300);
                }
              }).go();
            }
          }).go();
        }
      }).go();
    }

    function pindahHal(hal) {
      for (let i = 1; i <= 3; i++) {
        document.getElementById('hal' + i).classList.add('sembunyi');
      }
      document.getElementById('hal' + hal).classList.remove('sembunyi');

      setTimeout(() => {
        if (hal === 2) {
          document.getElementById('hal' + hal).style = "width:90%;margin-top:100px;transform:scale(1);transition:all .7s ease;";
        } else {
          document.getElementById('hal' + hal).style = "width:90%;padding:.9rem;margin-top:100px;transform:scale(1);transition:all .7s ease;";
          if (hal === 3) mulaiHal3();
        }
      }, 50);
    }

    function balasWa() {
      window.open("https://wa.me/" + nomorWa + "?text=" + encodeURIComponent(pesanWa), '_blank');
    }

    const scrollContainer = document.getElementById("containerPesan");
    function autoScroll() { scrollContainer.scrollTop += 10; }
    const scrollInterval = setInterval(autoScroll, 50);
  </script>
</body>
</html>`;
}

module.exports = async function ngajakbukber(req, res) {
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

      const namaPenerima = String(data.nama || "").trim();
      const nomorWa = sanitizePhone(data.nomor || "");
      const pesanWa = String(data.pesan || "").trim();

      if (!namaPenerima || !nomorWa || !pesanWa) {
        return res.status(400).json({
          status: false,
          message: "Data token tidak lengkap."
        });
      }

      const html = buildHtml({ namaPenerima, nomorWa, pesanWa });
      const fileName = `ngajak-bukber-${namaPenerima
        .toLowerCase()
        .replace(/[^a-z0-9]+/gi, "-")
        .replace(/^-+|-+$/g, "") || "undangan"}.html`;

      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
      return res.status(200).send(html);
    }

    const nama = String(req.query.nama || req.query.name || "").trim();
    const nomor = sanitizePhone(req.query.nomor || req.query.nohp || req.query.phone || "");
    const pesan = String(req.query.pesan || req.query.message || "").trim();

    if (!nama) {
      return res.status(400).json({
        status: false,
        message: "Parameter 'nama' wajib diisi."
      });
    }

    if (!nomor) {
      return res.status(400).json({
        status: false,
        message: "Parameter 'nomor' wajib diisi dan harus berupa angka."
      });
    }

    if (!pesan) {
      return res.status(400).json({
        status: false,
        message: "Parameter 'pesan' wajib diisi."
      });
    }

    const token = signPayload({
      nama,
      nomor,
      pesan,
      ts: Date.now()
    });

    const baseUrl = buildBaseUrl(req);
    const apikey = encodeURIComponent(String(req.query.apikey || req.query.api_key || ""));
    const encodedToken = encodeURIComponent(token);

    const downloadUrl = `${baseUrl}/api/html/ngajakbukber?download=1&token=${encodedToken}&apikey=${apikey}`;
   // const previewUrl = `${baseUrl}/api/html/ngajakbukber?download=1&token=${encodedToken}&apikey=${apikey}`;

    return res.status(200).json({
      status: true,
      message: "Berhasil membuat link download HTML ngajak bukber.",
      result: {
        category: "html",
        feature: "ngajakbukber",
        input: {
          nama,
          nomor,
          pesan
        },
        downloadUrl,
     //  previewUrl, 
        note: "Buka downloadUrl untuk auto download file HTML."
      }
    });
  } catch (e) {
    return res.status(500).json({
      status: false,
      message: e?.message || "Terjadi kesalahan saat membuat HTML ngajak bukber."
    });
  }
};
