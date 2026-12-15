// Salary King front-end. Login + loan requests are served by the Capital Hind backend
// (same Supabase, same customer accounts). /api/* is proxied to Capital Hind by vercel.json.
const GOOGLE_CLIENT_ID = "454113087436-e0mbi7at5i1gj31re2nio77kt8nlq53a.apps.googleusercontent.com"; // same Client ID as GOOGLE_CLIENT_ID in Capital Hind's Vercel env
const API = "/api";
const TOKEN_KEY = "sk_token";
const USER_KEY = "sk_user";

const $ = (id) => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

async function api(path, { method = "GET", body, auth = false } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (auth) { const t = store.get(TOKEN_KEY); if (t) headers.Authorization = "Bearer " + t; }
  const res = await fetch(API + path, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    const err = new Error(data.error || "Something went wrong. Please try again.");
    err.status = res.status; err.code = data.code;
    throw err;
  }
  return data;
}

function setStatus(el, text, kind) { el.textContent = text || ""; el.className = (el.dataset.base || el.className.split(" ")[0]) + (kind ? " " + kind : ""); }

function currentUser() { try { return JSON.parse(store.get(USER_KEY) || "null"); } catch { return null; } }

function initials(u) {
  const n = (u.full_name || u.email || "?").trim();
  const p = n.split(/\s+/);
  return ((p[0][0] || "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
}

function renderLogin() {
  const user = currentUser();
  const status = $("loginStatus");
  status.dataset.base = "login-status";
  document.body.classList.toggle("signed-in", !!user);
  $("logoutBtn").hidden = !user;
  $("googleLogin").style.display = user ? "none" : "flex";
  $("navLogin").hidden = !!user;
  $("navUser").hidden = !user;
  $("welcomeBox").hidden = !user;
  $("needLogin").hidden = !!user;
  $("loanForm").classList.toggle("locked", !user);
  if (user) {
    const name = user.full_name || user.email || "";
    const first = name.split(" ")[0];
    setStatus(status, "Signed in as " + name, "ok");
    $("navAvatar").textContent = initials(user);
    $("navName").textContent = first;
    $("welcomeAvatar").textContent = initials(user);
    $("welcomeName").textContent = "Welcome, " + first;
    $("welcomeEmail").textContent = user.email || "";
    const nameInput = document.querySelector('#loanForm [name="name"]');
    if (nameInput && !nameInput.value) nameInput.value = user.full_name || "";
  } else {
    setStatus(status, "", "");
  }
}

async function onGoogleCredential(resp) {
  const status = $("loginStatus");
  status.dataset.base = "login-status";
  setStatus(status, "Signing you in…", "");
  try {
    const d = await api("/customer/google-login", { method: "POST", body: { credential: resp.credential, source: "salaryking" } });
    if (d.role !== "customer") throw new Error("This Google account is a staff account. Please use a customer Google account.");
    store.set(TOKEN_KEY, d.token);
    store.set(USER_KEY, JSON.stringify(d.user));
    renderLogin();
    $("successBox").hidden = true; $("loanForm").hidden = false;
    setTimeout(() => $("apply").scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  } catch (e) {
    setStatus(status, e.message, e.code === "PENDING_APPROVAL" ? "ok" : "err");
  }
}

function initGoogle() {
  if (!window.google?.accounts?.id) { setTimeout(initGoogle, 300); return; }
  google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: onGoogleCredential });
  google.accounts.id.renderButton($("googleLogin"), { theme: "outline", size: "large", text: "continue_with", shape: "pill", width: 280 });
}

function logout() {
  store.del(TOKEN_KEY); store.del(USER_KEY);
  try { google.accounts.id.disableAutoSelect(); } catch {}
  renderLogin();
}

async function onSubmit(e) {
  e.preventDefault();
  const note = $("formNote");
  note.dataset.base = "form-note";
  if (!store.get(TOKEN_KEY)) {
    setStatus(note, "Please sign in with Google first.", "err");
    location.hash = "#login";
    return;
  }
  const f = new FormData($("loanForm"));
  const phone = String(f.get("mobile") || "").replace(/\D/g, "");
  const amount = Number(String(f.get("amount") || "").replace(/[^\d.]/g, ""));
  const salary = Number(String(f.get("salary") || "").replace(/[^\d.]/g, ""));
  if (!/^[6-9]\d{9}$/.test(phone)) return setStatus(note, "Please enter a valid 10-digit mobile number.", "err");
  if (!amount) return setStatus(note, "Please enter the loan amount.", "err");

  const btn = $("submitBtn"); btn.disabled = true;
  setStatus(note, "Submitting…", "");
  try {
    const d = await api("/customer/apply-loan", {
      method: "POST", auth: true,
      body: {
        full_name: String(f.get("name") || "").trim(),
        phone, loan_amount: amount, monthly_income: salary || null,
        employment_type: f.get("employment"), source: "salaryking",
      },
    });
    $("successMsg").textContent = d.message || "Your request has been submitted. Our team will contact you soon.";
    setStatus(note, "", "");
    $("loanForm").reset();
    $("loanForm").hidden = true;
    $("successBox").hidden = false;
    renderLogin();
  } catch (err) {
    if (err.status === 401) { logout(); setStatus(note, "Your session expired. Please sign in again.", "err"); location.hash = "#login"; }
    else setStatus(note, err.message, "err");
  } finally { btn.disabled = false; }
}

$("year").textContent = new Date().getFullYear();
$("loanForm").addEventListener("submit", onSubmit);
$("logoutBtn").addEventListener("click", logout);
$("navLogout").addEventListener("click", () => { logout(); location.hash = "#home"; window.scrollTo({ top: 0, behavior: "smooth" }); });
$("againBtn").addEventListener("click", () => { $("successBox").hidden = true; $("loanForm").hidden = false; renderLogin(); });
renderLogin();
initGoogle();
