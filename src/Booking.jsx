import { quote } from "../tariffs";
import { money } from "./metrics";
import LabelScan from "./LabelScan";
import { branches } from "../branches";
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
  directory,
  branch,
  fixedBranch = false,
  account,
  selectedSite,
  selectedTeam,
  courier,
  call,
  clients,
  profile,
  save,
  queue,
  queueScope,
  onQueued,
  Scanner,
  back,
  busy,
  orders,
  read,
}) {
  const [reviewing, review] = useState(false);
  const [reviewedScan, setReviewedScan] = useState(null);
  const retail = kind === "Retail";
  const { sites, teams, offices, mappings } = directory;
  const initialBranch =
    branch || sites.find((x) => x.site === +selectedSite)?.branch || "";
  const officePin = (b) =>
    offices.find((x) => x.branch === b)?.pin ||
    (b === "Mumbai" ? profile.pin || "400101" : "");
  const [generating, G] = useState(false);
  const [v, set] = useState({
    carrier: courier || "Shree Maruti",
    branch: initialBranch,
    user: retail ? "" : account,
    site: retail ? "" : selectedSite,
    department: retail ? "" : selectedTeam,
    date: ist(),
    service: "Standard",
    type: "DOX",
    mode: "Surface",
    origin: initialBranch,
    senderPin: officePin(initialBranch),
    grams: retail ? 50 : "",
    value: 0,
    source: kind === "Online" ? "Website" : "Manual",
  });
  const [scan, S] = useState(false),
    [error, E] = useState(""),
    [loading, L] = useState(false);
  function change(name, value) {
    set((old) => {
      const patch = { [name]: value };
      if (name === "branch")
        Object.assign(patch, {
          origin: value,
          senderPin: officePin(value),
          site: "",
          department: "",
          user: "",
        });
      if (name === "user") Object.assign(patch, { site: "", department: "" });
      if (
        [
          "user",
          "site",
          "department",
          "branch",
          "carrier",
          "mode",
          "service",
          "type",
          "grams",
          "destination",
          "date",
        ].includes(name)
      )
        patch.amount = "";
      if (name === "site") patch.department = "";
      if ((name === "carrier" || name === "branch") && old.generated)
        Object.assign(patch, { id: "", generated: false });
      if (name === "id") patch.generated = false;
      if (name === "carrier") patch.mode = "Surface";
      return { ...old, ...patch };
    });
  }
  const allSites = sites.filter((x) => x.account === v.user);
  const locations = allSites.filter((x) => x.branch === v.branch);
  const departments = teams
    .filter((x) => x.site === +v.site)
    .map((x) => x.department);
  const mapped = mappings.filter(
    (x) =>
      x.site === +v.site &&
      x.carrier === v.carrier &&
      (!x.department || x.department === v.department),
  );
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
    <>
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
      {v.carrier === "Eagle Speed" && (
        <button
          type="button"
          disabled={!v.branch || generating || !!v.id}
          onClick={async () => {
            G(true);
            try {
              const r = await call({ op: "number", branch: v.branch });
              set((old) =>
                old.branch === v.branch && old.carrier === v.carrier && !old.id
                  ? { ...old, id: r.id, generated: true }
                  : old,
              );
            } catch {
              E("Could not generate AWB.");
            } finally {
              G(false);
            }
          }}
        >
          Generate Eagle AWB
        </button>
      )}
    </>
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
  const price = retail ? null : quote(directory.cards || [], v);
  const history = orders.filter(
    (x) =>
      v.user &&
      x.owner === v.user &&
      x.created &&
      x.branch === v.branch &&
      (x.site || 0) === +v.site &&
      x.department === v.department,
  );
  async function submit(e) {
    e.preventDefault();
    if (reviewing || busy || loading) return;
    E("");
    L(true);
    const file = e.currentTarget.elements.photo?.files[0];
    try {
      let image;
      if (reviewedScan && file)
        throw Error(
          "Remove the shipment photo before booking scanned details.",
        );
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
        branch,
        site,
        department,
        ...details
      } = v;
      const booking = {
        op: "book",
        card:
          price && price.paise === Math.round(amount * 100) ? price.card : null,
        branch,
        site: site ? +site : null,
        department,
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
      };
      if (reviewedScan) {
        await queue.submit(booking, reviewedScan.hash);
        onQueued();
      } else await save(booking);
    } catch (error) {
      E(
        reviewedScan
          ? error.message || "Could not queue the booking on this device."
          : "Check the deadline or choose a smaller attachment.",
      );
    } finally {
      L(false);
    }
  }
  return (
    <>
      <LabelScan
        onReview={review}
        retail={retail}
        values={v}
        scope={queueScope}
        call={call}
        apply={(fields, hash) => {
          setReviewedScan({ hash });
          set((old) => ({
            ...old,
            ...fields,
            amount: fields.destination ? "" : old.amount,
            generated: fields.id ? false : old.generated,
            source: Object.keys(fields).length ? "OCR" : old.source,
          }));
        }}
      />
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
            {field("branch", "Eagle branch", branches, {
              disabled: fixedBranch,
            })}
            {!retail && (
              <>
                {field(
                  "user",
                  "Client",
                  clients
                    .filter((c) => c.enabled)
                    .map((c) => ({
                      ...c,
                      company: c.company + " · " + c.user,
                    })),
                )}
                {!!allSites.length &&
                  field(
                    "site",
                    "Client location",
                    locations.map((x) => ({
                      user: x.site,
                      company: x.location,
                    })),
                  )}
                {!!allSites.length && !locations.length && (
                  <small>
                    Select a branch with a location for this client.
                  </small>
                )}
                {!!departments.length &&
                  field("department", "Department", departments)}
                {mapped.map((x) => (
                  <small key={x.franchise + x.external}>
                    {x.franchise} · Courier client ID {x.external}
                  </small>
                ))}
              </>
            )}
            {field("carrier", "Courier", carriers)}
            {retail && awb}
            <div className="two">
              {field("service", "Service", ["Standard", "Fastrack"])}
              {field(
                "mode",
                "Travel by",
                v.carrier === "Eagle Speed"
                  ? ["Surface", "Air", "Train", "Bus"]
                  : ["Surface", "Air"],
              )}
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
                      set((old) =>
                        old.user !== v.user ||
                        old.site !== v.site ||
                        old.department !== v.department
                          ? old
                          : {
                              ...old,
                              amount: "",
                              name: x.name,
                              destination: x.destination,
                              address: info.address,
                              pin: info.pin,
                              mobile: info.mobile,
                            },
                      );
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
          <>
            {price && (
              <button
                type="button"
                onClick={() => change("amount", (price.paise / 100).toFixed(2))}
              >
                Use rate #{price.card} · {money(price.paise)}
              </button>
            )}
            {field("amount", "Charge excluding GST (₹)", null, decimal)}
          </>,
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
              <input
                name="photo"
                key={String(Boolean(reviewedScan))}
                type="file"
                accept="image/png,image/jpeg"
                disabled={Boolean(reviewedScan)}
              />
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
          <button
            disabled={busy || loading || reviewing || generating}
            className="primary"
          >
            {reviewing ? "Review scan above" : "Book shipment"}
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
