# Quizify: Online Quiz Application

Node.js + Express backend, vanilla JS frontend, JSON-file storage, glassmorphism UI.

## Run

```bash
npm install
cp .env.example .env     # then set SESSION_SECRET to a long random string
npm start                # http://localhost:3000
```

Generate a secret: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

The `data/` folder (`users.json`, `quizzes.json`, `attempts.json`) is created automatically on first run, with five sample quizzes of 10 questions each.

## Structure

```
server.js            App setup, sessions, page routes, error handling
routes/auth.js       Register, login, logout, current user
routes/quiz.js       Dashboard, quiz start, answer save, submit, history, results
lib/db.js            Async JSON store: atomic writes, write queue, corruption backup
lib/scoring.js       Server-side scoring
lib/seed.js          Sample quizzes
middleware/auth.js   Route protection
views/               HTML pages (protected pages are served only to logged-in users)
public/              CSS and client JavaScript
```

## How it meets the requirements

- **Passwords**: bcrypt via `bcryptjs` (cost 10, `BCRYPT_ROUNDS` to change). Only hashes are stored.
- **Sessions**: express-session, httpOnly + SameSite cookie, expires after `SESSION_HOURS` of inactivity, session id regenerated on login.
- **Answers stay secret**: the quiz API sends questions and options only. Correct answers and explanations are returned after submission, from the results endpoint.
- **Server-side scoring**: the client sends selected option indexes; the server computes correct, incorrect, unanswered, marks, percentage and pass/fail (`PASS_PERCENTAGE`, default 50).
- **One attempt per quiz**: enforced in a serialised write, so double-clicks and parallel requests cannot create or submit twice.
- **Timer integrity**: the deadline is stored on the server. Answers are saved as you go; if the timer expires while you are away, the attempt is scored from the saved answers.
- **Privacy**: results and history are filtered by the logged-in user. Someone else's attempt returns 404.
- **Data safety**: writes go to a temp file and are renamed into place. An unreadable JSON file is renamed to `*.corrupt-<time>` and recreated, never silently overwritten.

## Notes

- Sessions use Express' in-memory store, which is fine for a college project. Users must log in again after a server restart; stored data is not affected.
- To add quizzes, edit `data/quizzes.json` (same shape as `lib/seed.js`) and restart.
- Behind HTTPS in production, set `NODE_ENV=production` and `COOKIE_SECURE=true`.

## Deploy to Netlify

On Netlify the Express app runs as a Netlify Function (`netlify/functions/api.js`). JSON data and sessions are stored in Netlify Blobs instead of local files, because function filesystems are temporary. The storage interface is the same, so the routes are unchanged (`lib/db-blobs.js`, `lib/session-store.js`). Writes use compare-and-set with retries, so simultaneous requests cannot overwrite each other.

1. Push the project to a GitHub repository.
2. In Netlify: **Add new site > Import an existing project**, pick the repo. The build settings come from `netlify.toml` (no changes needed).
3. Before the first deploy, open **Site configuration > Environment variables** and add:
   - `SESSION_SECRET`: a long random string (required; the function refuses to start without it)
   - `PASS_PERCENTAGE`: optional, default 50
4. Deploy. Open the site URL, register, and take a quiz.

Notes:
- Quizzes are seeded into Blobs on the first request. To change them later, edit `lib/seed.js` and delete the `quizzes` entry in the Blobs store, then redeploy.
- Sessions expire 2 hours after login on Netlify (the store does not refresh the expiry on activity).
- The login rate limit is per function instance, so it is a soft limit on Netlify.
- Test the Netlify code path without deploying: `node test/netlify-handler.test.js`
