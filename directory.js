import { branches } from "./branches.js";
import { carriers, clean } from "./worker.js";
function check(ok, code = 400) {
  if (!ok) throw code;
}
export function initialize(sql) {
  sql.exec(`
 CREATE TABLE IF NOT EXISTS sites(site INTEGER PRIMARY KEY,account TEXT REFERENCES clients(user),branch TEXT NOT NULL,location TEXT COLLATE NOCASE NOT NULL,address TEXT NOT NULL,UNIQUE(account,branch,location));
 CREATE TABLE IF NOT EXISTS teams(site INTEGER REFERENCES sites(site),department TEXT COLLATE NOCASE,PRIMARY KEY(site,department));
 CREATE TABLE IF NOT EXISTS access_scope(user TEXT PRIMARY KEY REFERENCES clients(user),site INTEGER NOT NULL REFERENCES sites(site),department TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS allocation(carrier TEXT,id TEXT,branch TEXT NOT NULL,site INTEGER REFERENCES sites(site),department TEXT NOT NULL,PRIMARY KEY(carrier,id),FOREIGN KEY(carrier,id) REFERENCES shipments(carrier,id));
 CREATE INDEX IF NOT EXISTS site_filter ON allocation(site,department);
 CREATE TABLE IF NOT EXISTS mappings(branch TEXT,carrier TEXT,franchise TEXT COLLATE NOCASE,external TEXT COLLATE NOCASE,site INTEGER REFERENCES sites(site),department TEXT,PRIMARY KEY(branch,carrier,franchise,external));
 CREATE TABLE IF NOT EXISTS pickup_sites(user TEXT,key TEXT,site INTEGER REFERENCES sites(site),department TEXT,PRIMARY KEY(user,key),FOREIGN KEY(user,key) REFERENCES pickups(user,key));
 CREATE TABLE IF NOT EXISTS counters(prefix TEXT PRIMARY KEY,seq INTEGER);
 CREATE TABLE IF NOT EXISTS branch_details(branch TEXT PRIMARY KEY,pin TEXT,address TEXT);
 `);
}
export function directory(store) {
  return {
    sites: store.rows("SELECT * FROM sites ORDER BY location"),
    teams: store.rows("SELECT * FROM teams ORDER BY department"),
    mappings: store.rows("SELECT * FROM mappings"),
    offices: store.rows("SELECT * FROM branch_details"),
    logins: store.rows(
      "SELECT a.*,s.account,c.enabled,c.recovery FROM access_scope a JOIN sites s USING(site) JOIN clients c USING(user)",
    ),
  };
}
function label(value) {
  check(
    typeof value === "string" && value.trim().length > 0 && value.length <= 90,
  );
  return clean(value.trim());
}
export function scope(store, site, department = "") {
  const [row] = store.rows(
    "SELECT s.*,c.company FROM sites s JOIN clients c ON s.account=c.user WHERE site=?",
    site,
  );
  check(row && typeof department === "string");
  if (department)
    check(
      store.rows(
        "SELECT 1 FROM teams WHERE site=? AND department=? COLLATE BINARY",
        site,
        department,
      ).length,
    );
  return row;
}
export function manage(store, b) {
  const { op, site, branch, department = "", carrier } = b;
  const sql = store.sql;
  if (op === "office") {
    check(
      branches.includes(branch) &&
        /^[1-9]\d{5}$/.test(b.pin) &&
        b.address?.trim() &&
        b.address.length <= 500,
    );
    sql.exec(
      "INSERT OR REPLACE INTO branch_details VALUES(?,?,?)",
      branch,
      b.pin,
      b.address.trim(),
    );
  } else if (op === "site") {
    check(
      branches.includes(branch) && b.address?.trim() && b.address.length <= 500,
    );
    check(
      store.rows(
        "SELECT 1 FROM clients WHERE user=? AND enabled=1 AND user NOT IN (SELECT user FROM access_scope)",
        b.account,
      ).length,
    );
    check(
      sql.exec(
        "INSERT OR IGNORE INTO sites(account,branch,location,address) VALUES(?,?,?,?)",
        b.account,
        branch,
        label(b.location),
        b.address.trim(),
      ).rowsWritten,
      409,
    );
  } else if (op === "team") {
    scope(store, site);
    check(
      sql.exec(
        "INSERT OR IGNORE INTO teams VALUES(?,?)",
        site,
        label(department),
      ).rowsWritten,
      409,
    );
  } else if (op === "map") {
    const loc = scope(store, site, department);
    check(carriers.includes(carrier) && carrier !== "Eagle Speed");
    check(
      sql.exec(
        "INSERT OR IGNORE INTO mappings VALUES(?,?,?,?,?,?)",
        loc.branch,
        carrier,
        label(b.franchise),
        label(b.external),
        site,
        department,
      ).rowsWritten,
      409,
    );
  } else if (op === "unmap") {
    check(
      sql.exec(
        "DELETE FROM mappings WHERE site=? AND carrier=? AND franchise=? AND external=?",
        site,
        carrier,
        b.franchise,
        b.external,
      ).rowsWritten,
      404,
    );
  } else if (op === "allocate") {
    const [x] = store.rows(
      "SELECT owner FROM shipments WHERE carrier=? AND id=?",
      carrier,
      b.id,
    );
    check(x, 404);
    check(
      !store.rows(
        "SELECT 1 FROM allocation WHERE carrier=? AND id=?",
        carrier,
        b.id,
      ).length,
      409,
    );
    allocate(store, b, x.owner);
  } else if (op === "number") {
    check(branches.includes(branch));
    const prefix =
      new Date(Date.now() + 19800000).toISOString().slice(2, 4) +
      "0" +
      (branches.indexOf(branch) + 1);
    let id;
    do {
      const [row] = store.rows(
        "INSERT INTO counters VALUES(?,1) ON CONFLICT(prefix) DO UPDATE SET seq=seq+1 RETURNING seq",
        prefix,
      );
      id = prefix + String(row.seq).padStart(10, "0");
    } while (
      store.rows(
        "SELECT 1 FROM shipments WHERE carrier='Eagle Speed' AND id=?",
        id,
      ).length
    );
    return { id };
  } else return null;
  return { ok: true };
}
export function allocate(store, b, user) {
  const { branch, site = null, department = "" } = b;
  check(branches.includes(branch));
  if (site) {
    const loc = scope(store, site, department);
    check(loc.account === user && loc.branch === branch);
    check(
      department ||
        !store.rows("SELECT 1 FROM teams WHERE site=?", site).length,
    );
  } else {
    check(
      !department &&
        !store.rows("SELECT 1 FROM sites WHERE account=?", user).length,
    );
  }
  store.sql.exec(
    "INSERT INTO allocation VALUES(?,?,?,?,?)",
    b.carrier,
    b.id,
    branch,
    site,
    department,
  );
}
