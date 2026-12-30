import assert from "node:assert/strict";
const secret = "local-testing-only-do-not-use-in-production";
const password = crypto.randomUUID();
async function send(action, body, cookie = "", expected = 200) {
  const res = await fetch(
    (process.env.EAGLE_ISOLATION_URL || "http://127.0.0.1:8799") +
      "/api/" +
      action,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie },
      body: JSON.stringify(body),
    },
  );
  assert.equal(
    res.status,
    expected,
    action + " " + (body.op || "") + " returned " + res.status,
  );
  if (
    (action === "login" ||
      (action === "staff" && body.op === "login") ||
      (action === "admin" && body.op === "unlock")) &&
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
  branch: "Mumbai",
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
const citySite = async (branch, location) => {
  await admin("site", {
    account: a,
    branch,
    location,
    address: location + " pickup",
  });
  return (await admin("dashboard")).sites.find(
    (s) => s.account === a && s.location === location,
  ).site;
};
const delhi = await citySite("Delhi", "Okhla"),
  mum = await citySite("Mumbai", "Andheri");
for (const department of ["Sales", "HR"])
  await admin("team", { site: delhi, department });
const sales = { site: delhi, branch: "Delhi", department: "Sales" };
const job = { ...shipment, ...sales, id: "dept" + tag };
await send("admin", { secret, op: "book", ...job, branch: "Mumbai" }, "", 400);
await send(
  "admin",
  { secret, op: "book", ...job, department: "Unknown" },
  "",
  400,
);
await send("admin", { secret, op: "book", ...job, user: b }, "", 400);
await admin("book", job);
await admin("book", { ...job, id: "hr" + tag, department: "HR" });
await admin("book", {
  ...shipment,
  id: "mum" + tag,
  site: mum,
  branch: "Mumbai",
});
await admin("update", { ...job, status: "Delivered" });
await admin("pod", { ...job, image });
const grant = async (department) => {
  const user = "loc" + department + tag;
  await admin("create", { user, password, site: delhi, department });
  return send("login", { user, password });
};
const loc = await grant(""),
  salesCookie = await grant("Sales"),
  hr = await grant("HR");
assert.equal((await send("bookings", dates, loc)).rows.length, 2);
const scoped = (
  await send("bookings", { ...dates, site: mum, user: a }, salesCookie)
).rows;
assert.equal(scoped.length, 1);
assert.equal(scoped[0].location, "Okhla");
assert.equal(scoped[0].department, "Sales");
assert.equal((await send("bookings", dates, ca)).rows.length, 4);
await send("pod", job, hr, 404);
await send("pod", shipment, salesCookie, 404);
assert.equal((await send("pod", job, salesCookie)).image, image);
await send("pickup", { key: crypto.randomUUID(), count: 1 }, salesCookie);
assert(
  (await admin("list")).pickups.some(
    (x) => x.user === "locsales" + tag && x.address === "Okhla pickup",
  ),
);
const mapping = {
  ...sales,
  carrier: "Shree Maruti",
  external: "EXT" + tag,
  franchise: "Test",
};
await admin("map", mapping);
await send(
  "admin",
  { secret, op: "map", ...mapping, department: "HR" },
  "",
  409,
);
const current = await admin("dashboard");
assert.deepEqual(await admin("dashboard", { version: current.version }), {
  unchanged: true,
});
await admin("unmap", mapping);
assert.notEqual(
  (await admin("dashboard", { version: current.version })).version,
  current.version,
);
const sequence = await Promise.all(
  [1, 2, 3].map(() => admin("number", { branch: "Bangalore" })),
);
assert.equal(new Set(sequence.map((x) => x.id)).size, 3);
assert(sequence.every((x) => /^\d{2}03\d{10}$/.test(x.id)));
async function employee(role, branch = "Delhi") {
  const user = role.toLowerCase().replace(" ", "") + branch.toLowerCase() + tag;
  await admin("staffCreate", { user, password, role, branch });
  const cookie = await send("staff", { op: "login", user, password });
  return { user, cookie };
}
const clerk = await employee("Booking"),
  driver = await employee("Driver"),
  agent = await employee("Customer Care");
const desk = (c) => send("staff", { op: "desk" }, c.cookie);
assert(!(await desk(clerk)).sites.some((x) => x.site === mum));
assert(!(await desk(agent)).orders.some((x) => x.id === "mum" + tag));
assert(!JSON.stringify(await desk(agent)).includes("paise"));
assert.equal((await desk(driver)).orders.length, 0);
const payload = {
  ...counter,
  ...job,
  kind: "Credit",
  op: "book",
  id: "clerk" + tag,
};
await send("staff", payload, agent.cookie, 403);
await send(
  "staff",
  { ...payload, site: mum, branch: "Mumbai" },
  clerk.cookie,
  403,
);
await send("staff", payload, clerk.cookie);
await send("staff", { op: "dashboard" }, clerk.cookie, 403);
const queuedOcr = {
  ...payload,
  id: "queued" + tag,
  image: undefined,
  ocrBookingKey: crypto.randomUUID(),
  ocrBookingScope: `staff:${clerk.user}:Delhi`,
};
const awbCheck = { op: "ocrAwb", id: queuedOcr.id, carrier: queuedOcr.carrier };
assert.deepEqual(await send("staff", awbCheck, clerk.cookie), {
  duplicate: false,
});
await send("staff", awbCheck, agent.cookie, 403);
await send(
  "staff",
  { ...queuedOcr, ocrBookingScope: "owner" },
  clerk.cookie,
  403,
);
await send("staff", { ...queuedOcr, image }, clerk.cookie, 400);
await Promise.all([0, 1].map(() => send("staff", queuedOcr, clerk.cookie)));
assert.deepEqual(await send("staff", awbCheck, clerk.cookie), {
  duplicate: true,
});
assert.equal(
  (await send("track", awbCheck)).events.filter(
    (event) => event.status === "Booked",
  ).length,
  1,
);
await send(
  "staff",
  { ...queuedOcr, destination: "Changed on retry" },
  clerk.cookie,
  409,
);
await send(
  "staff",
  { ...queuedOcr, ocrBookingKey: crypto.randomUUID() },
  clerk.cookie,
  409,
);
await send("admin", { ...queuedOcr, secret }, "", 403);
const event = {
  op: "update",
  carrier: payload.carrier,
  id: payload.id,
  status: "Delivered",
};
await send("staff", event, driver.cookie, 403);
await admin("assign", {
  user: driver.user,
  carrier: event.carrier,
  id: event.id,
});
assert.equal((await desk(driver)).orders[0].id, event.id);
await send("staff", event, driver.cookie);
await send("staff", { ...event, op: "pod", image }, driver.cookie);
assert.equal((await send("pod", event, salesCookie)).image, image);
await send("pod", event, hr, 404);
await admin("staffDisable", { user: driver.user });
await send("staff", { op: "desk" }, driver.cookie, 401);
await admin("vendor", {
  name: "CoLoader " + tag,
  branch: "Delhi",
  cycle: "Weekly",
});
await admin("card", {
  account: a,
  ...sales,
  carrier: "DTDC",
  mode: "Surface",
  service: "Standard",
  type: "DOX",
  city: "",
  start: "2025-01-01",
  first: 500,
  base: 5000,
  step: 500,
  extra: 2000,
});
const priced = await admin("dashboard");
const vendor = priced.vendors.find((x) => x.name === "CoLoader " + tag);
const card = priced.cards.find((x) => x.account === a);
await admin("cost", {
  carrier: "DTDC",
  id: job.id,
  kind: "Co-Loader",
  ref: "Test",
  vendor: vendor.n,
  calc: {
    grams: 10000,
    length: 60,
    width: 40,
    height: 30,
    divisor: 5000,
    rate: 8500,
  },
});
assert.equal(
  (await admin("dashboard")).costs.find((x) => x.id === job.id).amount,
  122400,
);
const rated = { ...payload, type: "DOX", id: "rate" + tag, card: card.n };
await send("staff", rated, clerk.cookie, 409);
await send("staff", { ...rated, paise: 9000 }, clerk.cookie);
const privateCheck = JSON.stringify(await send("bookings", dates, salesCookie));
assert.doesNotMatch(
  privateCheck,
  /paise|appliedRate|122400|grams|vendor|costs|price/,
);
await send(
  "pickup",
  { count: 1, key: crypto.randomUUID(), site: mum },
  salesCookie,
  403,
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
