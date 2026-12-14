import QRCode from "qrcode";
import { mountHeader } from "../components/header.js";
import { detailsUrl } from "../components/spaceCard.js";
import { myBookings, cancelBooking, bookingCode } from "../lib/bookings.js";
import { withDefaults, photo } from "../lib/spaces.js";
import { esc, toast } from "../lib/utils.js";

const me = await mountHeader("bookings");
if (!me) location.replace("/pages/login.html?next=/pages/bookings.html");

const root = document.getElementById("bookings-root");
const hm = (d) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const date = (d) => d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
const when = (b) => `${date(b.start)}, ${hm(b.start)} to ${hm(b.end)}`;
let all = [];
let tab = "upcoming";

function countdown(b, now = Date.now()) {
  const mins = Math.round((b.start - now) / 60000);
  if (mins <= 0) return { text: `On now. Ends at ${hm(b.end)}.`, hot: true };
  if (mins <= 15) return { text: `Starts in ${mins} min. Check in now.`, hot: true };
  if (mins < 60) return { text: `Starts in ${mins} min`, hot: false };
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return { text: `Starts in ${hrs} hr ${mins % 60} min`, hot: false };
  return { text: `Starts ${date(b.start)}`, hot: false };
}

const empty = (title, text) => `<div class="empty"><h3>${title}</h3><p class="muted">${text}</p><p style="margin:1rem auto 0"><a class="btn btn-primary" href="/#spaces">Find a seat to book</a></p></div>`;

function passHtml(b) {
  const s = b.space, c = countdown(b), code = bookingCode(b.id);
  return `<article class="pass" data-id="${b.id}">
    <p class="pass-banner${c.hot ? " hot" : ""}" id="countdown">${c.text}</p>
    <div class="pass-body">
      <div class="pass-info">
        <img src="${esc(photo(s.image_url, 640))}" alt="" width="640" height="360" loading="lazy">
        <h2><a href="${detailsUrl(s)}">${esc(s.name)}</a></h2>
        <p class="muted">${esc(s.location)}</p>
        <dl><div><dt>When</dt><dd>${when(b)}</dd></div><div><dt>Space</dt><dd>${s.type === "quiet" ? "Quiet study" : "Group study"}</dd></div>${s.directions ? `<div><dt>Getting there</dt><dd class="dir">${esc(s.directions)}</dd></div>` : ""}</dl>
      </div>
      <div class="pass-code">
        <canvas id="qr" width="168" height="168" aria-hidden="true"></canvas>
        <p><span class="hint">Booking code</span><strong>${code}</strong></p>
        <p class="hint">Staff scan this or type the code.</p>
      </div>
    </div>
    <div class="pass-foot"><p class="hint">Free to cancel until ${hm(b.start)} on ${b.start.toLocaleDateString(undefined, { day: "numeric", month: "short" })}.</p>
      ${b.start > Date.now() ? `<button class="btn btn-ghost" type="button" data-cancel="${b.id}">Cancel booking</button>` : ""}</div>
  </article>`;
}

function rowHtml(b, past) {
  const s = b.space;
  const label = b.status === "cancelled" ? '<span class="status full">Cancelled</span>' : past ? '<span class="status free">Completed</span>' : "";
  return `<li class="b-row" data-id="${b.id}">
    <img src="${esc(photo(s.image_url, 240))}" alt="" width="120" height="80" loading="lazy">
    <div><h3><a href="${detailsUrl(s)}">${esc(s.name)}</a></h3><p class="muted">${when(b)}</p>${past ? "" : `<p class="hint">Code ${bookingCode(b.id)}</p>`}</div>
    <div class="b-row-end">${label}${past ? `<a class="btn btn-ghost btn-sm" href="${detailsUrl(s)}">Book again</a>`
      : `<button class="btn btn-ghost btn-sm" type="button" data-cancel="${b.id}">Cancel</button>`}</div>
  </li>`;
}

function render() {
  const now = Date.now();
  const upcoming = all.filter((b) => b.status === "confirmed" && b.end > now);
  const past = all.filter((b) => b.status === "cancelled" || b.end <= now).reverse();
  if (tab === "past") {
    root.innerHTML = past.length ? `<ul class="b-list">${past.map((b) => rowHtml(b, true)).join("")}</ul>` : empty("No past bookings", "Sessions you finish or cancel are listed here.");
    return;
  }
  if (!upcoming.length) { root.innerHTML = empty("No upcoming bookings", "Pick a study space and book a 90-minute slot. Your pass will show up here."); return; }
  const [next, ...rest] = upcoming;
  root.innerHTML = `<div class="b-layout">${passHtml(next)}
    <div>${rest.length ? `<h2 class="b-sub">Later</h2><ul class="b-list">${rest.map((b) => rowHtml(b, false)).join("")}</ul>` : ""}
      <div class="panel b-more"><h3>Need another seat?</h3><p class="muted">You can hold one booking per time slot, up to 3 days ahead.</p><a class="btn btn-primary" href="/#spaces">Browse study spaces</a></div></div></div>`;
  QRCode.toCanvas(document.getElementById("qr"), bookingCode(next.id), { width: 168, margin: 1, color: { dark: "#14213D", light: "#FFFFFF" } });
}

document.getElementById("tabs").addEventListener("change", (e) => { tab = e.target.value; render(); });

root.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-cancel]");
  if (!btn) return;
  const b = all.find((x) => x.id === btn.dataset.cancel);
  if (!confirm(`Cancel your booking at ${b.space.name}, ${when(b)}? The seat goes back to other students.`)) return;
  btn.disabled = true;
  const { error } = await cancelBooking(b.id);
  if (error) { btn.disabled = false; toast(error); return; }
  b.status = "cancelled";
  toast("Booking cancelled. The seat is free for others.");
  render();
});

if (me) {
  const { bookings, error } = await myBookings();
  if (error) root.innerHTML = `<div class="alert alert-error">${esc(error)}</div>`;
  else {
    all = bookings.filter((b) => b.study_spaces).map((b) => ({ ...b, space: withDefaults(b.study_spaces), start: new Date(b.starts_at), end: new Date(b.ends_at) }));
    render();
    // Keep the countdown current while the page is open.
    setInterval(() => {
      const el = document.getElementById("countdown");
      const b = el && all.find((x) => x.id === el.closest(".pass").dataset.id);
      if (!b) return;
      if (b.end <= Date.now()) { render(); return; }
      const c = countdown(b);
      el.textContent = c.text;
      el.classList.toggle("hot", c.hot);
    }, 30000);
  }
}
