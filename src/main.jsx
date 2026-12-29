import Staff from "./Staff";
import useNavigation from "./useNavigation";
import Journey, { shortDate } from "./Journey.jsx";
import { BadgeCheck } from "lucide-react";
import Owner from "./Owner.jsx";
import React, { useState as state, useEffect as effect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Truck,
  MapPin,
  Network,
  LockKeyhole,
  Search,
  QrCode,
  ChevronRight,
  ArrowLeft,
  Navigation,
  Store,
  Eye,
  EyeOff,
  Contact,
  Menu,
  CalendarDays,
  ChevronDown,
  X,
  LogOut,
  Archive,
  PackagePlus,
  Flashlight,
  Keyboard,
} from "lucide-react";
import { DayPicker } from "react-day-picker";
import "react-day-picker/style.css";
import "@fontsource/montserrat/latin-400.css";
import "@fontsource/montserrat/latin-600.css";
import "@fontsource/montserrat/latin-700.css";
import "./style.css";
const day = (d) =>
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
const today = new Date(),
  first = new Date(today);
first.setDate(first.getDate() - 29);
async function api(path, data = {}) {
  const res = await fetch("/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (path === "admin" && res.status === 503) {
    const error = await res.json().catch(() => null);
    if (["owner_missing", "owner_short"].includes(error?.code))
      throw error.code;
  }
  if (!res.ok) throw res.status;
  return res.json();
}
function Brand() {
  return (
    <div className="row brand">
      <svg width="46" height="46" viewBox="0 0 48 48" aria-hidden="true">
        <rect width="48" height="48" fill="white" rx="13" />
        <path
          fill="#163766"
          d="M4 12l25 2 7 6q8 0 7 8l-5-2q-9 1-17 13l3-10-12-5 12 1-16-7 14 2z"
        />
        <path fill="white" d="M27 17l7 4-4 1z" />
      </svg>
      <div>
        Eagle Speed Express<small>Courier & Cargo</small>
      </div>
    </div>
  );
}
function Field({ icon: Icon, children, label, ...props }) {
  return (
    <div className="field row">
      <Icon />
      <input placeholder=" " aria-label={label} {...props} />
      <span>{label}</span>
      {children}
    </div>
  );
}
function Scanner({ close, submit }) {
  const video = useRef(),
    [error, set] = state(""),
    [torch, T] = state(),
    [id, I] = state("");
  effect(() => {
    let stopped = false,
      controls,
      stream;
    async function run() {
      try {
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        if (stopped) return;
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
        });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        const track = stream.getVideoTracks()[0];
        if (track.getCapabilities?.().torch) T({ track, on: false });
        controls = await new BrowserMultiFormatReader().decodeFromStream(
          stream,
          video.current,
          (r) => {
            if (!stopped && r && /^[\w-]{1,64}$/.test(r.getText())) {
              stopped = true;
              submit(r.getText());
            }
          },
        );
        if (stopped) controls.stop();
      } catch {
        set("Camera unavailable. Enter your document number below.");
      }
    }
    run();
    return () => {
      stopped = true;
      controls?.stop();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  return (
    <div className="scanner">
      <video ref={video} muted playsInline />
      <div className="frame" />
      <div className="row between">
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
        <b>Scan AWB barcode</b>
        <button
          aria-label="Flashlight"
          disabled={!torch}
          aria-pressed={torch?.on}
          onClick={async () => {
            try {
              await torch.track.applyConstraints({
                advanced: [{ torch: !torch.on }],
              });
              T({ ...torch, on: !torch.on });
            } catch {
              T(null);
            }
          }}
        >
          <Flashlight />
        </button>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(id.trim());
        }}
      >
        {error ||
          "Align the barcode on your receipt or parcel label within the frame."}
        <div className="row">
          <Field
            icon={Keyboard}
            label="Enter document no."
            value={id}
            onChange={(e) => I(e.target.value)}
            required
          />
          <button className="primary">Track</button>
        </div>
      </form>
    </div>
  );
}
const isClient = () => /^\/client\/?$/.test(location.pathname);
function App() {
  const channel = useRef(null);
  function broadcast() {
    channel.current?.postMessage("refresh");
  }
  effect(() => {
    if (!window.BroadcastChannel) return;
    const ch = new BroadcastChannel("eagle-client");
    channel.current = ch;
    ch.onmessage = () => {
      if (isClient()) location.reload();
    };
    return () => ch.close();
  }, []);
  const [page, P] = state(isClient() ? "Bookings" : "home"),
    [account, A] = state(null),
    [id, I] = state(""),
    [query, Q] = state(""),
    [search, S] = state(""),
    [data, D] = state(null),
    [message, M] = state(""),
    [busy, B] = state(false),
    [modal, U] = state(""),
    [show, V] = state(false),
    [range, R] = state({ from: first, to: today }),
    [draft, F] = state(range),
    [count, C] = state(""),
    [centre, H] = state(null);
  const seq = useRef(0),
    lock = useRef(false);
  const navigation = useNavigation({ page, id, data, query }, (screen) => {
    go(screen.page, false);
    I(screen.id);
    D(screen.data);
    Q(screen.query);
    if (screen.page === "Bookings" && !account) bookings();
  });
  effect(() => {
    if (isClient()) bookings(range, true);
    const onShow = (e) => {
      if (e.persisted && isClient()) location.reload();
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);
  function go(p, push = true) {
    if (push && p !== page) navigation.push();
    seq.current++;
    P(p);
    D(null);
    M("");
    U("");
    B(false);
    V(false);
    H(null);
    Q("");
    window.scrollTo(0, 0);
  }
  async function run(action, args, done = D, restoring = false) {
    const n = ++seq.current;
    B(true);
    M("");
    D(null);
    try {
      const r = await api(action, args);
      if (n === seq.current) done(r);
    } catch (e) {
      if (n !== seq.current) return;
      if (e === 401 && action !== "login") {
        setSite("");
        setTeam("");
        A(null);
        navigation.reset("/client");
        go("Business login", false);
        if (restoring) return;
      }
      M(
        e === 401
          ? "Please check your user ID and password or sign in again."
          : e === 422
            ? "No saved pickup address. Contact Eagle Operations."
            : action === "track"
              ? e === 400
                ? "Tracking number not found."
                : "Tracking temporarily unavailable."
              : action === "pickup"
                ? "Pickup not confirmed. Retry with the same count."
                : "Service temporarily unavailable. Please try again.",
      );
    } finally {
      if (n === seq.current) B(false);
    }
  }
  function bookings(r = range, restoring = false) {
    go("Bookings", false);
    A(null);
    R(r);
    S("");
    run("bookings", { from: day(r.from), to: day(r.to) }, A, restoring);
  }
  function openClient() {
    navigation.push("/client");
    navigation.reset();
    bookings(range, true);
  }
  function track(value, carrier, openProof = false) {
    go("Tracking");
    I(value);
    run("track", { id: value, carrier }, (r) => D({ ...r, openProof }));
  }
  effect(() => {
    if (page !== "Network") return;
    seq.current++;
    D(null);
    M("");
    B(false);
    H(null);
    if (query.trim()) {
      let t = setTimeout(() => run("network", { query: query.trim() }), 240);
      return () => clearTimeout(t);
    }
  }, [query, page]);
  const back = () =>
    navigation.back(() => go(account ? "Bookings" : "home", false));
  const submit = (fn) => (e) => {
    e.preventDefault();
    fn(Object.fromEntries(new FormData(e.currentTarget)));
  };
  const scan = (
    <button type="button" aria-label="Scan barcode" onClick={() => U("scan")}>
      <QrCode />
    </button>
  );
  const tracking = (
    <form className="card stack" onSubmit={submit(() => track(id.trim()))}>
      <b className="row">
        <Truck />
        Track a parcel
      </b>
      <p>
        Enter your document number or scan the barcode to track your shipment.
      </p>
      <Field
        icon={Search}
        label="Document no."
        required
        value={id}
        onChange={(e) => I(e.target.value)}
      >
        {scan}
      </Field>
      <button className="primary" disabled={busy}>
        Track parcel
      </button>
    </form>
  );
  const login = page === "Business login",
    book = page === "Bookings",
    home = page === "home";
  const [site, setSite] = state(""),
    [team, setTeam] = state("");
  const locations = account?.locations || [];
  const chosen = locations.find((x) => x.site === +site);
  const departments = chosen?.departments || [];
  const locationFields = locations.length > 0 && (
    <div className="locationFields">
      <select
        aria-label="Client location"
        value={site}
        required={!book}
        onChange={(e) => {
          setSite(e.target.value);
          setTeam("");
        }}
      >
        <option value="">
          {book ? "All locations" : "Choose pickup location"}
        </option>
        {locations.map((x) => (
          <option key={x.site} value={x.site}>
            {x.branch} · {x.location}
          </option>
        ))}
      </select>
      {!!departments.length && (
        <select
          aria-label="Department"
          value={team}
          required={!book}
          onChange={(e) => setTeam(e.target.value)}
        >
          <option value="">
            {book ? "All departments" : "Select department"}
          </option>
          {departments.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
      )}
    </div>
  );
  const rows =
    account?.rows
      .filter(
        (x) => (!site || x.site === +site) && (!team || x.department === team),
      )
      .filter((x) => x.id.toLowerCase().includes(search.trim().toLowerCase()))
      .sort((a, b) => b.date.localeCompare(a.date)) || [];
  const groups = Object.groupBy(rows, (x) => x.date);
  const valid = /^[1-9]\d*$/.test(count) && Number.isSafeInteger(+count);
  async function pickup() {
    if (lock.current || !valid) return;
    lock.current = true;
    const k = "pickup:" + account.user + ":" + count + ":" + site + ":" + team;
    try {
      const key = localStorage.getItem(k) || crypto.randomUUID();
      localStorage.setItem(k, key);
      await run(
        "pickup",
        { key, count: +count, site: site ? +site : null, department: team },
        (r) => {
          localStorage.removeItem(k);
          D(r);
          C("");
        },
      );
    } catch {
      M("Enable browser storage to request pickup.");
    } finally {
      lock.current = false;
    }
  }
  if (page === "Tracking" && data?.events) {
    const booking = account?.rows.find(
      (x) => x.id === data.id && x.carrier === data.carrier,
    );
    return (
      <Journey
        shipment={data}
        booking={booking}
        company={account?.company}
        api={api}
        back={back}
        openProof={
          data.openProof && booking?.hasPod && data.status === "Delivered"
        }
      />
    );
  }
  const notice = <div role="status">{busy ? "Please wait…" : message}</div>;
  const fmt = (d) =>
    d?.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return (
    <>
      {home || login ? (
        <header className={login ? "login" : "home"}>
          <div className="wrap">
            <Brand />
            {login ? (
              <>
                <h1>Welcome back</h1>Sign in to view your bookings and track
                your shipments.
              </>
            ) : (
              "Reliable courier services across India."
            )}
          </div>
        </header>
      ) : (
        <header>
          <div className="wrap">
            <div className="row title">
              <button
                aria-label={book ? "Menu" : "Back"}
                onClick={() => (book ? U("menu") : back())}
              >
                {book ? <Menu /> : <ArrowLeft />}
              </button>
              {book ? (
                <>
                  <div>
                    <h1>Bookings</h1>
                    <small>
                      {rows.length} booking{rows.length !== 1 ? "s" : ""}
                    </small>
                  </div>
                  <button
                    className="row date"
                    onClick={() => {
                      F(range);
                      U("date");
                    }}
                  >
                    <CalendarDays />
                    {Math.round((range.to - range.from) / 86400000) + 1} days
                    <ChevronDown />
                  </button>
                </>
              ) : (
                page
              )}
            </div>
            {book && (
              <Field
                icon={Search}
                label="Search by document no."
                value={search}
                onChange={(e) => S(e.target.value)}
              >
                {scan}
              </Field>
            )}
            {page === "Network" && (
              <Field
                icon={Search}
                label="Centre or city name"
                value={query}
                onChange={(e) => Q(e.target.value)}
              >
                {query && (
                  <button aria-label="Clear" onClick={() => Q("")}>
                    <X />
                  </button>
                )}
              </Field>
            )}
          </div>
        </header>
      )}
      <main className={"wrap " + (home ? "landing" : login ? "sheet" : "")}>
        {home && (
          <>
            {tracking}
            <h3>Services</h3>
            <div className="services">
              {[
                [MapPin, "Check PIN code", "Check delivery coverage"],
                [Network, "Network", "Find our branches and contact details"],
              ].map(([Icon, title, text]) => (
                <button key={title} className="card" onClick={() => go(title)}>
                  <i>
                    <Icon />
                  </i>
                  <b>{title}</b>
                  <p>{text}</p>
                </button>
              ))}
            </div>
            <button className="business row" onClick={openClient}>
              <LockKeyhole />
              <div>
                {account ? "Bookings" : "Business login"}
                <small>
                  {account
                    ? account.company
                    : "Sign in to view your bookings and shipments"}
                </small>
              </div>
              <ChevronRight />
            </button>
          </>
        )}
        {page === "Tracking" && (
          <>
            {account && (
              <p>
                {account.company} ·{" "}
                <button onClick={back}>Back to bookings</button>
              </p>
            )}
            {tracking}
            {data &&
              (data.missing ? (
                <p>Tracking number not found.</p>
              ) : data.choices ? (
                <div className="stack card">
                  Choose your courier
                  {data.choices.map((c) => (
                    <button
                      key={c}
                      className="primary"
                      onClick={() => track(id, c)}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              ) : null)}
          </>
        )}
        {page === "Check PIN code" && (
          <form className="stack" onSubmit={submit((b) => run("pin", b))}>
            <Field
              icon={MapPin}
              label="Deliver to PIN code"
              name="to"
              pattern="[1-9][0-9]{5}"
              inputMode="numeric"
              required
            />
            <Field
              icon={Navigation}
              label="Sending from (optional)"
              name="from"
              pattern="[1-9][0-9]{5}"
              inputMode="numeric"
            />
            <small>Used to calculate the delivery time.</small>
            <button className="primary">Check</button>
            {data && (
              <div className="card">
                {data.covered ? "Delivery available" : "Delivery unavailable"}
                <p>{data.estimate}</p>
              </div>
            )}
          </form>
        )}
        {page === "Network" &&
          (!query.trim() ? (
            <div className="empty">
              <i>
                <Network />
              </i>
              <h3>Find a centre</h3>
              <p>Type a centre or city name, for example Surat or Bopal.</p>
            </div>
          ) : (
            data && (
              <div className="stack">
                <b>{data.length} centres found</b>
                {data.map((x, i) => (
                  <button
                    key={i}
                    className="card"
                    onClick={() => H(x === centre ? null : x)}
                  >
                    <div className="row">
                      <Store />
                      {x.name}
                      <ChevronRight />
                    </div>
                    {centre === x && (
                      <p>
                        {x.address}
                        <br />
                        {x.phone}
                      </p>
                    )}
                  </button>
                ))}
              </div>
            )
          ))}
        {(login || page === "Forgot password") && (
          <form
            className="stack"
            onSubmit={submit((b) =>
              login
                ? run("login", b, () => {
                    navigation.reset("/client");
                    broadcast();
                    bookings();
                  })
                : run("recover", b),
            )}
          >
            <h2>
              {login ? "Sign in to your business" : "Request account recovery"}
            </h2>
            <p>
              {login
                ? "Use the user ID and password shared with you by Eagle Speed Express."
                : "Enter your user ID to request help from Eagle Operations."}
            </p>
            User ID
            <Field
              icon={Contact}
              label="Enter your user ID"
              name="user"
              required
              autoComplete="username"
            />
            {login && (
              <>
                Password
                <Field
                  icon={LockKeyhole}
                  label="Enter your password"
                  name="password"
                  type={show ? "text" : "password"}
                  autoComplete="current-password"
                  required
                >
                  <button
                    aria-label="Toggle password"
                    type="button"
                    onClick={() => V(!show)}
                  >
                    {show ? <EyeOff /> : <Eye />}
                  </button>
                </Field>
                <button
                  type="button"
                  className="right"
                  onClick={() => go("Forgot password")}
                >
                  Forgot password?
                </button>
              </>
            )}
            <button className="primary" disabled={busy}>
              {login ? "Sign in" : "Request help"}
            </button>
            {data && "Recovery request received."}
            <button
              type="button"
              className="row center"
              onClick={() => {
                navigation.reset("/");
                go("home", false);
              }}
            >
              <Truck />
              Track a parcel without signing in
            </button>
          </form>
        )}
        {book && (
          <>
            {locationFields}
            {!account && !busy && (
              <button onClick={() => bookings()}>Retry bookings</button>
            )}
            {account && !rows.length && "No bookings found."}
            {Object.entries(groups).map(([date, list]) => (
              <section key={date}>
                <div className="row between">
                  <b>{date === day(today) ? "Today" : date}</b>
                  <small>
                    {list.length} booking{list.length !== 1 ? "s" : ""}
                  </small>
                </div>
                <div className="list card">
                  {list.map((x) => (
                    <div className="bookingRow" key={x.carrier + x.id}>
                      <button
                        className={x.status === "Delivered" ? "delivered" : ""}
                        onClick={() => track(x.id, x.carrier)}
                      >
                        <div className="row between">
                          <strong>{x.name}</strong>
                          <em>● {x.status}</em>
                        </div>
                        <b>{x.id}</b>
                        <p className="row">
                          <MapPin />
                          {x.destination}
                        </p>
                        {x.branch && (
                          <small>
                            {[x.branch, x.location, x.department]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                        )}
                        <mark>{x.type}</mark>
                        <mark>{x.service}</mark>
                        {x.deliveredAt && (
                          <div>
                            <mark className="stamp">
                              Delivered {shortDate(x.deliveredAt)}
                            </mark>
                          </div>
                        )}
                      </button>
                      {x.hasPod && (
                        <button
                          className="proofLink"
                          onClick={() => track(x.id, x.carrier, true)}
                        >
                          <BadgeCheck />
                          POD
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </>
        )}
        {page === "Request Pickup" &&
          (data?.accepted ? (
            <div className="card">Pickup accepted by Eagle Operations.</div>
          ) : (
            <form className="card stack" onSubmit={submit(pickup)}>
              {locationFields}
              Number of parcels
              <Field
                icon={PackagePlus}
                label="Parcel count"
                inputMode="numeric"
                value={count}
                onChange={(e) => C(e.target.value)}
                required
              />
              {!valid && <p>Enter at least 1 parcel using whole numbers.</p>}
              <p>We’ll use your saved pickup address.</p>
              <button disabled={!valid || busy} className="primary">
                Request Pickup
              </button>
            </form>
          ))}
        {notice}
      </main>
      {modal === "scan" && (
        <Scanner
          close={() => U("")}
          submit={(v) => {
            U("");
            book ? S(v) : track(v);
          }}
        />
      )}
      {modal === "menu" && (
        <div className="overlay" onClick={() => U("")}>
          <aside onClick={(e) => e.stopPropagation()}>
            <header className="row">
              <i>{account?.company[0]}</i>
              <div>
                {account?.company}
                <small>{account?.user}</small>
              </div>
            </header>
            {[
              [Archive, "Bookings"],
              [QrCode, "Track a shipment"],
              [PackagePlus, "Request Pickup"],
              [MapPin, "Check PIN code"],
              [Network, "Network"],
            ].map(([Icon, title]) => (
              <button
                key={title}
                disabled={!account && title === "Request Pickup"}
                className="row"
                onClick={() => {
                  I("");
                  C("");
                  if (title === "Track a shipment") {
                    go("Tracking");
                  } else go(title);
                }}
              >
                <Icon />
                {title}
                {title === "Bookings" && <small>{rows.length}</small>}
              </button>
            ))}
            <button
              className="row"
              onClick={() =>
                run("logout", {}, () => {
                  broadcast();
                  setSite("");
                  setTeam("");
                  A(null);
                  I("");
                  navigation.reset("/");
                  go("home", false);
                })
              }
            >
              <LogOut />
              Sign out<small>v1.0</small>
            </button>
            {notice}
          </aside>
        </div>
      )}
      {modal === "date" && (
        <div className="calendar">
          <div className="wrap">
            <div className="row between">
              <button aria-label="Close" onClick={() => U("")}>
                <X />
              </button>
              <button disabled={!draft?.to} onClick={() => bookings(draft)}>
                Apply
              </button>
            </div>
            Booking date
            <h2>
              {fmt(draft?.from)} – {fmt(draft?.to)}
            </h2>
            <DayPicker
              mode="range"
              selected={draft}
              onDayClick={(d) => {
                if (d > today) return;
                F(
                  !draft?.from || draft.to
                    ? { from: d }
                    : d < draft.from
                      ? { from: d, to: draft.from }
                      : { ...draft, to: d },
                );
              }}
              numberOfMonths={2}
              defaultMonth={range.from}
              endMonth={today}
              disabled={{ after: today }}
            />
          </div>
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(
  /^\/(staff|booking|driver|care)\/?$/.test(location.pathname) ? (
    <Staff api={api} Brand={Brand} Scanner={Scanner} />
  ) : ["/owner", "/owner/"].includes(location.pathname) ? (
    <Owner api={api} Brand={Brand} Scanner={Scanner} />
  ) : (
    <App />
  ),
);
