const os = require("os");
const path = require("path");
const express = require("express");
const bcrypt = require("bcryptjs");
const { ObjectId } = require("mongodb");
const APP_VERSION = require("./version");
const { validatePoll, validateCredentials, parsePollId, parseOptionIndex } = require("./validate");
const { presentPoll } = require("./present");

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
// Used when the username does not exist, so the response time looks the same.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

// Builds the Express app. "db" is the MongoDB database, "sessionMiddleware" keeps logins in MongoDB.
function createApp({ db, sessionMiddleware }) {
  const users = db.collection("users");
  const polls = db.collection("polls");
  const attempts = db.collection("loginAttempts");

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1); // we run behind Nginx
  app.use(express.json({ limit: "10kb" }));
  app.use(express.static(path.join(__dirname, "public")));
  app.use(sessionMiddleware);

  // Block cross-site writes: a browser always sends Origin on POST/DELETE.
  app.use((req, res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    const origin = req.get("origin");
    if (origin) {
      let host = null;
      try { host = new URL(origin).host; } catch (e) { /* invalid origin */ }
      if (host !== req.get("host")) return res.status(403).json({ error: "Bad origin." });
    }
    next();
  });

  // ---- Role checks (done on the server, not only by hiding buttons) ----
  const requireLogin = (req, res, next) =>
    req.session.user ? next() : res.status(401).json({ error: "Please log in." });
  const requireRole = (role) => (req, res, next) => {
    if (!req.session.user) return res.status(401).json({ error: "Please log in." });
    if (req.session.user.role !== role) return res.status(403).json({ error: "Not allowed." });
    next();
  };

  // New session id after login (prevents session fixation).
  function startSession(req, user, done) {
    req.session.regenerate((err) => {
      if (err) return done(err);
      req.session.user = { id: user._id.toString(), username: user.username, role: user.role };
      req.session.save(done);
    });
  }

  // ---- Public: health and version ----
  app.get("/health", async (req, res) => {
    try {
      await db.command({ ping: 1 });
      res.json({ status: "ok", database: "connected", version: APP_VERSION });
    } catch (err) {
      res.status(503).json({ status: "error", database: "unreachable" });
    }
  });

  app.get("/api/version", (req, res) => {
    res.json({ version: APP_VERSION, container: os.hostname() });
  });

  // ---- Pages ----
  const sendPage = (name) => (req, res) =>
    res.set("Cache-Control", "no-store").sendFile(path.join(__dirname, "views", name));
  const home = (u) => (u.role === "admin" ? "/admin" : "/voter");

  app.get("/", (req, res) => {
    const u = req.session.user;
    if (u) return res.redirect(home(u));
    sendPage("login.html")(req, res);
  });
  app.get("/voter", (req, res) => {
    const u = req.session.user;
    if (!u) return res.redirect("/");
    if (u.role !== "voter") return res.redirect(home(u));
    sendPage("voter.html")(req, res);
  });
  app.get("/admin", (req, res) => {
    const u = req.session.user;
    if (!u) return res.redirect("/");
    if (u.role !== "admin") return res.redirect(home(u));
    sendPage("admin.html")(req, res);
  });

  // API answers must never be cached.
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  // ---- Authentication ----
  app.post("/api/auth/register", async (req, res, next) => {
    try {
      const { value, error } = validateCredentials(req.body);
      if (error) return res.status(400).json({ error });
      const user = {
        username: value.username,
        passwordHash: await bcrypt.hash(value.password, 10),
        role: "voter", // registration can only create voters
        createdAt: new Date(),
      };
      try {
        const r = await users.insertOne(user);
        user._id = r.insertedId;
      } catch (err) {
        if (err.code === 11000) return res.status(409).json({ error: "That username is already taken." });
        throw err;
      }
      startSession(req, user, (err) => {
        if (err) return next(err);
        res.status(201).json({ username: user.username, role: user.role });
      });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/auth/login", async (req, res, next) => {
    try {
      const body = req.body || {};
      const username = typeof body.username === "string" ? body.username.trim().toLowerCase().slice(0, 50) : "";
      const password = typeof body.password === "string" ? body.password.slice(0, 200) : "";
      const key = `${username}|${req.ip}`;

      // Too many failures for this username and address? Stop early.
      const now = new Date();
      const record = await attempts.findOne({ _id: key });
      if (record && record.expiresAt <= now) {
        await attempts.deleteOne({ _id: key });
      } else if (record && record.count >= MAX_FAILED_LOGINS) {
        return res.status(429).json({ error: `Too many failed attempts. Try again in ${LOCK_MINUTES} minutes.` });
      }

      const user = username ? await users.findOne({ username }) : null;
      const match = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);
      if (!user || !match) {
        // $inc and $setOnInsert in one update: the 15-minute window starts at the first failure.
        await attempts.updateOne(
          { _id: key },
          { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(Date.now() + LOCK_MINUTES * 60 * 1000) } },
          { upsert: true }
        );
        return res.status(401).json({ error: "Wrong username or password." });
      }

      await attempts.deleteOne({ _id: key });
      startSession(req, user, (err) => {
        if (err) return next(err);
        res.json({ username: user.username, role: user.role });
      });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/auth/logout", (req, res, next) => {
    req.session.destroy((err) => {
      if (err) return next(err);
      res.clearCookie("sid");
      res.json({ ok: true });
    });
  });

  app.get("/api/me", requireLogin, (req, res) => {
    const { username, role } = req.session.user;
    res.json({ username, role });
  });

  // ---- Polls: any logged-in user can list ----
  app.get("/api/polls", requireLogin, async (req, res, next) => {
    try {
      const docs = await polls.find().sort({ createdAt: -1 }).limit(100).toArray();
      res.json(docs.map((p) => presentPoll(p, req.session.user)));
    } catch (err) {
      next(err);
    }
  });

  // ---- Voter: vote once per open poll ----
  app.post("/api/polls/:id/vote", requireRole("voter"), async (req, res, next) => {
    try {
      const id = parsePollId(req.params.id);
      if (!id) return res.status(400).json({ error: "Invalid poll id." });
      const index = parseOptionIndex(req.body && req.body.option);
      if (index === null) return res.status(400).json({ error: "Invalid option." });

      const userId = new ObjectId(req.session.user.id);

      // ONE atomic update does all checks and all changes:
      // poll is open, this user is not in "voters", the option exists,
      // then add 1 to the option, add the user to "voters" and remember
      // which option this user chose (choices.<userId>) for the "Your vote" label.
      const updated = await polls.findOneAndUpdate(
        {
          _id: id,
          status: "open",
          voters: { $ne: userId },
          [`options.${index}`]: { $exists: true },
        },
        {
          $inc: { [`options.${index}.votes`]: 1 },
          $push: { voters: userId },
          $set: { [`choices.${userId}`]: index },
        },
        { returnDocument: "after" }
      );
      if (updated) return res.json(presentPoll(updated, req.session.user));

      // Nothing changed: find out why, to give a clear answer.
      const poll = await polls.findOne({ _id: id });
      if (!poll) return res.status(404).json({ error: "Poll not found." });
      if (poll.status !== "open") return res.status(409).json({ error: "This poll is closed." });
      if ((poll.voters || []).some((v) => v.equals(userId))) {
        return res.status(409).json({ error: "You have already voted in this poll." });
      }
      return res.status(400).json({ error: "Invalid option." });
    } catch (err) {
      next(err);
    }
  });

  // ---- Admin only ----
  app.post("/api/admin/polls", requireRole("admin"), async (req, res, next) => {
    try {
      const { value, error } = validatePoll(req.body);
      if (error) return res.status(400).json({ error });
      const doc = {
        question: value.question,
        options: value.options.map((text) => ({ text, votes: 0 })),
        status: "open",
        voters: [],
        createdBy: req.session.user.username,
        createdAt: new Date(),
      };
      const r = await polls.insertOne(doc);
      res.status(201).json(presentPoll({ ...doc, _id: r.insertedId }, req.session.user));
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/admin/polls/:id/close", requireRole("admin"), async (req, res, next) => {
    try {
      const id = parsePollId(req.params.id);
      if (!id) return res.status(400).json({ error: "Invalid poll id." });
      const updated = await polls.findOneAndUpdate(
        { _id: id, status: "open" },
        { $set: { status: "closed", closedAt: new Date() } },
        { returnDocument: "after" }
      );
      if (updated) return res.json(presentPoll(updated, req.session.user));
      const exists = await polls.countDocuments({ _id: id });
      res.status(exists ? 409 : 404).json({ error: exists ? "Poll is already closed." : "Poll not found." });
    } catch (err) {
      next(err);
    }
  });

  app.delete("/api/admin/polls/:id", requireRole("admin"), async (req, res, next) => {
    try {
      const id = parsePollId(req.params.id);
      if (!id) return res.status(400).json({ error: "Invalid poll id." });
      const r = await polls.deleteOne({ _id: id });
      if (r.deletedCount === 0) return res.status(404).json({ error: "Poll not found." });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/admin/stats", requireRole("admin"), async (req, res, next) => {
    try {
      const [pollCount, openCount, voterCount, agg] = await Promise.all([
        polls.countDocuments(),
        polls.countDocuments({ status: "open" }),
        users.countDocuments({ role: "voter" }),
        polls.aggregate([{ $group: { _id: null, votes: { $sum: { $sum: "$options.votes" } } } }]).toArray(),
      ]);
      res.json({
        polls: pollCount,
        openPolls: openCount,
        closedPolls: pollCount - openCount,
        voters: voterCount,
        votes: agg.length ? agg[0].votes : 0,
      });
    } catch (err) {
      next(err);
    }
  });

  // ---- Errors: always JSON, never a stack trace ----
  app.use((req, res) => res.status(404).json({ error: "Not found." }));
  app.use((err, req, res, next) => {
    if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON." });
    if (err.type === "entity.too.large") return res.status(413).json({ error: "Request too large." });
    console.error(err);
    res.status(500).json({ error: "Server error." });
  });

  return app;
}

module.exports = { createApp };
