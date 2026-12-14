import { sb, configured } from "./supabase.js";
import { toast } from "./utils.js";

export async function getSavedIds() {
  if (!configured) return new Set();
  const { data } = await sb.from("saved_spaces").select("space_id");
  return new Set((data || []).map((r) => r.space_id));
}

async function setSaved(id, on) {
  const { error } = on
    ? await sb.from("saved_spaces").insert({ space_id: id })
    : await sb.from("saved_spaces").delete().eq("space_id", id);
  return !error || error.code === "23505";
}

// One click handler for every Save button inside `container`.
export function bindSave(container, me, saved, onToggle) {
  container.addEventListener("click", async (e) => {
    const b = e.target.closest(".save-btn");
    if (!b) return;
    if (!me) { location.href = "/pages/login.html?next=" + encodeURIComponent(location.pathname + location.search); return; }
    const id = b.dataset.id;
    const on = !saved.has(id);
    b.disabled = true;
    const ok = await setSaved(id, on);
    b.disabled = false;
    if (!ok) { toast("Could not update Saved. Check your connection and try again."); return; }
    on ? saved.add(id) : saved.delete(id);
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", String(on));
    b.textContent = on ? "Saved" : "Save";
    b.classList.toggle("just", on);
    toast(on ? "Saved. It is on your Saved page now." : "Removed from Saved.");
    onToggle?.(id, on);
  });
}
