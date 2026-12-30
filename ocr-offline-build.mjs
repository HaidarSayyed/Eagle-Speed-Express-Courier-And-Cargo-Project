import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const files = readdirSync("dist/assets").sort();
const lock = JSON.parse(readFileSync("ocr-models.lock.json"));
const models = Object.keys(lock.files).filter((name) =>
  /\.(?:onnx|wasm|mjs|dict\.txt)$/.test(name),
);
const assets = [
  "/",
  ...files.map((file) => "/assets/" + file),
  ...models.map((file) => "/ocr-v1/" + file),
];
const code = readFileSync("booking-offline.js", "utf8");
const revision = createHash("sha256")
  .update(JSON.stringify(assets))
  .update(JSON.stringify(lock))
  .update(readFileSync("dist/index.html"))
  .update(code)
  .digest("hex")
  .slice(0, 16);
writeFileSync(
  "dist/booking-offline.js",
  `const BOOKING_CACHE = "eagle-booking-${revision}";\nconst BOOKING_ASSETS = ${JSON.stringify(assets)};\n${code}`,
);
