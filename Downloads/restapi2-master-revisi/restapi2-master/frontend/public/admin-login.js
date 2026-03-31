(function(){
  const $ = (id) => document.getElementById(id);
  const form = $("loginForm");
  const msg = $("msg");

  function setMsg(text, kind){
    if (!msg) return;
    msg.textContent = text;
    msg.className = "msg " + (kind || "");
    msg.style.display = "block";
  }

  async function login(username, password){
    const r = await fetch((window.API_BASE||'') + "/admin/login", {
      method: "POST",
      headers: {"Content-Type":"application/json"},
      body: JSON.stringify({username, password})
    });
    const j = await r.json();
    if (!j.status) throw new Error(j.message || "Login gagal");
    localStorage.setItem("admin_token", j.token);
    window.location.href = "/dashboard";
  }

  async function forgot(){
    const email = prompt("Masukkan email admin (ADMIN_EMAIL):");
    if (!email) return;
    const r = await fetch((window.API_BASE||'') + "/admin/forgot-password", {
      method: "POST",
      headers: {"Content-Type":"application/json"},
      body: JSON.stringify({email})
    });
    const j = await r.json();
    if (!j.status) throw new Error(j.message || "Gagal mengirim");
    setMsg(j.message || "Instruksi terkirim.", "ok");
  }

  if (form) {
    form.addEventListener("submit", async (e)=>{
      e.preventDefault();
      setMsg("Loading...", "");
      try{
        await login($("username").value, $("password").value);
      }catch(err){
        setMsg(err.message || "Login gagal", "err");
      }
    });
  }

  const fl = $("forgotLink");
  if (fl) fl.addEventListener("click", (e)=>{ e.preventDefault(); forgot().catch(err=>setMsg(err.message,"err")); });
})();