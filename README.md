# Eagle Speed Express Courier & Cargo

Responsive customer website and Cloudflare Worker. Requires Node 24.

## Local development

Run `npm ci`, `npm test` and `npm run dev`. Vite serves a synthetic in-memory Operations service. Use only sample information. Sign in with alpha or beta and password test-only. Beta lacks a pickup address. Try ES0000, 00099 (multiple couriers), OFFLINE, destination 400001 or centre Andheri. Recovery is simulated. Camera access requires HTTPS or localhost.

## Cloudflare

The GitHub Actions workflow tests, builds and deploys eagle-speed-express from main. Configure repository Actions secrets CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (Workers Scripts edit for the intended account). Run the workflow manually after adding secrets if needed. Alternatively use Workers Builds with main, build command npm run build and deploy command npx wrangler deploy. Use one deployment path.

Production excludes fixture.js. Configure Worker secrets OPS_URL (HTTPS base URL without trailing slash) and OPS_TOKEN before accepting customers. Without these the site renders but data requests return unavailable. Confirm the actual Operations API and adapt worker.js before launch. Rate limit login, recovery and public lookups at the edge and upstream. Review retention, branding and legal notices before launch.

## Proposed Operations contract

Every endpoint accepts a JSON POST with bearer authentication and returns JSON. X-Session carries the opaque business session for authenticated requests. Issue high-entropy short-lived sessions, enforce expiry, revoke on logout and authorize every booking and pickup server-side. Do not trust ownership or addresses from the browser.

- /login accepts user and password and returns token. /recover accepts user and initiates staff-assisted recovery with a generic success response. /logout invalidates the session.
- /bookings accepts inclusive from and to dates (YYYY-MM-DD). Return company, user and rows scoped to the session. Each row supplies owner equal to user, date, name, destination, type, service and the shipment fields id (string), carrier, status, dispatched (boolean).
- /track accepts id and optional carrier. Return an array of exact matches from Eagle records with shipment fields and events containing ISO time and status. Use the carriers and statuses in worker.js. Resolve partner updates upstream. Return an empty array for unknown IDs, saved true for cached updates during outages, or 503 when unavailable. Never send internal remarks or private measurements.
- /network accepts query and returns verified entries with name, address and phone strings. /pin accepts to and optional from, returns covered boolean and optional estimate string.
- /pickup accepts count and key. Use the saved address or return 422. Atomically deduplicate by customer and key, validate the count on repeat and return accepted true, count and key only after durable staff acceptance. Never create a shipment.

Return 401 for invalid sessions. Use 503 for upstream failures. Local checks do not establish partner connectivity or staff receipt.
