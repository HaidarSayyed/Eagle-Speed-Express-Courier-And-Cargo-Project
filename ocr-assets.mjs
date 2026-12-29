import { mkdirSync, copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
const dir = "public/ocr-v6/";
mkdirSync(dir, { recursive: true });
for (const file of [
  "tesseract.js/dist/worker.min.js",
  "tesseract.js-core/tesseract-core-lstm.wasm.js",
  "tesseract.js-core/tesseract-core-simd-lstm.wasm.js",
]) {
  copyFileSync("node_modules/" + file, dir + file.split("/").pop());
}
writeFileSync(
  dir + "eng.traineddata",
  gunzipSync(
    readFileSync(
      "node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
    ),
  ),
);
copyFileSync("node_modules/tesseract.js-core/LICENSE", dir + "LICENSE.txt");
