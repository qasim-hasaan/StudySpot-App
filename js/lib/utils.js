export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function timeAgo(timestamp, now = Date.now()) {
  const seconds = Math.floor((now - new Date(timestamp).getTime()) / 1000);
  if (!Number.isFinite(seconds)) return "at an unknown time";
  if (seconds < 10) return "just now";
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

export function showMsg(el, text, kind = "error") {
  el.textContent = text;
  el.className = `alert alert-${kind}`;
  el.hidden = !text;
}

// One shared status message at the bottom of the screen; screen readers hear it via role=status.
export function toast(text) {
  let el = document.getElementById("toast");
  if (!el) {
    el = Object.assign(document.createElement("div"), { id: "toast", className: "toast" });
    el.setAttribute("role", "status");
    document.body.append(el);
  }
  el.textContent = text;
  el.classList.add("show");
  clearTimeout(el.hideTimer);
  el.hideTimer = setTimeout(() => el.classList.remove("show"), 2800);
}
