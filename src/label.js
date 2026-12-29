// Only suggest printed fields. AWB and PIN are strings to preserve leading zeroes.
export function parseLabel(raw) {
  const text = raw
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .trim();
  const out = {};
  const awb = text.match(
    /\b(?:AWB|Docket|Tracking|Consignment|Waybill)(?:\s*(?:No\.?|Number|ID))?[ :#-]+([a-z0-9-]{6,64})\b/i,
  )?.[1];
  if (awb && /\d/.test(awb)) out.id = awb;
  let side = "receiver",
    address = false,
    expectName = false;
  for (let line of text.split("\n")) {
    line = line.trim();
    if (!line) continue;
    if (
      /^(?:AWB|Docket|Tracking|Consignment|Waybill|Reference|Weight|Service|Order|Date|GST|Invoice|Value|Amount|Rate|Charges|COD)\b/i.test(
        line,
      )
    ) {
      address = false;
      expectName = false;
      continue;
    }
    const heading = line.match(
      /^(ship to|deliver to|to|receiver|consignee|from|sender|shipper|consignor|return to)\b[ :.-]*/i,
    );
    if (heading) {
      side = /^(from|sender|shipper|consignor|return to)$/i.test(heading[1])
        ? "sender"
        : "receiver";
      address = false;
      expectName = true;
      line = line.slice(heading[0].length).trim();
    }
    if (!line) continue;
    const sender = side === "sender";
    const key = (k) =>
      sender
        ? {
            mobile: "senderMobile",
            name: "sender",
            address: "senderAddress",
            pin: "senderPin",
          }[k]
        : k;
    const phone = line.match(
      /(?:^|\D)(?:\+?91[ -]?)?([6-9]\d{4}[ -]?\d{5})(?!\d)/,
    );
    if (phone) {
      out[key("mobile")] ??= phone[1].replace(/\D/g, "");
      line = line
        .replace(phone[0], "")
        .replace(/(?:mobile|phone|contact|mob|tel)[\s:.-]*$/i, "")
        .trim();
    }
    const pin = line.match(/\b[1-9]\d{2} ?\d{3}\b/);
    if (pin) {
      out[key("pin")] ??= pin[0].replace(" ", "");
      line = line
        .replace(pin[0], "")
        .replace(/(?:pin(?:\s*code)?|postal code)[\s:.-]*$/i, "")
        .trim();
    }
    if (!line) continue;
    if (/^city\b/i.test(line)) {
      if (!sender) out.destination = line.replace(/^city[ :.-]*/i, "");
      address = false;
      continue;
    }
    if (/^address\b/i.test(line)) {
      address = true;
      expectName = false;
      line = line.replace(/^address[ :.-]*/i, "");
    }
    if (expectName || /^name\b/i.test(line)) {
      out[key("name")] ??= line.replace(/^name[ :.-]*/i, "");
      expectName = false;
      address = true;
    } else if (address && line)
      out[key("address")] = [out[key("address")], line]
        .filter(Boolean)
        .join(", ");
  }
  return out;
}
