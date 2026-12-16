// Input validation helpers (kept separate so they are easy to test).
const { ObjectId } = require("mongodb");

const MAX_QUESTION = 200;
const MAX_OPTION = 100;
const MIN_OPTIONS = 2;
const MAX_OPTIONS = 5;

// Returns { value } when the poll input is valid, otherwise { error }.
function validatePoll(body) {
  if (!body || typeof body !== "object") return { error: "Request body must be JSON." };

  const question = typeof body.question === "string" ? body.question.trim() : "";
  if (question.length < 1 || question.length > MAX_QUESTION) {
    return { error: `Question must be 1 to ${MAX_QUESTION} characters.` };
  }

  if (!Array.isArray(body.options)) return { error: "Options must be a list." };
  const options = [];
  for (const o of body.options) {
    if (typeof o !== "string") return { error: "Each option must be text." };
    const text = o.trim();
    if (text.length < 1 || text.length > MAX_OPTION) {
      return { error: `Each option must be 1 to ${MAX_OPTION} characters.` };
    }
    options.push(text);
  }
  if (options.length < MIN_OPTIONS || options.length > MAX_OPTIONS) {
    return { error: `A poll needs ${MIN_OPTIONS} to ${MAX_OPTIONS} options.` };
  }
  const lower = options.map((o) => o.toLowerCase());
  if (new Set(lower).size !== lower.length) return { error: "Options must be different." };

  return { value: { question, options } };
}

// Username: 3-20 characters, lowercase letters, digits, underscore.
// Password: 8-72 characters (bcrypt only reads the first 72 bytes).
// Returns { value: { username, password } } or { error }.
function validateCredentials(body) {
  if (!body || typeof body !== "object") return { error: "Request body must be JSON." };
  const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    return { error: "Username must be 3 to 20 characters: letters, digits or underscore." };
  }
  if (password.length < 8 || password.length > 72) {
    return { error: "Password must be 8 to 72 characters." };
  }
  return { value: { username, password } };
}

// Returns an ObjectId for a valid 24-character hex string, otherwise null.
function parsePollId(id) {
  if (typeof id !== "string" || !/^[0-9a-fA-F]{24}$/.test(id)) return null;
  return new ObjectId(id);
}

// Returns the option index (0..MAX_OPTIONS-1) or null.
function parseOptionIndex(value) {
  if (!Number.isInteger(value) || value < 0 || value >= MAX_OPTIONS) return null;
  return value;
}

module.exports = { validatePoll, validateCredentials, parsePollId, parseOptionIndex };
