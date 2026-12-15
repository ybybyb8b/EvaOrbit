export const APPEARANCE_MODES = ["system", "light", "dark"] as const;
export type AppearanceMode = (typeof APPEARANCE_MODES)[number];

export const VINTAGE_COLORWAYS = ["oat-plum", "rose-garden"] as const;
export type VintageColorway = (typeof VINTAGE_COLORWAYS)[number];
export function normalizeVintageColorway(value: unknown): VintageColorway {
  return VINTAGE_COLORWAYS.find(colorway => colorway === value) ?? VINTAGE_COLORWAYS[0];
}

export const DEFAULT_APPEARANCE_MODE: AppearanceMode = "system";

export function normalizeAppearanceMode(value: unknown): AppearanceMode {
  return APPEARANCE_MODES.includes(value as AppearanceMode) ? value as AppearanceMode : DEFAULT_APPEARANCE_MODE;
}
