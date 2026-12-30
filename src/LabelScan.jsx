import React, { useState, useRef, useEffect } from "react";
import { ScanText, Camera, ImagePlus } from "lucide-react";
import { extractLabel, labelFields, validAwb } from "./label.js";
import { knownLabel, queuedAwb } from "./ocr-queue.js";

let offlineSetup;
function prepareOffline() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  if (!offlineSetup) {
    offlineSetup = navigator.serviceWorker
      .register("/booking-offline.js")
      .then((registration) => {
        if (registration.active) return;
        const installing = registration.installing || registration.waiting;
        if (!installing) return;
        return new Promise((resolve) => {
          const done = () => {
            if (
              installing.state !== "activated" &&
              installing.state !== "redundant"
            )
              return;
            installing.removeEventListener("statechange", done);
            resolve();
          };
          installing.addEventListener("statechange", done);
          done();
        });
      })
      .catch(() => {
        offlineSetup = null;
      });
  }
  return offlineSetup;
}

async function preparePhoto(file) {
  if (file.size > 16000000)
    throw Error("Use a label photo smaller than 16 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    if (Math.min(bitmap.width, bitmap.height) < 180)
      throw Error("The label photo is too small. Move closer and retake it.");
    const ratio = Math.min(1.5, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * ratio);
    canvas.height = Math.round(bitmap.height * ratio);
    const ctx = canvas.getContext("2d", {
      willReadFrequently: true,
      alpha: false,
    });
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const digest = await crypto.subtle.digest("SHA-256", pixels);
    const hash =
      canvas.width +
      "x" +
      canvas.height +
      ":" +
      Array.from(new Uint8Array(digest), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
    return { canvas, hash };
  } finally {
    bitmap.close();
  }
}

export default function LabelScan({
  retail,
  values,
  apply,
  onReview,
  scope,
  call,
}) {
  const [progress, setProgress] = useState("");
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const job = useRef(0);
  const worker = useRef(null);
  const photoHash = useRef(null);

  function stop() {
    job.current++;
    worker.current?.terminate();
    worker.current = null;
  }
  useEffect(() => {
    prepareOffline();
    return stop;
  }, []);
  useEffect(() => {
    onReview(Boolean(progress || draft || checking));
  }, [progress, draft, checking, onReview]);

  async function checkAwb(id) {
    if (!id) return "";
    if (!validAwb(id, values.carrier, retail))
      return "Check the AWB format for the selected courier.";
    if (scope && (await queuedAwb(scope, values.carrier, id)))
      return "This AWB is already queued on this device.";
    if (navigator.onLine) {
      try {
        const result = await call({
          op: "ocrAwb",
          id,
          carrier: values.carrier,
        });
        return result.duplicate ? "This courier AWB is already booked." : "";
      } catch (e) {
        if (e === 401 || e === 403)
          return "Sign in with booking access to check this AWB.";
      }
    }
    return "";
  }

  async function run(file) {
    if (!file || checking) return;
    const token = ++job.current;
    photoHash.current = null;
    setError("");
    setDraft(null);
    setProgress("Preparing label…");
    try {
      let photo;
      try {
        photo = await preparePhoto(file);
      } catch (e) {
        throw Error(
          e instanceof DOMException
            ? "The image could not be opened. Retake it or enter details manually."
            : e.message,
        );
      }
      if (job.current !== token) return;
      if (scope && (await knownLabel(scope, photo.hash)))
        throw Error("This label photo was already used or queued.");
      photoHash.current = photo.hash;
      setProgress("Loading local OCR…");
      // Production first use waits for the same-origin cache when it is installing.
      // Keep online scanning usable on browsers without service worker storage.
      const ready = prepareOffline();
      if (ready && !navigator.serviceWorker.controller) {
        let timer;
        const timeout = new Promise((resolve) => {
          timer = setTimeout(resolve, 45000);
        });
        try {
          await Promise.race([ready, timeout]);
        } finally {
          clearTimeout(timer);
        }
      }
      if (job.current !== token) return;
      worker.current ||= new Worker(
        new URL("./ocr-worker.js", import.meta.url),
        { type: "module" },
      );
      const recognition = worker.current;
      recognition.onerror = () => {
        if (job.current !== token) return;
        stop();
        setProgress("");
        setError(
          "On-device OCR could not start. Retake the photo or enter details manually.",
        );
      };
      recognition.onmessage = async ({ data }) => {
        if (job.current !== token) return;
        if (data.progress) return setProgress(data.progress);
        try {
          if (data.failed) {
            stop();
            setProgress("");
            setError(
              "On-device OCR could not run. Retake the photo or enter details manually.",
            );
            return;
          }
          const fields = extractLabel(data.lines, {
            retail,
            carrier: values.carrier,
          });
          if (!Object.values(fields).some(Boolean))
            setError(
              "No reliable printed fields found. Retake in good light with the label flat, or enter details manually.",
            );
          if (fields.id) {
            const issue = await checkAwb(fields.id);
            if (issue) {
              fields.id = null;
              if (job.current === token) setError(issue);
            }
          }
          if (job.current === token) setDraft(fields);
        } catch (e) {
          if (job.current === token) setError(e.message);
        } finally {
          if (job.current === token) setProgress("");
        }
      };
      const bitmap = await createImageBitmap(photo.canvas);
      if (job.current === token) recognition.postMessage({ bitmap }, [bitmap]);
      else bitmap.close();
    } catch (e) {
      if (job.current === token) {
        setError(
          e.message ||
            "Could not scan this label. Retake it or enter details manually.",
        );
        setProgress("");
      }
    }
  }

  async function confirm() {
    if (checking) return;
    const invalid = Object.keys(draft).find((key) => {
      const value = draft[key]?.trim();
      if (!value) return false;
      if (key === "pin" || key === "senderPin")
        return !/^[1-9]\d{5}$/.test(value);
      if (key === "mobile" || key === "senderMobile")
        return !/^\d{10}$/.test(value);
      return false;
    });
    if (invalid)
      return setError("Check " + labelFields[invalid] + " before confirming.");
    setChecking(true);
    setError("");
    try {
      const issue = await checkAwb(draft.id?.trim());
      if (issue) return setError(issue);
      apply(
        Object.fromEntries(
          Object.entries(draft)
            .filter(([, value]) => value?.trim())
            .map(([key, value]) => [key, value.trim()]),
        ),
        photoHash.current,
      );
      setDraft(null);
    } catch {
      setError("Could not check the booking on this device. Try again.");
    } finally {
      setChecking(false);
    }
  }

  return (
    <section className="tile stack localScan">
      <b className="row">
        <ScanText /> Scan booking label
      </b>
      <small>Printed English · processed on this device.</small>
      {error && <small role="alert">{error}</small>}
      {!progress && !draft && (
        <div className="two">
          {["Camera", "Choose photo"].map((label, index) => (
            <label className="picker" key={label}>
              {index ? <ImagePlus /> : <Camera />}
              {label}
              <input
                type="file"
                accept="image/*"
                capture={index ? undefined : "environment"}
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
              stop();
              setProgress("");
            }}
          >
            Cancel
          </button>
        </div>
      )}
      {draft && (
        <>
          <b>Review scanned details</b>
          <small>
            Check each suggestion against the label. Enter any missing fields
            before booking.
          </small>
          {Object.keys(draft).map((key) => (
            <label key={key}>
              {labelFields[key]}
              {draft[key] === null && <small>Needs review</small>}
              {values[key] && values[key] !== draft[key] && (
                <small>Currently {values[key]}</small>
              )}
              <input
                value={draft[key] ?? ""}
                aria-invalid={draft[key] === null || undefined}
                disabled={checking}
                onChange={(e) =>
                  setDraft({ ...draft, [key]: e.target.value || null })
                }
              />
            </label>
          ))}
          <div className="two">
            <button
              type="button"
              disabled={checking}
              onClick={() => {
                setDraft(null);
                setError("");
              }}
            >
              Retake or discard
            </button>
            <button
              type="button"
              className="primary"
              disabled={checking || !Object.values(draft).some(Boolean)}
              onClick={confirm}
            >
              Confirm details
            </button>
          </div>
        </>
      )}
      {error && !progress && !checking && (
        <button
          type="button"
          onClick={() => {
            apply({}, photoHash.current);
            setDraft(null);
            setError("");
          }}
        >
          Enter manually
        </button>
      )}
    </section>
  );
}
