// Decides what a user is allowed to see about a poll.
// A voter sees counts only after voting or when the poll is closed.
// The list of voters is never sent to the browser.
function presentPoll(poll, user) {
  const isAdmin = user.role === "admin";
  const voters = poll.voters || [];
  const hasVoted = !isAdmin && voters.some((id) => id.toString() === user.id);
  const status = poll.status || "open";
  const showResults = isAdmin || status === "closed" || hasVoted;

  const total = poll.options.reduce((sum, o) => sum + o.votes, 0);
  const result = {
    id: poll._id.toString(),
    question: poll.question,
    status,
    createdAt: poll.createdAt,
    hasVoted,
    showResults,
    options: poll.options.map((o) =>
      showResults
        ? { text: o.text, votes: o.votes, percent: total === 0 ? 0 : Math.round((o.votes / total) * 100) }
        : { text: o.text }
    ),
  };
  if (showResults) result.total = total;
  return result;
}

module.exports = { presentPoll };
