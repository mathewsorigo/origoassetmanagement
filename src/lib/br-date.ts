/** Parses dd/mm/aaaa into yyyy-mm-dd; returns "" when the text is not a real date. */
export function parseBrDate(text: string) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim());
  if (!match) return "";
  const [, d, m, y] = match;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  if (date.getUTCDate() !== Number(d) || date.getUTCMonth() !== Number(m) - 1) return "";
  return `${y}-${m}-${d}`;
}
