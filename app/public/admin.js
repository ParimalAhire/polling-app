// Admin page: summary cards, poll list with filters, create-poll panel, close / delete with confirmation.
// The server checks the admin role on every request; this page only shows the buttons.
const MIN_OPTIONS = 2;
const MAX_OPTIONS = 5;
const optionsBox = document.getElementById("options");
const pollsBox = document.getElementById("polls");
let allPolls = [];
let filter = "all";

// ---- Summary cards ----
function statCard(iconName, value, label) {
  return el("div", { class: "card stat" },
    el("div", { class: "stat-icon" }, icon(iconName)),
    el("div", {}, el("div", { class: "stat-value", text: String(value) }), el("div", { class: "stat-label", text: label })));
}
async function loadStats() {
  const box = document.getElementById("stats");
  try {
    const s = await api("/api/admin/stats");
    box.replaceChildren(
      statCard("list", s.polls, "Total polls"),
      statCard("inbox", s.openPolls, "Open polls"),
      statCard("users", s.voters, "Registered voters"),
      statCard("vote", s.votes, "Votes cast"));
  } catch (err) {
    box.replaceChildren();
  }
}

// ---- Create form ----
const addButton = document.getElementById("add-option");
addButton.append(icon("plus"), document.createTextNode("Add option"));

function updateOptionButtons() {
  const rows = optionsBox.children.length;
  addButton.disabled = rows >= MAX_OPTIONS;
  optionsBox.querySelectorAll(".icon-btn").forEach((b) => { b.disabled = rows <= MIN_OPTIONS; b.style.opacity = rows <= MIN_OPTIONS ? "0.4" : "1"; });
}
function addOptionInput() {
  if (optionsBox.children.length >= MAX_OPTIONS) return;
  const number = optionsBox.children.length + 1;
  const input = el("input", { class: "input", type: "text", maxlength: "100", placeholder: "Option " + number, "aria-label": "Option " + number });
  const row = el("div", { class: "option-row" }, input,
    el("button", {
      type: "button", class: "icon-btn", "aria-label": "Remove option",
      onclick: () => { if (optionsBox.children.length > MIN_OPTIONS) { row.remove(); updateOptionButtons(); } },
    }, icon("x")));
  optionsBox.appendChild(row);
  updateOptionButtons();
}
function resetForm() {
  document.getElementById("question").value = "";
  optionsBox.replaceChildren();
  addOptionInput();
  addOptionInput();
}
addButton.addEventListener("click", () => { addOptionInput(); optionsBox.lastChild.querySelector("input").focus(); });

document.getElementById("poll-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = document.getElementById("create");
  const question = document.getElementById("question").value;
  const options = Array.from(optionsBox.querySelectorAll("input")).map((i) => i.value);
  button.disabled = true;
  button.textContent = "Creating...";
  try {
    await api("/api/admin/polls", "POST", { question, options });
    toast("success", "Poll created.");
    resetForm();
    await Promise.all([loadPolls(), loadStats()]);
  } catch (err) {
    toast("error", err.message);
  } finally {
    button.disabled = false;
    button.textContent = "Create poll";
  }
});

// ---- Poll list ----
function renderPoll(poll) {
  const card = el("article", { class: "card poll-card" });
  card.appendChild(el("div", { class: "poll-head" }, el("h3", { text: poll.question }), pill(poll.status)));
  card.appendChild(renderResults(poll));

  const actions = el("div", { class: "actions" });
  if (poll.status === "open") {
    actions.appendChild(el("button", { type: "button", class: "btn btn-secondary btn-sm", text: "Close poll", onclick: () => closePoll(poll) }));
  }
  actions.appendChild(el("button", { type: "button", class: "btn btn-danger-outline btn-sm", onclick: () => deletePoll(poll) }, icon("trash"), document.createTextNode("Delete")));
  card.appendChild(el("div", { class: "poll-foot" }, totalLabel(poll.total), actions));
  return card;
}

function render() {
  const open = allPolls.filter((p) => p.status === "open");
  const closed = allPolls.filter((p) => p.status === "closed");
  document.getElementById("count-all").textContent = " " + allPolls.length;
  document.getElementById("count-open").textContent = " " + open.length;
  document.getElementById("count-closed").textContent = " " + closed.length;
  const shown = filter === "all" ? allPolls : filter === "open" ? open : closed;
  if (shown.length === 0) {
    const text = allPolls.length === 0 ? "Create your first poll with the form." : "No " + filter + " polls at the moment.";
    pollsBox.replaceChildren(emptyState("inbox", allPolls.length === 0 ? "No polls yet" : "Nothing to show", text));
    return;
  }
  pollsBox.replaceChildren(...shown.map(renderPoll));
}

async function loadPolls() {
  try {
    allPolls = await api("/api/polls");
    render();
  } catch (err) {
    const retry = el("button", { type: "button", class: "btn btn-secondary", text: "Try again", onclick: () => { pollsBox.replaceChildren(...skeletonCards(2)); loadPolls(); } });
    pollsBox.replaceChildren(emptyState("alert", "Could not load polls", err.message, retry));
  }
}

async function closePoll(poll) {
  const ok = await confirmDialog({
    title: "Close this poll?",
    text: "“" + poll.question + "” will stop accepting votes and cannot be reopened.",
    confirmText: "Close poll",
  });
  if (!ok) return;
  try {
    await api("/api/admin/polls/" + poll.id + "/close", "POST", {});
    toast("success", "Poll closed.");
  } catch (err) {
    toast("error", err.message);
  }
  await Promise.all([loadPolls(), loadStats()]);
}

async function deletePoll(poll) {
  const ok = await confirmDialog({
    title: "Delete this poll?",
    text: "“" + poll.question + "” and all its votes will be removed. This cannot be undone.",
    confirmText: "Delete poll",
    danger: true,
  });
  if (!ok) return;
  try {
    await api("/api/admin/polls/" + poll.id, "DELETE");
    toast("success", "Poll deleted.");
  } catch (err) {
    toast("error", err.message);
  }
  await Promise.all([loadPolls(), loadStats()]);
}

document.querySelectorAll("[data-filter]").forEach((b) => b.addEventListener("click", () => {
  filter = b.dataset.filter;
  document.querySelectorAll("[data-filter]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
  render();
}));

(async function start() {
  resetForm();
  pollsBox.replaceChildren(...skeletonCards(2));
  try {
    buildUserMenu(await api("/api/me"));
  } catch (e) { return; }
  loadStats();
  loadPolls();
})();
