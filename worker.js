export const carriers = [
  "Eagle Speed",
  "Shree Maruti",
  "DTDC",
  "Delhivery",
  "Shree Anjani",
];
export const statuses = [
  "Booked",
  "Ready for dispatch",
  "Dispatched",
  "In transit",
  "Out for delivery",
  "Delivered",
  "Exception",
  "Undelivered",
  "RTO",
  "Cancelled",
];
const pin = /^[1-9]\d{5}$/,
  awb = /^[A-Za-z0-9-]{1,64}$/;
function check(ok, status = 502) {
  if (!ok) throw status;
}
export function clean(s) {
  check(
    typeof s === "string" &&
      s.length <= 200 &&
      !/\d\s*(?:kg|g|grams?|kilograms?|lbs?|kgs?|gm|gms|mg)\b|weight/i.test(s),
  );
  return s;
}
function item(r) {
  check(
    carriers.includes(r.carrier) &&
      awb.test(r.id) &&
      typeof r.id === "string" &&
      statuses.includes(r.status) &&
      typeof r.dispatched === "boolean",
  );
  return {
    id: r.id,
    carrier: r.carrier,
    status: r.status,
    dispatched: r.dispatched,
  };
}
export async function handle(request, call, dev = false) {
  let action = new URL(request.url).pathname.slice(5),
    start = Date.now(),
    outcome = "error";
  function reply(data, status = 200, cookie) {
    const headers = { "Cache-Control": "no-store" };
    if (cookie !== undefined)
      headers["Set-Cookie"] =
        "session=" +
        cookie +
        "; Path=/api; HttpOnly; SameSite=Strict; Max-Age=" +
        (cookie ? 28800 : 0) +
        (dev ? "" : "; Secure");
    return Response.json(data, { status, headers });
  }
  try {
    check(
      request.method === "POST" &&
        request.headers.get("content-type") === "application/json",
      400,
    );
    const token = request.headers
      .get("cookie")
      ?.match(/(?:^|; *)session=([\w.-]+)/)?.[1];
    const {
      user,
      password,
      id,
      carrier,
      from,
      to,
      query,
      count,
      key,
      site,
      department,
    } = await request.json();
    const run = (args, auth = false) =>
      call(action, args, auth ? token : undefined);
    switch (action) {
      case "login":
      case "recover": {
        check(
          typeof user === "string" && user.trim() && user.length <= 100,
          400,
        );
        if (action === "recover") {
          await run({ user });
          return reply({ ok: true });
        }
        check(typeof password === "string" && password.length <= 256, 400);
        const r = await call(action, { user, password }, token);
        check(/^[\w.-]{16,3000}$/.test(r.token));
        return reply({}, 200, r.token);
      }
      case "logout":
        if (token) await run({}, true);
        return reply({}, 200, "");
      case "pod": {
        check(token, 401);
        check(
          typeof id === "string" && awb.test(id) && carriers.includes(carrier),
          400,
        );
        const { image } = await run({ carrier, id }, true);
        check(
          typeof image === "string" &&
            image.startsWith("data:image/jpeg;base64,"),
        );
        return reply({ image });
      }
      case "bookings": {
        check(token, 401);
        check(
          [from, to].every((x) => /^\d{4}-\d\d-\d\d$/.test(x)) && from <= to,
          400,
        );
        const r = await run({ from, to }, true);
        return reply({
          company: clean(r.company),
          locations: (r.locations || []).map((x) => ({
            site: x.site,
            branch: clean(x.branch),
            location: clean(x.location),
            departments: x.departments.map(clean),
          })),
          user: clean(r.user),
          rows: r.rows
            .filter((x) => x.owner === r.user && x.date >= from && x.date <= to)
            .map((x) => ({
              ...item(x),
              date: clean(x.date),
              ...(x.branch
                ? {
                    site: x.site,
                    branch: clean(x.branch),
                    location: clean(x.location || ""),
                    department: clean(x.department || ""),
                  }
                : {}),
              deliveredAt:
                x.status === "Delivered" && x.deliveredAt
                  ? new Date(x.deliveredAt).toISOString()
                  : null,
              hasPod: x.status === "Delivered" && !!x.hasPod,
              name: clean(x.name),
              destination: clean(x.destination),
              type: clean(x.type),
              service: clean(x.service),
            })),
        });
      }
      case "pickup": {
        check(token, 401);
        check(
          Number.isSafeInteger(count) &&
            count > 0 &&
            typeof key === "string" &&
            /^[a-f0-9-]{36}$/.test(key),
          400,
        );
        check(
          (site == null || (Number.isSafeInteger(site) && site > 0)) &&
            (department === undefined || typeof department === "string"),
          400,
        );
        const r = await run({ count, key, site, department }, true);
        check(r.accepted === true && r.key === key && r.count === count);
        outcome = "accepted";
        return reply({ accepted: true });
      }
      case "pin":
        check(pin.test(to) && (!from || pin.test(from)), 400);
        {
          const r = await run({ to, from });
          check(typeof r.covered === "boolean");
          return reply({
            covered: r.covered,
            estimate:
              r.covered && from && r.estimate ? clean(r.estimate) : null,
          });
        }
      case "network":
        check(
          typeof query === "string" && query.trim() && query.length <= 100,
          400,
        );
        return reply(
          (await run({ query })).map((x) => ({
            name: clean(x.name),
            address: clean(x.address),
            phone: clean(x.phone),
          })),
        );
      case "track": {
        check(
          typeof id === "string" &&
            awb.test(id) &&
            (!carrier || carriers.includes(carrier)),
          400,
        );
        const rows = (await run({ id, carrier })).filter(
          (x) =>
            x.id === id &&
            (!carrier || carrier === x.carrier) &&
            carriers.includes(x.carrier),
        );
        if (!rows.length) {
          outcome = "missing";
          return reply({ missing: true });
        }
        if (rows.length > 1) {
          const choices = [...new Set(rows.map((x) => x.carrier))];
          check(choices.length === rows.length);
          outcome = "ambiguous";
          return reply({ choices });
        }
        const r = rows[0],
          events = r.events
            .map((e) => {
              check(
                statuses.includes(e.status) &&
                  Number.isFinite(Date.parse(e.time)),
              );
              return {
                status: e.status,
                hub: e.hub ? clean(e.hub) : null,
                time: new Date(e.time).toISOString(),
              };
            })
            .sort((a, b) => b.time.localeCompare(a.time));
        check(events.length && events[0].status === r.status);
        const result = { ...item(r), events, saved: r.saved === true };
        outcome = result.saved ? "saved" : result.carrier;
        return reply(result);
      }
      default:
        throw 404;
    }
  } catch (e) {
    return reply(
      {},
      [400, 401, 403, 404, 409, 422, 429].includes(e) ? e : 503,
      action === "logout" ? "" : undefined,
    );
  } finally {
    if (!dev && ["track", "pickup"].includes(action))
      console.log(
        JSON.stringify({ action, outcome, elapsed: Date.now() - start }),
      );
  }
}
export async function upstream(env, action, args, session) {
  check(env.OPS_URL?.startsWith("https://") && env.OPS_TOKEN);
  const res = await fetch(env.OPS_URL + "/" + action, {
    method: "POST",
    redirect: "error",
    headers: {
      Authorization: "Bearer " + env.OPS_TOKEN,
      "Content-Type": "application/json",
      ...(session ? { "X-Session": session } : {}),
    },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(4800),
  });
  check(res.ok, res.status);
  return res.json();
}
