export const labelFields = {
  id: "AWB number",
  name: "Receiver",
  address: "Receiver address",
  pin: "Receiver PIN",
  mobile: "Receiver mobile",
  destination: "Destination city",
  sender: "Sender",
  senderAddress: "Sender address",
  senderMobile: "Sender mobile",
  senderPin: "Sender PIN",
};

const to = /^(?:ship to|deliver to|to|receiver|consignee)\b[\s:,.–-]*/i;
const from =
  /^(?:ship from|return to|from|sender|shipper|consignor)\b[\s:,.–-]*/i;
const other =
  /^(?:billing|bill to|invoic\w*|order|reference|description|product|item|size|gst|state code|date|service|weight|value|amount|cod|rate|charges?|e-mail|email|website|www\.|thank you|handle with care)\b/i;
const blocked =
  /\b(?:cod|cash on delivery|price|amount|charges?|rate|invoice|gstin|declared value|freight|payable|mrp|rupees)\b|[₹$]/i;
const phone = /(?<![\d\w])(?:\+91[ .-]*)?([6-9]\d{4}[ .-]?\d{5})(?!\w|\d)/g;
const pin = /(?<!\w)([1-9]\d{2}[ ]?\d{3})(?!\w)/g;
const identifier =
  /^(?:AWB|Docket|Tracking|Consignment|Waybill|C\.?\s*N\.?(?=\s*No))\s*(?:(?:No\.?|Number|ID)\s*)?[:#.–-]*\s*([A-Za-z0-9][A-Za-z0-9-]{5,63})\s*$/i;
const idHeading =
  /^(?:AWB|Docket|Tracking|Consignment|Waybill|C\.?\s*N\.?\s*No)\b/i;
const contactHeading =
  /^(?:(?:mobile|phone|contact|mob|telephone|tel|cell)(?:\s*(?:no\.?|number))?)\b[ .:–-]*/i;
const pinHeading = /^(?:pin\s*(?:code)?|pincode)\b[ .:–-]*/i;
const cityHeading = /^(?:city|destination(?: city)?)\b[ .:–-]*/i;
const addressHeading = /^address\b[ .:–-]*/i;
const nameHeading = /^(?:name|attn\.?|attention|kind attn\.?)\b[ .:–-]*/i;
const letters = /[A-Za-z]{2}/;
const sticker =
  /^(?:shree maruti|maruti|dtdc|delhivery|eagle speed express|mumbai chakala hub|speed post|ems|(?:infinite possibilities|since 19)\b.*)[ .!®]*$/i;
const tidy = (value) => value.trim().replace(/^[|\s,;:]+|[|\s,;:]+$/g, "");
const unique = (values) => {
  const found = [...new Set(values.filter(Boolean))];
  return found.length === 1 ? found[0] : null;
};

export function validAwb(value, carrier, retail) {
  return carrier === "Shree Maruti"
    ? (retail ? /^(?:\d{11}|\d{14})$/ : /^\d{14}$/).test(value)
    : /^[A-Za-z0-9-]{1,64}$/.test(value);
}

function roleBlock(lines, heading, opposite) {
  const heads = lines.filter((line) => heading.test(line.text));
  if (heads.length !== 1) return [];
  const start = heads[0];
  const others = lines.filter((line) => opposite.test(line.text));
  const side = others.find(
    (line) =>
      Math.abs(line.x - start.x) > 0.25 &&
      Math.abs(line.y - start.y) < Math.max(0.09, start.height * 4),
  );
  const next = side ? null : others.find((line) => line.y > start.y);
  function inColumn(line) {
    if (!side) return line.x >= start.x - 0.16 && line.x <= start.x + 0.24;
    return side.x > start.x
      ? line.x < side.x - 0.035 && line.right < side.x + 0.09
      : line.x >= start.x - 0.075;
  }
  const block = [];
  for (const line of lines) {
    if (line === start) {
      const text = tidy(line.text.replace(heading, ""));
      if (text) block.push(text);
      continue;
    }
    if (
      line.y <= start.y + start.height * 0.28 ||
      (next && line.y >= next.y) ||
      !inColumn(line)
    )
      continue;
    if (other.test(line.text) || idHeading.test(line.text)) break;
    if (
      opposite.test(line.text) ||
      /\s(?:ship to|deliver to|ship from|sender|receiver|from)\s*:/i.test(
        line.text,
      )
    )
      break;
    block.push(line.text);
  }
  return block;
}

function blockFields(block) {
  let name = null,
    addressForced = false,
    contactReached = false,
    unsafeAddress = false;
  const address = [],
    phones = [],
    pins = [],
    cities = [];
  const indianAddress = block.some((line) => /\bindia[ .]*$/i.test(line));
  for (const original of block) {
    const line = tidy(original);
    if (sticker.test(line) && (name || address.length)) continue;
    if (blocked.test(line)) {
      unsafeAddress = true;
      break;
    }
    const telephone = [...line.matchAll(phone)];
    const postal = [...line.matchAll(pin)];
    phones.push(...telephone.map((match) => match[1].replace(/\D/g, "")));
    if (contactHeading.test(line) || telephone.length) {
      const markedPin = line.match(
        /\b(?:pin\s*(?:code)?|pincode)\s*[:.–-]?\s*([1-9]\d{2} ?\d{3})(?!\w)/i,
      );
      if (markedPin) pins.push(markedPin[1].replaceAll(" ", ""));
      contactReached = true;
      continue;
    }
    const city = tidy(line.replace(cityHeading, ""));
    if (cityHeading.test(line)) {
      if (/^[A-Za-z][A-Za-z .'-]{1,63}$/.test(city)) cities.push(city);
      continue;
    }
    if (pinHeading.test(line)) {
      pins.push(...postal.map((match) => match[1].replaceAll(" ", "")));
      continue;
    }
    const explicitlyAddress = addressHeading.test(line);
    if (explicitlyAddress) addressForced = true;
    const explicitlyName = nameHeading.test(line);
    const value = tidy(
      line.replace(nameHeading, "").replace(addressHeading, ""),
    );
    if (!value) continue;
    if (
      !name &&
      !addressForced &&
      !contactReached &&
      /^[A-Za-z][A-Za-z0-9 &.'()/,-]{1,95}$/.test(value) &&
      (explicitlyName ||
        !/\b(?:road|street|plot|sector|flat|floor|lane|district|estate|colony|pin)\b/i.test(
          value,
        )) &&
      !postal.length
    ) {
      name = value;
      continue;
    }
    if (contactReached || (!name && !addressForced)) continue;
    // A separate country line establishes the format for a leading postal code.
    const final = postal.at(-1);
    const trailingPin =
      final &&
      /^[ .,-]*(?:(?:India|Haryana|Tamil Nadu|Maharashtra|Delhi|Telangana|Karnataka|Kerala|Andhra Pradesh|Uttar Pradesh)[ .,-]*)*$/i.test(
        line.slice(final.index + final[0].length),
      ) &&
      (letters.test(line.slice(0, final.index)) || address.length > 0);
    const leadingPin =
      indianAddress &&
      address.length &&
      postal.length === 1 &&
      final.index === 0 &&
      /^[ ,.-]+[A-Za-z][A-Za-z .,'-]*$/.test(line.slice(final[0].length));
    if (trailingPin || leadingPin) pins.push(final[1].replaceAll(" ", ""));
    const addressText = tidy(
      trailingPin || leadingPin
        ? value
            .replace(final[0], "")
            .replace(/[\s–-]+(?=,|\.)/g, "")
            .replace(/[\s.–-]+$/, "")
        : value,
    );
    if (addressText && letters.test(addressText)) address.push(addressText);
  }
  const fullAddress = address.join(", ");
  return {
    name,
    address:
      !unsafeAddress &&
      fullAddress.length >= 6 &&
      fullAddress.length <= 400 &&
      !/\b(?:https?|www)\b/i.test(fullAddress) &&
      !fullAddress.includes("@")
        ? fullAddress
        : null,
    pin: /\b(?:China|USA|Germany|Luxembourg|Ireland|United Kingdom|Hong Kong)\b/i.test(
      fullAddress,
    )
      ? null
      : unique(pins),
    mobile: unique(phones),
    destination: unique(cities),
  };
}

export function extractLabel(input, { retail, carrier }) {
  const lines = input
    .filter((line) => line.score >= 0.88 && line.minimum >= 0.48)
    .map((line) => ({ ...line, text: tidy(line.text) }))
    .filter((line) => line.text)
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const candidates = [];
  for (const [index, line] of lines.entries()) {
    const direct = line.text.match(identifier)?.[1];
    if (direct) {
      candidates.push(direct);
    } else if (idHeading.test(line.text) && !/\d/.test(line.text)) {
      const next = lines[index + 1];
      if (
        next &&
        next.y - line.y > 0 &&
        next.y - line.y <= line.height * 2.8 &&
        Math.abs(next.x - line.x) < 0.11 &&
        /^[A-Za-z0-9-]{6,64}$/.test(next.text)
      )
        candidates.push(next.text);
    }
  }
  const awb = unique(candidates.filter((value) => /\d/.test(value)));
  const receiver = blockFields(roleBlock(lines, to, from));
  const sender = retail ? blockFields(roleBlock(lines, from, to)) : null;
  return {
    id: awb && validAwb(awb, carrier, retail) ? awb : null,
    ...receiver,
    ...(sender && {
      sender: sender.name,
      senderAddress: sender.address,
      senderPin: sender.pin,
      senderMobile: sender.mobile,
    }),
  };
}
