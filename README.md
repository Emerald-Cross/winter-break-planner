# Winter Break 2026 Trip

A static group trip planner with a Google Apps Script backend and private Google Sheets storage. No Node server, Render service, or paid database is needed. Node is used only for local automated checks.

## Publish the website

In GitHub **Settings → Pages → Build and deployment**, choose **GitHub Actions**. The `Publish planner` workflow publishes `public/` when `main` changes; use its **Run workflow** button after enabling Pages if necessary.

The site URL is https://emerald-cross.github.io/winter-break-planner/ . Any static host can also serve `public/` over HTTPS without a build step.

## Google Apps Script backend

The deployed endpoint is configured in `public/api.js`. Its source is in `apps-script/Code.gs`.

For a new deployment:

1. Create a Google Sheet and open **Extensions → Apps Script**.
2. Paste `apps-script/Code.gs`, save, and run `setup()` once. Authorize spreadsheet access.
3. Deploy a **Web app**, executing as **Me**, with access for **Anyone**. Organizational policies may restrict this option.
4. Put the deployment's `/exec` URL in `public/api.js`.

Keep the spreadsheet private. `setup()` creates the Responses and Suggestions tabs and can be rerun without deleting data. User text is stored as JSON to prevent spreadsheet formulas. Contact details and individual responses are in the private Responses tab; the public state contains only first names, dates, aggregate counts, and shared options.

After editing Apps Script, update the deployment through **Deploy → Manage deployments → Edit → New version** to retain its URL. Merely saving the editor does not update the deployed version.

## Planner behavior

- Four-week Sunday-first calendar: December 13, 2026–January 9, 2027.
- Finals December 13–17, Christmas December 24–25, and classes January 6–9 are unavailable.
- Desktop hover reveals first names. Mobile omits the name tooltip.
- The best three-day overlap counts people available on all three consecutive eligible days; ties favor the earliest dates.
- Add suggestion saves immediately, deduplicates case-insensitively, and selects that option for the author. Saving the response records their vote.
- Other visible browsers fetch updates every 15 seconds; hidden tabs pause polling and refresh when opened again. Apps Script response time adds to that delay.
- Saving again in the same browser updates that person's existing response.
- An unguessable token in localStorage identifies each browser; only its hash is stored in the Sheet. Clearing storage or switching browsers creates a new identity. Do not share the token.

The frontend makes credential-free requests and sends POST JSON as `text/plain` to avoid CORS preflight. It follows Apps Script's ContentService redirects and checks the JSON `ok` field, including when HTTP status is 200. No success is reported from an opaque `no-cors` response.

This replaces the earlier SQLite backend. Existing SQLite responses are not migrated automatically. The Google Form is a content reference; this site does not submit to Google Forms.

## Local development

Serve `public/` with any static server, for example `python3 -m http.server 8000 --directory public`. This contacts the configured Google backend.

Run `npm test` with Node 24 for API adapter, calendar, and mocked Apps Script storage checks. These do not write to the deployed spreadsheet. Google deployment permissions and browser CORS behavior still require a live browser check.
