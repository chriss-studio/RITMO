export const dayKey = (value) => {
  const d = new Date(value);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const atDay = (key) => new Date(key + "T00:00:00");
export function addDays(key, n) {
  const d = atDay(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}
export function monday(key) {
  return addDays(key, -((atDay(key).getDay() + 6) % 7));
}
export function periodDays(key, view) {
  if (view === "day") return [key];
  if (view === "week")
    return Array.from({ length: 7 }, (_, i) => addDays(monday(key), i));
  const first = key.slice(0, 7) + "-01";
  return Array.from({ length: 42 }, (_, i) => addDays(monday(first), i));
}
export function movePeriod(key, view, n) {
  if (view === "month") {
    const d = atDay(key);
    d.setDate(1);
    d.setMonth(d.getMonth() + n);
    return dayKey(d);
  }
  return addDays(key, n * (view === "week" ? 7 : 1));
}
export function segments(events, key) {
  const start = +atDay(key),
    end = +atDay(addDays(key, 1));
  return events
    .filter(
      (e) =>
        e.start_at &&
        +new Date(e.start_at) < end &&
        +new Date(e.end_at) > start,
    )
    .map((e) => {
      const a = new Date(Math.max(start, +new Date(e.start_at))),
        b = new Date(Math.min(end, +new Date(e.end_at)));
      return {
        event: e,
        start: a.getHours() * 60 + a.getMinutes(),
        end: +b === end ? 1440 : b.getHours() * 60 + b.getMinutes(),
        continuesBefore: +new Date(e.start_at) < start,
        continuesAfter: +new Date(e.end_at) > end,
      };
    })
    .sort((a, b) => a.start - b.start || b.end - a.end);
}
export function layoutSegments(items) {
  const out = [];
  let group = [],
    ends = [],
    groupEnd = -1;
  const flush = () => {
    for (const item of group) out.push({ ...item, columns: ends.length });
    group = [];
    ends = [];
  };
  for (const s of items) {
    if (group.length && s.start >= groupEnd) {
      flush();
      groupEnd = -1;
    }
    let col = ends.findIndex((end) => end <= s.start);
    if (col < 0) col = ends.length;
    ends[col] = s.end;
    group.push({ ...s, column: col });
    groupEnd = Math.max(groupEnd, s.end);
  }
  flush();
  return out;
}
export function reschedule(event, key, minute) {
  const start = atDay(key);
  start.setMinutes(minute);
  const duration = +new Date(event.end_at) - +new Date(event.start_at);
  if (!Number.isFinite(duration) || duration <= 0)
    throw Error("Actividad sin horario válido.");
  return {
    start_at: start.toISOString(),
    end_at: new Date(+start + duration).toISOString(),
  };
}
export function localInput(value) {
  if (!value) return "";
  const d = new Date(value);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}
export function matchesEvent(e, query) {
  return (
    !query ||
    `${e.title} ${e.notes || ""}`
      .toLocaleLowerCase("es")
      .includes(query.toLocaleLowerCase("es"))
  );
}
