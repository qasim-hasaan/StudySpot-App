import { esc, timeAgo } from "../lib/utils.js";

// Under a quarter of seats left counts as filling up.
export function status(s) {
  if (s.open_seats <= 0) return { key: "full", label: "Full" };
  if (s.open_seats / s.total_seats < 0.25) return { key: "filling", label: "Filling up" };
  return { key: "free", label: "Plenty of room" };
}

// One dot per seat; open rings are free seats.
// shortcut: spaces over 60 seats are drawn at 60 dots in proportion, fine for campus rooms.
export function seatPlan(open, total) {
  const n = Math.min(total, 60);
  const free = Math.round((open / total) * n) || (open > 0 ? 1 : 0);
  return `<div class="seatplan${open <= 0 ? " full" : ""}" aria-hidden="true">${"<i class=free></i>".repeat(free)}${"<i></i>".repeat(n - free)}</div>`;
}

export function spaceCard(s, saved = false) {
  const amenities = [s.has_wifi && "Wi-Fi", s.has_outlets && "Power outlets"].filter(Boolean);
  const st = status(s);
  return `<article class="card" id="space-${s.id}" data-card="${s.id}" style="view-transition-name:s-${s.id}">
    <header><div><h3>${esc(s.name)}</h3><p class="muted">${esc(s.location)}</p></div><span class="badge ${s.type === "quiet" ? "" : "group"}">${s.type === "quiet" ? "Quiet" : "Group"}</span></header>
    ${seatPlan(s.open_seats, s.total_seats)}
    <div class="seats"><strong>${s.open_seats}</strong><span>of ${s.total_seats} seats open</span><span class="status ${st.key}">${st.label}</span></div>
    <div class="chips">${amenities.map((a) => `<span>${a}</span>`).join("") || "<span>No extras listed</span>"}</div>
    <div class="card-foot"><span class="updated">Updated ${timeAgo(s.last_updated)}</span>
      <button class="save-btn${saved ? " on" : ""}" type="button" data-id="${s.id}" aria-pressed="${saved}">${saved ? "Saved" : "Save"}</button></div>
  </article>`;
}
