"use client";

import { useLocale } from "./locale-controller";

// Keep the host's native confirmation and keyboard handling on both platforms.
export function useConfirmDeletion() {
  const { english } = useLocale();
  return (name: string) => window.confirm(english
    ? `Delete “${name}”? This cannot be undone.`
    : `删除“${name}”？此操作无法撤销。`);
}
