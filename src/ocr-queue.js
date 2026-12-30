import { useCallback, useEffect, useRef, useState } from "react";

const database = "eagle-ocr-bookings-v1";
let opening;

function openQueue() {
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      const request = indexedDB.open(database, 1);
      request.onupgradeneeded = () => {
        const queue = request.result.createObjectStore("queue", {
          keyPath: "key",
        });
        queue.createIndex("scope", "scope");
        queue.createIndex("awb", ["scope", "carrier", "id"], { unique: true });
        queue.createIndex("image", ["scope", "hash"], { unique: true });
        request.result.createObjectStore("scanned", {
          keyPath: ["scope", "hash"],
        });
      };
      request.onsuccess = () => {
        request.result.onversionchange = () => {
          request.result.close();
          opening = null;
        };
        resolve(request.result);
      };
      request.onerror = () => reject(request.error);
    }).catch((error) => {
      opening = null;
      throw error;
    });
  }
  return opening;
}

async function transact(stores, mode, work) {
  const db = await openQueue();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () =>
      reject(tx.error || Error("Unable to update the booking queue"));
    work(tx, (value) => {
      result = value;
    });
  });
}

export function staffBookingScope(actor) {
  return `staff:${actor.user}:${actor.branch}`;
}

export function knownLabel(scope, hash) {
  return transact(["queue", "scanned"], "readonly", (tx, result) => {
    const key = [scope, hash];
    const previous = tx.objectStore("scanned").get(key);
    previous.onsuccess = () => {
      if (previous.result) return result(true);
      const queued = tx.objectStore("queue").index("image").getKey(key);
      queued.onsuccess = () => result(Boolean(queued.result));
    };
  });
}

export function queuedAwb(scope, carrier, id) {
  return transact(["queue"], "readonly", (tx, result) => {
    const request = tx
      .objectStore("queue")
      .index("awb")
      .getKey([scope, carrier, id]);
    request.onsuccess = () => result(Boolean(request.result));
  });
}

const readQueue = (scope) =>
  transact(["queue"], "readonly", (tx, result) => {
    const request = tx.objectStore("queue").index("scope").getAll(scope);
    request.onsuccess = () =>
      result(request.result.sort((a, b) => a.created - b.created));
  });

const addBooking = (item) =>
  transact(["queue", "scanned"], "readwrite", (tx, result) => {
    if (!item.hash) {
      tx.objectStore("queue").add(item);
    } else {
      const request = tx.objectStore("scanned").get([item.scope, item.hash]);
      request.onsuccess = () => {
        if (request.result) result("image");
        else tx.objectStore("queue").add(item);
      };
    }
  });

function finishBooking(item, error, saved) {
  return transact(["queue", "scanned"], "readwrite", (tx) => {
    const queue = tx.objectStore("queue");
    const existing = queue.get(item.key);
    existing.onsuccess = () => {
      if (!existing.result) return;
      if (error) {
        queue.put({ ...existing.result, error });
      } else {
        queue.delete(item.key);
        if (saved && item.hash)
          tx.objectStore("scanned").put({ scope: item.scope, hash: item.hash });
      }
    };
  });
}

export function useOcrBookingQueue(scope, send, onSync) {
  const [items, setItems] = useState([]);
  const functions = useRef(null);
  functions.current = { scope, send, onSync };
  const locked = useRef(null);

  const update = useCallback(async () => {
    if (!scope) return;
    const rows = await readQueue(scope);
    if (functions.current.scope === scope) setItems(rows);
  }, [scope]);

  const sync = useCallback(() => {
    if (!scope || !navigator.onLine) return;
    if (locked.current?.scope === scope) return locked.current.promise;
    const promise = (async () => {
      let saved = 0;
      for (const item of await readQueue(scope)) {
        if (!navigator.onLine || functions.current.scope !== scope) break;
        if (item.error) continue;
        try {
          await functions.current.send(item.payload);
        } catch (error) {
          if (
            typeof error !== "number" ||
            error >= 500 ||
            error === 401 ||
            error === 429
          )
            break;
          await finishBooking(
            item,
            error === 409
              ? "Duplicate AWB or outdated rate. Check the booking before re-entering it."
              : "The server rejected these details. Check the booking before re-entering it.",
          );
          continue;
        }
        await finishBooking(item, null, true);
        saved++;
      }
      await update();
      if (saved && functions.current.scope === scope)
        functions.current.onSync?.();
    })();
    const clear = () => {
      if (locked.current?.promise === promise) locked.current = null;
    };
    locked.current = { scope, promise };
    promise.then(clear, clear);
    return promise;
  }, [scope, update]);

  useEffect(() => {
    setItems([]);
    if (!scope || !globalThis.indexedDB) return;
    const run = () => {
      void sync()?.catch(() => {});
    };
    void update()
      .then(run)
      .catch(() => {});
    window.addEventListener("online", run);
    const timer = setInterval(run, 30000);
    return () => {
      window.removeEventListener("online", run);
      clearInterval(timer);
    };
  }, [scope, sync, update]);

  async function submit(payload, hash) {
    if (!scope) throw Error("Sign in to queue this booking.");
    if (payload.image)
      throw Error("Remove the shipment photo to queue this OCR booking.");
    const key = crypto.randomUUID();
    const item = {
      scope,
      key,
      hash: hash || undefined,
      created: Date.now(),
      carrier: payload.carrier,
      id: payload.id,
      payload: { ...payload, ocrBookingKey: key, ocrBookingScope: scope },
    };
    try {
      if ((await addBooking(item)) === "image")
        throw Error("This label photo was already used for a booking.");
    } catch (error) {
      if (error?.name === "ConstraintError")
        throw Error(
          "This AWB or label photo is already queued on this device.",
        );
      throw error;
    }
    void update()
      .then(sync)
      .catch(() => {});
  }

  async function discard(item) {
    if (item.scope !== scope || !item.error) return;
    await finishBooking(item);
    await update();
  }

  return {
    items: scope ? items.filter((item) => item.scope === scope) : [],
    submit,
    discard,
  };
}
