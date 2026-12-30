import { Vendors, ShipmentCosts, Pricing, Report } from "./Finance";
import { Team, Assignment } from "./Staff";
import { branches, scopeLabel, branchLabel } from "../branches";
import { carriers } from "../worker";
import { Company, Offices, Allocation, Select } from "./Directory";
import useNavigation from "./useNavigation";
import OcrQueueStatus from "./OcrQueueStatus.jsx";
import { useOcrBookingQueue } from "./ocr-queue.js";
import React, { useState, useEffect, useRef } from "react";
import {
  Menu,
  Search,
  QrCode,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  LockKeyhole,
  ChevronRight,
  ChevronDown,
  RefreshCw,
  Wallet,
  LayoutDashboard,
  ReceiptText,
  PlusCircle,
  Truck,
  UserRound,
  Building2,
  Store,
  MapPin,
  Users,
  ChartNoAxesCombined,
  Ticket,
  Settings,
  Headset,
  LogOut,
  X,
  CheckCircle2,
  Clock,
  SlidersHorizontal,
  Package,
  Archive,
  Tags,
  ScanLine,
  IndianRupee,
} from "lucide-react";
import {
  ist,
  shift,
  period,
  within,
  total,
  money,
  category,
  failed,
  resolved,
} from "./metrics";
import Booking from "./Booking";
import Journey from "./Journey";
import { statuses } from "../worker";
import "./dashboard.css";

const tabs = ["Credit", "Retail", "Manifest", "Online"];
const ranges = ["Today", "This Week", "This Month", "This Year", "Custom"];
const rules = ["DRS Pending Lock", "Undelivered Pendency Lock"];
const navItems = [
  [LayoutDashboard, "Home"],
  [ReceiptText, "Orders"],
  [PlusCircle, "New booking"],
  [Truck, "Track"],
  [UserRound, "My Profile"],
];
const menu = {
  Management: [
    [Building2, "Branches"],
    [Users, "Staff"],
    [Users, "My Clients"],
    [Tags, "Rate cards"],
    [Truck, "Co-Loaders"],
  ],
  Shipments: [
    [Package, "Pickup requests"],
    [IndianRupee, "Cash Booking Orders"],
    [Wallet, "Credit Booking Orders"],
    [Tags, "Zero-charge Shipments"],
    [Archive, "Manifests"],
    [ScanLine, "My AWB series"],
    [MapPin, "Pincode Search"],
  ],
  Reports: [
    [ChartNoAxesCombined, "Total revenue"],
    [ChartNoAxesCombined, "Cost report"],
  ],
  Support: [
    [Ticket, "Support Tickets"],
    [Settings, "Settings"],
    [Headset, "Help & Support"],
  ],
};

function OwnerDrawer({ Brand, branch, close, route, message }) {
  const dialog = useRef(null);
  React.useLayoutEffect(() => {
    const panel = dialog.current;
    panel.showModal();
    return () => panel.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label="Menu"
      className="drawer"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (
          e.target === e.currentTarget &&
          e.clientX >= e.currentTarget.getBoundingClientRect().right
        )
          close();
      }}
    >
      <header>
        <div className="row between">
          <Brand />
          <button aria-label="Close menu" onClick={close}>
            <X />
          </button>
        </div>
        <small>Owner · {branch || "All branches"}</small>
      </header>
      <div className="drawer-links">
        {Object.entries(menu).map(([group, items]) => (
          <div key={group}>
            <h3>{group}</h3>
            {items.map(([Icon, label]) => (
              <button key={label} className="row" onClick={() => route(label)}>
                <Icon aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
        ))}
      </div>
      {message && <p role="status">{message}</p>}
      <button className="row sign-out" onClick={() => route("Log out")}>
        <LogOut />
        Log out
      </button>
    </dialog>
  );
}

const tools = {
  create: "Create client",
  reset: "Reset password and enable",
  disable: "Disable client",
  update: "Record tracking event",
  pod: "Upload proof of delivery",
};
const states = ["Pending", "In progress", "Resolved"];
const action = (fn) => (e) => {
  e.preventDefault();
  fn(Object.fromEntries(new FormData(e.currentTarget)));
};
const stamp = (t) =>
  new Date(t).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
const percent = (a, b) => (b ? (100 * a) / b + "%" : "0%");
const left = (ms) =>
  [
    Math.floor(ms / 3600000),
    Math.floor(ms / 60000) % 60,
    Math.floor(ms / 1000) % 60,
  ]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
const asKind = (x) => (category(x) === "Retail" ? "Retail" : "Credit");
const matches = (q, ...values) =>
  values.some((v) => v?.toLowerCase().includes(q.trim().toLowerCase()));
function LockRows({ list, open, selected, inspect }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const time = (x) => Date.parse(x.deadline) - now;
  if (selected)
    return (
      <>
        <p>
          {list.filter((x) => time(x) > 0).length} pending ·{" "}
          {list.filter((x) => time(x) <= 0).length} overdue
        </p>
        {list.map((x) => (
          <button
            className="row line"
            key={x.carrier + x.id}
            onClick={() => inspect(x)}
          >
            <Truck />
            <div>
              {x.id}
              <small>
                {stamp(x.deadline)} · {x.destination}
              </small>
            </div>
            <em>{time(x) > 0 ? left(time(x)) : "Overdue"}</em>
            <ChevronRight />
          </button>
        ))}
      </>
    );
  return rules.map((rule) => {
    const items = list.filter((x) => x.rule === rule),
      ms = Math.min(...items.map(time));
    return (
      <button className="row line" key={rule} onClick={() => open(rule)}>
        <i>{items.length}</i>
        <div>
          {rule}
          <small className="row">
            <Clock />
            {!items.length ? "No pending AWBs" : ms > 0 ? left(ms) : "Overdue"}
          </small>
        </div>
        <ChevronRight />
      </button>
    );
  });
}
function Revenue({ rows, today, range }) {
  const first = today.slice(0, 8) + "01",
    prev = shift(first, -1);
  const points = Array.from({ length: +today.slice(-2) }, (_, i) =>
    total(rows.filter((x) => x.date === shift(first, i))),
  );
  const max = Math.max(...points, 1);
  const coords = points.map((v, i) => [
    (i * 300) / Math.max(points.length - 1, 1),
    115 - (110 * v) / max,
  ]);
  return (
    <>
      <div className="two">
        {[
          [Package, "Total shipments", range.length],
          [
            Wallet,
            "Avg. per priced shipment",
            money(
              total(range) /
                (range.filter(
                  (x) => x.paise != null && x.status !== "Cancelled",
                ).length || 1),
            ),
          ],
          [
            CalendarDays,
            "This month",
            money(total(within(rows, first, today))),
          ],
          [
            CalendarDays,
            "Previous month",
            money(total(within(rows, prev.slice(0, 8) + "01", prev))),
          ],
        ].map(([Icon, title, value]) => (
          <div className="tile" key={title}>
            <small className="row">
              <Icon />
              {title}
            </small>
            <h2>{value}</h2>
          </div>
        ))}
      </div>
      <section className="tile">
        <b>Revenue trend</b>
        <small>Month to date · Excluding GST</small>
        <svg
          viewBox="0 0 310 145"
          width="100%"
          role="img"
          aria-label="Daily recorded revenue this month"
        >
          {[5, 60, 115].map((y) => (
            <path key={y} d={"M5 " + y + "h300"} stroke="#dae2ed" />
          ))}
          <polyline
            points={coords.map(([x, y]) => [x + 5, y].join(",")).join(" ")}
            fill="none"
            stroke="#153567"
            strokeWidth="2"
          />
          {coords.map(([x, y], i) => (
            <g key={i}>
              <circle cx={x + 5} cy={y} r="2" fill="#153567">
                <title>
                  {i + 1} · {money(points[i])}
                </title>
              </circle>
              {i % 7 === 0 && (
                <text x={x + 5} y="134" textAnchor="middle" fontSize="10">
                  {i + 1}
                </text>
              )}
            </g>
          ))}
        </svg>
        <small>Peak {money(Math.max(...points))}</small>
      </section>
    </>
  );
}
export default function Dashboard({ api, initial, Scanner, Tools, Brand }) {
  const [data, setData] = useState(initial),
    [page, setPage] = useState("Home"),
    [sheet, setSheet] = useState(""),
    [range, setRange] = useState("Today"),
    [custom, setCustom] = useState([ist(), ist()]),
    [tab, setTab] = useState("Credit"),
    [filter, setFilter] = useState("All"),
    [client, setClient] = useState(""),
    [query, setQuery] = useState(""),
    [term, setTerm] = useState(""),
    [expanded, setExpanded] = useState(true),
    [last, setLast] = useState(false),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [target, setTarget] = useState(null),
    [info, setInfo] = useState(null),
    [tracking, setTracking] = useState(null),
    [scan, setScan] = useState(false),
    [pin, setPin] = useState(null),
    [theme, setTheme] = useState(
      localStorage.getItem("owner-theme") || "Light",
    ),
    [limit, setLimit] = useState(30),
    [tick, tickDate] = useState(ist());
  const { profile, clients, pickups, tickets, sites, teams } = data;
  const ocrQueue = useOcrBookingQueue("owner", call, () => {
    setMessage("Queued bookings synced.");
    void refresh();
  });
  const [branch, setBranch] = useState(""),
    [account, setAccount] = useState(""),
    [site, setSite] = useState(""),
    [department, setDepartment] = useState(""),
    [courier, setCourier] = useState("");
  const locations = sites.filter(
    (x) => x.account === account && (!branch || x.branch === branch),
  );
  const departments = teams
    .filter((x) => x.site === +site)
    .map((x) => x.department);
  const orders = data.orders.filter(
    (x) =>
      (!branch || branchLabel(x) === branch) &&
      (!account || account === x.owner) &&
      (!site || +site === x.site) &&
      (!department || x.department === department) &&
      (!courier || x.carrier === courier),
  );
  function pickBranch(value) {
    setBranch(value);
    setAccount("");
    setSite("");
    setDepartment("");
    setClient("");
    setLimit(30);
  }
  const scopes = (
    <details className="tile scopeFilters">
      <summary>
        {[
          branch || "All branches",
          clients.find((x) => x.user === account)?.company,
          locations.find((x) => x.site === +site)?.location,
          department,
          courier,
        ]
          .filter(Boolean)
          .join(" · ")}{" "}
        · Filters
      </summary>
      <div className="stack">
        <Select
          label="Eagle branch"
          empty="All branches"
          value={branch}
          onChange={pickBranch}
          items={[...branches, "Unassigned"]}
        />
        <Select
          label="Courier"
          empty="All couriers"
          value={courier}
          onChange={setCourier}
          items={carriers}
        />
        <Select
          label="Company"
          empty="All companies"
          value={account}
          onChange={(value) => {
            setAccount(value);
            setClient("");
            setSite("");
            setDepartment("");
          }}
          items={clients.map((c) => ({
            site: c.user,
            location: c.company + " · " + c.user,
          }))}
        />
        {account && (
          <Select
            label="Location"
            empty="All locations"
            value={site}
            onChange={(x) => {
              setSite(x);
              setDepartment("");
            }}
            items={locations}
          />
        )}
        {!!departments.length && (
          <Select
            label="Department"
            empty="All departments"
            value={department}
            onChange={setDepartment}
            items={departments}
          />
        )}
        <button
          type="button"
          onClick={() => {
            pickBranch("");
            setCourier("");
          }}
        >
          Clear filters
        </button>
      </div>
    </details>
  );

  const today = tick,
    home = page === "Home",
    order = page === "Orders",
    revenue = page === "Total revenue",
    booking = page.endsWith(" Booking");
  const key = useRef(0);
  const trackRequest = useRef(0);
  const navigation = useNavigation(
    {
      page,
      tracking,
      query,
      tab,
      filter,
      client,
      target,
      info,
      limit,
      menuOpen: sheet === "Menu",
    },
    (screen) => {
      go(screen.page, false);
      if (screen.menuOpen) setSheet("Menu");
      setTracking(screen.tracking);
      setQuery(screen.query);
      setTab(screen.tab);
      setFilter(screen.filter);
      setClient(screen.client);
      const latest =
        screen.page === "Order details"
          ? orders.find(
              (row) =>
                row.id === screen.target?.id &&
                row.carrier === screen.target?.carrier,
            )
          : null;
      setTarget(latest || screen.target);
      setInfo(
        latest && screen.info?.ref === screen.target
          ? { ...screen.info, ref: latest }
          : screen.info,
      );
      setLimit(screen.limit);
      setScan(false);
    },
  );
  const back = () => navigation.back(() => go("Home", false));
  function go(p, push = true) {
    // A drawer destination takes the history entry reserved when the menu opened.
    if (push && p !== page && sheet !== "Menu") navigation.push();
    trackRequest.current++;

    setPage(p);
    setSheet("");
    setMessage("");
    setQuery("");
    setTerm("");
    setTracking(null);
    setLimit(30);
    window.scrollTo(0, 0);
  }
  function open(p) {
    if (p === "Menu") navigation.push();
    setMessage("");
    setTerm("");
    setSheet(p);
  }
  function route(p) {
    if (p === "Log out") {
      return api("admin", { op: "logout" })
        .then(() => {
          if (window.BroadcastChannel) {
            const ch = new BroadcastChannel("eagle-owner");
            ch.postMessage("logout");
            ch.close();
          }
          location.reload();
        })
        .catch(() => setMessage("Sign out failed. Please try again."));
    }
    if (p === "New booking") return open(p);
    if (p === "Orders") return view("Credit");
    if (p === "Cash Booking Orders") return view("Retail");
    if (p === "Credit Booking Orders") return view("Credit");
    if (p === "Manifests") return view("Manifest");
    go(p);
  }
  function view(t) {
    setTab(t);
    setFilter(t === "Online" ? "All sources" : "All");
    setClient("");
    go("Orders");
  }
  async function call(b) {
    try {
      return await api("admin", b);
    } catch (e) {
      if (e === 401) location.reload();
      throw e;
    }
  }
  function fail(e) {
    setMessage(
      {
        400: "Check the required fields and try again.",
        404: "Record not found.",
        409: "Duplicate entry or outdated rate. Check the details and refresh.",
        413: "Choose a smaller photo.",
      }[e] || "Could not complete the request. Refresh and try again.",
    );
  }
  async function refresh(version) {
    const n = ++key.current;
    try {
      const r = await call({ op: "dashboard", version });
      if (r.unchanged) return true;
      if (n === key.current) setData(r);
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }
  useEffect(() => {
    const t = setInterval(() => {
      tickDate(ist());
      if (!document.hidden && home) refresh(data.version);
    }, 60000);
    return () => clearInterval(t);
  }, [home, data.version]);
  async function save(b, dest) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await call(b);
      const ok = await refresh();
      if (dest) {
        if (b.op === "book") {
          pickBranch(b.branch);
          setCourier("");
          setRange("Custom");
          setCustom([b.date, b.date]);
          if (b.date === today) setRange("Today");
        }
        navigation.reset();
        go(dest, false);
      } else setSheet("");
      setMessage(
        ok ? "Saved successfully." : "Saved. Refresh to see updated records.",
      );
      return true;
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  async function read(x) {
    try {
      return await call({ op: "details", carrier: x.carrier, id: x.id });
    } catch (e) {
      fail(e);
    }
  }
  async function inspect(x) {
    setTarget(x);
    setInfo(null);
    go("Order details");
    const detail = await read(x);
    if (detail) setInfo({ ...detail, ref: x });
  }
  async function track(id, carrier) {
    const request = ++trackRequest.current;
    if (!id.trim()) return setMessage("Enter an AWB number.");
    setBusy(true);
    setMessage("");
    try {
      const r = await api("track", { id: id.trim(), carrier });
      if (request !== trackRequest.current) return;
      if (r.missing) setMessage("Tracking number not found.");
      else {
        if (r.events) navigation.push();
        setTracking({ ...r, id: id.trim() });
        window.scrollTo(0, 0);
      }
    } catch {
      if (request === trackRequest.current)
        setMessage("Tracking temporarily unavailable.");
    } finally {
      setBusy(false);
    }
  }
  const { from, to, prev, end } = period(range, today, custom);
  const rows = within(orders, from, to),
    amount = total(rows),
    old = total(within(orders, prev, end)),
    diff = amount - old;
  const pending = orders.filter((x) => x.rule && !resolved(x));
  const groups = [
    rows.filter((x) => x.status === "Delivered"),
    rows.filter(failed),
    rows.filter((x) => !failed(x) && x.status !== "Delivered"),
  ];
  const filtered = rows.filter(
    (x) =>
      category(x) === tab &&
      (!client || x.owner === client) &&
      (["All", "All sources"].includes(filter) ||
        x.status === filter ||
        x.source === filter) &&
      matches(query, x.id, x.name, x.manifest),
  );
  const manifests = Object.entries(
    Object.groupBy(
      orders.filter((x) => x.manifest && matches(query, x.manifest)),
      (x) => x.manifest,
    ),
  );
  const moneyCard = (
    <section className="cash">
      <div className="row between">
        <small>Revenue · excl. GST · {range}</small>
        {home && (
          <button onClick={() => go("Total revenue")}>View details ›</button>
        )}
      </div>
      <h1>{money(amount)}</h1>
      <div className="delta">
        {old > 0 && (
          <b className={diff < 0 ? "negative" : ""}>
            {diff < 0 ? "↘" : "↗"} {((diff / old) * 100).toFixed(1)}%
          </b>
        )}{" "}
        {money(diff)} vs {range === "Today" ? "yesterday" : "previous period"}
      </div>
      {rows.some((x) => x.paise == null) && (
        <small>
          {rows.filter((x) => x.paise == null).length} missing charges excluded
        </small>
      )}
      <div className="two">
        {["Retail", "Credit"].map((t, i) => {
          const items = rows.filter((x) => asKind(x) === t);
          return (
            <button
              key={t}
              onClick={() =>
                i && items.some((x) => x.kind === "Online")
                  ? go("Account orders")
                  : view(t)
              }
            >
              <span className="row">
                <u />
                {i ? "Account" : "Cash"} bookings
                <ChevronRight />
              </span>
              <h2>{items.length.toLocaleString("en-IN")}</h2>
              {money(total(items))}
              <div className="meter">
                <div style={{ width: percent(total(items), amount) }} />
              </div>
            </button>
          );
        })}
      </div>
      <button className="row line" onClick={() => go("My Profile")}>
        <Wallet />
        Company wallet<strong>{money(profile.wallet)}</strong>
      </button>
    </section>
  );
  function cards(items, cap = limit) {
    return items.length ? (
      items.slice(0, cap).map((x) => (
        <button
          key={x.carrier + x.id}
          className="tile shipment"
          onClick={() => inspect(x)}
        >
          <div className="row between">
            <b>{x.id}</b>
            <em className={x.status === "Delivered" ? "green" : ""}>
              {x.status}
            </em>
          </div>
          <div className="row between">
            <div>
              {x.origin || x.branch || "—"}
              <small>{x.sender || x.company}</small>
            </div>
            <ArrowRight />
            <div>
              {x.destination}
              <small>{x.name}</small>
            </div>
          </div>
          <div className="row between">
            <small>
              {x.created ? stamp(x.created) : x.date}
              {x.grams ? " · " + x.grams + " g" : ""}
            </small>
            {money(x.paise)}
          </div>
          <small>
            {[
              branchLabel(x),
              scopeLabel(x),
              category(x),
              x.type,
              x.mode,
              x.service,
              x.carrier,
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </button>
      ))
    ) : (
      <p className="tile">No matching shipments.</p>
    );
  }
  function search(label, run) {
    return (
      <form className="row find" onSubmit={action(() => run(query))}>
        <Search />
        <input
          placeholder={label}
          aria-label={label}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(30);
          }}
        />
        <button
          type="button"
          aria-label="Scan AWB"
          onClick={() => setScan(true)}
        >
          <QrCode />
        </button>
      </form>
    );
  }
  function choice(label, fn, active = false, Icon) {
    return (
      <button type="button" key={label} className="row line" onClick={fn}>
        {Icon && <Icon />}
        {label}
        {active && <CheckCircle2 />}
      </button>
    );
  }
  const dateButton = (
    <button className="row filter" onClick={() => open("Select date")}>
      <CalendarDays />
      {range}
      <ChevronDown />
    </button>
  );
  const list = order
    ? filtered
    : page === "Account orders"
      ? rows.filter((x) => asKind(x) === "Credit")
      : page === "Zero-charge Shipments"
        ? rows.filter((x) => x.paise === 0)
        : orders.filter((x) => matches(query, x.id, x.carrier));
  if (tracking?.events)
    return <Journey shipment={tracking} back={back} api={api} />;
  const isDark =
    theme === "Dark" ||
    (theme === "System default" &&
      matchMedia("(prefers-color-scheme: dark)").matches);
  return (
    <div className={"desk " + (isDark ? "night" : "")}>
      <header>
        <div className="wrap">
          <div className="row heading">
            <button
              aria-label={home ? "Menu" : "Back"}
              aria-haspopup={home ? "dialog" : undefined}
              aria-expanded={home ? sheet === "Menu" : undefined}
              onClick={() => (home ? open("Menu") : back())}
            >
              {home ? <Menu /> : <ArrowLeft />}
            </button>
            <div>
              {home ? (
                <>
                  <button
                    type="button"
                    className="branchBtn"
                    onClick={() => open("Select branch")}
                  >
                    {branch || "All branches"}
                    <ChevronDown size={18} />
                  </button>
                  <small>Eagle Speed Express</small>
                </>
              ) : (
                tools[page] || page
              )}
            </div>
            {home && dateButton}
          </div>
          {home && search("Track an AWB number", track)}
        </div>
      </header>
      <main className="wrap stack">
        <OcrQueueStatus queue={ocrQueue} />
        {message && !sheet && (
          <div className="notice" role="status">
            {message}
          </div>
        )}
        {(home ||
          order ||
          revenue ||
          page === "Cost report" ||
          [
            "All orders",
            "Account orders",
            "Zero-charge Shipments",
            "My AWB series",
          ].includes(page)) &&
          scopes}
        {page === "Rate cards" && (
          <Pricing data={data} save={save} busy={busy} />
        )}
        {page === "Co-Loaders" && (
          <Vendors data={data} save={save} busy={busy} />
        )}
        {page === "Cost report" && (
          <>
            {dateButton}
            <Report data={data} rows={rows} from={from} to={to} />
          </>
        )}
        {page === "Staff" && <Team data={data} save={save} busy={busy} />}
        {page === "Branches" && (
          <>
            {dateButton}
            <Offices
              data={data}
              rows={within(data.orders, from, to)}
              save={save}
              busy={busy}
              range={range}
            />
          </>
        )}
        {tracking?.choices && (
          <section className="tile">
            Choose your courier
            {tracking.choices.map((c) =>
              choice(c, () => track(tracking.id, c)),
            )}
          </section>
        )}
        {home && (
          <div className="locks">
            <div className="row">
              <button
                className="row"
                onClick={() => setExpanded(!expanded)}
                aria-expanded={expanded}
              >
                <LockKeyhole />
                <div>
                  Locks <span>LIVE</span>
                  <small>{pending.length} pending AWBs · 2 rules</small>
                </div>
              </button>
              <button
                aria-label="Refresh"
                onClick={async () => {
                  if (await refresh()) setMessage("Updated.");
                }}
              >
                <RefreshCw />
              </button>
              <button
                aria-label="Toggle locks"
                onClick={() => setExpanded(!expanded)}
              >
                <ChevronDown
                  style={{ transform: expanded ? "rotate(180deg)" : "" }}
                />
              </button>
            </div>
            {expanded && <LockRows list={pending} open={open} />}
          </div>
        )}
        {(revenue ||
          ["All orders", "Account orders", "Zero-charge Shipments"].includes(
            page,
          )) &&
          dateButton}
        {(home || revenue) && moneyCard}
        {revenue && <Revenue rows={orders} today={today} range={rows} />}
        {home && (
          <>
            <section className="tile totals">
              <small>Total shipments · {range}</small>
              <h1>{rows.length.toLocaleString("en-IN")}</h1>
              <div className="meter">
                {groups.map((g, i) => (
                  <div
                    key={i}
                    style={{ width: percent(g.length, rows.length) }}
                  />
                ))}
              </div>
              <div className="row between">
                {groups.map((g, i) => (
                  <div key={i}>
                    <small>
                      <u />
                      {["Delivered", "Undelivered", "In process"][i]}
                    </small>
                    <b>{g.length.toLocaleString("en-IN")}</b>
                  </div>
                ))}
              </div>
            </section>
            <div className="toggle">
              {["Bookings", "Last mile"].map((t, i) => (
                <button
                  key={t}
                  className={!!i === last ? "active" : ""}
                  onClick={() => setLast(!!i)}
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="row between">
              <b>
                {last ? "Delivery activity" : "Recent orders"} · {range}
              </b>
              <button onClick={() => go("All orders")}>View all</button>
            </div>
            {cards(
              last
                ? rows.filter(
                    (x) =>
                      failed(x) ||
                      ["Delivered", "Out for delivery"].includes(x.status),
                  )
                : rows,
              5,
            )}
          </>
        )}
        {(order || page === "My AWB series") &&
          search("AWB, receiver name or manifest ID", setQuery)}
        {order && (
          <>
            <div className="tabs">
              {tabs.map((t) => (
                <button
                  className={tab === t ? "active" : ""}
                  key={t}
                  onClick={() => view(t)}
                >
                  {t}
                </button>
              ))}
            </div>
            {tab !== "Manifest" ? (
              <>
                <div className="two">
                  {dateButton}
                  <button
                    className="row filter"
                    onClick={() =>
                      open(tab === "Online" ? "Select source" : "Select status")
                    }
                  >
                    <SlidersHorizontal />
                    {filter}
                    <ChevronDown />
                  </button>
                </div>
                {tab === "Credit" && !account && (
                  <button
                    className="row filter"
                    onClick={() => open("Select client")}
                  >
                    <Building2 />
                    {clients.find((x) => x.user === client)?.company ||
                      "All clients"}
                    <ChevronDown />
                  </button>
                )}
              </>
            ) : (
              <>
                <small>{manifests.length} manifests</small>
                {manifests.slice(0, limit).map(([id, items]) => (
                  <button
                    className="tile"
                    key={id}
                    onClick={() => {
                      setTarget({ manifest: id });
                      open("Manifest");
                    }}
                  >
                    <b>{id}</b>
                    <p>
                      {items.length} shipments ·{" "}
                      {items.reduce((a, x) => a + x.grams, 0)} g
                    </p>
                    <small>{items[0].date}</small>
                  </button>
                ))}
                {manifests.length > limit && (
                  <button onClick={() => setLimit(limit + 30)}>
                    More manifests
                  </button>
                )}
              </>
            )}
          </>
        )}
        {((order && tab !== "Manifest") ||
          [
            "My AWB series",
            "Zero-charge Shipments",
            "All orders",
            "Account orders",
          ].includes(page)) && (
          <>
            <small style={{ textAlign: "center" }}>
              {(page === "All orders" ? rows : list).length} orders
            </small>
            {cards(page === "All orders" ? rows : list)}
            {(page === "All orders" ? rows : list).length > limit && (
              <button onClick={() => setLimit(limit + 30)}>Show more</button>
            )}
          </>
        )}
        {page === "Track" && (
          <form className="stack tile" onSubmit={action(() => track(query))}>
            <div className="row find">
              <Search />
              <input
                placeholder="Enter or scan the AWB number"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <button type="button" onClick={() => setScan(true)}>
                <QrCode />
              </button>
            </div>
            <button disabled={busy} className="primary">
              Track
            </button>
          </form>
        )}
        {booking && (
          <Booking
            kind={page.split(" ")[0]}
            clients={clients}
            directory={data}
            branch={branches.includes(branch) ? branch : ""}
            account={account}
            selectedSite={site}
            selectedTeam={department}
            courier={courier}
            call={call}
            profile={profile}
            orders={data.orders}
            save={(b) => save(b, "Home")}
            queue={ocrQueue}
            queueScope="owner"
            onQueued={() => {
              navigation.reset();
              go("Home", false);
              setMessage("Booking queued on this device.");
            }}
            read={read}
            Scanner={Scanner}
            busy={busy}
            back={back}
          />
        )}
        {page === "My Clients" && (
          <>
            <button
              className="primary"
              onClick={() => {
                setTarget(null);
                go("create");
              }}
            >
              + Create client
            </button>
            <input
              placeholder="Search client or contact"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {clients
              .filter((c) =>
                matches(
                  query,
                  c.company,
                  c.user,
                  ...sites
                    .filter((x) => x.account === c.user)
                    .map((x) => x.location),
                ),
              )
              .map((c) => (
                <Company
                  key={c.user}
                  c={c}
                  data={data}
                  save={save}
                  busy={busy}
                  manage={(t, owner) => {
                    setTarget({ owner });
                    go(t);
                  }}
                />
              ))}
          </>
        )}
        {page === "Pickup requests" &&
          (pickups.length ? (
            pickups.map((x, i) => (
              <div key={i} className="tile">
                <b>
                  {x.user} · {x.count} parcels
                </b>
                <small>
                  {[x.branch, scopeLabel(x)].filter(Boolean).join(" · ")}
                </small>
                <p>{x.address}</p>
                {stamp(x.created * 1000)}
              </div>
            ))
          ) : (
            <p>No pickup requests.</p>
          ))}
        {tools[page] && (
          <Tools
            key={page}
            embedded
            api={api}
            initial={page}
            target={target}
            afterSave={refresh}
            Brand={Brand}
          />
        )}
        {page === "Order details" && target && (
          <>
            <section className="tile stack">
              <b>
                {target.carrier} · {target.id}
              </b>
              <p>
                {target.status} · {target.date}
              </p>
              {target.name} · {target.destination}
              {target.branch && (
                <ShipmentCosts
                  target={target}
                  data={data}
                  save={save}
                  busy={busy}
                />
              )}
              <Assignment target={target} data={data} save={save} busy={busy} />
              <Allocation target={target} data={data} busy={busy} save={save} />
              <button
                className="primary"
                onClick={() => track(target.id, target.carrier)}
              >
                Track shipment
              </button>
              <button onClick={() => go("update")}>
                Record tracking event
              </button>
              {target.status === "Delivered" && target.owner !== "@retail" && (
                <button onClick={() => go("pod")}>
                  Upload proof of delivery
                </button>
              )}
            </section>
            <form
              className="tile stack"
              onSubmit={action((b) =>
                save(
                  {
                    op: "billing",
                    carrier: target.carrier,
                    id: target.id,
                    paise: Math.round(b.amount * 100),
                  },
                  "Home",
                ),
              )}
            >
              <label>
                Charge excluding GST (₹)
                <input
                  type="number"
                  step=".01"
                  min="0"
                  required
                  name="amount"
                  defaultValue={target.paise == null ? "" : target.paise / 100}
                />
              </label>
              <button disabled={busy}>Save charge</button>
            </form>
            {!resolved(target) && (
              <form
                className="tile stack"
                onSubmit={action((b) => {
                  if (b.rule && !b.until)
                    return setMessage("Enter a deadline.");
                  save(
                    {
                      op: "followup",
                      carrier: target.carrier,
                      id: target.id,
                      rule: b.rule,
                      deadline: b.rule
                        ? new Date(b.until + ":00+05:30").toISOString()
                        : null,
                    },
                    "Home",
                  );
                })}
              >
                <label>
                  Follow-up rule
                  <select name="rule" defaultValue={target.rule || ""}>
                    <option value="">None</option>
                    {rules.map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Deadline (IST)
                  <input
                    name="until"
                    type="datetime-local"
                    defaultValue={
                      target.deadline
                        ? new Date(Date.parse(target.deadline) + 19800000)
                            .toISOString()
                            .slice(0, 16)
                        : ""
                    }
                  />
                </label>
                <button disabled={busy}>Save follow-up</button>
              </form>
            )}
            {info?.ref === target && (
              <section className="tile">
                {Object.entries(info)
                  .filter(
                    ([k, v]) =>
                      v != null &&
                      v !== "" &&
                      !["image", "ref", "until", "rule", "deadline"].includes(
                        k,
                      ),
                  )
                  .map(([k, v]) => (
                    <div className="row between pair" key={k}>
                      <span>{k}</span>
                      <b>{k === "value" ? money(v) : String(v)}</b>
                    </div>
                  ))}
                {info.image && (
                  <img width="100%" src={info.image} alt="Shipment" />
                )}
              </section>
            )}
          </>
        )}
        {page === "My Profile" && (
          <form
            className="tile stack"
            onSubmit={action((b) =>
              save(
                {
                  ...b,
                  wallet: b.wallet === "" ? null : Math.round(b.wallet * 100),
                  op: "profile",
                },
                "Home",
              ),
            )}
          >
            <Brand />
            <label>
              Branch
              <input
                name="branch"
                required
                defaultValue={
                  profile.branch || "MUMBAI-KANDIVALI (E)-THAKUR COMPLEX"
                }
              />
            </label>
            <label>
              City
              <input
                name="city"
                required
                defaultValue={profile.city || "Mumbai"}
              />
            </label>
            <label>
              Pincode
              <input
                name="pin"
                pattern="[1-9][0-9]{5}"
                required
                defaultValue={profile.pin || "400101"}
              />
            </label>
            <label>
              Wallet balance (₹) · manual
              <input
                type="number"
                step=".01"
                name="wallet"
                defaultValue={
                  profile.wallet == null ? "" : profile.wallet / 100
                }
              />
            </label>
            <button disabled={busy} className="primary">
              Save profile
            </button>
            {choice("Settings", () => go("Settings"), false, Settings)}
            {choice("Log out", () => route("Log out"), false, LogOut)}
          </form>
        )}
        {page === "Support Tickets" && (
          <>
            <button className="primary" onClick={() => open("Generate ticket")}>
              + Generate Ticket
            </button>
            <div className="row between">
              {states.map((s) => (
                <div key={s} className="tile">
                  <small>{s}</small>
                  <b>{tickets.filter((t) => t.state === s).length}</b>
                </div>
              ))}
            </div>
            {tickets.slice(0, limit).map((t) => (
              <div key={t.number} className="tile">
                <b>#{t.number} · Owner</b>
                <p>{t.message}</p>
                <small>{stamp(t.created)}</small>
                <select
                  aria-label="Ticket status"
                  value={t.state}
                  disabled={busy}
                  onChange={(e) =>
                    save({
                      op: "ticket",
                      number: t.number,
                      state: e.target.value,
                    })
                  }
                >
                  {states.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </div>
            ))}
            {tickets.length > limit && (
              <button onClick={() => setLimit(limit + 30)}>Show more</button>
            )}
          </>
        )}
        {page === "Settings" && (
          <section className="tile">
            <b>Theme</b>
            {["Light", "Dark", "System default"].map((t) =>
              choice(
                t,
                () => {
                  setTheme(t);
                  localStorage.setItem("owner-theme", t);
                },
                theme === t,
              ),
            )}
            {choice(
              "Help & Support",
              () => go("Help & Support"),
              false,
              Headset,
            )}
            {choice("Log out", () => route("Log out"), false, LogOut)}
          </section>
        )}
        {page === "Help & Support" && (
          <section className="tile">
            <h2>We are here to help!</h2>
            {choice(
              "Support Tickets",
              () => go("Support Tickets"),
              false,
              Ticket,
            )}
            {[
              [
                "How do I track a shipment?",
                "Enter or scan the AWB on Home or Track.",
              ],
              [
                "How do I update an order?",
                "Open Orders, select a parcel and record a tracking event. For cancellations choose Cancelled.",
              ],
              [
                "How are charges calculated?",
                "Record the charge excluding GST. Retail counts as cash. Credit and online shipments count as account bookings. Cancelled charges are excluded.",
              ],
              [
                "How do locks work?",
                "Add a follow-up rule and deadline under Additional details during booking. The timer flags overdue shipments until delivery, return or cancellation. It does not block bookings.",
              ],
            ].map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </section>
        )}
        {page === "Pincode Search" && (
          <form
            className="tile stack"
            onSubmit={action(async (b) => {
              setPin(null);
              setMessage("");
              try {
                setPin(await api("pin", b));
              } catch {
                setMessage("PIN coverage service unavailable.");
              }
            })}
          >
            <input
              required
              pattern="[1-9][0-9]{5}"
              name="to"
              placeholder="Deliver to PIN code"
            />
            <input
              pattern="[1-9][0-9]{5}"
              name="from"
              placeholder="Sending from (optional)"
            />
            <button className="primary">Check</button>
            {pin && (
              <p>
                {pin.covered ? "Delivery available" : "Delivery unavailable"}{" "}
                {pin.estimate}
              </p>
            )}
          </form>
        )}
      </main>
      {!booking && (
        <nav>
          {navItems.map(([Icon, p]) => (
            <button
              key={p}
              className={page === p ? "selected" : ""}
              onClick={() => route(p)}
            >
              <Icon />
              {p}
            </button>
          ))}
        </nav>
      )}
      {sheet === "Menu" ? (
        <OwnerDrawer
          Brand={Brand}
          branch={branch}
          close={back}
          route={route}
          message={message}
        />
      ) : (
        sheet && (
          <div className="shade" onClick={() => setSheet("")}>
            <section
              role="dialog"
              aria-label={sheet}
              className="bottom"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="row between">
                <h2>{sheet}</h2>
                <button aria-label="Close" onClick={() => setSheet("")}>
                  <X />
                </button>
              </div>
              {sheet === "Select date" &&
                ranges.map((r) =>
                  choice(
                    r,
                    () => {
                      if (r === "Custom") open("Custom");
                      else {
                        setRange(r);
                        setSheet("");
                      }
                    },
                    r === range,
                  ),
                )}
              {sheet === "Custom" && (
                <form
                  className="stack"
                  onSubmit={action((b) => {
                    if (b.from > b.to)
                      return setMessage(
                        "Start must be before or equal to end.",
                      );
                    setCustom([b.from, b.to]);
                    setRange("Custom");
                    setSheet("");
                    setMessage("");
                  })}
                >
                  {["from", "to"].map((k, i) => (
                    <label key={k}>
                      {i ? "To" : "From"}
                      <input
                        name={k}
                        type="date"
                        required
                        min="1900-01-01"
                        max={today}
                        defaultValue={custom[i]}
                      />
                    </label>
                  ))}
                  <button className="primary">Apply</button>
                </form>
              )}
              {sheet === "New booking" &&
                ["Credit", "Retail", "Online"].map((k, i) => (
                  <button
                    key={k}
                    className="row line option"
                    onClick={() => go(k + " Booking")}
                  >
                    {i === 1 ? <Store /> : <Wallet />}
                    <div>
                      {k} Booking
                      <small>
                        {
                          [
                            "For account-based clients",
                            "For walk-in/cash customers",
                            "Record an online order",
                          ][i]
                        }
                      </small>
                    </div>
                    <ChevronRight />
                  </button>
                ))}
              {["Select source", "Select status"].includes(sheet) &&
                (sheet === "Select source"
                  ? ["All sources", "OCR", "Website", "API | Client"]
                  : ["All", ...statuses]
                ).map((s) =>
                  choice(
                    s,
                    () => {
                      setFilter(s);
                      setSheet("");
                    },
                    s === filter,
                  ),
                )}
              {sheet === "Select branch" &&
                ["", ...branches, "Unassigned"].map((t) =>
                  choice(
                    t || "All branches",
                    () => {
                      pickBranch(t);
                      setSheet("");
                    },
                    branch === t,
                  ),
                )}
              {sheet === "Select client" && (
                <>
                  <input
                    placeholder="Search client or contact"
                    onChange={(e) => setTerm(e.target.value)}
                  />
                  {choice(
                    "All clients",
                    () => {
                      setClient("");
                      setSheet("");
                    },
                    !client,
                  )}
                  {clients
                    .filter((c) => matches(term, c.company, c.user))
                    .map((c) => (
                      <button
                        className="line row"
                        key={c.user}
                        onClick={() => {
                          setClient(c.user);
                          setSheet("");
                        }}
                      >
                        <div>
                          {c.company}
                          <small>{c.user}</small>
                        </div>
                        {client === c.user && <CheckCircle2 />}
                      </button>
                    ))}
                </>
              )}
              {rules.includes(sheet) && (
                <LockRows
                  selected
                  list={pending.filter((x) => x.rule === sheet)}
                  inspect={inspect}
                />
              )}
              {sheet === "Manifest" &&
                cards(
                  orders.filter((x) => x.manifest === target.manifest),
                  Infinity,
                )}
              {sheet === "Generate ticket" && (
                <form
                  className="stack"
                  onSubmit={action((b) => save({ ...b, op: "ticket" }))}
                >
                  <p>Saved in the owner support queue.</p>
                  <textarea
                    name="message"
                    required
                    maxLength={1000}
                    placeholder="Describe the issue"
                  />
                  <button className="primary" disabled={busy}>
                    Save ticket
                  </button>
                </form>
              )}
              {message && <p role="status">{message}</p>}
            </section>
          </div>
        )
      )}
      {scan && (
        <Scanner
          close={() => setScan(false)}
          submit={(id) => {
            setQuery(id);
            setScan(false);
            if (!order && page !== "My AWB series") track(id);
          }}
        />
      )}
    </div>
  );
}
