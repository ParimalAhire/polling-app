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

// Show a success or error banner inside "box" (replaces the old one).
function banner(box, type, text) {
  box.replaceChildren();
  if (text) box.appendChild(el("div", { class: "banner " + type, role: type === "error" ? "alert" : "status", text }));
}

function loadingState(box, text) {
  box.replaceChildren(el("div", { class: "state" }, el("span", { class: "spinner" }), document.createTextNode(text || "Loading...")));
}

function emptyState(box, text) {
  box.replaceChildren(el("div", { class: "state", text }));
}

// One result row: name, votes, percent and a bar.
function resultRow(opt) {
  return el("div", { class: "result" },
    el("div", { class: "result-top" },
      el("span", { class: "name", text: opt.text }),
      el("span", { class: "num", text: opt.votes + (opt.votes === 1 ? " vote" : " votes") + " (" + opt.percent + "%)" })),
    el("div", { class: "bar" }, el("div", { style: "width:" + opt.percent + "%" })));
}

async function logout() {
  try { await api("/api/auth/logout", "POST", {}); } catch (e) { /* go to login anyway */ }
  location.href = "/";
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
