import { sb } from "./supabase.js";
import { SLOT_MINUTES } from "./spaces.js";

// True when the database has not had supabase/05_bookings_and_staff.sql run yet.
export const needsSetup = (error) =>
  !!error && (error.code === "42P01" || error.code === "PGRST205" || error.code === "PGRST202" || /bookings|slot_counts|space_audit|does not exist|schema cache/i.test(error.message || ""));

export const SETUP_NOTE = "Bookings are not switched on yet. An administrator needs to run supabase/05_bookings_and_staff.sql in Supabase.";
export const DEMO_NOTE = "Demo mode: bookings are saved in this browser until the bookings database is switched on.";

// Short code shown on the booking pass and read out at the desk.
export const bookingCode = (id) => "SP-" + String(id).replace(/-/g, "").slice(0, 6).toUpperCase();

// ---- Demo mode: used only while the bookings table is missing --------------------------
// shortcut: demo bookings live in localStorage, so they are per browser; run the 05 SQL for real ones.
const KEY = "studyspot-demo-bookings";
const userId = async () => (await sb.auth.getSession()).data.session?.user.id;
const readAll = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
const writeAll = (list) => localStorage.setItem(KEY, JSON.stringify(list));
const hash = (str) => [...String(str)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

// Made-up but steady occupancy: busier around midday and early evening, a few slots full.
export function demoBooked(spaceId, startMs, total) {
  const h = new Date(startMs).getHours() + new Date(startMs).getMinutes() / 60;
  const peak = Math.max(0.15, 1 - Math.min(Math.abs(h - 13), Math.abs(h - 18.5) + 0.8) / 7);
  const noise = (hash(spaceId + startMs) % 100) / 100;
  return Math.min(total, Math.round(total * (peak * 0.85 + noise * 0.3)));
}

// Map-like: callers only use get(slotStartMs).
function demoCounts(spaceId, total) {
  const mine = readAll().filter((b) => b.space_id === spaceId && b.status === "confirmed").map((b) => Date.parse(b.starts_at));
  return { get: (t) => Math.min(total, demoBooked(spaceId, t, total) + mine.filter((x) => x === t).length) };
}
// ------------------------------------------------------------------------------------------

// Booked seats per slot start (ms timestamp) for one space between two times.
export async function slotCounts(spaceId, from, to, total = 0) {
  const { data, error } = await sb.rpc("slot_counts", { p_space: spaceId, p_from: from.toISOString(), p_to: to.toISOString() });
  if (needsSetup(error)) return { counts: demoCounts(spaceId, total), demo: true };
  if (error) return { error };
  return { counts: new Map((data || []).map((r) => [Date.parse(r.starts_at), r.booked])) };
}

export async function createBooking(spaceId, start, total = 0) {
  const ends = new Date(+start + SLOT_MINUTES * 60000);
  const { data, error } = await sb.from("bookings")
    .insert({ space_id: spaceId, starts_at: start.toISOString(), ends_at: ends.toISOString() })
    .select().single();
  if (!error) return { booking: data };
  if (needsSetup(error)) {
    // Same rules the database trigger enforces.
    const uid = await userId();
    const list = readAll();
    if (!uid) return { error: "Log in to book a seat." };
    if (+start < Date.now() - 15 * 60000) return { error: "That time slot has already started." };
    if (list.some((b) => b.user_id === uid && b.status === "confirmed" && Date.parse(b.starts_at) === +start))
      return { error: "You already have a booking at that time. Cancel it first or pick another slot." };
    if (total && demoCounts(spaceId, total).get(+start) >= total)
      return { error: "That time slot is fully booked. Pick another slot." };
    const booking = { id: crypto.randomUUID(), user_id: uid, space_id: spaceId, starts_at: start.toISOString(), ends_at: ends.toISOString(), status: "confirmed", created_at: new Date().toISOString() };
    writeAll([...list, booking]);
    return { booking };
  }
  if (error.code === "23505") return { error: "You already have a booking at that time. Cancel it first or pick another slot." };
  return { error: error.message };
}

export async function myBookings() {
  const { data, error } = await sb.from("bookings").select("*, study_spaces(*)").order("starts_at");
  if (needsSetup(error)) {
    const uid = await userId();
    const mine = readAll().filter((b) => b.user_id === uid).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
    const ids = [...new Set(mine.map((b) => b.space_id))];
    const { data: spaces, error: e2 } = ids.length ? await sb.from("study_spaces").select("*").in("id", ids) : { data: [] };
    if (e2) return { error: "Could not load your bookings. Check your connection and reload." };
    const byId = new Map(spaces.map((s) => [s.id, s]));
    return { bookings: mine.map((b) => ({ ...b, study_spaces: byId.get(b.space_id) || null })), demo: true };
  }
  if (error) return { error: "Could not load your bookings. Check your connection and reload." };
  return { bookings: data };
}

export async function cancelBooking(id) {
  const list = readAll();
  const local = list.find((b) => b.id === id);
  if (local) {
    if (Date.parse(local.starts_at) <= Date.now()) return { error: "This booking has already started, so it can no longer be cancelled." };
    local.status = "cancelled";
    writeAll(list);
    return {};
  }
  const { data, error } = await sb.from("bookings").update({ status: "cancelled" }).eq("id", id).select();
  if (error) return { error: error.message };
  if (!data?.length) return { error: "This booking has already started, so it can no longer be cancelled." };
  return {};
}
