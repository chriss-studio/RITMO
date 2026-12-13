export function supportedPush(env = globalThis) {
  return !!(
    env.isSecureContext &&
    env.navigator?.serviceWorker &&
    env.PushManager &&
    env.Notification
  );
}
export function applicationKey(value) {
  const s = value.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(s + "=".repeat((4 - (s.length % 4)) % 4)), (c) =>
    c.charCodeAt(0),
  );
}
export async function enablePush(client, publicKey) {
  if (!publicKey)
    throw {
      userMessage:
        "El servicio de avisos cerrados está preparado pero aún no está activado. No se pedirá permiso hasta configurarlo.",
    };
  if (!supportedPush())
    throw {
      userMessage:
        "Este navegador no ofrece avisos push. En iPhone abre RITMO instalado en la pantalla de inicio.",
    };
  const permission = await Notification.requestPermission();
  if (permission !== "granted")
    throw {
      userMessage:
        "No se concedió permiso. Puedes activarlo en los ajustes del navegador.",
    };
  const registration = await navigator.serviceWorker.register(
    "./push-worker.js",
    { scope: "./" },
  );
  await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ||
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: applicationKey(publicKey),
    }));
  const r = await client.rpc("ritmo_register_push", {
    subscription: subscription.toJSON(),
  });
  if (r.error) {
    await subscription.unsubscribe();
    throw r.error;
  }
  return subscription;
}
export async function disablePush(client) {
  const r = await navigator.serviceWorker?.getRegistration(
    new URL("./", location.href).href,
  );
  const s = await r?.pushManager.getSubscription();
  if (s) {
    const result = await client.rpc("ritmo_remove_push", {
      target_endpoint: s.endpoint,
    });
    if (result.error) throw result.error;
    await s.unsubscribe();
  }
}
