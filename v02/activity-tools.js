import { pomodoroConfig, remainingSeconds, phaseLabel } from "./pomodoro.js";
import { enablePush, disablePush } from "./notifications.js";
export function initActivityTools({
  client,
  config,
  getData,
  getUser,
  refresh,
  run,
  openDialog,
  message,
}) {
  const $ = (id) => document.getElementById(id),
    f = $("eventForm");
  let activeId = null;
  const ready = () => {
    if (!config.toolsBackendReady)
      throw {
        userMessage:
          "Las funciones del servidor están preparadas, pero falta activar y verificar la instalación de prueba.",
      };
  };
  function fill(e) {
    const settings = e?.settings || {},
      p = pomodoroConfig(settings.pomodoro || {});
    f.elements.kind.value = settings.kind || "activity";
    f.elements.pomodoro_enabled.checked = p.enabled;
    for (const k of ["focus", "short", "long", "cycles"])
      f.elements[k].value = p[k];
    f.elements.reminder_minutes.value = settings.reminder_minutes ?? -1;
    const parent = f.elements.parent_id;
    parent.replaceChildren(new Option("Sin jornada", ""));
    for (const row of getData()?.events || [])
      if (
        row.id !== e?.id &&
        !row.deleted_at &&
        row.settings?.kind === "jornada" &&
        row.calendar_id === f.elements.calendar_id.value
      )
        parent.append(new Option(row.title, row.id));
    parent.value = settings.parent_id || "";
    $("pushReadiness").textContent = config.pushPublicKey
      ? "Los avisos se envían solo a los dispositivos donde actives el permiso."
      : "Avisos con la app cerrada: servicio pendiente de activación y prueba. Guardar una preferencia no confirma entrega.";
    $("openPomodoro").hidden = !e || !p.enabled;
  }
  function read(original) {
    const p = pomodoroConfig({
      enabled: f.elements.pomodoro_enabled.checked,
      focus: +f.elements.focus.value,
      short: +f.elements.short.value,
      long: +f.elements.long.value,
      cycles: +f.elements.cycles.value,
    });
    const settings = {
      ...(original || {}),
      kind: f.elements.kind.value,
      pomodoro: p,
      reminder_minutes: +f.elements.reminder_minutes.value,
    };
    delete settings.parent_id;
    if (f.elements.parent_id.value)
      settings.parent_id = f.elements.parent_id.value;
    if (settings.kind === "jornada" && settings.parent_id)
      throw {
        userMessage: "Una jornada no puede estar dentro de otra jornada.",
      };
    if (settings.kind === "jornada") settings.pomodoro.enabled = false;
    return settings;
  }
  function render() {
    if (!getUser()) {
      $("focusPanel").hidden = true;
      activeId = null;
      return;
    }
    const data = getData();
    const session = data?.sessions?.find((s) => s.status !== "stopped");
    if (session) activeId = session.event_id;
    const event = data?.events.find(
      (e) => e.id === activeId && !e.deleted_at && !e.completed,
    );
    $("focusPanel").hidden = !event;
    if (!event) return;
    $("focusActivity").textContent = event.title;
    const s = data.sessions?.find(
      (s) => s.event_id === activeId && s.status !== "stopped",
    );
    $("focusPhase").textContent =
      phaseLabel(s?.phase) +
      " · " +
      (s?.completed || 0) +
      " bloques terminados";
    const left = s
      ? remainingSeconds(s)
      : pomodoroConfig(event.settings?.pomodoro).focus * 60;
    $("focusClock").textContent =
      String(Math.floor(left / 60)).padStart(2, "0") +
      ":" +
      String(left % 60).padStart(2, "0");
    $("focusStart").hidden = !!s;
    $("focusPause").hidden = !s || s.status !== "running" || left === 0;
    $("focusResume").hidden = !s || s.status !== "paused" || left === 0;
    $("focusNext").hidden = !s || left > 0;
    $("focusStop").hidden = !s;
  }
  $("openPomodoro").onclick = () => {
    activeId = f.elements.id.value;
    $("eventDialog").close();
    render();
  };
  for (const [id, command] of [
    ["focusStart", "start"],
    ["focusPause", "pause"],
    ["focusResume", "resume"],
    ["focusNext", "advance"],
    ["focusStop", "stop"],
  ])
    $(id).onclick = () =>
      run(async () => {
        ready();
        const s = getData()?.sessions?.find((s) => s.event_id === activeId);
        const r = await client.rpc("ritmo_timer_action", {
          target_event: activeId,
          command,
          expected_version: s?.version ?? null,
        });
        if (r.error)
          throw {
            userMessage:
              "No se cambió el temporizador. Comprueba que no haya otro activo y que la etapa quepa antes del fin de la actividad; actualiza si cambió en otra sesión.",
          };
        if (command === "stop") activeId = null;
        await refresh();
        render();
      });
  $("notifications").onclick = () => {
    $("notificationStatus").textContent = config.pushPublicKey
      ? "Activa este dispositivo y prueba un aviso con la pestaña cerrada."
      : "El código de avisos está preparado. Falta activar el emisor de servidor y publicar una vista HTTPS de prueba antes de verificar iPhone, Android y computador.";
    openDialog("notificationDialog");
  };
  $("closeNotifications").onclick = () => $("notificationDialog").close();
  $("enableNotifications").onclick = () =>
    run(async () => {
      ready();
      await enablePush(client, config.pushPublicKey);
      $("notificationStatus").textContent =
        "Este dispositivo quedó registrado. Haz una prueba antes de depender de los avisos.";
    });
  $("disableNotifications").onclick = () =>
    run(async () => {
      ready();
      await disablePush(client);
      $("notificationStatus").textContent =
        "Este dispositivo ya no recibe avisos de esta cuenta.";
    });
  $("testNotifications").onclick = () =>
    run(async () => {
      ready();
      if (!config.pushPublicKey)
        throw { userMessage: "El emisor de avisos no está activo todavía." };
      const r = await client.rpc("ritmo_test_push");
      if (r.error) throw r.error;
      $("notificationStatus").textContent =
        "Prueba programada en 30 segundos. Cierra la pestaña y comprueba la entrega. Puede tardar hasta un minuto adicional.";
    });
  const tick = setInterval(render, 1000);
  tick.unref?.();
  return { fill, read, render };
}
