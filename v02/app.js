import { initActivityTools } from "./activity-tools.js";
import { config } from "./config.js";
import {
  allowedUser,
  callbackUrl,
  eventPayload,
  requireResult,
  loadWorkspace,
  accessFor,
  editable,
  compareEvent,
} from "./data.js";
import {
  dayKey,
  atDay,
  addDays,
  periodDays,
  movePeriod,
  segments,
  layoutSegments,
  reschedule,
  localInput,
  matchesEvent,
} from "./calendar.js";
const $ = (id) => document.getElementById(id),
  node = (tag, text, cls) => {
    const e = document.createElement(tag);
    if (text != null) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  };
const button = (text, fn, cls) => {
  const b = node("button", text, cls);
  b.type = "button";
  b.onclick = fn;
  return b;
};
const client = globalThis.supabase.createClient(config.url, config.key, {
  auth: {
    flowType: "pkce",
    storageKey: "ritmo-v02-auth",
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
let user = null,
  data = null,
  busy = false,
  epoch = 0,
  selected = null,
  visible = new Set(),
  known = new Set(),
  view = innerWidth < 760 ? "day" : "week",
  date = dayKey(new Date()),
  query = "",
  hideCompleted = false,
  editing = null,
  dragId = null,
  lastRefresh = 0;
const tools = initActivityTools({
  client,
  config,
  getData: () => data,
  getUser: () => user,
  refresh: () => refresh(),
  run,
  openDialog,
  message: (...a) => message(...a),
});
const activeCalendars = () => data?.calendars.filter((c) => !c.archived) || [];
const cal = (id) => data?.calendars.find((c) => c.id === id);
const access = (id) => {
  const c = cal(id);
  return c && accessFor(c, data.members, user?.id);
};
const canEdit = (e) => editable(access(e.calendar_id));
const writable = () => activeCalendars().filter((c) => editable(access(c.id)));
const message = (text, error = false) => {
  $("status").textContent = text;
  $("status").className = error ? "error" : "";
};
const dialogOpen = (id) => $(id).open;
function openDialog(id) {
  if (typeof $(id).showModal === "function") $(id).showModal();
  else $(id).setAttribute("open", "");
}
function closeDialog(id) {
  if (typeof $(id).close === "function") $(id).close();
  else $(id).removeAttribute("open");
  if (id === "eventDialog") editing = null;
}
function clearWorkspace() {
  epoch++;
  user = null;
  data = null;
  selected = null;
  visible.clear();
  known.clear();
  $("workspace").hidden = true;
  $("login").hidden = false;
  $("agenda").replaceChildren();
  $("pending").replaceChildren();
  $("calendars").replaceChildren();
  $("archiveContents").replaceChildren();
  $("account").textContent = "";
  for (const id of [
    "eventDialog",
    "calendarDialog",
    "archiveDialog",
    "notificationDialog",
  ])
    if (dialogOpen(id)) closeDialog(id);
  $("eventForm").reset();
  tools.render();
}
function errorText(e) {
  if (e?.userMessage) return e.userMessage;
  if (
    e?.message?.startsWith("Escribe ") ||
    e?.message?.startsWith("El término")
  )
    return e.message;
  return "No se pudo guardar. Revisa tu conexión y tus permisos e inténtalo de nuevo.";
}
async function run(fn) {
  if (busy) return;
  busy = true;
  document.querySelectorAll("button").forEach((b) => (b.disabled = true));
  try {
    await fn();
  } catch (e) {
    const text = errorText(e);
    message(text, true);
    if (dialogOpen("eventDialog")) $("eventError").textContent = text;
    if (dialogOpen("calendarDialog")) $("calendarError").textContent = text;
  } finally {
    busy = false;
    document.querySelectorAll("button").forEach((b) => (b.disabled = false));
    enforceControls();
  }
}
function enforceControls() {
  if (!data || !user) return;
  $("newEvent").disabled = writable().length === 0;
}
async function refresh({ quiet = false } = {}) {
  if (!user) return;
  const ticket = ++epoch;
  if (!quiet) message("Actualizando agenda…");
  const result = await loadWorkspace(client);
  if (ticket !== epoch || !user) return;
  result.events = result.events.filter(
    (e) =>
      result.calendars.find((c) => c.id === e.calendar_id)?.owner_id ===
      user.id,
  );
  if (config.toolsBackendReady) {
    const [sessions, busyRanges] = await Promise.all([
      client.from("ritmo_pomodoro_sessions").select("*"),
      client.rpc("ritmo_busy_windows", {
        range_start: atDay(addDays(date, -45)).toISOString(),
        range_end: atDay(addDays(date, 45)).toISOString(),
      }),
    ]);
    result.sessions = requireResult(sessions);
    for (const [i, b] of requireResult(busyRanges).entries())
      result.events.push({
        ...b,
        id: "busy-" + b.calendar_id + "-" + i,
        title: "Ocupado",
        notes: "",
        completed: false,
        deleted_at: null,
        sharedBusy: true,
      });
  }
  if (ticket !== epoch || !user) return;
  data = result;
  for (const c of activeCalendars())
    if (!known.has(c.id)) {
      known.add(c.id);
      visible.add(c.id);
    }
  for (const id of [...visible])
    if (!activeCalendars().some((c) => c.id === id)) visible.delete(id);
  if ((selected && !cal(selected)) || (selected && cal(selected).archived))
    selected = null;
  lastRefresh = Date.now();
  render();
  message(
    "Guardado en Supabase · actualizado " +
      new Date().toLocaleTimeString("es-CL"),
  );
}
async function authenticate() {
  clearWorkspace();
  message("Comprobando sesión…");
  const ticket = epoch;
  const s = await client.auth.getSession();
  if (ticket !== epoch) return;
  if (s.error) throw s.error;
  if (!s.data.session) {
    message("Inicia sesión para abrir tu agenda.");
    return;
  }
  const v = await client.auth.getUser();
  if (ticket !== epoch) return;
  if (v.error) throw v.error;
  if (!allowedUser(v.data.user)) {
    await client.auth.signOut({ scope: "local" });
    clearWorkspace();
    message("Esta cuenta no está autorizada.", true);
    return;
  }
  user = v.data.user;
  $("workspace").hidden = false;
  $("login").hidden = true;
  $("account").textContent = user.email;
  history.replaceState(null, "", location.pathname);
  await refresh();
}
function shownEvents() {
  return (data?.events || []).filter(
    (e) =>
      !e.deleted_at &&
      visible.has(e.calendar_id) &&
      cal(e.calendar_id) &&
      !cal(e.calendar_id).archived &&
      (!hideCompleted || !e.completed) &&
      matchesEvent(e, query),
  );
}
const time = (v) =>
  new Date(v).toLocaleTimeString("es-CL", {
    hour: "2-digit",
    minute: "2-digit",
  });
const dateLabel = (key) =>
  atDay(key).toLocaleDateString("es-CL", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
const paint = (el, c) => {
  el.style.setProperty(
    "--event-color",
    /^#[0-9a-f]{6}$/i.test(c?.color || "") ? c.color : "#8298cf",
  );
};
function render() {
  if (!data) return;
  renderCalendars();
  renderAgenda();
  if (dialogOpen("archiveDialog")) renderArchive();
  enforceControls();
  tools.render();
}
function renderCalendars() {
  $("calendars").replaceChildren();
  $("allCalendars").classList.toggle(
    "active",
    !selected && visible.size === activeCalendars().length,
  );
  for (const c of activeCalendars()) {
    const row = node("div", null, "calendar-row");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = visible.has(c.id);
    checkbox.setAttribute("aria-label", "Mostrar " + c.name);
    checkbox.onchange = () => {
      selected = null;
      checkbox.checked ? visible.add(c.id) : visible.delete(c.id);
      render();
    };
    const name = button(
      c.name,
      () => {
        selected = c.id;
        visible = new Set([c.id]);
        render();
      },
      "calendar" + (selected === c.id ? " active" : ""),
    );
    paint(name, c);
    const settings = button("⋯", () => openCalendar(c), "calendar-menu");
    settings.setAttribute("aria-label", "Ajustes de " + c.name);
    row.append(checkbox, name, settings);
    $("calendars").append(row);
  }
}
function eventButton(e, compact = false) {
  const b = button(
    (e.completed ? "✓ " : "") +
      (e.start_at ? time(e.start_at) + " " : "") +
      e.title,
    () => openEvent(e),
    "event-chip" + (e.completed ? " completed" : ""),
  );
  paint(b, cal(e.calendar_id));
  b.title = `${e.title} · ${cal(e.calendar_id)?.name || ""}`;
  if (!compact && e.start_at && canEdit(e)) {
    b.draggable = true;
    b.ondragstart = (ev) => {
      dragId = e.id;
      ev.dataTransfer.setData("text/plain", e.id);
      ev.dataTransfer.effectAllowed = "move";
    };
    b.ondragend = () => (dragId = null);
  }
  return b;
}
function renderAgenda() {
  const items = shownEvents(),
    days = periodDays(date, view),
    root = $("agenda");
  const period = view + date,
    oldScroll =
      root.dataset.period === period
        ? root.querySelector(".time-scroll")?.scrollTop
        : null;
  root.dataset.period = period;
  root.replaceChildren();
  $("datePicker").value = date;
  for (const [name, id] of Object.entries({
    day: "viewDay",
    week: "viewWeek",
    month: "viewMonth",
    list: "viewList",
  })) {
    $(id).classList.toggle("active", name === view);
    $(id).setAttribute("aria-pressed", String(name === view));
  }
  $("periodTitle").textContent =
    view === "month"
      ? atDay(date).toLocaleDateString("es-CL", {
          month: "long",
          year: "numeric",
        })
      : view === "week"
        ? `${dateLabel(days[0])} — ${atDay(days[6]).toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric" })}`
        : view === "list"
          ? "Todas las actividades"
          : dateLabel(date);
  $("viewHint").textContent =
    view === "month"
      ? "Selecciona un día para abrirlo; toca una actividad para ver sus detalles."
      : view === "list"
        ? "Actividades de los calendarios seleccionados."
        : "Toca una hora para crear una actividad. En computador puedes arrastrar una actividad a otra hora o día; en móvil usa Editar.";
  if (view === "month") renderMonth(root, days, items);
  else if (view === "list")
    renderList(
      root,
      items.filter((e) => e.start_at),
    );
  else renderTimeGrid(root, days, items, oldScroll);
  $("pending").replaceChildren();
  const pending = items.filter((e) => !e.start_at);
  $("pendingSection").hidden = !pending.length;
  for (const e of pending) $("pending").append(listCard(e));
  if (!visible.size)
    root.prepend(
      node(
        "p",
        "Selecciona al menos un calendario para ver su agenda.",
        "empty",
      ),
    );
}
function renderMonth(root, days, items) {
  const grid = node("div", null, "month-grid");
  for (const name of ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"])
    grid.append(node("div", name, "month-heading"));
  for (const key of days) {
    const cell = node(
      "div",
      null,
      "month-cell" +
        (key.slice(0, 7) !== date.slice(0, 7) ? " dim" : "") +
        (key === dayKey(new Date()) ? " today" : ""),
    );
    const day = button(
      String(atDay(key).getDate()),
      () => {
        date = key;
        view = "day";
        renderAgenda();
      },
      "day-number",
    );
    day.setAttribute("aria-label", "Ver " + dateLabel(key));
    cell.append(day);
    const dayItems = segments(items, key);
    for (const s of dayItems.slice(0, 4))
      cell.append(eventButton(s.event, true));
    if (dayItems.length > 4)
      cell.append(
        button(
          `+${dayItems.length - 4} más`,
          () => {
            date = key;
            view = "day";
            renderAgenda();
          },
          "more",
        ),
      );
    grid.append(cell);
  }
  root.append(grid);
}
function renderTimeGrid(root, days, items, oldScroll) {
  const bands = items.filter((e) => e.settings?.kind === "jornada");
  const longEvents = items.filter(
      (e) =>
        e.settings?.kind !== "jornada" &&
        e.start_at &&
        +new Date(e.end_at) - +new Date(e.start_at) >= 86400000,
    ),
    timedItems = items.filter(
      (e) => !longEvents.includes(e) && e.settings?.kind !== "jornada",
    );
  const scroll = node("div", null, "time-scroll"),
    grid = node("div", null, "time-grid");
  grid.style.setProperty("--days", days.length);
  grid.append(node("div", "", "axis-head"));
  for (const key of days) {
    const head = button(
      atDay(key).toLocaleDateString("es-CL", {
        weekday: "short",
        day: "numeric",
        month: "short",
      }),
      () => {
        date = key;
        view = "day";
        renderAgenda();
      },
      "day-head" + (key === dayKey(new Date()) ? " today" : ""),
    );
    grid.append(head);
  }
  if (longEvents.some((e) => days.some((key) => segments([e], key).length))) {
    grid.append(node("div", "Varios días", "span-axis"));
    for (const key of days) {
      const spans = node("div", null, "span-day");
      for (const s of segments(longEvents, key))
        spans.append(eventButton(s.event, true));
      grid.append(spans);
    }
  }
  const axis = node("div", null, "time-axis");
  for (let h = 0; h < 24; h++) {
    const label = node("span", String(h).padStart(2, "0") + ":00");
    label.style.top = ((h * 60) / 1440) * 100 + "%";
    axis.append(label);
  }
  grid.append(axis);
  for (const key of days) {
    const col = node("div", null, "day-column");
    col.dataset.day = key;
    col.setAttribute("aria-label", dateLabel(key));
    for (let h = 0; h < 24; h++) {
      const slot = button(
        "",
        () => openEvent(null, { day: key, minute: h * 60 }),
        "hour-slot",
      );
      slot.setAttribute(
        "aria-label",
        "Crear actividad " +
          dateLabel(key) +
          " " +
          String(h).padStart(2, "0") +
          ":00",
      );
      col.append(slot);
    }
    col.ondragover = (ev) => {
      if (dragId) {
        ev.preventDefault();
        ev.dataTransfer.dropEffect = "move";
      }
    };
    col.ondrop = (ev) => {
      ev.preventDefault();
      const e = data.events.find((e) => e.id === dragId);
      dragId = null;
      if (!e || !canEdit(e)) return;
      const rect = col.getBoundingClientRect(),
        minute = Math.min(
          1425,
          Math.max(
            0,
            Math.round((((ev.clientY - rect.top) / rect.height) * 1440) / 15) *
              15,
          ),
        );
      run(async () => {
        await updateEvent(e, reschedule(e, key, minute));
        await refresh();
      });
    };
    for (const band of segments(bands, key)) {
      const bg = node("div", null, "jornada-band");
      paint(bg, cal(band.event.calendar_id));
      bg.style.top = (band.start / 1440) * 100 + "%";
      bg.style.height = band.end - band.start + "px";
      const label = button(
        "Jornada · " +
          band.event.title +
          " " +
          time(band.event.start_at) +
          "–" +
          time(band.event.end_at),
        () => openEvent(band.event),
        "jornada-label",
      );
      bg.append(label);
      const add = button(
        "＋ Actividad dentro",
        () => {
          openEvent(null, { day: key, minute: band.start });
          const form = $("eventForm");
          form.elements.calendar_id.value = band.event.calendar_id;
          tools.fill(null);
          form.elements.parent_id.value = band.event.id;
          form.elements.end.value = localInput(
            new Date(
              Math.min(
                +new Date(band.event.end_at),
                +new Date(form.elements.start.value) + 3600000,
              ),
            ),
          );
        },
        "jornada-add",
      );
      bg.append(add);
      col.append(bg);
    }
    for (const s of layoutSegments(segments(timedItems, key))) {
      const b = eventButton(s.event);
      b.classList.add("time-event");
      b.style.top = (s.start / 1440) * 100 + "%";
      b.style.height = Math.max(20, ((s.end - s.start) / 1440) * 1440) + "px";
      b.style.left = `calc(${(s.column / s.columns) * 100}% + 3px)`;
      b.style.width = `calc(${100 / s.columns}% - 6px)`;
      b.textContent = `${s.continuesBefore ? "← " : ""}${time(s.event.start_at)} ${s.event.title}${s.continuesAfter ? " →" : ""}\n${cal(s.event.calendar_id)?.name || ""}`;
      col.append(b);
    }
    grid.append(col);
  }
  scroll.append(grid);
  root.append(scroll);
  scroll.scrollTop = oldScroll ?? 8 * 60;
}
function renderList(root, items) {
  if (!items.length)
    root.append(node("p", "No hay actividades con estos filtros.", "empty"));
  const sorted = [...items].sort((a, b) =>
    a.start_at.localeCompare(b.start_at),
  );
  for (const e of sorted) root.append(listCard(e));
}
function listCard(e) {
  const article = node("article", null, "event-list");
  const open = eventButton(e, true);
  const description = node(
    "small",
    `${cal(e.calendar_id)?.name || ""} · ${e.start_at ? new Date(e.start_at).toLocaleDateString("es-CL") + " · " + time(e.start_at) + "–" + time(e.end_at) : "Sin horario"}`,
    "muted",
  );
  article.append(open, description);
  return article;
}
function openEvent(e = null, { day = date, minute = 9 * 60 } = {}) {
  if (e?.sharedBusy) {
    message(
      "Franja ocupada compartida · " +
        new Date(e.start_at).toLocaleString("es-CL") +
        " — " +
        new Date(e.end_at).toLocaleString("es-CL"),
    );
    return;
  }
  if (!e && !writable().length) {
    message("Crea un calendario para añadir actividades.");
    return;
  }
  editing = e ? { ...e } : null;
  const f = $("eventForm");
  f.reset();
  $("eventError").textContent = "";
  $("eventDuration").textContent =
    e?.start_at && +new Date(e.end_at) - +new Date(e.start_at) > 86400000
      ? "Esta actividad ocupa varios días consecutivos. No es una repetición diaria."
      : "";
  const write = !e || canEdit(e);
  $("eventFormTitle").textContent = e
    ? write
      ? "Editar actividad"
      : "Detalles de actividad"
    : "Nueva actividad";
  const select = f.elements.calendar_id;
  select.replaceChildren();
  const choices = write
    ? writable()
    : activeCalendars().filter((c) => c.id === e.calendar_id);
  for (const c of choices) {
    const o = node("option", c.name);
    o.value = c.id;
    select.append(o);
  }
  select.value =
    e?.calendar_id ||
    writable().find((c) => c.id === selected)?.id ||
    writable().find((c) => visible.has(c.id))?.id ||
    choices[0]?.id ||
    "";
  if (e) {
    f.elements.id.value = e.id;
    f.elements.title.value = e.title;
    f.elements.start.value = localInput(e.start_at);
    f.elements.end.value = localInput(e.end_at);
    f.elements.notes.value = e.notes || "";
    f.elements.completed.checked = e.completed;
  } else {
    const start = atDay(day);
    start.setMinutes(minute);
    f.elements.start.value = localInput(start);
    f.elements.end.value = localInput(new Date(+start + 3600000));
  }
  for (const el of [
    f.elements.title,
    f.elements.start,
    f.elements.end,
    f.elements.notes,
    f.elements.completed,
  ])
    el.disabled = !write;
  select.disabled = !write;
  $("saveEvent").hidden = !write;
  $("archiveEvent").hidden = !e || !write;
  $("duplicateEvent").hidden = !e || !write;
  tools.fill(e);
  $("activityTools").disabled = !write;
  openDialog("eventDialog");
  f.elements.title.focus();
}
async function updateEvent(e, payload) {
  const result = await compareEvent(
    client.from("events").update(payload).eq("id", e.id),
    e,
  )
    .select("id")
    .maybeSingle();
  if (result.error) throw result.error;
  if (!result.data)
    throw {
      userMessage:
        "Esta actividad cambió en otra sesión o ya no tienes permiso. Cierra y vuelve a abrirla para ver la versión actual.",
    };
}
$("eventForm").onsubmit = (ev) => {
  ev.preventDefault();
  run(async () => {
    if (!user) throw Error("No session");
    const f = ev.target,
      target = f.elements.calendar_id.value;
    if (!editable(access(target)) || cal(target).archived)
      throw Error("Forbidden");
    const payload = {
      ...eventPayload(Object.fromEntries(new FormData(f))),
      calendar_id: target,
      completed: f.elements.completed.checked,
      settings: tools.read(editing?.settings),
    };
    if (editing) {
      if (!canEdit(editing)) throw Error("Forbidden");
      await updateEvent(editing, payload);
    } else
      requireResult(
        await client.from("events").insert(payload).select("id").single(),
      );
    closeDialog("eventDialog");
    await refresh();
  });
};
$("archiveEvent").onclick = () =>
  run(async () => {
    if (!editing || !canEdit(editing)) throw Error("Forbidden");
    await updateEvent(editing, { deleted_at: new Date().toISOString() });
    closeDialog("eventDialog");
    await refresh();
  });
$("duplicateEvent").onclick = () => {
  if (!editing || !canEdit(editing)) return;
  editing = null;
  $("eventForm").elements.id.value = "";
  $("eventFormTitle").textContent = "Duplicar actividad";
  $("archiveEvent").hidden = true;
  $("duplicateEvent").hidden = true;
};
function openCalendar(c = null) {
  const f = $("calendarForm");
  f.reset();
  f.elements.id.value = c?.id || "";
  f.elements.name.value = c?.name || "";
  f.elements.color.value = /^#[0-9a-f]{6}$/i.test(c?.color || "")
    ? c.color
    : "#8298cf";
  const own = !c || access(c.id) === "owner";
  $("calendarFormTitle").textContent = c
    ? "Ajustes del calendario"
    : "Nuevo calendario";
  $("calendarPermission").textContent = own
    ? "Puedes cambiar el nombre y color sin perder las actividades."
    : "Calendario compartido: solo su propietario puede modificarlo.";
  $("calendarError").textContent = "";
  f.elements.name.disabled = !own;
  f.elements.color.disabled = !own;
  f.querySelector("button.primary").hidden = !own;
  $("archiveCalendar").hidden = !c || !own;
  openDialog("calendarDialog");
}
$("calendarForm").onsubmit = (ev) => {
  ev.preventDefault();
  run(async () => {
    const f = ev.target,
      name = f.elements.name.value.trim(),
      color = f.elements.color.value,
      id = f.elements.id.value;
    if (!name) throw { userMessage: "Escribe el nombre del calendario." };
    if (id) {
      if (access(id) !== "owner") throw Error("Forbidden");
      requireResult(
        await client
          .from("calendars")
          .update({ name, color })
          .eq("id", id)
          .select("id")
          .single(),
      );
    } else {
      const result = requireResult(
        await client
          .from("calendars")
          .insert({ name, color, owner_id: user.id })
          .select("id")
          .single(),
      );
      visible.add(result.id);
    }
    closeDialog("calendarDialog");
    await refresh();
  });
};
$("archiveCalendar").onclick = () =>
  run(async () => {
    const id = $("calendarForm").elements.id.value;
    if (access(id) !== "owner") throw Error("Forbidden");
    requireResult(
      await client
        .from("calendars")
        .update({ archived: true })
        .eq("id", id)
        .select("id")
        .single(),
    );
    closeDialog("calendarDialog");
    await refresh();
  });
function renderArchive() {
  const root = $("archiveContents");
  root.replaceChildren();
  for (const c of data.calendars.filter(
    (c) => c.archived && access(c.id) === "owner",
  )) {
    const row = node("div", null, "archive-row");
    row.append(
      node("span", "Calendario · " + c.name),
      button("Restaurar calendario", () =>
        run(async () => {
          requireResult(
            await client
              .from("calendars")
              .update({ archived: false })
              .eq("id", c.id)
              .select("id")
              .single(),
          );
          visible.add(c.id);
          await refresh();
        }),
      ),
    );
    root.append(row);
  }
  for (const e of data.events.filter(
    (e) => e.deleted_at && canEdit(e) && !cal(e.calendar_id)?.archived,
  )) {
    const row = node("div", null, "archive-row");
    row.append(
      node("span", e.title + " · " + (cal(e.calendar_id)?.name || "")),
      button("Restaurar actividad", () =>
        run(async () => {
          await updateEvent(e, { deleted_at: null });
          await refresh();
        }),
      ),
    );
    root.append(row);
  }
  if (!root.children.length)
    root.append(
      node("p", "No hay elementos archivados para restaurar.", "empty"),
    );
}
$("signIn").onclick = () =>
  run(async () => {
    message("Abriendo Google…");
    const r = await client.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: callbackUrl(location),
        scopes: "openid email profile",
        queryParams: { prompt: "select_account" },
      },
    });
    if (r.error) throw r.error;
  });
$("signOut").onclick = () =>
  run(async () => {
    clearWorkspace();
    const r = await client.auth.signOut({ scope: "local" });
    if (r.error) throw r.error;
    message("Sesión cerrada en este dispositivo.");
  });
$("refresh").onclick = () => run(() => refresh());
$("newEvent").onclick = () => openEvent();
$("newCalendar").onclick = () => openCalendar();
$("allCalendars").onclick = () => {
  selected = null;
  visible = new Set(activeCalendars().map((c) => c.id));
  render();
};
for (const [v, id] of Object.entries({
  day: "viewDay",
  week: "viewWeek",
  month: "viewMonth",
  list: "viewList",
}))
  $(id).onclick = () => {
    view = v;
    renderAgenda();
  };
$("previous").onclick = () => {
  date = movePeriod(date, view, -1);
  run(() => refresh());
};
$("next").onclick = () => {
  date = movePeriod(date, view, 1);
  run(() => refresh());
};
$("today").onclick = () => {
  date = dayKey(new Date());
  renderAgenda();
};
$("datePicker").onchange = (ev) => {
  if (/^\d{4}-\d{2}-\d{2}$/.test(ev.target.value)) {
    date = ev.target.value;
    run(() => refresh());
  }
};
$("search").oninput = (ev) => {
  query = ev.target.value;
  renderAgenda();
};
$("hideCompleted").onchange = (ev) => {
  hideCompleted = ev.target.checked;
  renderAgenda();
};
$("showArchive").onclick = () => {
  renderArchive();
  openDialog("archiveDialog");
};
for (const [id, dialog] of [
  ["closeEvent", "eventDialog"],
  ["cancelEdit", "eventDialog"],
  ["closeCalendar", "calendarDialog"],
  ["closeArchive", "archiveDialog"],
])
  $(id).onclick = () => closeDialog(dialog);
$("eventDialog").addEventListener("cancel", () => (editing = null));
$("zone").textContent = Intl.DateTimeFormat().resolvedOptions().timeZone;
client.auth.onAuthStateChange((event) => {
  if (event === "SIGNED_OUT") {
    clearWorkspace();
    message("Sesión cerrada.");
  }
  if (["SIGNED_IN", "TOKEN_REFRESHED", "USER_UPDATED"].includes(event))
    setTimeout(() => run(authenticate), 0);
});
window.addEventListener("offline", () =>
  message(
    "Sin conexión. Los cambios necesitan internet; tu formulario permanece abierto.",
    true,
  ),
);
window.addEventListener("online", () => run(() => refresh()));
// Refresh authorized data when returning to the app, and every 30s while visible.
// Do not replace an open editor; optimistic comparisons protect its snapshot.
const autoRefresh = () => {
  if (
    user &&
    !busy &&
    !document.hidden &&
    !dialogOpen("eventDialog") &&
    !dialogOpen("calendarDialog") &&
    Date.now() - lastRefresh > 15000
  )
    run(() => refresh({ quiet: true }));
};
window.addEventListener("focus", autoRefresh);
document.addEventListener("visibilitychange", autoRefresh);
const poll = setInterval(autoRefresh, 30000);
poll.unref?.();
if (
  new URLSearchParams(location.search).has("error") ||
  location.hash.includes("error=")
) {
  history.replaceState(null, "", location.pathname);
  clearWorkspace();
  message("Google no completó el acceso. Inténtalo nuevamente.", true);
} else run(authenticate);
