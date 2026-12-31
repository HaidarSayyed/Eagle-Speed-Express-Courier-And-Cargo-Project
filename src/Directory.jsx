import React, { useState } from "react";
import { branches } from "../branches";
import { carriers } from "../worker";
import { money, total } from "./metrics";
export function Select({
  label,
  value,
  onChange,
  items,
  empty,
  required = false,
}) {
  return (
    <select
      required={required}
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">{empty || label}</option>
      {items.map((x) => (
        <option key={x.site || x} value={x.site || x}>
          {x.location || x}
        </option>
      ))}
    </select>
  );
}
export function Access({ c, manage }) {
  return (
    <>
      <p>
        {c.user} · {c.enabled ? "Active" : "Disabled"}
        {c.recovery ? " · Recovery requested" : ""}
      </p>
      <div className="row between">
        {["reset", "disable"].map((t) => (
          <button type="button" key={t} onClick={() => manage(t, c.user)}>
            {t === "reset" ? "Reset password and enable" : "Disable login"}
          </button>
        ))}
      </div>
    </>
  );
}
function Entry({ save, busy, title, op, defaults, children }) {
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        if (
          await save({
            ...Object.fromEntries(new FormData(form)),
            ...defaults,
            op,
          })
        )
          form.reset();
      }}
    >
      {children}
      <button disabled={busy} className="primary">
        {title}
      </button>
    </form>
  );
}
export function Offices({ data, save, busy, rows, range }) {
  return (
    <div className="directory stack">
      <small>{range} · revenue excluding GST</small>
      {branches.map((branch) => {
        const office = data.offices.find((x) => x.branch === branch);
        const records = rows.filter((x) => x.branch === branch);
        return (
          <div className="tile" key={branch}>
            <div className="row between">
              <b>{branch}</b>
              <strong>{money(total(records))}</strong>
            </div>
            <p>
              {records.length} shipments ·{" "}
              {data.sites.filter((x) => x.branch === branch).length} client
              locations
            </p>
            <small>
              {office
                ? office.address + " · " + office.pin
                : "Set the office address and sender PIN"}
            </small>
            <details>
              <summary>Office details</summary>
              <Entry
                op="office"
                defaults={{ branch }}
                save={save}
                busy={busy}
                title="Save office"
              >
                <label>
                  Address
                  <input
                    name="address"
                    required
                    maxLength={500}
                    defaultValue={office?.address}
                  />
                </label>
                <label>
                  Sender PIN
                  <input
                    name="pin"
                    required
                    pattern="[1-9][0-9]{5}"
                    defaultValue={office?.pin}
                    inputMode="numeric"
                  />
                </label>
              </Entry>
            </details>
          </div>
        );
      })}
      <p>
        Older shipments without a branch are excluded. Open an order to assign
        it.
      </p>
    </div>
  );
}
export function Company({ data, c, save, busy, manage }) {
  const sites = data.sites.filter((x) => x.account === c.user);
  const props = { save, busy };
  return (
    <section className="tile directory">
      <b>{c.company}</b>
      <Access c={c} manage={manage} />
      <small>Company login · all {sites.length} locations</small>
      <details>
        <summary>+ Add location</summary>
        <Entry
          {...props}
          title="Save location"
          op="site"
          defaults={{ account: c.user }}
        >
          <label>
            Eagle branch
            <select name="branch" required>
              <option value="">Select</option>
              {branches.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            Location name
            <input name="location" required maxLength={90} />
          </label>
          <label>
            Pickup address
            <input name="address" required maxLength={500} />
          </label>
        </Entry>
      </details>
      {sites.map((l) => {
        const site = l.site,
          teams = data.teams.filter((x) => x.site === site);
        const department = (
          <label>
            Access / mapping scope
            <select name="department">
              <option value="">Entire location</option>
              {teams.map((t) => (
                <option key={t.department}>{t.department}</option>
              ))}
            </select>
          </label>
        );
        return (
          <details key={site}>
            <summary>
              {l.branch} · {l.location}
            </summary>
            <p>{l.address}</p>
            <small>
              Departments ·{" "}
              {teams.map((t) => t.department).join(", ") || "None"}
            </small>
            <details>
              <summary>+ Add department</summary>
              <Entry
                {...props}
                title="Save department"
                op="team"
                defaults={{ site }}
              >
                <label>
                  Department name
                  <input name="department" required maxLength={90} />
                </label>
              </Entry>
            </details>
            {data.logins
              .filter((x) => x.site === site)
              .map((x) => (
                <div className="tile" key={x.user}>
                  <b>{x.department || "Entire location"}</b>
                  <Access c={x} manage={manage} />
                </div>
              ))}
            <details>
              <summary>+ Create restricted login</summary>
              <Entry
                {...props}
                title="Create login"
                op="create"
                defaults={{ site }}
              >
                {department}
                <label>
                  User ID
                  <input
                    required
                    name="user"
                    pattern="[a-zA-Z0-9_.\-]{3,64}"
                    autoComplete="off"
                  />
                </label>
                <label>
                  Password · 8 or more, not only numbers
                  <input
                    type="password"
                    name="password"
                    minLength={8}
                    maxLength={256}
                    autoComplete="new-password"
                    required
                  />
                </label>
              </Entry>
            </details>
            {data.mappings
              .filter((x) => x.site === site)
              .map((x) => (
                <p key={JSON.stringify(x)}>
                  {x.carrier} · {x.franchise} · {x.external} ·{" "}
                  {x.department || "Entire location"}{" "}
                  <button
                    onClick={() => {
                      if (confirm("Remove this courier ID mapping?"))
                        save({ ...x, op: "unmap" });
                    }}
                  >
                    Remove
                  </button>
                </p>
              ))}
            <details>
              <summary>+ Map courier client ID</summary>
              <Entry
                {...props}
                title="Save mapping"
                op="map"
                defaults={{ site }}
              >
                {department}
                <label>
                  Courier
                  <select name="carrier">
                    {carriers.slice(1).map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Franchise account ID
                  <input name="franchise" maxLength={90} required />
                </label>
                <label>
                  Courier client ID
                  <input name="external" maxLength={90} required />
                </label>
              </Entry>
            </details>
          </details>
        );
      })}
    </section>
  );
}
export function Allocation({ target, data, save, busy }) {
  const [branch, B] = useState(""),
    [site, S] = useState(""),
    [dept, D] = useState("");
  const locations = data.sites.filter((x) => x.account === target.owner);
  const teams = data.teams
    .filter((x) => x.site === +site)
    .map((x) => x.department);
  if (target.branch)
    return (
      <b>
        {target.branch} · {scopeLabel(target) || target.company}
      </b>
    );
  return (
    <form
      className="stack tile"
      onSubmit={(e) => {
        e.preventDefault();
        if (
          confirm(
            "Confirm assignment? This controls which client logins see this shipment and its POD.",
          )
        )
          save(
            {
              op: "allocate",
              carrier: target.carrier,
              id: target.id,
              branch,
              site: site ? +site : null,
              department: dept,
            },
            "Home",
          );
      }}
    >
      <b>Unassigned shipment</b>
      <Select
        label="Eagle branch"
        required
        items={branches}
        value={branch}
        onChange={(b) => {
          B(b);
          S("");
          D("");
        }}
      />
      {!!locations.length && (
        <Select
          label="Client location"
          required
          items={locations.filter((l) => l.branch === branch)}
          value={site}
          onChange={(s) => {
            S(s);
            D("");
          }}
        />
      )}
      {!!teams.length && (
        <Select
          label="Department"
          required
          items={teams}
          value={dept}
          onChange={D}
        />
      )}
      <button className="primary" disabled={busy}>
        Assign shipment
      </button>
    </form>
  );
}
