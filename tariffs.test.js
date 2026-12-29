import { quote, freight } from "./tariffs.js";
import test from "node:test";
import assert from "node:assert/strict";
test("rate versions, location and department take priority, extra slabs round up", () => {
  const common = {
    account: "acme",
    mode: "Air",
    type: "DOX",
    service: "Standard",
    carrier: "DTDC",
    city: "",
    start: "2026-01-01",
    first: 500,
    base: 4000,
    step: 500,
    extra: 2000,
    n: 1,
  };
  const order = {
    ...common,
    user: "acme",
    site: 4,
    department: "HR",
    date: "2026-07-01",
    grams: 501,
  };
  const cards = [
    common,
    { ...common, n: 2, site: 4, base: 3000 },
    { ...common, n: 3, site: 4, department: "HR", base: 2500 },
    { ...common, n: 4, start: "2027-01-01", site: 4, department: "HR" },
  ];
  assert.deepEqual(quote(cards, order), { card: 3, paise: 4500 });
  assert.equal(quote(cards, { ...order, department: "Sales" }).card, 2);
  assert.equal(quote(cards, { ...order, site: 3 }).card, 1);
  assert.equal(quote(cards, { ...order, user: "other" }), null);
});
test("negotiated co-loader rate uses larger weight", () => {
  const job = {
    grams: 10000,
    length: 60,
    width: 40,
    height: 30,
    divisor: 5000,
    rate: 8500,
  };
  assert.deepEqual(freight(job), { billable: 14400, amount: 122400 });
  assert.equal(freight({ ...job, grams: 20000 }).amount, 170000);
  assert.equal(freight({ ...job, width: 0 }), null);
});
