const test = require("node:test");
const assert = require("node:assert");
const { validatePoll, validateCredentials, parsePollId, parseOptionIndex } = require("../validate");

test("accepts a valid poll and trims text", () => {
  const r = validatePoll({ question: "  Tea or coffee? ", options: [" Tea ", "Coffee"] });
  assert.deepStrictEqual(r.value, { question: "Tea or coffee?", options: ["Tea", "Coffee"] });
});

test("rejects too few or too many options", () => {
  assert.ok(validatePoll({ question: "Q", options: ["A"] }).error);
  assert.ok(validatePoll({ question: "Q", options: ["1", "2", "3", "4", "5", "6"] }).error);
});

test("rejects empty question, non-text options and duplicates", () => {
  assert.ok(validatePoll({ question: "  ", options: ["A", "B"] }).error);
  assert.ok(validatePoll({ question: "Q", options: ["A", 5] }).error);
  assert.ok(validatePoll({ question: "Q", options: ["A", "a"] }).error);
  assert.ok(validatePoll(null).error);
});

test("poll id must be 24 hex characters", () => {
  assert.ok(parsePollId("507f1f77bcf86cd799439011"));
  assert.strictEqual(parsePollId("123"), null);
  assert.strictEqual(parsePollId({ $ne: "" }), null);
});

test("option index must be an integer 0-4", () => {
  assert.strictEqual(parseOptionIndex(0), 0);
  assert.strictEqual(parseOptionIndex(4), 4);
  assert.strictEqual(parseOptionIndex(5), null);
  assert.strictEqual(parseOptionIndex("1"), null);
  assert.strictEqual(parseOptionIndex(-1), null);
});

test("credentials: valid input is lower-cased and trimmed", () => {
  const r = validateCredentials({ username: " Sam_01 ", password: "longenough1" });
  assert.deepStrictEqual(r.value, { username: "sam_01", password: "longenough1" });
});

test("credentials: bad username or password is rejected", () => {
  assert.ok(validateCredentials({ username: "ab", password: "longenough1" }).error);
  assert.ok(validateCredentials({ username: "has space", password: "longenough1" }).error);
  assert.ok(validateCredentials({ username: { $ne: "" }, password: "longenough1" }).error);
  assert.ok(validateCredentials({ username: "sam", password: "short" }).error);
  assert.ok(validateCredentials({ username: "sam", password: "x".repeat(73) }).error);
  assert.ok(validateCredentials(undefined).error);
});
