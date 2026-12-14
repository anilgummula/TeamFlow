// Team tab: org chart (MD -> managers -> employees) and the person panel.
import { $, $$, api, avatar, badge, closeSheet, day, html, icon, openSheet, overdue, render, ROLE, STATUS } from "./lib.js";
import { showShell, state } from "./app.js";
import { deptForm, userForm } from "./pages.js";

const collapsed = new Set();
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const link = (url, label) => url && /^https?:\/\//.test(url) ? html`<a class="btn" href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>` : "";

export async function team(view) {
  const md = state.me.role === "md";
  const [users, departments, directors] = await Promise.all([api("/users"), api("/departments"), api("/directors")]);
  if (md) state.departments = departments;
  const active = users.filter((u) => u.active), off = users.filter((u) => !u.active);
  const shown = departments.filter((d) => !state.dept || String(d.id) === state.dept);

  const node = (u, extra = "", count = 0) => html`<button class="node ${extra}" data-person="${u.id}" data-find="${`${u.name} ${u.job_title} ${u.email || ""}`.toLowerCase()}">
    ${avatar(u.id, u.name, u.avatar_version, "lg")}<span class="info"><strong>${u.name}</strong><small>${u.job_title || ROLE[u.role]}</small></span>
    ${count ? html`<span class="count" title="Team members">${count}</span>` : ""}</button>`;

  const branch = (d) => {
    const people = active.filter((u) => u.department_id === d.id);
    const manager = people.find((u) => u.role === "manager");
    const members = people.filter((u) => u.role !== "manager");
    const open = !collapsed.has(d.id);
    return html`<li><div class="branchhead">
        <button data-toggle="${d.id}" aria-expanded="${open}">${icon(open ? "down" : "up")}${d.name} · ${plural(people.length, "person").replace("persons", "people")}</button>
        ${md ? html`<button data-dept="${d.id}" aria-label="Edit ${d.name} department">${icon("edit")}</button>` : ""}</div>
      ${manager ? node(manager, "lead", members.length) : html`<div class="node vacant"><span class="info"><strong>No manager yet</strong><small>${d.name}</small></span></div>`}
      ${open && members.length ? html`<ul class="tree members">${members.map((u) => html`<li>${node(u)}</li>`)}</ul>` : ""}</li>`;
  };

  render(view, html`<div class="pagehead"><div><h1>${md ? "Organisation chart" : `${state.me.department_name} team`}</h1>
      <p class="muted">${plural(active.length, "person").replace("persons", "people")}. Select anyone to see their profile and tasks.</p></div>
      ${md ? html`<div class="actions"><button class="btn" id="adddept">${icon("plus")}Department</button><button class="btn primary" id="adduser">${icon("plus")}Person</button></div>` : ""}</div>
    <input class="orgfind" type="search" id="find" placeholder="Find a person…" aria-label="Find a person">
    <div class="orgscroll"><div class="org ${shown.length === 1 ? "solo" : ""}">
      <div class="roots">${directors.map((u) => node(u, "lead"))}</div>
      <ul class="tree">${shown.map(branch)}</ul></div></div>
    ${off.length ? html`<h2>Deactivated accounts</h2><div class="cards">${off.map((u) => node(u))}</div>` : ""}`);

  const reload = async () => { closeSheet(); state.departments = await api("/departments"); showShell(); };
  $$("[data-toggle]", view).forEach((b) => (b.onclick = () => {
    const id = Number(b.dataset.toggle);
    collapsed.has(id) ? collapsed.delete(id) : collapsed.add(id);
    team(view);
  }));
  $("#find", view).oninput = (e) => {
    const q = e.target.value.trim().toLowerCase();
    let first;
    $$("[data-find]", view).forEach((n) => {
      const hit = !!q && n.dataset.find.includes(q);
      n.classList.toggle("found", hit);
      n.classList.toggle("faded", !!q && !hit);
      if (hit) first ||= n;
    });
    first?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };
  $$("[data-person]", view).forEach((b) => (b.onclick = () => {
    const user = users.find((u) => u.id === b.dataset.person) || directors.find((u) => u.id === b.dataset.person);
    openPerson(user, reload);
  }));
  if (!md) return;
  $("#adduser", view).onclick = () => userForm(null, reload);
  $("#adddept", view).onclick = () => deptForm(null, reload);
  $$("[data-dept]", view).forEach((b) => (b.onclick = () => deptForm(departments.find((d) => String(d.id) === b.dataset.dept), reload)));
}

function taskCard(t) {
  const at = { not_started: 0, in_progress: 1, on_hold: 1, finished: 2 }[t.status];
  const labels = ["Not started", t.status === "on_hold" ? "On hold" : "In progress", "Finished"];
  return html`<a class="taskcard s-${t.status}" href="#/task/${t.id}">
    <div class="tags"><span class="tid">#${t.id}</span>${badge("p", t.priority)}${t.pending_approval ? html`<span class="badge wait">Awaiting approval</span>` : ""}</div>
    <strong>${t.title}</strong>
    <div class="steps" aria-label="Stage: ${STATUS[t.status]}">${labels.map((l, i) => html`<span class="${i <= at ? "on" : ""}">${l}</span>`)}</div>
    <small class="${overdue(t) ? "late" : "muted"}">${t.due_date ? `Due ${day(t.due_date)}` : "No due date"}${t.check_total ? ` · Checklist ${t.check_done}/${t.check_total}` : ""}</small></a>`;
}

async function openPerson(user, reload) {
  // only leads reach this page; the API already limits tasks to what they may see
  const contact = user.email !== undefined;
  const sheet = openSheet(html`<header class="sheet-head"><h2>${user.name}</h2><button class="iconbtn" data-close aria-label="Close">${icon("x")}</button></header>
    ${contact ? html`<div class="tabs" role="tablist"><button role="tab" data-tab="profile" aria-selected="true">Profile</button><button role="tab" data-tab="tasks" aria-selected="false">Tasks</button></div>` : ""}
    <div class="sheet-body">
      <div data-panel="profile">
        <div class="hero">${avatar(user.id, user.name, user.avatar_version, "xl")}<h3>${user.name}</h3><p class="muted">${user.job_title || ROLE[user.role]}</p>
          <p class="muted small">${ROLE[user.role]}${user.department_name ? ` · ${user.department_name}` : ""}${user.active === false ? " · Deactivated" : ""}</p></div>
        ${contact ? html`<div id="workload"><p class="muted">Loading tasks…</p></div>
          <dl class="facts card">
            <div><dt>Email</dt><dd><a href="mailto:${user.email}">${user.email}</a></dd></div>
            <div><dt>Mobile</dt><dd>${user.phone ? html`<a href="tel:${user.phone}">${user.phone}</a>` : "—"}</dd></div>
            <div><dt>Address</dt><dd>${user.address || "—"}</dd></div>
          </dl>
          <div class="row">${link(user.linkedin, "LinkedIn")}${link(user.instagram, "Instagram")}
          ${state.me.role === "md" ? html`<button class="btn primary" id="manage">${icon("gear")}Manage account</button>` : ""}</div>` : ""}
      </div>
      <div data-panel="tasks" hidden></div>
    </div>`, { kind: "drawer narrow" });
  if (!contact) return;

  const show = (name) => {
    $$("[data-tab]", sheet).forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === name));
    $$("[data-panel]", sheet).forEach((p) => (p.hidden = p.dataset.panel !== name));
  };
  $$("[data-tab]", sheet).forEach((b) => (b.onclick = () => show(b.dataset.tab)));
  const manage = $("#manage", sheet);
  if (manage) manage.onclick = () => userForm(user, reload);

  let tasks;
  try { tasks = (await api("/tasks")).filter((t) => t.assignee_id === user.id); }
  catch (e) { if (sheet.isConnected) render($("#workload", sheet), html`<p class="late">${e.message}</p>`); return; }
  if (!sheet.isConnected) return;

  const current = tasks.filter((t) => t.status !== "finished"), done = tasks.filter((t) => t.status === "finished");
  const order = { in_progress: 0, on_hold: 1, not_started: 2 };
  current.sort((a, b) => order[a.status] - order[b.status]);
  $("[data-tab=tasks]", sheet).textContent = `Tasks (${current.length})`;
  render($("#workload", sheet), html`<button class="workload"><b>${current.length}</b>current ${current.length === 1 ? "task" : "tasks"}
    <span class="stack">${["in_progress", "on_hold", "not_started"].map((s) => html`<i style="width:${current.length ? (current.filter((t) => t.status === s).length / current.length) * 100 : 0}%;background:var(--s-${s})"></i>`)}</span>
    <small class="muted">${["in_progress", "on_hold", "not_started"].map((s) => `${current.filter((t) => t.status === s).length} ${STATUS[s].toLowerCase()}`).join(" · ")}</small>
    <span class="go">View tasks →</span></button>`);
  $(".workload", sheet).onclick = () => show("tasks");
  const panel = $("[data-panel=tasks]", sheet);
  render(panel, html`${current.length ? current.map(taskCard) : html`<p class="empty">No current tasks.</p>`}
    ${done.length ? html`<details><summary class="btn block">Finished (${done.length})</summary>${done.map(taskCard)}</details>` : ""}`);
  panel.onclick = (e) => { if (e.target.closest("a.taskcard")) closeSheet(); };
}
