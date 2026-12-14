import { sb } from "../lib/supabase.js";
import { mountHeader } from "../components/header.js";
import { spaceCard } from "../components/spaceCard.js";
import { getSavedIds, bindSave } from "../lib/saved.js";
import { withDefaults, filterSpaces } from "../lib/spaces.js";

const me = await mountHeader("saved");
if (!me) location.replace("/pages/login.html?next=/pages/saved.html");

const list = document.getElementById("saved-list");
const bar = document.getElementById("saved-filter");
const saved = await getSavedIds();
const emptyHtml = '<div class="empty"><h3>Nothing saved yet</h3><p class="muted">Press Save on any study space and it will be kept here.</p><p style="margin:1rem auto 0"><a class="btn btn-gold" href="/#spaces">Browse study spaces</a></p></div>';
const FILTERS = { all: {}, quiet: { type: "quiet" }, group: { type: "group" }, open: { open: true } };
let all = [];

function show() {
  const key = bar.querySelector("input:checked").value;
  const shown = filterSpaces(all, FILTERS[key]).filter((s) => saved.has(s.id) && (key !== "open" || s.is_active));
  list.innerHTML = shown.length
    ? shown.map((s) => spaceCard(s, true)).join("")
    : '<div class="empty"><h3>None of your saved spaces match</h3><p class="muted">Pick another filter above.</p></div>';
}

if (!saved.size) {
  list.innerHTML = emptyHtml;
} else {
  const { data, error } = await sb.from("study_spaces").select("*").in("id", [...saved]).order("name");
  if (error) list.innerHTML = '<div class="alert alert-error">Could not load your saved spaces.</div>';
  else {
    all = data.map(withDefaults);
    bar.hidden = false;
    bar.addEventListener("change", show);
    show();
  }
}

bindSave(list, me, saved, (id, on) => {
  if (on) return;
  list.querySelector(`[data-card="${id}"]`)?.remove();
  if (!saved.size) { list.innerHTML = emptyHtml; bar.hidden = true; }
});
