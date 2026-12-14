// Pure helpers for the study-space list: no DOM, so `npm test` can check them.

const freeShare = (s) => (s.total_seats ? s.open_seats / s.total_seats : 0);

// shortcut: filters the full list in the browser, fine for a campus-sized list; move to the query past a few hundred spaces.
export function filterSpaces(all, { term = "", type = "all", open = false, wifi = false, outlets = false } = {}) {
  const t = term.trim().toLowerCase();
  return all.filter((s) =>
    (!t || [s.name, s.type, s.location].some((v) => String(v ?? "").toLowerCase().includes(t))) &&
    (type === "all" || s.type === type) &&
    (!open || s.open_seats > 0) &&
    (!wifi || s.has_wifi) &&
    (!outlets || s.has_outlets));
}

const SORTS = {
  open: (a, b) => b.open_seats - a.open_seats || a.name.localeCompare(b.name),
  free: (a, b) => freeShare(b) - freeShare(a) || a.name.localeCompare(b.name),
  name: (a, b) => a.name.localeCompare(b.name),
};
export const sortSpaces = (list, key) => [...list].sort(SORTS[key] || SORTS.name);

// The least busy space that still has a seat, or null when everything is full.
export const bestBet = (all) => sortSpaces(all.filter((s) => s.open_seats > 0), "free")[0] ?? null;

// Floor-plan order for a 3-column map: the biggest rooms get 2-wide tiles, each paired
// with a 1-wide tile (sides alternating), so every row fills with no gaps.
export function mapTiles(spaces) {
  const n = spaces.length;
  let w = (3 - (n % 3)) % 3;
  if (w === 0 && n >= 6) w = 3;
  if (n < 3) w = 0;
  const wide = new Set([...spaces].sort((a, b) => b.total_seats - a.total_seats).slice(0, w));
  const big = spaces.filter((s) => wide.has(s));
  const small = spaces.filter((s) => !wide.has(s));
  const out = [];
  big.forEach((s, i) => { const pair = [[s, true], [small.shift(), false]]; out.push(...(i % 2 ? pair.reverse() : pair)); });
  return out.concat(small.map((s) => [s, false]));
}
