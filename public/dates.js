export const dates = Array.from({length:28}, (_, i) => {
  const day = new Date(Date.UTC(2026,11,13+i));
  const iso = day.toISOString().slice(0,10);
  const blocked = iso <= '2026-12-17' ? 'Finals' : ['2026-12-24','2026-12-25'].includes(iso) ? (iso.endsWith('24') ? 'Christmas Eve' : 'Christmas Day') : iso >= '2027-01-06' ? 'Classes' : '';
  return {iso, day:day.getUTCDate(), month:day.getUTCMonth() === 11 ? 'Dec' : 'Jan', blocked};
});
export const selectable = new Set(dates.filter(d => !d.blocked).map(d => d.iso));
export function bestOverlap(people) {
  let best = null;
  for(let i=0;i<dates.length-2;i++) {
    const days = dates.slice(i,i+3);
    if(days.some(d => d.blocked)) continue;
    const count = people.filter(p => days.every(d => p.dates.includes(d.iso))).length;
    if(count && (!best || count > best.count)) best = {dates:days.map(d => d.iso),count};
  }
  return best;
}
