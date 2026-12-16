// Helpers shared by all pages.
// Rule: user text is only ever added with textContent (never innerHTML),
// so a poll like "<script>..." is shown as plain text.

// Build an element: el("div", { class: "card", text: "Hi" }, child1, child2)
function el(tag, props, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (key === "text") node.textContent = value;
    else if (key === "class") node.className = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value);
  }
  for (const child of children) if (child) node.append(child);
  return node;
}

// Small inline icons (fixed path data written by us, no user text).
const ICONS = {
  check: "M20 6 9 17l-5-5",
  chart: "M4 20V10M10 20V4M16 20v-8M22 20H2",
  users: "M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M21 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
  vote: "M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h9",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
  lock: "M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z",
  trash: "M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14",
  x: "M18 6 6 18M6 6l12 12",
  plus: "M12 5v14M5 12h14",
  logout: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",
  chevron: "M6 9l6 6 6-6",
  inbox: "M22 12h-6l-2 3h-4l-2-3H2M5.5 5h13l3.5 7v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z",
  alert: "M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
};
function icon(name, className) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "icon " + (className || ""));
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", ICONS[name]);
  svg.appendChild(path);
  return svg;
}

// Call the server. Returns the JSON, or throws Error(message).
async function api(url, method, body) {
  const res = await fetch(url, {
    method: method || "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && location.pathname !== "/") {
    location.href = "/"; // session ended: go to the login page
  }
  if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
  return data;
}

// ---- Toast messages (short, auto-hide, announced to screen readers) ----
function toast(type, text) {
  let box = document.getElementById("toasts");
  if (!box) {
    box = el("div", { id: "toasts", class: "toasts", role: "status", "aria-live": "polite" });
    document.body.appendChild(box);
  }
  const item = el("div", { class: "toast toast-" + type },
    icon(type === "error" ? "alert" : "check"),
    el("p", { text }),
    el("button", { type: "button", "aria-label": "Dismiss message", text: "×", onclick: () => item.remove() }));
  box.appendChild(item);
  setTimeout(() => item.remove(), type === "error" ? 6000 : 3500);
}

// ---- Confirmation dialog (native <dialog>: focus stays inside, Esc cancels) ----
function confirmDialog({ title, text, confirmText, danger }) {
  return new Promise((resolve) => {
    const dialog = el("dialog", { class: "dialog", "aria-labelledby": "dlg-title" });
    const cancel = el("button", { type: "button", class: "btn btn-secondary", text: "Cancel" });
    const ok = el("button", { type: "button", class: "btn " + (danger ? "btn-danger" : "btn-primary"), text: confirmText });
    dialog.append(
      el("h2", { id: "dlg-title", text: title }),
      el("p", { text }),
      el("div", { class: "actions" }, cancel, ok));
    const finish = (value) => { dialog.close(); dialog.remove(); resolve(value); };
    cancel.addEventListener("click", () => finish(false));
    ok.addEventListener("click", () => finish(true));
    dialog.addEventListener("cancel", (e) => { e.preventDefault(); finish(false); });
    document.body.appendChild(dialog);
    dialog.showModal();
    cancel.focus();
  });
}

// ---- Header user menu ----
async function logout() {
  try { await api("/api/auth/logout", "POST", {}); } catch (e) { /* go to login anyway */ }
  location.href = "/";
}

function buildUserMenu(user) {
  const mount = document.getElementById("user-menu");
  if (!mount) return;
  const roleText = user.role === "admin" ? "Administrator" : "Voter";
  const button = el("button", { type: "button", class: "user-btn", "aria-haspopup": "menu", "aria-expanded": "false", "aria-controls": "menu-panel" },
    el("span", { class: "avatar", "aria-hidden": "true", text: user.username.charAt(0) }),
    el("span", { class: "user-name", text: user.username }),
    icon("chevron"));
  const logoutItem = el("button", { type: "button", class: "menu-item", role: "menuitem", onclick: logout }, icon("logout"), document.createTextNode("Log out"));
  const panel = el("div", { id: "menu-panel", class: "menu-panel", role: "menu", hidden: "" },
    el("div", { class: "menu-who" }, el("strong", { text: user.username }), el("span", { class: "total", text: roleText })),
    logoutItem);
  const close = () => { panel.hidden = true; button.setAttribute("aria-expanded", "false"); };
  button.addEventListener("click", () => {
    const open = panel.hidden;
    panel.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    if (open) logoutItem.focus();
  });
  document.addEventListener("click", (e) => { if (!mount.contains(e.target)) close(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden) { close(); button.focus(); } });
  mount.replaceChildren(button, panel);
}

// Small footer: version label and container name (the container changes after a redeploy).
async function loadFooter() {
  const box = document.getElementById("footer");
  if (!box) return;
  try {
    const v = await api("/api/version");
    box.textContent = v.version + " · container " + v.container;
  } catch (e) {
    box.textContent = "version unknown";
  }
}
document.addEventListener("DOMContentLoaded", loadFooter);

// ---- Shared poll pieces ----
function pill(status) {
  return el("span", { class: "pill pill-" + status, text: status === "open" ? "OPEN" : "CLOSED" });
}

// Results with bars. The highest option is emphasised; the voter's own choice is highlighted.
function renderResults(poll) {
  const top = Math.max(...poll.options.map((o) => o.votes));
  const box = el("div", { class: "results" });
  poll.options.forEach((opt, index) => {
    const mine = poll.myChoice === index;
    const leader = poll.total > 0 && opt.votes === top;
    const name = el("span", { class: "result-name" }, document.createTextNode(opt.text));
    if (mine) name.appendChild(el("span", { class: "badge-mine" }, icon("check"), document.createTextNode("Your vote")));
    box.appendChild(el("div", { class: "result" + (leader ? " leader" : "") + (mine ? " mine" : "") },
      el("div", { class: "result-top" },
        name,
        el("span", { class: "result-num", text: opt.votes + (opt.votes === 1 ? " vote" : " votes") + " · " + opt.percent + "%" })),
      el("div", { class: "bar", role: "img", "aria-label": opt.percent + " percent" }, el("div", { style: "width:" + opt.percent + "%" }))));
  });
  return box;
}

function totalLabel(total) {
  return el("span", { class: "total" }, el("strong", { text: String(total) }), document.createTextNode(total === 1 ? " vote in total" : " votes in total"));
}

function skeletonCards(count) {
  const cards = [];
  for (let i = 0; i < count; i++) {
    cards.push(el("div", { class: "card skeleton-card", "aria-hidden": "true" },
      el("div", { class: "skeleton sk-title" }), el("div", { class: "skeleton sk-block" }),
      el("div", { class: "skeleton sk-block" }), el("div", { class: "skeleton sk-line" })));
  }
  return cards;
}

function emptyState(iconName, title, text, action) {
  return el("div", { class: "card empty" },
    el("div", { class: "empty-icon" }, icon(iconName)),
    el("h3", { text: title }),
    el("p", { text }),
    action);
}
