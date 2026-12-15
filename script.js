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
  $("needLogin").hidden = !!user;
  $("dashboard").hidden = !user;
  document.querySelectorAll(".user-only").forEach((el) => (el.hidden = !user));
  document.querySelectorAll(".guest-only").forEach((el) => (el.hidden = !!user));
  $("loanForm").classList.toggle("locked", !user);
  if (user) {
    const name = user.full_name || user.email || "";
    const first = name.split(" ")[0];
    setStatus(status, "Signed in as " + name, "ok");
    $("navAvatar").textContent = initials(user);
    $("navName").textContent = first;
    $("dashAvatar").textContent = initials(user);
    $("dashName").textContent = "Welcome, " + first;
    $("dashEmail").textContent = user.email || "";
    loadApplications();
    const nameInput = document.querySelector('#loanForm [name="name"]');
    if (nameInput && !nameInput.value) nameInput.value = user.full_name || "";
  } else {
    setStatus(status, "", "");
  }
}

// ---------- Dashboard ----------
const APPS_KEY = "sk_apps";
// Backend endpoints that may return the customer's loan requests (first one that works is used).
const APP_ENDPOINTS = ["/customer/loans", "/customer/applications", "/customer/my-loans"];

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const inr = (n) => (n || n === 0) ? "₹" + Number(n).toLocaleString("en-IN") : "—";
const fmtDate = (d) => { const x = new Date(d); return isNaN(x) ? "—" : x.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }); };

function localApps() { try { return JSON.parse(store.get(APPS_KEY) || "[]"); } catch { return []; } }
function saveLocalApp(a) {
  const u = currentUser(); if (!u) return;
  const list = localApps(); list.unshift({ ...a, owner: u.email, created_at: new Date().toISOString(), status: "submitted" });
  store.set(APPS_KEY, JSON.stringify(list.slice(0, 50)));
}

function statusInfo(s) {
  const v = String(s || "submitted").toLowerCase();
  if (/(approve|disburs|sanction)/.test(v)) return ["Approved", "ok"];
  if (/(reject|declin|cancel)/.test(v)) return ["Declined", "err"];
  if (/(review|process|verif|assess|pending)/.test(v)) return ["In review", "wait"];
  return ["Submitted", "new"];
}

function normalizeApp(a) {
  return {
    id: a.id || a.application_id || a.ref || "",
    amount: a.loan_amount ?? a.amount,
    employment: a.employment_type || a.employment || "",
    income: a.monthly_income ?? a.salary,
    status: a.status || a.stage || "submitted",
    created_at: a.created_at || a.createdAt || a.date,
  };
}

async function fetchApps() {
  for (const p of APP_ENDPOINTS) {
    try {
      const d = await api(p, { auth: true });
      const arr = d.loans || d.applications || d.data || (Array.isArray(d) ? d : null);
      if (Array.isArray(arr)) return { list: arr.map(normalizeApp), remote: true };
    } catch (e) { if (e.status === 401) throw e; }
  }
  const u = currentUser();
  return { list: localApps().filter((a) => a.owner === (u && u.email)).map(normalizeApp), remote: false };
}

function renderApps({ list, remote }) {
  const box = $("appList");
  list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  $("stTotal").textContent = list.length;
  $("stReview").textContent = list.filter((a) => ["wait", "new"].includes(statusInfo(a.status)[1])).length;
  $("stApproved").textContent = list.filter((a) => statusInfo(a.status)[1] === "ok").length;
  $("stLast").textContent = list[0] ? fmtDate(list[0].created_at) : "—";
  $("appNote").textContent = remote ? "" : "Showing requests submitted from this device.";
  if (!list.length) { box.innerHTML = '<p class="empty">No applications yet. Tap <b>+ New Application</b> to get started.</p>'; return; }
  box.innerHTML = list.map((a) => {
    const [label, kind] = statusInfo(a.status);
    return `<div class="app-row"><div><strong>${inr(a.amount)}</strong><small>${esc(a.employment) || "Loan request"}${a.income ? " · Salary " + inr(a.income) : ""}</small></div>` +
      `<div class="app-meta"><span class="pill ${kind}">${label}</span><small>${fmtDate(a.created_at)}</small></div></div>`;
  }).join("");
}

async function loadApplications() {
  $("appList").innerHTML = '<p class="empty">Loading…</p>';
  try { renderApps(await fetchApps()); }
  catch (e) { if (e.status === 401) { logout(); location.hash = "#login"; } else $("appList").innerHTML = '<p class="empty">Could not load applications.</p>'; }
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
    window.scrollTo({ top: 0, behavior: "smooth" }); location.hash = "#dashboard";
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
    saveLocalApp({ loan_amount: amount, monthly_income: salary || null, employment_type: f.get("employment") });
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
$("dashLogout").addEventListener("click", () => { logout(); location.hash = "#home"; window.scrollTo({ top: 0 }); });
$("refreshBtn").addEventListener("click", loadApplications);
$("navLogout").addEventListener("click", () => { logout(); location.hash = "#home"; window.scrollTo({ top: 0, behavior: "smooth" }); });
$("againBtn").addEventListener("click", () => { $("successBox").hidden = true; $("loanForm").hidden = false; renderLogin(); });
renderLogin();
initGoogle();
