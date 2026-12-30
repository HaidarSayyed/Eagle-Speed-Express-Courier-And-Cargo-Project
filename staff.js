import { branches } from "./branches.js";
function check(ok, code = 400) {
  if (!ok) throw code;
}
export function initStaff(sql) {
  sql.exec(`
 CREATE TABLE IF NOT EXISTS staff(user TEXT PRIMARY KEY,role TEXT,branch TEXT,salt TEXT,hash TEXT,enabled INTEGER DEFAULT 1);
 CREATE TABLE IF NOT EXISTS staff_sessions(hash TEXT PRIMARY KEY,user TEXT REFERENCES staff(user),expires INTEGER);
 CREATE TABLE IF NOT EXISTS assignments(carrier TEXT,id TEXT,driver TEXT REFERENCES staff(user),PRIMARY KEY(carrier,id),FOREIGN KEY(carrier,id) REFERENCES shipments(carrier,id));
 CREATE INDEX IF NOT EXISTS driver_shipments ON assignments(driver);
 CREATE INDEX IF NOT EXISTS branch_shipments ON allocation(branch);
 CREATE TABLE IF NOT EXISTS staff_log(n INTEGER PRIMARY KEY,actor TEXT,action TEXT,carrier TEXT,id TEXT,created TEXT);
 `);
}
export async function staffAdmin(store, b, derive) {
  const { user, branch, role, password, op, carrier, id } = b;
  if (op === "assign") {
    const [record] = store.rows(
      "SELECT branch FROM allocation WHERE carrier=? AND id=?",
      carrier,
      id,
    );
    check(record, 404);
    if (!user)
      store.sql.exec(
        "DELETE FROM assignments WHERE carrier=? AND id=?",
        carrier,
        id,
      );
    else {
      check(
        store.rows(
          "SELECT 1 FROM staff WHERE user=? AND enabled=1 AND branch=? AND role='Driver'",
          user,
          record.branch,
        ).length,
      );
      store.sql.exec(
        "INSERT OR REPLACE INTO assignments VALUES(?,?,?)",
        carrier,
        id,
        user,
      );
    }
  } else {
    check(typeof user === "string" && /^[a-z0-9_.-]{3,64}$/.test(user));
    if (op === "staffCreate" || op === "staffReset") {
      check(
        typeof password === "string" &&
          password.length >= 16 &&
          password.length <= 256,
      );
      const salt = crypto.randomUUID(),
        hash = await derive(password, salt);
      if (op === "staffCreate") {
        check(
          branches.includes(branch) &&
            ["Booking", "Customer Care", "Driver"].includes(role),
        );
        check(
          store.sql.exec(
            "INSERT OR IGNORE INTO staff(user,role,branch,salt,hash) VALUES(?,?,?,?,?)",
            user,
            role,
            branch,
            salt,
            hash,
          ).rowsWritten,
          409,
        );
      } else
        check(
          store.sql.exec(
            "UPDATE staff SET enabled=1,salt=?,hash=? WHERE user=?",
            salt,
            hash,
            user,
          ).rowsWritten,
          404,
        );
    } else {
      check(op === "staffDisable");
      store.sql.exec("UPDATE staff SET enabled=0 WHERE user=?", user);
      store.sql.exec("DELETE FROM assignments WHERE driver=?", user);
    }
    store.sql.exec("DELETE FROM staff_sessions WHERE user=?", user);
  }
  return { ok: true };
}
export async function staffAction(store, actor, b) {
  const { branch, role, user } = actor;
  const { op, id, carrier } = b;
  const driver = role === "Driver",
    booking = role === "Booking";
  if (op === "desk") {
    const data = {
      actor: { user, role, branch },
      offlineExpires: actor.expires,
    };
    if (booking) {
      data.sites = store.rows(
        "SELECT s.* FROM sites s JOIN clients c ON c.user=s.account WHERE c.enabled=1 AND s.branch=?",
        branch,
      );
      data.clients = store.rows(
        "SELECT DISTINCT user,company,enabled FROM clients JOIN sites ON user=account WHERE enabled=1 AND branch=?",
        branch,
      );
      data.teams = store.rows(
        "SELECT t.* FROM teams t JOIN sites USING(site) WHERE branch=?",
        branch,
      );
      data.cards = store.rows(
        "SELECT * FROM cards WHERE site IN (SELECT site FROM sites WHERE branch=?) OR (site IS NULL AND account IN (SELECT account FROM sites WHERE branch=?))",
        branch,
        branch,
      );
      data.offices = store.rows(
        "SELECT * FROM branch_details WHERE branch=?",
        branch,
      );
      data.mappings = store.rows(
        "SELECT * FROM mappings WHERE branch=?",
        branch,
      );
    }
    const query =
      typeof b.query === "string" ? b.query.trim().slice(0, 64) : "";
    const page = Number.isSafeInteger(b.page) && b.page >= 0 ? b.page : 0;
    data.orders = store.rows(
      `SELECT s.id,s.carrier,s.name,s.date,s.destination,s.status,
 CASE WHEN s.owner='@retail' THEN 0 ELSE 1 END AS credit
 ${driver ? ",json_extract(i.details,'$.address') AS address,json_extract(i.details,'$.mobile') AS mobile,json_extract(i.details,'$.pin') AS pin" : ""}
 FROM allocation a JOIN shipments s USING(carrier,id)
 ${driver ? "JOIN assignments d USING(carrier,id) LEFT JOIN order_info i USING(carrier,id)" : ""}
 WHERE a.branch=? ${driver ? "AND d.driver=?" : ""}
 AND (?='' OR instr(lower(s.id),lower(?)) OR instr(lower(s.name),lower(?)))
 ORDER BY s.date DESC,s.rowid DESC LIMIT 31 OFFSET ?`,
      branch,
      ...(driver ? [user] : []),
      query,
      query,
      query,
      page * 30,
    );
    data.more = data.orders.length > 30;
    data.orders = data.orders.slice(0, 30);
    return data;
  }
  if (op === "ocrAwb") {
    check(booking, 403);
    return store.admin(b, actor);
  }
  if (op === "number" || op === "book") {
    check(booking && branch === b.branch, 403);
    if (op === "book")
      check(
        ["Retail", "Credit", "Online"].includes(b.kind) &&
          (b.kind === "Retail" || b.site),
        403,
      );
  } else {
    check(driver && ["update", "pod"].includes(op), 403);
    const [item] = store.rows(
      "SELECT s.owner,s.status FROM shipments s JOIN assignments d USING(carrier,id) JOIN allocation a USING(carrier,id) WHERE carrier=? AND id=? AND driver=? AND branch=?",
      carrier,
      id,
      user,
      branch,
    );
    check(item, 403);
    if (op === "update")
      check(
        ["Out for delivery", "Delivered", "Undelivered"].includes(b.status) &&
          !["Delivered", "Cancelled", "RTO"].includes(item.status),
        403,
      );
    else check(item.owner !== "@retail" && item.status === "Delivered", 403);
    b = {
      op,
      id,
      carrier,
      user: item.owner,
      status: b.status,
      image: b.image,
      hub: branch,
    };
  }
  const result = await store.admin(b, actor);
  if (op !== "number") {
    if (!b.ocrBookingKey)
      store.sql.exec(
        "INSERT INTO staff_log(actor,action,carrier,id,created) VALUES(?,?,?,?,?)",
        user,
        op === "update" ? b.status : op,
        carrier,
        id,
        new Date().toISOString(),
      );
    store.version = crypto.randomUUID();
  }
  return result;
}
