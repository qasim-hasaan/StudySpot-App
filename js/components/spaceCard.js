import { esc, timeAgo } from "../lib/utils.js";
import { photo } from "../lib/spaces.js";

// Under a quarter of seats left counts as filling up. Closed spaces (staff switched them off) come first.
export function status(s) {
  if (s.is_active === false) return { key: "full", label: "Closed" };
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

export function amenities(s) {
  return [s.has_wifi && "Wi-Fi", s.has_outlets && "Power outlets", s.has_whiteboard && "Whiteboard", s.is_accessible && "Step-free access"].filter(Boolean);
}

export const detailsUrl = (s) => `/pages/space.html?id=${encodeURIComponent(s.id)}`;

export const seatUpdateText = (s, now) => `${s.simulated_seats ? "Demo, updated" : "Updated"} ${timeAgo(s.last_updated, now)}`;

// `s` must already have gone through withDefaults() so it has a photo.
export function spaceCard(s, saved = false) {
  const st = status(s);
  return `<article class="card" id="space-${s.id}" data-card="${s.id}" style="view-transition-name:s-${s.id}">
    <a class="card-photo" href="${detailsUrl(s)}" tabindex="-1" aria-hidden="true"><img src="${esc(photo(s.image_url, 720))}" alt="" loading="lazy" width="720" height="405"><span class="status ${st.key}">${st.label}</span></a>
    <header><div><h3><a href="${detailsUrl(s)}">${esc(s.name)}</a></h3><p class="muted">${esc(s.location)}</p>${s.directions ? `<p class="card-dir hint" title="${esc(s.directions)}">${esc(s.directions)}</p>` : ""}</div><span class="badge ${s.type === "quiet" ? "" : "group"}">${s.type === "quiet" ? "Quiet" : "Group"}</span></header>
    ${seatPlan(s.is_active === false ? 0 : s.open_seats, s.total_seats)}
    <div class="seats"><strong>${s.open_seats}</strong><span>of ${s.total_seats} seats open</span><span class="updated${s.simulated_seats ? " live" : ""}">${s.simulated_seats ? '<i aria-hidden="true"></i>' : ""}<span data-seat-update>${seatUpdateText(s)}</span></span></div>
    <div class="chips">${amenities(s).map((a) => `<span>${a}</span>`).join("") || "<span>No extras listed</span>"}</div>
    <div class="card-foot">
      <button class="save-btn${saved ? " on" : ""}" type="button" data-id="${s.id}" aria-pressed="${saved}">${saved ? "Saved" : "Save"}</button>
      <a class="btn btn-primary btn-sm" href="${detailsUrl(s)}">View and book</a></div>
  </article>`;
}
