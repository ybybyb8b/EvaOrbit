export const CHINESE_FONTS = ["canger", "lxgw", "alimama", "ibm", "chiron", "zhisong"] as const;
export const ENGLISH_FONTS = ["nunito", "ibm", "polyamine", "cormorant"] as const;

export type ChineseFont = (typeof CHINESE_FONTS)[number];
export type EnglishFont = (typeof ENGLISH_FONTS)[number];

export const DEFAULT_CHINESE_FONT: ChineseFont = "canger";
export const DEFAULT_ENGLISH_FONT: EnglishFont = "nunito";

export function normalizeChineseFont(value: unknown): ChineseFont {
  return CHINESE_FONTS.includes(value as ChineseFont) ? value as ChineseFont : DEFAULT_CHINESE_FONT;
}

// Keep the retired default's persisted key for older clients and existing databases.
// New clients expose the actual face name; every other saved choice stays unchanged.
export const LEGACY_DEFAULT_ENGLISH_FONT = "zen";
export function englishFontStorageKey(value: EnglishFont) {
  return value === DEFAULT_ENGLISH_FONT ? LEGACY_DEFAULT_ENGLISH_FONT : value;
}

export function normalizeEnglishFont(value: unknown): EnglishFont {
  return ENGLISH_FONTS.includes(value as EnglishFont) ? value as EnglishFont : DEFAULT_ENGLISH_FONT;
}

export type FontPair = { chineseFont: ChineseFont; englishFont: EnglishFont };
export type FontOverrides = Partial<FontPair>;
export type DeviceThemeFonts = { body?: FontOverrides; home?: FontOverrides; customHome?: boolean };
export type DeviceFontProfiles = Partial<Record<"vintage" | "spectrum", DeviceThemeFonts>>;

export function parseDeviceFontProfiles(raw: string | null): DeviceFontProfiles {
  try {
    const data = JSON.parse(raw ?? "{}");
    const overrides = (value: unknown): FontOverrides => {
      const item = value as Partial<FontPair> | null;
      return {
        ...(CHINESE_FONTS.includes(item?.chineseFont as ChineseFont) ? { chineseFont: item?.chineseFont } : {}),
        ...(ENGLISH_FONTS.includes(item?.englishFont as EnglishFont) ? { englishFont: item?.englishFont } : {}),
      };
    };
    const profiles: DeviceFontProfiles = {};
    for (const theme of ["vintage", "spectrum"] as const) {
      const value = data?.[theme];
      if (!value || typeof value !== "object" || Array.isArray(value)) continue;
      profiles[theme] = { body: overrides(value.body), home: overrides(value.home), customHome: value.customHome === true };
    }
    return profiles;
  } catch { return {}; }
}
