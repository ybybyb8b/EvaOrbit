// Stable route IDs are shared by Web and Native. Append new entries to this list.
export const NAVIGATION_PATHS = ["/", "/inbox", "/tasks", "/trackers", "/ai", "/projects", "/days", "/food-drink", "/health", "/cats", "/relations", "/subscriptions", "/chronicle", "/memo", "/media", "/journal"] as const;

export function normalizeNavigationOrder(value: unknown): string[] {
  // Retain unavailable/future entries so a client with fewer modules cannot erase them.
  const saved = Array.isArray(value) ? value.filter((id): id is string => typeof id === "string" && id.length <= 80 && /^\/[a-z0-9/-]*$/.test(id)).slice(0, 128) : [];
  return [...new Set([...saved, ...NAVIGATION_PATHS])];
}

export function reorderVisibleNavigation(order: readonly string[], visible: readonly string[]): string[] {
  const selected = new Set(visible);
  let index = 0;
  return normalizeNavigationOrder(order).map(id => selected.has(id) ? visible[index++] : id);
}
