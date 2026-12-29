import { branches } from "./branches.js";
import { carriers, clean } from "./worker.js";
import { scope } from "./directory.js";
import { freight } from "./tariffs.js";
function check(ok) {
  if (!ok) throw 400;
}
export function initCosts(sql) {
  sql.exec(`
 CREATE TABLE IF NOT EXISTS cards(n INTEGER PRIMARY KEY,account TEXT REFERENCES clients(user),site INTEGER REFERENCES sites(site),department TEXT,carrier TEXT,mode TEXT,service TEXT,type TEXT,city TEXT,start TEXT,first INTEGER,base INTEGER,step INTEGER,extra INTEGER);
 CREATE TABLE IF NOT EXISTS vendors(n INTEGER PRIMARY KEY,branch TEXT,name TEXT COLLATE NOCASE,cycle TEXT,UNIQUE(branch,name));
 CREATE TABLE IF NOT EXISTS costs(carrier TEXT,id TEXT,kind TEXT,vendor INTEGER REFERENCES vendors(n),ref TEXT,amount INTEGER,calc TEXT,PRIMARY KEY(carrier,id,kind),FOREIGN KEY(carrier,id) REFERENCES shipments(carrier,id));
 `);
}
export function costs(store, b) {
  if (b.op === "card") {
    const {
      account,
      site,
      department,
      carrier,
      mode,
      service,
      type,
      city,
      start,
      first,
      base,
      step,
      extra,
    } = b;
    if (site) check(scope(store, site, department).account === account);
    else
      check(
        department === "" &&
          store.rows(
            "SELECT user FROM clients WHERE user=? AND enabled=1 AND user NOT IN (SELECT user FROM access_scope)",
            account,
          ).length,
      );
    check(
      carriers.includes(carrier) &&
        ["Air", "Surface", "Bus", "Train"].includes(mode) &&
        ["Standard", "Fastrack"].includes(service) &&
        ["DOX", "NON-DOX"].includes(type),
    );
    check(
      [first, base, step, extra].every(
        (x) => Number.isSafeInteger(x) && x >= 0 && x <= 1e10,
      ) &&
        first &&
        step &&
        /^\d{4}-\d\d-\d\d$/.test(start) &&
        new Date(start).toISOString().startsWith(start),
    );
    store.sql.exec(
      "INSERT INTO cards VALUES(NULL,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      account,
      site,
      department,
      carrier,
      mode,
      service,
      type,
      clean(city).trim().toLowerCase(),
      start,
      first,
      base,
      step,
      extra,
    );
  } else if (b.op === "vendor") {
    check(
      branches.includes(b.branch) &&
        clean(b.name).trim() &&
        ["Daily", "Weekly", "Monthly"].includes(b.cycle),
    );
    if (
      !store.sql.exec(
        "INSERT OR IGNORE INTO vendors VALUES(NULL,?,?,?)",
        b.branch,
        b.name.trim(),
        b.cycle,
      ).rowsWritten
    )
      throw 409;
  } else if (b.op === "cost") {
    const { carrier, id, kind, ref } = b;
    check(
      [
        "Co-Loader",
        "Courier cost",
        "Porter pickup",
        "Porter delivery",
        "Other",
      ].includes(kind) &&
        typeof ref === "string" &&
        ref.length <= 120,
    );
    const [row] = store.rows(
      "SELECT branch FROM allocation WHERE carrier=? AND id=?",
      carrier,
      id,
    );
    check(row);
    let amount = b.amount,
      calc = null,
      vendor = null;
    if (kind === "Co-Loader") {
      vendor = b.vendor;
      check(
        store.rows(
          "SELECT 1 FROM vendors WHERE n=? AND branch=?",
          vendor,
          row.branch,
        ).length,
      );
      const result = freight(b.calc);
      check(result);
      amount = result.amount;
      calc = JSON.stringify({ ...b.calc, billable: result.billable });
    }
    check(Number.isSafeInteger(amount) && amount >= 0);
    store.sql.exec(
      "INSERT OR REPLACE INTO costs VALUES(?,?,?,?,?,?,?)",
      carrier,
      id,
      kind,
      vendor,
      ref,
      amount,
      calc,
    );
  } else return null;
  return { ok: true };
}
