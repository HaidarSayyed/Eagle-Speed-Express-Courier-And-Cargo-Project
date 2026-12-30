import React from "react";

export default function OcrQueueStatus({ queue }) {
  const pending = queue.items.filter((item) => !item.error).length;
  return (
    <>
      {pending > 0 && (
        <p role="status">
          {pending} {pending === 1 ? "booking" : "bookings"} waiting to sync.
        </p>
      )}
      {queue.items
        .filter((item) => item.error)
        .map((item) => (
          <div className="row between" key={item.key}>
            <p>
              {item.carrier} {item.id} · {item.error}
            </p>
            <button
              type="button"
              onClick={() => queue.discard(item).catch(() => {})}
            >
              Clear rejected booking
            </button>
          </div>
        ))}
    </>
  );
}
