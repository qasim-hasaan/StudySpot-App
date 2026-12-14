import { test } from "node:test";
import assert from "node:assert/strict";
import { demoBooked } from "./bookings.js";

test("demo occupancy stays within capacity and is steady", () => {
  for (let h = 7; h < 23; h++) {
    const t = new Date(2026, 0, 5, h, 30).getTime();
    const n = demoBooked("space-a", t, 20);
    assert.ok(n >= 0 && n <= 20);
    assert.equal(demoBooked("space-a", t, 20), n);
  }
});
