export type RelationPhotoCrop = Readonly<{ x: number; y: number; zoom: number }>;
export const defaultRelationPhotoCrop: RelationPhotoCrop = { x: 50, y: 50, zoom: 1 };

export function parseRelationPhotoCrop(value: unknown): RelationPhotoCrop | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { x, y, zoom } = value as Record<string, unknown>;
  return typeof x === "number" && x >= 0 && x <= 100 &&
    typeof y === "number" && y >= 0 && y <= 100 &&
    typeof zoom === "number" && zoom >= 1 && zoom <= 3
    ? { x, y, zoom } : null;
}

export function readRelationPhotoCrop(value: unknown) {
  try { return parseRelationPhotoCrop(typeof value === "string" ? JSON.parse(value) : value); }
  catch { return null; }
}

export function sameRelationPhotoCrop(a?: RelationPhotoCrop | null, b?: RelationPhotoCrop | null) {
  return a?.x === b?.x && a?.y === b?.y && a?.zoom === b?.zoom;
}

export function relationPhotoStyle(crop: RelationPhotoCrop = defaultRelationPhotoCrop) {
  const anchor = `${crop.x}% ${crop.y}%`;
  return { objectPosition: anchor, transformOrigin: anchor, transform: `scale(${crop.zoom})` };
}

export function dragRelationPhoto(crop: RelationPhotoCrop, deltaX: number, deltaY: number, frame: { width: number; height: number }, image: { width: number; height: number }): RelationPhotoCrop {
  if (!frame.width || !frame.height || !image.width || !image.height) return crop;
  const scale = Math.max(frame.width / image.width, frame.height / image.height) * crop.zoom;
  const move = (position: number, delta: number, overflow: number) => overflow > 1
    ? Math.round(Math.max(0, Math.min(100, position - delta / overflow * 100)))
    : position;
  return { ...crop, x: move(crop.x, deltaX, image.width * scale - frame.width), y: move(crop.y, deltaY, image.height * scale - frame.height) };
}
