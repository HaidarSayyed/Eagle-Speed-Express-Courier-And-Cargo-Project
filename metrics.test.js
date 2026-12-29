import test from "node:test";
import assert from "node:assert/strict";
import { ist, period, total, within } from "./src/metrics.js";
test("Owner periods use Indian calendar dates", () => {
  assert.equal(ist(new Date("2026-12-31T18:30Z")), "2027-01-01");
  assert.deepEqual(period("This Month", "2024-03-31"), {
    from: "2024-03-01",
    to: "2024-03-31",
    prev: "2024-02-01",
    end: "2024-02-29",
  });
  assert.equal(period("This Week", "2026-01-01").from, "2025-12-29");
  assert.deepEqual(
    period("Custom", "2026-01-31", ["2026-01-02", "2026-01-04"]),
    {
      from: "2026-01-02",
      to: "2026-01-04",
      prev: "2025-12-30",
      end: "2026-01-01",
    },
  );
});
test("Revenue sums recorded paise for inclusive dates without cancellations", () => {
  const rows = [
    { date: "2026-01-01", paise: 100 },
    { date: "2026-01-02", paise: 1023 },
    { date: "2026-01-02", paise: 555, status: "Cancelled" },
    { date: "2026-01-03" },
    { date: "2026-01-03", paise: 7 },
  ];
  assert.equal(total(within(rows, "2026-01-02", "2026-01-03")), 1030);
});
