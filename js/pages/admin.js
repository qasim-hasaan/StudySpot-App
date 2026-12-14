import { sb } from "../lib/supabase.js";
import { mountHeader } from "../components/header.js";
import { spaceCard, status } from "../components/spaceCard.js";
import { withDefaults, photo, PHOTOS } from "../lib/spaces.js";
import { needsSetup, SETUP_NOTE } from "../lib/bookings.js";
import { esc, timeAgo, toast } from "../lib/utils.js";

const me = await mountHeader("admin");
const root = document.getElementById("admin-root");
const dialog = document.getElementById("editor");

let spaces = [];
let setupDone = false; // true once supabase/05_bookings_and_staff.sql has added its columns
const byId = (id) => spaces.find((s) => s.id === id);

// ---------- Live board ----------

function statsHtml(bookedToday) {
  const active = spaces.filter((s) => s.is_active);
  const total = active.reduce((n, s) => n + s.total_seats, 0);
  const open = active.reduce((n, s) => n + s.open_seats, 0);
  const latest = spaces.reduce((t, s) => Math.max(t, Date.parse(s.last_updated)), 0);
  return `<div class="stats">
    <div><span>Spaces open</span><strong>${active.length}<small> of ${spaces.length}</small></strong></div>
    <div><span>Seats taken</span><strong>${total ? Math.round(((total - open) / total) * 100) : 0}%<small> ${total - open} of ${total}</small></strong></div>
    <div><span>Booked today</span><strong>${bookedToday ?? "Not set up"}</strong></div>
    <div><span>Last count</span><strong>${latest ? timeAgo(new Date(latest).toISOString()) : "None yet"}</strong></div>
  </div>`;
}

function tileHtml(s) {
  const st = status(s);
  return `<article class="tile${s.is_active ? "" : " off"}" data-id="${s.id}">
    <header><img src="${esc(photo(s.image_url, 160))}" alt="" width="64" height="64"><div><h3>${esc(s.name)}</h3><p class="muted">${esc(s.location)}</p></div></header>
    ${setupDone ? `<label class="switch"><input type="checkbox" data-active${s.is_active ? " checked" : ""}><span>${s.is_active ? "Open to students" : "Closed"}</span></label>` : ""}
    ${s.is_active
      ? `<div class="count"><strong data-open>${s.open_seats}</strong><span>of ${s.total_seats} seats free</span><span class="status ${st.key}">${st.label}</span></div>
         <div class="steppers" role="group" aria-label="Change free seats for ${esc(s.name)}">${[-5, -1, 1, 5].map((n) => `<button type="button" data-step="${n}" aria-label="${n > 0 ? "Add" : "Remove"} ${Math.abs(n)} free">${n > 0 ? "+" : "−"}${Math.abs(n)}</button>`).join("")}</div>
         <p class="hint" data-msg>Updated ${timeAgo(s.last_updated)}</p>`
      : `<label class="field-sm">Reason shown to students<input data-note value="${esc(s.inactive_note || "")}" placeholder="For example: cleaning until 14:00" maxlength="120"></label>`}
    <div class="tile-foot"><button class="linkish" type="button" data-edit>Edit details</button></div>
  </article>`;
}

async function renderBoard() {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(+today + 864e5);
  const [audit, booked] = setupDone
    ? await Promise.all([
      sb.from("space_audit").select("*").order("created_at", { ascending: false }).limit(12),
      sb.from("bookings").select("id", { count: "exact", head: true }).eq("status", "confirmed").gte("starts_at", today.toISOString()).lt("starts_at", tomorrow.toISOString()),
    ])
    : [{ data: [] }, { count: null }];
  root.innerHTML = `${setupDone ? "" : `<div class="alert alert-error" style="margin-bottom:1.5rem">${SETUP_NOTE} Seat counting works now; closing spaces, photos, hours and bookings switch on after it.</div>`}
    ${statsHtml(booked.count)}
    <div class="staff-layout">
      <div><h2 class="b-sub">Live spaces</h2><div class="tiles" id="tiles">${spaces.map(tileHtml).join("")}</div></div>
      <aside class="panel audit"><h3>Recent changes</h3>${audit.data?.length
        ? `<ol>${audit.data.map((a) => `<li><b>${esc(a.space_name)}</b><span>${esc(a.summary)}</span><span class="hint">${a.actor ? esc(a.actor) + ", " : ""}${timeAgo(a.created_at)}</span></li>`).join("")}</ol>`
        : `<p class="muted">${setupDone ? "Changes you make show up here." : "The change log switches on with the database update above."}</p>`}</aside>
    </div>`;
}

const saveTimers = new Map();
function step(tile, n) {
  const s = byId(tile.dataset.id);
  s.open_seats = Math.max(0, Math.min(s.total_seats, s.open_seats + n));
  tile.querySelector("[data-open]").textContent = s.open_seats;
  const st = status(s), badge = tile.querySelector(".status");
  badge.className = `status ${st.key}`; badge.textContent = st.label;
  tile.querySelector("[data-msg]").textContent = "Saving...";
  // Several quick taps become one update, so requests cannot land out of order.
  clearTimeout(saveTimers.get(s.id));
  saveTimers.set(s.id, setTimeout(async () => {
    const value = s.open_seats;
    const { data, error } = await sb.from("study_spaces").update({ open_seats: value }).eq("id", s.id).select().single();
    const msg = tile.isConnected && tile.querySelector("[data-msg]");
    if (error || !data) { if (msg) msg.textContent = "Not saved: " + (error?.message || "this account cannot edit spaces."); return; }
    Object.assign(s, withDefaults(data));
    if (msg) msg.textContent = `Saved: ${value} free`;
  }, 500));
}

async function update(id, values, okText) {
  const { data, error } = await sb.from("study_spaces").update(values).eq("id", id).select().single();
  if (error || !data) { toast(needsSetup(error) ? SETUP_NOTE : "Not saved: " + (error?.message || "this account cannot edit spaces.")); return false; }
  Object.assign(byId(id), withDefaults(data));
  toast(okText);
  await renderBoard();
  return true;
}

// ---------- Add / edit dialog ----------

const blank = { id: "new", name: "", location: "", type: "quiet", total_seats: 20, open_seats: 20, has_wifi: true, has_outlets: true, has_whiteboard: false, is_accessible: false, description: "", directions: "", image_url: "", open_time: "07:00", close_time: "23:00", is_active: true, last_updated: new Date().toISOString() };
const check = (name, label, on) => `<label class="toggle"><input type="checkbox" name="${name}"${on ? " checked" : ""}><span>${label}</span></label>`;

function editorHtml(s, adding) {
  const extra = setupDone ? `
      <label class="wide">Description<textarea name="description" rows="3" maxlength="400">${esc(s.description || "")}</textarea></label>
      <label class="wide">Directions<textarea name="directions" rows="2" maxlength="300" placeholder="Take the lift to Level 2 and turn left past the issue desk.">${esc(s.directions || "")}</textarea></label>
      <label>Opens<input type="time" name="open_time" value="${s.open_time}" required></label>
      <label>Closes<input type="time" name="close_time" value="${s.close_time}" required></label>
      <label class="wide">Photo link<input type="url" name="image_url" value="${esc(s.image_url || "")}" placeholder="https://images.unsplash.com/..."></label>
      <div class="wide photo-pick" role="group" aria-label="Or pick a library photo">${[...PHOTOS.quiet, ...PHOTOS.group].map((u) => `<button type="button" data-photo="${u}"><img src="${photo(u, 160)}" alt="Use this photo" width="80" height="54"></button>`).join("")}</div>` : "";
  return `<form method="dialog" class="edit editor-grid" id="space-form" novalidate>
    <div class="editor-main">
      <h2 id="editor-title">${adding ? "Add a study space" : `Edit ${esc(s.name)}`}</h2>
      <div class="edit-grid">
        <label class="wide">Name<input name="name" value="${esc(s.name)}" required maxlength="80"></label>
        <label class="wide">Building and floor<input name="location" value="${esc(s.location)}" required maxlength="80" placeholder="Main Library, Level 2"></label>
        <fieldset class="wide"><legend>Type</legend><div class="seg"><label><input type="radio" name="type" value="quiet"${s.type === "quiet" ? " checked" : ""}><span>Quiet</span></label><label><input type="radio" name="type" value="group"${s.type === "group" ? " checked" : ""}><span>Group</span></label></div></fieldset>
        <label>Total seats<input type="number" name="total" min="1" max="500" step="1" value="${s.total_seats}" required></label>
        <label>Free seats now<input type="number" name="open" min="0" step="1" value="${s.open_seats}" required></label>
        ${extra}
        <fieldset class="wide"><legend>Facilities</legend><div class="toggles">${check("wifi", "Wi-Fi", s.has_wifi)}${check("outlets", "Power outlets", s.has_outlets)}${setupDone ? check("whiteboard", "Whiteboard", s.has_whiteboard) + check("accessible", "Step-free access", s.is_accessible) : ""}</div></fieldset>
      </div>
      <p class="msg" role="status" id="form-msg"></p>
      <div class="edit-actions">
        <button class="btn btn-primary" type="submit" value="save">${adding ? "Add study space" : "Save changes"}</button>
        <button class="btn btn-ghost" type="button" data-close>Cancel</button>
        ${adding ? "" : '<button class="btn btn-ghost danger" type="button" data-del>Delete space</button>'}
      </div>
    </div>
    <aside class="editor-preview"><h3>What students see</h3><div id="preview"></div></aside>
  </form>`;
}

function read(f, base) {
  const name = f.name.value.trim(), location = f.location.value.trim();
  const total = Number(f.total.value), open = Number(f.open.value);
  if (!name || !location) return { error: "Name and building are required." };
  if (f.total.value.trim() === "" || !Number.isInteger(total) || total < 1 || total > 500) return { error: "Total seats must be a whole number from 1 to 500." };
  if (f.open.value.trim() === "" || !Number.isInteger(open) || open < 0 || open > total) return { error: `Free seats must be a whole number from 0 to ${total}.` };
  const values = { name, location, type: f.type.value, total_seats: total, open_seats: open, has_wifi: f.wifi.checked, has_outlets: f.outlets.checked };
  if (setupDone) {
    const img = f.image_url.value.trim();
    if (img && !/^https:\/\//.test(img)) return { error: "The photo link must start with https://" };
    if (!f.open_time.value || !f.close_time.value || f.close_time.value <= f.open_time.value) return { error: "Closing time must be after opening time." };
    Object.assign(values, { description: f.description.value.trim() || null, directions: f.directions.value.trim() || null, image_url: img || null, open_time: f.open_time.value, close_time: f.close_time.value, has_whiteboard: f.whiteboard.checked, is_accessible: f.accessible.checked });
  }
  return { values: { ...base, ...values } };
}

function openEditor(s) {
  const adding = s.id === "new";
  dialog.innerHTML = editorHtml(s, adding);
  const f = document.getElementById("space-form"), msg = document.getElementById("form-msg");
  const preview = () => {
    const r = read(f, s);
    // Show the card even while a field is invalid, using what is typed so far.
    const v = r.values || { ...s, name: f.name.value || "Space name", location: f.location.value || "Building and floor" };
    document.getElementById("preview").innerHTML = spaceCard(withDefaults({ ...v, id: s.id, last_updated: new Date().toISOString() }));
  };
  preview();
  f.addEventListener("input", preview);
  f.addEventListener("click", async (e) => {
    const pick = e.target.closest("[data-photo]");
    if (pick) { f.image_url.value = pick.dataset.photo; preview(); return; }
    if (e.target.closest("[data-close]")) { dialog.close(); return; }
    if (e.target.closest("[data-del]")) {
      if (!confirm(`Delete ${s.name}? Students will no longer see it, and its bookings are removed.`)) return;
      const { data, error } = await sb.from("study_spaces").delete().eq("id", s.id).select();
      if (error || !data?.length) { msg.className = "msg err"; msg.textContent = "Not deleted: " + (error?.message || "this account cannot delete spaces."); return; }
      spaces = spaces.filter((x) => x.id !== s.id);
      dialog.close(); toast(`Deleted ${s.name}.`); renderBoard();
    }
  });
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const r = read(f, {});
    if (r.error) { msg.className = "msg err"; msg.textContent = r.error; return; }
    const btn = f.querySelector("[type=submit]");
    btn.disabled = true;
    const q = adding ? sb.from("study_spaces").insert(r.values) : sb.from("study_spaces").update(r.values).eq("id", s.id);
    const { data, error } = await q.select().single();
    btn.disabled = false;
    if (error || !data) { msg.className = "msg err"; msg.textContent = (adding ? "Not added: " : "Not saved: ") + (error?.message || "this account cannot edit spaces."); return; }
    if (adding) spaces.push(withDefaults(data)); else Object.assign(byId(s.id), withDefaults(data));
    spaces.sort((a, b) => a.name.localeCompare(b.name));
    dialog.close();
    toast(adding ? `Added ${data.name}. Students can see it now.` : `Saved ${data.name}.`);
    renderBoard();
  });
  dialog.showModal();
  f.name.focus();
}

// ---------- Start ----------

if (!me) {
  location.replace("/pages/login.html?next=/pages/admin.html");
} else if (me.role !== "admin") {
  root.innerHTML = `<div class="empty"><h3>Staff only</h3><p class="muted">Signed in as ${esc(me.email)} (role: ${esc(me.role)}). Only staff accounts can change study spaces.</p><p style="margin:1rem auto 0"><a class="btn btn-primary" href="/">Back to home</a></p></div>`;
} else {
  const { data, error } = await sb.from("study_spaces").select("*").order("name");
  if (error) root.innerHTML = '<div class="alert alert-error">Could not load study spaces. Check your connection and reload.</div>';
  else {
    setupDone = !data.length || "is_active" in data[0];
    spaces = data.map(withDefaults);
    await renderBoard();
    const add = document.getElementById("add");
    add.hidden = false;
    add.addEventListener("click", () => openEditor({ ...blank }));

    root.addEventListener("click", (e) => {
      const tile = e.target.closest(".tile");
      if (!tile) return;
      const stepBtn = e.target.closest("[data-step]");
      if (stepBtn) step(tile, Number(stepBtn.dataset.step));
      if (e.target.closest("[data-edit]")) openEditor({ ...byId(tile.dataset.id) });
    });
    root.addEventListener("change", (e) => {
      const tile = e.target.closest(".tile");
      if (!tile) return;
      const s = byId(tile.dataset.id);
      if (e.target.matches("[data-active]")) {
        const on = e.target.checked;
        update(s.id, { is_active: on }, on ? `${s.name} is open to students again.` : `${s.name} is closed. Students can no longer book it.`);
      }
      if (e.target.matches("[data-note]")) update(s.id, { inactive_note: e.target.value.trim() || null }, "Reason saved. Students see it on the space page.");
    });
  }
}
