import React, { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Check,
  Copy,
  Route,
  Package,
  Truck,
  Contact,
} from "lucide-react";
import "./journey.css";

const format = (v, options) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    ...options,
  }).format(new Date(v));
export const shortDate = (v) => format(v, { day: "numeric", month: "short" });
const date = (v) =>
  format(v, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const clock = (v) =>
  format(v, { hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase();
const stages = ["Booked", "In transit", "Out for delivery", "Delivered"];
const descriptions = {
  Booked: "Order confirmed",
  "Ready for dispatch": "Order is ready for dispatch",
  Dispatched: "Shipment has been dispatched",
  "In transit": "Shipment is in transit",
  "Out for delivery": "Shipment is out for delivery",
  Delivered: "Order has been delivered",
  Undelivered: "Delivery was unsuccessful",
  RTO: "Return to origin",
  Cancelled: "Shipment cancelled",
  Exception: "A shipment exception was reported",
};
function Panel({ icon: Icon, title, items }) {
  return (
    <section className="card">
      <b className="row">
        <Icon />
        {title}
      </b>
      {items.map(
        ([label, value]) =>
          value && (
            <div className="row between pair" key={label}>
              <span>{label}</span>
              <strong>{value}</strong>
            </div>
          ),
      )}
    </section>
  );
}
export default function Journey({
  shipment,
  booking,
  company,
  back,
  api,
  openProof,
}) {
  const { events, status, id, carrier, dispatched, saved } = shipment;
  const [proof, setProof] = useState(openProof),
    [photo, setPhoto] = useState(""),
    [error, setError] = useState(""),
    [copy, setCopy] = useState("");
  const [zoom, Z] = useState(false);
  const latest = events[0],
    delivered = status === "Delivered";
  const step =
    status === "Exception"
      ? Math.max(0, ...events.map((e) => stages.indexOf(e.status)))
      : status === "Dispatched"
        ? 1
        : Math.max(0, stages.indexOf(status));
  const groups = Object.groupBy(events, (e) => date(e.time));
  async function load() {
    setError("");
    try {
      const r = await api("pod", { id, carrier });
      setPhoto(r.image);
    } catch (e) {
      setError(
        e === 401
          ? "Sign in again to view proof of delivery."
          : "Proof of delivery is unavailable.",
      );
    }
  }
  React.useEffect(() => {
    if (proof) load();
  }, [proof]);
  async function duplicate() {
    try {
      await navigator.clipboard.writeText(id);
      setCopy("Copied");
    } catch {
      setCopy("Select the document number to copy it.");
    }
  }
  return (
    <div className="journey">
      <header>
        <div className="wrap">
          <div className="row">
            <button
              aria-label="Back"
              onClick={() => {
                if (proof && !openProof) {
                  setProof(false);
                  setPhoto("");
                  Z(false);
                } else back();
              }}
            >
              <ArrowLeft />
            </button>
            <div className="document">
              {proof && <b>Proof of delivery</b>}
              <div>Document no. {id}</div>
            </div>
            <button aria-label="Copy document number" onClick={duplicate}>
              <Copy />
            </button>
          </div>
          <small role="status">{copy}</small>
          {!proof && (
            <>
              <h1>
                {delivered
                  ? "Delivered on " +
                    format(latest.time, {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                    })
                  : status}
              </h1>
              <div className="steps">
                {stages.map((s, i) => (
                  <div key={s} className={i <= step ? "reached" : ""}>
                    <span>{i === 3 && delivered && <Check />}</span>
                    {s}
                  </div>
                ))}
              </div>
              {booking && (
                <div className="row route">
                  <div>
                    <small>From</small>
                    {company}
                  </div>
                  <ArrowRight />
                  <div>
                    <small>To</small>
                    {booking.destination}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </header>
      {proof ? (
        <main className="proof">
          {error ? (
            <p role="alert">
              {error} <button onClick={load}>Retry</button>
            </p>
          ) : photo ? (
            <button
              className={zoom ? "zoom" : ""}
              aria-label="Toggle image zoom"
              onClick={() => Z(!zoom)}
            >
              <img
                src={photo}
                alt="Signed proof of delivery"
                onError={() => setError("Unable to display this image.")}
              />
            </button>
          ) : (
            <p role="status">Loading proof…</p>
          )}
        </main>
      ) : (
        <main className="wrap stack">
          {booking?.hasPod && delivered && (
            <button
              className="primary row center"
              onClick={() => {
                setProof(true);
                window.scrollTo(0, 0);
              }}
            >
              <BadgeCheck />
              View POD
            </button>
          )}
          <section className="card">
            <b className="row">
              <Route />
              Journey
            </b>
            {saved && <p>Saved update · Live tracking unavailable</p>}
            {Object.entries(groups).map(([day, list]) => (
              <div key={day}>
                <h4>{day}</h4>
                {list.map((event, i) => (
                  <div
                    key={i}
                    className={"event " + (event === latest ? "current" : "")}
                  >
                    <b
                      className={
                        event.status === "Delivered"
                          ? "done"
                          : event.status === "Out for delivery"
                            ? "out"
                            : ""
                      }
                    >
                      {event.status}
                    </b>
                    <div>{descriptions[event.status]}</div>
                    <div>
                      {event.hub && event.hub + ", "}
                      {clock(event.time)}
                    </div>
                  </div>
                ))}
              </div>
            ))}
            <small>
              Last updated {date(latest.time)}, {clock(latest.time)} IST
            </small>
          </section>
          <Panel
            icon={Truck}
            title="Delivery"
            items={[
              [dispatched ? "Dispatched Through" : "Courier", carrier],
              ["Status", status],
              ["Delivered on", delivered && date(latest.time)],
              ["Delivered at", delivered && clock(latest.time)],
            ]}
          />
          {booking && (
            <>
              <Panel
                icon={Package}
                title="Booking"
                items={[
                  ["Booked on", date(booking.date)],
                  ["Content", booking.type],
                  ["Service", booking.service],
                  ["Sender", company],
                  ["Destination", booking.destination],
                ]}
              />
              <Panel
                icon={Contact}
                title="Contacts"
                items={[["Recipient", booking.name]]}
              />
            </>
          )}
        </main>
      )}
    </div>
  );
}
