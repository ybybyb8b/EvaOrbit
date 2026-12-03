// Online preferences only; never grants business CRUD or background replay.
export function allowsSettingsConfiguration(path: string, method: string): boolean {
  if ((path === "/api/preferences/life-day" || path === "/api/preferences/navigation")) return method === "GET" || method === "PATCH";
  return (path === "/api/calendar-interpretation" || path === "/api/timeline-association") && (method === "GET" || method === "PUT");
}
