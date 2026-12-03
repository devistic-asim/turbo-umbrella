/**
 * Phone numbers keep the text the user typed (`raw`).
 * `e164` is filled only when the number is unambiguous.
 * Pakistan (+92) is assumed for national numbers that start with the trunk 0,
 * for 10-digit mobiles that start with 3, and for digits that already start with 92.
 */

const EXT_RE = /(?:^|\s)(?:ext\.?|extension|x)\s*(\d+)\s*$/i;

export function normalizePhone(input) {
  const raw = String(input ?? '').trim();
  const extMatch = raw.match(EXT_RE);
  const extension = extMatch ? extMatch[1] : '';
  const main = extMatch ? raw.slice(0, extMatch.index).trim() : raw;
  const hasPlus = main.startsWith('+');
  const digits = main.replace(/\D/g, '');
  const e164 = toE164(digits, hasPlus);
  const whatsappDigits = e164 ? e164.slice(1) : '';
  const tel = e164
    ? `${e164}${extension ? `;ext=${extension}` : ''}`
    : '';
  return { raw, e164, digits, extension, tel, whatsappDigits };
}

function toE164(digits, hasPlus) {
  if (!digits) return '';
  if (hasPlus) {
    return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : '';
  }
  if (digits.startsWith('00')) {
    const rest = digits.slice(2);
    return rest.length >= 8 && rest.length <= 15 ? `+${rest}` : '';
  }
  if (digits.startsWith('92') && digits.length >= 11 && digits.length <= 13) {
    return `+${digits}`;
  }
  // 03XX XXXXXXX — Pakistani mobile with trunk prefix.
  if (/^03\d{9}$/.test(digits)) return `+92${digits.slice(1)}`;
  // 3XX XXXXXXX — same mobile without the trunk 0.
  if (/^3\d{9}$/.test(digits)) return `+92${digits}`;
  // Other national numbers with a trunk 0 (landlines such as 021…).
  if (/^0\d{9,10}$/.test(digits)) return `+92${digits.slice(1)}`;
  return '';
}

export function formatE164(e164) {
  if (!e164) return '';
  if (/^\+923\d{9}$/.test(e164)) {
    const n = e164.slice(3);
    return `+92 ${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`;
  }
  if (/^\+92\d{8,11}$/.test(e164)) {
    const n = e164.slice(3);
    const area = n.length > 8 ? 2 : n.length;
    return `+92 ${n.slice(0, area)} ${n.slice(area)}`;
  }
  return e164;
}

export function phoneDisplay(phone) {
  if (!phone) return '';
  return formatE164(phone.e164) || phone.raw || '';
}

/** WhatsApp links need a country code. Landlines labeled home or work are skipped unless they are Pakistani mobiles. */
export function whatsappHref(phone) {
  const digits = phone?.whatsappDigits || String(phone?.e164 || '').replace(/\D/g, '');
  if (!phone?.e164 || !digits) return '';
  const label = String(phone.label || '').toLowerCase();
  const pkMobile = phone.e164.startsWith('+923');
  const labeledLandline = label === 'home' || label === 'work' || label === 'fax';
  if (labeledLandline && !pkMobile) return '';
  return `https://wa.me/${digits}`;
}

export function telHref(phone) {
  if (phone?.tel) return `tel:${phone.tel}`;
  if (!phone?.e164) return '';
  return `tel:${phone.e164}${phone.extension ? `;ext=${phone.extension}` : ''}`;
}

export function phoneKey(phone) {
  if (!phone) return '';
  if (phone.e164) return phone.e164;
  const digits = phone.digits || String(phone.raw || '').replace(/\D/g, '');
  return digits.length >= 8 ? digits : '';
}
