# Eagle Speed Express Courier & Cargo

Responsive customer website and Cloudflare Worker. Requires Node 24.

## Local development

Run `npm ci`, `npm test` and `npm run dev`. Vite serves a synthetic in-memory Operations service. Use only sample information. Sign in with alpha or beta and password test-only. Beta lacks a pickup address. Try ES0000, 00099 (multiple couriers), OFFLINE, destination 400001 or centre Andheri. Recovery is simulated. Camera access requires HTTPS or localhost.

## Cloudflare

The GitHub Actions workflow tests, builds and deploys eagle-speed-express from main. Configure repository Actions secrets CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (Workers Scripts edit for the intended account). Run the workflow manually after adding secrets if needed. Alternatively use Workers Builds with main, build command npm run build and deploy command npx wrangler deploy. Use one deployment path.

## Database and account management

Cloudflare provisions a SQLite-backed Durable Object on deployment. Keep the EagleStore class, migration tag and object name stable across upgrades. The single shared store is intended for the pilot. One client ID owns one set of bookings and pickups. Never reuse an ID for a different business.

Set ADMIN_KEY as an encrypted secret in the Cloudflare Worker settings. Generate a unique random value of 32 or more characters with a password manager. Do not use the Cloudflare token or any local testing value. Visit /owner over HTTPS. The first time, choose "Use Owner key" and set an Owner ID and a password of 12 or more characters; after that sign in with those. Keep the key safe for recovery. It stays locked without the secret. Use Log out when finished, especially on a shared device. The owner session uses a separate eight-hour HttpOnly cookie scoped to /api/admin and survives reloads. Rotating ADMIN_KEY invalidates these sessions. Signing in or out at /client leaves /owner unchanged, and vice versa. Separate browser profiles are recommended for different people on a shared computer. Anyone with this key can manage all clients. Rotate it if compromised.

Create client IDs and issue unique passwords of at least 8 characters (not only numbers) using a secure channel. Verify identities independently before password resets. Reset enables an account and revokes all its sessions. Disable also revokes sessions. Clients must sign in again after eight hours. The console shows recovery requests and the latest 100 pickups. Pickup acceptance means durable insertion into this queue. There is no external staff notification.

Record bookings and subsequent events against the exact client ID, courier and document number. Public tracking uses stored events. Partner synchronization is not configured. PIN and centre queries still require OPS_URL and OPS_TOKEN. Do not enable public rollout until external data, staff handling, privacy and retention arrangements are verified.

## Local database test

Run npm run build, then npx wrangler dev --local --port 8799 --var ADMIN_KEY:local-testing-only-do-not-use-in-production with disposable local storage. In a second terminal run node isolation.mjs. This creates synthetic clients and bookings only in the local Worker. npm run dev uses the separate in-memory fixture instead.

## Proof of delivery

After recording Delivered, select Upload proof of delivery in /owner. Match the client ID, carrier and document number. Crop and redact the receipt before uploading. Include only the authorized shipment, with no other labels, phone numbers, addresses or weights. Redaction is manual. Use JPEG or PNG up to 12 MB. The browser converts the image to JPEG and limits the stored file to about 1 MB. Repeating the upload replaces the earlier image.

The signed-in client can open POD from the delivered booking or journey. Proof images are fetched on demand with session and shipment ownership checks. Public tracking displays no image. Only enter public city or hub names in the optional tracking location field. Timeline timestamps show the time the event was recorded in India Standard Time.

## Multi-branch pilot

1. In Owner → Branches, enter the actual address and dispatch PIN for Mumbai, Delhi and Bangalore. Counts use the booking branch. Existing shipments without an allocation remain under Unassigned. Open an old shipment to assign it once after checking the company, location and department. This grants access to the shipment and any POD.
2. In My Clients, create the company account first. This login sees every location and department in its own company. Never give the company credentials to a restricted user. Add locations under their servicing branch, add departments and create separate logins for individual locations or departments. A location login includes its future departments. Scope is enforced on the server for bookings, POD and pickups. A company with no configured location can still be booked by the owner. Branch staff need a configured client location for credit bookings.
3. Map the franchise account ID and courier client ID inside the location. The lookup key includes the Eagle branch and carrier. Maps are local records for reference during booking. No external shipment sync is active.
4. Owner → Staff issues an individual login for one role in one branch. Use /staff for all roles. The /booking, /driver and /care aliases load the same authenticated staff portal. Customer Care can search and track branch orders. Booking can also enter credit and retail orders, view selling rates for its branch and generate an Eagle AWB. Drivers can update assigned deliveries and upload POD for delivered account shipments. Assign a driver in Order details. The staff cookie is separate from client and owner cookies.
5. Select Eagle Speed in booking for the internal AWB generator. Format is IST year, branch code 01/02/03 and a ten-digit sequence. Reserving a number consumes it even if the form is closed. External AWBs are entered separately.
6. Local OCR runs on printed English labels with Tesseract.js. The initial scan downloads the bundled worker, one WASM core and language file. Review the suggestions before applying them. No scan image is sent to an OCR vendor. The separate shipment photo field uploads a photo to the application. Only use authorized labels. Run the prebuild step through npm run build so the pinned local OCR assets are present.
7. Rate cards use a base charge and additional weight slabs. Exact city takes priority within each scope. The most specific applicable scope wins, then the latest effective date and version. The operator can use the suggested selling price or enter a manual charge. An applied quote is checked at save time.
8. Add branch Co-Loaders and settlement frequency, then enter costs in Order details. One record per category per AWB is supported. Replacing it overwrites the previous amount. Use the negotiated per-kg rate, actual grams and optional dimensions in cm for one parcel. Enter the carrier divisor. Separate Porter pickup and delivery amounts are supported. The owner CSV contains sensitive figures. The difference between charges and recorded costs is not a full P&L, invoice or payment ledger.

The home refresh checks a version and skips the full data query when unchanged. Owner data still loads together after changes. Staff order pages are limited to 30 records. Confirm production-scale pagination, private object storage, retention, independent backups and recovery before full rollout. Never use local test credentials for deployed environments.
