import { goodPassword } from "./password.js";
import { initCosts, costs } from "./costs.js";
import { quote } from "./tariffs.js";
import { initStaff, staffAdmin, staffAction } from "./staff.js";
import { initialize, directory, manage, scope, allocate } from "./directory.js";
import { DurableObject } from "cloudflare:workers";
import { handle, clean, upstream, carriers, statuses } from "./worker.js";

// Delivery collection is unsupported, including on legacy booking requests.
function hasDeliveryCollection(fields) {
  return Object.entries(fields).some(([key, value]) => {
    const field = key.replace(/[^a-z]/gi, "").toLowerCase();
    if (
      /^(?:is)?(?:cod|cashondelivery|collectondelivery)(?:amount|charge|charges|enabled|mode|value)?$/.test(
        field,
      )
    )
      return true;
    return (
      [
        "type",
        "service",
        "mode",
        "payment",
        "paymentmode",
        "paymenttype",
        "paymentmethod",
      ].includes(field) &&
      /\b(?:c[.\s-]*o[.\s-]*d|(?:cash|collect)[\s-]*on[\s-]*delivery)\b/i.test(
        String(value).replaceAll("_", " "),
      )
    );
  });
}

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
      (["/api/admin", "/api/staff"].includes(new URL(req.url).pathname)
        ? 1500000
        : 16384)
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
 CREATE TABLE IF NOT EXISTS owner_login(singleton INTEGER PRIMARY KEY,user TEXT NOT NULL,salt TEXT NOT NULL,hash TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS owner_sessions(hash TEXT PRIMARY KEY,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,user TEXT REFERENCES clients(user),expires INTEGER);
 CREATE INDEX IF NOT EXISTS expiry ON sessions(expires);
 CREATE TABLE IF NOT EXISTS attempts(bucket TEXT PRIMARY KEY,expires INTEGER,hits INTEGER);
 CREATE TABLE IF NOT EXISTS shipments(carrier TEXT,id TEXT,owner TEXT REFERENCES clients(user),date TEXT,name TEXT,destination TEXT,type TEXT,service TEXT,status TEXT,dispatched INTEGER,PRIMARY KEY(carrier,id));
 CREATE INDEX IF NOT EXISTS client_dates ON shipments(owner,date);
 CREATE INDEX IF NOT EXISTS public_awb ON shipments(id);
 CREATE TABLE IF NOT EXISTS events(carrier TEXT,id TEXT,status TEXT,time TEXT,FOREIGN KEY(carrier,id) REFERENCES shipments(carrier,id));
 CREATE INDEX IF NOT EXISTS event_log ON events(carrier,id);
 CREATE TABLE IF NOT EXISTS proofs(carrier TEXT,id TEXT,image TEXT NOT NULL,PRIMARY KEY(carrier,id),FOREIGN KEY(carrier,id) REFERENCES shipments(carrier,id));
 CREATE TABLE IF NOT EXISTS order_info(carrier TEXT,id TEXT,kind TEXT,paise INTEGER,details TEXT,created TEXT,PRIMARY KEY(carrier,id),FOREIGN KEY(carrier,id) REFERENCES shipments(carrier,id));
 CREATE TABLE IF NOT EXISTS owner_files(carrier TEXT,id TEXT,image TEXT,PRIMARY KEY(carrier,id),FOREIGN KEY(carrier,id) REFERENCES shipments(carrier,id));
 CREATE TABLE IF NOT EXISTS owner_settings(singleton INTEGER PRIMARY KEY,branch TEXT,city TEXT,pin TEXT,wallet INTEGER);
 CREATE TABLE IF NOT EXISTS tickets(number INTEGER PRIMARY KEY,message TEXT,state TEXT,created TEXT);
 CREATE TABLE IF NOT EXISTS pickups(user TEXT REFERENCES clients(user),key TEXT,count INTEGER,address TEXT,created INTEGER,PRIMARY KEY(user,key));
 `);
    initialize(this.sql);
    initStaff(this.sql);
    initCosts(this.sql);
    this.version = crypto.randomUUID();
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
  refund(bucket) {
    // A successful sign-in must not use up the shared office IP allowance.
    this.sql.exec(
      "UPDATE attempts SET hits=hits-1 WHERE bucket=? AND hits>0",
      bucket,
    );
  }
  async fetch(req) {
    const action = new URL(req.url).pathname.slice(5);
    const ip = req.headers.get("CF-Connecting-IP") || "local";
    if (action === "staff") {
      try {
        const b = await req.json();
        const token = req.headers
          .get("cookie")
          ?.match(/(?:^|; *)eagle_staff=([a-f0-9-]{36})($|;)/)?.[1];
        const hash = token ? hex(await digest(token)) : "";
        const cookie = (value) => {
          const res = reply({});
          res.headers.set(
            "Set-Cookie",
            "eagle_staff=" +
              value +
              "; Path=/api/staff; HttpOnly; SameSite=Strict; Max-Age=" +
              (value ? 28800 : 0) +
              "; Secure",
          );
          return res;
        };
        if (b.op === "logout") {
          this.sql.exec("DELETE FROM staff_sessions WHERE hash=?", hash);
          return cookie("");
        }
        if (b.op === "login") {
          this.limit("staff:" + ip, 150);
          const user = b.user.trim().toLowerCase();
          requireValid(
            /^[a-z0-9_.-]{3,64}$/.test(user) &&
              typeof b.password === "string" &&
              b.password.length <= 256,
          );
          this.limit("employee:" + user, 10);
          const [employee] = this.rows(
            "SELECT salt,hash FROM staff WHERE user=? AND enabled=1",
            user,
          );
          const candidate = await derive(
            b.password,
            employee?.salt || crypto.randomUUID(),
          );
          requireValid(
            employee &&
              crypto.subtle.timingSafeEqual(
                bytes(candidate),
                bytes(employee.hash),
              ),
            401,
          );
          const value = crypto.randomUUID(),
            key = hex(await digest(value));
          this.sql.exec(
            "DELETE FROM staff_sessions WHERE expires<=unixepoch() OR hash=?",
            hash,
          );
          requireValid(
            this.sql.exec(
              "INSERT INTO staff_sessions SELECT ?,user,unixepoch()+28800 FROM staff WHERE user=? AND enabled=1 AND hash=?",
              key,
              user,
              employee.hash,
            ).rowsWritten,
            401,
          );
          this.sql.exec(
            "DELETE FROM attempts WHERE bucket=?",
            "employee:" + user,
          );
          this.refund("staff:" + ip);
          return cookie(value);
        }
        const [actor] = this.rows(
          "SELECT user,role,branch FROM staff JOIN staff_sessions USING(user) WHERE staff_sessions.hash=? AND enabled=1 AND expires>unixepoch()",
          hash,
        );
        requireValid(actor, 401);
        return reply(await staffAction(this, actor, b));
      } catch (e) {
        return reply({}, typeof e === "number" ? e : 400);
      }
    }
    if (action === "admin") {
      try {
        const key = this.env.ADMIN_KEY;
        if (typeof key !== "string" || !key.trim())
          return reply({ code: "owner_missing" }, 503);
        if (key.trim().length < 32) return reply({ code: "owner_short" }, 503);
        const b = await req.json();
        const token = req.headers
          .get("cookie")
          ?.match(/(?:^|; *)eagle_owner=([a-f0-9-]{36})($|;)/)?.[1];
        // Key rotation invalidates existing sessions. Store only a digest.
        const sessionHash = async (value) =>
          hex(await digest(value + ":" + key.trim()));
        const hash = token ? await sessionHash(token) : null;
        const withCookie = (data, value) => {
          const res = reply(data);
          res.headers.set(
            "Set-Cookie",
            "eagle_owner=" +
              value +
              "; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=" +
              (value ? 28800 : 0) +
              "; Secure",
          );
          return res;
        };
        if (b.op === "logout") {
          if (hash)
            this.sql.exec("DELETE FROM owner_sessions WHERE hash=?", hash);
          return withCookie({}, "");
        }
        const byPassword = b.op === "unlock" && !("secret" in b);
        if (byPassword) {
          // Counted before verification, so parallel guesses cannot skip the limit.
          this.limit("owner:" + ip, 10);
          this.limit("owner:all", 50);
          const [login] = this.rows("SELECT user,salt,hash FROM owner_login");
          requireValid(
            login &&
              typeof b.user === "string" &&
              typeof b.password === "string" &&
              b.password.length <= 256,
            401,
          );
          const candidate = await derive(b.password, login.salt);
          requireValid(
            crypto.subtle.timingSafeEqual(
              bytes(candidate),
              bytes(login.hash),
            ) && b.user.trim().toLowerCase() === login.user,
            401,
          );
          this.sql.exec(
            "DELETE FROM attempts WHERE bucket IN(?,?)",
            "owner:" + ip,
            "owner:all",
          );
        }
        if ("secret" in b || byPassword) {
          if (
            !byPassword &&
            (typeof b.secret !== "string" ||
              !crypto.subtle.timingSafeEqual(
                await digest(b.secret.trim()),
                await digest(key.trim()),
              ))
          ) {
            this.limit("admin:" + ip, 10);
            return reply({}, 401);
          }
          if (b.op === "unlock") {
            // Only the Owner key can create or reset the Owner ID and password.
            if (!byPassword && (b.newUser || b.newPassword)) {
              const owner = String(b.newUser || "")
                .trim()
                .toLowerCase();
              requireValid(
                /^[a-z0-9_.-]{3,64}$/.test(owner) &&
                  goodPassword(b.newPassword, owner) &&
                  b.newPassword.length >= 12,
              );
              const salt = crypto.randomUUID();
              const saved = await derive(b.newPassword, salt);
              this.sql.exec(
                "INSERT OR REPLACE INTO owner_login VALUES(1,?,?,?)",
                owner,
                salt,
                saved,
              );
              this.sql.exec("DELETE FROM owner_sessions");
            }
            const value = crypto.randomUUID();
            const newHash = await sessionHash(value);
            const data = await this.admin({ op: "dashboard" });
            this.sql.exec(
              "DELETE FROM owner_sessions WHERE expires<=unixepoch() OR hash=?",
              hash,
            );
            this.sql.exec(
              "INSERT INTO owner_sessions VALUES(?,unixepoch()+28800)",
              newHash,
            );
            return withCookie(data, value);
          }
        } else {
          requireValid(
            hash &&
              this.rows(
                "SELECT 1 FROM owner_sessions WHERE hash=? AND expires>unixepoch()",
                hash,
              ).length,
            401,
          );
        }
        const result = await this.admin(b);
        if (!["list", "dashboard", "details", "number"].includes(b.op))
          this.version = crypto.randomUUID();
        return reply(result);
      } catch (e) {
        return reply({}, typeof e === "number" ? e : 400);
      }
    }
    return handle(req, async (a, b, token) => {
      const result = await this.execute(a, b, token, ip);
      if (["pickup", "recover"].includes(a)) this.version = crypto.randomUUID();
      return result;
    });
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
      this.limit("login:" + ip, 150);
      this.limit("account:" + user, 10);
      const [r] = this.rows(
        "SELECT salt,hash FROM clients WHERE user=? AND enabled=1 AND user NOT IN (SELECT a.user FROM access_scope a JOIN sites s USING(site) JOIN clients p ON p.user=s.account WHERE p.enabled=0)",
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
      this.refund("login:" + ip);
      return { token: session };
    }
    const [client] = this.rows(
      "SELECT c.user,company,address FROM clients c JOIN sessions s ON s.user=c.user WHERE s.hash=? AND s.expires>unixepoch() AND enabled=1",
      hash,
    );
    requireValid(client, 401);
    const { user, company, address } = client;
    const [grant] = this.rows(
      "SELECT s.account,a.site,a.department,c.enabled FROM access_scope a JOIN sites s USING(site) JOIN clients c ON c.user=s.account WHERE a.user=?",
      user,
    );
    requireValid(!grant || grant.enabled, 401);
    const owner = grant?.account || user;
    const restriction = grant
      ? " AND a.site=? AND (?='' OR a.department=?)"
      : "";
    const params = grant
      ? [grant.site, grant.department, grant.department]
      : [];
    if (action === "pod") {
      const [proof] = this.rows(
        "SELECT image FROM proofs JOIN shipments USING(carrier,id) LEFT JOIN allocation a USING(carrier,id) WHERE owner=? AND carrier=? AND id=? AND status='Delivered'" +
          restriction,
        owner,
        b.carrier,
        b.id,
        ...params,
      );
      requireValid(proof, 404);
      return proof;
    }
    if (action === "bookings")
      return {
        user,
        company,
        locations: this.rows(
          "SELECT site,branch,location FROM sites WHERE account=? AND (? IS NULL OR site=?) ORDER BY location",
          owner,
          grant?.site ?? null,
          grant?.site ?? null,
        ).map((row) => ({
          ...row,
          departments: grant?.department
            ? [grant.department]
            : this.rows(
                "SELECT department FROM teams WHERE site=? ORDER BY department",
                row.site,
              ).map((t) => t.department),
        })),
        rows: this.rows(
          `SELECT s.*,a.site,a.branch,l.location,a.department,
        (SELECT max(time) FROM events e WHERE e.id=s.id AND e.carrier=s.carrier AND e.status='Delivered') deliveredAt,
        EXISTS(SELECT 1 FROM proofs p WHERE p.id=s.id AND p.carrier=s.carrier) hasPod
        FROM shipments s LEFT JOIN allocation a USING(carrier,id) LEFT JOIN sites l ON l.site=a.site WHERE owner=? AND date BETWEEN ? AND ?` +
            restriction,
          owner,
          b.from,
          b.to,
          ...params,
        ).map((x) => ({ ...x, owner: user, dispatched: !!x.dispatched })),
      };
    if (action === "pickup") {
      const site = b.site ?? grant?.site ?? null;
      const department = b.department || grant?.department || "";
      requireValid(
        !grant ||
          (site === grant.site &&
            (!grant.department || department === grant.department)),
        403,
      );
      const location = site ? scope(this, site, department) : null;
      requireValid(
        location
          ? location.account === owner
          : !department &&
              !this.rows("SELECT 1 FROM sites WHERE account=?", owner).length,
        403,
      );
      const pickup = location?.address || address;
      requireValid(pickup, 422);
      return this.ctx.storage.transactionSync(() => {
        const added = this.sql.exec(
          "INSERT OR IGNORE INTO pickups VALUES(?,?,?,?,unixepoch())",
          user,
          b.key,
          b.count,
          pickup,
        ).rowsWritten;
        if (added && site)
          this.sql.exec(
            "INSERT INTO pickup_sites VALUES(?,?,?,?)",
            user,
            b.key,
            site,
            department,
          );
        const [row] = this.rows(
          "SELECT count,key,site,department FROM pickups LEFT JOIN pickup_sites USING(user,key) WHERE user=? AND key=?",
          user,
          b.key,
        );
        requireValid(
          row.count === b.count &&
            row.site === site &&
            (row.department || "") === department,
          409,
        );
        return { ...row, accepted: true };
      });
    }
    throw 404;
  }
  async admin(b) {
    const { op, password, company, address = "", carrier, id, status } = b;
    if (["staffCreate", "staffDisable", "staffReset", "assign"].includes(op))
      return staffAdmin(this, b, derive);
    const managed = manage(this, b) || costs(this, b);
    if (managed) return managed;
    if (op === "dashboard" && b.version === this.version)
      return { unchanged: true };
    if (op === "dashboard")
      return {
        ...(await this.admin({ op: "list" })),
        ...directory(this),
        version: this.version,
        profile:
          this.rows("SELECT branch,city,pin,wallet FROM owner_settings")[0] ||
          {},
        vendors: this.rows("SELECT * FROM vendors ORDER BY branch,name"),
        costs: this.rows("SELECT * FROM costs"),
        cards: this.rows("SELECT * FROM cards ORDER BY n DESC"),
        staff: this.rows(
          "SELECT user,role,branch,enabled FROM staff ORDER BY branch,user",
        ),
        activity: this.rows("SELECT * FROM staff_log ORDER BY n DESC LIMIT 60"),
        tickets: this.rows("SELECT * FROM tickets ORDER BY number DESC"),
        orders: this
          .rows(`SELECT s.carrier,s.id,s.owner,s.date,s.name,s.destination,s.type,s.service,s.status,c.company,d.driver,a.branch,a.site,a.department,l.location,i.kind,i.paise,i.created,
       json_extract(i.details,'$.mode') AS mode,json_extract(i.details,'$.grams') AS grams,
       json_extract(i.details,'$.manifest') AS manifest,json_extract(i.details,'$.source') AS source,
       json_extract(i.details,'$.origin') AS origin,json_extract(i.details,'$.sender') AS sender,
       json_extract(i.details,'$.rule') AS rule,json_extract(i.details,'$.deadline') AS deadline
       FROM shipments s JOIN clients c ON c.user=s.owner LEFT JOIN order_info i USING(carrier,id) LEFT JOIN allocation a USING(carrier,id) LEFT JOIN sites l ON l.site=a.site LEFT JOIN assignments d USING(carrier,id)
       ORDER BY s.date DESC, s.rowid DESC`),
      };
    if (op === "profile") {
      requireValid(
        clean(b.branch).trim() &&
          clean(b.city).trim() &&
          /^[1-9]\d{5}$/.test(b.pin),
      );
      requireValid(b.wallet === null || Number.isSafeInteger(b.wallet));
      this.sql.exec(
        "INSERT OR REPLACE INTO owner_settings VALUES(1,?,?,?,?)",
        b.branch,
        b.city,
        b.pin,
        b.wallet,
      );
      return { ok: true };
    }
    if (op === "ticket") {
      if (b.number) {
        requireValid(["Pending", "In progress", "Resolved"].includes(b.state));
        this.sql.exec(
          "UPDATE tickets SET state=? WHERE number=?",
          b.state,
          b.number,
        );
      } else {
        requireValid(
          typeof b.message === "string" &&
            b.message.trim() &&
            b.message.length <= 1000,
        );
        this.sql.exec(
          "INSERT INTO tickets(message,state,created) VALUES(?,'Pending',?)",
          b.message,
          new Date().toISOString(),
        );
      }
      return { ok: true };
    }
    if (op === "details") {
      const [record] = this.rows(
        "SELECT details,image FROM order_info LEFT JOIN owner_files USING(carrier,id) WHERE carrier=? AND id=?",
        carrier,
        id,
      );
      return { ...JSON.parse(record?.details || "{}"), image: record?.image };
    }
    if (op === "followup") {
      requireValid(
        b.rule === "" ||
          (["DRS Pending Lock", "Undelivered Pendency Lock"].includes(b.rule) &&
            Number.isFinite(Date.parse(b.deadline))),
      );
      requireValid(
        this.rows(
          "SELECT 1 FROM shipments WHERE carrier=? AND id=?",
          carrier,
          id,
        ).length,
        404,
      );
      this.sql.exec(
        `INSERT INTO order_info VALUES(?,?,'Credit',NULL,json_object('rule',?,'deadline',?),NULL)
        ON CONFLICT(carrier,id) DO UPDATE SET details=json_patch(order_info.details,excluded.details)`,
        carrier,
        id,
        b.rule,
        b.rule ? b.deadline : null,
      );
      return { ok: true };
    }
    if (op === "billing") {
      requireValid(Number.isSafeInteger(b.paise) && b.paise >= 0);
      requireValid(
        this.rows(
          "SELECT 1 FROM shipments WHERE carrier=? AND id=?",
          carrier,
          id,
        ).length,
        404,
      );
      this.sql.exec(
        `INSERT INTO order_info VALUES(?,?,'Credit',?,'{}',NULL) ON CONFLICT(carrier,id) DO UPDATE SET paise=excluded.paise`,
        carrier,
        id,
        b.paise,
      );
      return { ok: true };
    }
    if (op === "list")
      return {
        clients: this.rows(
          "SELECT user,company,enabled,recovery FROM clients WHERE user!='@retail' AND user NOT IN (SELECT user FROM access_scope) ORDER BY user",
        ),
        pickups: this.rows(
          "SELECT p.user,p.count,p.address,p.created,l.branch,l.location,a.department FROM pickups p LEFT JOIN pickup_sites a USING(user,key) LEFT JOIN sites l ON l.site=a.site ORDER BY created DESC LIMIT 100",
        ),
      };
    const retail = op === "book" && b.kind === "Retail";
    const user = retail ? "@retail" : b.user.trim().toLowerCase();
    requireValid(
      (user === "@retail" && (retail || op === "update" || op === "pod")) ||
        (/^[a-z0-9_.-]{3,64}$/.test(user) && clean(user)),
    );
    const exists = () =>
      this.rows("SELECT user FROM clients WHERE user=?", user).length;
    if (op === "create" || op === "reset") {
      requireValid(goodPassword(password, user));
      const salt = crypto.randomUUID(),
        hash = await derive(password, salt);
      if (op === "create") {
        const loc = b.site != null ? scope(this, b.site, b.department) : null;
        const title = loc?.company || company,
          pickup = loc?.address || address;
        requireValid(
          clean(title).trim() &&
            typeof pickup === "string" &&
            pickup.length <= 500,
        );
        requireValid(!exists(), 409);
        this.ctx.storage.transactionSync(() => {
          this.sql.exec(
            "INSERT INTO clients(user,company,address,salt,hash) VALUES(?,?,?,?,?)",
            user,
            title,
            pickup.trim(),
            salt,
            hash,
          );
          if (loc)
            this.sql.exec(
              "INSERT INTO access_scope VALUES(?,?,?)",
              user,
              loc.site,
              b.department || "",
            );
        });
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
      this.sql.exec(
        "DELETE FROM sessions WHERE user IN (SELECT user FROM access_scope JOIN sites USING(site) WHERE account=?)",
        user,
      );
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
        (retail || exists()) &&
          carriers.includes(carrier) &&
          typeof id === "string" &&
          /^[a-zA-Z0-9-]{1,64}$/.test(id),
      );
      const time = new Date().toISOString();
      const next = op === "book" ? "Booked" : status;
      requireValid(statuses.includes(next));
      this.ctx.storage.transactionSync(() => {
        if (op === "book") {
          requireValid(
            !hasDeliveryCollection(b) &&
              !hasDeliveryCollection(b.details ?? {}),
          );
          if (retail)
            this.sql.exec(
              "INSERT OR IGNORE INTO clients(user,company,address,salt,hash,enabled) VALUES('@retail','Retail','','','',0)",
            );
          requireValid(
            retail ||
              this.rows(
                "SELECT 1 FROM clients WHERE user=? AND enabled=1",
                user,
              ).length,
          );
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
          requireValid(
            !this.rows("SELECT 1 FROM access_scope WHERE user=?", user).length,
          );
          if (b.branch) allocate(this, b, user);
          else
            requireValid(
              !b.kind &&
                !b.site &&
                !b.department &&
                !this.rows("SELECT 1 FROM sites WHERE account=?", user).length,
            );
          if (b.kind) {
            const d = b.details;
            delete d.appliedRate;
            if (b.card != null) {
              const price = quote(
                this.rows("SELECT * FROM cards WHERE account=?", user),
                { ...b, mode: d.mode, grams: d.grams },
              );
              requireValid(
                price && price.card === b.card && price.paise === b.paise,
                409,
              );
              d.appliedRate = price.card;
            }
            requireValid(
              ["Credit", "Retail", "Online"].includes(b.kind) &&
                Number.isSafeInteger(b.paise) &&
                b.paise >= 0,
            );
            requireValid(
              d &&
                Number.isSafeInteger(d.grams) &&
                d.grams > 0 &&
                Number.isSafeInteger(d.value) &&
                d.value >= 0 &&
                JSON.stringify(d).length < 10000,
            );
            requireValid(
              /^[1-9]\d{5}$/.test(d.pin) &&
                /^\d{10}$/.test(d.mobile) &&
                d.address?.trim() &&
                d.content?.trim(),
            );
            requireValid(
              retail
                ? d.sender?.trim() &&
                    d.senderAddress?.trim() &&
                    /^\d{10}$/.test(d.senderMobile) &&
                    /^[1-9]\d{5}$/.test(d.senderPin)
                : true,
            );
            requireValid(
              (carrier === "Eagle Speed"
                ? ["Air", "Surface", "Train", "Bus"]
                : ["Air", "Surface"]
              ).includes(d.mode) &&
                (!d.rule ||
                  (["DRS Pending Lock", "Undelivered Pendency Lock"].includes(
                    d.rule,
                  ) &&
                    Number.isFinite(Date.parse(d.deadline)))),
            );
            this.sql.exec(
              "INSERT INTO order_info VALUES(?,?,?,?,?,?)",
              carrier,
              id,
              b.kind,
              b.paise,
              JSON.stringify(d),
              time,
            );
            if (b.image) {
              requireValid(
                typeof b.image === "string" &&
                  b.image.length <= 1400000 &&
                  b.image.startsWith("data:image/jpeg;base64,/9j/"),
              );
              this.sql.exec(
                "INSERT INTO owner_files VALUES(?,?,?)",
                carrier,
                id,
                b.image,
              );
            }
          }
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
