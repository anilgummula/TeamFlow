// Small shared helpers: safe HTML templating, API calls, formatting.

class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const part = (v) => Array.isArray(v) ? v.map(part).join("") : v instanceof Safe ? v.s : v === null || v === undefined || v === false ? "" : esc(v);
/** Every interpolated value is escaped unless it is itself an html`` result. */
export const html = (strings, ...values) => new Safe(strings.reduce((out, s, i) => out + s + (i < values.length ? part(values[i]) : ""), ""));

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const render = (el, content) => { el.innerHTML = part(content); };

export class ApiError extends Error { constructor(status, message) { super(message); this.status = status; } }

export async function api(path, { method = "GET", body, form } = {}) {
  const headers = { "X-Requested-With": "teamflow" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: form || (body !== undefined ? JSON.stringify(body) : undefined) });
  } catch {
    throw new ApiError(0, "Cannot reach the server. Check your connection.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    let msg = data?.detail || data?.message;
    if (Array.isArray(msg)) msg = msg.map((e) => `${e.loc.at(-1)}: ${e.msg.replace(/^Value error, /, "")}`).join(". ");
    if (res.status === 429) msg = "Too many attempts. Wait a minute and try again.";
    if (res.status === 401 && path !== "/auth/sign-in/email") window.dispatchEvent(new Event("tf-signed-out"));
    throw new ApiError(res.status, msg || "Something went wrong");
  }
  return data;
}

export function toast(message, kind = "ok") {
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  el.textContent = message;
  $("#toasts").append(el);
  setTimeout(() => el.remove(), 4000);
}

export const STATUS = { not_started: "Not started", in_progress: "In progress", on_hold: "On hold", finished: "Finished" };
export const PRIORITY = { high: "High", medium: "Medium", low: "Low" };
export const ROLE = { md: "Managing Director", manager: "Manager", employee: "Employee" };

export const badge = (kind, value) => html`<span class="badge ${kind}-${value}">${(kind === "s" ? STATUS : PRIORITY)[value]}</span>`;
export const day = (v) => v ? new Date(v.length === 10 ? `${v}T00:00:00` : v).toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" }) : "—";
export const stamp = (v) => new Date(v).toLocaleString(undefined, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const overdue = (t) => t.due_date && t.status !== "finished" && t.due_date < today();

export function avatar(id, name, version, size = "") {
  const initials = (name || "?").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  return version
    ? html`<img class="avatar ${size}" src="/api/users/${id}/avatar?v=${version}" alt="">`
    : html`<span class="avatar ${size}" aria-hidden="true">${initials}</span>`;
}

const PATHS = {
  grid: "M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z",
  check: "M5 12l5 5 9-11", tasks: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
  stamp: "M9 11l3 3 8-8M20 12v7a1 1 0 01-1 1H5a1 1 0 01-1-1V5a1 1 0 011-1h10",
  users: "M16 20v-2a4 4 0 00-4-4H7a4 4 0 00-4 4v2M9.5 10a3.5 3.5 0 100-7 3.5 3.5 0 000 7M21 20v-2a4 4 0 00-3-3.8M16 3.2a3.5 3.5 0 010 6.6",
  gear: "M12 15a3 3 0 100-6 3 3 0 000 6M19 12a7 7 0 00-.1-1l2-1.6-2-3.4-2.4 1a7 7 0 00-1.7-1L14.5 3h-5l-.4 3a7 7 0 00-1.7 1L5 6 3 9.4 5.1 11a7 7 0 000 2L3 14.6 5 18l2.4-1a7 7 0 001.7 1l.4 3h5l.4-3a7 7 0 001.7-1l2.4 1 2-3.4-2.1-1.6a7 7 0 00.1-1",
  bell: "M18 9a6 6 0 00-12 0c0 7-3 8-3 8h18s-3-1-3-8M10 21h4",
  sun: "M12 16a4 4 0 100-8 4 4 0 000 8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500L19 19M19 5l-1.500 1.500M6.500 17.500L5 19",
  moon: "M20 14.500A8 8 0 019.500 4a8 8 0 1010.500 10.500", search: "M11 18a7 7 0 100-14 7 7 0 000 14M20 20l-4-4",
  x: "M6 6l12 12M18 6L6 18", plus: "M12 5v14M5 12h14", refresh: "M20 11a8 8 0 10-2 6M20 4v7h-7",
  download: "M12 4v12M7 11l5 5 5-5M5 20h14", up: "M6 15l6-6 6 6", down: "M6 9l6 6 6-6",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3", play: "M8 5l11 7-11 7z",
  edit: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4", user: "M12 12a4 4 0 100-8 4 4 0 000 8M5 21a7 7 0 0114 0", out: "M10 4H5v16h5M15 8l4 4-4 4M9 12h10",
};
export const icon = (name) => html`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`;

/** Bottom sheet on phones, side drawer / centred modal on larger screens. */
export function openSheet(content, { kind = "modal", onClose } = {}) {
  closeSheet();
  const host = $("#overlay");
  const opener = document.activeElement;
  render(host, html`<div class="backdrop" data-close></div><section class="sheet ${kind}" role="dialog" aria-modal="true" tabindex="-1">${content}</section>`);
  document.body.classList.add("locked");
  host.onclick = (e) => { if (e.target.closest("[data-close]")) closeSheet(); };
  host._close = () => { onClose?.(); opener?.focus?.(); };
  $(".sheet", host).focus();
  return $(".sheet", host);
}
export function closeSheet() {
  const host = $("#overlay");
  if (!host.firstChild) return;
  host.innerHTML = "";
  document.body.classList.remove("locked");
  const done = host._close;
  host._close = null;
  done?.();
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeSheet();
  if (e.key === "Tab") {
    const sheet = $(".sheet");
    if (!sheet) return;
    const items = $$("button, input, select, textarea, a[href]", sheet).filter((i) => !i.disabled && i.offsetParent);
    if (!items.length) return;
    const first = items[0], last = items.at(-1);
    if (e.shiftKey && (document.activeElement === first || document.activeElement === sheet)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
});

/** Wire a form: disables the button while saving and shows errors as a toast. */
export function onSubmit(form, handler) {
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const buttons = $$("button", form);
    buttons.forEach((b) => (b.disabled = true));
    try { await handler(Object.fromEntries(new FormData(form))); }
    catch (err) { toast(err.message, "error"); }
    finally { buttons.forEach((b) => (b.disabled = false)); }
  });
}
