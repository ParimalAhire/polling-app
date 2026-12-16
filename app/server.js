const { MongoClient } = require("mongodb");
const bcrypt = require("bcryptjs");
const session = require("express-session");
const MongoStore = require("connect-mongo").default; // connect-mongo v6 exports it as "default"
const APP_VERSION = require("./version");
const { validateCredentials } = require("./validate");
const { createApp } = require("./routes");

// ---- Settings (all come from environment variables, set in docker-compose.yml) ----
const PORT = Number(process.env.PORT) || 3000;
const MONGO_HOST = process.env.MONGO_HOST || "mongo";
const MONGO_DB = process.env.MONGO_DB || "pollsdb";
const MONGO_USER = process.env.MONGO_USER;
const MONGO_PASSWORD = process.env.MONGO_PASSWORD;
const SESSION_SECRET = process.env.SESSION_SECRET;
const ADMIN_USERNAME = process.env.ADMIN_USERNAME;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const SESSION_HOURS = 8;

// Stop early with a clear message if the settings are wrong.
function checkSettings() {
  if (!SESSION_SECRET || SESSION_SECRET.length < 16) {
    throw new Error("SESSION_SECRET must be set (at least 16 characters).");
  }
  const { error } = validateCredentials({ username: ADMIN_USERNAME, password: ADMIN_PASSWORD });
  if (error) throw new Error("ADMIN_USERNAME / ADMIN_PASSWORD invalid: " + error);
}

const client = new MongoClient(`mongodb://${MONGO_HOST}:27017/${MONGO_DB}`, {
  auth: { username: MONGO_USER, password: MONGO_PASSWORD },
  authSource: MONGO_DB,
  serverSelectionTimeoutMS: 3000,
});

// Try to connect to MongoDB several times, because it may still be starting.
async function connectWithRetry(attempts = 30, delayMs = 2000) {
  for (let i = 1; i <= attempts; i++) {
    try {
      await client.connect();
      await client.db(MONGO_DB).command({ ping: 1 });
      console.log(`Connected to MongoDB (attempt ${i})`);
      return;
    } catch (err) {
      console.log(`MongoDB not ready (attempt ${i}/${attempts}): ${err.message}`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw new Error("Could not connect to MongoDB");
}

// The MongoDB setup script does not run again on an existing volume,
// so the app creates its own indexes at every start (safe to repeat).
async function createIndexes(db) {
  await db.collection("users").createIndex({ username: 1 }, { unique: true });
  await db.collection("loginAttempts").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await db.collection("polls").createIndex({ createdAt: -1 });
  console.log("Indexes ready");
}

// Create the admin account if it does not exist yet. Registration can only create voters.
async function ensureAdmin(db) {
  const { value } = validateCredentials({ username: ADMIN_USERNAME, password: ADMIN_PASSWORD });
  const result = await db.collection("users").updateOne(
    { username: value.username },
    {
      $setOnInsert: {
        username: value.username,
        passwordHash: await bcrypt.hash(value.password, 10),
        role: "admin",
        createdAt: new Date(),
      },
    },
    { upsert: true }
  );
  console.log(result.upsertedCount ? `Admin account '${value.username}' created` : "Admin account already exists");
}

async function main() {
  checkSettings();
  await connectWithRetry();
  const db = client.db(MONGO_DB);
  await createIndexes(db);
  await ensureAdmin(db);

  // Sessions are stored in MongoDB, so logins survive an app redeploy.
  const sessionMiddleware = session({
    name: "sid",
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({ client, dbName: MONGO_DB, collectionName: "sessions", ttl: SESSION_HOURS * 3600 }),
    cookie: {
      httpOnly: true,   // JavaScript in the page cannot read the cookie
      sameSite: "lax",  // not sent on cross-site POST requests
      secure: false,    // plain HTTP in this demo; use true with HTTPS
      maxAge: SESSION_HOURS * 3600 * 1000,
    },
  });

  const app = createApp({ db, sessionMiddleware });
  const server = app.listen(PORT, () => {
    console.log(`Polling app ${APP_VERSION} listening on port ${PORT}`);
  });

  // Clean shutdown: docker stop sends SIGTERM.
  let stopping = false;
  function shutdown(signal) {
    if (stopping) return;
    stopping = true;
    console.log(`${signal} received, shutting down`);
    const force = setTimeout(() => process.exit(1), 8000);
    force.unref();
    server.close(async () => {
      await client.close();
      console.log("Shutdown complete");
      process.exit(0);
    });
    server.closeIdleConnections();
  }
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
