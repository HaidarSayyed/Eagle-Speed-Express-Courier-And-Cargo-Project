import test from "node:test";
import assert from "node:assert/strict";
import { extractLabel, validAwb } from "./src/label.js";

const lines = (rows) =>
  rows.map((text, i) => ({
    text,
    score: 0.98,
    minimum: 0.9,
    x: 0.1,
    right: 0.45,
    y: 0.06 * i,
    height: 0.03,
  }));
const options = { retail: true, carrier: "Shree Maruti" };

test("extracts only explicit recipient and sender blocks and preserves the AWB", () => {
  const values = extractLabel(
    lines([
      "AWB No: 00123456789123",
      "To: Anita",
      "Address: Lane 4",
      "Near School",
      "City: Delhi",
      "PIN Code: 110 002",
      "Mobile: 9876543210",
      "From: Kumar",
      "Address: First Road",
      "Phone: +91 91234 56789",
      "PIN: 110001",
    ]),
    options,
  );
  assert.deepEqual(values, {
    id: "00123456789123",
    name: "Anita",
    address: "Lane 4, Near School",
    pin: "110002",
    mobile: "9876543210",
    destination: "Delhi",
    sender: "Kumar",
    senderAddress: "First Road",
    senderPin: "110001",
    senderMobile: "9123456789",
  });
});

test("keeps roles separate when receiver and sender share a row", () => {
  const left = lines([
    "To: Receiver Name",
    "Address: Left Street",
    "PIN: 110001",
  ]);
  const right = lines([
    "From: Sender Name",
    "Address: Right Street",
    "PIN: 400001",
  ]).map((line) => ({ ...line, x: 0.63, right: 0.92, y: line.y + 0.01 }));
  const values = extractLabel([...left, ...right], options);
  assert.equal(values.address, "Left Street");
  assert.equal(values.senderAddress, "Right Street");
  assert.equal(values.pin, "110001");
  assert.equal(values.senderPin, "400001");
});

test("ambiguous values stay null and invoice values never enter suggestions", () => {
  const values = extractLabel(
    lines([
      "Invoice: 00123456789123",
      "To: Anita",
      "Phone: 9876543210 / 9123456789",
      "Pin: 110001 / 110002",
      "Charge: 100",
      "Mobile: 9000000000",
    ]),
    options,
  );
  assert.equal(values.id, null);
  assert.equal(values.mobile, null);
  assert.equal(values.pin, null);
  assert.equal(values.address, null);
  assert.equal(
    extractLabel(lines(["Phone: 9876543210"]), options).mobile,
    null,
  );
  assert.equal(validAwb("12345678901", "Shree Maruti", false), false);
  assert.equal(validAwb("12345678901", "Shree Maruti", true), true);
});

test("keeps adjacent unlabelled text out and reads an explicit Indian postal line", () => {
  const paper = lines([
    "To: Anita",
    "Address: Lane 4",
    "110001 NEW DELHI DL",
    "India",
  ]);
  const unrelated = {
    ...paper[2],
    text: "Shipment items",
    x: 0.67,
    right: 0.92,
  };
  const result = extractLabel([...paper, unrelated], options);
  assert.equal(result.address, "Lane 4, NEW DELHI DL, India");
  assert.equal(result.pin, "110001");
});
