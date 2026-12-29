import test from "node:test";
import assert from "node:assert/strict";
import { parseLabel } from "./src/label.js";
test("printed receiver and sender fields stay separate", () => {
  assert.deepEqual(
    parseLabel(`AWB No: 00123456789123
From: Kumar
Phone: +91 91234 56789
PIN: 110001
To: Anita
Address: Lane 4
Near School
City: Delhi
PIN Code: 110 002
Mobile: 9876543210
Charge: 100`),
    {
      id: "00123456789123",
      sender: "Kumar",
      senderMobile: "9123456789",
      senderPin: "110001",
      name: "Anita",
      address: "Lane 4, Near School",
      destination: "Delhi",
      pin: "110002",
      mobile: "9876543210",
    },
  );
});
test("invoice numbers and rates do not become AWBs or charges", () => {
  assert.deepEqual(parseLabel("Invoice: 12345678901\nRate: 300\nCOD: 550"), {});
});
