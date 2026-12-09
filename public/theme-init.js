(() => {
  try {
    const modes = new Set(["system", "light", "dark"]);
    const preferredMode = localStorage.getItem("evaorbit.appearanceMode");
    const colorway = localStorage.getItem("evaorbit.vintageColorway") === "oat-plum" ? "oat-plum" : "mauve-ivory";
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
    root.dataset.vintageColorway = colorway;
    root.dataset.locale = language;
    root.lang = language;
    root.dataset.chineseFont = ["canger", "lxgw", "alimama", "ibm", "chiron", "zhisong"].includes(preferredChineseFont) ? preferredChineseFont : "canger";
    root.dataset.englishFont = ["zen", "ibm", "polyamine", "cormorant"].includes(preferredEnglishFont) ? preferredEnglishFont : preferredEnglishFont === null && localBaseline ? "ibm" : "zen";
    root.style.colorScheme = mode;
    const oat = colorway === "oat-plum";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", root.dataset.designTheme === "spectrum" ? (mode === "dark" ? "#101215" : "#f7f8f6") : mode === "dark" ? oat ? "#222222" : "#202124" : oat ? "#f1eee6" : "#f2f3f5");
  } catch {}
})();
