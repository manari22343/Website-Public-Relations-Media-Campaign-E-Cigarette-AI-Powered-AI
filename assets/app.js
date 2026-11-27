/* =========================================================
   NOVAI — app logic (static SPA, data stored in localStorage)
   ========================================================= */
(() => {
  "use strict";
  const D = window.NOVAI_DATA;
  const CONTACT_EMAIL = ""; // ใส่อีเมลทีมแคมเปญที่นี่ เพื่อให้ฟอร์มติดต่อส่งถึงโดยตรง

  /* ---------- helpers ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pad = (n) => String(n).padStart(2, "0");
  const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseISO = (s) => new Date(s + "T00:00:00");
  const today = () => toISO(new Date());
  const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return toISO(d); };
  const diffDays = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 864e5);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const thDate = (s, opt = { day: "numeric", month: "short", year: "2-digit" }) => parseISO(s).toLocaleDateString("th-TH", opt);
  const thDateTime = (ms) => new Date(ms).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const baht = (n) => "฿" + Math.round(n).toLocaleString("th-TH");
  const pick = (arr, i) => arr[((i % arr.length) + arr.length) % arr.length];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove("show"), 2600);
  }
  function downloadBlob(blob, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); }
    catch {
      const ta = document.createElement("textarea");
      ta.value = text; document.body.appendChild(ta); ta.select();
      document.execCommand("copy"); ta.remove();
    }
    toast("📋 คัดลอกข้อความแล้ว");
  }

  /* ---------- store ---------- */
  const KEY = "novai:v1";
  const defaults = () => ({
    settings: { theme: "dark", lang: "th", notify: false, notifyTime: "20:00", anno: false, lastNotified: "" },
    users: {}, session: null, profiles: {}
  });
  let S = load();
  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY));
      if (!raw) return defaults();
      const d = defaults();
      return { ...d, ...raw, settings: { ...d.settings, ...(raw.settings || {}) } };
    } catch { return defaults(); }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); }
    catch { toast("บันทึกข้อมูลไม่สำเร็จ (พื้นที่เก็บข้อมูลของเบราว์เซอร์เต็มหรือถูกปิดไว้)"); }
  }
  const uid = () => S.session?.id || "guest";
  function profile() {
    const id = uid();
    if (!S.profiles[id]) {
      S.profiles[id] = { name: S.session?.name || "ผู้เยี่ยมชม", created: today(), assessments: [], moods: [], plan: null, cravingsBeaten: 0, cravingLog: [] };
    }
    return S.profiles[id];
  }
  async function hashPw(email, pw) {
    const msg = "novai::" + email.toLowerCase() + "::" + pw;
    if (window.crypto?.subtle) {
      const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(msg));
      return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
    }
    let h = 5381; for (const c of msg) h = ((h << 5) + h + c.charCodeAt(0)) | 0;
    return "f" + (h >>> 0).toString(16);
  }

  /* ---------- router ---------- */
  const VIEWS = ["home", "learn", "login", "assess", "planner", "plan", "hub", "profile", "help", "settings"];
  const renderers = {};
  function route() {
    const h = location.hash.replace(/^#\/?/, "") || "home";
    const [name, qs] = h.split("?");
    const params = new URLSearchParams(qs || "");
    let v = VIEWS.includes(name) ? name : "home";
    if (v === "plan" && !profile().plan) { toast("ยังไม่มีแผน — มาสร้างแผนกันก่อน"); location.hash = "#/planner"; return; }
    $$(".view").forEach((el) => el.classList.toggle("active", el.id === "view-" + v));
    $$(".mainnav a").forEach((a) => a.classList.toggle("active", a.dataset.route.split(" ").includes(v)));
    $("#mainnav").classList.remove("open");
    $("#hamburger").setAttribute("aria-expanded", "false");
    window.scrollTo(0, 0);
    renderers[v]?.(params);
    smoke.toggle(v === "home");
  }

  /* ---------- header / session ---------- */
  function renderUserChip() {
    const s = S.session;
    const name = s ? s.name : "เข้าสู่ระบบ";
    $("#userName").textContent = name;
    $("#userAvatar").textContent = s ? (s.anon ? "🕶" : name.trim().charAt(0).toUpperCase()) : "?";
    $("#userChip").href = s ? "#/profile" : "#/login";
  }

  /* ---------- poster art (SVG) ---------- */
  let svgSeq = 0;
  const visLen = (t) => Array.from(t.replace(/[ัิ-ฺ็-๎]/g, "")).length;
  const fit = (t, max, width) => Math.min(max, Math.floor(width / (visLen(t) * 0.58)));
  function wrap(text, maxChars) {
    const words = text.split(/(?<=\s|·)/);
    const lines = []; let cur = "";
    for (const w of words) {
      if (visLen(cur + w) > maxChars && cur) { lines.push(cur.trim()); cur = w; } else cur += w;
    }
    if (cur.trim()) lines.push(cur.trim());
    return lines.slice(0, 4);
  }
  function posterSVG(m) {
    const a = m.art, id = "pg" + ++svgSeq;
    const f = "Kanit, 'Noto Sans Thai', Tahoma, sans-serif";
    const subLines = wrap(a.sub, 30);
    const sub = subLines.map((l, i) => `<text x="200" y="${372 + i * 24}" font-family="${f}" font-size="17" fill="#fff" fill-opacity=".9" text-anchor="middle">${esc(l)}</text>`).join("");
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500" role="img" aria-label="${esc(m.title)}">
      <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a.c1}"/><stop offset="1" stop-color="${a.c2}"/></linearGradient></defs>
      <rect width="400" height="500" fill="url(#${id})"/>
      <circle cx="340" cy="70" r="120" fill="#fff" fill-opacity=".08"/><circle cx="40" cy="460" r="140" fill="#000" fill-opacity=".12"/>
      <rect x="24" y="24" width="96" height="26" rx="13" fill="#000" fill-opacity=".25"/>
      <text x="72" y="42" font-family="${f}" font-size="13" font-weight="700" fill="#fff" text-anchor="middle" letter-spacing="1">NOVAI</text>
      <text x="200" y="185" font-size="96" text-anchor="middle">${a.icon}</text>
      <text x="200" y="262" font-family="${f}" font-weight="700" font-size="${fit(a.head, 44, 350)}" fill="#fff" text-anchor="middle">${esc(a.head)}</text>
      <text x="200" y="318" font-family="${f}" font-weight="700" font-size="${fit(a.head2, 40, 350)}" fill="#fff" text-anchor="middle">${esc(a.head2)}</text>
      ${sub}
      <rect x="0" y="456" width="400" height="44" fill="#000" fill-opacity=".28"/>
      <text x="200" y="484" font-family="${f}" font-size="15" fill="#fff" text-anchor="middle">ปรึกษาเลิกฟรี · สายด่วน 1600</text>
    </svg>`;
  }
  function downloadPoster(m) {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = 1080; c.height = 1350;
      c.getContext("2d").drawImage(img, 0, 0, 1080, 1350);
      c.toBlob((b) => { if (b) { downloadBlob(b, `NOVAI-${m.id}.png`); toast("⬇️ ดาวน์โหลดภาพ 1080×1350 แล้ว"); } else toast("ดาวน์โหลดไม่สำเร็จ"); }, "image/png");
    };
    img.onerror = () => toast("สร้างภาพไม่สำเร็จ");
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(posterSVG(m));
  }
  const catName = (id) => D.categories.find((c) => c.id === id)?.name || id;

  /* =========================================================
     1. HOME
     ========================================================= */
  renderers.home = () => {
    $("#homeStats").innerHTML = D.facts.map((f) => `
      <div class="stat ${f.hot ? "hot" : ""}">
        <div class="num">${esc(f.num)}</div><div class="lbl">${esc(f.lbl)}</div><p>${esc(f.text)}</p>
        ${f.hot ? '<a class="btn btn-accent btn-sm" href="tel:1600" style="margin-top:10px">📞 โทร 1600</a>' : ""}
      </div>`).join("");
    $("#newsStrip").innerHTML = D.campaigns.map((id) => D.media.find((m) => m.id === id)).filter(Boolean).map((m) => `
      <a class="news-card" href="#/hub?cat=${m.cat}&item=${m.id}">
        <div class="cover">${posterSVG(m)}</div>
        <div class="body"><span class="tag">${esc(catName(m.cat))} · ${thDate(m.date)}</span><h4>${esc(m.title)}</h4></div>
      </a>`).join("");
  };

  /* smoke particles in hero */
  const smoke = (() => {
    const cv = $("#smoke"); const ctx = cv.getContext("2d");
    let parts = [], raf = 0, on = false;
    function size() { cv.width = cv.offsetWidth * devicePixelRatio; cv.height = cv.offsetHeight * devicePixelRatio; }
    function spawn() { return { x: Math.random() * cv.width, y: cv.height + Math.random() * 100, r: (30 + Math.random() * 70) * devicePixelRatio, v: 0.25 + Math.random() * 0.6, a: 0, drift: (Math.random() - 0.5) * 0.4, hue: Math.random() < 0.5 ? "45,212,191" : "139,92,246" }; }
    function tick() {
      ctx.clearRect(0, 0, cv.width, cv.height);
      for (const p of parts) {
        p.y -= p.v * devicePixelRatio; p.x += p.drift; p.r += 0.15; p.a = Math.min(0.12, p.a + 0.002);
        if (p.y < -p.r) Object.assign(p, spawn());
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
        g.addColorStop(0, `rgba(${p.hue},${p.a})`); g.addColorStop(1, `rgba(${p.hue},0)`);
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      }
      raf = requestAnimationFrame(tick);
    }
    addEventListener("resize", () => on && size());
    return {
      toggle(show) {
        if (reduceMotion) return;
        if (show && !on) { on = true; size(); parts = Array.from({ length: 26 }, () => { const p = spawn(); p.y = Math.random() * cv.height; return p; }); tick(); }
        else if (!show && on) { on = false; cancelAnimationFrame(raf); }
      }
    };
  })();

  /* =========================================================
     LEARN
     ========================================================= */
  let organSel = "lungs";
  renderers.learn = () => {
    $("#organList").innerHTML = D.organs.map((o) => `
      <button class="organ-btn ${o.id === organSel ? "active" : ""}" role="tab" aria-selected="${o.id === organSel}" data-organ="${o.id}" type="button">
        <span class="o-ico">${o.ico}</span><span><b>${esc(o.name)}</b><br><small class="muted">${esc(o.sum)}</small></span>
      </button>`).join("");
    const o = D.organs.find((x) => x.id === organSel);
    $("#organDetail").innerHTML = `<h2><span>${o.ico}</span>${esc(o.name)}</h2><p class="muted">${esc(o.sum)}</p>
      <ul>${o.points.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>
      <div class="row-gap wrap"><a class="btn btn-primary btn-sm" href="#/assess">ประเมินความเสี่ยงของฉัน</a><button class="btn btn-ghost btn-sm" type="button" data-open-chat>💬 ถาม AI เพิ่มเติม</button></div>`;
    $("#mythGrid").innerHTML = D.myths.map((m) => `
      <button class="myth" type="button" aria-label="ความเชื่อ: ${esc(m.m)} (กดเพื่อดูความจริง)">
        <div class="myth-inner">
          <div class="myth-face myth-front"><span class="lbl">❌ ความเชื่อ</span><b>${esc(m.m)}</b><span class="hint">แตะเพื่อดูความจริง ↻</span></div>
          <div class="myth-face myth-back"><span class="lbl">✅ ความจริง</span><span>${esc(m.f)}</span></div>
        </div>
      </button>`).join("");
    $("#learnSources").textContent = D.sources;
  };
  $("#organList").addEventListener("click", (e) => {
    const b = e.target.closest("[data-organ]"); if (!b) return;
    organSel = b.dataset.organ; renderers.learn();
  });
  $("#mythGrid").addEventListener("click", (e) => e.target.closest(".myth")?.classList.toggle("flipped"));

  /* =========================================================
     2. LOGIN
     ========================================================= */
  let authMode = "login";
  $$("[data-auth-tab]").forEach((b) => b.addEventListener("click", () => {
    authMode = b.dataset.authTab;
    $$("[data-auth-tab]").forEach((x) => x.classList.toggle("active", x === b));
    $$(".reg-only").forEach((x) => (x.hidden = authMode !== "register"));
    $("#authSubmit").textContent = authMode === "login" ? "เข้าสู่ระบบ" : "สมัครใช้งาน";
    $("#authForm [name=password]").autocomplete = authMode === "login" ? "current-password" : "new-password";
    $("#authError").textContent = "";
  }));
  function startSession(sess) {
    const guest = S.profiles.guest;
    S.session = sess;
    // ย้ายข้อมูลที่ทำไว้ตอนยังไม่ล็อกอินเข้าบัญชีใหม่ (ถ้าบัญชีนั้นยังไม่มีข้อมูล)
    if (guest && !S.profiles[sess.id] && (guest.plan || guest.assessments.length || guest.moods.length)) {
      S.profiles[sess.id] = { ...guest, name: sess.name };
      delete S.profiles.guest;
    }
    profile().name = sess.name;
    save(); renderUserChip();
    toast(`ยินดีต้อนรับ ${sess.name} 👋`);
    location.hash = "#/profile";
  }
  $("#authForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const email = String(fd.get("email")).trim().toLowerCase();
    const pw = String(fd.get("password"));
    const err = $("#authError");
    if (pw.length < 6) { err.textContent = "รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร"; return; }
    const h = await hashPw(email, pw);
    if (authMode === "register") {
      if (S.users[email]) { err.textContent = "อีเมลนี้สมัครไว้แล้ว ลองเข้าสู่ระบบแทน"; return; }
      const name = String(fd.get("name") || "").trim() || email.split("@")[0];
      S.users[email] = { hash: h, name, created: today() };
      startSession({ id: "u:" + email, name, anon: false });
    } else {
      const u = S.users[email];
      if (!u || u.hash !== h) { err.textContent = "อีเมลหรือรหัสผ่านไม่ถูกต้อง (บัญชีถูกเก็บเฉพาะในเบราว์เซอร์นี้)"; return; }
      startSession({ id: "u:" + email, name: u.name, anon: false });
    }
    e.target.reset();
  });
  $("#anonLogin").addEventListener("click", () => {
    const id = "anon:" + Math.random().toString(36).slice(2, 10);
    startSession({ id, name: "ผู้ใช้นิรนาม", anon: true });
  });

  /* =========================================================
     3. ASSESS
     ========================================================= */
  $("#symptomList").innerHTML = D.symptoms.map((s) => `<label class="check"><input type="checkbox" name="sym" value="${s.id}"><span>${esc(s.t)}</span></label>`).join("");
  $("#redflagList").innerHTML = D.redflags.map((s) => `<label class="check red"><input type="checkbox" name="red" value="${s.id}"><span>${esc(s.t)}</span></label>`).join("");
  const LEVELS = [
    { name: "ความเสี่ยงต่ำ", desc: "ร่างกายยังได้รับผลกระทบไม่มาก นี่คือเวลาที่ดีที่สุดในการหยุดก่อนจะเสพติด" },
    { name: "ความเสี่ยงปานกลาง", desc: "เริ่มมีสัญญาณการพึ่งพานิโคตินและผลกระทบต่อร่างกาย ควรเริ่มแผนลดอย่างจริงจัง" },
    { name: "ความเสี่ยงสูง", desc: "มีแนวโน้มเสพติดนิโคตินชัดเจนและมีอาการที่ควรเฝ้าระวัง แนะนำให้ใช้แผนเลิกร่วมกับการปรึกษา 1600" },
    { name: "ความเสี่ยงสูงมาก", desc: "พบปัจจัยเสี่ยงและอาการหลายด้าน ควรปรึกษาแพทย์หรือคลินิกเลิกบุหรี่ร่วมกับการใช้แผน" }
  ];
  function assess(fd) {
    const age = +fd.get("age"), freq = +fd.get("freq"), nic = +fd.get("nic"), pods = +fd.get("pods"), dur = +fd.get("duration"), dual = +fd.get("dual");
    const sym = fd.getAll("sym"), red = fd.getAll("red");
    let score = 0;
    score += age < 18 ? 3 : age <= 25 ? 1 : 0;
    score += freq + nic + dur + dual;
    score += pods <= 0 ? 0 : pods <= 1 ? 1 : pods <= 3 ? 2 : 3;
    score += sym.reduce((s, id) => s + (D.symptoms.find((x) => x.id === id)?.w || 0), 0);
    let level = score < 8 ? 0 : score < 14 ? 1 : score < 20 ? 2 : 3;
    if (red.length) level = Math.max(level, 2);
    const pct = clamp(Math.round((score / 28) * 100), 3, 98);

    const watch = [];
    if (freq === 5) watch.push("การสูบภายใน 30 นาทีหลังตื่นนอนเป็นสัญญาณสำคัญของการเสพติดนิโคตินระดับสูง");
    if (nic >= 2) watch.push("ซอลต์นิโคตินดูดซึมเร็วและเข้มข้น ทำให้ได้รับนิโคตินมากกว่าที่รู้สึก");
    if (age < 18) watch.push("ในวัยรุ่น สมองยังพัฒนาไม่เต็มที่ นิโคตินจึงส่งผลต่อความจำและสมาธิมากกว่าผู้ใหญ่");
    else if (age <= 25) watch.push("สมองยังพัฒนาจนถึงอายุราว 25 ปี การหยุดตอนนี้ช่วยลดผลกระทบระยะยาวได้มาก");
    if (dual) watch.push("การใช้ทั้งบุหรี่มวนและบุหรี่ไฟฟ้าทำให้ได้รับสารพิษจากทั้งสองทาง");
    if (pods > 3) watch.push(`ใช้ ${pods} พอดต่อสัปดาห์ถือว่าสูง ลองตั้งเป้าลดลงครึ่งหนึ่งในสัปดาห์แรก`);
    sym.forEach((id) => D.symptomAdvice[id] && watch.push(D.symptomAdvice[id]));
    if (!watch.length) watch.push("ยังไม่พบจุดที่น่ากังวลเป็นพิเศษ แต่การหยุดตอนนี้จะง่ายกว่าในอนาคตมาก");

    return { date: Date.now(), score, level, pct, sym, red, watch };
  }
  function renderAssessResult(r, watch) {
    const lv = LEVELS[r.level];
    const redTxt = r.red.map((id) => D.redflags.find((x) => x.id === id)?.t).filter(Boolean);
    $("#assessResult").innerHTML = `
      <div class="card" data-anno="[03] แถบแสดงผลประเมิน">
        <span class="ai-label">🤖 ผลวิเคราะห์จาก AI</span>
        <h2 style="margin-top:8px">ระดับของคุณ: <span class="level-badge lv-${r.level}">${lv.name}</span></h2>
        <div class="meter" role="img" aria-label="คะแนนความเสี่ยง ${r.pct}%"><span class="meter-pin" style="left:0%"></span></div>
        <div class="meter-labels"><span>ต่ำ</span><span>ปานกลาง</span><span>สูง</span><span>สูงมาก</span></div>
        <p>${lv.desc}</p>
        <h3>จุดที่ควรระวังเบื้องต้น</h3>
        <ul class="ticks warn">${watch.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>
      </div>
      ${redTxt.length ? `<div class="alert alert-danger"><strong>⚠️ ควรพบแพทย์โดยเร็ว</strong><br>คุณระบุว่ามีอาการ: ${esc(redTxt.join(", "))} ซึ่งอาจเป็นสัญญาณของภาวะปอดหรือหัวใจที่ต้องได้รับการตรวจ หากอาการรุนแรงโทร <a href="tel:1669"><b>1669</b></a> ทันที</div>` : ""}
      <div class="card" data-anno="[04] คำแนะนำเบื้องต้นจาก AI">
        <span class="ai-label">🤖 คำแนะนำเบื้องต้น</span>
        <h3 style="margin-top:6px">สังเกตอาการเหล่านี้ — ถ้ามี ควรพบแพทย์</h3>
        <ul class="ticks warn">
          <li>หายใจหอบเหนื่อยแม้นั่งพัก หรือเจ็บแน่นหน้าอก</li>
          <li>ไอเป็นเลือด หรือไอเรื้อรังเกิน 3 สัปดาห์</li>
          <li>มีไข้ร่วมกับหายใจลำบาก คลื่นไส้ อาเจียน</li>
          <li>ใจสั่นรุนแรง หน้ามืด หรือเป็นลม</li>
        </ul>
        <h3>ขั้นต่อไปที่แนะนำ</h3>
        <div class="row-gap wrap">
          <a class="btn btn-primary" href="#/planner">🧭 สร้างแผนเลิกด้วย AI</a>
          <a class="btn btn-ghost" href="#/help">🏥 สถานพยาบาล / สายด่วน</a>
          <button class="btn btn-ghost" type="button" data-open-craving>🫁 ฝึกหายใจ</button>
        </div>
        <p class="muted small" style="margin-top:14px">ผลนี้เป็นการประเมินเบื้องต้นเพื่อการให้ความรู้ ไม่ใช่การวินิจฉัยทางการแพทย์ · บันทึกไว้ในประวัติของคุณแล้ว</p>
      </div>`;
    setTimeout(() => { const pin = $(".meter-pin"); if (pin) pin.style.left = r.pct + "%"; }, 60);
  }
  $("#assessForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const r = assess(fd);
    $("#assessResult").innerHTML = `<div class="card empty-state"><span class="big-ico">🤖</span><p class="typing">AI กำลังวิเคราะห์คำตอบของคุณ</p></div>`;
    if (innerWidth < 900) $("#assessResult").scrollIntoView({ behavior: "smooth" });
    await sleep(reduceMotion ? 0 : 900);
    renderAssessResult(r, r.watch);
    const p = profile();
    p.assessments.unshift({ date: r.date, score: r.score, level: r.level, pct: r.pct, sym: r.sym, red: r.red });
    p.assessments = p.assessments.slice(0, 50);
    save();
  });

  /* =========================================================
     4. PLANNER  +  plan generation engine
     ========================================================= */
  $("#motivationList").innerHTML = D.motivations.map((m, i) => `<label class="chip"><input type="checkbox" name="mot" value="${m.id}" ${i === 1 ? "checked" : ""}><span>${m.t}</span></label>`).join("");
  $("#triggerList").innerHTML = D.triggers.map((t) => `<label class="chip"><input type="checkbox" name="trg" value="${t.id}"><span>${t.t}</span></label>`).join("");
  const pf = $("#plannerForm");
  pf.quitDate.value = addDays(today(), 7);
  pf.quitDate.min = today();
  $$("input[name=goal]", pf).forEach((r) => r.addEventListener("change", () => { $(".quit-only", pf).hidden = pf.goal.value !== "quit"; }));
  renderers.planner = () => {
    const plan = profile().plan;
    if (plan) {
      const i = plan.input;
      pf.baseline.value = i.baseline; pf.dailySpend.value = i.dailySpend;
    }
  };

  const GOAL_TXT = { reduce: "ลดปริมาณทีละขั้นจนเลิกได้", quit: "เลิกเด็ดขาดตามวันที่กำหนด" };
  const INT_TXT = { gentle: "ค่อยเป็นค่อยไป", standard: "มาตรฐาน", intense: "เข้มข้น" };
  function phaseOf(d, zeroIdx, N) {
    if (zeroIdx === null || d < zeroIdx) return d < 2 ? "prep" : "reduce";
    if (d === zeroIdx) return "quitday";
    if (d <= zeroIdx + 3) return "withdrawal";
    return d >= N - Math.max(3, Math.round(N * 0.2)) ? "maintain" : "build";
  }
  function buildDays(inp, start, N, offset = 0) {
    const base = inp.baseline;
    const curve = { gentle: 1.6, standard: 1, intense: 0.6 }[inp.intensity];
    const mots = inp.motivations.length ? inp.motivations : ["lungs"];
    const trgs = inp.triggers.length ? inp.triggers : ["bored"];
    let zeroIdx;
    if (inp.goal === "quit") zeroIdx = clamp(diffDays(start, inp.quitDate), 0, N - 1);
    else zeroIdx = clamp(Math.round(N * ({ gentle: 0.8, standard: 0.7, intense: 0.55 }[inp.intensity])), 1, N - 1);
    const days = [];
    for (let d = 0; d < N; d++) {
      let target;
      if (d >= zeroIdx) target = 0;
      else if (inp.goal === "quit") target = Math.max(1, Math.round(base * (1 - 0.5 * ((d + 1) / (zeroIdx + 1)))));
      else target = Math.max(1, Math.round(base * (1 - Math.pow((d + 1) / (zeroIdx + 1), curve))));
      const phase = phaseOf(d, zeroIdx, N);
      const k = d + offset;
      const trg = pick(trgs, k);
      days.push({
        date: addDays(start, d), target, phase,
        task: pick(D.phaseTasks[phase], k),
        trigger: trg, tip: pick(D.triggerTips[trg], Math.floor(k / trgs.length)),
        sub: pick(D.substitutes, k * 5 + 3), sub2: pick(D.substitutes, k * 7 + 1),
        craving: pick(D.cravingTips, k), mot: pick(mots, k)
      });
    }
    return days;
  }
  function planFocus(inp) {
    const t = inp.triggers.map((id) => D.triggers.find((x) => x.id === id)?.t.replace(/^\S+\s/, "")).filter(Boolean);
    const m = inp.motivations.map((id) => D.motivations.find((x) => x.id === id)?.t.replace(/^\S+\s/, "")).filter(Boolean);
    return `เน้นรับมือสิ่งกระตุ้น${t.length ? "จาก " + t.join(", ") : "ในชีวิตประจำวัน"} · ใช้แรงจูงใจเรื่อง${m.length ? m.join(", ") : "สุขภาพ"} · ลดแบบ${INT_TXT[inp.intensity]}`;
  }
  pf.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(pf);
    const inp = {
      goal: fd.get("goal"), baseline: clamp(+fd.get("baseline") || 10, 1, 200), dailySpend: Math.max(0, +fd.get("dailySpend") || 0),
      quitDate: fd.get("quitDate") || addDays(today(), 7), intensity: fd.get("intensity"), days: +fd.get("days"),
      motivations: fd.getAll("mot"), triggers: fd.getAll("trg")
    };
    const err = $("#plannerError");
    if (inp.goal === "quit") {
      const gap = diffDays(today(), inp.quitDate);
      if (gap < 0) { err.textContent = "วันเลิกต้องไม่อยู่ในอดีต"; return; }
      if (gap >= inp.days) { err.textContent = `วันเลิกต้องอยู่ภายในระยะเวลาแผน ${inp.days} วัน`; return; }
    }
    err.textContent = "";
    const p = profile();
    if (p.plan && !confirm("คุณมีแผนอยู่แล้ว ต้องการให้ AI สร้างแผนใหม่แทนแผนเดิมหรือไม่?")) return;
    const btn = $("button[type=submit]", pf);
    btn.disabled = true; btn.innerHTML = '<span class="typing">AI กำลังจัดตาราง</span>';
    await sleep(reduceMotion ? 0 : 1100);
    p.plan = { created: Date.now(), start: today(), input: inp, days: buildDays(inp, today(), inp.days), checkins: {}, focus: planFocus(inp), adjustments: [] };
    save();
    btn.disabled = false; btn.textContent = "🤖 ให้ AI สร้างแผน";
    selDay = null; selWeek = null;
    location.hash = "#/plan";
    toast("✨ สร้างแผนเรียบร้อย");
  });

  /* =========================================================
     5. PLAN VIEW
     ========================================================= */
  let selDay = null, selWeek = null;
  const todayIndex = (plan) => diffDays(plan.start, today());
  function planStats(plan) {
    const ti = todayIndex(plan);
    const doneDays = plan.days.filter((d) => plan.checkins[d.date] === "done");
    const base = plan.input.baseline;
    const money = doneDays.reduce((s, d) => s + plan.input.dailySpend * (1 - d.target / base), 0);
    return {
      ti, done: doneDays.length, slip: plan.days.filter((d) => plan.checkins[d.date] === "slip").length,
      free: doneDays.filter((d) => d.target === 0).length, money,
      pct: Math.round((clamp(ti + 1, 0, plan.days.length) / plan.days.length) * 100)
    };
  }
  function lineChart(plan, ti) {
    const W = 600, H = 120, P = 8, N = plan.days.length, max = Math.max(...plan.days.map((d) => d.target), 1);
    const x = (i) => P + (i / Math.max(1, N - 1)) * (W - 2 * P), y = (v) => H - P - (v / max) * (H - 2 * P);
    const pts = plan.days.map((d, i) => `${x(i).toFixed(1)},${y(d.target).toFixed(1)}`).join(" ");
    const tx = ti >= 0 && ti < N ? `<line x1="${x(ti)}" x2="${x(ti)}" y1="0" y2="${H}" stroke="var(--amber)" stroke-dasharray="4 4"/><circle cx="${x(ti)}" cy="${y(plan.days[ti].target)}" r="5" fill="var(--amber)"/>` : "";
    return `<svg class="chart-line" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="กราฟเป้าหมายจำนวนครั้งต่อวัน">
      <defs><linearGradient id="lcg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#2dd4bf" stop-opacity=".45"/><stop offset="1" stop-color="#2dd4bf" stop-opacity="0"/></linearGradient></defs>
      <polygon points="${P},${H - P} ${pts} ${W - P},${H - P}" fill="url(#lcg)"/>
      <polyline points="${pts}" fill="none" stroke="#2dd4bf" stroke-width="3" vector-effect="non-scaling-stroke"/>${tx}</svg>`;
  }
  renderers.plan = () => {
    const p = profile(), plan = p.plan;
    const st = planStats(plan), N = plan.days.length;
    if (selDay === null) selDay = clamp(st.ti, 0, N - 1);
    if (selWeek === null) selWeek = Math.floor(selDay / 7);
    const weeks = Math.ceil(N / 7);
    const d = plan.days[selDay];
    const isToday = selDay === st.ti, isFuture = selDay > st.ti;
    const status = plan.checkins[d.date];
    const inp = plan.input;
    const motLine = D.motivationLines[d.mot] || "";
    const trgName = D.triggers.find((t) => t.id === d.trigger)?.t || "";
    const phaseName = { prep: "เตรียมตัว", reduce: "ช่วงลดปริมาณ", quitday: "วันเลิก!", withdrawal: "ช่วงรับมืออาการถอน", build: "สร้างนิสัยใหม่", maintain: "รักษาความสำเร็จ" }[d.phase];
    const lastAdj = plan.adjustments[plan.adjustments.length - 1];

    $("#planRoot").innerHTML = `
      <div class="plan-summary">
        <div class="card" data-anno="[01] สรุปแผนที่ AI จัดให้">
          <span class="ai-label">🤖 แผนที่ AI จัดให้คุณ</span>
          <h1 class="page-title" style="margin:6px 0">${GOAL_TXT[inp.goal]} ใน ${N} วัน</h1>
          <p class="muted" style="margin:0">${esc(plan.focus)}</p>
          ${inp.goal === "quit" ? `<p style="margin:8px 0 0">🎯 วันเลิกเด็ดขาด: <b>${thDate(inp.quitDate, { weekday: "long", day: "numeric", month: "long" })}</b></p>` : ""}
          <div class="kpis">
            <div class="kpi"><b>${clamp(st.ti + 1, 0, N)}/${N}</b><span>วันที่ของแผน</span></div>
            <div class="kpi"><b>${st.done}</b><span>วันที่ทำได้ตามเป้า</span></div>
            <div class="kpi"><b>${baht(st.money)}</b><span>เงินที่ประหยัดได้</span></div>
          </div>
          <div class="progress" aria-label="ความคืบหน้า ${st.pct}%"><i style="width:${st.pct}%"></i></div>
          ${lastAdj ? `<p class="small muted" style="margin:0">🔄 ปรับแผนล่าสุด: ${esc(lastAdj.note)}</p>` : ""}
        </div>
        <div class="card">
          <h3 style="margin-top:0">เป้าหมายจำนวนครั้งต่อวัน</h3>
          ${lineChart(plan, st.ti)}
          <p class="small muted">เริ่มที่ ${inp.baseline} ครั้ง/วัน → 0 · เส้นประสีส้มคือวันนี้</p>
          <div class="row-gap wrap"><a class="btn btn-ghost btn-sm" href="#/planner">✏️ สร้างแผนใหม่</a><a class="btn btn-ghost btn-sm" href="#/profile">📈 ความคืบหน้าของฉัน</a></div>
        </div>
      </div>

      <div class="week-tabs" role="tablist" data-anno="[02] ตารางรายสัปดาห์ / รายวัน">
        ${Array.from({ length: weeks }, (_, w) => `<button type="button" role="tab" data-week="${w}" class="${w === selWeek ? "active" : ""}">สัปดาห์ ${w + 1}</button>`).join("")}
      </div>
      <div class="plan-body">
        <div class="day-list">
          ${plan.days.slice(selWeek * 7, selWeek * 7 + 7).map((x, j) => {
            const i = selWeek * 7 + j, s = plan.checkins[x.date];
            return `<button type="button" class="day-btn ${i === selDay ? "active" : ""} ${i === st.ti ? "today" : ""}" data-day="${i}">
              <span class="d-no">วัน ${i + 1}<small>${thDate(x.date, { day: "numeric", month: "short" })}</small></span>
              <span><span class="d-target">${x.target === 0 ? "🚭 ปลอดนิโคติน" : "≤ " + x.target + " ครั้ง"}</span><small>${i === st.ti ? "📍 วันนี้ · " : ""}${esc(x.task.slice(0, 34))}…</small></span>
              <span class="status-dot ${s || ""}">${s === "done" ? "✓" : s === "slip" ? "!" : ""}</span>
            </button>`;
          }).join("")}
        </div>
        <div class="card day-detail" data-anno="[03] รายละเอียดประจำวัน">
          <div class="row-gap wrap" style="justify-content:space-between">
            <div><span class="ai-label">${phaseName}</span><h2>วันที่ ${selDay + 1} · ${thDate(d.date, { weekday: "long", day: "numeric", month: "long" })}</h2></div>
            <div style="text-align:right"><div class="target-big">${d.target === 0 ? "0" : "≤" + d.target}</div><small class="muted">ครั้ง/วัน</small></div>
          </div>
          <div class="detail-grid">
            <div class="detail-box"><h4>✅ สิ่งที่ควรทำวันนี้</h4><p>${esc(d.task)}</p></div>
            <div class="detail-box"><h4>🎯 รับมือสิ่งกระตุ้น: ${esc(trgName)}</h4><p>${esc(d.tip)}</p></div>
            <div class="detail-box"><h4>🔁 กิจกรรมทดแทน</h4><p>${esc(d.sub)} หรือ ${esc(d.sub2)}</p></div>
            <div class="detail-box"><h4>🫁 เมื่อเกิดอาการอยาก</h4><p>${esc(d.craving)}</p></div>
          </div>
          ${motLine ? `<p class="alert alert-info" style="margin:0 0 16px">💡 ${esc(motLine)}${d.mot === "money" && inp.dailySpend ? ` วันนี้ประหยัดได้ราว ${baht(inp.dailySpend * (1 - d.target / inp.baseline))}` : ""}</p>` : ""}
          <div data-anno="[04] ปุ่มเช็กอินความสำเร็จ / ปรับแผน">
            ${isFuture ? `<p class="muted">🔒 เช็กอินได้เมื่อถึงวันนั้น</p>` : `
              <p style="margin:0 0 10px">${status === "done" ? "🎉 คุณทำได้ตามเป้าแล้ว!" : status === "slip" ? "วันนี้สะดุดไปบ้าง ไม่เป็นไร — ให้ AI ปรับแผนให้ได้" : isToday ? "วันนี้ทำได้ตามเป้าไหม?" : "ย้อนบันทึกวันนี้"}</p>
              <div class="row-gap wrap">
                <button class="btn ${status === "done" ? "btn-accent" : "btn-primary"}" type="button" data-checkin="done">✅ ทำได้ตามเป้า</button>
                <button class="btn btn-ghost" type="button" data-checkin="slip">⚠️ วันนี้สะดุด</button>
                <button class="btn btn-ghost" type="button" id="adjustPlan">🤖 ให้ AI ปรับแผน</button>
              </div>`}
          </div>
        </div>
      </div>

      <div class="card breath-card" data-anno="[05] การ์ดความรู้ / แบบฝึกหายใจ">
        <div class="mini-orb" aria-hidden="true"></div>
        <div style="flex:1"><h3 style="margin:0">แบบฝึกหายใจ Box Breathing (1 นาที)</h3>
          <p class="muted" style="margin:4px 0 0">หายใจเข้า 4 วินาที → กลั้น 4 → ผ่อนออก 4 → กลั้น 4 ทำซ้ำ 4 รอบ ช่วยลดความอยากและความเครียดได้ทันที</p></div>
        <button class="btn btn-accent" type="button" data-open-craving>เริ่มฝึก</button>
      </div>
      <div class="knowledge-row">
        <div class="card"><h4>⏱️ อาการอยากอยู่ไม่นาน</h4><p>ความอยากแต่ละครั้งพุ่งสูงสุดแล้วลดลงใน 2–3 นาที ยิ่งผ่านได้บ่อย ยิ่งมาน้อยลง</p></div>
        <div class="card"><h4>💧 ดื่มน้ำช่วยได้จริง</h4><p>การดื่มน้ำเย็นช้า ๆ ทำให้มือและปากมีอะไรทำ และช่วยลดอาการปากแห้งช่วงเลิก</p></div>
        <div class="card"><h4>🧠 สมองฟื้นตัวได้</h4><p>ตัวรับนิโคตินในสมองค่อย ๆ ลดลงหลังหยุด อาการถอนส่วนใหญ่ดีขึ้นใน 2–4 สัปดาห์</p></div>
      </div>`;
  };
  $("#planRoot").addEventListener("click", (e) => {
    const plan = profile().plan; if (!plan) return;
    const w = e.target.closest("[data-week]");
    if (w) { selWeek = +w.dataset.week; selDay = clamp(selWeek * 7, 0, plan.days.length - 1); return renderers.plan(); }
    const d = e.target.closest("[data-day]");
    if (d) { selDay = +d.dataset.day; renderers.plan(); if (innerWidth < 860) $(".day-detail").scrollIntoView({ behavior: "smooth" }); return; }
    const c = e.target.closest("[data-checkin]");
    if (c) {
      const day = plan.days[selDay];
      plan.checkins[day.date] = c.dataset.checkin;
      save(); renderers.plan();
      toast(c.dataset.checkin === "done" ? "🎉 เยี่ยมมาก! บันทึกความสำเร็จแล้ว" : "บันทึกแล้ว — ลองกด \"ให้ AI ปรับแผน\"");
      return;
    }
    if (e.target.closest("#adjustPlan")) adjustPlan();
  });
  async function adjustPlan() {
    const p = profile(), plan = p.plan;
    const ti = clamp(todayIndex(plan), 0, plan.days.length - 1);
    const lastAdjDate = plan.adjustments.length ? plan.adjustments[plan.adjustments.length - 1].date : "";
    const slips = plan.days.filter((d) => plan.checkins[d.date] === "slip" && d.date > lastAdjDate && d.date <= today()).length;
    if (!slips) { toast("👍 ยังไม่พบวันที่สะดุด แผนเดิมไปได้ดีแล้ว"); return; }
    const btn = $("#adjustPlan");
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="typing">AI กำลังปรับแผน</span>'; }
    await sleep(reduceMotion ? 0 : 900);
    const old = plan.input;
    const gentler = { intense: "standard", standard: "gentle", gentle: "gentle" }[old.intensity];
    const extra = Math.min(7, slips * 2);
    const keepCount = ti + (plan.checkins[plan.days[ti].date] ? 1 : 0); // keep past days (and today if already checked)
    const startNew = plan.days[keepCount]?.date || addDays(plan.days[plan.days.length - 1].date, 1);
    const remaining = Math.max(7, plan.days.length - keepCount + extra);
    const curTarget = plan.days[Math.min(keepCount, plan.days.length - 1)].target;
    // ให้เป้าหมายผ่อนลงเล็กน้อย (ไม่ลดเร็วเกินไป) แต่ไม่เกินจำนวนเดิมก่อนเริ่มแผน
    const prevTarget = plan.days[Math.max(0, keepCount - 1)].target;
    const newBase = curTarget > 0 ? Math.min(old.baseline, Math.max(prevTarget, curTarget + 1)) : Math.max(2, Math.round(old.baseline * 0.25));
    // ถ้าเลิกได้แล้ว (เป้าหมาย 0) ให้คงไว้ที่ 0 แล้วเริ่มช่วงรับมืออาการถอนใหม่ · ถ้าเป็นแผนเลิกตามวัน เลื่อนวันเลิกออกไปเล็กน้อย
    let goal = old.goal, quitDate = old.quitDate;
    if (curTarget === 0) { goal = "quit"; quitDate = startNew; }
    else if (old.goal === "quit") quitDate = addDays(startNew, clamp(diffDays(startNew, old.quitDate) + Math.min(extra, 3), 0, remaining - 1));
    const inp = { ...old, intensity: gentler, baseline: newBase, goal, quitDate };
    const newDays = buildDays(inp, startNew, remaining, keepCount);
    plan.days = plan.days.slice(0, keepCount).concat(newDays);
    plan.input = { ...old, intensity: gentler, quitDate: old.goal === "quit" ? quitDate : old.quitDate, days: plan.days.length };
    const note = `${thDate(today())} — พบวันที่สะดุด ${slips} วัน จึงขยายแผน +${extra} วัน ปรับเป็นแบบ "${INT_TXT[gentler]}" และเริ่มนับใหม่จาก ≤${newBase} ครั้ง/วัน`;
    plan.adjustments.push({ date: today(), note });
    save(); selDay = null; selWeek = null; renderers.plan();
    toast("🔄 AI ปรับแผนให้เหมาะกับคุณแล้ว");
  }

  /* =========================================================
     7. HUB (PR & Media Kit) + calculator
     ========================================================= */
  let hubCat = "all";
  renderers.hub = (params) => {
    hubCat = params?.get("cat") || hubCat;
    if (!D.categories.some((c) => c.id === hubCat)) hubCat = "all";
    $("#hubFilters").innerHTML = D.categories.map((c) => `<button type="button" role="tab" aria-selected="${c.id === hubCat}" class="${c.id === hubCat ? "active" : ""}" data-cat="${c.id}">${esc(c.name)}</button>`).join("");
    const list = D.media.filter((m) => hubCat === "all" || m.cat === hubCat).sort((a, b) => b.date.localeCompare(a.date));
    $("#mediaGrid").innerHTML = list.map((m) => `
      <article class="media-card" id="media-${m.id}">
        <div class="cover">${posterSVG(m)}</div>
        <div class="body">
          <div class="meta"><span class="cat">${esc(catName(m.cat))}</span><time datetime="${m.date}">${thDate(m.date)}</time></div>
          <h3>${esc(m.title)}</h3><p>${esc(m.desc)}</p>
          <div class="actions">
            <button class="btn btn-primary btn-sm" type="button" data-dl="${m.id}">⬇️ ภาพ HD</button>
            <button class="btn btn-ghost btn-sm" type="button" data-copy="${m.id}">📋 คัดลอกโพสต์</button>
            ${m.cat === "video" ? `<button class="btn btn-ghost btn-sm" type="button" data-txt="${m.id}">📄 เอกสาร .txt</button>` : ""}
          </div>
        </div>
      </article>`).join("");
    const item = params?.get("item");
    if (item) setTimeout(() => $("#media-" + item)?.scrollIntoView({ behavior: "smooth", block: "center" }), 80);
    if (params?.get("calc")) setTimeout(() => $("#calc").scrollIntoView({ behavior: "smooth" }), 80);
    // calculator defaults
    const plan = profile().plan;
    if (!$("#calcStart").value) $("#calcStart").value = plan ? plan.start : addDays(today(), -7);
    if (plan && !calcTouched) $("#calcSpend").value = plan.input.dailySpend;
    $("#calcStart").max = today();
    calc();
  };
  let calcTouched = false;
  $("#hubFilters").addEventListener("click", (e) => {
    const b = e.target.closest("[data-cat]"); if (!b) return;
    history.replaceState(null, "", "#/hub?cat=" + b.dataset.cat);
    hubCat = b.dataset.cat; renderers.hub(new URLSearchParams("cat=" + hubCat));
  });
  $("#mediaGrid").addEventListener("click", (e) => {
    const get = (attr) => D.media.find((m) => m.id === e.target.closest(`[${attr}]`)?.getAttribute(attr));
    let m;
    if ((m = get("data-dl"))) downloadPoster(m);
    else if ((m = get("data-copy"))) copyText(m.pr);
    else if ((m = get("data-txt"))) { downloadBlob(new Blob(["﻿" + m.title + "\n\n" + m.pr + "\n\n— NOVAI สื่อประชาสัมพันธ์บุหรี่ไฟฟ้าด้วย AI"], { type: "text/plain;charset=utf-8" }), `NOVAI-${m.id}.txt`); toast("⬇️ ดาวน์โหลดเอกสารแล้ว"); }
  });
  function calc() {
    const spend = Math.max(0, +$("#calcSpend").value || 0);
    const start = $("#calcStart").value || today();
    const days = Math.max(0, diffDays(start, today()));
    $("#calcOut").innerHTML = `
      <div class="kpi"><b>${days.toLocaleString("th-TH")}</b><span>วันปลอดบุหรี่ไฟฟ้าสะสม</span></div>
      <div class="kpi"><b>${baht(days * spend)}</b><span>เงินที่เก็บได้แล้ว</span></div>
      <div class="kpi"><b>${baht(spend * 30)}</b><span>ประหยัดได้ต่อเดือน</span></div>
      <div class="kpi"><b>${baht(spend * 365)}</b><span>ประหยัดได้ต่อปี</span></div>`;
  }
  $("#calcSpend").addEventListener("input", () => { calcTouched = true; calc(); });
  $("#calcStart").addEventListener("input", calc);

  /* =========================================================
     8. PROFILE
     ========================================================= */
  const MOODS = [["😄", "ดีมาก"], ["🙂", "ดี"], ["😐", "เฉย ๆ"], ["😣", "เครียด"], ["😫", "อยากสูบมาก"]];
  renderers.profile = () => {
    const p = profile(), s = S.session, plan = p.plan;
    const st = plan ? planStats(plan) : { done: 0, free: 0, money: 0 };
    const startDate = plan ? plan.start : p.created;
    const lastA = p.assessments.slice(0, 10).reverse();
    $("#profileRoot").innerHTML = `
      <div class="profile-head">
        <span class="avatar">${s ? (s.anon ? "🕶" : esc(s.name.charAt(0).toUpperCase())) : "?"}</span>
        <div style="flex:1"><h1 data-anno="[01] หัวข้อหน้า">ความคืบหน้าของฉัน</h1>
          <p class="muted" style="margin:0" data-anno="[02] ชื่อผู้ใช้ / วันที่เริ่ม"><b style="color:var(--text)">${esc(p.name)}</b> · ${s ? (s.anon ? "โหมดไม่ระบุตัวตน" : "บัญชีในอุปกรณ์นี้") : "ยังไม่ได้เข้าสู่ระบบ"} · เริ่มติดตาม ${thDate(startDate, { day: "numeric", month: "long", year: "numeric" })}
          · สถานะ: ${plan ? (st.ti >= plan.days.length ? "จบแผนแล้ว 🏁" : `อยู่ในแผนวันที่ ${clamp(st.ti + 1, 1, plan.days.length)}/${plan.days.length}`) : "ยังไม่มีแผน"}</p></div>
        ${s ? "" : '<a class="btn btn-primary" href="#/login">เข้าสู่ระบบเพื่อบันทึกในชื่อของคุณ</a>'}
        ${plan ? '<a class="btn btn-accent" href="#/plan">ไปที่แผนวันนี้ →</a>' : '<a class="btn btn-accent" href="#/planner">สร้างแผนด้วย AI →</a>'}
      </div>
      <div class="stat-cards" data-anno="[03] การ์ดสถิติความคืบหน้า">
        <div class="stat"><div class="num">${st.free}</div><div class="lbl">วันที่งดได้</div><p>วันปลอดนิโคตินที่เช็กอินสำเร็จ</p></div>
        <div class="stat"><div class="num">${st.done}</div><div class="lbl">วันที่ทำได้ตามเป้า</div><p>รวมวันลดปริมาณตามแผน</p></div>
        <div class="stat"><div class="num">${baht(st.money)}</div><div class="lbl">เงินที่เก็บได้</div><p>คำนวณจากค่าใช้จ่ายที่ลดลง</p></div>
        <div class="stat"><div class="num">${p.cravingsBeaten}</div><div class="lbl">ผ่านช่วงอยากสำเร็จ</div><p>จากโหมดรับมืออาการอยาก</p></div>
      </div>
      <div class="history" data-anno="[04] ประวัติการประเมินและบันทึกย้อนหลัง">
        <div class="card">
          <h2>🩺 ประวัติการประเมิน</h2>
          ${lastA.length ? `<div class="bars" aria-label="กราฟคะแนนความเสี่ยงย้อนหลัง">${lastA.map((a) => `<i style="height:${a.pct}%" title="${thDateTime(a.date)}: ${a.pct}%"></i>`).join("")}</div><p class="small muted">คะแนนความเสี่ยง 10 ครั้งล่าสุด (ยิ่งต่ำยิ่งดี)</p>` : ""}
          <ul class="log-list">${p.assessments.length ? p.assessments.map((a) => `<li><span><span class="level-badge lv-${a.level}" style="font-size:.8rem;padding:3px 10px">${LEVELS[a.level].name}</span> ${a.red.length ? "⚠️" : ""}</span><span class="when">${thDateTime(a.date)}</span></li>`).join("") : '<li class="muted">ยังไม่มีประวัติ — <a href="#/assess">ทำแบบประเมิน</a></li>'}</ul>
        </div>
        <div class="card">
          <h2>📝 บันทึกอารมณ์และอาการ</h2>
          <form id="moodForm">
            <div class="mood-pick" role="radiogroup" aria-label="อารมณ์วันนี้">${MOODS.map(([e, t], i) => `<label title="${t}"><input type="radio" name="mood" value="${i}" ${i === 1 ? "checked" : ""}><span>${e}</span></label>`).join("")}</div>
            <div class="row-gap"><input type="text" name="note" maxlength="200" placeholder="อาการหรือความรู้สึกวันนี้ เช่น ไอน้อยลง นอนหลับดีขึ้น"><button class="btn btn-primary btn-sm" type="submit">บันทึก</button></div>
          </form>
          <ul class="log-list" style="margin-top:10px">${p.moods.length ? p.moods.map((m) => `<li><span>${MOODS[m.mood][0]} ${esc(m.note || MOODS[m.mood][1])}</span><span class="when">${thDateTime(m.date)}</span></li>`).join("") : '<li class="muted">ยังไม่มีบันทึก</li>'}</ul>
          ${p.cravingLog.length ? `<h3>🫁 ผ่านช่วงอยากล่าสุด</h3><ul class="log-list">${p.cravingLog.slice(0, 5).map((t) => `<li><span>✅ ผ่านช่วงอยากสำเร็จ</span><span class="when">${thDateTime(t)}</span></li>`).join("")}</ul>` : ""}
        </div>
      </div>`;
    $("#moodForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      p.moods.unshift({ date: Date.now(), mood: +fd.get("mood"), note: String(fd.get("note") || "").trim() });
      p.moods = p.moods.slice(0, 100);
      save(); renderers.profile(); toast("📝 บันทึกแล้ว");
    });
  };

  /* =========================================================
     HELP — contact form
     ========================================================= */
  $("#contactForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const subject = `[NOVAI] ${fd.get("topic")}`;
    const body = `${fd.get("msg")}\n\n— ${fd.get("name") || "ไม่ระบุชื่อ"}`;
    location.href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  });

  /* =========================================================
     9. SETTINGS
     ========================================================= */
  function applySettings() {
    const st = S.settings;
    document.documentElement.dataset.theme = st.theme;
    $$("[data-theme-set]").forEach((b) => b.classList.toggle("active", b.dataset.themeSet === st.theme));
    $$("[data-lang-set]").forEach((b) => b.classList.toggle("active", b.dataset.langSet === st.lang));
    document.documentElement.lang = st.lang;
    const dict = D.i18n[st.lang] || {};
    $$("[data-i18n]").forEach((el) => {
      if (!el.dataset.th) el.dataset.th = el.textContent;
      el.textContent = dict[el.dataset.i18n] || el.dataset.th;
    });
    document.body.classList.toggle("anno", st.anno);
    $("#annoToggle").setAttribute("aria-pressed", String(st.anno));
    $("#annoSwitch").checked = st.anno;
    $("#notifyToggle").checked = st.notify;
    $("#notifyTime").value = st.notifyTime;
  }
  renderers.settings = () => applySettings();
  $$("[data-theme-set]").forEach((b) => b.addEventListener("click", () => { S.settings.theme = b.dataset.themeSet; save(); applySettings(); }));
  $$("[data-lang-set]").forEach((b) => b.addEventListener("click", () => { S.settings.lang = b.dataset.langSet; save(); applySettings(); toast(b.dataset.langSet === "en" ? "Menu language: English" : "ภาษาเมนู: ไทย"); }));
  const setAnno = (on) => { S.settings.anno = on; save(); applySettings(); toast(on ? "ⓘ แสดงคำอธิบายส่วนประกอบ" : "ซ่อนคำอธิบายส่วนประกอบ"); };
  $("#annoToggle").addEventListener("click", () => setAnno(!S.settings.anno));
  $("#annoSwitch").addEventListener("change", (e) => setAnno(e.target.checked));
  $("#notifyTime").addEventListener("change", (e) => { S.settings.notifyTime = e.target.value; save(); });
  $("#notifyToggle").addEventListener("change", async (e) => {
    if (e.target.checked) {
      if (!("Notification" in window)) { toast("เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือน"); e.target.checked = false; return; }
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { toast("ไม่ได้รับอนุญาตให้แจ้งเตือน"); e.target.checked = false; return; }
      toast("🔔 เปิดการแจ้งเตือนรายวันแล้ว");
    }
    S.settings.notify = e.target.checked; save();
  });
  $("#exportData").addEventListener("click", () => {
    const data = { exported: new Date().toISOString(), session: S.session && { name: S.session.name, anon: S.session.anon }, profile: profile(), settings: S.settings };
    downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }), `NOVAI-data-${today()}.json`);
  });
  $("#logoutBtn").addEventListener("click", () => {
    if (!S.session) { toast("ยังไม่ได้เข้าสู่ระบบ"); return; }
    S.session = null; save(); renderUserChip(); toast("ออกจากระบบแล้ว"); location.hash = "#/home";
  });
  $("#deleteData").addEventListener("click", () => {
    if (!confirm("ลบข้อมูลทั้งหมดในอุปกรณ์นี้ (บัญชี ผลประเมิน แผน บันทึก และการตั้งค่า)?\nการกระทำนี้ย้อนกลับไม่ได้")) return;
    localStorage.removeItem(KEY); S = defaults(); applySettings(); renderUserChip();
    toast("🗑️ ลบข้อมูลทั้งหมดแล้ว"); location.hash = "#/home";
  });

  /* daily reminder (fires while the site is open) */
  function checkReminder() {
    const st = S.settings;
    if (!st.notify || !("Notification" in window) || Notification.permission !== "granted") return;
    const now = new Date(), [h, m] = st.notifyTime.split(":").map(Number);
    if (now.getHours() * 60 + now.getMinutes() < h * 60 + m || st.lastNotified === today()) return;
    const plan = profile().plan;
    if (plan && plan.checkins[today()]) return;
    st.lastNotified = today(); save();
    new Notification("NOVAI — เช็กอินวันนี้", { body: plan ? "วันนี้ทำได้ตามเป้าไหม? เข้ามาบันทึกความสำเร็จกัน 💪" : "เริ่มต้นวางแผนเลิกบุหรี่ไฟฟ้ากับ AI วันนี้", icon: "assets/logo.svg" });
  }

  /* =========================================================
     6. CRAVING & BREATHING MODE
     ========================================================= */
  const PATTERNS = {
    box: [["หายใจเข้า", 4, 1], ["กลั้น", 4, 1], ["ผ่อนออก", 4, 0.6], ["กลั้น", 4, 0.6]],
    478: [["หายใจเข้า", 4, 1], ["กลั้น", 7, 1], ["ผ่อนออก", 8, 0.6]]
  };
  const CHEERS = [
    "ทุกครั้งที่คุณผ่านช่วงอยากได้ สมองจะเรียนรู้ว่ามันไม่จำเป็นต้องพึ่งนิโคติน",
    "ความอยากเป็นแค่คลื่น มันขึ้นสูงแล้วก็ลง คุณแค่ต้องโต้คลื่นนี้ไปให้ได้",
    "คุณไม่ได้ \"ขาด\" อะไรไป คุณกำลังได้ปอดและอิสระคืนมา",
    "อีกไม่กี่นาทีความรู้สึกนี้จะเบาลง ตั้งใจหายใจต่อไป",
    "นึกถึงเหตุผลที่คุณเริ่มต้น — มันยังสำคัญอยู่เสมอ",
    "เก่งมาก! การอยู่ตรงนี้แทนการสูบคือชัยชนะแล้ว"
  ];
  const cv = { pattern: "box", running: false, timers: [], left: 180, tick: 0, cheer: 0 };
  function openCraving() {
    $("#craving").hidden = false; document.body.style.overflow = "hidden";
    resetBreath(); $("#cravingExit").focus();
  }
  function closeCraving() {
    stopBreath(); $("#craving").hidden = true; document.body.style.overflow = "";
  }
  function resetBreath() {
    stopBreath(); cv.left = 180;
    $("#cravingTimer").textContent = "03:00";
    $("#breathText").textContent = "พร้อม"; $("#breathCount").textContent = "";
    $("#breathStart").textContent = "▶ เริ่ม";
    const c = $("#breathCircle"); c.style.transitionDuration = "1s"; c.style.transform = "scale(.6)";
  }
  function stopBreath() {
    cv.running = false; cv.timers.forEach(clearTimeout); cv.timers = [];
    clearInterval(cv.tick); clearInterval(cv.cheer);
  }
  function startBreath() {
    if (cv.running) { stopBreath(); $("#breathStart").textContent = "▶ ต่อ"; $("#breathText").textContent = "พัก"; $("#breathCount").textContent = ""; return; }
    cv.running = true; $("#breathStart").textContent = "⏸ หยุดชั่วคราว";
    const fmt = (s) => `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
    cv.tick = setInterval(() => {
      cv.left--; $("#cravingTimer").textContent = fmt(Math.max(0, cv.left));
      if (cv.left <= 0) {
        stopBreath(); $("#breathText").textContent = "ครบ 3 นาที!"; $("#breathCount").textContent = "🎉";
        $("#cheerText").textContent = "คุณทำได้! ถ้าความอยากลดลงแล้ว กดปุ่ม \"ผ่านช่วงอยากได้แล้ว\" เพื่อบันทึกชัยชนะ";
        $("#breathStart").textContent = "↻ อีกรอบ"; cv.left = 180;
      }
    }, 1000);
    cv.cheer = setInterval(() => {
      const el = $("#cheerText"); el.style.opacity = 0;
      setTimeout(() => { el.textContent = pick(CHEERS, Math.floor(Math.random() * CHEERS.length)); el.style.opacity = 1; }, 400);
    }, 12000);
    const steps = PATTERNS[cv.pattern]; let i = 0;
    const circle = $("#breathCircle");
    const run = () => {
      if (!cv.running) return;
      const [label, secs, scale] = steps[i % steps.length];
      $("#breathText").textContent = label;
      circle.style.transitionDuration = secs + "s";
      circle.style.transform = `scale(${scale})`;
      for (let s = 0; s < secs; s++) cv.timers.push(setTimeout(() => cv.running && ($("#breathCount").textContent = secs - s), s * 1000));
      cv.timers.push(setTimeout(() => { i++; run(); }, secs * 1000));
    };
    run();
  }
  $("#breathStart").addEventListener("click", startBreath);
  $("#patternSeg").addEventListener("click", (e) => {
    const b = e.target.closest("[data-pattern]"); if (!b) return;
    cv.pattern = b.dataset.pattern;
    $$("#patternSeg button").forEach((x) => x.classList.toggle("active", x === b));
    resetBreath();
  });
  $("#cravingExit").addEventListener("click", closeCraving);
  $("#cravingWin").addEventListener("click", () => {
    const p = profile(); p.cravingsBeaten++; p.cravingLog.unshift(Date.now()); p.cravingLog = p.cravingLog.slice(0, 100);
    save(); closeCraving(); toast(`💪 สุดยอด! ผ่านช่วงอยากมาแล้ว ${p.cravingsBeaten} ครั้ง`);
    if (location.hash.startsWith("#/profile")) renderers.profile();
  });
  $("#cravingChat").addEventListener("click", () => { closeCraving(); openChat("ตอนนี้อยากสูบมาก"); });
  $("#openCraving").addEventListener("click", openCraving);

  /* =========================================================
     7. AI CHATBOT
     ========================================================= */
  const URGENT = ["เจ็บหน้าอก", "แน่นหน้าอก", "ไอเป็นเลือด", "หายใจไม่ออก", "หายใจไม่ทัน", "หมดสติ", "เป็นลม", "ชัก"];
  function botAnswer(q) {
    const t = q.toLowerCase().replace(/\s+/g, "");
    if (URGENT.some((w) => t.includes(w))) {
      return { a: "⚠️ อาการที่คุณบอกอาจเป็นภาวะฉุกเฉิน กรุณาหยุดใช้บุหรี่ไฟฟ้าทันที และโทร 1669 หรือไปโรงพยาบาลที่ใกล้ที่สุดเดี๋ยวนี้ ไม่ควรรอดูอาการเองครับ", go: [["โทร 1669", "tel:1669"], ["ช่องทางช่วยเหลือ", "#/help"]] };
    }
    let best = null, bestScore = 0;
    for (const item of D.chatKB) {
      const sc = item.k.reduce((s, k) => s + (t.includes(k.toLowerCase().replace(/\s+/g, "")) ? k.length : 0), 0);
      if (sc > bestScore) { bestScore = sc; best = item; }
    }
    if (best) return best;
    return { a: "ขอโทษครับ ผมยังไม่แน่ใจว่าเข้าใจคำถามนี้ 🙏 ลองถามเรื่องเหล่านี้ได้ครับ: อันตรายของบุหรี่ไฟฟ้า สารในน้ำยา วิธีเลิก อาการถอน การรับมือเพื่อนชวน หรือช่องทางขอความช่วยเหลือ\nถ้าต้องการคุยกับผู้เชี่ยวชาญ โทร 1600 ได้ฟรี", go: [["สายด่วน 1600", "tel:1600"]] };
  }
  function addMsg(who, text, extra) {
    const el = document.createElement("div");
    el.className = "msg " + who;
    el.textContent = text;
    if (extra) {
      const acts = document.createElement("div"); acts.className = "msg-actions";
      (extra.go || []).forEach(([label, href]) => {
        const a = document.createElement("a"); a.className = "btn btn-ghost btn-sm"; a.href = href; a.textContent = label;
        if (href.startsWith("#")) a.addEventListener("click", () => innerWidth < 640 && closeChat());
        acts.appendChild(a);
      });
      if (extra.craving) {
        const b = document.createElement("button"); b.type = "button"; b.className = "btn btn-accent btn-sm"; b.textContent = "🫁 เข้าโหมดหายใจ";
        b.addEventListener("click", () => { closeChat(); openCraving(); }); acts.appendChild(b);
      }
      if (acts.children.length) el.appendChild(acts);
    }
    $("#chatBody").appendChild(el);
    $("#chatBody").scrollTop = $("#chatBody").scrollHeight;
    return el;
  }
  async function ask(q) {
    q = q.trim(); if (!q) return;
    addMsg("user", q);
    const typing = addMsg("bot", "กำลังพิมพ์"); typing.classList.add("typing");
    await sleep(reduceMotion ? 100 : 500 + Math.random() * 500);
    typing.remove();
    const r = botAnswer(q);
    addMsg("bot", r.a, r);
  }
  let chatGreeted = false;
  function openChat(prefill) {
    $("#chat").hidden = false; $("#chatFab").hidden = true;
    if (!chatGreeted) {
      chatGreeted = true;
      addMsg("bot", "สวัสดีครับ 👋 ผมคือผู้ช่วย AI ของ NOVAI\nถามเรื่องบุหรี่ไฟฟ้า การเลิก หรืออาการต่าง ๆ ได้เลย\n(ข้อมูลเพื่อการให้ความรู้ ไม่ใช่การวินิจฉัยโรค)");
      $("#chatQuick").innerHTML = D.chatQuick.map((q) => `<button type="button">${esc(q)}</button>`).join("");
    }
    if (prefill) ask(prefill);
    setTimeout(() => $("#chatText").focus(), 50);
  }
  function closeChat() { $("#chat").hidden = true; $("#chatFab").hidden = false; }
  $("#chatFab").addEventListener("click", () => openChat());
  $("#chatClose").addEventListener("click", closeChat);
  $("#chatForm").addEventListener("submit", (e) => { e.preventDefault(); const v = $("#chatText").value; $("#chatText").value = ""; ask(v); });
  $("#chatQuick").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) ask(b.textContent); });

  /* ---------- global delegation ---------- */
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-open-craving]")) openCraving();
    if (e.target.closest("[data-open-chat]")) openChat();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!$("#craving").hidden) closeCraving();
    else if (!$("#chat").hidden) closeChat();
  });
  $("#hamburger").addEventListener("click", () => {
    const open = $("#mainnav").classList.toggle("open");
    $("#hamburger").setAttribute("aria-expanded", String(open));
  });

  /* ---------- boot ---------- */
  applySettings();
  renderUserChip();
  addEventListener("hashchange", route);
  route();
  checkReminder();
  setInterval(checkReminder, 60000);
})();
