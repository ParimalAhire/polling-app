const test = require("node:test");
const assert = require("node:assert");
const { ObjectId } = require("mongodb");
const { presentPoll } = require("../present");

const voterId = new ObjectId();
const makePoll = (overrides) => ({
  _id: new ObjectId(),
  question: "Q",
  status: "open",
  voters: [],
  options: [{ text: "A", votes: 3 }, { text: "B", votes: 1 }],
  ...overrides,
});
const voter = { id: voterId.toString(), role: "voter" };
const admin = { id: new ObjectId().toString(), role: "admin" };

test("voter who has not voted does not get counts for an open poll", () => {
  const p = presentPoll(makePoll(), voter);
  assert.strictEqual(p.showResults, false);
  assert.strictEqual(p.total, undefined);
  assert.deepStrictEqual(p.options[0], { text: "A" });
  assert.strictEqual(p.voters, undefined);
});

test("voter who has voted sees counts and percentages", () => {
  const p = presentPoll(makePoll({ voters: [voterId] }), voter);
  assert.strictEqual(p.hasVoted, true);
  assert.deepStrictEqual(p.options[0], { text: "A", votes: 3, percent: 75 });
  assert.strictEqual(p.total, 4);
});

test("closed poll shows results to everyone", () => {
  const p = presentPoll(makePoll({ status: "closed" }), voter);
  assert.strictEqual(p.showResults, true);
  assert.strictEqual(p.hasVoted, false);
});

test("admin always sees results", () => {
  const p = presentPoll(makePoll(), admin);
  assert.strictEqual(p.showResults, true);
  assert.strictEqual(p.total, 4);
});

test("poll with no votes gives 0 percent, not NaN", () => {
  const p = presentPoll(makePoll({ options: [{ text: "A", votes: 0 }, { text: "B", votes: 0 }] }), admin);
  assert.strictEqual(p.options[0].percent, 0);
});
