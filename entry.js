import { DurableObject } from "cloudflare:workers";
import { handle, clean, upstream, carriers, statuses } from "./worker.js";

const bytes = (s) => new TextEncoder().encode(s);
const digest = (s) => crypto.subtle.digest("SHA-256", bytes(s));
const hex = (b) =>
  Array.from(new Uint8Array(b), (v) => v.toString(16).padStart(2, "0")).join(
    "",
  );
async function derive(password, salt) {
  const key = await crypto.subtle.importKey(
    "raw",
    bytes(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  return hex(
    await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        hash: "SHA-256",
        iterations: 100000,
        salt: bytes(salt),
      },
      key,
      256,
    ),
  );
}
function requireValid(ok, code = 400) {
  if (!ok) throw code;
}
function reply(data, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}
export default {
  fetch(req, env) {
    const origin = req.headers.get("Origin");
    if (origin && origin !== new URL(req.url).origin) return reply({}, 403);
    if (
      req.method !== "POST" ||
      req.headers.get("content-type") !== "application/json"
    )
      return reply({}, 400);
    if (
      Number(req.headers.get("content-length")) >
      (new URL(req.url).pathname === "/api/admin" ? 1500000 : 16384)
    )
      return reply({}, 413);
    return env.STORE.getByName("eagle-production").fetch(req);
  },
};

export class EagleStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
 CREATE TABLE IF NOT EXISTS clients(user TEXT PRIMARY KEY, company TEXT NOT NULL,address TEXT NOT NULL,salt TEXT NOT NULL,hash TEXT NOT NULL,enabled INTEGER DEFAULT 1,recovery INTEGER);
 CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,user TEXT REFERENCES clients(user),expires INTEGER);
 CREATE INDEX IF NOT EXISTS expiry ON sessions(expires);
 CREATE TABLE IF NOT EXISTS attempts(bucket TEXT PRIMARY KEY,expires INTEGER,hits INTEGER);
 CREATE TABLE IF NOT EXISTS shipments(carrier TEXT,id TEXT,owner TEXT REFERENCES clients(user),date TEXT,name TEXT,destination TEXT,type TEXT,service TEXT,status TEXT,dispatched INTEGER,PRIMARY KEY(carrier,id));
 CREATE INDEX IF NOT EXISTS client_dates ON shipments(owner,date);
 CREATE INDEX IF NOT EXISTS public_awb ON shipments(id);
 CREATE TABLE IF NOT EXISTS events(carrier TEXT,id TEXT,status TEXT,time TEXT,FOREIGN KEY(carrier,id) REFERENCES shipments(carrier,id));
 CREATE INDEX IF NOT EXISTS event_log ON events(carrier,id);
 CREATE TABLE IF NOT EXISTS proofs(carrier TEXT,id TEXT,image TEXT NOT NULL,PRIMARY KEY(carrier,id),FOREIGN KEY(carrier,id) REFERENCES shipments(carrier,id));
 CREATE TABLE IF NOT EXISTS pickups(user TEXT REFERENCES clients(user),key TEXT,count INTEGER,address TEXT,created INTEGER,PRIMARY KEY(user,key));
 `);
    if (!this.rows("PRAGMA table_info(events)").some((c) => c.name === "hub"))
      this.sql.exec("ALTER TABLE events ADD COLUMN hub TEXT");
  }
  rows(query, ...args) {
    return this.sql.exec(query, ...args).toArray();
  }
  limit(bucket, max) {
    this.sql.exec("DELETE FROM attempts WHERE expires<=unixepoch()");
    const [r] = this.rows(
      "INSERT INTO attempts VALUES(?,unixepoch()+600,1) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits",
      bucket,
    );
    requireValid(r.hits <= max, 429);
  }
  async fetch(req) {
    const action = new URL(req.url).pathname.slice(5);
    const ip = req.headers.get("CF-Connecting-IP") || "local";
    if (action === "admin") {
      try {
        const key = this.env.ADMIN_KEY;
        if (typeof key !== "string" || !key.trim())
          return reply({ code: "owner_missing" }, 503);
        if (key.trim().length < 32) return reply({ code: "owner_short" }, 503);
        const b = await req.json();
        if (
          typeof b.secret !== "string" ||
          !crypto.subtle.timingSafeEqual(
            await digest(b.secret.trim()),
            await digest(key.trim()),
          )
        ) {
          this.limit("admin:" + ip, 10);
          return reply({}, 401);
        }
        return reply(await this.admin(b));
      } catch (e) {
        return reply({}, typeof e === "number" ? e : 400);
      }
    }
    return handle(req, (a, b, token) => this.execute(a, b, token, ip));
  }
  async execute(action, b, token, ip) {
    if (action === "network" || action === "pin")
      return upstream(this.env, action, b);
    if (action === "track") {
      const rows = this.rows(
        "SELECT carrier,id,status,dispatched FROM shipments WHERE id=?",
        b.id,
      );
      if (!rows.length && this.env.OPS_URL) {
        // Only explicitly public hub labels may appear on the public timeline.
        const matches = await upstream(this.env, action, b);
        return matches.map((row) => ({
          ...row,
          events: row.events.map(({ time, status }) => ({ time, status })),
        }));
      }
      return rows.map((r) => ({
        ...r,
        dispatched: !!r.dispatched,
        events: this.rows(
          "SELECT status,time,hub FROM events WHERE carrier=? AND id=? ORDER BY time DESC,rowid DESC",
          r.carrier,
          r.id,
        ),
      }));
    }
    if (action === "recover") {
      this.limit("recover:" + ip, 10);
      this.sql.exec(
        "UPDATE clients SET recovery=unixepoch() WHERE user=? AND enabled=1",
        b.user.trim().toLowerCase(),
      );
      return {};
    }
    const hash = token ? hex(await digest(token)) : "";
    if (action === "logout") {
      this.sql.exec("DELETE FROM sessions WHERE hash=?", hash);
      return {};
    }
    if (action === "login") {
      const user = b.user.trim().toLowerCase();
      this.limit("login:" + ip, 30);
      this.limit("account:" + user, 10);
      const [r] = this.rows(
        "SELECT salt,hash FROM clients WHERE user=? AND enabled=1",
        user,
      );
      const session = crypto.randomUUID() + crypto.randomUUID();
      const sessionHash = hex(await digest(session));
      const candidate = await derive(
        b.password,
        r?.salt || crypto.randomUUID(),
      );
      requireValid(
        r && crypto.subtle.timingSafeEqual(bytes(candidate), bytes(r.hash)),
        401,
      );
      this.sql.exec(
        "DELETE FROM sessions WHERE expires<=unixepoch() OR hash=?",
        hash,
      );
      const inserted = this.sql.exec(
        "INSERT INTO sessions SELECT ?,user,unixepoch()+28800 FROM clients WHERE user=? AND enabled=1 AND hash=?",
        sessionHash,
        user,
        r.hash,
      );
      requireValid(inserted.rowsWritten >= 1, 401);
      this.sql.exec("DELETE FROM attempts WHERE bucket=?", "account:" + user);
      return { token: session };
    }
    const [client] = this.rows(
      "SELECT c.user,company,address FROM clients c JOIN sessions s ON s.user=c.user WHERE s.hash=? AND s.expires>unixepoch() AND enabled=1",
      hash,
    );
    requireValid(client, 401);
    const { user, company, address } = client;
    if (action === "pod") {
      const [proof] = this.rows(
        "SELECT image FROM proofs JOIN shipments USING(carrier,id) WHERE owner=? AND carrier=? AND id=? AND status='Delivered'",
        user,
        b.carrier,
        b.id,
      );
      requireValid(proof, 404);
      return proof;
    }
    if (action === "bookings")
      return {
        user,
        company,
        rows: this.rows(
          `SELECT s.*,
        (SELECT max(time) FROM events e WHERE e.id=s.id AND e.carrier=s.carrier AND e.status='Delivered') deliveredAt,
        EXISTS(SELECT 1 FROM proofs p WHERE p.id=s.id AND p.carrier=s.carrier) hasPod
        FROM shipments s WHERE owner=? AND date BETWEEN ? AND ?`,
          user,
          b.from,
          b.to,
        ).map((x) => ({ ...x, dispatched: !!x.dispatched })),
      };
    if (action === "pickup") {
      requireValid(address, 422);
      this.sql.exec(
        "INSERT OR IGNORE INTO pickups VALUES(?,?,?,?,unixepoch())",
        user,
        b.key,
        b.count,
        address,
      );
      const [row] = this.rows(
        "SELECT count,key FROM pickups WHERE user=? AND key=?",
        user,
        b.key,
      );
      requireValid(row.count === b.count, 409);
      return { ...row, accepted: true };
    }
    throw 404;
  }
  async admin(b) {
    const { op, password, company, address = "", carrier, id, status } = b;
    if (op === "list")
      return {
        clients: this.rows(
          "SELECT user,company,enabled,recovery FROM clients ORDER BY user",
        ),
        pickups: this.rows(
          "SELECT user,count,address,created FROM pickups ORDER BY created DESC LIMIT 100",
        ),
      };
    const user = b.user.trim().toLowerCase();
    requireValid(/^[a-z0-9_.-]{3,64}$/.test(user) && clean(user));
    const exists = () =>
      this.rows("SELECT user FROM clients WHERE user=?", user).length;
    if (op === "create" || op === "reset") {
      requireValid(
        typeof password === "string" &&
          password.length >= 16 &&
          password.length <= 256,
      );
      const salt = crypto.randomUUID(),
        hash = await derive(password, salt);
      if (op === "create") {
        requireValid(
          clean(company).trim() &&
            typeof address === "string" &&
            address.length <= 500,
        );
        requireValid(!exists(), 409);
        this.sql.exec(
          "INSERT INTO clients(user,company,address,salt,hash) VALUES(?,?,?,?,?)",
          user,
          company,
          address.trim(),
          salt,
          hash,
        );
      } else {
        requireValid(exists(), 404);
        this.sql.exec(
          "UPDATE clients SET salt=?,hash=?,enabled=1,recovery=NULL WHERE user=?",
          salt,
          hash,
          user,
        );
        this.sql.exec("DELETE FROM sessions WHERE user=?", user);
      }
    } else if (op === "disable") {
      requireValid(exists(), 404);
      this.sql.exec("UPDATE clients SET enabled=0 WHERE user=?", user);
      this.sql.exec("DELETE FROM sessions WHERE user=?", user);
    } else if (op === "pod") {
      requireValid(
        typeof b.image === "string" &&
          b.image.length <= 1400000 &&
          /^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/.test(b.image),
      );
      requireValid(
        this.rows(
          "SELECT 1 FROM shipments WHERE owner=? AND carrier=? AND id=? AND status='Delivered'",
          user,
          carrier,
          id,
        ).length,
        404,
      );
      this.sql.exec(
        "INSERT INTO proofs VALUES(?,?,?) ON CONFLICT(carrier,id) DO UPDATE SET image=excluded.image",
        carrier,
        id,
        b.image,
      );
    } else if (op === "book" || op === "update") {
      requireValid(
        exists() &&
          carriers.includes(carrier) &&
          typeof id === "string" &&
          /^[a-zA-Z0-9-]{1,64}$/.test(id),
      );
      const time = new Date().toISOString();
      const next = op === "book" ? "Booked" : status;
      requireValid(statuses.includes(next));
      this.ctx.storage.transactionSync(() => {
        if (op === "book") {
          const { name, destination, type, service, date } = b;
          requireValid(
            [name, destination, type, service].every((v) => clean(v).trim()) &&
              /^\d{4}-\d\d-\d\d$/.test(date) &&
              new Date(date).toISOString().startsWith(date),
          );
          requireValid(
            !this.rows(
              "SELECT id FROM shipments WHERE id=? AND carrier=?",
              id,
              carrier,
            ).length,
            409,
          );
          this.sql.exec(
            "INSERT INTO shipments VALUES(?,?,?,?,?,?,?,?,?,0)",
            carrier,
            id,
            user,
            date,
            name,
            destination,
            type,
            service,
            next,
          );
        } else {
          const sent = [
            "Dispatched",
            "In transit",
            "Out for delivery",
            "Delivered",
          ].includes(next);
          requireValid(
            this.sql.exec(
              "UPDATE shipments SET status=?,dispatched=max(dispatched,?) WHERE owner=? AND carrier=? AND id=?",
              next,
              +sent,
              user,
              carrier,
              id,
            ).rowsWritten === 1,
            404,
          );
        }
        this.sql.exec(
          "INSERT INTO events(carrier,id,status,time,hub) VALUES(?,?,?,?,?)",
          carrier,
          id,
          next,
          time,
          b.hub ? clean(b.hub).trim() : null,
        );
      });
    } else throw 400;
    return { ok: true };
  }
}
