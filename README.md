# Winter Break 2026 Trip

A shared winter break planning form for New Mexico, following the original Google Form’s question wording, answer options, and order. The custom availability calendar follows the supplied sketch.

## What works

- Sunday December 13, 2026 through Saturday January 9, 2027, in a four-week Sunday-first calendar.
- Finals December 13–17, Christmas Eve/Day December 24–25, and classes January 6–9 are gray and unavailable.
- Select any number of remaining days. Each day shows the saved group count; desktop hover reveals respondents’ first names. Names are omitted from the touch interface.
- The best three consecutive eligible days are calculated from respondents available on **all three days**. Ties favor the earlier dates.
- Every Other field has an **Add suggestion** button. Suggestions are stored immediately, appear for everyone connected, and become ordinary selectable options. Case-insensitive duplicates are combined. A suggestion does not submit a response.
- Group-chat platform remains single choice; activities, places, and contributions allow multiple choices.
- Save a response and return in the same browser to edit it. Updating replaces that response rather than adding another person.
- Live synchronization uses Server-Sent Events, including reconnect and initial resynchronization.
- Public data includes first names, availability, and aggregate option counts. Last names, phone numbers, invite notes, and individual non-calendar answers are not returned by the public API.

## Run locally

Requires **Node.js 24 recommended** (minimum 22.13 for built-in SQLite). No third-party runtime dependencies or API keys.

```sh
npm ci
npm start
```

Open <http://localhost:3000>. Test with `npm test`.

Optional environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP listening port |
| `DATA_DIR` | `./data` next to server.js | Directory for SQLite database, including WAL files |
| `NODE_ENV` | unset | Set to `production` behind HTTPS to enable Secure cookies |

Use one running server instance and a persistent writable data directory. SQLite commits are transactional and survive process restarts. Back up the data directory using a SQLite-aware backup or with the service stopped. Do not place it in the public folder or commit it to git.

## Deploy from GitHub

This app needs a Node backend; GitHub Pages alone cannot host its shared data.

### Render

The included `render.yaml` is a Blueprint for one Node web service with a 1 GB persistent disk. Its `starter` service and disk are **paid resources**; review the current Render pricing before deploying. This repository does not provision anything automatically.

1. Create a Render Blueprint from the repository and review its proposed service and disk.
2. The Blueprint sets Node 24, `npm ci`, `npm start`, `NODE_ENV=production`, `DATA_DIR=/var/data/winter-break`, and `/health` for health checks.
3. Deploy and share the resulting HTTPS service URL. Check two browsers to confirm live suggestions and responses.

For a temporary free service, omit the disk and set a writable `DATA_DIR` such as `/tmp/winter-break`. Responses and suggestions can disappear on redeployment, restart, or instance replacement; use persistent storage for the actual poll.

### Docker or another Node host

```sh
docker build -t winter-break-planner .
docker run --rm -p 3000:3000 -e NODE_ENV=development -v winter-break-data:/app/data winter-break-planner
```

The example uses development cookie settings for local HTTP. In production, set `NODE_ENV=production`, use HTTPS via a reverse proxy, and forward SSE without buffering. Run a single instance with the persistent volume mounted at `DATA_DIR`.

## Organizer access and editing

Contact details are available to the server owner through the database, not a public admin screen. On the data-owning host:

```sh
node scripts/export-responses.js > responses.json
```

Set `DATA_DIR` first if different from the default. The export contains private contact details; keep it out of source control.

The app uses an unguessable HttpOnly browser cookie to recognize a response. Clearing cookies, switching browser/device, or using private browsing creates a new response identity. There is no email, password, or cross-device recovery flow. Do not share browser cookies. The app is intended for a small trusted group; a public deployment can receive unsolicited suggestions and submissions.

## Project layout

- `server.js`: HTTP routes, SQLite persistence, validation, private responses, SSE.
- `options.json`: exact starting answer labels from the inspiration form.
- `public/`: responsive form, calendar, original winter illustration.
- `test/server.test.js`: calendar exclusions, true overlap, API validation, privacy, session isolation, live updates, deduplication, and restart persistence.
- `.github/workflows/test.yml`: Node 24 CI on pushes and pull requests.

The Google Form is used as a design/content reference; this app saves its own responses and does not submit to or import from Google Forms.
