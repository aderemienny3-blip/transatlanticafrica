/** ISO 8601 week label, e.g. 2026-W48 */
export function isoWeek(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Which rituals are due on this date. Weekly "day" is 1 (Mon) to 7 (Sun); monthly/quarterly "day" is day of month. */
export function dueToday(cadence, date = new Date()) {
  const dow = date.getUTCDay() || 7;
  const dom = date.getUTCDate();
  const month = date.getUTCMonth() + 1;
  return cadence.filter((c) => {
    if (c.every === 'daily') return true;
    if (c.every === 'weekly') return dow === c.day;
    if (c.every === 'monthly') return dom === c.day;
    if (c.every === 'quarterly') return dom === c.day && (c.month ?? []).includes(month);
    return false;
  });
}
