# Eagle Speed Express Courier & Cargo

Responsive customer website and Cloudflare Worker. Requires Node 24.

## Local development

Run `npm ci`, `npm test` and `npm run dev`. Vite serves a synthetic in-memory Operations service. Use only sample information. Sign in with alpha or beta and password test-only. Beta lacks a pickup address. Try ES0000, 00099 (multiple couriers), OFFLINE, destination 400001 or centre Andheri. Recovery is simulated. Camera access requires HTTPS or localhost.

## Cloudflare

The GitHub Actions workflow tests, builds and deploys eagle-speed-express from main. Configure repository Actions secrets CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (Workers Scripts edit for the intended account). Run the workflow manually after adding secrets if needed. Alternatively use Workers Builds with main, build command npm run build and deploy command npx wrangler deploy. Use one deployment path.

## Database and account management

Cloudflare provisions a SQLite-backed Durable Object on deployment. Keep the EagleStore class, migration tag and object name stable across upgrades. The single shared store is intended for the pilot. One client ID owns one set of bookings and pickups. Never reuse an ID for a different business.

Set ADMIN_KEY as an encrypted secret in the Cloudflare Worker settings. Generate a unique random value of 32 or more characters with a password manager. Do not use the Cloudflare token or any local testing value. Visit /owner over HTTPS to unlock the owner console. It stays locked without the secret. Use Log out when finished, especially on a shared device. The owner session uses a separate eight-hour HttpOnly cookie scoped to /api/admin and survives reloads. Rotating ADMIN_KEY invalidates these sessions. Signing in or out at /client leaves /owner unchanged, and vice versa. Separate browser profiles are recommended for different people on a shared computer. Anyone with this key can manage all clients. Rotate it if compromised.

Create client IDs and issue unique random passwords of at least 16 characters using a secure channel. Verify identities independently before password resets. Reset enables an account and revokes all its sessions. Disable also revokes sessions. Clients must sign in again after eight hours. The console shows recovery requests and the latest 100 pickups. Pickup acceptance means durable insertion into this queue. There is no external staff notification.

Record bookings and subsequent events against the exact client ID, courier and document number. Public tracking uses stored events. Partner synchronization is not configured. PIN and centre queries still require OPS_URL and OPS_TOKEN. Do not enable public rollout until external data, staff handling, privacy and retention arrangements are verified.

## Local database test

Run npm run build, then npx wrangler dev --local --port 8799 --var ADMIN_KEY:local-testing-only-do-not-use-in-production with disposable local storage. In a second terminal run node isolation.mjs. This creates synthetic clients and bookings only in the local Worker. npm run dev uses the separate in-memory fixture instead.

## Proof of delivery

After recording Delivered, select Upload proof of delivery in /owner. Match the client ID, carrier and document number. Crop and redact the receipt before uploading. Include only the authorized shipment, with no other labels, phone numbers, addresses or weights. Redaction is manual. Use JPEG or PNG up to 12 MB. The browser converts the image to JPEG and limits the stored file to about 1 MB. Repeating the upload replaces the earlier image.

The signed-in client can open POD from the delivered booking or journey. Proof images are fetched on demand with session and shipment ownership checks. Public tracking displays no image. Only enter public city or hub names in the optional tracking location field. Timeline timestamps show the time the event was recorded in India Standard Time.
