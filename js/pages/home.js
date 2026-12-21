import { sb, configured } from "../lib/supabase.js";
import { mountHeader } from "../components/header.js";
import { seatPlan, seatUpdateText, spaceCard, status } from "../components/spaceCard.js";
import { getSavedIds, bindSave } from "../lib/saved.js";
import { demoSeatSnapshot, filterSpaces, sortSpaces, bestBet, mapTiles, withDefaults } from "../lib/spaces.js";
import { esc, timeAgo } from "../lib/utils.js";

const me = await mountHeader("home");
document.getElementById("join").hidden = !!me;
const saved = me ? await getSavedIds() : new Set();

const $ = (id) => document.getElementById(id);
const list = $("spaces-list"), input = $("q"), filters = $("filters"), count = $("result-count"), clear = $("clear");
const state = { term: "", type: "all", open: false, wifi: false, outlets: false, sort: "open" };
let all = [];
let source = [];
let raw = ""; // last response, to skip re-rendering when nothing changed
let simulated = false;
let fetchedAt = 0;
let intro = true;

const calm = matchMedia("(prefers-reduced-motion: reduce)");
// Cards slide to their new places when the user filters or sorts.
const animate = (fn) => (document.startViewTransition && !calm.matches ? document.startViewTransition(fn) : fn());
const visibleSpaces = () => sortSpaces(filterSpaces(all, state), state.sort);
const availability = (now) => source.map((s) => withDefaults(demoSeatSnapshot(s, now))).filter((s) => s.is_active);
const roomLabel = (s, st) => `${s.name}: ${s.open_seats} of ${s.total_seats} seats open, ${st.label}`;
const cardFor = (id) => list.querySelector(`[data-card="${CSS.escape(String(id))}"]`);

function bump(el) {
  if (!el || calm.matches) return;
  el.classList.add("bump");
  el.addEventListener("animationend", () => el.classList.remove("bump"), { once: true });
}

function updateTotals() {
  $("stat-open").textContent = all.reduce((n, s) => n + s.open_seats, 0);
  const best = bestBet(all), box = $("best");
  const link = box.querySelector("a");
  if (best && link?.hash === `#space-${best.id}`) {
    box.querySelector("span").textContent = `${best.open_seats} of ${best.total_seats}`;
  } else {
    box.innerHTML = best
      ? `Best bet right now: <a href="#space-${best.id}">${esc(best.name)}</a>, with <span>${best.open_seats} of ${best.total_seats}</span> seats free.`
      : "Every space is full right now. Check back for updates.";
  }
}

function renderMap(changed) {
  $("rooms").innerHTML = mapTiles(all).map(([s, wide], i) => {
    const st = status(s);
    return `<a class="room ${st.key}${wide ? " wide" : ""}" style="--i:${i}" href="#space-${s.id}" aria-label="${esc(roomLabel(s, st))}"><b>${s.open_seats}</b><span>${esc(s.name)}</span></a>`;
  }).join("");
  changed.forEach((id) => bump($("rooms").querySelector(`[href="#space-${CSS.escape(String(id))}"]`)));
  updateTotals();
  if (intro) { $("rooms").classList.add("intro"); setTimeout(() => $("rooms").classList.remove("intro"), 1600); intro = false; }
}

function renderList(changed = new Set()) {
  const shown = visibleSpaces();
  const filtered = shown.length !== all.length || state.term || state.type !== "all" || state.open || state.wifi || state.outlets;
  count.textContent = filtered ? `Showing ${shown.length} of ${all.length} spaces` : `${all.length} spaces`;
  clear.hidden = !filtered;
  list.innerHTML = shown.length
    ? shown.map((s) => spaceCard(s, saved.has(s.id))).join("")
    : '<div class="empty"><h3>No study spaces match</h3><p class="muted">Try another keyword or turn off a filter.</p><p style="margin:1rem auto 0"><button class="btn btn-primary" type="button" data-clear>Clear filters</button></p></div>';
  changed.forEach((id) => bump(cardFor(id)?.querySelector(".seats")));
}

function updateDemo(now) {
  const next = availability(now);
  const changed = next.filter((s, i) => s.open_seats !== all[i].open_seats);
  all = next;
  if (!changed.length) return;

  for (const s of changed) {
    const st = status(s);
    const room = $("rooms").querySelector(`[href="#space-${CSS.escape(String(s.id))}"]`);
    room.classList.remove("free", "filling", "full");
    room.classList.add(st.key);
    room.setAttribute("aria-label", roomLabel(s, st));
    room.querySelector("b").textContent = s.open_seats;
    bump(room);

    const card = cardFor(s.id);
    if (!card) continue;
    const badge = card.querySelector(".status"), seats = card.querySelector(".seats");
    badge.className = `status ${st.key}`;
    badge.textContent = st.label;
    card.querySelector(".seatplan").outerHTML = seatPlan(s.open_seats, s.total_seats);
    seats.querySelector("strong").textContent = s.open_seats;
    bump(seats);
  }
  updateTotals();

  // Keep existing cards and their controls in place whenever possible.
  const shown = visibleSpaces(), cards = shown.map((s) => cardFor(s.id));
  if (cards.length !== list.children.length || cards.some((card) => !card)) {
    renderList(new Set(changed.map((s) => s.id)));
    return;
  }
  const focused = document.activeElement;
  cards.forEach((card, i) => {
    if (card !== list.children[i]) list.insertBefore(card, list.children[i]);
  });
  if (list.contains(focused) && focused !== document.activeElement) focused.focus({ preventScroll: true });
}

async function refresh() {
  if (!configured) {
    list.innerHTML = '<div class="empty"><h3>Connect Supabase to see study spaces</h3><p class="muted">Add your project URL and key in js/config.js, then reload.</p></div>';
    return;
  }
  const { data, error } = await sb.from("study_spaces").select("*").order("name");
  if (error) {
    // Keep showing the last good counts if a background refresh fails.
    if (!all.length) list.innerHTML = '<div class="empty"><h3>Could not load study spaces</h3><p class="muted">Check your connection, then reload the page.</p></div>';
    return;
  }
  fetchedAt = Date.now();
  const snapshot = JSON.stringify(data);
  if (snapshot === raw) return;
  raw = snapshot;
  source = data;
  const seen = new Map(all.map((s) => [s.id, s.open_seats]));
  // Spaces staff have closed are hidden from students on the home page.
  all = availability(fetchedAt);
  simulated = all.some((s) => s.simulated_seats);
  $("demo-counts").hidden = !simulated;
  const changed = new Set(all.filter((s) => seen.has(s.id) && seen.get(s.id) !== s.open_seats).map((s) => s.id));
  renderMap(changed);
  renderList(changed);
  tick();
}

function tick() {
  if (!fetchedAt) return;
  const now = Date.now();
  if (simulated) updateDemo(now);
  const latest = simulated
    ? all.reduce((last, s) => s.simulated_seats ? Math.max(last, Date.parse(s.last_updated)) : last, 0)
    : fetchedAt;
  const freshness = simulated ? "Demo live, updated" : now - latest < 60000 ? "Live, updated" : "Updated";
  $("live-text").textContent = `${freshness} ${timeAgo(latest, now)}`;
  all.forEach((s) => {
    const label = cardFor(s.id)?.querySelector("[data-seat-update]");
    const text = seatUpdateText(s, now);
    if (label && label.textContent !== text) label.textContent = text;
  });
}

function resetFilters() {
  filters.reset();
  input.value = "";
  Object.assign(state, { term: "", type: "all", open: false, wifi: false, outlets: false, sort: "open" });
  animate(() => renderList());
}

bindSave(list, me, saved);
list.addEventListener("click", (e) => { if (e.target.closest("[data-clear]")) resetFilters(); });
clear.addEventListener("click", resetFilters);
filters.addEventListener("change", () => {
  const f = new FormData(filters);
  Object.assign(state, { type: f.get("type"), sort: f.get("sort"), open: f.has("open"), wifi: f.has("wifi"), outlets: f.has("outlets") });
  animate(() => renderList());
});
input.addEventListener("input", () => { state.term = input.value; renderList(); });
$("search-form").addEventListener("submit", (e) => { e.preventDefault(); state.term = input.value; renderList(); $("spaces").scrollIntoView(); });
$("quick").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  input.value = state.term = b.textContent;
  animate(() => renderList());
  $("spaces").scrollIntoView();
});

refresh();
setInterval(tick, 1000);
if (configured) {
  // Students see admin updates within seconds: realtime push plus a polling fallback.
  sb.channel("spaces-live").on("postgres_changes", { event: "*", schema: "public", table: "study_spaces" }, refresh).subscribe();
  setInterval(refresh, 15000);
}
