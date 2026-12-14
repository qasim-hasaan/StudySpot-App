import { sb, configured } from "../lib/supabase.js";
import { mountHeader } from "../components/header.js";
import { spaceCard, status } from "../components/spaceCard.js";
import { getSavedIds, bindSave } from "../lib/saved.js";
import { filterSpaces, sortSpaces, bestBet, mapTiles, withDefaults } from "../lib/spaces.js";
import { esc } from "../lib/utils.js";

const me = await mountHeader("home");
document.getElementById("join").hidden = !!me;
const saved = me ? await getSavedIds() : new Set();

const $ = (id) => document.getElementById(id);
const list = $("spaces-list"), input = $("q"), filters = $("filters"), count = $("result-count"), clear = $("clear");
const state = { term: "", type: "all", open: false, wifi: false, outlets: false, sort: "open" };
let all = [];
let raw = ""; // last response, to skip re-rendering when nothing changed
let seen = new Map(); // id -> open seats at the last fetch, to highlight what changed
let fetchedAt = 0;
let intro = true;

const calm = matchMedia("(prefers-reduced-motion: reduce)");
// Cards slide to their new places when the user filters or sorts.
const animate = (fn) => (document.startViewTransition && !calm.matches ? document.startViewTransition(fn) : fn());

function renderMap(changed) {
  $("stat-open").textContent = all.reduce((n, s) => n + s.open_seats, 0);
  $("rooms").innerHTML = mapTiles(all).map(([s, wide], i) => {
    const st = status(s);
    return `<a class="room ${st.key}${wide ? " wide" : ""}${changed.has(s.id) ? " bump" : ""}" style="--i:${i}" href="#space-${s.id}" aria-label="${esc(s.name)}: ${s.open_seats} of ${s.total_seats} seats open, ${st.label}"><b>${s.open_seats}</b><span>${esc(s.name)}</span></a>`;
  }).join("");
  const best = bestBet(all);
  $("best").innerHTML = best
    ? `Best bet right now: <a href="#space-${best.id}">${esc(best.name)}</a>, with ${best.open_seats} of ${best.total_seats} seats free.`
    : "Every space is full right now. Seat counts update as people leave.";
  if (intro) { $("rooms").classList.add("intro"); setTimeout(() => $("rooms").classList.remove("intro"), 1600); intro = false; }
}

function renderList(changed = new Set()) {
  const shown = sortSpaces(filterSpaces(all, state), state.sort);
  const filtered = shown.length !== all.length || state.term || state.type !== "all" || state.open || state.wifi || state.outlets;
  count.textContent = filtered ? `Showing ${shown.length} of ${all.length} spaces` : `${all.length} spaces`;
  clear.hidden = !filtered;
  list.innerHTML = shown.length
    ? shown.map((s) => spaceCard(s, saved.has(s.id))).join("")
    : '<div class="empty"><h3>No study spaces match</h3><p class="muted">Try another keyword or turn off a filter.</p><p style="margin:1rem auto 0"><button class="btn btn-primary" type="button" data-clear>Clear filters</button></p></div>';
  changed.forEach((id) => list.querySelector(`[data-card="${id}"] .seats`)?.classList.add("bump"));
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
  tick();
  if (JSON.stringify(data) === raw) return;
  raw = JSON.stringify(data);
  const changed = new Set(data.filter((s) => seen.has(s.id) && seen.get(s.id) !== s.open_seats).map((s) => s.id));
  // Spaces staff have closed are hidden from students on the home page.
  all = data.map(withDefaults).filter((s) => s.is_active);
  seen = new Map(data.map((s) => [s.id, s.open_seats]));
  renderMap(changed);
  renderList(changed);
}

function tick() {
  if (!fetchedAt) return;
  const secs = Math.round((Date.now() - fetchedAt) / 1000);
  $("live-text").textContent = secs < 10 ? "Live, updated just now" : secs < 60 ? `Live, updated ${secs}s ago` : `Updated ${Math.floor(secs / 60)} min ago`;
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
setInterval(tick, 5000);
if (configured) {
  // Students see admin updates within seconds: realtime push plus a polling fallback.
  sb.channel("spaces-live").on("postgres_changes", { event: "*", schema: "public", table: "study_spaces" }, refresh).subscribe();
  setInterval(refresh, 15000);
}
