"use client";

import { useSyncExternalStore } from "react";

const key = "eo:show-floating-ball";
const event = "evaorbit:floating-ball-preference";
function read() {
  try { return localStorage.getItem(key) !== "false"; } catch { return true; }
}
function subscribe(update: () => void) {
  const onStorage = (change: StorageEvent) => { if (change.key === key || change.key === null) update(); };
  window.addEventListener("storage", onStorage);
  window.addEventListener(event, update);
  return () => { window.removeEventListener("storage", onStorage); window.removeEventListener(event, update); };
}
export function useFloatingBallPreference() {
  const visible = useSyncExternalStore(subscribe, read, () => false);
  return { visible, setVisible(value: boolean) {
    localStorage.setItem(key, String(value));
    window.dispatchEvent(new Event(event));
  } };
}
