import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const folder = new URL("./public/ocr-v1/", import.meta.url);
const lock = JSON.parse(
  readFileSync(new URL("./ocr-models.lock.json", import.meta.url)),
);

for (const [name, expected] of Object.entries(lock.files)) {
  const runtime = lock.runtime.files.includes(name);
  const source = runtime
    ? new URL(`./node_modules/onnxruntime-web/dist/${name}`, import.meta.url)
    : new URL(name, folder);
  const bytes = readFileSync(source);
  const hash = createHash("sha256").update(bytes).digest("hex");
  if (hash !== expected) throw Error(`OCR asset checksum mismatch: ${name}`);
  if (runtime) writeFileSync(new URL(name, folder), bytes);
}
