// Currency is integer paise, weight is grams. Lower priority cards are fallbacks.
export function quote(cards, order) {
  const matches = cards.filter(
    (r) =>
      r.account === order.user &&
      (!r.site || r.site === +order.site) &&
      (!r.department || r.department === order.department) &&
      r.carrier === order.carrier &&
      r.mode === order.mode &&
      r.service === order.service &&
      r.type === order.type &&
      r.start <= order.date &&
      (!r.city || r.city === order.destination?.trim().toLowerCase()),
  );
  function priority(x) {
    return (x.site ? 4 : 0) + (x.department ? 2 : 0) + (x.city ? 1 : 0);
  }
  const card = matches.sort(
    (a, b) =>
      priority(b) - priority(a) || b.start.localeCompare(a.start) || b.n - a.n,
  )[0];
  if (!card || !Number.isSafeInteger(+order.grams) || +order.grams <= 0)
    return null;
  return {
    card: card.n,
    paise:
      card.base +
      Math.ceil(Math.max(0, +order.grams - card.first) / card.step) *
        card.extra,
  };
}
export function freight({ grams, length, width, height, divisor, rate }) {
  if (
    ![grams, divisor, length, width, height, rate].every(
      (x) => Number.isFinite(x) && x >= 0 && x <= 1e9,
    ) ||
    !grams ||
    !divisor ||
    ![0, 3].includes([length, width, height].filter(Boolean).length)
  )
    return null;
  const billable = Math.max(
    grams,
    Math.ceil((length * width * height * 1000) / divisor),
  );
  const amount = Math.round((billable * rate) / 1000);
  return Number.isSafeInteger(amount) ? { billable, amount } : null;
}
