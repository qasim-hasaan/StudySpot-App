import { sb, configured } from "../lib/supabase.js";
import { mountHeader } from "../components/header.js";
import { spaceCard, status } from "../components/spaceCard.js";
import { getSavedIds, bindSave } from "../lib/saved.js";
import { esc } from "../lib/utils.js";

const me = await mountHeader("home");
document.getElementById("join").hidden = !!me;
const saved = me ? await getSavedIds() : new Set();

const list = document.getElementById("spaces-list");
const input = document.getElementById("q");
const form = document.getElementById("search-form");
const count = document.getElementById("result-count");
let term = "";
let timer;

// Floor-plan order for a 3-column map: the biggest rooms get 2-wide tiles, each paired
// with a 1-wide tile (sides alternating), so every row fills with no gaps.
function mapTiles(spaces) {
  const n = spaces.length;
  let w = (3 - (n % 3)) % 3;
  if (w === 0 && n >= 6) w = 3;
  if (n < 3) w = 0;
  const bySize = [...spaces].sort((a, b) => b.total_seats - a.total_seats);
  const wide = new Set(bySize.slice(0, w));
  const big = spaces.filter((s) => wide.has(s));
  const small = spaces.filter((s) => !wide.has(s));
  const out = [];
  big.forEach((s, i) => { const pair = [[s, true], [small.shift(), false]]; out.push(...(i % 2 ? pair.reverse() : pair)); });
  return out.concat(small.map((s) => [s, false]));
}

async function load() {
  if (!configured) {
    list.innerHTML = '<div class="empty"><h3>Connect Supabase to see study spaces</h3><p class="muted">Add your project URL and key in js/config.js, then reload.</p></div>';
    return;
  }
  let q = sb.from("study_spaces").select("*").order("name");
  const t = term.trim().replace(/[%,()*\\]/g, " ").trim();
  if (t) q = q.or(`name.ilike.%${t}%,type.ilike.%${t}%,location.ilike.%${t}%`);
  const { data, error } = await q;
  if (error) {
    list.innerHTML = '<div class="empty"><h3>Could not load study spaces</h3><p class="muted">Check your connection and try again.</p></div>';
    return;
  }
  count.textContent = t ? `${data.length} found` : `${data.length} spaces`;
  if (!t) {
    // The campus map shows every space, so it only refreshes from an unfiltered load.
    document.getElementById("stat-open").textContent = data.reduce((n, s) => n + s.open_seats, 0);
    document.getElementById("rooms").innerHTML = mapTiles(data).map(([s, wide]) => {
      const st = status(s);
      return `<a class="room ${st.key}${wide ? " wide" : ""}" href="#space-${s.id}" aria-label="${esc(s.name)}: ${s.open_seats} of ${s.total_seats} seats open, ${st.label}"><b>${s.open_seats}</b><span>${esc(s.name)}</span></a>`;
    }).join("");
  }
  list.innerHTML = data.length
    ? data.map((s) => spaceCard(s, saved.has(s.id))).join("")
    : '<div class="empty"><h3>No study spaces found</h3><p class="muted">Try a different keyword, or clear the search to see every space.</p></div>';
}

bindSave(list, me, saved);
form.addEventListener("submit", (e) => { e.preventDefault(); term = input.value; load(); });
document.getElementById("quick").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  input.value = term = b.textContent;
  load();
  document.getElementById("spaces").scrollIntoView();
});
input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => { term = input.value; load(); }, 250); });

load();
if (configured) {
  // Students see admin updates within seconds: realtime push plus a polling fallback.
  sb.channel("spaces-live").on("postgres_changes", { event: "*", schema: "public", table: "study_spaces" }, load).subscribe();
  setInterval(load, 15000);
}
