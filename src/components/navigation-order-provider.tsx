"use client";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { normalizeNavigationOrder } from "@/lib/navigation-order";

export type NavigationPreferenceRequest = (path: string, init?: RequestInit) => Promise<Response>;
const endpoint = "/api/preferences/navigation";
const NavigationOrder = createContext<{
  order: string[]; hasOrder: boolean; ready: boolean; refresh: () => Promise<void>; save: (order: string[]) => Promise<string[]>;
}>({ order: normalizeNavigationOrder([]), hasOrder: false, ready: false, refresh: async () => {}, save: async () => { throw new Error("Navigation preferences are unavailable"); } });
const webRequest: NavigationPreferenceRequest = (path, init) => fetch(path, { ...init, cache: "no-store" });

function readOrder(key: string): string[] | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    return Array.isArray(value) && value.length && value.every(item => typeof item === "string") ? normalizeNavigationOrder(value) : null;
  } catch { return null; }
}
function cacheOrder(key: string | null, order: string[]) {
  if (!key) return;
  try { localStorage.setItem(key, JSON.stringify(order)); } catch { /* Storage can be disabled. */ }
}

// Both hosts key the provider by account. Persist only replies confirmed by the server.
export function NavigationOrderProvider({ children, request = webRequest, enabled = true, cacheScope }: {
  children: ReactNode; request?: NavigationPreferenceRequest; enabled?: boolean; cacheScope?: string | null;
}) {
  const cacheKey = enabled && cacheScope ? `evaorbit.navigationOrder.v1:${cacheScope}` : null;
  const accountRequest = useCallback<NavigationPreferenceRequest>((path, init) => {
    if (request !== webRequest || !cacheScope) return request(path, init);
    const headers = new Headers(init?.headers);
    headers.set("X-EvaOrbit-Navigation-Scope", cacheScope);
    return request(path, { ...init, headers });
  }, [request, cacheScope]);
  const [order, setOrder] = useState(() => normalizeNavigationOrder([]));
  const [hasOrder, setHasOrder] = useState(false);
  const [ready, setReady] = useState(false);
  const generation = useRef(0), saving = useRef(false), alive = useRef(false);
  const inFlight = useRef<{ controller: AbortController; promise: Promise<void> } | null>(null);
  const accept = useCallback((next: string[]) => {
    setOrder(current => current.length === next.length && current.every((entry, index) => entry === next[index]) ? current : next);
    setHasOrder(true);
    cacheOrder(cacheKey, next);
  }, [cacheKey]);
  useLayoutEffect(() => {
    if (!cacheKey) return;
    const cached = readOrder(cacheKey);
    if (!cached) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) { setOrder(cached); setHasOrder(true); }
    });
    return () => { cancelled = true; };
  }, [cacheKey]);
  const refresh = useCallback(() => {
    if (!enabled || saving.current) return Promise.resolve();
    if (inFlight.current) return inFlight.current.promise;
    const version = ++generation.current, controller = new AbortController();
    const task = Promise.resolve().then(async () => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const next = await Promise.race([
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => { controller.abort(); reject(new Error("Navigation read timed out")); }, 8_000);
          }),
          (async () => {
            const response = await accountRequest(endpoint, { signal: controller.signal });
            if (!response.ok) throw new Error("Read navigation preferences failed");
            const body = await response.json();
            if (!Array.isArray(body.order)) throw new Error("Invalid navigation preferences");
            return normalizeNavigationOrder(body.order);
          })(),
        ]);
        if (alive.current && version === generation.current) { accept(next); setReady(true); }
      } catch { /* Keep the confirmed local order if the remote read fails. */ }
      finally {
        clearTimeout(timer);
        if (inFlight.current?.controller === controller) inFlight.current = null;
      }
    });
    inFlight.current = { controller, promise: task };
    return task;
  }, [enabled, accountRequest, accept]);
  const save = useCallback(async (next: string[]) => {
    if (!enabled || !ready || saving.current) throw new Error("Navigation preferences are unavailable");
    saving.current = true;
    const version = ++generation.current;
    inFlight.current?.controller.abort();
    inFlight.current = null;
    try {
      const response = await accountRequest(endpoint, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ order: normalizeNavigationOrder(next) }) });
      if (!response.ok) throw new Error("Save navigation preferences failed");
      const body = await response.json();
      if (!Array.isArray(body.order)) throw new Error("Invalid navigation preferences");
      const confirmed = normalizeNavigationOrder(body.order);
      if (alive.current && version === generation.current) accept(confirmed);
      return confirmed;
    } finally { saving.current = false; }
  }, [enabled, ready, accountRequest, accept]);
  useEffect(() => {
    alive.current = true;
    const initial = window.setTimeout(() => void refresh(), 0);
    const resume = () => { if (document.visibilityState !== "hidden") void refresh(); };
    window.addEventListener("focus", resume);
    window.addEventListener("online", resume);
    window.addEventListener("evaorbit:native-active", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      alive.current = false; generation.current++; window.clearTimeout(initial);
      inFlight.current?.controller.abort();
      inFlight.current = null;
      window.removeEventListener("focus", resume);
      window.removeEventListener("online", resume);
      window.removeEventListener("evaorbit:native-active", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [refresh]);
  return <NavigationOrder.Provider value={{ order, hasOrder, ready, refresh, save }}>{children}</NavigationOrder.Provider>;
}
export const useNavigationOrder = () => useContext(NavigationOrder);

// One open drawer session keeps its order. Remote changes appear next time it opens.
export function useNavigationOrderView(visible: boolean) {
  const { order, hasOrder } = useNavigationOrder();
  const [snapshot, setSnapshot] = useState<string[] | null>(null);
  if (!visible && snapshot !== null) setSnapshot(null);
  if (visible && hasOrder && snapshot === null) setSnapshot(order);
  return { order: snapshot ?? order, onSaved: setSnapshot };
}
