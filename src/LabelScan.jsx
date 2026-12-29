import React, { useState, useRef, useEffect } from "react";
import { ScanText, Camera, ImagePlus } from "lucide-react";
import { parseLabel } from "./label";
const names = {
  id: "AWB number",
  name: "Receiver",
  address: "Receiver address",
  pin: "Receiver PIN",
  mobile: "Receiver mobile",
  destination: "Destination city",
  sender: "Sender",
  senderAddress: "Sender address",
  senderMobile: "Sender mobile",
  senderPin: "Sender PIN",
};
export default function LabelScan({ retail, values, apply, onReview }) {
  const [progress, setProgress] = useState(""),
    [text, setText] = useState(""),
    [draft, setDraft] = useState(null),
    [error, setError] = useState("");
  const job = useRef(0),
    worker = useRef(null);
  function cancel() {
    job.current++;
    worker.current?.terminate();
    worker.current = null;
  }
  useEffect(() => () => cancel(), []);
  useEffect(() => {
    onReview(Boolean(progress || draft));
  }, [progress, draft, onReview]);
  async function run(file) {
    if (!file) return;
    cancel();
    const token = job.current;
    setError("");
    setDraft(null);
    setText("");
    setProgress("Preparing label…");
    let engine;
    try {
      if (file.size > 16000000) throw Error();
      const img = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      const ratio = Math.min(2, 2000 / Math.max(img.width, img.height));
      canvas.width = Math.round(img.width * ratio);
      canvas.height = Math.round(img.height * ratio);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.filter = "grayscale(100%) contrast(120%)";
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      img.close();
      const { createWorker } = await import("tesseract.js");
      if (job.current !== token) return;
      const base = location.origin + "/ocr-v6";
      engine = await createWorker("eng", 1, {
        workerPath: base + "/worker.min.js",
        corePath: base,
        langPath: base,
        gzip: false,
        workerBlobURL: false,
        logger: (m) => {
          if (token === job.current)
            setProgress(
              m.status === "recognizing text"
                ? "Reading label · " + Math.round(m.progress * 100) + "%"
                : "Loading local OCR…",
            );
        },
      });
      if (job.current !== token) return;
      worker.current = engine;
      await engine.setParameters({ tessedit_pageseg_mode: "6" });
      const { data } = await engine.recognize(canvas);
      if (job.current !== token) return;
      if (!data.text.trim()) {
        setError("No readable text. Try a clear, upright photo.");
        return;
      }
      setText(data.text);
      const result = parseLabel(data.text);
      setDraft(
        Object.fromEntries(
          Object.entries(result).filter(
            ([k, v]) => v && (retail || !k.startsWith("sender")),
          ),
        ),
      );
    } catch {
      if (job.current === token)
        setError(
          "Could not read the image. Try a smaller JPEG or enter the details manually.",
        );
    } finally {
      engine?.terminate();
      if (job.current === token) {
        worker.current = null;
        setProgress("");
      }
    }
  }
  return (
    <section className="tile stack localScan">
      <b className="row">
        <ScanText /> Scan booking label
      </b>
      <small>
        Printed English · processed on this device. The scan is not uploaded.
      </small>
      {!progress && !draft && (
        <div className="two">
          {["Camera", "Choose photo"].map((t, i) => (
            <label className="picker" key={t}>
              {i ? <ImagePlus /> : <Camera />}
              {t}
              <input
                type="file"
                accept="image/*"
                capture={i ? undefined : "environment"}
                onChange={(e) => {
                  run(e.target.files[0]);
                  e.target.value = "";
                }}
              />
            </label>
          ))}
        </div>
      )}
      {progress && (
        <div className="row between">
          <span role="status">{progress}</span>
          <button
            type="button"
            onClick={() => {
              cancel();
              setProgress("");
            }}
          >
            Cancel
          </button>
        </div>
      )}
      {error && <small role="alert">{error}</small>}
      {draft && (
        <>
          <b>Review scanned details</b>
          <small>
            Check each field. Clear a suggestion to keep the existing value.
          </small>
          {Object.keys(draft).map((k) => (
            <label key={k}>
              {names[k]}
              {values[k] && values[k] !== draft[k] && (
                <small>Currently {values[k]}</small>
              )}
              <input
                value={draft[k]}
                onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
              />
            </label>
          ))}
          {!Object.keys(draft).length && (
            <p>Copy the fields you need from the text below.</p>
          )}
          <details open={!Object.keys(draft).length}>
            <summary>Recognized text</summary>
            <pre style={{ whiteSpace: "pre-wrap" }}>{text}</pre>
          </details>
          <div className="two">
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                setText("");
              }}
            >
              Discard
            </button>
            <button
              type="button"
              className="primary"
              disabled={!Object.values(draft).some((v) => v.trim())}
              onClick={() => {
                apply(
                  Object.fromEntries(
                    Object.entries(draft).filter(([, v]) => v.trim()),
                  ),
                );
                setDraft(null);
                setText("");
              }}
            >
              Apply details
            </button>
          </div>
        </>
      )}
    </section>
  );
}
