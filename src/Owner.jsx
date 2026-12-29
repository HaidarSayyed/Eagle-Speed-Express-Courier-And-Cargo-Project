import React, { useState } from "react";
import { carriers, statuses } from "../worker.js";
const operations = {
  list: "Clients and pickups",
  create: "Create client",
  reset: "Reset password and enable",
  disable: "Disable client",
  book: "Record booking",
  update: "Record tracking event",
  pod: "Upload proof of delivery",
};
export default function Owner({ api, Brand }) {
  const [secret, set] = useState(""),
    [op, select] = useState("list"),
    [result, show] = useState(null),
    [busy, wait] = useState(false),
    [message, note] = useState("");
  const shipment = ["book", "update", "pod"].includes(op);
  async function send(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    wait(true);
    note("");
    show(null);
    try {
      if (op === "pod") {
        const file = values.image;
        if (!file.type.match(/^image\/(png|jpeg)$/) || file.size > 12000000)
          throw 413;
        const bitmap = await createImageBitmap(file);
        const canvas = document.createElement("canvas");
        const ratio = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
        canvas.width = Math.round(bitmap.width * ratio);
        canvas.height = Math.round(bitmap.height * ratio);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        values.image = canvas.toDataURL("image/jpeg", 0.82);
        if (values.image.length > 1400000) throw 413;
      }
      const r = await api("admin", {
        ...values,
        op,
        secret: secret || values.secret,
      });
      if (op === "list") {
        set(secret || values.secret);
        show(r);
      } else {
        note("Saved.");
        form.reset();
      }
    } catch (err) {
      if (
        !secret ||
        err === 401 ||
        err === "owner_missing" ||
        err === "owner_short"
      ) {
        set("");
        select("list");
      }
      note(
        {
          401: "Owner key rejected.",
          409: "This record already exists.",
          413: "Choose a smaller JPEG or PNG image.",
          404: "Check the user ID and shipment.",
          400: "Check your entries.",
          owner_missing:
            "The live eagle-speed-express Worker has no ADMIN_KEY. Add it in Settings → Variables and Secrets and deploy.",
          owner_short:
            "Cloudflare saved your owner key, but it is too short. Replace ADMIN_KEY with at least 32 random characters and deploy.",
          503: "Owner access is temporarily unavailable. Please retry shortly.",
          429: "Too many attempts. Try again in ten minutes.",
        }[err] || "Unable to save.",
      );
    } finally {
      wait(false);
    }
  }
  function field(name, title, props = {}) {
    return (
      <label>
        {title}
        <input required name={name} {...props} />
      </label>
    );
  }
  return (
    <>
      <header>
        <div className="wrap">
          <Brand />
          <h1>Owner access</h1>
        </div>
      </header>
      <main className="wrap owner">
        {!result && !secret ? (
          <form
            className="stack card"
            onSubmit={(e) => {
              send(e);
            }}
          >
            {field("secret", "Owner key", {
              type: "password",
              autoComplete: "current-password",
              autoCapitalize: "none",
              spellCheck: false,
            })}
            <button className="primary" disabled={busy}>
              Unlock
            </button>
          </form>
        ) : (
          <>
            <div className="row between">
              <select
                disabled={busy}
                value={op}
                onChange={(e) => {
                  select(e.target.value);
                  show(null);
                  note("");
                }}
              >
                {Object.entries(operations).map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
              <button onClick={() => location.reload()}>Lock</button>
            </div>
            <form
              className="stack card"
              key={op}
              onSubmit={send}
              autoComplete="off"
            >
              {op !== "list" &&
                field("user", "User ID", {
                  pattern: "[a-zA-Z0-9_.\\-]{3,64}",
                  title:
                    "3–64 letters, digits, periods, underscores or hyphens",
                })}
              {op === "create" && (
                <>
                  {field("company", "Company")}
                  {field("address", "Pickup address")}
                </>
              )}
              {["create", "reset"].includes(op) &&
                field("password", "New password (16 or more characters)", {
                  type: "password",
                  autoComplete: "new-password",
                  minLength: 16,
                  maxLength: 256,
                })}
              {shipment && (
                <>
                  <label>
                    Carrier
                    <select name="carrier">
                      {carriers.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                  {field("id", "Document number")}
                </>
              )}
              {op === "book" && (
                <>
                  {field("date", "Booking date", { type: "date" })}
                  {field("name", "Recipient")}
                  {field("destination", "Destination city")}
                  {field("type", "Shipment type")}
                  {field("service", "Service")}
                </>
              )}
              {op === "pod" && (
                <>
                  <p>
                    Use a cropped JPEG or PNG for this delivered parcel only.
                    Uploading replaces any existing proof.
                  </p>
                  {field("image", "Signed receipt", {
                    type: "file",
                    accept: "image/jpeg,image/png",
                  })}
                  <label className="row">
                    <input style={{ width: "auto" }} type="checkbox" required />
                    I removed other shipments, contact details and weight from
                    this image.
                  </label>
                </>
              )}
              {shipment &&
                op !== "pod" &&
                field("hub", "Public city or hub (optional)", {
                  required: false,
                  maxLength: 80,
                })}
              {op === "update" && (
                <label>
                  Status
                  <select name="status">
                    {statuses.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
              )}
              <button disabled={busy} className="primary">
                {op === "list" ? "Refresh" : operations[op]}
              </button>
            </form>
            {result && (
              <>
                <h3>Clients ({result.clients.length})</h3>
                {result.clients.map((c) => (
                  <div className="card" key={c.user}>
                    <b>{c.company}</b> · {c.user}
                    <p>
                      {c.enabled ? "Active" : "Disabled"}
                      {c.recovery ? " · Recovery requested" : ""}
                    </p>
                  </div>
                ))}
                <h3>Latest pickups ({result.pickups.length})</h3>
                {result.pickups.map((p, i) => (
                  <div className="card" key={i}>
                    <b>
                      {p.user} · {p.count} parcel(s)
                    </b>
                    <p>{p.address}</p>
                    {new Date(p.created * 1000).toLocaleString()}
                  </div>
                ))}
              </>
            )}
          </>
        )}
        <p role="status">{message}</p>
        <a href="/">Return to tracking</a>
      </main>
    </>
  );
}
