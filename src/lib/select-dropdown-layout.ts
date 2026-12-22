export function selectDropdownLayout(field: { left: number; top: number; bottom: number; width: number }, viewport: { left: number; top: number; width: number; height: number }, contentHeight: number, keepClearOfAnchor = false) {
  const bottom = viewport.top + viewport.height;
  // Reserve both the viewport inset (12) and the space beside the field (6).
  const clearance = keepClearOfAnchor ? 18 : 14;
  const below = bottom - field.bottom - clearance;
  const above = Math.min(field.top, bottom) - viewport.top - clearance;
  const flip = below < 180 && above > below;
  const maxHeight = Math.max(0, Math.min(320, viewport.height - 24, flip ? above : below));
  const height = Math.min(contentHeight, maxHeight);
  const width = Math.max(0, Math.min(field.width, viewport.width - 24));
  return {
    width,
    left: Math.max(viewport.left + 12, Math.min(field.left, viewport.left + viewport.width - width - 12)),
    top: Math.max(viewport.top + 12, Math.min(flip ? field.top - 6 - height : field.bottom + 6, bottom - height - 12)),
    maxHeight,
  };
}

/** A whole picker stays beside its field when it fits; it only centers when
 * viewport or keyboard size would force an anchored picker to scroll. */
export function selectPanelLayout(field: { left: number; top: number; bottom: number; width: number }, viewport: { left: number; top: number; width: number; height: number }, contentHeight: number, preferredWidth: number) {
  const gap = 8;
  const inset = 12;
  const bottom = viewport.top + viewport.height;
  const width = Math.max(0, Math.min(Math.max(field.width, preferredWidth), viewport.width - 2 * inset, 372));
  const maxHeight = Math.max(0, viewport.height - 2 * inset);
  const height = Math.min(contentHeight, maxHeight);
  const below = bottom - inset - field.bottom - gap;
  const above = field.top - viewport.top - inset - gap;
  const anchorVisible = field.top >= viewport.top && field.bottom <= bottom;
  const alignment = anchorVisible && below >= contentHeight ? "below" : anchorVisible && above >= contentHeight ? "above" : "center";
  const left = alignment === "center" ? viewport.left + (viewport.width - width) / 2 :
    Math.max(viewport.left + inset, Math.min(field.left, viewport.left + viewport.width - width - inset));
  const top = alignment === "below" ? field.bottom + gap : alignment === "above" ? field.top - gap - height : viewport.top + (viewport.height - height) / 2;
  return { width, height, maxHeight, left, top, alignment };
}
