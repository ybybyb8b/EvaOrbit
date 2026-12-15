(() => {
  try {
    const modes = new Set(["system", "light", "dark"]);
    const preferredMode = localStorage.getItem("evaorbit.appearanceMode");
    const preferredLanguage = localStorage.getItem("evaorbit.uiLanguage");
    const preferredChineseFont = localStorage.getItem("evaorbit.chineseFont");
    const preferredEnglishFont = localStorage.getItem("evaorbit.englishFont");
    const appearance = modes.has(preferredMode) ? preferredMode : "system";
    const localBaseline = document.documentElement.dataset.localAppearance === "true";
    const language = preferredLanguage === "en" || preferredLanguage === null && localBaseline ? "en" : "zh-CN";
    const mode = appearance === "system" ? matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light" : appearance;
    const root = document.documentElement;
    root.dataset.appearance = appearance;
    root.dataset.mode = mode;
    root.dataset.designTheme = localStorage.getItem("evaorbit.localDesignTheme") === "spectrum" ? "spectrum" : "vintage";
    root.dataset.theme = root.dataset.designTheme;
    root.dataset.vintageColorway = localStorage.getItem("evaorbit.vintageColorway") === "rose-garden" ? "rose-garden" : "oat-plum";
    root.dataset.locale = language;
    root.lang = language;
    const chineseFonts = ["canger", "lxgw", "alimama", "ibm", "chiron", "zhisong"];
    const englishFonts = ["nunito", "ibm", "polyamine", "cormorant"];
    root.dataset.baseChineseFont = chineseFonts.includes(preferredChineseFont) ? preferredChineseFont : "canger";
    root.dataset.baseEnglishFont = englishFonts.includes(preferredEnglishFont) ? preferredEnglishFont : preferredEnglishFont === null && localBaseline ? "ibm" : "nunito";
    let profile;
    try { profile = JSON.parse(localStorage.getItem("evaorbit.themeFonts.v1") || "{}")?.[root.dataset.designTheme]; }
    catch { /* Corrupt device preferences must not prevent the first paint. */ }
    root.dataset.chineseFont = chineseFonts.includes(profile?.body?.chineseFont) ? profile.body.chineseFont : root.dataset.baseChineseFont;
    root.dataset.englishFont = englishFonts.includes(profile?.body?.englishFont) ? profile.body.englishFont : root.dataset.baseEnglishFont;
    if (profile?.customHome === true && chineseFonts.includes(profile.home?.chineseFont)) root.dataset.homeChineseFont = profile.home.chineseFont;
    if (profile?.customHome === true && englishFonts.includes(profile.home?.englishFont)) root.dataset.homeEnglishFont = profile.home.englishFont;
    root.style.colorScheme = mode;
    // The initial paint and both React shells share this local palette adapter.
    const tokens = {
      canvas: "surface-canvas surface-shell-rgb surface-chat-rgb",
      card: "surface-card palette-card surface-card-rgb",
      raised: "surface-raised surface-raised-rgb",
      soft: "surface-soft palette-soft surface-list surface-segmented surface-soft-rgb surface-warm surface-warm-rgb sp-field sp-pill",
      tint: "surface-tint surface-note surface-note-alt surface-note-green surface-lavender surface-tint-rgb surface-accent-soft sp-selection sp-focus-fill",
      text: "text-primary palette-text text-editorial sp-content-text colorway-widget-ink", muted: "text-secondary palette-muted text-overline text-label text-action sp-content-muted colorway-widget-muted",
      subtle: "text-tertiary text-icon", border: "border-default border-subtle border-rgb", control: "border-control border-strong border-icon",
      accent: "accent-primary palette-accent accent-rgb calendar-ribbon-rgb focus-ring sp-control-solid action-primary home-log-surface log-accent-surface vintage-disc-selected",
      hover: "accent-strong action-primary-hover home-log-hover log-accent-hover",
      ink: "accent-on palette-log-ink text-on-accent sp-control-ink action-primary-ink home-log-ink log-accent-ink",
      info: "state-info palette-info", success: "state-success palette-success", warning: "state-warning vintage-due-ink", danger: "state-danger palette-danger",
      bar: "browser-theme-color",
      launchBackground: "launch-background", launchOrbit: "launch-orbit",
      launchPlanet: "launch-planet", launchStars: "launch-stars",
      launchText: "launch-text", launchMuted: "launch-muted",
      launchButton: "launch-button", launchInk: "launch-ink",
      infoBg: "surface-info",
      successBg: "surface-success",
      warningBg: "surface-warning vintage-due",
      dangerBg: "surface-danger",
      switchOn: "custom-switch-on",
      switchOff: "custom-switch-off",
      thumb: "custom-thumb",
      selected: "custom-selected",
      selectedInk: "custom-selected-ink",
      focus: "focus-ring sp-focus",
      nav: "sp-nav-surface",
      navText: "palette-nav-text colorway-nav-text",
      navActive: "palette-nav-active colorway-nav-accent",
      log: "palette-log colorway-log-disc",
      shadow: "palette-shadow shadow-rgb",
      widget: "palette-widget",
      widgetLight: "palette-widget-light",
      period: "palette-period palette-period-rgb",
      periodText: "palette-period-text calendar-ribbon-rgb",
      limit: "palette-limit",
      plot: "palette-plot",
      average: "palette-average palette-average-rgb",
      date: "palette-date",
      dateText: "colorway-date-disc-ink palette-date-text",
      dateSelected: "colorway-date-shell-selected palette-date-selected",
      rose: "sp-content-rose sp-rose",
      blue: "sp-content-blue sp-indigo",
      lilac: "sp-content-lilac",
      mist: "sp-content-mist",
      edge: "sp-content-edge",
      base: "sp-content-base",
      navSelection: "palette-nav-selection",
      timelineFood: "timeline-food",
      timelineDrink: "timeline-drink",
      timelineHealth: "timeline-health",
      timelineTracker: "timeline-tracker",
      timelineCat: "timeline-cat",
      timelinePerson: "timeline-person",
      timelineSubscription: "timeline-subscription",
      timelineMedia: "timeline-media",
      timelineChronicle: "timeline-chronicle",
      timelineOther: "timeline-other",
      graphPerson: "graph-person",
      graphPlace: "graph-place",
      graphEvent: "graph-event",
      graphConcept: "graph-concept",
      graphProject: "graph-project",
      graphOther: "graph-other",
      sleep: "health-sleep-surface", weight: "health-weight-surface",
      training: "health-training-surface", cycle: "health-cycle-surface",
    };
    // Keep the existing Vintage key for Oat & Plum and its saved overrides.
    const paletteTheme = () => root.dataset.designTheme === "vintage" && root.dataset.vintageColorway === "rose-garden"
      ? "rose-garden" : root.dataset.designTheme;
    const key = (mode = root.dataset.mode, theme = paletteTheme()) => "evaorbit.palette.v1." + theme + "." + mode;
    const applied = new Set();
    function read(mode, theme) {
      try {
        const saved = JSON.parse(localStorage.getItem(key(mode, theme)) || "{}");
        return Object.fromEntries(Object.keys(tokens).filter(name =>
          typeof saved[name] === "string" && /^#[0-9a-f]{6}$/i.test(saved[name])
        ).map(name => [name, saved[name]]));
      } catch { return {}; }
    }
    // The editor previews the same CSS overrides without touching the live theme.
    function variables(colors) {
      const result = {};
      const set = (name, value) => { result["--" + name] = value; };
      const spectrum = root.dataset.designTheme === "spectrum";
      // Apply dedicated fields after their shared fallbacks, regardless of JSON order.
      for (const name of Object.keys(tokens)) {
        const color = colors[name];
        if (!color) continue;
        const rgb = color.slice(1).match(/../g).map(pair => parseInt(pair, 16)).join(" ");
        for (const token of tokens[name].split(" ")) {
          set(token, token.endsWith("-rgb") ? rgb : color);
        }
        if (name === (spectrum ? "card" : "canvas")) set("surface-header-rgb", rgb);
        if (name === "nav") set("colorway-nav-material", "linear-gradient(180deg,rgb(" + rgb + " / .68),rgb(" + rgb + " / .46))");
        if (name === "date") set("colorway-date-shell-material", "linear-gradient(180deg,rgb(" + rgb + " / .48),rgb(" + rgb + " / .9))");
        if (name === "widget") set("colorway-widget-ivory", rgb);
        if (name === "widgetLight") {
          set("colorway-widget-tint", rgb);
          set("colorway-widget-edge", rgb);
        }
      }
      return result;
    }
    function paint(colors) {
      for (const name of applied) root.style.removeProperty(name);
      applied.clear();
      for (const [name, value] of Object.entries(variables(colors))) {
        root.style.setProperty(name, value);
        applied.add(name);
      }
      const shortcuts = Object.keys(tokens).filter(name => colors[name] && tokens[name].startsWith("health-"));
      if (colors.period || colors.periodText) root.dataset.customPeriod = "true";
      else delete root.dataset.customPeriod;
      if (shortcuts.length) root.dataset.customHealth = shortcuts.join(" ");
      else delete root.dataset.customHealth;
    }
    function apply() { paint(read()); }
    apply();
    if (typeof window !== "undefined") window.evaPalette = {
      apply, read, variables,
      save(colors, mode = root.dataset.mode) {
        if (Object.keys(colors).length) localStorage.setItem(key(mode), JSON.stringify(colors));
        else localStorage.removeItem(key(mode));
        if (mode === root.dataset.mode) {
          apply();
          updateThemeColor();
        }
        window.dispatchEvent?.(new Event("evaorbit:palette-saved"));
      },
      defaults(mode = root.dataset.mode, theme = paletteTheme()) {
        const sample = document.createElement("div");
        sample.hidden = true;
        sample.dataset.launchSample = theme;
        sample.dataset.mode = mode;
        document.body.append(sample);
        try {
          const style = getComputedStyle(sample);
          return Object.fromEntries(Object.entries(tokens).map(([name, list]) => {
            let token = list.split(" ")[0];
            if (token.startsWith("health-")) {
              if (theme === "spectrum") token = {sleep:"sp-indigo",weight:"sp-rose",training:"sp-sage",cycle:"surface-soft"}[name];
              else if (theme === "vintage" && mode === "dark") token = "health-" + name + "-tone";
            }
            if (theme === "spectrum" && name === "ink") token = "sp-control-ink";
            // Gradients and component-local colors have no single root hex value.
            const value = style.getPropertyValue("--" + token).trim();
            return [name, /^#(?:[a-f0-9]{3}|[a-f0-9]{6})$/i.test(value) ? value : ""];
          }));
        } finally { sample.remove(); }
      },
    };
    function updateThemeColor() {
      const color = getComputedStyle(root).getPropertyValue("--browser-theme-color").trim();
      if (color) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", color);
      return color;
    }
    // The bundled shell can execute this script before its stylesheet is loaded.
    if (!updateThemeColor() && document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", updateThemeColor, { once: true });
    }
  } catch {}
})();
