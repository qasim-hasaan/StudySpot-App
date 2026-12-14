import { sb } from "./supabase.js";
import { SLOT_MINUTES } from "./spaces.js";

// True when the database has not had supabase/05_bookings_and_staff.sql run yet.
export const needsSetup = (error) =>
  !!error && (error.code === "42P01" || error.code === "PGRST205" || error.code === "PGRST202" || /bookings|slot_counts|space_audit|does not exist|schema cache/i.test(error.message || ""));

export const SETUP_NOTE = "Bookings are not switched on yet. An administrator needs to run supabase/05_bookings_and_staff.sql in Supabase.";

// Short code shown on the booking pass and read out at the desk.
export const bookingCode = (id) => "SP-" + String(id).replace(/-/g, "").slice(0, 6).toUpperCase();

// Booked seats per slot start (ms timestamp) for one space between two times.
export async function slotCounts(spaceId, from, to) {
  const { data, error } = await sb.rpc("slot_counts", { p_space: spaceId, p_from: from.toISOString(), p_to: to.toISOString() });
  if (error) return { error };
  return { counts: new Map((data || []).map((r) => [Date.parse(r.starts_at), r.booked])) };
}

export async function createBooking(spaceId, start) {
  const ends = new Date(+start + SLOT_MINUTES * 60000);
  const { data, error } = await sb.from("bookings")
    .insert({ space_id: spaceId, starts_at: start.toISOString(), ends_at: ends.toISOString() })
    .select().single();
  if (!error) return { booking: data };
  if (needsSetup(error)) return { error: SETUP_NOTE };
  if (error.code === "23505") return { error: "You already have a booking at that time. Cancel it first or pick another slot." };
  return { error: error.message };
}

export async function myBookings() {
  const { data, error } = await sb.from("bookings").select("*, study_spaces(*)").order("starts_at");
  if (error) return { error: needsSetup(error) ? SETUP_NOTE : "Could not load your bookings. Check your connection and reload." };
  return { bookings: data };
}

export async function cancelBooking(id) {
  const { data, error } = await sb.from("bookings").update({ status: "cancelled" }).eq("id", id).select();
  if (error) return { error: error.message };
  if (!data?.length) return { error: "This booking has already started, so it can no longer be cancelled." };
  return {};
}
