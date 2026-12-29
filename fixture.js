import { carriers, statuses } from "./worker.js";
const sessions = new Map();
export const pickups = new Map();
export const records = carriers.flatMap((carrier, c) =>
  Array.from({ length: 10 }, (_, i) => {
    const time = new Date(Date.now() - i * 86400000).toISOString(),
      status = statuses[i % 7];
    return {
      carrier,
      id: i === 9 ? "00099" : ["ES", "SM", "D", "00", "SA"][c] + "000" + i,
      owner: i === 8 ? "beta" : "alpha",
      name: [
        "Riya Shah",
        "Neel Kumar",
        "Aarav Mehta",
        "Meera Roy",
        "Asha Singh",
      ][c],
      date: time.slice(0, 10),
      destination: ["Mumbai", "Pune", "Delhi", "Surat", "Jaipur"][c],
      type: "NON-DOX",
      service: "Standard",
      status,
      dispatched: i % 7 >= 2,
      events: [{ time, status, remarks: "500 g" }],
      weight: 500,
      saved: i === 7,
    };
  }),
);
export async function fixture(action, b, token) {
  const user = sessions.get(token);
  switch (action) {
    case "login":
      if (!["alpha", "beta"].includes(b.user) || b.password !== "test-only")
        throw 401;
      token = crypto.randomUUID();
      sessions.set(token, b.user);
      return { token };
    case "logout":
      sessions.delete(token);
      return {};
    case "recover":
      return {};
    case "track":
      if (b.id === "OFFLINE") throw 503;
      return records;
    case "network":
      return [
        "Andheri Cargo Hub",
        "Andheri East",
        "Surat Central",
        "Pune North",
      ]
        .filter((s) => s.toLowerCase().includes(b.query.toLowerCase()))
        .map((name) => ({
          name,
          address: "Test centre, Example Road",
          phone: "0000000000",
        }));
    case "pin":
      return {
        covered: ["400001", "395001", "411001"].includes(b.to),
        estimate: "2–3 working days",
      };
  }
  if (!user) throw 401;
  if (action === "bookings")
    return {
      company: user === "alpha" ? "Alpha Trading" : "Beta Stores",
      user,
      rows: records,
    };
  if (user === "beta") throw 422;
  const k = user + b.key;
  if (!pickups.has(k)) pickups.set(k, { ...b, accepted: true });
  return pickups.get(k);
}
