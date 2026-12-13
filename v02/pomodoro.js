export const DEFAULT_POMODORO = Object.freeze({
  enabled: false,
  focus: 25,
  short: 5,
  long: 15,
  cycles: 4,
});
export function pomodoroConfig(value = {}) {
  const c = { ...DEFAULT_POMODORO, ...value };
  for (const k of ["focus", "short", "long"])
    if (!Number.isInteger(+c[k]) || +c[k] < 1 || +c[k] > 180)
      throw Error("Los tiempos Pomodoro deben ser de 1 a 180 minutos.");
  if (!Number.isInteger(+c.cycles) || +c.cycles < 2 || +c.cycles > 12)
    throw Error("Los ciclos deben ser de 2 a 12.");
  return {
    enabled: !!c.enabled,
    focus: +c.focus,
    short: +c.short,
    long: +c.long,
    cycles: +c.cycles,
  };
}
export function remainingSeconds(session, now = Date.now()) {
  return session?.status === "running"
    ? Math.max(0, Math.ceil((+new Date(session.deadline) - now) / 1000))
    : Math.max(0, session?.remaining_seconds || 0);
}
export function phaseLabel(phase) {
  return (
    { focus: "Concentración", short: "Descanso corto", long: "Descanso largo" }[
      phase
    ] || "Concentración"
  );
}
export function nextPhase(phase, completed, cycles = 4) {
  const count = completed + (phase === "focus" ? 1 : 0);
  return {
    phase:
      phase === "focus" ? (count % cycles === 0 ? "long" : "short") : "focus",
    completed: count,
  };
}
export function stageWithinEvent(event, minutes, now = Date.now()) {
  return !event?.end_at || now + minutes * 60000 <= +new Date(event.end_at);
}
