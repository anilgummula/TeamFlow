import { $, $$, api, avatar, badge, closeSheet, day, html, icon, onSubmit, openSheet, overdue, PRIORITY, render, ROLE, stamp, STATUS, toast } from "./lib.js";
import { refreshCount, state } from "./app.js";
import * as dashboard from "./dashboard.js";

const NEXT = { not_started: [], in_progress: ["on_hold", "finished"], on_hold: ["in_progress", "finished"], finished: ["in_progress"] };
const options = (map, selected) => Object.entries(map).map(([k, v]) => html`<option value="${k}" ${k === selected ? html`selected` : ""}>${v}</option>`);
const head = (title, extra = "") => html`<header class="sheet-head"><div>${extra}<h2>${title}</h2></div><button class="iconbtn" data-close aria-label="Close">${icon("x")}</button></header>`;

let latest = 0;
let flushNotes = async () => {};
let notesDirty = () => false;
window.addEventListener("beforeunload", (e) => { if (notesDirty()) { flushNotes(); e.preventDefault(); } });

export async function openTask(id, onClose, tab = "overview") {
  const call = ++latest;
  await flushNotes();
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
      ${[["overview", "Overview"], ["notes", "Notes"], ["activity", "Activity"]].map(([k, v]) =>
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
        <section class="card" id="checklist"></section>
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
        <section class="card notes">
          <div class="notes-head"><h3>Notes</h3><span id="savestate" class="muted small" role="status">Saves automatically</span></div>
          <textarea id="notes" maxlength="20000" aria-label="Task notes" placeholder="Write anything about this task: progress, findings, links, next steps…">${task.notes}</textarea>
          <button class="btn" id="reload-notes" hidden>Discard mine and load the latest</button>
        </section>
      </div>
      <div data-panel="activity">${activity(task)}</div>
    </div>`, { kind: "drawer", onClose: () => { flushNotes(); onClose(); } });
  wireNotes(task, sheet);
  wireChecklist(task, sheet);
  wireActivity(sheet);

  const showTab = (name) => {
    tab = name;
    $$("[data-tab]", sheet).forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === name));
    $$("[data-panel]", sheet).forEach((p) => (p.hidden = p.dataset.panel !== name));
  };
  $$("[data-tab]", sheet).forEach((b) => (b.onclick = () => showTab(b.dataset.tab)));
  showTab(tab);

  const after = async (message) => {
    await flushNotes();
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
    notesDirty = () => false;
    flushNotes = async () => {};
    closeSheet();
    toast("Task deleted");
    dashboard.reload();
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

/* ---------- notes: one editable document, saved automatically ---------- */
function wireNotes(task, sheet) {
  const box = $("#notes", sheet), status = $("#savestate", sheet), reload = $("#reload-notes", sheet);
  let saved = box.value, version = task.notes_version, conflict = false, timer, queue = Promise.resolve();
  const grow = () => { box.style.height = "auto"; box.style.height = `${box.scrollHeight + 2}px`; };
  const save = () => (queue = queue.then(async () => {
    clearTimeout(timer);
    const text = box.value;
    if (text === saved || conflict) return;
    status.textContent = "Saving…";
    try {
      ({ version } = await api(`/tasks/${task.id}/notes`, { method: "PUT", body: { body: text, version } }));
      saved = text;
      status.textContent = "Saved";
    } catch (e) {
      conflict = e.status === 409;
      reload.hidden = !conflict;
      status.textContent = conflict ? "Not saved: changed by someone else. Copy your text first." : "Not saved";
      toast(e.message, "error");
    }
  }));
  box.oninput = () => { grow(); status.textContent = "Unsaved changes"; clearTimeout(timer); timer = setTimeout(save, 900); };
  box.onblur = save;
  reload.onclick = () => {
    flushNotes = async () => {};
    notesDirty = () => false;
    openTask(task.id, () => { location.hash = "#/dashboard"; }, "notes");
  };
  $("[data-tab=notes]", sheet).addEventListener("click", grow);
  grow();
  flushNotes = save;
  notesDirty = () => box.value !== saved;
}

/* ---------- checklist ---------- */
function wireChecklist(task, sheet) {
  const host = $("#checklist", sheet);
  let items = task.checklist, queue = Promise.resolve(), selected = null;

  const paint = () => {
    const done = items.filter((i) => i.done).length;
    const draft = $("#newitem", host)?.value || "";
    const focused = document.activeElement?.id === "newitem";
    render(host, html`<h3>Checklist <span class="muted">(${done} of ${items.length} done)</span></h3>
      <div class="progress"><em style="width:${items.length ? (done / items.length) * 100 : 0}%"></em></div>
      <ul class="checks">${items.map((i, n) => html`<li data-id="${i.id}" class="${i.done ? "done" : ""} ${i.id === selected ? "selected" : ""}">
        <button type="button" class="tick" role="checkbox" aria-checked="${i.done}" aria-label="Done: ${i.body}" data-op="toggle">${i.done ? icon("check") : ""}</button>
        <textarea rows="1" maxlength="300" aria-label="Checklist item">${i.body}</textarea>
        <span class="tools">
          <button type="button" data-op="up" aria-label="Move up" ${n === 0 ? html`disabled` : ""}>${icon("up")}</button>
          <button type="button" data-op="down" aria-label="Move down" ${n === items.length - 1 ? html`disabled` : ""}>${icon("down")}</button>
          <button type="button" data-op="remove" aria-label="Remove checklist item">${icon("trash")}</button>
        </span></li>`)}</ul>
      <form class="additem"><span class="tick ghost">${icon("plus")}</span><input id="newitem" maxlength="300" placeholder="Add an item" aria-label="Add an item" autocomplete="off"><button class="btn">Add</button></form>`);
    $("#newitem", host).value = draft;
    if (focused) $("#newitem", host).focus();
    $$(".checks textarea", host).forEach(fit);
  };
  const fit = (el) => { el.style.height = "auto"; if (el.scrollHeight) el.style.height = `${el.scrollHeight}px`; };

  // one request at a time, so quick clicks are applied in order
  const send = (path, method, body, redraw = true) => (queue = queue.then(async () => {
    try {
      items = await api(`/tasks/${task.id}/checklist${path}`, { method, body });
      if (redraw) paint();
      dashboard.reload();
    } catch (e) { toast(e.message, "error"); paint(); }
  }));

  // the move/remove buttons show for the item you tap, to keep the list compact
  const select = (e) => {
    const li = e.target.closest(".checks li");
    if (!li) return;
    selected = Number(li.dataset.id);
    $$(".checks li", host).forEach((x) => x.classList.toggle("selected", x === li));
  };
  host.addEventListener("focusin", select);
  host.addEventListener("click", select);
  host.addEventListener("click", (e) => {
    const b = e.target.closest("[data-op]");
    if (!b) return;
    const id = Number(b.closest("li").dataset.id), op = b.dataset.op;
    if (op === "toggle") send(`/${id}`, "PATCH", { done: b.getAttribute("aria-checked") !== "true" });
    else if (op === "remove") send(`/${id}`, "DELETE");
    else send(`/${id}`, "PATCH", { move: op === "up" ? -1 : 1 });
  });
  host.addEventListener("input", (e) => { if (e.target.matches(".checks textarea")) fit(e.target); });
  host.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches(".checks textarea")) { e.preventDefault(); e.target.blur(); } });
  host.addEventListener("change", (e) => {
    if (!e.target.matches(".checks textarea")) return;
    const id = Number(e.target.closest("li").dataset.id), text = e.target.value.trim();
    if (!text) { e.target.value = items.find((i) => i.id === id)?.body || ""; return toast("Use the bin icon to remove an item", "error"); }
    send(`/${id}`, "PATCH", { text }, false);
  });
  host.addEventListener("submit", (e) => {
    e.preventDefault();
    const input = $("#newitem", host), text = input.value.trim();
    if (!text) return;
    input.value = "";
    send("", "POST", { text });
  });
  paint();
  $("[data-tab=overview]", sheet).addEventListener("click", () => $$(".checks textarea", host).forEach(fit));
}

/* ---------- activity ---------- */
const KINDS = [
  ["stage", "Stages", "play", /^(Started|Moved to)/],
  ["approval", "Approvals", "stamp", /^(Requested approval|Approved|Rejected|Pending approval)/],
  ["checklist", "Checklist", "check", /checklist item|^Checked:|^Unchecked:/],
  ["notes", "Notes", "edit", /note/i],
  ["other", "Details", "user", /.*/],
];
const kindOf = (body) => KINDS.find((k) => k[3].test(body));
const dayName = (v) => {
  const d = new Date(v), now = new Date(), yesterday = new Date(now.getTime() - 86400000);
  return d.toDateString() === now.toDateString() ? "Today" : d.toDateString() === yesterday.toDateString() ? "Yesterday" : day(v);
};

function activity(task) {
  const days = new Map();
  for (const e of task.events) days.set(dayName(e.created_at), [...(days.get(dayName(e.created_at)) || []), e]);
  const open = Math.max(0, Math.floor((Date.now() - new Date(task.created_at)) / 86400000));
  const people = new Set(task.events.map((e) => e.actor_id)).size;
  return html`<div class="summary">
      <div><b>${task.events.length}</b><span>updates</span></div><div><b>${people}</b><span>${people === 1 ? "person" : "people"}</span></div><div><b>${open}</b><span>days old</span></div></div>
    <div class="filters" role="group" aria-label="Filter activity">
      <button data-kind="" aria-pressed="true">All</button>${KINDS.map(([k, label]) => html`<button data-kind="${k}" aria-pressed="false">${label}</button>`)}</div>
    ${[...days].map(([label, events]) => html`<section class="day"><h4>${label}</h4><ol class="feed">${events.map((e) => {
      const [kind, , ic] = kindOf(e.body);
      return html`<li data-kind="${kind}"><span class="dot k-${kind}">${icon(ic)}</span>
        <div class="event"><div class="by">${avatar(e.actor_id, e.actor || "Former user", e.actor_avatar, "sm")}<strong>${e.actor || "Former user"}</strong>
          <time>${new Date(e.created_at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</time></div><p>${e.body}</p></div></li>`;
    })}</ol></section>`)}
    <p class="empty" id="nothing" hidden>No activity of this kind yet.</p>`;
}

function wireActivity(sheet) {
  $$(".filters button", sheet).forEach((b) => (b.onclick = () => {
    const kind = b.dataset.kind;
    $$(".filters button", sheet).forEach((x) => x.setAttribute("aria-pressed", x === b));
    $$(".feed li", sheet).forEach((li) => (li.hidden = !!kind && li.dataset.kind !== kind));
    $$(".day", sheet).forEach((d) => (d.hidden = !d.querySelector("li:not([hidden])")));
    $("#nothing", sheet).hidden = !!sheet.querySelector(".feed li:not([hidden])");
  }));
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
