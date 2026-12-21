import { sb, configured } from "../lib/supabase.js";
import { mountHeader } from "../components/header.js";
import { status, seatPlan, seatUpdateText, amenities } from "../components/spaceCard.js";
import { getSavedIds, bindSave } from "../lib/saved.js";
import { demoSeatSnapshot, withDefaults, openState, slotsFor, photo } from "../lib/spaces.js";
import { slotCounts, createBooking, bookingCode, needsSetup, SETUP_NOTE, LOCAL_BOOKING_NOTE } from "../lib/bookings.js";
import { esc, toast } from "../lib/utils.js";

const me = await mountHeader("home");
const root = document.getElementById("detail");
const id = new URLSearchParams(location.search).get("id");

const day = (offset) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + offset); return d; };
const dayLabel = (offset) => (offset === 0 ? "Today" : offset === 1 ? "Tomorrow" : day(offset).toLocaleDateString(undefined, { weekday: "long" }));
const hm = (d) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const notFound = (title, text) => {
  root.innerHTML = `<div class="empty" style="margin:3rem 0"><h3>${title}</h3><p class="muted">${text}</p><p style="margin:1rem auto 0"><a class="btn btn-primary" href="/#spaces">Browse study spaces</a></p></div>`;
};

let s;
const pick = { offset: 0, slot: null };

function renderSpace() {
  const st = status(s), hours = openState(s);
  document.title = `${s.name} | StudySpot`;
  root.innerHTML = `
    <a class="back" href="/#spaces">Back to study spaces</a>
    <div class="detail-head">
      <div>
        <div class="tags"><span class="badge ${s.type === "quiet" ? "" : "group"}">${s.type === "quiet" ? "Quiet study" : "Group study"}</span><span class="status ${st.key}" id="d-status">${st.label}</span></div>
        <h1>${esc(s.name)}</h1>
        <p class="muted detail-loc">${esc(s.location)}</p>
      </div>
      <div class="detail-actions" id="actions">
        <button class="save-btn" type="button" data-id="${s.id}" aria-pressed="false">Save</button>
        <button class="btn btn-ghost btn-sm" type="button" id="share">Share</button>
      </div>
    </div>
    <div class="detail-grid">
      <div class="detail-main">
        <figure class="detail-photo"><img src="${esc(photo(s.image_url, 1600))}" srcset="${esc(photo(s.image_url, 900))} 900w, ${esc(photo(s.image_url, 1600))} 1600w" sizes="(max-width: 900px) 100vw, 60vw" alt="${esc(s.name)}" width="1600" height="900"></figure>
        <p class="detail-desc">${esc(s.description)}</p>
        <div class="facts">
          <section class="fact"><h2>${s.simulated_seats ? "Simulated seats" : "Live seats"}</h2><p class="fact-big"><strong id="d-open">${s.open_seats}</strong> of <span id="d-total">${s.total_seats}</span> open</p><div id="d-plan">${seatPlan(s.is_active ? s.open_seats : 0, s.total_seats)}</div><p class="hint" id="d-updated">${seatUpdateText(s)}</p></section>
          <section class="fact"><h2>Today's hours</h2><p class="fact-big"><strong>${s.open_time}</strong> to <strong>${s.close_time}</strong></p><p><span class="status ${hours.open ? "free" : "full"}">${hours.open ? "Open now" : "Closed now"}</span> <span class="hint">${hours.label}</span></p></section>
          <section class="fact"><h2>Noise</h2><p class="fact-big"><strong>${s.type === "quiet" ? "Silent" : "Talking is fine"}</strong></p><p class="hint">${s.type === "quiet" ? "Phones on silent, no calls." : "Good for project teams and revision groups."}</p></section>
        </div>
        <section class="panel"><h3>Facilities</h3>
          <ul class="facilities">${amenities(s).map((a) => `<li>${a}</li>`).join("") || '<li class="muted">No extras listed</li>'}</ul></section>
        <section class="panel"><h3>Where to find it</h3><p><strong>${esc(s.location)}</strong></p>${s.directions ? `<p class="muted">${esc(s.directions)}</p>` : ""}</section>
      </div>
      <aside class="book panel" id="book" aria-labelledby="book-title"></aside>
    </div>`;
  document.getElementById("share").addEventListener("click", share);
}

async function share() {
  const data = { title: s.name, text: `${s.name}: ${s.open_seats} of ${s.total_seats} seats open on StudySpot`, url: location.href };
  if (navigator.share) { try { await navigator.share(data); } catch { /* user closed the share sheet */ } return; }
  await navigator.clipboard.writeText(location.href);
  toast("Link copied. Paste it anywhere to share this space.");
}

async function renderBooking() {
  const box = document.getElementById("book");
  const head = `<h2 id="book-title">Book a seat</h2><p class="muted">90-minute slots, up to 3 days ahead.</p>`;
  if (!s.is_active) {
    box.innerHTML = `${head}<div class="alert alert-error">This space is closed for now${s.inactive_note ? `: ${esc(s.inactive_note)}` : "."} Bookings reopen when staff switch it back on.</div>`;
    return;
  }
  const from = day(pick.offset), to = day(pick.offset + 1);
  const slots = slotsFor(from, s);
  const res = await slotCounts(s.id, from, to, s.total_seats);
  const setup = needsSetup(res.error);
  const counts = res.counts || new Map();
  const left = (slot) => s.total_seats - (counts.get(+slot.start) || 0);
  if (pick.slot && !slots.some((x) => +x.start === +pick.slot && !x.past && left(x) > 0)) pick.slot = null;

  box.innerHTML = `${head}
    <fieldset class="days"><legend>Day</legend>${[0, 1, 2].map((o) => `<label><input type="radio" name="day" value="${o}"${o === pick.offset ? " checked" : ""}><span><b>${dayLabel(o)}</b>${day(o).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span></label>`).join("")}</fieldset>
    <fieldset class="slots"><legend>Time</legend>${slots.map((x) => {
      const n = left(x), off = x.past || n <= 0 || setup;
      return `<label class="${off ? "off" : ""}"><input type="radio" name="slot" value="${+x.start}"${off ? " disabled" : ""}${+x.start === +pick.slot ? " checked" : ""}><span><b>${hm(x.start)}</b>to ${hm(x.end)}<br>${x.past ? "Already started" : setup ? "Not bookable yet" : n <= 0 ? "Fully booked" : `${n} of ${s.total_seats} seats left`}</span></label>`;
    }).join("") || '<p class="muted">No slots fit inside today\'s opening hours.</p>'}</fieldset>
    ${setup ? `<div class="alert alert-error">${SETUP_NOTE}</div>` : ""}
    ${res.demo ? `<p class="hint">${LOCAL_BOOKING_NOTE}</p>` : ""}
    <p class="policy">Check in at the desk within 15 minutes of your start time with your booking code, or the seat goes to walk-in students.</p>
    ${me
      ? `<button class="btn btn-primary btn-block" id="confirm" type="button"${pick.slot && !setup ? "" : " disabled"}>${pick.slot ? `Book ${dayLabel(pick.offset).toLowerCase()} at ${hm(new Date(pick.slot))}` : "Pick a time to book"}</button>`
      : `<a class="btn btn-primary btn-block" href="/pages/login.html?next=${encodeURIComponent(location.pathname + location.search)}">Log in to book</a>`}
    <div id="book-msg" class="alert" role="alert" hidden></div>`;
}

// Listeners sit on the page container, which survives re-renders of the panel.
function bindBooking() {
  root.addEventListener("change", (e) => {
    if (e.target.name === "day") { pick.offset = Number(e.target.value); pick.slot = null; renderBooking(); }
    if (e.target.name === "slot") { pick.slot = Number(e.target.value); renderBooking(); }
  });
  root.addEventListener("click", async (e) => {
    const btn = e.target.closest("#confirm");
    const box = document.getElementById("book");
    if (!btn || !pick.slot) return;
    btn.disabled = true;
    btn.textContent = "Booking...";
    const { booking, error } = await createBooking(s.id, new Date(pick.slot), s.total_seats);
    if (error) {
      await renderBooking();
      const m = document.getElementById("book-msg");
      m.textContent = error; m.className = "alert alert-error"; m.hidden = false;
      return;
    }
    toast("Booked. Your pass is on My bookings.");
    const start = new Date(booking.starts_at), end = new Date(booking.ends_at);
    box.innerHTML = `<h2 id="book-title">You're booked</h2>
      <div class="pass-mini"><span class="hint">Booking code</span><strong>${bookingCode(booking.id)}</strong>
      <p>${esc(s.name)}<br>${start.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" })}, ${hm(start)} to ${hm(end)}</p></div>
      ${s.directions ? `<p class="hint"><strong>Getting there:</strong> ${esc(s.directions)}</p>` : ""}
      <p class="policy">Show this code at the desk within 15 minutes of your start time.</p>
      <a class="btn btn-primary btn-block" href="/pages/bookings.html">See my bookings</a>
      <button class="btn btn-ghost btn-block" type="button" id="again" style="margin-top:.6rem">Book another slot</button>`;
    document.getElementById("again").addEventListener("click", () => { pick.slot = null; renderBooking(); });
  });
}

function updateSeats() {
  document.getElementById("d-open").textContent = s.open_seats;
  document.getElementById("d-total").textContent = s.total_seats;
  document.getElementById("d-plan").innerHTML = seatPlan(s.is_active ? s.open_seats : 0, s.total_seats);
  const st = status(s), el = document.getElementById("d-status");
  el.className = `status ${st.key}`;
  el.textContent = st.label;
}

function updateSeatTime() {
  const label = document.getElementById("d-updated"), text = seatUpdateText(s);
  if (label.textContent !== text) label.textContent = text;
}

if (!configured) notFound("Connect Supabase to see this space", "Add your project URL and key in js/config.js, then reload.");
else if (!id) notFound("No study space picked", "Choose a space from the list to see its details and book a seat.");
else {
  const { data, error } = await sb.from("study_spaces").select("*").eq("id", id).maybeSingle();
  if (error || !data) notFound("This study space was not found", "It may have been removed. Pick another space from the list.");
  else {
    let source = data;
    s = withDefaults(demoSeatSnapshot(source));
    renderSpace();
    const saved = me ? await getSavedIds() : new Set();
    const sv = document.querySelector("#actions .save-btn");
    if (saved.has(s.id)) { sv.classList.add("on"); sv.setAttribute("aria-pressed", "true"); sv.textContent = "Saved"; }
    bindSave(document.getElementById("actions"), me, saved);
    bindBooking();
    renderBooking();
    setInterval(() => {
      if (s.simulated_seats) {
        const next = demoSeatSnapshot(source);
        const changed = next.open_seats !== s.open_seats;
        s = withDefaults(next);
        if (changed) updateSeats();
      }
      updateSeatTime();
    }, 1000);
    // Keep the live seat count current while the page is open.
    sb.channel(`space-${s.id}`).on("postgres_changes", { event: "UPDATE", schema: "public", table: "study_spaces", filter: `id=eq.${s.id}` }, ({ new: row }) => {
      const wasActive = s.is_active;
      const wasSimulated = s.simulated_seats;
      source = row;
      s = withDefaults(demoSeatSnapshot(source));
      if (wasActive !== s.is_active || wasSimulated !== s.simulated_seats) { renderSpace(); bindSave(document.getElementById("actions"), me, saved); renderBooking(); return; }
      updateSeats();
      updateSeatTime();
    }).subscribe();
  }
}
