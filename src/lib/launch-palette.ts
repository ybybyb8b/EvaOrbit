import { hex, type Palette } from "./palette.ts";

export function currentPaletteTheme() {
  const { designTheme, vintageColorway } = document.documentElement.dataset;
  return designTheme === "vintage" && vintageColorway === "rose-garden" ? vintageColorway : designTheme;
}

// Resolve both appearances without changing the visible document or its saved mode.
export function launchBase(theme: string, mode: string): Palette {
  const sample = document.createElement("div");
  sample.hidden = true;
  sample.dataset.launchSample = theme;
  sample.dataset.mode = mode;
  document.body.append(sample);
  try {
    const style = getComputedStyle(sample);
    const color = (name: string) => hex(style.getPropertyValue("--" + name).trim());
    const spectrum = theme === "spectrum";
    return {
      canvas: color("surface-canvas"), text: color("text-primary"), muted: color("text-secondary"),
      accent: color(spectrum ? "sp-launch-orbit" : "accent-primary"),
      hover: color(spectrum ? "sp-launch-planet" : "accent-strong"),
      button: color(spectrum ? "sp-control-solid" : "action-primary"),
      ink: color(spectrum ? "sp-control-ink" : "action-primary-ink"),
    };
  } finally { sample.remove(); }
}

export function launchColors(base: Palette, saved: Palette) {
  const orbit = saved.launchOrbit || saved.accent || base.accent;
  return {
    launchBackground: saved.launchBackground || saved.canvas || base.canvas,
    launchOrbit: orbit,
    launchPlanet: saved.launchPlanet || saved.hover || saved.accent || base.hover,
    launchStars: saved.launchStars || orbit,
    launchText: saved.launchText || saved.text || base.text,
    launchMuted: saved.launchMuted || saved.muted || base.muted,
    launchButton: saved.launchButton || saved.accent || base.button,
    launchInk: saved.launchInk || saved.ink || base.ink,
  };
}

export function launchPalettes(api: NonNullable<Window["evaPalette"]>) {
  const theme = currentPaletteTheme();
  if (theme !== "vintage" && theme !== "rose-garden" && theme !== "spectrum") return;
  const resolve = (mode: "light" | "dark") => {
    const saved = api.read(mode);
    const colors = launchColors(launchBase(theme, mode), saved);
    // The original first star uses the planet color, the others use the orbit.
    return { ...colors, launchBrightStar: saved.launchStars || colors.launchPlanet };
  };
  const light = resolve("light"), dark = resolve("dark");
  if ([...Object.values(light), ...Object.values(dark)].every(value => hex(value))) return {light,dark};
}
