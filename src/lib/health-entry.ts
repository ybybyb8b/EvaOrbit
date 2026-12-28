export function noteTitle(summary: string) {
  return Array.from(summary.trim().split("\n")[0].trim()).slice(0, 36).join("");
}
