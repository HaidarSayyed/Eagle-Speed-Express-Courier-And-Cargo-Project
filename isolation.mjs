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
  if (action === "login" && expected === 200) {
    const c = res.headers.get("set-cookie");
    assert.match(c, /HttpOnly; SameSite=Strict; Max-Age=28800; Secure/);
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
await send("admin", { op: "disable", user: a }, cb, 401);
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
