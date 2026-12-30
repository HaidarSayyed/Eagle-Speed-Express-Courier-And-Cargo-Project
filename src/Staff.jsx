import React, { useEffect, useState, useRef } from "react";
import { ArrowLeft, RefreshCw, LogOut } from "lucide-react";
import { branches } from "../branches";
import Booking from "./Booking";
import OcrQueueStatus from "./OcrQueueStatus.jsx";
import { staffBookingScope, useOcrBookingQueue } from "./ocr-queue.js";
import Journey from "./Journey";
import Owner from "./Owner";
import useNavigation from "./useNavigation";
export function Team({ data, busy, save }) {
  function submit(op, user) {
    return async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      if (
        await save({
          op,
          ...Object.fromEntries(new FormData(form)),
          ...(user ? { user } : {}),
        })
      )
        form.reset();
    };
  }
  const password = (
    <label>
      New password
      <input
        type="password"
        name="password"
        required
        minLength={16}
        maxLength={256}
        autoComplete="new-password"
        placeholder="16 or more characters"
      />
    </label>
  );
  return (
    <div className="directory stack">
      <section className="tile stack">
        <b>Staff access</b>
        <a href="/staff" target="_blank" rel="noopener">
          Open staff sign-in ↗
        </a>
        <small>
          Booking and Customer Care can see their branch. Drivers see assigned
          shipments only.
        </small>
        <details>
          <summary>+ Create staff login</summary>
          <form className="stack" onSubmit={submit("staffCreate")}>
            <label>
              User ID
              <input
                name="user"
                required
                pattern="[a-z0-9_.\-]{3,64}"
                placeholder="Lowercase letters and numbers"
              />
            </label>
            <label>
              Branch
              <select name="branch">
                {branches.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Role
              <select name="role">
                {["Booking", "Customer Care", "Driver"].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            {password}
            <button className="primary" disabled={busy}>
              Create staff login
            </button>
          </form>
        </details>
      </section>
      {data.staff.map((x) => (
        <div className="tile" key={x.user}>
          <b>
            {x.user} · {x.enabled ? "Active" : "Disabled"}
          </b>
          <p>
            {x.branch} · {x.role}
          </p>
          <details>
            <summary>Reset password and enable</summary>
            <form className="stack" onSubmit={submit("staffReset", x.user)}>
              {password}
              <button disabled={busy}>Save password</button>
            </form>
          </details>
          {!!x.enabled && (
            <button
              disabled={busy}
              onClick={() => {
                if (
                  confirm(
                    "Disable this login and remove any driver assignments?",
                  )
                )
                  save({ op: "staffDisable", user: x.user });
              }}
            >
              Disable login
            </button>
          )}
        </div>
      ))}
      <section className="tile">
        <b>Latest staff activity</b>
        {data.activity.map((x) => (
          <p key={x.n}>
            {x.actor} · {x.action} · {x.carrier} {x.id}
            <small>
              {new Date(x.created).toLocaleString("en-IN", {
                timeZone: "Asia/Kolkata",
              })}{" "}
              IST
            </small>
          </p>
        ))}
      </section>
    </div>
  );
}
export function Assignment({ data, target, busy, save }) {
  const drivers = data.staff.filter(
    (x) => x.role === "Driver" && x.enabled && x.branch === target.branch,
  );
  if (!drivers.length) return null;
  return (
    <form
      className="tile stack"
      onSubmit={(e) => {
        e.preventDefault();
        save(
          {
            op: "assign",
            user: e.currentTarget.elements.driver.value,
            carrier: target.carrier,
            id: target.id,
          },
          "Home",
        );
      }}
    >
      <label>
        Delivery driver
        <select name="driver" defaultValue={target.driver || ""}>
          <option value="">Unassigned</option>
          {drivers.map((x) => (
            <option key={x.user}>{x.user}</option>
          ))}
        </select>
      </label>
      <button disabled={busy}>Save assignment</button>
    </form>
  );
}
export default function Staff({ api, Brand, Scanner }) {
  const [data, set] = useState(null),
    [busy, B] = useState(true),
    [message, M] = useState(""),
    [screen, S] = useState(null),
    [page, P] = useState(0),
    [query, Q] = useState(""),
    [search, H] = useState("");
  const nav = useNavigation({ screen }, (state) => {
    S(state.screen);
    M("");
  });
  function back() {
    nav.back(() => S(null));
  }
  function open(next) {
    nav.push();
    S(next);
    M("");
    window.scrollTo(0, 0);
  }
  const sequence = useRef(0);
  const actor = data?.actor;
  const queueScope =
    actor?.role === "Booking" ? staffBookingScope(actor) : null;
  const queue = useOcrBookingQueue(queueScope, call, () => {
    M("Queued bookings synced.");
    void refresh().catch(() => {});
  });
  async function call(b) {
    try {
      return await api("staff", b);
    } catch (e) {
      if (e === 401) {
        try {
          sessionStorage.removeItem("eagle-staff-offline-booking");
        } catch {}
        set(null);
        S(null);
        nav.reset();
      }
      throw e;
    }
  }
  async function run(fn, restore = false) {
    const n = ++sequence.current;
    B(true);
    M("");
    try {
      await fn();
    } catch (e) {
      if (!(restore && e === 401))
        M(
          {
            401: "Sign in with your staff credentials.",
            409: "This AWB already exists.",
            403: "This task is not available to your account.",
            429: "Too many attempts. Try again later.",
            413: "Photo too large.",
          }[e] || "Check the entries and try again.",
        );
    } finally {
      if (sequence.current === n) B(false);
    }
  }
  async function refresh(q = query, p = page) {
    let result;
    try {
      result = await call({ op: "desk", query: q, page: p });
      try {
        sessionStorage.removeItem("eagle-staff-offline-booking");
        if (result.actor?.role === "Booking") {
          const {
            actor,
            offlineExpires,
            clients,
            sites,
            teams,
            offices,
            mappings,
          } = result;
          sessionStorage.setItem(
            "eagle-staff-offline-booking",
            JSON.stringify({
              actor,
              offlineExpires,
              clients,
              sites,
              teams,
              offices,
              mappings,
              orders: [],
            }),
          );
        }
      } catch {}
    } catch (error) {
      if (typeof error === "number") throw error;
      try {
        result = JSON.parse(
          sessionStorage.getItem("eagle-staff-offline-booking"),
        );
      } catch {}
      if (
        result?.actor?.role !== "Booking" ||
        !(result.offlineExpires > Date.now() / 1000)
      )
        throw error;
    }
    set(result);
    P(p);
    Q(q);
  }
  useEffect(() => {
    run(() => refresh(), true);
    const channel =
      window.BroadcastChannel && new BroadcastChannel("eagle-staff");
    if (channel) channel.onmessage = () => location.reload();
    const onShow = (e) => {
      if (e.persisted) location.reload();
    };
    window.addEventListener("pageshow", onShow);
    return () => {
      channel?.close();
      window.removeEventListener("pageshow", onShow);
    };
  }, []);
  function notify() {
    if (window.BroadcastChannel) {
      const c = new BroadcastChannel("eagle-staff");
      c.postMessage("changed");
      c.close();
    }
  }
  async function save(b) {
    await run(async () => {
      await call(b);
      S(null);
      nav.reset();
      H("");
      await refresh("", 0);
      M("Saved successfully.");
    });
  }
  if (screen?.events)
    return <Journey api={api} shipment={screen} back={back} />;
  return (
    <div className="desk">
      <header>
        <div className="wrap">
          <div className="row heading">
            {screen && (
              <button aria-label="Back" onClick={back}>
                <ArrowLeft />
              </button>
            )}
            <div>
              {screen?.title || actor?.role || "Staff access"}
              <small>
                {actor
                  ? actor.user + " · " + actor.branch
                  : "Eagle Speed Express"}
              </small>
            </div>
            {actor && (
              <>
                <button
                  aria-label="Refresh"
                  onClick={() => run(() => refresh())}
                  disabled={busy}
                >
                  <RefreshCw />
                </button>
                <button
                  aria-label="Sign out"
                  onClick={() =>
                    run(async () => {
                      await call({ op: "logout" });
                      try {
                        sessionStorage.removeItem(
                          "eagle-staff-offline-booking",
                        );
                      } catch {}
                      notify();
                      location.reload();
                    })
                  }
                >
                  <LogOut />
                </button>
              </>
            )}
          </div>
        </div>
      </header>
      <main className="wrap stack">
        {queueScope && <OcrQueueStatus queue={queue} />}
        {message && (
          <div role="status" className="notice">
            {message}
          </div>
        )}
        {!actor ? (
          <form
            className="tile stack"
            onSubmit={(e) => {
              e.preventDefault();
              const args = Object.fromEntries(new FormData(e.currentTarget));
              run(async () => {
                await call({ ...args, op: "login" });
                notify();
                H("");
                await refresh("", 0);
              });
            }}
          >
            <label>
              Staff ID
              <input required name="user" autoComplete="username" />
            </label>
            <label>
              Password
              <input
                required
                type="password"
                name="password"
                autoComplete="current-password"
              />
            </label>
            <button className="primary" disabled={busy}>
              Sign in
            </button>
          </form>
        ) : screen?.pod ? (
          <Owner
            embedded
            api={(_, b) => call(b)}
            initial="pod"
            target={{ ...screen.pod, owner: actor.user }}
            afterSave={() => {
              S(null);
              nav.reset();
              M("Proof saved.");
            }}
          />
        ) : screen?.kind ? (
          <Booking
            kind={screen.kind}
            branch={actor.branch}
            fixedBranch
            directory={data}
            clients={data.clients}
            profile={{}}
            orders={[]}
            call={call}
            save={save}
            queue={queue}
            queueScope={queueScope}
            onQueued={() => {
              S(null);
              nav.reset();
              M("Booking queued on this device.");
            }}
            Scanner={Scanner}
            busy={busy}
            back={back}
          />
        ) : (
          <>
            {actor.role === "Booking" && (
              <div className="two">
                {["Credit", "Retail"].map((kind) => (
                  <button
                    key={kind}
                    className="primary"
                    onClick={() => open({ kind, title: kind + " Booking" })}
                  >
                    {kind} Booking
                  </button>
                ))}
              </div>
            )}
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                run(() => refresh(search, 0));
              }}
            >
              <input
                placeholder="AWB or receiver"
                value={search}
                onChange={(e) => H(e.target.value)}
              />
              <button disabled={busy}>Search</button>
            </form>
            <b>{actor.role === "Driver" ? "My deliveries" : "Branch orders"}</b>
            {!data.orders.length && <p>No matching shipments.</p>}
            {data.orders.map((x) => (
              <section className="tile stack" key={x.carrier + x.id}>
                <div className="row between">
                  <b>{x.id}</b>
                  <em>{x.status}</em>
                </div>
                <div>
                  {x.name} · {x.destination}
                  <small>
                    {x.date} · {x.carrier}
                  </small>
                </div>
                <button
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      const r = await api("track", {
                        id: x.id,
                        carrier: x.carrier,
                      });
                      if (r.events) open(r);
                    })
                  }
                >
                  Track shipment
                </button>
                {actor.role === "Driver" && (
                  <>
                    <div>
                      {x.address} {x.pin}{" "}
                      {x.mobile && <a href={"tel:" + x.mobile}>{x.mobile}</a>}
                    </div>
                    {!["Delivered", "Cancelled", "RTO"].includes(x.status) && (
                      <form
                        className="row"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const status = e.currentTarget.elements.status.value;
                          if (confirm("Mark " + x.id + " as " + status + "?"))
                            save({
                              op: "update",
                              carrier: x.carrier,
                              id: x.id,
                              status,
                            });
                        }}
                      >
                        <select name="status" required defaultValue="">
                          <option value="">Update status</option>
                          {["Out for delivery", "Delivered", "Undelivered"].map(
                            (t) => (
                              <option key={t}>{t}</option>
                            ),
                          )}
                        </select>
                        <button disabled={busy}>Save</button>
                      </form>
                    )}
                    {x.status === "Delivered" && !!x.credit && (
                      <button
                        onClick={() =>
                          open({ pod: x, title: "Proof of delivery" })
                        }
                      >
                        Upload POD
                      </button>
                    )}
                  </>
                )}
              </section>
            ))}
            <div className="row between">
              <button
                disabled={!page || busy}
                onClick={() => run(() => refresh(query, page - 1))}
              >
                Previous
              </button>
              Page {page + 1}
              <button
                disabled={!data.more || busy}
                onClick={() => run(() => refresh(query, page + 1))}
              >
                Next
              </button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
