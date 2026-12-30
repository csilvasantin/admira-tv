// No personal identity is collected; aliases label one QR session only.
export function madridDay(now) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(now));
  const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
export function cleanAlias(value) {
  if (value == null || value === '') return '';
  if (typeof value !== 'string' || value.length > 80) return null;
  const alias = value.normalize('NFC').trim().replace(/ +/g, ' ');
  return [...alias].length <= 20 && /^[\p{L}\p{N} _-]*$/u.test(alias) ? alias : null;
}
export function rankRows(rows) {
  return Object.values(rows).sort((a,b) => b.points - a.points || a.joined - b.joined || a.number - b.number)
    .slice(0,100).map((r,i) => ({ rank:i+1, alias:r.alias, number:r.number, points:r.points }));
}
