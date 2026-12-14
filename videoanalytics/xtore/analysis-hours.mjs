export const ANALYSIS_HOURS = {start: 9, end: 21};
const madridHour = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Madrid', hour: 'numeric', hourCycle: 'h23',
});

export function inAnalysisHours(now) {
  const hour = Number(madridHour.format(now));
  return hour >= ANALYSIS_HOURS.start && hour < ANALYSIS_HOURS.end;
}
