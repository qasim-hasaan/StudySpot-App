// Pure helpers for the study-space list: no DOM, so `npm test` can check them.

const freeShare = (s) => (s.total_seats ? s.open_seats / s.total_seats : 0);

// Free Unsplash License photos, used when a space has no photo of its own.
const PHOTO = (id) => `https://images.unsplash.com/photo-${id}`;
export const PHOTOS = {
  quiet: ["1564910443496-5fd2d76b47fa", "1600420870295-5e00aac0be39", "1762857995550-1fc51c8fbf2d", "1777734584066-ee6ed16a0b0e", "1769092992364-3d17d2057c1b"].map(PHOTO),
  group: ["1746862373852-dd6f6f9a0973", "1770816307817-2fa6131e3a9b", "1553028826-f4804a6dba3b", "1564981797816-1043664bf78d"].map(PHOTO),
};
// Sized, compressed variant of an Unsplash photo; other URLs pass through untouched.
export const photo = (url, w) => (url.startsWith("https://images.unsplash.com/") ? `${url}?w=${w}&q=75&auto=format&fit=crop` : url);

const hash = (str) => [...String(str)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

// Fills in fields added by supabase/05_bookings_and_staff.sql, so pages work before it is run.
export function withDefaults(s) {
  const pool = PHOTOS[s.type] || PHOTOS.quiet;
  return {
    ...s,
    image_url: s.image_url || pool[hash(s.id) % pool.length],
    description: s.description || (s.type === "quiet" ? "Quiet study space. Keep phones on silent." : "Group study space. Talking is fine."),
    open_time: (s.open_time || "07:00").slice(0, 5),
    close_time: (s.close_time || "23:00").slice(0, 5),
    is_active: s.is_active !== false,
    has_whiteboard: !!s.has_whiteboard,
    is_accessible: !!s.is_accessible,
  };
}

const atTime = (day, hhmm) => { const [h, m] = hhmm.split(":").map(Number); const d = new Date(day); d.setHours(h, m, 0, 0); return d; };

// Open or closed right now, from the space's daily hours (browser time zone).
export function openState(s, now = new Date()) {
  const open = atTime(now, s.open_time), close = atTime(now, s.close_time);
  if (now >= open && now < close) return { open: true, label: `Open until ${s.close_time}` };
  return { open: false, label: now < open ? `Opens at ${s.open_time}` : `Closed, opens ${s.open_time} tomorrow` };
}

export const SLOT_MINUTES = 90;
// 90-minute slots from opening time that end by closing time. A slot that started
// less than 15 minutes ago can still be booked, matching the database rule.
export function slotsFor(day, s, now = new Date()) {
  const out = [];
  const close = atTime(day, s.close_time);
  for (let start = atTime(day, s.open_time); +start + SLOT_MINUTES * 60000 <= +close; start = new Date(+start + SLOT_MINUTES * 60000)) {
    out.push({ start, end: new Date(+start + SLOT_MINUTES * 60000), past: +start < +now - 15 * 60000 });
  }
  return out;
}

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
