import test from "node:test";
import assert from "node:assert/strict";
import { handle } from "./worker.js";
import { fixture, pickups, records } from "./fixture.js";
async function send(path, data, cookie = "", expected = 200) {
  const res = await handle(
    new Request("https://example.org/api/" + path, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify(data),
    }),
    fixture,
    true,
  );
  assert.equal(res.status, expected);
  const body = await res.json();
  assert.doesNotMatch(JSON.stringify(body), /weight|remarks|500 g/);
  return path === "login" ? res.headers.get("set-cookie").split(";")[0] : body;
}
for (const { id, carrier, status } of records)
  test(carrier + " " + id, async () => {
    const r = await send("track", { id, carrier });
    assert.deepEqual([r.id, r.carrier, r.status], [id, carrier, status]);
    assert(!r.name && !r.owner);
  });
test("ambiguity, saved, unknown and unavailable", async () => {
  assert.equal((await send("track", { id: "00099" })).choices.length, 5);
  assert((await send("track", { id: "ES0007" })).saved);
  assert((await send("track", { id: "missing" })).missing);
  await send("track", { id: "OFFLINE" }, "", 503);
});
test("sessions, ownership, date ranges and pickup retries", async () => {
  const dates = { from: "2000-01-01", to: "2100-01-01" };
  await send("bookings", dates, "", 401);
  for (const user of ["alpha", "beta"]) {
    const cookie = await send("login", { user, password: "test-only" });
    const result = await send("bookings", dates, cookie);
    assert.deepEqual(
      result.rows.map((x) => x.id),
      records.filter((x) => x.owner === user).map((x) => x.id),
    );
    const date = result.rows[0].date;
    assert.equal(
      (await send("bookings", { from: date, to: date }, cookie)).rows.length,
      5,
    );
    for (const count of [0, -1, 1.5, "", null])
      await send("pickup", { count, key: crypto.randomUUID() }, cookie, 400);
    for (const count of [1, 12]) {
      const args = { count, key: crypto.randomUUID() };
      await Promise.all(
        [1, 2, 3].map(() =>
          send("pickup", args, cookie, user === "alpha" ? 200 : 422),
        ),
      );
    }
    await send("logout", {}, cookie);
    await send("bookings", dates, cookie, 401);
  }
  assert.deepEqual(
    [...pickups.values()].map((x) => x.count),
    [1, 12],
  );
});
