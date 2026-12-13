// No caching of authenticated pages, events or tokens. A worker receives push
// independently of the page; it is NOT a reliable background setTimeout.
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data?.json() || {};
  } catch {}
  const kind = ["reminder", "pomodoro", "test"].includes(data.kind)
    ? data.kind
    : "reminder";
  const text = {
    reminder: "Tienes una actividad próxima. Abre RITMO para verla.",
    pomodoro: "Terminó esta etapa. Abre RITMO para continuar o descansar.",
    test: "Prueba de aviso recibida.",
  }[kind];
  event.waitUntil(
    self.registration.showNotification("RITMO", {
      body: text,
      tag:
        "ritmo-" +
        String(data.id || kind)
          .replace(/[^a-zA-Z0-9-]/g, "")
          .slice(0, 100),
      data: { path: "./" },
      icon: "../icon-192.png",
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL("./", self.registration.scope).href;
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (tabs) => {
        const tab = tabs.find((t) => t.url.startsWith(self.registration.scope));
        if (tab) return tab.focus();
        return self.clients.openWindow(url);
      }),
  );
});
