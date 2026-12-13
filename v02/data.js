export const allowedEmails = new Set([
  "ch.cifuentesc@gmail.com",
  "profesor.diego.olea@gmail.com",
]);
export function allowedUser(user) {
  return (
    !!user &&
    allowedEmails.has(user.email?.toLowerCase()) &&
    user.app_metadata?.provider === "google" &&
    !!user.email_confirmed_at &&
    !user.is_anonymous
  );
}
export function callbackUrl(location) {
  // Never take a redirect destination from query parameters.
  return new URL("./", location.href).href;
}
export function eventPayload(values) {
  const title = String(values.title || "").trim();
  const start = values.start ? new Date(values.start) : null;
  const end = values.end ? new Date(values.end) : null;
  if (!title || title.length > 200)
    throw Error("Escribe un título de hasta 200 caracteres.");
  if (
    !!start !== !!end ||
    (start &&
      (!Number.isFinite(+start) || !Number.isFinite(+end) || end <= start))
  ) {
    throw Error("El término debe ser posterior al inicio.");
  }
  return {
    title,
    start_at: start?.toISOString() ?? null,
    end_at: end?.toISOString() ?? null,
    notes: String(values.notes || "").slice(0, 10000),
  };
}
export function requireResult(result) {
  if (result.error) throw result.error;
  return result.data;
}
export async function loadWorkspace(client) {
  // Page all authorized rows: Supabase's default 1000-row limit must not hide events.
  async function all(table, fields, order) {
    const rows = [];
    for (let start = 0; ; start += 1000) {
      const batch = requireResult(
        await client
          .from(table)
          .select(fields)
          .order(order)
          .order(table === "calendar_members" ? "user_id" : "id")
          .range(start, start + 999),
      );
      rows.push(...batch);
      if (batch.length < 1000) return rows;
    }
  }
  const [profiles, calendars, members, events] = await Promise.all([
    all("profiles", "id,display_name,timezone", "id"),
    all("calendars", "id,owner_id,name,color,archived", "created_at"),
    all("calendar_members", "calendar_id,user_id,access_level", "calendar_id"),
    all(
      "events",
      "id,calendar_id,title,start_at,end_at,notes,completed,deleted_at,settings",
      "id",
    ),
  ]);
  return { profiles, calendars, members, events };
}
// Compare the editable snapshot in the UPDATE itself, so another device's changes
// cannot be silently overwritten between refresh and save. RLS still applies.
export function compareEvent(query, event) {
  for (const key of [
    "calendar_id",
    "title",
    "start_at",
    "end_at",
    "notes",
    "completed",
    "deleted_at",
    "settings",
  ])
    query =
      event[key] == null
        ? query.is(key, null)
        : query.eq(
            key,
            key === "settings" ? JSON.stringify(event[key]) : event[key],
          );
  return query;
}
export function accessFor(calendar, members, userId) {
  if (calendar.owner_id === userId) return "owner";
  return (
    members.find((m) => m.calendar_id === calendar.id && m.user_id === userId)
      ?.access_level || null
  );
}
export function editable(access) {
  return access === "owner";
}
