import { test } from "node:test";
import assert from "node:assert/strict";
import { demoSeatSnapshot, filterSpaces, sortSpaces, bestBet, mapTiles, withDefaults, openState, slotsFor, photo, PHOTOS } from "./spaces.js";
import { timeAgo } from "./utils.js";

test("defaults fill fields from the 05 migration without overriding real values", () => {
  const d = withDefaults({ id: "x", type: "group" });
  assert.ok(PHOTOS.group.includes(d.image_url));
  assert.equal(d.open_time, "07:00");
  assert.equal(d.is_active, true);
  const real = withDefaults({ id: "x", type: "quiet", image_url: "u", open_time: "09:30:00", is_active: false });
  assert.equal(real.image_url, "u");
  assert.equal(real.open_time, "09:30");
  assert.equal(real.is_active, false);
});

test("photo sizes Unsplash URLs only", () => {
  assert.match(photo(PHOTOS.quiet[0], 800), /\?w=800&/);
  assert.equal(photo("https://example.com/a.jpg", 800), "https://example.com/a.jpg");
});

test("open state follows daily hours", () => {
  const s = { open_time: "07:00", close_time: "23:00" };
  const at = (h, m = 0) => { const d = new Date(2026, 11, 14); d.setHours(h, m); return d; };
  assert.deepEqual(openState(s, at(12)), { open: true, label: "Open until 23:00" });
  assert.equal(openState(s, at(6, 59)).label, "Opens at 07:00");
  assert.equal(openState(s, at(23)).open, false);
});

test("slots are 90 minutes, end by closing, and mark past ones", () => {
  const s = { open_time: "07:00", close_time: "23:00" };
  const day = new Date(2026, 11, 14);
  const now = new Date(2026, 11, 14, 10, 40);
  const slots = slotsFor(day, s, now);
  assert.equal(slots.length, 10); // 07:00 ... 20:30-22:00; 22:00-23:30 would run past closing
  assert.equal(slots[0].start.getHours(), 7);
  assert.equal(slots.at(-1).end.getHours(), 22);
  // 10:00 started 40 min ago: past. 11:30 is ahead: bookable.
  assert.deepEqual(slots.slice(1, 4).map((x) => x.past), [true, true, false]);
  const tomorrow = slotsFor(new Date(2026, 11, 15), s, now);
  assert.ok(tomorrow.every((x) => !x.past));
});

const S = [
  { id: "a", name: "Arts Quiet Corner", type: "quiet", location: "Arts Building", open_seats: 2, total_seats: 20, has_wifi: true, has_outlets: true },
  { id: "b", name: "Business Atrium", type: "group", location: "Business Building", open_seats: 31, total_seats: 50, has_wifi: true, has_outlets: false },
  { id: "c", name: "Co-work Space", type: "group", location: "Block B", open_seats: 0, total_seats: 44, has_wifi: false, has_outlets: true },
  { id: "d", name: "Silent Hall", type: "quiet", location: "Main Library", open_seats: 24, total_seats: 30, has_wifi: true, has_outlets: true },
];
const ids = (l) => l.map((s) => s.id).join("");

test("search matches name, type or location, case-insensitive", () => {
  assert.equal(ids(filterSpaces(S, { term: "  block b " })), "c");
  assert.equal(ids(filterSpaces(S, { term: "QUIET" })), "ad");
  assert.equal(ids(filterSpaces(S, { term: "" })), "abcd");
});

test("filters combine", () => {
  assert.equal(ids(filterSpaces(S, { type: "group", open: true })), "b");
  assert.equal(ids(filterSpaces(S, { wifi: true, outlets: true })), "ad");
  assert.equal(ids(filterSpaces(S, { type: "quiet", term: "zzz" })), "");
});

test("sorts", () => {
  assert.equal(ids(sortSpaces(S, "open")), "bdac");
  assert.equal(ids(sortSpaces(S, "free")), "dbac");
  assert.equal(ids(sortSpaces(S, "name")), "abcd");
  assert.equal(ids(S), "abcd", "does not mutate input");
});

test("best bet skips full spaces and handles all-full", () => {
  assert.equal(bestBet(S).id, "d");
  assert.equal(bestBet(S.map((s) => ({ ...s, open_seats: 0 }))), null);
  assert.equal(bestBet([]), null);
});

test("map tiles keep every space and fill 3-column rows", () => {
  for (let n = 1; n <= 12; n++) {
    const sp = Array.from({ length: n }, (_, i) => ({ id: i, total_seats: ((i * 37) % 61) + 5 }));
    const t = mapTiles(sp);
    assert.equal(new Set(t.map(([s]) => s?.id)).size, n);
    let col = 0;
    for (const [, wide] of t) { const span = wide ? 2 : 1; assert.ok(col + span <= 3, `gap at n=${n}`); col = (col + span) % 3; }
  }
});

test("demo details fill seeded spaces until the database has a description", () => {
  const demo = withDefaults({ id: "x", type: "quiet", name: "Night Study Room", image_url: "storage.jpg" });
  assert.equal(demo.open_time, "16:00");
  assert.ok(demo.directions.length > 0);
  assert.notEqual(demo.image_url, "storage.jpg");
  const migrated = withDefaults({ id: "x", type: "quiet", name: "Night Study Room", image_url: "mine.jpg", description: "Mine", open_time: "10:00" });
  assert.equal(migrated.image_url, "mine.jpg");
  assert.equal(migrated.open_time, "10:00");
});

test("demo seats change one space at a time and stay close to each space's baseline", () => {
  const spaces = [
    { id: "hall", name: "Main Library Silent Hall", open_seats: 24, total_seats: 60 },
    { id: "reading", name: "Main Library Reading Room", open_seats: 12, total_seats: 40 },
    { id: "cowork", name: "Student Centre Co-work Space", open_seats: 0, total_seats: 44 },
    { id: "science", name: "Science Commons", open_seats: 2, total_seats: 2 },
    { id: "arts", name: "Arts Quiet Corner", open_seats: 1, total_seats: 2 },
  ];
  const start = Date.UTC(2026, 11, 21);
  const updated = new Set();
  let previous = spaces.map((s) => demoSeatSnapshot(s, start - 1000));
  for (let now = start; now < start + 8 * 48000; now += 1000) {
    const next = spaces.map((s) => demoSeatSnapshot(s, now));
    let updates = 0;
    next.forEach((s, i) => {
      assert.deepEqual(s, demoSeatSnapshot(spaces[i], now), "the same time gives the same room count");
      assert.ok(now - Date.parse(s.last_updated) >= 0 && now - Date.parse(s.last_updated) < 52000);
      assert.ok(s.open_seats >= 0 && s.open_seats <= s.total_seats);
      assert.ok(Math.abs(s.open_seats - spaces[i].open_seats) <= 2);
      if (s.last_updated === previous[i].last_updated) assert.equal(s.open_seats, previous[i].open_seats);
      else {
        updates++;
        updated.add(s.id);
        assert.equal(Math.abs(s.open_seats - previous[i].open_seats), 1);
      }
    });
    assert.ok(updates <= 1, "the update windows never overlap");
    previous = next;
  }
  assert.equal(updated.size, spaces.length);
});

test("staff-managed, closed, and unseeded spaces keep their recorded counts and timestamps", () => {
  const room = { id: "hall", name: "Main Library Silent Hall", open_seats: 24, total_seats: 60, last_updated: "2026-11-07T00:00:00Z" };
  for (const s of [{ ...room, description: null }, { ...room, is_active: false }, { ...room, name: "Other space" }]) {
    assert.equal(demoSeatSnapshot(s), s);
  }
});

test("seat freshness reports recent updates in seconds without hiding older timestamps", () => {
  const now = Date.UTC(2026, 11, 21);
  assert.equal(timeAgo(now - 9000, now), "just now");
  assert.equal(timeAgo(now - 12000, now), "12s ago");
  assert.equal(timeAgo(now - 62000, now), "1 min ago");
  assert.equal(timeAgo(now - 45 * 86400000, now), "45 days ago");
});
