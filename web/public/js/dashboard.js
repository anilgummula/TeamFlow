import { $, $$, api, avatar, badge, day, html, icon, overdue, PRIORITY, render, STATUS, toast } from "./lib.js";
import { state } from "./app.js";
import { newTask } from "./task.js";

let tasks = [], filters = { status: "", priority: "", text: "" }, host = null, userId = null;

export async function show(view) {
  host = view;
  if (userId !== state.me.id) { userId = state.me.id; filters = { status: "", priority: "", text: "" }; }
  tasks = await api("/tasks");
  draw();
}
export async function reload() {
  if (!host?.querySelector("#list")) return;
  try { tasks = await api("/tasks"); draw(); } catch (e) { toast(e.message, "error"); }
}

const inScope = () => tasks.filter((t) => !state.dept || String(t.department_id) === state.dept);
function filtered() {
  const terms = [state.search, filters.text].map((s) => s.trim().toLowerCase()).filter(Boolean);
  return inScope().filter((t) =>
    (!filters.status || t.status === filters.status) && (!filters.priority || t.priority === filters.priority) &&
    terms.every((q) => `#${t.id} ${t.title} ${t.assignee_name || ""}`.toLowerCase().includes(q)));
}

const countBy = (rows, key) => rows.reduce((m, r) => m.set(key(r), (m.get(key(r)) || 0) + 1), new Map());
function bars(entries) {
  const max = Math.max(1, ...entries.map((e) => e[1]));
  return entries.map(([label, n, color]) => html`<div class="bar"><span>${label}</span><i><em style="width:${(n / max) * 100}%;background:${color}"></em></i><b>${n}</b></div>`);
}

function draw() {
  const rows = inScope(), me = state.me, lead = me.role !== "employee";
  const by = countBy(rows, (t) => t.status);
  let at = 0;
  const stops = Object.keys(STATUS).map((s) => {
    const from = at;
    at += rows.length ? ((by.get(s) || 0) / rows.length) * 100 : 0;
    return `var(--s-${s}) ${from}% ${at}%`;
  });
  const prio = countBy(rows, (t) => t.priority);
  const people = [...countBy(rows, (t) => t.assignee_name || "Unassigned")].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const late = rows.filter(overdue).length;
  const deptName = state.departments.find((d) => String(d.id) === state.dept)?.name;
  const title = me.role === "md" ? deptName || "Company overview" : me.role === "manager" ? `${me.department_name} team` : "My tasks";
  const sub = lead ? "Track work, stages and priorities." : `Hello ${me.name.split(" ")[0]}, here is your work.`;

  render(host, html`
    <div class="pagehead"><div><h1>${title}</h1><p class="muted">${sub}${late ? html` <span class="late">${late} overdue</span>` : ""}</p></div>
      <div class="actions"><button class="btn" id="refresh">${icon("refresh")}Refresh</button>
      ${lead ? html`<button class="btn primary" id="new">${icon("plus")}New task</button>` : ""}</div></div>
    <div class="stats">
      ${[["", "Total tasks", rows.length], ...Object.entries(STATUS).map(([k, v]) => [k, v, by.get(k) || 0])].map(([k, label, n]) =>
        html`<button class="stat ${filters.status === k ? "active" : ""}" data-status="${k}" style="--c:var(--${k ? `s-${k}` : "accent"})"><b>${n}</b><span>${label}</span></button>`)}
    </div>
    <div class="charts">
      <section class="card"><h2>By status</h2><div class="donutwrap">
        <div class="donut" style="background:${rows.length ? `conic-gradient(${stops.join(",")})` : "var(--line)"}"><div><b>${rows.length}</b><small>tasks</small></div></div>
        <ul class="legend">${Object.entries(STATUS).map(([k, v]) => html`<li><i style="background:var(--s-${k})"></i>${v}<b>${by.get(k) || 0}</b></li>`)}</ul></div></section>
      <section class="card"><h2>By priority</h2>${bars(Object.entries(PRIORITY).map(([k, v]) => [v, prio.get(k) || 0, `var(--p-${k})`]))}</section>
      ${lead ? html`<section class="card"><h2>By assignee</h2>${people.length ? bars(people.map(([n, c]) => [n, c, "var(--accent)"])) : html`<p class="muted">No tasks yet.</p>`}</section>` : ""}
    </div>
    <section class="card list">
      <div class="toolbar">
        <input id="text" type="search" placeholder="Filter this list…" aria-label="Filter tasks" value="${filters.text}">
        <select id="fstatus" aria-label="Status"><option value="">All stages</option>${Object.entries(STATUS).map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select>
        <select id="fpriority" aria-label="Priority"><option value="">All priorities</option>${Object.entries(PRIORITY).map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select>
        <span class="muted" id="shown"></span>
        ${lead ? html`<button class="btn" id="export">${icon("download")}Export</button>` : ""}
      </div>
      <div id="list"></div>
    </section>`);

  $("#fstatus", host).value = filters.status;
  $("#fpriority", host).value = filters.priority;
  $("#fstatus", host).onchange = (e) => { filters.status = e.target.value; draw(); };
  $("#fpriority", host).onchange = (e) => { filters.priority = e.target.value; applyFilters(); };
  $("#text", host).oninput = (e) => { filters.text = e.target.value; applyFilters(); };
  $$(".stat", host).forEach((b) => (b.onclick = () => { filters.status = b.dataset.status; draw(); }));
  $("#refresh", host).onclick = async () => { await reload(); toast("Updated"); };
  if (lead) {
    $("#new", host).onclick = () => newTask(reload);
    $("#export", host).onclick = exportCsv;
  }
  applyFilters();
}

export function applyFilters() {
  const list = host?.querySelector("#list");
  if (!list) return;
  const rows = filtered();
  $("#shown", host).textContent = `${rows.length} of ${inScope().length} tasks`;
  render(list, rows.length ? html`
    <table><thead><tr><th>ID</th><th>Task</th><th>Priority</th><th>Stage</th><th>Assignee</th><th>Due</th></tr></thead><tbody>
    ${rows.map((t) => html`<tr>
      <td class="tid">#${t.id}</td>
      <td class="ttitle"><a href="#/task/${t.id}">${t.title}</a>${t.pending_approval ? html`<span class="badge wait">Awaiting approval</span>` : ""}</td>
      <td class="tprio">${badge("p", t.priority)}</td>
      <td class="tstage">${badge("s", t.status)}</td>
      <td class="twho">${t.assignee_id ? html`${avatar(t.assignee_id, t.assignee_name, t.assignee_avatar, "sm")}${t.assignee_name}` : html`<span class="muted">Unassigned</span>`}</td>
      <td class="tdue ${overdue(t) ? "late" : ""}">${t.due_date ? day(t.due_date) : "No due date"}</td></tr>`)}
    </tbody></table>` : html`<p class="empty">${tasks.length ? "No tasks match these filters." : state.me.role === "employee" ? "No tasks assigned to you yet." : "No tasks yet. Create the first one."}</p>`);
}

function exportCsv() {
  // a leading = + - @ would be run as a formula by spreadsheet apps
  const cell = (v) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
  const lines = [["ID", "Title", "Department", "Priority", "Stage", "Assignee", "Due"],
    ...filtered().map((t) => [t.id, t.title, t.department_name, PRIORITY[t.priority], STATUS[t.status], t.assignee_name, t.due_date])];
  const url = URL.createObjectURL(new Blob(["﻿" + lines.map((l) => l.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
  Object.assign(document.createElement("a"), { href: url, download: "tasks.csv" }).click();
  URL.revokeObjectURL(url);
}
