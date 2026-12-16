// Voter page: grid of poll cards. Vote once; results show after voting or when the poll is closed.
let allPolls = [];
let tab = "open";
const pollsBox = document.getElementById("polls");

function renderPoll(poll) {
  const card = el("article", { class: "card poll-card" });
  card.appendChild(el("div", { class: "poll-head" }, el("h3", { text: poll.question }), pill(poll.status)));

  if (poll.status === "open" && !poll.hasVoted) {
    // Voting form: the whole option row is clickable; Submit stays disabled until a choice is made.
    const form = el("form", {});
    const group = el("fieldset", { class: "options" }, el("legend", { class: "sr-only", text: poll.question }));
    const submitBtn = el("button", { type: "submit", class: "btn btn-primary", text: "Submit vote", disabled: "" });
    poll.options.forEach((opt, index) => {
      const input = el("input", { type: "radio", name: "option-" + poll.id, value: String(index) });
      const row = el("label", { class: "option" }, input, el("span", { class: "radio" }), el("span", { class: "text", text: opt.text }));
      input.addEventListener("change", () => {
        group.querySelectorAll(".option").forEach((o) => o.classList.remove("selected"));
        row.classList.add("selected");
        submitBtn.disabled = false;
      });
      group.appendChild(row);
    });
    form.className = "poll-card";
    form.style.flex = "1";
    form.append(group, el("div", { class: "poll-foot" }, el("span", { class: "total", text: "Results are shown after you vote." }), submitBtn));
    card.appendChild(form);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const chosen = form.querySelector("input:checked");
      if (!chosen) return;
      submitBtn.disabled = true;
      submitBtn.textContent = "Saving...";
      try {
        const updated = await api("/api/polls/" + poll.id + "/vote", "POST", { option: Number(chosen.value) });
        allPolls = allPolls.map((p) => (p.id === updated.id ? updated : p));
        toast("success", "Your vote was saved.");
        render();
      } catch (err) {
        toast("error", err.message);
        loadPolls();
      }
    });
  } else {
    card.appendChild(renderResults(poll));
    const status = poll.hasVoted
      ? el("span", { class: "badge-voted" }, icon("check"), document.createTextNode("You voted"))
      : el("span", { class: "total", text: poll.status === "closed" ? "You did not vote" : "" });
    card.appendChild(el("div", { class: "poll-foot" }, totalLabel(poll.total), status));
  }
  return card;
}

function render() {
  const open = allPolls.filter((p) => p.status === "open");
  const closed = allPolls.filter((p) => p.status === "closed");
  document.getElementById("count-open").textContent = " " + open.length;
  document.getElementById("count-closed").textContent = " " + closed.length;
  const shown = tab === "open" ? open : closed;
  if (shown.length === 0) {
    pollsBox.replaceChildren(el("div", { style: "grid-column: 1 / -1" },
      emptyState("inbox", tab === "open" ? "No open polls right now" : "No closed polls yet",
        tab === "open" ? "New polls from the admin will show up here. Check again soon." : "Closed polls and their final results will appear here.")));
    return;
  }
  pollsBox.replaceChildren(...shown.map(renderPoll));
}

async function loadPolls() {
  try {
    allPolls = await api("/api/polls");
    render();
  } catch (err) {
    const retry = el("button", { type: "button", class: "btn btn-secondary", text: "Try again", onclick: () => { pollsBox.replaceChildren(...skeletonCards(3)); loadPolls(); } });
    pollsBox.replaceChildren(el("div", { style: "grid-column: 1 / -1" }, emptyState("alert", "Could not load polls", err.message, retry)));
  }
}

function setTab(name) {
  tab = name;
  document.getElementById("tab-open").setAttribute("aria-pressed", String(name === "open"));
  document.getElementById("tab-closed").setAttribute("aria-pressed", String(name === "closed"));
  render();
}
document.getElementById("tab-open").addEventListener("click", () => setTab("open"));
document.getElementById("tab-closed").addEventListener("click", () => setTab("closed"));

(async function start() {
  pollsBox.replaceChildren(...skeletonCards(3));
  try {
    buildUserMenu(await api("/api/me"));
  } catch (e) { return; }
  loadPolls();
})();
