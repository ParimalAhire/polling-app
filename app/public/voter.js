// Voter page: list polls, vote once, see results after voting or when closed.
let allPolls = [];
let tab = "open";
const pollsBox = document.getElementById("polls");
const message = document.getElementById("message");

function renderPoll(poll) {
  const card = el("article", { class: "card" });
  card.appendChild(el("div", { class: "poll-head" },
    el("h3", { text: poll.question }),
    el("span", { class: "pill " + poll.status, text: poll.status === "open" ? "OPEN" : "CLOSED" })));

  if (poll.status === "open" && !poll.hasVoted) {
    // Voting form: results stay hidden until the vote is saved.
    const form = el("form", {});
    poll.options.forEach((opt, index) => {
      const radio = el("input", { type: "radio", name: "option-" + poll.id, value: String(index) });
      form.appendChild(el("label", { class: "choice" }, radio, document.createTextNode(opt.text)));
    });
    const button = el("button", { type: "submit", text: "Submit vote" });
    form.appendChild(el("div", { class: "row" }, button));
    form.appendChild(el("p", { class: "note", text: "Results are shown after you vote." }));
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const chosen = form.querySelector("input:checked");
      if (!chosen) return banner(message, "error", "Choose an option first.");
      button.disabled = true;
      button.textContent = "Saving...";
      try {
        const updated = await api("/api/polls/" + poll.id + "/vote", "POST", { option: Number(chosen.value) });
        allPolls = allPolls.map((p) => (p.id === updated.id ? updated : p));
        banner(message, "success", "Your vote was saved.");
      } catch (err) {
        banner(message, "error", err.message);
        await loadPolls(true);
        return;
      }
      render();
    });
    card.appendChild(form);
  } else {
    poll.options.forEach((opt) => card.appendChild(resultRow(opt)));
    const text = poll.status === "closed"
      ? (poll.hasVoted ? "Closed. You voted." : "Closed. You did not vote.") + " Total votes: " + poll.total
      : "You voted. Total votes: " + poll.total;
    card.appendChild(el("p", { class: "meta", text }));
  }
  return card;
}

function render() {
  const shown = allPolls.filter((p) => p.status === tab);
  document.getElementById("tab-open").textContent = "Open polls (" + allPolls.filter((p) => p.status === "open").length + ")";
  document.getElementById("tab-closed").textContent = "Closed polls (" + allPolls.filter((p) => p.status === "closed").length + ")";
  if (shown.length === 0) {
    return emptyState(pollsBox, tab === "open" ? "No open polls right now. Please check again later." : "No closed polls yet.");
  }
  pollsBox.replaceChildren(...shown.map(renderPoll));
}

async function loadPolls(keepMessage) {
  if (!keepMessage) banner(message, "", "");
  try {
    allPolls = await api("/api/polls");
    render();
  } catch (err) {
    pollsBox.replaceChildren();
    banner(message, "error", "Could not load polls: " + err.message);
  }
}

function setTab(name) {
  tab = name;
  document.getElementById("tab-open").classList.toggle("active", name === "open");
  document.getElementById("tab-closed").classList.toggle("active", name === "closed");
  banner(message, "", "");
  render();
}

document.getElementById("tab-open").addEventListener("click", () => setTab("open"));
document.getElementById("tab-closed").addEventListener("click", () => setTab("closed"));
document.getElementById("logout").addEventListener("click", logout);

(async function start() {
  loadingState(pollsBox, "Loading polls...");
  try {
    const me = await api("/api/me");
    document.getElementById("who").textContent = "Hi, " + me.username + " (Voter)";
  } catch (e) { return; }
  loadPolls();
})();
