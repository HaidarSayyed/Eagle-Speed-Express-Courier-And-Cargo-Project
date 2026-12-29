export const ist = (now = new Date()) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(now);
export const shift = (day, n) =>
  new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
export function period(label, today, custom) {
  const first = today.slice(0, 8) + "01";
  const start =
    label === "This Week"
      ? shift(today, -((new Date(today).getUTCDay() + 6) % 7))
      : label === "This Month"
        ? first
        : label === "This Year"
          ? today.slice(0, 4) + "-01"
          : today;
  const [from, to] = label === "Custom" ? custom : [start, today];
  const days = 1 + (Date.parse(to) - Date.parse(from)) / 86400000;
  const prev =
    label === "This Month"
      ? shift(first, -1).slice(0, 8) + "01"
      : label === "This Year"
        ? Number(today.slice(0, 4)) - 1 + "-01-01"
        : label === "This Week"
          ? shift(from, -7)
          : shift(from, -days);
  return {
    from,
    to,
    prev,
    end: [shift(prev, days - 1), shift(from, -1)].sort()[0],
  };
}
export const within = (rows, a, b) =>
  rows.filter((x) => x.date >= a && x.date <= b);
export const total = (rows) =>
  rows.reduce(
    (sum, x) => sum + (x.status === "Cancelled" ? 0 : x.paise || 0),
    0,
  );
export const money = (n) =>
  n == null
    ? "—"
    : (n / 100).toLocaleString("en-IN", {
        style: "currency",
        currency: "INR",
        minimumFractionDigits: n % 100 ? 2 : 0,
      });
export const category = (x) => x.kind || "Credit";
export const failed = (x) =>
  ["Undelivered", "Exception", "RTO", "Cancelled"].includes(x.status);
export const resolved = (x) =>
  ["Delivered", "Cancelled", "RTO"].includes(x.status);
