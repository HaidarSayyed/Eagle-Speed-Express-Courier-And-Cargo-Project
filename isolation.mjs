import assert from "node:assert/strict";
const secret = "local-testing-only-do-not-use-in-production";
const password = crypto.randomUUID();
async function send(action, body, cookie = "", expected = 200) {
  const res = await fetch("http://127.0.0.1:8799/api/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify(body),
  });
  assert.equal(
    res.status,
    expected,
    action + " " + (body.op || "") + " returned " + res.status,
  );
  if (
    (action === "login" || (action === "admin" && body.op === "unlock")) &&
    expected === 200
  ) {
    const c = res.headers.get("set-cookie");
    assert.match(c, /HttpOnly; SameSite=Strict; Max-Age=28800; Secure/);
    if (action === "admin")
      assert.match(c, /^eagle_owner=[^;]+; Path=\/api\/admin;/);
    return c.split(";")[0];
  }
  return res.json();
}
const dates = { from: "2020-01-01", to: "2099-01-01" };
const admin = (op, data = {}) => send("admin", { secret, op, ...data });
const tag = crypto.randomUUID().slice(0, 8);
const a = "a" + tag,
  b = "b" + tag;
const shipment = {
  user: a,
  carrier: "DTDC",
  id: "00" + tag,
  date: "2026-01-01",
  name: "Private name",
  destination: "Delhi",
  type: "Parcel",
  service: "Standard",
};
await send("bookings", dates, "", 401);
await send("admin", { op: "list" }, "", 401);
await send("admin", { op: "list", secret: crypto.randomUUID() }, "", 401);
await send("admin", { op: "list", secret: " " + secret + " " });
for (const user of [a, b])
  await admin("create", {
    user,
    company: user,
    address: "Address " + user,
    password,
  });
for (const invalid of [
  { service: "COD" },
  { paymentMode: "Cash on delivery" },
  { codAmount: 5000 },
]) {
  await send("admin", { secret, op: "book", ...shipment, ...invalid }, "", 400);
}
await admin("book", shipment);
await admin("update", { ...shipment, status: "Dispatched" });
const track = await send("track", { id: shipment.id });
assert.equal(track.status, "Dispatched");
assert(!JSON.stringify(track).includes("Private"));
await send("login", { user: a, password: "wrong" }, "", 401);
const ca = await send("login", { user: a, password }),
  cb = await send("login", { user: b, password });
assert.equal(
  (await send("bookings", { ...dates, user: b }, ca)).rows.length,
  1,
);
assert.equal(
  (await send("bookings", { ...dates, user: a }, cb)).rows.length,
  0,
);
// Both roles can use one browser without sharing access or revocation.
const ownerCookie = await send("admin", { op: "unlock", secret });
await send("bookings", dates, ownerCookie, 401);
await send("admin", { op: "dashboard" }, ca, 401);
await send("admin", { op: "dashboard" }, ownerCookie + "; " + ca);
const otherClient = await send("login", { user: b, password }, ownerCookie);
await send("logout", {}, otherClient + "; " + ownerCookie);
await send("admin", { op: "dashboard" }, ownerCookie);
await send("admin", { op: "logout" }, ownerCookie + "; " + ca);
await send("admin", { op: "dashboard" }, ownerCookie, 401);
await send("bookings", dates, ca);
await send("admin", { op: "disable", user: a }, cb, 401);
const image = "data:image/jpeg;base64,/9j/2Q==";
const proof = { ...shipment, image };
await send("admin", { op: "pod", secret, ...proof }, "", 404);
await admin("update", { ...shipment, status: "Delivered", hub: "Delhi" });
await send("admin", { op: "pod", secret, ...proof, user: b }, "", 404);
await admin("pod", proof);
await send("pod", shipment, "", 401);
await send("pod", shipment, cb, 404);
await send("pod", { ...shipment, carrier: "Delhivery" }, ca, 404);
assert.deepEqual(await send("pod", shipment, ca), { image });
const delivered = await send("track", shipment);
assert.equal(delivered.events[0].hub, "Delhi");
assert(!JSON.stringify(delivered).includes(image));
await admin("billing", { ...shipment, paise: 987654 });
const [row] = (await send("bookings", dates, ca)).rows;
assert.deepEqual(Object.keys(row).sort(), [
  "carrier",
  "date",
  "deliveredAt",
  "destination",
  "dispatched",
  "hasPod",
  "id",
  "name",
  "service",
  "status",
  "type",
]);
assert.doesNotMatch(
  JSON.stringify([row, await send("track", shipment)]),
  /987654|paise|rateCard|sellingRate|purchaseRate|charges/i,
);
assert(row.hasPod && row.deliveredAt === delivered.events[0].time);
assert(!row.image);
const key = crypto.randomUUID();
await Promise.all(
  [ca, ca, cb].map((cookie) =>
    send("pickup", { key, count: 12, user: a }, cookie),
  ),
);
const pickups = (await admin("list")).pickups.filter((p) =>
  [a, b].includes(p.user),
);
assert.equal(pickups.length, 2);
assert(pickups.every((p) => p.address === "Address " + p.user));
const counter = {
  ...shipment,
  id: "cash-" + tag,
  kind: "Retail",
  paise: 12550,
  image,
  details: {
    sender: "Private sender",
    senderPin: "400101",
    senderMobile: "9123456789",
    senderAddress: "Owner only",
    pin: "400001",
    mobile: "9876543210",
    address: "Test",
    mode: "Surface",
    grams: 1234,
    value: 0,
    content: "Documents",
  },
};
await send("admin", { secret, op: "book", ...counter, paise: -1 }, "", 400);
await send(
  "admin",
  {
    secret,
    op: "book",
    ...counter,
    details: { ...counter.details, cod: true },
  },
  "",
  400,
);
await admin("book", counter);
const dashboard = await admin("dashboard");
const cash = dashboard.orders.find((x) => x.id === counter.id);
assert.equal(cash.owner, "@retail");
assert.equal(cash.paise, 12550);
assert(!dashboard.clients.some((x) => x.user === "@retail"));
assert.equal((await admin("details", counter)).image, image);
await send("admin", { op: "details", ...counter }, ca, 401);
assert(
  !(await send("bookings", dates, ca)).rows.some((x) => x.id === counter.id),
);
const publicInfo = JSON.stringify(
  await send("track", { id: counter.id, carrier: counter.carrier }),
);
for (const field of ["grams", "paise", "Private sender", "9876543210", image])
  assert(!publicInfo.includes(field));
await admin("followup", {
  ...counter,
  rule: "DRS Pending Lock",
  deadline: "2026-01-02T00:00:00Z",
});
assert.equal((await admin("details", counter)).rule, "DRS Pending Lock");
await admin("followup", { ...counter, rule: "" });
assert.equal((await admin("details", counter)).grams, 1234);
await admin("billing", { ...counter, paise: 12000 });
assert.equal(
  (await admin("dashboard")).orders.find((x) => x.id === cash.id).kind,
  "Retail",
);
await admin("reset", { user: a, password: crypto.randomUUID() });
await send("bookings", dates, ca, 401);
await send("login", { user: a, password }, "", 401);
await send("logout", {}, cb);
await send("bookings", dates, cb, 401);
const fresh = await send("login", { user: b, password });
await admin("disable", { user: b });
await send("pickup", { key, count: 12 }, fresh, 401);
await send("login", { user: b, password }, "", 401);
console.log("Worker SQLite isolation and session checks passed");
