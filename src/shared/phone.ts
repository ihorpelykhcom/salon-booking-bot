export function normalizePhone(rawInput: string | null | undefined): string | null {
  const cleaned = String(rawInput ?? '').trim().replace(/[\s()-]/g, '');
  if (!cleaned) return null;

  if (/^0\d{9}$/.test(cleaned)) {
    return `+38${cleaned}`;
  }
  // Ukrainian without leading plus: 380XXXXXXXXX -> +380XXXXXXXXX
  if (/^380\d{9}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  // Standard international E.164 (with or without leading plus)
  if (/^\+?\d{10,15}$/.test(cleaned)) {
    return cleaned.startsWith('+') ? cleaned : `+${cleaned}`;
  }
  return null;
}
