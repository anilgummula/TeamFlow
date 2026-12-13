import { $, $$, api, avatar, badge, closeSheet, html, icon, onSubmit, openSheet, render, ROLE, stamp, STATUS, toast } from "./lib.js";
import { refreshCount, route, showShell, signOut, state } from "./app.js";

/* ---------- approvals ---------- */
export async function approvals(view) {
  const { incoming, sent } = await api("/approvals");
  const card = (a, mine) => html`<article class="card approval">
    <div class="tags"><span class="tid">#${a.task_id}</span>${badge("p", a.priority)}<span class="badge a-${a.state}">${a.state}</span></div>
    <h3>${a.title}</h3>
    <p>${STATUS[a.from_status]} → <strong>${STATUS[a.to_status]}</strong></p>
    <p class="muted">${mine ? `Sent to ${a.approver}` : `From ${a.requester}`} · ${stamp(a.created_at)}</p>
    ${a.message ? html`<p class="pre">${a.message}</p>` : ""}
    ${a.response ? html`<p class="muted">Reply: ${a.response}</p>` : ""}
    ${!mine && a.state === "pending" ? html`<form data-id="${a.id}"><input name="response" placeholder="Reply (optional)" aria-label="Reply" maxlength="1000">
      <div class="row"><button class="btn primary" value="yes">Approve</button><button class="btn danger" value="no">Reject</button></div></form>` : ""}
  </article>`;
  render(view, html`<div class="pagehead"><div><h1>Approvals</h1><p class="muted">Stage changes waiting on you, and the ones you sent.</p></div></div>
    <h2>For you to decide</h2><div class="cards">${incoming.length ? incoming.map((a) => card(a, false)) : html`<p class="empty">Nothing waiting for you.</p>`}</div>
    <h2>Sent by you</h2><div class="cards">${sent.length ? sent.map((a) => card(a, true)) : html`<p class="empty">You haven't requested any approvals.</p>`}</div>`);
  $$("form[data-id]", view).forEach((form) => form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const approve = e.submitter?.value === "yes";
    if (!e.submitter) return;
    $$("button", form).forEach((b) => (b.disabled = true));
    try {
      await api(`/approvals/${form.dataset.id}/decision`, { method: "POST", body: { approve, response: form.elements.response.value } });
      toast(approve ? "Approved" : "Rejected");
      refreshCount();
    } catch (err) { toast(err.message, "error"); }
    route();
  }));
}

/* ---------- team & departments ---------- */
const link = (url, label) => url && /^https?:\/\//.test(url) ? html`<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>` : "";
const head = (title) => html`<header class="sheet-head"><h2>${title}</h2><button class="iconbtn" data-close aria-label="Close">${icon("x")}</button></header>`;

export async function team(view) {
  const md = state.me.role === "md";
  const [users, departments] = await Promise.all([api("/users"), api("/departments")]);
  state.departments = departments;
  const list = users.filter((u) => !state.dept || String(u.department_id) === state.dept);
  render(view, html`<div class="pagehead"><div><h1>${md ? "People & departments" : `${state.me.department_name} team`}</h1>
      <p class="muted">${list.length} ${list.length === 1 ? "person" : "people"}</p></div>
      ${md ? html`<div class="actions"><button class="btn" id="adddept">${icon("plus")}Department</button><button class="btn primary" id="adduser">${icon("plus")}Person</button></div>` : ""}</div>
    ${md ? html`<div class="cards">${departments.map((d) => html`<button class="card dept" data-dept="${d.id}"><h3>${d.name}</h3>
      <p class="muted">${d.manager_name ? `Manager: ${d.manager_name}` : "No manager yet"}</p><p>${d.members} ${d.members === 1 ? "member" : "members"}</p></button>`)}</div><h2>People</h2>` : ""}
    <div class="cards">${list.map((u) => html`<article class="card person ${u.active ? "" : "off"}">
      <div class="row">${avatar(u.id, u.name, u.avatar_version, "lg")}<div><h3>${u.name}</h3><p class="muted">${u.job_title || ROLE[u.role]}</p>
        <p class="muted small">${ROLE[u.role]}${u.department_name ? ` · ${u.department_name}` : ""}${u.active ? "" : " · Deactivated"}</p></div></div>
      <p class="small"><a href="mailto:${u.email}">${u.email}</a></p>
      ${u.phone ? html`<p class="small">${u.phone}</p>` : ""}${u.address ? html`<p class="small muted">${u.address}</p>` : ""}
      <p class="small links">${link(u.linkedin, "LinkedIn")}${link(u.instagram, "Instagram")}</p>
      ${md ? html`<button class="btn" data-user="${u.id}">Manage</button>` : ""}</article>`)}</div>`);
  if (!md) return;

  const reload = async () => { closeSheet(); state.departments = await api("/departments"); showShell(); };
  $("#adduser", view).onclick = () => userForm(null, reload);
  $("#adddept", view).onclick = () => deptForm(null, reload);
  $$("[data-user]", view).forEach((b) => (b.onclick = () => userForm(users.find((u) => u.id === b.dataset.user), reload)));
  $$("[data-dept]", view).forEach((b) => (b.onclick = () => deptForm(departments.find((d) => String(d.id) === b.dataset.dept), reload)));
}

function userForm(user, done) {
  const sheet = openSheet(html`${head(user ? "Manage person" : "Add person")}<div class="sheet-body">
    <form id="user">
      <label>Full name<input name="name" value="${user?.name || ""}" maxlength="80" required></label>
      ${user ? html`<p class="muted">${user.email}</p>` : html`<label>Work email<input type="email" name="email" required autocomplete="off"></label>
        <label>Temporary password<input type="password" name="password" minlength="8" required autocomplete="new-password"></label>`}
      <label>Role<select name="role">${Object.entries(ROLE).map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select></label>
      <label>Department<select name="department_id"><option value="">—</option>${state.departments.map((d) => html`<option value="${d.id}">${d.name}</option>`)}</select></label>
      <label>Job title<input name="job_title" value="${user?.job_title || ""}" maxlength="80"></label>
      ${user ? html`<label class="check"><input type="checkbox" name="active" ${user.active ? html`checked` : ""}> Account is active</label>` : ""}
      <button class="btn primary block">${user ? "Save" : "Create account"}</button>
    </form>
    ${user ? html`<form id="reset" class="card"><h3>Reset password</h3><label>New password<input type="password" name="password" minlength="8" required autocomplete="new-password"></label>
      <button class="btn">Set password</button></form>` : ""}
  </div>`);
  const form = $("#user", sheet);
  form.elements.role.value = user?.role || "employee";
  form.elements.department_id.value = user?.department_id || state.dept || "";
  onSubmit(form, async (data) => {
    const body = { ...data, department_id: data.department_id ? Number(data.department_id) : null };
    if (user) body.active = form.elements.active.checked;
    await api(user ? `/users/${user.id}` : "/users", { method: user ? "PUT" : "POST", body });
    if (user?.id === state.me.id) state.me = await api("/me");
    toast(user ? "Saved" : "Account created");
    await done();
  });
  if (user) onSubmit($("#reset", sheet), async (data) => {
    await api(`/users/${user.id}/password`, { method: "POST", body: data });
    toast(user.id === state.me.id ? "Password changed. Sign in again." : "Password reset");
    closeSheet();
  });
}

function deptForm(dept, done) {
  const sheet = openSheet(html`${head(dept ? "Edit department" : "New department")}<form class="sheet-body" id="deptform">
    <label>Name<input name="name" value="${dept?.name || ""}" maxlength="60" required></label>
    <label>Description<input name="description" value="${dept?.description || ""}" maxlength="200"></label>
    <div class="row"><button class="btn primary">Save</button>${dept ? html`<button type="button" class="btn danger" id="deldept">Delete</button>` : ""}</div></form>`);
  onSubmit($("#deptform", sheet), async (data) => {
    await api(dept ? `/departments/${dept.id}` : "/departments", { method: dept ? "PUT" : "POST", body: data });
    toast("Saved");
    await done();
  });
  if (dept) $("#deldept", sheet).onclick = async () => {
    if (!confirm(`Delete the ${dept.name} department?`)) return;
    try {
      await api(`/departments/${dept.id}`, { method: "DELETE" });
      if (state.dept === String(dept.id)) state.dept = "";
      await done();
    } catch (e) { toast(e.message, "error"); }
  };
}

/* ---------- settings (same for everyone) ---------- */
const THEMES = { blue: ["Professional Blue", "#2563eb"], graphite: ["Graphite", "#334155"], midnight: ["Midnight", "#312e81"], emerald: ["Emerald", "#047857"], purple: ["Purple", "#7c3aed"] };
const TABS = { appearance: "Appearance", profile: "My profile", security: "Security" };

export async function settings(view, tab = "appearance") {
  if (!TABS[tab]) tab = "appearance";
  state.me = await api("/me");
  const me = state.me, prefs = window.appearance.get();
  const panels = {
    appearance: () => html`<h2>Appearance</h2><p class="muted">Saved in this browser.</p>
      <h3>Mode</h3><div class="choices">${[["light", "Light"], ["dark", "Dark"], ["system", "System"]].map(([k, v]) => html`<button class="choice" data-mode="${k}" aria-pressed="${prefs.mode === k}">${v}</button>`)}</div>
      <h3>Theme</h3><div class="choices">${Object.entries(THEMES).map(([k, [v, c]]) => html`<button class="choice" data-theme-choice="${k}" aria-pressed="${prefs.theme === k}"><i style="background:${c}"></i>${v}</button>`)}</div>
      <label>Font<select id="font">${window.appearance.fonts.map((f) => html`<option>${f}</option>`)}</select></label>
      <p class="muted small">Fonts load from Google Fonts; offline networks fall back to a system font.</p>`,
    profile: () => html`<h2>My profile</h2>
      <div class="row">${avatar(me.id, me.name, me.avatar_version, "xl")}<div>
        <label class="btn" for="photo">Change picture</label><input type="file" id="photo" class="sr" accept="image/png,image/jpeg,image/webp,image/gif">
        ${me.avatar_version ? html`<button class="btn" id="nophoto">Remove</button>` : ""}<p class="muted small">JPG, PNG, WEBP or GIF, up to 5 MB.</p></div></div>
      <p class="muted">${me.email} · ${ROLE[me.role]}${me.department_name ? ` · ${me.department_name}` : ""}</p>
      <form id="profile">
        <label>Full name<input name="name" value="${me.name}" maxlength="80" required></label>
        <label>Mobile number<input type="tel" name="phone" value="${me.phone}" maxlength="25" autocomplete="tel"></label>
        <label>Address<textarea name="address" rows="2" maxlength="300">${me.address}</textarea></label>
        <label>LinkedIn (link or username)<input name="linkedin" value="${me.linkedin}" maxlength="200"></label>
        <label>Instagram (link or username)<input name="instagram" value="${me.instagram}" maxlength="200"></label>
        <button class="btn primary">Save profile</button></form>`,
    security: () => html`<h2>Change password</h2><form id="password">
        <label>Current password<input type="password" name="currentPassword" autocomplete="current-password" required></label>
        <label>New password<input type="password" name="newPassword" autocomplete="new-password" minlength="8" required></label>
        <button class="btn primary">Update password</button></form>
      <hr><button class="btn" id="signout2">${icon("out")}Sign out</button>`,
  };
  render(view, html`<div class="pagehead"><div><h1>Settings</h1><p class="muted">Your appearance, profile and security.</p></div></div>
    <div class="settings"><nav class="subnav">${Object.entries(TABS).map(([k, v]) => html`<a href="#/settings/${k}" class="${k === tab ? "active" : ""}">${v}</a>`)}</nav>
    <section class="card">${panels[tab]()}</section></div>`);

  const again = () => settings(view, tab);
  if (tab === "appearance") {
    $$("[data-mode]", view).forEach((b) => (b.onclick = () => { window.appearance.set({ mode: b.dataset.mode }); showShell(); }));
    $$("[data-theme-choice]", view).forEach((b) => (b.onclick = () => { window.appearance.set({ theme: b.dataset.themeChoice }); again(); }));
    $("#font", view).value = prefs.font;
    $("#font", view).onchange = (e) => window.appearance.set({ font: e.target.value });
  }
  if (tab === "profile") {
    $("#photo", view).onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) return toast("Image must be 5 MB or smaller", "error");
      const form = new FormData();
      form.append("file", file);
      try {
        await api("/me/avatar", { method: "POST", form });
        state.me = await api("/me");
        toast("Picture updated");
        showShell();
      } catch (err) { toast(err.message, "error"); }
    };
    const remove = $("#nophoto", view);
    if (remove) remove.onclick = async () => {
      try { await api("/me/avatar", { method: "DELETE" }); state.me = await api("/me"); showShell(); }
      catch (err) { toast(err.message, "error"); }
    };
    onSubmit($("#profile", view), async (data) => {
      await api("/me", { method: "PUT", body: data });
      state.me = await api("/me");
      toast("Profile saved");
      showShell();
    });
  }
  if (tab === "security") {
    $("#signout2", view).onclick = signOut;
    onSubmit($("#password", view), async (data) => {
      await api("/auth/change-password", { method: "POST", body: { ...data, revokeOtherSessions: true } });
      toast("Password updated");
      again();
    });
  }
}
