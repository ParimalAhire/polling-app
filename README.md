# PollPad (Polling App) - Docker Containerization (Case Study 11)

An online polling application (Node.js + MongoDB + Nginx) where every part runs in its own Docker container.
There are two roles: **admin** (creates, closes and deletes polls) and **voter** (registers, logs in, votes once per open poll).

```
Browser -> Nginx (port 80) -> Node.js app (port 3000) -> MongoDB (port 27017) -> named volume
```

## Folders

| Path | Purpose |
|------|---------|
| `app/` | Node.js (Express) server, pages in `views/`, scripts and styles in `public/`, `Dockerfile` |
| `nginx/` | Nginx `Dockerfile` and `nginx.conf` (reverse proxy) |
| `mongo/` | MongoDB `Dockerfile` and `init-app-user.js` (creates the limited database user) |
| `docker-compose.yml` | Runs the three containers, two networks and the volume |
| `.env.example` | Template for settings; copy to `.env` |
| `scripts/` | Test and demo scripts (PowerShell) |
| `evidence/` | Saved commands and real output of the tests (`old_v1_no_login/` is the first version without logins) |
| `screenshots/` | Screenshots used in the report |
| `docs/` | Report, presentation, viva notes |

## Run it

Needs Docker Desktop (Compose v2). From this folder in PowerShell:

```powershell
Copy-Item .env.example .env        # then edit .env: set every password, SESSION_SECRET and ADMIN_PASSWORD
docker compose up -d --build
docker compose ps                  # wait until all three show (healthy)
```

Open <http://localhost:8080> (or the `HOST_PORT` you set in `.env`) and log in with `ADMIN_USERNAME` / `ADMIN_PASSWORD` from `.env`.
Anyone else can use the **Register** tab to create a voter account.

Use letters and digits only in the database passwords. `.env` is ignored by Git and is never copied into an image.

## Settings in `.env`

| Name | Meaning |
|------|---------|
| `HOST_PORT` | Port on your PC for the website (container port is always 80) |
| `MONGO_ROOT_USER`, `MONGO_ROOT_PASSWORD` | MongoDB administrator, used only for first-time setup |
| `APP_DB_NAME`, `APP_DB_USER`, `APP_DB_PASSWORD` | Limited database user that the app uses |
| `SESSION_SECRET` | Secret that signs the login cookie (at least 16 characters) |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | Admin account, created by the app at startup if it does not exist. Changing the password here later does **not** change an existing admin account. |

## Useful commands

```powershell
docker compose logs -f app                       # follow the app log
docker compose up -d --build --no-deps app       # rebuild and redeploy ONLY the app
docker compose down                              # stop and remove containers (data stays in the volume)
docker compose up -d                             # start again, data and logins are still there
```

`docker compose down -v` deletes the database volume and all data. Do not use it unless you want that.

## Change the version label (redeploy demo)

Edit `app/version.js` (`v1.0` -> `v2.0`), then run `docker compose up -d --build --no-deps app`.
The small label in the page footer changes; the MongoDB container is not touched and people stay logged in
(sessions are stored in MongoDB). The app is unavailable for a moment while its container is replaced
(about 0.3 to 0.5 s in our tests); this is not zero downtime.

## Security features

- Passwords are hashed with bcryptjs; registration can only create voters; the admin is created from `.env`.
- Sessions are stored in MongoDB; the cookie is HttpOnly and SameSite=Lax.
- Roles are checked on the server for every admin route (the admin page is also not served to voters).
- One vote per user: a single atomic MongoDB update checks that the poll is open and the user has not voted, then adds the vote and the user together.
- A voter does not receive counts for an open poll until they have voted. After voting, the voter's own choice is marked **Your vote** (the choice is stored in the same atomic update as the vote; votes cast before this feature have no recorded choice and show only **You voted**).
- 5 wrong passwords for one username from one address lock that login for 15 minutes (counted in MongoDB).
- Write requests from another website (wrong `Origin`) are refused.
- User text is shown with `textContent`, never as HTML.
- Indexes are created by the app at every start (the MongoDB setup script does not run again on an existing volume).

Not covered: HTTPS (the cookie is not `Secure` on plain HTTP), registration rate limits, password reset.

## Tests

```powershell
cd app; npm ci; npm test                                              # unit tests (input checks, what a user may see)
powershell -File scripts\api-tests.ps1 -Part main                     # API tests against the running stack
powershell -File scripts\demo-security.ps1 -Username voter1 -Password Demo12345   # second vote and admin actions refused
```

`api-tests.ps1` creates test accounts and polls (names end in `_test`); run `-Part cleanup` and remove the test users afterwards.

## API

| Method and path | Who | Purpose |
|-----------------|-----|---------|
| `POST /api/auth/register` | anyone | Create a voter: `{"username","password"}` |
| `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/me` | anyone / logged in | Session handling |
| `GET /api/polls` | logged in | List polls (counts only when the user may see them) |
| `POST /api/polls/:id/vote` | voter | Vote: `{"option": 0}` |
| `POST /api/admin/polls` | admin | Create a poll (2 to 5 options) |
| `POST /api/admin/polls/:id/close`, `DELETE /api/admin/polls/:id` | admin | Close or delete a poll |
| `GET /api/admin/stats` | admin | Totals of polls, voters and votes |
| `GET /api/version`, `GET /health` | anyone | Version label; 200 only if MongoDB answers |
