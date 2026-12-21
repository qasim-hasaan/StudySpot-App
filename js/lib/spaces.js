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

// Made-up demo details for the seeded spaces; the same values are in supabase/06_demo_data.sql.
// [photo, open, close, whiteboard, step-free, description, directions]
const DEMO = {
  "Main Library Silent Hall": [PHOTOS.quiet[0], "08:00", "23:00", false, true, "Bright reading hall with a full-height glass wall and long rows of desks. Silent study only, and every desk has a lamp.", "Take the main stairs or lift to Level 2 and turn left past the issue desk. Lift from the ground-floor lobby."],
  "Main Library Reading Room": [PHOTOS.quiet[1], "08:00", "22:00", false, true, "Light, open reading room between the stacks. Quiet study with reference books close at hand.", "Ground entrance, then straight ahead through the security gates. The room is on your right after the catalogue computers."],
  "Arts Quiet Corner": [PHOTOS.quiet[2], "09:00", "19:00", false, false, "A few lamp-lit desks by tall windows, good for a focused hour between seminars.", "Arts Building, Level 2, at the end of the east corridor next to Seminar Room 2.14. Stairs only."],
  "Night Study Room": [PHOTOS.quiet[4], "16:00", "23:30", false, true, "Lamp-lit desks for late-night revision. Card access after 20:00.", "Main Library basement. Use the side entrance on Library Walk after 20:00 and tap your student card."],
  "Engineering Study Lounge": [PHOTOS.group[1], "08:00", "21:00", true, true, "Long tables for project teams, with room to spread out drawings and laptops. Talking is fine.", "Block B ground floor, through the doors opposite the workshop. Step-free from the car park entrance."],
  "Business School Atrium": [PHOTOS.group[0], "07:30", "22:00", false, true, "Glass-roofed atrium with lots of daylight and a cafe counter. Talking is fine.", "Business Building main entrance. The atrium is the open space past reception; the cafe closes at 17:00."],
  "Student Centre Co-work Space": [PHOTOS.group[2], "09:00", "23:00", true, true, "Shared tables and two whiteboard walls for group work, right above the food court.", "Student Centre, Level 2. Take the escalator from the food court and head toward the Students' Union office."],
  "Science Commons": [PHOTOS.group[3], "08:00", "22:00", true, true, "Round tables by a glass wall overlooking the trees. Popular with lab groups writing up reports.", "Science Building, Level 3. Lift from the atrium, then follow signs for the Commons past the chemistry labs."],
};

const demoSlots = Object.keys(DEMO);
const slotMs = 6000;
const cycleMs = slotMs * demoSlots.length;

function seatNoise(seed, cycle) {
  const value = Math.imul(seed ^ cycle, 0x45d9f3b);
  return (value ^ (value >>> 16)) >>> 0;
}

// Each seeded room has its own time window and bounded seat pattern. Using wall-clock
// time keeps the map and the detail page in agreement across reloads and tabs.
export function demoSeatSnapshot(s, now = Date.now()) {
  if (Object.hasOwn(s, "description") || s.is_active === false || s.total_seats < 1) return s;
  const slot = demoSlots.indexOf(s.name);
  if (slot < 0) return s;

  const seed = hash(s.id);
  const offset = (cycle) => slot * slotMs + (seatNoise(seed, cycle) % 4) * 1000;
  let cycle = Math.floor(now / cycleMs);
  if (cycle * cycleMs + offset(cycle) > now) cycle--;
  const timestamp = cycle * cycleMs + offset(cycle);

  // Walk up to two seats away from the baseline, then back before changing direction.
  const step = ((cycle % 4) + 4) % 4;
  const up = s.total_seats - s.open_seats;
  const down = s.open_seats;
  const peak = Math.min(2, Math.max(up, down));
  const direction = down < peak || (up >= peak && seatNoise(seed, Math.floor(cycle / 4)) % 2 === 0) ? 1 : -1;
  const delta = peak === 1 ? step % 2 : Math.min(step, 4 - step);
  return { ...s, open_seats: s.open_seats + direction * delta, last_updated: new Date(timestamp).toISOString(), simulated_seats: true };
}

// Fills in fields added by supabase/05_bookings_and_staff.sql, so pages work before it is run.
export function withDefaults(s) {
  const pool = PHOTOS[s.type] || PHOTOS.quiet;
  // Before the migration (no description column) the demo details stand in, photo included.
  const d = s.description == null ? DEMO[s.name] : null;
  return {
    ...s,
    image_url: d?.[0] || s.image_url || pool[hash(s.id) % pool.length],
    description: s.description || d?.[5] || (s.type === "quiet" ? "Quiet study space. Keep phones on silent." : "Group study space. Talking is fine."),
    directions: s.directions || d?.[6] || "",
    open_time: (s.open_time || d?.[1] || "07:00").slice(0, 5),
    close_time: (s.close_time || d?.[2] || "23:00").slice(0, 5),
    is_active: s.is_active !== false,
    has_whiteboard: !!(s.has_whiteboard ?? d?.[3]),
    is_accessible: !!(s.is_accessible ?? d?.[4]),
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
