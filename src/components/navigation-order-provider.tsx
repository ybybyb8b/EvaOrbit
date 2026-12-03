"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { normalizeNavigationOrder } from "@/lib/navigation-order";

export type NavigationPreferenceRequest = (path: string, init?: RequestInit) => Promise<Response>;
const endpoint = "/api/preferences/navigation";
const NavigationOrder = createContext<{
  order: string[]; ready: boolean; refresh: () => Promise<void>; save: (order: string[]) => Promise<void>;
}>({ order: normalizeNavigationOrder([]), ready: false, refresh: async () => {}, save: async () => { throw new Error("Navigation preferences are unavailable"); } });
const webRequest: NavigationPreferenceRequest = (path, init) => fetch(path, { ...init, cache: "no-store" });

// Mount with an account key. No device-wide storage, optimistic persisted order, or replay queue.
export function NavigationOrderProvider({ children, request = webRequest, enabled = true }: {
  children: ReactNode; request?: NavigationPreferenceRequest; enabled?: boolean;
}) {
  const [order, setOrder] = useState(() => normalizeNavigationOrder([]));
  const [ready, setReady] = useState(false);
  const generation = useRef(0), saving = useRef(false), alive = useRef(true);
  const refresh = useCallback(async () => {
    if (!enabled || saving.current) return;
    const version = ++generation.current;
    try {
      const response = await request(endpoint);
      if (!response.ok) throw new Error("Read navigation preferences failed");
      const body = await response.json();
      if (!Array.isArray(body.order)) throw new Error("Invalid navigation preferences");
      if (alive.current && version === generation.current) { setOrder(normalizeNavigationOrder(body.order)); setReady(true); }
    } catch { /* Keep the current order; saving stays unavailable until the first successful read. */ }
  }, [enabled, request]);
  const save = useCallback(async (next: string[]) => {
    if (!enabled || !ready || saving.current) throw new Error("Navigation preferences are unavailable");
    saving.current = true;
    ++generation.current;
    try {
      const response = await request(endpoint, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ order: normalizeNavigationOrder(next) }) });
      if (!response.ok) throw new Error("Save navigation preferences failed");
      const body = await response.json();
      if (!Array.isArray(body.order)) throw new Error("Invalid navigation preferences");
      if (alive.current) setOrder(normalizeNavigationOrder(body.order));
    } finally { saving.current = false; }
  }, [enabled, ready, request]);
  useEffect(() => {
    alive.current = true;
    const initial = window.setTimeout(() => void refresh(), 0);
    const resume = () => { if (document.visibilityState !== "hidden") void refresh(); };
    window.addEventListener("focus", resume);
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      alive.current = false; window.clearTimeout(initial);
      window.removeEventListener("focus", resume);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [refresh]);
  return <NavigationOrder.Provider value={{ order, ready, refresh, save }}>{children}</NavigationOrder.Provider>;
}
export const useNavigationOrder = () => useContext(NavigationOrder);
