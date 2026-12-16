// Runs once on the first start of MongoDB (as the root user, via mongosh).
// Creates a limited user for the application: it can read and write only
// the polls database, nothing else.
const dbName = process.env.APP_DB_NAME;
const appUser = process.env.APP_DB_USER;
const appPassword = process.env.APP_DB_PASSWORD;

if (!dbName || !appUser || !appPassword) {
  throw new Error("APP_DB_NAME, APP_DB_USER and APP_DB_PASSWORD must be set");
}

const appDb = db.getSiblingDB(dbName);
appDb.createUser({
  user: appUser,
  pwd: appPassword,
  roles: [{ role: "readWrite", db: dbName }],
});
appDb.createCollection("polls");
print("Created database '" + dbName + "' and user '" + appUser + "'");
