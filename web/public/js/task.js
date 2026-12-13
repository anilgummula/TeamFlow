import { $, $$, api, badge, closeSheet, day, html, icon, onSubmit, openSheet, overdue, PRIORITY, render, ROLE, stamp, STATUS, toast } from "./lib.js";
import { refreshCount, state } from "./app.js";
import * as dashboard from "./dashboard.js";

const NEXT = { not_started: [], in_progress: ["on_hold", "finished"], on_hold: ["in_progress", "finished"], finished: ["in_progress"] };
const options = (map, selected) => Object.entries(map).map(([k, v]) => html`<option value="${k}" ${k === selected ? html`selected` : ""}>${v}</option>`);
const head = (title, extra = "") => html`<header class="sheet-head"><div>${extra}<h2>${title}</h2></div><button class="iconbtn" data-close aria-label="Close">${icon("x")}</button></header>`;

let latest = 0;
export async function openTask(id, onClose, tab = "overview") {
  const call = ++latest;
  let task, users = [];
  try {
    task = await api(`/tasks/${id}`);
    if (state.me.role !== "employee") users = await api("/users");
  } catch (e) {
    toast(e.message, "error");
    return onClose();
  }
  if (call !== latest || !location.hash.startsWith(`#/task/${id}`)) return;
  draw(task, users, onClose, tab);
}

const assignable = (users, deptId, current) => users.filter((u) =>
  u.id === current || (u.active && u.department_id === deptId && (state.me.role === "md" || u.role === "employee")));

function draw(task, users, onClose, tab) {
  const me = state.me, lead = me.role !== "employee", mine = task.assignee_id === me.id;
  const pending = task.approvals.find((a) => a.state === "pending");
  const canDecide = pending && (pending.approver_id === me.id || me.role === "md");

  // reopening replaces the sheet, so detach the old close handler first
  $("#overlay")._close = null;
  const sheet = openSheet(html`
    ${head(task.title, html`<div class="tags"><span class="tid">#${task.id}</span>${badge("s", task.status)}${badge("p", task.priority)}</div>`)}
    <div class="tabs" role="tablist">
      ${[["overview", "Overview"], ["notes", `Notes (${task.notes.length})`], ["activity", "Activity"]].map(([k, v]) =>
        html`<button role="tab" data-tab="${k}" aria-selected="${k === tab}">${v}</button>`)}
    </div>
    <div class="sheet-body">
      <div data-panel="overview">
        ${pending ? html`<div class="banner"><strong>Awaiting approval:</strong> ${pending.requester} asked ${pending.approver} to move this to “${STATUS[pending.to_status]}”.
          ${pending.message ? html`<p>${pending.message}</p>` : ""}
          ${canDecide ? html`<div class="row"><button class="btn primary" data-decide="true">Approve</button><button class="btn danger" data-decide="false">Reject</button></div>` : ""}</div>` : ""}
        ${mine && task.status === "not_started" ? html`<button class="btn primary block" id="start">Start working</button>` : ""}
        ${mine && !pending && NEXT[task.status].length ? html`<form id="approval" class="card">
          <h3>Move to next stage</h3>
          <label>New stage<select name="to_status">${NEXT[task.status].map((s) => html`<option value="${s}">${STATUS[s]}</option>`)}</select></label>
          <label>Approver (search by email or name)<input id="who" type="search" autocomplete="off" placeholder="name@company.com"></label>
          <div id="results" class="results"></div>
          <input type="hidden" name="approver_id">
          <label>Message (optional)<textarea name="message" maxlength="1000" rows="2"></textarea></label>
          <button class="btn primary block">Request approval</button></form>` : ""}
        <section class="card"><h3>Description</h3><p class="pre">${task.description || "No description."}</p></section>
        <dl class="facts card">
          <div><dt>Assignee</dt><dd>${task.assignee_name || "Unassigned"}</dd></div>
          <div><dt>Department</dt><dd>${task.department_name}</dd></div>
          <div><dt>Due</dt><dd class="${overdue(task) ? "late" : ""}">${day(task.due_date)}</dd></div>
          <div><dt>Created by</dt><dd>${task.creator_name || "—"}</dd></div>
          <div><dt>Created</dt><dd>${stamp(task.created_at)}</dd></div>
          <div><dt>Last updated</dt><dd>${stamp(task.updated_at)}</dd></div>
        </dl>
        ${lead ? html`<form id="edit" class="card"><h3>Manage task</h3>
          <label>Title<input name="title" value="${task.title}" maxlength="200" required></label>
          <label>Description<textarea name="description" rows="3" maxlength="5000">${task.description}</textarea></label>
          <div class="grid2">
            <label>Stage<select name="status">${options(STATUS, task.status)}</select></label>
            <label>Priority<select name="priority">${options(PRIORITY, task.priority)}</select></label>
            <label>Assignee<select name="assignee_id"><option value="">Unassigned</option>${assignable(users, task.department_id, task.assignee_id).map((u) =>
              html`<option value="${u.id}" ${u.id === task.assignee_id ? html`selected` : ""}>${u.name}</option>`)}</select></label>
            <label>Due date<input type="date" name="due_date" value="${task.due_date || ""}"></label>
          </div>
          <div class="row"><button class="btn primary">Save changes</button><button class="btn danger" type="button" id="delete">Delete task</button></div></form>` : ""}
        ${task.approvals.length ? html`<section class="card"><h3>Approval history</h3>${task.approvals.map((a) => html`<div class="note"><span>${STATUS[a.from_status]} → ${STATUS[a.to_status]} · ${a.approver} <span class="badge a-${a.state}">${a.state}</span></span>
          ${a.response ? html`<span class="muted">${a.response}</span>` : ""}<small>${stamp(a.created_at)}</small></div>`)}</section>` : ""}
      </div>
      <div data-panel="notes">
        <form id="note" class="card"><label>Add a note<textarea name="body" rows="3" maxlength="3000" required></textarea></label><button class="btn primary">Add note</button></form>
        ${task.notes.map((n) => html`<div class="note card"><p class="pre">${n.body}</p><small>${n.author || "Former user"} · ${stamp(n.created_at)}</small></div>`)}
      </div>
      <div data-panel="activity"><ol class="timeline">${task.events.map((e) => html`<li><strong>${e.actor || "Former user"}</strong> ${e.body}<small>${stamp(e.created_at)}</small></li>`)}</ol></div>
    </div>`, { kind: "drawer", onClose });

  const showTab = (name) => {
    tab = name;
    $$("[data-tab]", sheet).forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === name));
    $$("[data-panel]", sheet).forEach((p) => (p.hidden = p.dataset.panel !== name));
  };
  $$("[data-tab]", sheet).forEach((b) => (b.onclick = () => showTab(b.dataset.tab)));
  showTab(tab);

  const after = async (message) => {
    toast(message);
    dashboard.reload();
    refreshCount();
    if (location.hash.startsWith(`#/task/${task.id}`)) await openTask(task.id, onClose, tab);
  };
  const act = (button, fn) => button && (button.onclick = async () => {
    button.disabled = true;
    try { await fn(); } catch (e) { toast(e.message, "error"); button.disabled = false; }
  });

  act($("#start", sheet), async () => { await api(`/tasks/${task.id}/start`, { method: "POST" }); await after("Task started"); });
  $$("[data-decide]", sheet).forEach((b) => act(b, async () => {
    const approve = b.dataset.decide === "true";
    await api(`/approvals/${pending.id}/decision`, { method: "POST", body: { approve } });
    await after(approve ? "Approved" : "Rejected");
  }));
  act($("#delete", sheet), async () => {
    if (!confirm("Delete this task and its notes? This cannot be undone.")) { $("#delete", sheet).disabled = false; return; }
    await api(`/tasks/${task.id}`, { method: "DELETE" });
    closeSheet();
    toast("Task deleted");
    dashboard.reload();
  });
  onSubmit($("#note", sheet), async (data) => {
    await api(`/tasks/${task.id}/notes`, { method: "POST", body: data });
    await after("Note added");
  });
  const edit = $("#edit", sheet);
  if (edit) onSubmit(edit, async (data) => {
    await api(`/tasks/${task.id}`, { method: "PATCH", body: { ...data, assignee_id: data.assignee_id || null, due_date: data.due_date || null } });
    await after("Saved");
  });

  const form = $("#approval", sheet);
  if (form) {
    const input = $("#who", form), results = $("#results", form), chosen = form.elements.approver_id;
    let timer, seq = 0;
    const search = async () => {
      const mySeq = ++seq;
      try {
        const people = await api(`/tasks/${task.id}/approvers?q=${encodeURIComponent(input.value)}`);
        if (mySeq !== seq) return;
        render(results, people.length ? people.map((p) => html`<button type="button" data-id="${p.id}" data-email="${p.email}"><strong>${p.name}</strong><small>${p.email} · ${ROLE[p.role]}</small></button>`) : html`<p class="muted">No match.</p>`);
      } catch (e) { toast(e.message, "error"); }
    };
    input.onfocus = () => { if (!chosen.value) search(); };
    input.oninput = () => { chosen.value = ""; clearTimeout(timer); timer = setTimeout(search, 250); };
    results.onclick = (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      chosen.value = b.dataset.id;
      input.value = b.dataset.email;
      results.innerHTML = "";
    };
    onSubmit(form, async (data) => {
      if (!data.approver_id) throw new Error("Pick an approver from the list");
      await api(`/tasks/${task.id}/approvals`, { method: "POST", body: data });
      await after("Approval requested");
    });
  }
}

export async function newTask(done) {
  let users;
  try { users = await api("/users"); } catch (e) { return toast(e.message, "error"); }
  const md = state.me.role === "md";
  const sheet = openSheet(html`${head("New task")}<form class="sheet-body" id="create">
    <label>Title<input name="title" maxlength="200" required></label>
    <label>Description<textarea name="description" rows="3" maxlength="5000"></textarea></label>
    ${md ? html`<label>Department<select name="department_id" required>${state.departments.map((d) => html`<option value="${d.id}">${d.name}</option>`)}</select></label>` : ""}
    <label>Assign to<select name="assignee_id"></select></label>
    <div class="grid2"><label>Priority<select name="priority">${options(PRIORITY, "medium")}</select></label>
    <label>Due date<input type="date" name="due_date"></label></div>
    <button class="btn primary block">Create task</button></form>`);
  const form = $("#create", sheet);
  const dept = () => md ? Number(form.elements.department_id.value) : state.me.department_id;
  const fill = () => render(form.elements.assignee_id, html`<option value="">Unassigned</option>${assignable(users, dept()).map((u) => html`<option value="${u.id}">${u.name} (${ROLE[u.role]})</option>`)}`);
  if (md) {
    if (state.dept) form.elements.department_id.value = state.dept;
    form.elements.department_id.onchange = fill;
  }
  fill();
  onSubmit(form, async (data) => {
    await api("/tasks", { method: "POST", body: { ...data, department_id: dept(), assignee_id: data.assignee_id || null, due_date: data.due_date || null } });
    closeSheet();
    toast("Task created");
    done();
  });
}
