export type Palette = Record<string, string>;

declare global {
  interface Window {
    evaPalette?: {
      apply(): void;
      variables(colors: Palette): Record<string,string>;
      save(colors: Palette, mode?: "light" | "dark"): void;
      read(mode?: "light" | "dark", theme?: string): Palette;
      defaults(mode?: "light" | "dark", theme?: string): Palette;
    };
  }
}

export const groups = [
  ["主色", "Accent", { accent: ["主色","Accent"] }],
  ["基础配色", "Basics", {
    canvas: ["背景","Canvas"],
    card: ["卡片","Card"],
    raised: ["浮层","Raised"],
    soft: ["柔和底色","Soft"],
    tint: ["点缀底","Tint"],
    bar: ["浏览器顶栏","Browser bar"],
    text: ["正文","Text"],
    muted: ["辅助文字","Secondary"],
    subtle: ["次要提示","Hints"],
    border: ["分隔线","Divider"],
    control: ["控件边框","Control"],
  }],
  ["按钮与控件", "Buttons & controls", {
    hover: ["悬停","Hover"],
    ink: ["按钮文字","Button text"],
    switchOn: ["开关开启","On"],
    switchOff: ["开关关闭","Off"],
    thumb: ["滑块","Thumb"],
    selected: ["选项选中","Selection"],
    selectedInk: ["选中文字","Selected text"],
    focus: ["焦点","Focus"],
  }],
  ["状态与提示", "Status", {
    info: ["信息","Info"],
    infoBg: ["信息底色","Info"],
    success: ["成功","Success"],
    successBg: ["成功底色","Success"],
    warning: ["警告","Warning"],
    warningBg: ["警告底色","Warning"],
    danger: ["错误","Error"],
    dangerBg: ["错误底色","Error"],
  }],
  ["底栏与材质", "Navigation & depth", {
    nav: ["底栏","Navigation"],
    navText: ["底栏文字","Labels"],
    navActive: ["当前入口","Active tab"],
    log: ["记录按钮","Quick log"],
    shadow: ["阴影","Shadow"],
  }],
  ["首页与日历", "Home & calendar", {
    widget: ["小组件","Widget"],
    widgetLight: ["小组件高光","Highlight"],
    date: ["日期底色","Date"],
    dateText: ["日期文字","Date text"],
    dateSelected: ["选中日期","Selected date"],
    period: ["经期底色","Period"],
    periodText: ["经期文字","Period text"],
  }],
  ["健康与图表", "Health & charts", {
    sleep: ["睡眠","Sleep"],
    weight: ["体重","Weight"],
    training: ["训练","Training"],
    cycle: ["周期","Cycle"],
    plot: ["数据线","Values"],
    average: ["均线","Average"],
    limit: ["饮食限额","Intake limit"],
  }],
  ["Spectrum 内容", "Spectrum content", {
    rose: ["玫瑰","Rose"],
    blue: ["蓝色","Blue"],
    lilac: ["丁香","Lilac"],
    mist: ["雾色","Mist"],
    edge: ["高光","Highlight"],
    base: ["渐变底色","Gradient base"],
    navSelection: ["底栏选中","Active background"],
  }, "spectrum"],
  ["时间线分类", "Timeline", {
    timelineFood: ["饮食","Food"],
    timelineDrink: ["饮水","Drink"],
    timelineHealth: ["健康与训练","Health & training"],
    timelineTracker: ["追踪","Tracker"],
    timelineCat: ["猫咪","Cats"],
    timelinePerson: ["人物","People"],
    timelineSubscription: ["订阅","Subscriptions"],
    timelineMedia: ["媒体","Media"],
    timelineChronicle: ["纪事","Chronicle"],
    timelineOther: ["其他","Other"],
  }, "spectrum"],
  ["记忆图谱", "Memory graph", {
    graphPerson: ["人物","People"],
    graphPlace: ["地点","Places"],
    graphEvent: ["事件","Events"],
    graphConcept: ["概念","Concepts"],
    graphProject: ["项目","Projects"],
    graphOther: ["其他","Other"],
  }],
  ["iOS 开屏动画", "iOS launch animation", {
    launchBackground: ["开屏背景","Background"],
    launchOrbit: ["轨道","Orbits"],
    launchPlanet: ["行星","Planet"],
    launchStars: ["星星","Stars"],
    launchText: ["字标与标题","Wordmark & title"],
    launchMuted: ["提示文字","Message"],
    launchButton: ["重试按钮","Retry button"],
    launchInk: ["重试文字","Retry text"],
  }],
] as const;

export const names = groups.flatMap(([, , fields]) => Object.keys(fields));

export function paletteGroups(scope: string) {
  return groups.filter(group => !group[3] || scope.startsWith(group[3] + "/"));
}

export function paletteTemplate(scope: string, defaults: Palette) {
  const generated = generate(hex(defaults.accent) || "#52796f",scope.endsWith("/dark"));
  return Object.fromEntries(paletteGroups(scope).flatMap(group =>
    Object.keys(group[2]).filter(key => !key.startsWith("launch")).map(key => [key, hex(defaults[key]) || generated[key]])));
}

export function importPalette(input: string, scope: string, draft: Palette): Palette {
  const dark = scope.endsWith("/dark");
  const allowed = new Set(paletteGroups(scope).flatMap(group => Object.keys(group[2])));
  if (hex(input.trim())) {
    // Leave inherited launch colors linked to the new theme and retain manual overrides.
    const overrides = Object.entries(draft).filter(([key]) => key.startsWith("launch"));
    return Object.fromEntries([...Object.entries(parsePalette(input,dark)).filter(([key]) => allowed.has(key)), ...overrides]);
  }
  const data = JSON.parse(input);
  const backup = data?.format === "evaorbit.palette.v1";
  if (backup && (data.scope !== scope || Object.keys(data).length !== 3)) throw Error("scope");
  const colors = validateColors(backup ? data.colors : data,backup);
  if (Object.keys(colors).some(key => !allowed.has(key))) throw Error("scope");
  return backup ? colors : {...draft,...colors};
}

export function hex(value: string) {
  if (/^#[0-9a-f]{3}$/i.test(value)) return "#" + [...value.slice(1)].map(c => c + c).join("");
  return /^#[0-9a-f]{6}$/i.test(value) ? value : "";
}

function channels(color: string) {
  return [1,3,5].map(i => parseInt(color.slice(i,i+2),16));
}

function blend(a: string, b: string, ratio: number) {
  const end = channels(b);
  return "#" + channels(a).map((c,i) => Math.round(c + (end[i]-c)*ratio).toString(16).padStart(2,"0")).join("");
}

function luminance(color: string) {
  const [r,g,b] = channels(color).map(c => c/255).map(c => c <= .04045 ? c/12.92 : ((c+.055)/1.055)**2.4);
  return .2126*r + .7152*g + .0722*b;
}

export function contrast(a: string, b: string) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}

export function generate(seed: string, dark: boolean): Palette {
  const paper = dark ? "#101114" : "#ffffff";
  const foreground = dark ? "#ffffff" : "#101114";
  const pigment = blend(seed,foreground,.25);
  const wash = (amount: number) => blend(paper, pigment, amount);
  const canvas = wash(.06);
  const accent = seed;
  const ink = luminance(seed) > .179 ? "#000000" : "#ffffff";
  const status = (color: string) => {
    let value = blend(color,foreground,.32);
    while (contrast(value,canvas) < 4.5) value = blend(value,foreground,.16);
    return value;
  };
  const tile = (color: string) => blend(wash(.12),color,dark ? .16 : .14);
  const series = (color: string) => blend(blend(color, seed, .24),foreground,dark ? .3 : .12);
  const text = blend(foreground,seed,.12);
  return {
    infoBg:tile("#3989d9"), successBg:tile("#239865"), warningBg:tile("#d18418"), dangerBg:tile("#d64a61"),
    switchOn:accent, switchOff:blend(canvas,foreground,.45), thumb:ink, selected:accent, selectedInk:ink, focus:status(seed),
    nav:wash(.15), navText:blend(foreground,seed,.28), navActive:text, log:accent,
    shadow:blend("#000000",seed,dark ? .04 : .24), widget:wash(.18), widgetLight:wash(.05),
    period:tile("#e36a93"), periodText:text, plot:status(seed), limit:blend("#9171bd",seed,.36), average:status("#3989d9"),
    date:wash(.11), dateText:text, dateSelected:wash(.25),
    rose:tile("#bf6088"), blue:tile("#3989d9"), lilac:tile("#9171bd"), mist:tile("#6495ad"),
    edge:wash(.03), base:wash(.12), navSelection:wash(.28),
    timelineFood:series("#bf6088"), timelineDrink:series("#3989d9"), timelineHealth:series("#9171bd"),
    timelineTracker:series("#3b968e"), timelineCat:series("#ac9036"), timelinePerson:series("#bf72af"),
    timelineSubscription:series("#7887ad"), timelineMedia:series("#7666bc"),
    timelineChronicle:series("#a16ba8"), timelineOther:series("#9675a3"),
    graphPerson:series("#aa7790"), graphPlace:series("#9f8ba7"), graphEvent:series("#bc938c"),
    graphConcept:series("#a097b6"), graphProject:series("#aa9a7d"), graphOther:series("#ad92a2"),
    canvas, bar:canvas, card:wash(dark ? .12 : .02), raised:wash(dark ? .18 : 0),
    soft:wash(.16), tint:wash(.24), text,
    muted:blend(foreground,seed,.28), subtle:blend(foreground,seed,.36),
    border:blend(canvas,foreground,.2), control:blend(canvas,foreground,.55),
    accent, ink, hover:blend(seed, ink === "#ffffff" ? "#000000" : "#ffffff", .14),
    info:status("#3989d9"), success:status("#239865"), warning:status("#d18418"), danger:status("#d64a61"),
    sleep:tile("#5494d9"), weight:tile("#aa7ad3"), training:tile("#3ea777"), cycle:tile("#e36a93"),
  };
}

// A JSON object is a partial patch. A single hex color builds a complete palette.
export function parsePalette(input: string, dark: boolean): Palette {
  const seed = hex(input.trim());
  if (seed) return generate(seed, dark);
  return validateColors(JSON.parse(input),false);
}

function validateColors(parsed: unknown, allowEmpty: boolean): Palette {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || (!allowEmpty && !Object.keys(parsed).length)) throw Error();
  const colors: Palette = {};
  for (const [name,value] of Object.entries(parsed)) {
    if (!names.includes(name) || typeof value !== "string" || !hex(value)) throw Error();
    colors[name] = hex(value);
  }
  return colors;
}
