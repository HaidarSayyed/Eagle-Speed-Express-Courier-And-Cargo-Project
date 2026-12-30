import * as ort from "onnxruntime-web/wasm";

const base = new URL("/ocr-v1/", self.location.origin).href;
ort.env.wasm.wasmPaths = base;
ort.env.wasm.numThreads = 1;
ort.env.wasm.proxy = false;
ort.env.logLevel = "error";
const mean = [0.485, 0.456, 0.406],
  deviation = [0.229, 0.224, 0.225];
const rotation = [0, 90, 180, 270];
let models;

async function loadModels() {
  const session = (file) =>
    ort.InferenceSession.create(base + file, {
      executionProviders: ["wasm"],
    });
  const orientation = await session("orientation.onnx");
  const detection = await session("detection.onnx");
  const recognition = await session("english.onnx");
  const response = await fetch(base + "english.dict.txt");
  if (!response.ok) throw Error("English OCR dictionary unavailable");
  const dictionary = [
    "",
    ...(await response.text())
      .replace(/\r/g, "")
      .replace(/\n$/, "")
      .split("\n"),
    " ",
  ];
  const height = recognition.inputMetadata[0].shape[2];
  if (
    height !== 48 ||
    recognition.outputMetadata[0].shape[2] !== dictionary.length
  )
    throw Error("English model and dictionary do not match");
  return { orientation, detection, recognition, dictionary, height };
}

function picture(width, height) {
  const canvas = new OffscreenCanvas(width, height);
  return canvas.getContext("2d", { alpha: false, willReadFrequently: true });
}

function tensor(ctx, means, std, channels, contentWidth = ctx.canvas.width) {
  const { width, height } = ctx.canvas;
  const rgba = ctx.getImageData(0, 0, contentWidth, height).data;
  const plane = width * height;
  const values = new Float32Array(3 * plane);
  for (let c = 0; c < 3; c++)
    for (let y = 0; y < height; y++)
      for (let x = 0; x < contentWidth; x++)
        values[c * plane + y * width + x] =
          (rgba[(y * contentWidth + x) * 4 + channels[c]] / 255 - means[c]) /
          std[c];
  return new ort.Tensor("float32", values, [1, 3, height, width]);
}

async function predict(session, input) {
  try {
    return (await session.run({ [session.inputNames[0]]: input }))[
      session.outputNames[0]
    ];
  } finally {
    input.dispose();
  }
}

async function orient(bitmap, model) {
  const crop = picture(224, 224);
  const scale = 256 / Math.min(bitmap.width, bitmap.height);
  const width = bitmap.width * scale,
    height = bitmap.height * scale;
  crop.drawImage(bitmap, (224 - width) / 2, (224 - height) / 2, width, height);
  const result = await predict(model, tensor(crop, mean, deviation, [0, 1, 2]));
  const index = result.data.indexOf(Math.max(...result.data));
  result.dispose();
  const angle = rotation[index];
  const sideways = angle % 180 !== 0;
  const page = picture(
    sideways ? bitmap.height : bitmap.width,
    sideways ? bitmap.width : bitmap.height,
  );
  page.translate(page.canvas.width / 2, page.canvas.height / 2);
  page.rotate((-angle * Math.PI) / 180);
  page.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
  return page.canvas;
}

function textRegions(map, width, height, sourceWidth, sourceHeight) {
  const seen = new Uint8Array(map.length),
    work = new Int32Array(map.length);
  const regions = [];
  for (let index = 0; index < map.length; index++) {
    if (seen[index] || map[index] < 0.3) continue;
    let end = 1,
      sx = 0,
      sy = 0,
      sxx = 0,
      syy = 0,
      sxy = 0,
      probability = 0;
    work[0] = index;
    seen[index] = 1;
    for (let head = 0; head < end; head++) {
      const cur = work[head],
        x = cur % width,
        y = Math.floor(cur / width);
      sx += x;
      sy += y;
      sxx += x * x;
      syy += y * y;
      sxy += x * y;
      probability += map[cur];
      for (let v = Math.max(0, y - 1); v <= Math.min(height - 1, y + 1); v++)
        for (let u = Math.max(0, x - 1); u <= Math.min(width - 1, x + 1); u++) {
          const next = v * width + u;
          if (!seen[next] && map[next] >= 0.3) {
            seen[next] = 1;
            work[end++] = next;
          }
        }
    }
    if (end < 14 || probability / end < 0.6) continue;
    const angle =
      0.5 *
      Math.atan2(
        2 * (sxy - (sx * sy) / end),
        sxx - (sx * sx) / end - syy + (sy * sy) / end,
      );
    if (Math.abs(angle) > Math.PI / 4) continue;
    const cos = Math.cos(angle),
      sin = Math.sin(angle);
    let left = Infinity,
      right = -Infinity,
      top = Infinity,
      bottom = -Infinity;
    for (let i = 0; i < end; i++) {
      const x = ((work[i] % width) * sourceWidth) / width;
      const y = (Math.floor(work[i] / width) * sourceHeight) / height;
      const a = x * cos + y * sin,
        b = y * cos - x * sin;
      left = Math.min(left, a);
      right = Math.max(right, a);
      top = Math.min(top, b);
      bottom = Math.max(bottom, b);
    }
    const h = bottom - top,
      w = right - left;
    if (w < 11 || h < 3 || w < h * 0.85) continue;
    const pad = (1.5 * w * h) / (2 * (w + h));
    const a = (left + right) / 2,
      b = (top + bottom) / 2;
    regions.push({
      x: a * cos - b * sin,
      y: a * sin + b * cos,
      width: w + 2 * pad,
      height: h + 2 * pad,
      angle,
      confidence: probability / end,
    });
  }
  return regions.sort((a, b) => b.confidence - a.confidence).slice(0, 160);
}

function decode(values, classes, dictionary) {
  let last = -1,
    text = "",
    sum = 0,
    count = 0,
    minimum = 1;
  for (let time = 0; time < values.length; time += classes) {
    let best = 0;
    for (let i = 1; i < classes; i++)
      if (values[time + i] > values[time + best]) best = i;
    if (best && best !== last) {
      const score = values[time + best];
      text += dictionary[best];
      minimum = Math.min(minimum, score);
      sum += score;
      count++;
    }
    last = best;
  }
  return { text: text.trim(), score: count ? sum / count : 0, minimum };
}

async function scan(bitmap, report) {
  report("Loading local OCR…");
  const { orientation, detection, recognition, dictionary, height } =
    await (models ||= loadModels());
  report("Checking orientation…");
  const page = await orient(bitmap, orientation);
  report("Finding text…");
  const scale = 960 / Math.max(page.width, page.height);
  const aligned = (n) => Math.max(32, Math.round((n * scale) / 32) * 32);
  const reduced = picture(aligned(page.width), aligned(page.height));
  reduced.drawImage(page, 0, 0, reduced.canvas.width, reduced.canvas.height);
  const mask = await predict(
    detection,
    tensor(reduced, mean, deviation, [2, 1, 0]),
  );
  const regions = textRegions(
    mask.data,
    mask.dims[3],
    mask.dims[2],
    page.width,
    page.height,
  );
  mask.dispose();
  const lines = [];
  for (const [i, region] of regions.entries()) {
    if (i % 10 === 0)
      report("Reading label… " + Math.floor((i * 100) / regions.length) + "%");
    const { x, y, width, height: sourceHeight, angle } = region;
    const ratio = height / sourceHeight;
    const contentWidth = Math.min(960, Math.max(8, Math.ceil(width * ratio)));
    const crop = picture(Math.max(32, Math.ceil(contentWidth / 8) * 8), height);
    crop.fillStyle = "white";
    crop.fillRect(0, 0, contentWidth, height);
    crop.beginPath();
    crop.rect(0, 0, contentWidth, height);
    crop.clip();
    crop.translate(contentWidth / 2, height / 2);
    crop.scale(contentWidth / width, ratio);
    crop.rotate(-angle);
    crop.drawImage(page, -x, -y);
    const result = await predict(
      recognition,
      tensor(crop, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [2, 1, 0], contentWidth),
    );
    const line = decode(result.data, result.dims[2], dictionary);
    result.dispose();
    if (line.text)
      lines.push({
        ...line,
        x: (x - width / 2) / page.width,
        right: (x + width / 2) / page.width,
        y: y / page.height,
        height: sourceHeight / page.height,
      });
  }
  return lines;
}

self.onmessage = async ({ data: { bitmap } }) => {
  try {
    const lines = await scan(bitmap, (progress) =>
      self.postMessage({ progress }),
    );
    self.postMessage({ lines });
  } catch {
    self.postMessage({ failed: true });
  } finally {
    bitmap.close();
  }
};
