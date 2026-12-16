// Admin page: totals, create / close / delete polls, see all results.
// The server checks the admin role on every request; this page only shows the buttons.
const MIN_OPTIONS = 2;
const MAX_OPTIONS = 5;
const optionsBox = document.getElementById("options");
const pollsBox = document.getElementById("polls");
const message = document.getElementById("message");
const formMessage = document.getElementById("form-message");

// ---- Totals ----
function tile(value, label) {
  return el("div", { class: "tile" }, el("div", { class: "value", text: String(value) }), el("div", { class: "label", text: label }));
}
async function loadStats() {
  const box = document.getElementById("stats");
  try {
    const s = await api("/api/admin/stats");
    box.replaceChildren(
      tile(s.polls, "Polls (" + s.openPolls + " open, " + s.closedPolls + " closed)"),
      tile(s.voters, "Registered voters"),
      tile(s.votes, "Votes cast"));
  } catch (err) {
    box.replaceChildren();
  }
}

// ---- Create form ----
function addOptionInput() {
  if (optionsBox.children.length >= MAX_OPTIONS) return;
  const input = el("input", { type: "text", maxlength: "100", placeholder: "Option " + (optionsBox.children.length + 1), "aria-label": "Option" });
  const row = el("div", { class: "option-row" }, input);
  row.appendChild(el("button", {
    type: "button", class: "secondary", text: "Remove",
    onclick: () => { if (optionsBox.children.length > MIN_OPTIONS) row.remove(); },
  }));
  optionsBox.appendChild(row);
}
function resetForm() {
  document.getElementById("question").value = "";
  optionsBox.replaceChildren();
  addOptionInput();
  addOptionInput();
}

document.getElementById("add-option").addEventListener("click", addOptionInput);
document.getElementById("poll-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = document.getElementById("create");
  const question = document.getElementById("question").value;
  const options = Array.from(optionsBox.querySelectorAll("input")).map((i) => i.value);
  button.disabled = true;
  try {
    await api("/api/admin/polls", "POST", { question, options });
    banner(formMessage, "success", "Poll created.");
    resetForm();
    await Promise.all([loadPolls(), loadStats()]);
  } catch (err) {
    banner(formMessage, "error", err.message);
  } finally {
    button.disabled = false;
  }
});

// ---- Poll list ----
function renderPoll(poll) {
  const card = el("article", { class: "card" });
  card.appendChild(el("div", { class: "poll-head" },
    el("h3", { text: poll.question }),
    el("span", { class: "pill " + poll.status, text: poll.status === "open" ? "OPEN" : "CLOSED" })));
  poll.options.forEach((opt) => card.appendChild(resultRow(opt)));
  card.appendChild(el("p", { class: "meta", text: "Total votes: " + poll.total }));

  const actions = el("div", { class: "row" });
  if (poll.status === "open") {
    actions.appendChild(el("button", { type: "button", class: "secondary", text: "Close poll", onclick: () => closePoll(poll.id) }));
  }
  const deleteButton = el("button", { type: "button", class: "danger", text: "Delete" });
  deleteButton.addEventListener("click", () => {
    // Confirmation on the page itself (no browser pop-up).
    actions.replaceChildren(
      el("span", { class: "note", text: "Delete this poll and its votes?" }),
      el("button", { type: "button", class: "danger", text: "Yes, delete", onclick: () => deletePoll(poll.id) }),
      el("button", { type: "button", class: "secondary", text: "Cancel", onclick: () => loadPolls() }));
  });
  actions.appendChild(deleteButton);
  card.appendChild(actions);
  return card;
}

async function loadPolls() {
  try {
    const polls = await api("/api/polls");
    if (polls.length === 0) return emptyState(pollsBox, "No polls yet. Create the first one above.");
    pollsBox.replaceChildren(...polls.map(renderPoll));
  } catch (err) {
    pollsBox.replaceChildren();
    banner(message, "error", "Could not load polls: " + err.message);
  }
}

async function closePoll(id) {
  try {
    await api("/api/admin/polls/" + id + "/close", "POST", {});
    banner(message, "success", "Poll closed.");
  } catch (err) {
    banner(message, "error", err.message);
  }
  await Promise.all([loadPolls(), loadStats()]);
}

async function deletePoll(id) {
  try {
    await api("/api/admin/polls/" + id, "DELETE");
    banner(message, "success", "Poll deleted.");
  } catch (err) {
    banner(message, "error", err.message);
  }
  await Promise.all([loadPolls(), loadStats()]);
}

document.getElementById("logout").addEventListener("click", logout);

(async function start() {
  resetForm();
  loadingState(pollsBox, "Loading polls...");
  try {
    const me = await api("/api/me");
    document.getElementById("who").textContent = "Signed in as " + me.username + " (Admin)";
  } catch (e) { return; }
  loadStats();
  loadPolls();
})();
