import React, { useState } from "react";
import { Select } from "./Directory";
import { branches } from "../branches";
import { carriers } from "../worker";
import { money, ist, total } from "./metrics";
import { freight } from "../tariffs";
const paise = (v) => Math.round(+v * 100);
const field = (k, label, value, step = 1, min = 0) => (
  <label>
    {label}
    <input
      name={k}
      type="number"
      step={step}
      min={min}
      defaultValue={value}
      required
    />
  </label>
);
const pick = (key, title, options) => (
  <label>
    {title}
    <select name={key} required>
      {options.map((v) => (
        <option key={v}>{v}</option>
      ))}
    </select>
  </label>
);
const submit = (fn) => (e) => {
  e.preventDefault();
  fn(Object.fromEntries(new FormData(e.currentTarget)));
};
export function Pricing({ data, save, busy }) {
  const [account, A] = useState(""),
    [site, S] = useState(""),
    [department, D] = useState("");
  const clients = data.clients.map((c) => ({
    site: c.user,
    location: c.company + " · " + c.user,
  }));
  const sites = data.sites
    .filter((c) => c.account === account)
    .map((x) => ({ ...x, location: x.branch + " · " + x.location }));
  const teams = data.teams
    .filter((x) => x.site === +site)
    .map((x) => x.department);
  return (
    <>
      <form
        className="tile stack"
        onSubmit={submit((b) =>
          save({
            ...b,
            op: "card",
            account,
            site: +site || null,
            department,
            first: +b.first,
            base: paise(b.base),
            step: +b.step,
            extra: paise(b.extra),
          }),
        )}
      >
        <b>New selling rate · excluding GST</b>
        <Select
          label="Select company"
          required
          items={clients}
          value={account}
          onChange={(x) => {
            A(x);
            S("");
            D("");
          }}
        />
        <Select
          label="All locations"
          items={sites}
          value={site}
          onChange={(x) => {
            S(x);
            D("");
          }}
        />
        {!!teams.length && (
          <Select
            label="All departments"
            items={teams}
            value={department}
            onChange={D}
          />
        )}
        {pick("carrier", "Courier", [
          "Shree Maruti",
          ...carriers.filter((c) => c !== "Shree Maruti"),
        ])}
        <div className="two">
          {pick("mode", "Travel by", ["Surface", "Air", "Train", "Bus"])}
          {pick("type", "Type", ["DOX", "NON-DOX"])}
        </div>
        {pick("service", "Service", ["Standard", "Fastrack"])}
        <label>
          Destination city
          <input name="city" placeholder="Leave blank for all cities" />
        </label>
        <label>
          Effective from
          <input type="date" name="start" required defaultValue={ist()} />
        </label>
        <div className="two">
          {field("first", "First grams", 500, 1, 1)}
          {field("base", "Base ₹", "", 0.01)}
        </div>
        <div className="two">
          {field("step", "Each extra g", 500, 1, 1)}
          {field("extra", "Extra ₹", "", 0.01)}
        </div>
        <small>
          Extra weight rounds up by slab. Department rates take priority over
          location and company rates. Add a new version to revise a rate. Saved
          shipments retain their charge.
        </small>
        <button disabled={busy} className="primary">
          Save rate
        </button>
      </form>
      {data.cards
        .filter((x) => !account || x.account === account)
        .map((x) => (
          <div className="tile" key={x.n}>
            <b>
              #{x.n} ·{" "}
              {[
                x.account,
                data.sites.find((s) => s.site === x.site)?.location,
                x.department,
              ]
                .filter(Boolean)
                .join(" · ")}
            </b>
            <p>
              {x.carrier} · {x.mode} · {x.type} · {x.service} ·{" "}
              {x.city || "All cities"}
            </p>
            {money(x.base)} for {x.first} g + {money(x.extra)} / {x.step} g
            <small>From {x.start}</small>
          </div>
        ))}
    </>
  );
}
export function Vendors({ data, save, busy }) {
  return (
    <>
      <form
        className="tile stack"
        onSubmit={submit((b) => save({ ...b, op: "vendor" }))}
      >
        {pick("branch", "Branch", branches)}
        <label>
          Co-Loader name
          <input required name="name" maxLength={90} />
        </label>
        {pick("cycle", "Settlement", ["Daily", "Weekly", "Monthly"])}
        <button className="primary" disabled={busy}>
          Add Co-Loader
        </button>
      </form>
      {data.vendors.map((x) => (
        <div className="tile" key={x.n}>
          <b>{x.name}</b>
          <p>
            {x.branch} · {x.cycle}
          </p>
          <small>Recorded cost · all dates</small>
          <b>
            {money(
              data.costs
                .filter((c) => c.vendor === x.n)
                .reduce((s, c) => s + c.amount, 0),
            )}
          </b>
        </div>
      ))}
    </>
  );
}
export function ShipmentCosts({ data, target, save, busy }) {
  const [kind, K] = useState("Courier cost");
  const records = data.costs.filter(
    (c) => c.id === target.id && c.carrier === target.carrier,
  );
  const current = records.find((x) => x.kind === kind);
  const calc = JSON.parse(current?.calc || "null");
  const vendors = data.vendors.filter((v) => v.branch === target.branch);
  const co = kind === "Co-Loader";
  return (
    <details className="tile">
      <summary>
        Shipment costs · {money(records.reduce((s, c) => s + c.amount, 0))}
      </summary>
      {records.map((x) => (
        <p key={x.kind}>
          {x.kind} · {money(x.amount)} · {x.ref}
        </p>
      ))}
      <form
        className="stack"
        key={kind}
        onSubmit={submit((b) => {
          const values = co
            ? {
                vendor: +b.vendor,
                calc: {
                  grams: +b.grams,
                  length: +b.length,
                  width: +b.width,
                  height: +b.height,
                  divisor: +b.divisor,
                  rate: paise(b.rate),
                },
              }
            : { amount: paise(b.amount) };
          if (co && !freight(values.calc))
            return alert(
              "Enter all three dimensions or leave all three at zero.",
            );
          if (
            current &&
            !confirm("Replace the current cost for this category?")
          )
            return;
          save(
            {
              ...values,
              op: "cost",
              kind,
              ref: b.ref,
              id: target.id,
              carrier: target.carrier,
            },
            "Home",
          );
        })}
      >
        <label>
          Category
          <select value={kind} onChange={(e) => K(e.target.value)}>
            {[
              "Courier cost",
              "Co-Loader",
              "Porter pickup",
              "Porter delivery",
              "Other",
            ].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        {co ? (
          <>
            <label>
              Co-Loader
              <select
                name="vendor"
                required
                defaultValue={current?.vendor || ""}
              >
                <option value="">Select</option>
                {vendors.map((v) => (
                  <option key={v.n} value={v.n}>
                    {v.name}
                  </option>
                ))}
              </select>
            </label>
            {!vendors.length && (
              <small>
                Add a vendor for this branch under Co-Loaders first.
              </small>
            )}
            <div className="two">
              {field("grams", "Actual g", calc?.grams || target.grams, 1, 1)}
              {field("rate", "Agreed ₹/kg", calc ? calc.rate / 100 : "", 0.01)}
            </div>
            <div className="two">
              {["length", "width", "height"].map((k) => (
                <div key={k}>{field(k, k + " cm", calc?.[k] || 0, 0.01)}</div>
              ))}
              {field("divisor", "Divisor", calc?.divisor || 5000, 1, 1)}
            </div>
            <small>
              One parcel. Higher of actual and volumetric weight. Confirm the
              divisor with the vendor.{" "}
              {calc && "Saved weight " + calc.billable + " g"}
            </small>
          </>
        ) : (
          field("amount", "Cost ₹", current ? current.amount / 100 : "", 0.01)
        )}
        <label>
          Trip / LR / reference
          <input name="ref" maxLength={120} defaultValue={current?.ref} />
        </label>
        <button disabled={busy} className="primary">
          {current ? "Replace" : "Save"} cost
        </button>
      </form>
    </details>
  );
}
function csvCell(x) {
  let s = String(x ?? "");
  return (
    '"' + (/^[\s]*[=+@-]/.test(s) ? "'" : "") + s.replaceAll('"', '""') + '"'
  );
}
export function Report({ rows, data, from, to }) {
  const sums = new Map();
  for (const x of data.costs) {
    const key = x.carrier + ":" + x.id;
    sums.set(key, (sums.get(key) || 0) + x.amount);
  }
  const cost = (x) => sums.get(x.carrier + ":" + x.id);
  const expense = rows.reduce((s, x) => s + (cost(x) || 0), 0);
  function download() {
    const contents = [
      [
        "Date",
        "Branch",
        "Client",
        "Company",
        "Location",
        "Department",
        "Courier",
        "AWB",
        "Status",
        "Revenue excl GST",
        "Recorded costs",
      ],
      ...rows.map((x) => [
        x.date,
        x.branch || "Unassigned",
        x.owner,
        x.company,
        x.location,
        x.department,
        x.carrier,
        x.id,
        x.status,
        x.status === "Cancelled" ? 0 : x.paise == null ? "" : x.paise / 100,
        cost(x) == null ? "" : cost(x) / 100,
      ]),
    ];
    const url = URL.createObjectURL(
      new Blob(
        [
          "\uFEFF" +
            contents.map((row) => row.map(csvCell).join(",")).join("\r\n"),
        ],
        { type: "text/csv;charset=utf-8" },
      ),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "owner-" + from + "-" + to + ".csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section className="tile stack">
      <b>
        {from} – {to}
      </b>
      <small>{rows.length} shipments · Owner only</small>
      <p>Recorded revenue · {money(total(rows))}</p>
      <p>Recorded costs · {money(expense)}</p>
      <b>Difference · {money(total(rows) - expense)}</b>
      <small>
        {rows.filter((x) => x.paise == null).length} missing charges ·{" "}
        {rows.filter((x) => cost(x) == null).length} without costs. Excludes
        overheads. This is a partial statement.
      </small>
      <button disabled={!rows.length} className="primary" onClick={download}>
        Download owner CSV
      </button>
    </section>
  );
}
