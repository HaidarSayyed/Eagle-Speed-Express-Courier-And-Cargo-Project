import React, { useState } from "react";
import {
  Building2,
  Package,
  ChevronDown,
  MapPin,
  IndianRupee,
  Ellipsis,
  QrCode,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { carriers } from "../worker";
import { ist } from "./metrics";
export default function Booking({
  kind,
  clients,
  profile,
  save,
  Scanner,
  back,
  busy,
  orders,
  read,
}) {
  const retail = kind === "Retail";
  const [v, set] = useState({
    carrier: carriers[0],
    date: ist(),
    service: "Standard",
    type: "DOX",
    mode: "Surface",
    origin: profile.city || "Mumbai",
    senderPin: profile.pin || "400101",
    grams: retail ? 50 : "",
    value: 0,
    source: "Website",
  });
  const [scan, S] = useState(false),
    [error, E] = useState(""),
    [loading, L] = useState(false);
  function change(name, value) {
    set((old) => ({ ...old, [name]: value }));
  }
  function field(name, title, options = null, props = {}) {
    const attrs = {
      name,
      required: true,
      value: v[name] ?? "",
      onChange: (e) => change(name, e.target.value),
      ...props,
    };
    return (
      <label>
        {title}
        {attrs.required && <sup> *</sup>}
        {options ? (
          <select {...attrs}>
            <option value="">Select</option>
            {options.map((o) => (
              <option key={o.user || o} value={o.user || o}>
                {o.company || o}
              </option>
            ))}
          </select>
        ) : (
          <input {...attrs} />
        )}
      </label>
    );
  }
  const optional = { required: false },
    decimal = { type: "number", min: 0, step: 0.01, max: 99999999 },
    pin = {
      inputMode: "numeric",
      pattern: "[1-9][0-9]{5}",
      placeholder: "6-digit pincode",
    },
    mobile = {
      inputMode: "numeric",
      pattern: "[0-9]{10}",
      placeholder: "10-digit number",
    };
  const awb = (
    <div className="awb">
      {field("id", "AWB number", null, {
        pattern:
          v.carrier === "Shree Maruti"
            ? retail
              ? "[0-9]{11}|[0-9]{14}"
              : "[0-9]{14}"
            : "[A-Za-z0-9\\-]{1,64}",
        placeholder:
          v.carrier === "Shree Maruti"
            ? retail
              ? "11 or 14 digits"
              : "14-digit AWB number"
            : "Enter or scan AWB",
      })}
      <button type="button" aria-label="Scan barcode" onClick={() => S(true)}>
        <QrCode />
      </button>
    </div>
  );
  function group(Icon, title, body, open = false) {
    const keys = {
      Sender: ["sender", "senderMobile", "senderPin", "senderAddress"],
      Receiver: [
        ...(retail ? [] : ["id"]),
        "name",
        "mobile",
        "pin",
        "address",
        "destination",
      ],
      "Shipment details": ["grams", "value", "content"],
      Charges: ["amount"],
      KYC: ["kyc"],
    };
    const remaining = keys[title]?.filter(
      (k) => v[k] == null || v[k] === "",
    ).length;
    return (
      <details open={open || undefined}>
        <summary className="row">
          <i>
            <Icon />
          </i>
          <div>
            {title}
            {remaining > 0 && <small>{remaining} required left</small>}
          </div>
          <ChevronDown />
        </summary>
        {body}
      </details>
    );
  }
  const history = orders.filter(
    (x) => v.user && x.owner === v.user && x.created,
  );
  async function submit(e) {
    e.preventDefault();
    E("");
    L(true);
    const file = e.currentTarget.elements.photo.files[0];
    try {
      let image;
      if (file) {
        const bitmap = await createImageBitmap(file),
          canvas = document.createElement("canvas"),
          scale = Math.min(1, 1550 / Math.max(bitmap.width, bitmap.height));
        canvas.width = bitmap.width * scale;
        canvas.height = bitmap.height * scale;
        canvas
          .getContext("2d")
          .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        image = canvas.toDataURL("image/jpeg", 0.75);
        if (image.length > 1400000) throw Error("Choose a smaller image.");
      }
      const {
        id,
        carrier,
        date,
        user,
        name,
        destination,
        type,
        service,
        amount,
        ...details
      } = v;
      await save({
        op: "book",
        kind,
        id,
        carrier,
        date,
        user,
        name,
        destination,
        type,
        service,
        image,
        paise: Math.round(amount * 100),
        details: {
          ...details,
          grams: Number(v.grams),
          value: Math.round(v.value * 100),
          deadline: v.rule
            ? new Date(v.until + ":00+05:30").toISOString()
            : null,
        },
      });
    } catch {
      E("Unable to prepare the attachment. Choose a smaller image.");
    } finally {
      L(false);
    }
  }
  return (
    <>
      <form
        className="booking stack"
        onSubmit={submit}
        onInvalid={(e) => {
          const panel = e.target.closest("details");
          if (panel) panel.open = true;
        }}
      >
        {group(
          Building2,
          retail ? "Shipment" : "Service details",
          <>
            {!retail && (
              <>
                {field(
                  "user",
                  "Client",
                  clients.filter((c) => c.enabled),
                )}
                {field("department", "Department")}
              </>
            )}
            {field("carrier", "Courier", carriers)}
            {retail && awb}
            <div className="two">
              {field("service", "Service", ["Standard", "Fastrack"])}
              {field("mode", "Travel by", ["Surface", "Air"])}
            </div>
            {field("type", "Shipment type", ["DOX", "NON-DOX"])}
            {field("date", "Booking date", null, { type: "date", max: ist() })}
            {kind === "Online" &&
              field("source", "Source", ["OCR", "Website", "API | Client"])}
          </>,
          true,
        )}
        {retail &&
          group(
            Truck,
            "Sender",
            <>
              {field("sender", "Name")}
              {field("senderMobile", "Mobile", null, mobile)}
              {field("senderEmail", "Email (optional)", null, {
                type: "email",
                ...optional,
              })}
              {field("senderAddress", "Address")}
              {field("senderPin", "Pincode", null, pin)}
              {field("gst", "Sender GST (optional)", null, {
                ...optional,
                pattern: "[A-Za-z0-9]{15}",
              })}
            </>,
          )}
        {group(
          MapPin,
          "Receiver",
          <>
            {!retail && awb}
            {history.length > 0 && (
              <label>
                Choose from saved addresses
                <select
                  value=""
                  onChange={async (e) => {
                    const x = history[e.target.value];
                    if (!x) return;
                    const info = await read(x);
                    if (info)
                      set({
                        ...v,
                        name: x.name,
                        destination: x.destination,
                        address: info.address,
                        pin: info.pin,
                        mobile: info.mobile,
                      });
                  }}
                >
                  <option value="">Previous shipments</option>
                  {history.map((x, i) => (
                    <option key={i} value={i}>
                      {x.name} · {x.destination} · {x.id}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {field("pin", "Pincode", null, pin)}
            {field("name", "Name")}
            {field("mobile", "Mobile", null, mobile)}
            {field("email", "Email (optional)", null, {
              type: "email",
              ...optional,
            })}
            {field("address", "Address")}
            {field("destination", "Destination city")}
          </>,
        )}
        {group(
          Package,
          "Shipment details",
          <>
            <div className="two">
              {field("grams", "Weight (g)", null, { type: "number", min: 1 })}
              {field("value", "Value (₹)", null, decimal)}
            </div>
            {field("content", "Content", null, { list: "contents" })}
            <datalist id="contents">
              {["Documents", "Clothing", "Books", "Electronics", "Samples"].map(
                (t) => (
                  <option key={t}>{t}</option>
                ),
              )}
            </datalist>
          </>,
        )}
        {group(
          IndianRupee,
          "Charges",
          field("amount", "Charge excluding GST (₹)", null, decimal),
        )}
        {retail &&
          group(
            ShieldCheck,
            "KYC",
            field("kyc", "Verification at counter", [
              "Document checked",
              "Pending",
            ]),
          )}
        {group(
          Ellipsis,
          "Additional details",
          <>
            {field("origin", "Origin city", null, optional)}
            {field("manifest", "Manifest ID", null, optional)}
            {field("eway", "E-way bills", null, optional)}
            <label>
              Shipment photo
              <input name="photo" type="file" accept="image/png,image/jpeg" />
            </label>
            {["Insured", "SEZ"].map((k) => (
              <label key={k} className="row between">
                {k}
                <input
                  type="checkbox"
                  checked={!!v[k]}
                  onChange={(e) => change(k, e.target.checked)}
                />
              </label>
            ))}
            {field("remark", "Remark", null, optional)}
            {field(
              "rule",
              "Follow-up rule",
              ["DRS Pending Lock", "Undelivered Pendency Lock"],
              optional,
            )}
            {v.rule &&
              field("until", "Deadline (IST)", null, {
                type: "datetime-local",
              })}
          </>,
        )}
        {error && <p role="alert">{error}</p>}
        <div className="formBar">
          <button type="button" onClick={back}>
            Back
          </button>
          <button disabled={busy || loading} className="primary">
            Book shipment
          </button>
        </div>
      </form>
      {scan && (
        <Scanner
          close={() => S(false)}
          submit={(id) => {
            change("id", id);
            S(false);
          }}
        />
      )}
    </>
  );
}
