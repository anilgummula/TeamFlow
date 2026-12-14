import { $, $$, api, avatar, closeSheet, html, icon, onSubmit, openSheet, render, ROLE, stamp, toast } from "./lib.js";
import * as dashboard from "./dashboard.js";
import { openTask } from "./task.js";
import * as pages from "./pages.js";

export const state = { me: null, departments: [], dept: "", search: "", unread: 0 };

const NAV = () => [
  ["dashboard", "Dashboard", "grid"],
  ["approvals", "Approvals", "stamp"],
  ...(state.me.role === "employee" ? [] : [["team", "Team", "users"]]),
  ["settings", "Settings", "gear"],
];

let poll = null;
const root = $("#app");

async function boot() {
  try {
    state.me = await api("/me");
    state.departments = await api("/departments");
  } catch (err) {
    if (err.status === 401) return showLogin();
    render(root, html`<div class="login"><div class="card"><h1>Can't open TeamFlow</h1><p class="muted">${err.message}</p>
      <button class="btn primary" id="retry">Try again</button> <button class="btn" id="signout">Sign out</button></div></div>`);
    $("#retry").onclick = boot;
    $("#signout").onclick = signOut;
    return;
  }
  showShell();
}

function showLogin() {
  clearInterval(poll);
  state.me = null;
  closeSheet();
  render(root, html`<main class="login">
    <form class="card" id="login">
      <div class="brand big"><img src="/favicon.svg" alt="">TeamFlow</div>
      <h1>Welcome back</h1>
      <p class="muted">Sign in with your work email.</p>
      <label>Email<input type="email" name="email" autocomplete="username" required></label>
      <label>Password<input type="password" name="password" autocomplete="current-password" required></label>
      <button class="btn primary block">Sign in</button>
      <p class="muted small">No account or forgot your password? Ask your Managing Director.</p>
    </form></main>`);
  onSubmit($("#login"), async (data) => {
    await api("/auth/sign-in/email", { method: "POST", body: data });
    await boot();
  });
}

async function signOut() {
  try { await api("/auth/sign-out", { method: "POST", body: {} }); } catch (e) { toast(e.message, "error"); return; }
  Object.assign(state, { dept: "", search: "" });
  history.replaceState(null, "", "/");
  showLogin();
}
window.addEventListener("tf-signed-out", () => { if (state.me) { showLogin(); toast("Your session ended. Sign in again.", "error"); } });

export function showShell() {
  const me = state.me;
  const links = NAV().map(([id, label, ic]) => html`<a href="#/${id}" data-nav="${id}">${icon(ic)}<span>${label}</span></a>`);
  render(root, html`
    <header class="topbar">
      <a class="brand" href="#/dashboard"><img src="/favicon.svg" alt=""><span>TeamFlow</span></a>
      ${me.role === "md"
        ? html`<select id="dept" aria-label="Department"><option value="">All departments</option>${state.departments.map((d) => html`<option value="${d.id}">${d.name}</option>`)}</select>`
        : html`<span class="chip">${me.department_name}</span>`}
      <label class="search">${icon("search")}<input id="search" type="search" placeholder="Search tasks by ID or title…" aria-label="Search tasks"><kbd>/</kbd></label>
      <button class="iconbtn" id="bell" aria-label="Notifications">${icon("bell")}<b id="count" hidden></b></button>
      <button class="iconbtn" id="mode" aria-label="Toggle dark mode"></button>
      <a class="iconbtn me" href="#/settings/profile" aria-label="My profile">${avatar(me.id, me.name, me.avatar_version)}</a>
    </header>
    <nav class="sidebar" aria-label="Main">${links}
      <div class="who"><strong>${me.name}</strong><small>${ROLE[me.role]}</small><button class="btn" id="signout">${icon("out")}Sign out</button></div>
    </nav>
    <main id="view"></main>
    <nav class="tabbar" aria-label="Main">${links}</nav>`);

  const dept = $("#dept");
  if (dept) { dept.value = state.dept; dept.onchange = () => { state.dept = dept.value; route(); }; }
  const search = $("#search");
  search.value = state.search;
  search.oninput = () => {
    state.search = search.value;
    if (!location.hash.startsWith("#/dashboard")) location.hash = "#/dashboard";
    else dashboard.applyFilters();
  };
  $("#signout").onclick = signOut;
  const mode = $("#mode");
  const paintMode = () => render(mode, icon(document.documentElement.dataset.mode === "dark" ? "sun" : "moon"));
  mode.onclick = () => { window.appearance.set({ mode: document.documentElement.dataset.mode === "dark" ? "light" : "dark" }); paintMode(); if (location.hash.startsWith("#/settings")) route(); };
  paintMode();
  $("#bell").onclick = showNotifications;
  clearInterval(poll);
  poll = setInterval(() => { if (!document.hidden) refreshCount(); }, 30000);
  refreshCount();
  route();
}
export { signOut };

export async function refreshCount() {
  try {
    const { unread } = await api("/notifications");
    const el = $("#count");
    if (!el) return;
    el.hidden = !unread;
    el.textContent = unread > 9 ? "9+" : unread;
    if (unread > state.unread && location.hash.startsWith("#/dashboard") && !$("#overlay").firstChild) dashboard.reload();
    state.unread = unread;
  } catch { /* the next poll retries */ }
}

async function showNotifications() {
  try {
    const { items } = await api("/notifications");
    openSheet(html`<header class="sheet-head"><h2>Notifications</h2><button class="iconbtn" data-close aria-label="Close">${icon("x")}</button></header>
      <div class="sheet-body">${items.length ? items.map((n) => html`<a class="note ${n.read ? "" : "unread"}" href="${n.link || "#/dashboard"}" data-close>
        <span>${n.body}</span><small>${stamp(n.created_at)}</small></a>`) : html`<p class="empty">You're all caught up.</p>`}</div>`, { kind: "drawer narrow" });
    await api("/notifications/read", { method: "POST" });
    refreshCount();
  } catch (e) { toast(e.message, "error"); }
}

let lastPage = "dashboard";
export async function route() {
  if (!state.me) return;
  const [page = "dashboard", arg] = location.hash.replace(/^#\//, "").split("/");
  const view = $("#view");
  if (page === "task") {
    // a task opens as a drawer over whatever page you were on
    // tasks always open on the dashboard, wherever the link was clicked
    if (!view.querySelector("#list")) {
      await dashboard.show(view);
      lastPage = "dashboard";
      $$("[data-nav]").forEach((a) => a.classList.toggle("active", a.dataset.nav === "dashboard"));
    }
    return openTask(Number(arg), () => { history.replaceState(null, "", `#/${lastPage}`); route(); });
  }
  const name = NAV().some(([id]) => id === page) ? page : "dashboard";
  lastPage = name;
  closeSheet();
  $$("[data-nav]").forEach((a) => a.classList.toggle("active", a.dataset.nav === name));
  try {
    if (name === "dashboard") await dashboard.show(view);
    else await pages[name](view, arg);
  } catch (e) {
    render(view, html`<p class="empty">${e.message}</p>`);
  }
}
window.addEventListener("hashchange", route);
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); $("#search")?.focus(); }
});

boot();
