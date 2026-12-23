import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { createServer } from "vite";
import { buildCalendarTimelineEvents } from "../src/lib/calendar-timeline.ts";
import { dateRange } from "../src/lib/time.ts";
import { buildJournalTimeline,parseJournalDraft } from "../src/lib/journal.ts";
import { freeLocalPort } from "./local-navigation-browser.mjs";

const { chromium } = await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE || "playwright");
const output = process.argv[2] ?? "tmp/home-day-timeline.png";
const accountId = "10000000-0000-4000-8000-000000000001";
const date = "2026-11-25", previous = "2026-11-24", earlier = "2026-11-23", staggerDay = "2026-11-26";
const summaryDay = "2026-11-27";
const at = (time, day = date) => new Date(`${day}T${time}+08:00`).toISOString();
const capturedAt = at("13:30");

function record(id, sourceType, title, occurredAt, endAt = null, hasExplicitTime = true, detail = "", metadata = {}) {
  return { id: `${sourceType}:${id}`, sourceId: id, eventType: `${sourceType}.record`, sourceType, title, occurredAt,
    endAt, hasExplicitTime, detail, href: `/${sourceType}`, metadata, relatedPeople: [], relatedPets: [] };
}

function calendar(id, title, startAt, endAt, isAllDay = false) {
  return { id, title, startAt, endAt, isAllDay, status: "confirmed", timezone: "Asia/Shanghai", notes: "", location: "", createdAt: capturedAt, updatedAt: capturedAt, ...(id === 2 ? { calendarSource: { name: "Focus", color: "#54b3a1" } } : {}) };
}

const summaryJournal=(id,title,blocks,time=null)=>({...parseJournalDraft({date:summaryDay,title,time,blocks}),id,createdAt:capturedAt,updatedAt:capturedAt});
const diaryText=summaryJournal(49,"",[{kind:"text",markdown:"**回家之后** [逛公园](https://example.invalid/private-diary)"}],"18:18");
const diaryPhoto=summaryJournal(50,"",[{kind:"photo",photo:{image:"r2-day:"+"f".repeat(64)+".jpg",taken:null}}]);
const diaryMusic=summaryJournal(51,"",[{kind:"music",url:"https://open.spotify.com/track/demo",title:"Autumn Song",artist:"Demo"}]);
const diaryTitle=summaryJournal(52,"晚饭后的小事",[{kind:"text",markdown:"PRIVATE_BODY_NOT_IN_TIMELINE"}],"20:18");
const days = {
  [summaryDay]: [
    {...record(60,"health","Weight",at("07:03",summaryDay),null,true,"58.25 kg · Synthetic note",{weightKg:58.25}),eventType:"health.weight"},
    {...record(61,"drink","拿铁",at("08:11",summaryDay),null,true,"250 ml · 转角咖啡",{consumedVolumeMl:250,foodPlaceName:"转角咖啡"}),eventType:"drink.record"},
    {...record(62,"food","晚餐",at("19:30",summaryDay),null,true,"香菇饭",{mealType:"dinner",totalEstimatedKcal:530,foodPlaceName:"小馆"}),eventType:"food.meal"},
    record(63,"person","见面",at("15:11",summaryDay),null,true,"丹妮、Ruby · 深聊",{personNames:["丹妮","Ruby","Ruby"],note:"深聊"}),
    record(64,"training","有氧 · 新手椭圆机",at("17:11",summaryDay),null,true,"",{durationMinutes:35,course:"新手椭圆机"}),
    ...buildJournalTimeline([diaryTitle,diaryText,diaryPhoto,diaryMusic],dateRange(summaryDay)),
  ],
  [staggerDay]: [
    ...buildCalendarTimelineEvents([
      {...calendar(40, "\u9605\u8bfb", at("16:00", staggerDay), at("17:00", staggerDay)), calendarSource:{ color:"#709cc5" }},
      {...calendar(41, "\u97f3\u4e50", at("15:30", staggerDay), at("16:20", staggerDay)), calendarSource:{ color:"#c887a5" }},
      {...calendar(42, "\u5199\u4f5c", at("15:00", staggerDay), at("15:45", staggerDay)), calendarSource:{ color:"#bd924d" }},
      calendar(43, "\u6563\u6b65", at("14:30", staggerDay), at("15:00", staggerDay)),
    ], dateRange(staggerDay)),
  ],
  [date]: [
    ...buildCalendarTimelineEvents([
      calendar(1, "图书馆还书日", date, "2026-11-26", true),
      calendar(2, "写作 · 上午专注", at("09:30"), at("11:00")),
    ], dateRange(date)),
    record(3, "cat", "给小满梳毛", at("12:00"), null, false),
    record(4, "food", "早餐", at("08:45"), null, true, "鸡蛋吐司", {estimatedKcal:320}),
    record(5, "tracker", "晨间播放列表", at("10:05"), at("10:55")),
    record(6, "drink", "热拿铁", at("10:40:05"), null, true, "", {consumedVolumeMl:250}),
    record(7, "health", "站起来伸展", at("10:40:41")),
    record(8, "food", "午餐", at("12:30"), at("13:00"), false, "鳗鱼饭", {
      calendarMeal: { startAt: at("12:30"), endAt: at("13:00") },
    }),
  ],
  [previous]: [
    ...buildCalendarTimelineEvents([
      calendar(9, "跨夜阅读", at("23:25", earlier), at("00:35", previous)),
      calendar(21, "Close by", at("01:05", previous), at("01:15", previous)),
      calendar(10, "整理相册", at("01:00", previous), at("01:05", previous)),
      calendar(20, "睡眠", at("01:59", previous), at("09:20", previous)),
    ], dateRange(previous)),
    record(11, "tracker", "喝水", at("01:05", previous)),
    record(16, "health", "记下今天的心情", at("01:05", previous)),
  ],
  [earlier]: Array.from({ length: 4 }, (_, index) => record(index + 12, "cat", `无时刻记录 ${index + 1}`, at("12:00", earlier), null, false)),
};

const linkedCalendar=calendar(22,'一个包含关联记录、很长标题和多行备注的日历事项，用来验证完整展开后文字能够自然换行',at('15:00'),at('16:30'));
linkedCalendar.notes='第一行：保留日历详细说明。\n第二行：检查较长文本不会被省略，关联观测记录仍然保留自己的原始时间。';linkedCalendar.location='Library · Second floor';
const linked=record(22,'calendar',linkedCalendar.title,at('15:00'),at('16:30'),true,'',{startAt:at('15:00'),endAt:at('16:30'),notes:linkedCalendar.notes,location:linkedCalendar.location});
linked.association={type:'calendar_tracker',ruleIds:[],calendar:linkedCalendar,tracker:{id:2,name:'Reading'},entry:{id:31,occurredAt:at('15:10'),endAt:at('16:20'),note:'阅读原始记录备注',values:{}}};days[date].push(linked);
const port = await freeLocalPort();
let server, browser;
try {
  server = await createServer({ configFile: path.resolve("vite.trackers.config.ts"), server: { port, strictPort: true } });
  await server.listen();
  console.log(JSON.stringify({ pid: process.pid, port }));
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await context.addInitScript(() => {
    localStorage.setItem("evaorbit.uiLanguage", "zh");
    localStorage.setItem("evaorbit.appearanceMode", "light");
    localStorage.setItem("evaorbit.trackerMode", "readonly");
  });
  await context.route("**/eo-api/**", route => {
    const request = route.request();
    assert.equal(request.method(), "GET");
    const pathname = new URL(request.url()).pathname;
    if (pathname === "/eo-api/session") return route.fulfill({ json: { authenticated: true, accountId, email: "timeline-preview@example.invalid" } });
    const match = /^\/eo-api\/home-readonly\/(day|month|due)\/([^/]+)$/.exec(pathname);
    if (!match) return route.fulfill({ status: 404, json: { error: "Fixture only" } });
    const [, kind, key] = match;
    const data = kind === "due" ? [] : kind === "month" ? { month: key, days: {}, periods: [] } : {
      date: key, events: days[key] ?? [], tasks: [], meals: [], journal: [], sleep: null, activities: [], activityRecords: [], calendarInterpretation: { categories: [], rules: [] },
    };
    return route.fulfill({ json: { format: "eo-home-readonly-v1", accountId, kind, key, capturedAt, data } });
  });

  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(String(error)));
  await page.clock.setFixedTime(new Date(capturedAt));
  await page.goto(`http://127.0.0.1:${port}`);
  await page.evaluate(async accountId => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("eo-tracker-local-v1", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const transaction = db.transaction("session", "readwrite");
      transaction.objectStore("session").put({ accountId, email: "timeline-preview@example.invalid" }, "current");
      transaction.oncomplete = resolve;
      transaction.onerror = reject;
    });
    db.close();
  }, accountId);
  await page.reload();
  await page.addStyleTag({content:".mobile-global-header,.mobile-nav,[data-parlor-activity],.home-quick-log-trigger{visibility:hidden!important}"});

  const timeline = page.locator(".home-day-timeline");
  await timeline.getByRole('button',{name:/午餐/}).waitFor();
  const rows = timeline.locator('[data-timeline-row]');
  const mainAxis = await timeline.locator('.home-selected-day-events > div').last().evaluate(element => {
    const style = getComputedStyle(element, '::before');
    return { content: style.content, width: style.width, background: style.backgroundColor };
  });
  assert.equal(mainAxis.width, '2px', 'a main axis connects isolated records and overlapping paragraphs');
  assert.notEqual(mainAxis.content, 'none');
  assert.notEqual(mainAxis.background, 'rgba(0, 0, 0, 0)');
  const times = await rows.evaluateAll(elements => elements.map(element => Number(element.dataset.time)));
  assert(times.every((time,index) => !index || times[index-1] >= time), "latest records appear first");
  const spacing = await rows.evaluateAll(elements => elements.slice(0,-1).map(element => element.parentElement.matches('[data-overlap-row]:not(:last-child)') ? null : Number.parseFloat(getComputedStyle(element.parentElement).paddingBottom)));
  assert(spacing.every(value=>value===null || (value>=6&&value<=36)),'spacing stays compact even across long spans');
  const near = await rows.filter({hasText:'站起来伸展'}).evaluate(element=>Number.parseFloat(getComputedStyle(element.parentElement).paddingBottom));
  const far = await rows.filter({hasText:'午餐'}).evaluate(element=>Number.parseFloat(getComputedStyle(element.parentElement).paddingBottom));
  assert(far>near+18,'longer time gaps remain more open than nearby records');
  const gaps=timeline.locator('[data-time-gap]');
  assert.match(await gaps.last().innerText(),/间隔 1h 30m/);
  const gapAlignment=await gaps.last().evaluate(element=>{
    const label=element.getBoundingClientRect(),dot=element.parentElement.querySelector('[data-timeline-dot]').getBoundingClientRect();
    return Math.abs(label.x+label.width/2-dot.x-dot.width/2);
  });
  assert(gapAlignment<1,'long-gap labels are centered on the timeline axis');
  async function checkGapClearance() {
    const collisions=await timeline.locator('[data-time-gap]').evaluateAll(labels=>labels.flatMap(label=>{
      const bounds=label.getBoundingClientRect();
      const records=[label.parentElement,label.parentElement.nextElementSibling].filter(Boolean);
      return records.flatMap(record=>[...record.querySelectorAll('[class*="entryCopy"] > *')].filter(text=>{
        const other=text.getBoundingClientRect();
        return bounds.left<other.right&&bounds.right>other.left&&bounds.top<other.bottom&&bounds.bottom>other.top;
      }).map(text=>text.textContent));
    }));
    assert.deepEqual(collisions,[],'gap labels never cover neighboring source labels, titles or times');
  }
  await checkGapClearance();
  const shared = rows.filter({hasText:"热拿铁"});
  assert.equal(await shared.count(),1);
  assert.equal(await shared.getByText("站起来伸展",{exact:true}).count(),0,"each event retains an independent node");
  assert.equal(await shared.locator('time').count(),1);
  assert.equal(await shared.getByText("同一时刻",{exact:true}).count(),0);
  assert.equal(await timeline.locator('[data-interval]').count(),0,"calendar colors only appear on dots");
  const dot = rows.filter({has:page.locator('[data-timeline-card="calendar:2:'+date+'"]')}).locator('[data-calendar-color]');
  assert.equal(await dot.getAttribute('data-calendar-color'),'#54b3a1');
  const dotMaterial=await dot.evaluate(element=>({border:getComputedStyle(element).borderWidth,background:getComputedStyle(element).backgroundImage,shadow:getComputedStyle(element).boxShadow}));
  assert.equal(dotMaterial.border,'1px');
  assert.notEqual(dotMaterial.background,'none');
  assert(!dotMaterial.shadow.includes('5px'),'glass dots have a thin tinted edge');
  assert.equal(await timeline.getByText('与上一条重叠',{exact:true}).count(),0);
  assert.equal(await timeline.locator('[class*="overlapContext"]').count(),0);
  const band=timeline.locator('[data-overlap-band]');
  assert.equal(await band.count(),0);
  assert.equal(await shared.getByText("250 ml").count(),1);
  assert.equal(await timeline.getByText("≈320 kcal").count(),1);
  async function checkDotAlignment() {
    const offsets = await rows.evaluateAll(elements => elements.map(row => {
      const clocks = row.querySelectorAll("time");
      const dot = row.querySelector("[data-timeline-dot]").getBoundingClientRect();
      const middle = (clocks[0].getBoundingClientRect().top + clocks[clocks.length - 1].getBoundingClientRect().bottom) / 2;
      return Math.abs((dot.top + dot.bottom) / 2 - middle);
    }));
    assert(offsets.every(offset => offset < 1), JSON.stringify(offsets));
  }
  async function checkOverlapRows() {
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.allSettled(document.getAnimations().filter(a => a.effect?.getTiming().iterations === 1).map(a => a.finished));
    });
    await checkDotAlignment();
    const group = timeline.locator("[data-timeline-overlap-group]");
    assert.equal(await group.getByText("重叠时段 · 50m").count(),1);
    const hints = group.locator('[data-overlap-row="member"] [data-timeline-row]');
    assert.equal(await hints.count(),2);
    assert.equal(await hints.locator("time").count(),4);
    assert.equal(await shared.getByText(/重叠/).count(),0);
    assert(await hints.evaluateAll(elements=>elements.every(row=>{
      const title = row.querySelector("strong").getBoundingClientRect();
      const metric = row.querySelector('[class*="metric"]').getBoundingClientRect();
      return title.right <= metric.left && metric.right <= row.getBoundingClientRect().right + 1;
    })));
  }
  await checkOverlapRows();
  assert.equal(await timeline.locator('[data-overlapping]').count(),0,'no event-group brackets');
  const longTitle=timeline.locator('[data-timeline-card="calendar:22"] > button strong');
  await longTitle.waitFor();
  assert(await longTitle.evaluate(element=>element.scrollHeight<=element.clientHeight+1));
  assert.equal(await longTitle.evaluate(element=>getComputedStyle(element).whiteSpace),'normal');
  assert.equal(await timeline.getByText("全天",{exact:true}).filter({visible:true}).count(),1);
  assert.equal(await timeline.getByText("仅日期",{exact:true}).filter({visible:true}).count(),1);
  await fs.mkdir(path.dirname(output),{recursive:true});
  await page.evaluate(()=>document.fonts.ready);
  await timeline.screenshot({path:output,animations:'disabled'});
  const writing = timeline.locator('[data-timeline-card="calendar:2:'+date+'"] > button');
  await writing.click();
  const expanded = timeline.locator('[data-expanded="true"]');
  await expanded.waitFor();
  await expanded.getByRole('button',{name:'定义解读规则',exact:true}).waitFor();
  assert.equal(await expanded.locator('[class*="listDetails"] [class*="detailTime"]').count(),0,'expanded details do not repeat the summary time');
  assert.equal(await expanded.locator('[class*="listDetails"] [class*="detailSource"]').count(),0,'expanded details do not repeat the source');
  await checkOverlapRows();
  assert.match(await expanded.locator("[data-overlap-details]").innerText(), /晨间播放列表/);
  const associated=timeline.locator('[data-timeline-card="calendar:22"] > button');
  await associated.click();
  await expanded.getByText('阅读原始记录备注',{exact:true}).waitFor();
  assert.equal(await expanded.locator('[class*="listDetails"]').getByText('Library · Second floor',{exact:true}).count(),1,'associated location stays accessible');
  assert.equal(await expanded.count(),1);
  assert.equal(await page.getByRole('dialog').count(),0);
  const openTracker = expanded.getByRole("link",{name:"打开观测记录",exact:true});
  assert.equal(await openTracker.getAttribute("href"),"/trackers/2?entry=31");
  assert.equal(await openTracker.locator("svg").count(),1);
  const box = await openTracker.boundingBox();
  assert(box.width >= 44 && box.height >= 44);
  assert.equal(await expanded.getByRole("link",{name:"关联设置"}).count(),1);
  await associated.press('Escape');
  assert.equal(await associated.getAttribute('aria-expanded'),'false');
  const playlist = timeline.locator('[data-timeline-card="tracker:5"] > button');
  await playlist.click();
  assert.equal(await openTracker.getAttribute("href"),"/tracker?entry=5");
  assert.equal(await expanded.locator("[data-overlap-details]").count(),1);
  assert.equal(await expanded.getByText("无其他详情").count(),0);
  await playlist.press("Escape");
  for(const mode of ['light','dark'])for(const width of [320,402,1280]){
    await page.locator('html').evaluate((element,mode)=>{element.dataset.mode=mode;},mode);
    await page.setViewportSize({width,height:874});
    await checkOverlapRows();
    await checkGapClearance();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert(await longTitle.evaluate(element=>element.scrollHeight<=element.clientHeight+1));
    const record=timeline.locator('[data-timeline-card="calendar:22"]');
    assert((await record.boundingBox()).width <= (await timeline.boundingBox()).width);
  }
  await page.setViewportSize({width:402,height:874});
  const setTheme = async theme => page.locator('html').evaluate((element, value) => {
    localStorage.setItem("evaorbit.localDesignTheme", value);
    element.dataset.designTheme = value;
    window.dispatchEvent(new Event("evaorbit:design-theme"));
  }, theme);
  await setTheme("spectrum");
  for (const mode of ["light","dark"]) {
    await page.locator("html").evaluate((node,value)=>{node.dataset.mode=value;},mode);
    const pillRadii=await page.locator(".home-calendar-grid").evaluate(grid=>[
      getComputedStyle(grid.querySelector("button.selected .home-date-pill")).borderRadius,
      getComputedStyle(grid.querySelector("button:not(.selected) .home-date-pill")).borderRadius,
    ]);
    assert.deepEqual(pillRadii,["14px","14px"],"Selected and unselected dates use the same corner radius");
  }
  await page.locator("html").evaluate(node=>{node.dataset.mode="light";});
  const compact = timeline.locator('[data-timeline-overlap-group]');
  await compact.waitFor();
  assert.equal(await compact.count(), 1);
  assert.equal(await compact.locator('[data-overlap-row=member]').count(),2);
  assert.equal(await compact.locator('[data-overlap-row=member] time').count(),4);
  assert.equal(await compact.locator('button[aria-expanded=false]').count(),2);
  assert.equal(await band.count(),0,'Spectrum drops floating overlap marks');
  const backgroundOf = locator => locator.evaluate(el => getComputedStyle(el).backgroundColor);
  const assertOverlapSurface = async () => {
    assert.equal(await backgroundOf(compact), await backgroundOf(page.locator('.mobile-nav')), 'Spectrum overlap wrapper matches bottom navigation');
  };
  const featureSummary=compact.locator('[data-overlap-row=member] [data-feature-surface] [data-timeline-card] > button').first();
  const summaryGeometry=()=>featureSummary.evaluate(button=>{
    const record=button.closest('[data-timeline-row]');
    const title=button.querySelector('strong').getBoundingClientRect();
    const rowLeft=record.getBoundingClientRect().left; return {titleLeft:title.left-rowLeft,timeRight:Math.max(...Array.from(record.querySelectorAll('time')).map(time=>time.getBoundingClientRect().right))-rowLeft};
  });
  for(const width of [320,402]) {
    await page.setViewportSize({width,height:874});
    await featureSummary.evaluate(button=>button.scrollIntoView({block:"center",behavior:"instant"}));
    const before=await summaryGeometry();
    await assertOverlapSurface();
    await featureSummary.click();
    await assertOverlapSurface();
    const after=await summaryGeometry();
    assert(Math.abs(after.titleLeft-before.titleLeft)<1,'expanding a feature card preserves the title column: '+JSON.stringify({before,after}));
    assert(after.titleLeft>after.timeRight,'title never overlaps start/end times');
    await featureSummary.press('Escape');
  }

  assert.equal(await timeline.locator('[data-untimed-kind]').count(), 2, 'all-day and date-only keep separate left labels');
  await page.evaluate(()=>document.activeElement?.blur());
  for (const mode of ['light','dark']) {
    await page.locator('html').evaluate((element, value) => { element.dataset.mode = value; }, mode);
    await page.setViewportSize({width:320,height:874});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await page.setViewportSize({width:402,height:874});
    await page.evaluate(()=>document.fonts.ready);
    await assertOverlapSurface();
    await timeline.locator('[class*="chronology"]').first().screenshot({path:output.replace(/\.png$/,'-spectrum-'+mode+'.png'),animations:'disabled'});
  }
  await page.getByRole('button',{name:new RegExp('^'+previous)}).click();
  await timeline.locator('[data-timeline-card="calendar:20:'+previous+'"]').waitFor();
  assert.equal(await compact.count(), 0, 'point events and touching durations have no overlap note');
  await setTheme('vintage');
  const sleep=timeline.locator('[data-timeline-card="calendar:20:'+previous+'"]');
  await sleep.waitFor();
  assert.equal(await timeline.locator('[data-overlapping="true"]').count(),0,'exclusive endpoints do not create overlapping paragraphs');
  assert((await sleep.boundingBox()).height<180,'long sleep stays compact');
  assert.match(await sleep.innerText(),/7h 21m/);
  assert.deepEqual(await rows.filter({hasText:"睡眠"}).locator("time").allTextContents(), ["01:59","09:20"]);
  const overnight = rows.filter({hasText:"跨夜阅读"});
  assert.deepEqual(await overnight.locator("time").allTextContents(), ["23:25","00:35"]);
  assert.match(await overnight.innerText(), /11-23/);
  assert.match(await overnight.innerText(), /1h 10m/);
  await checkDotAlignment();
  assert.equal(await rows.locator("[class*=listSource]").filter({hasText:"重叠"}).count(),0);
  await timeline.screenshot({path:output.replace(/\.png$/,'-overnight.png'),animations:'disabled'});
  await page.getByRole('button',{name:new RegExp('^'+earlier)}).click();
  await setTheme('spectrum');
  assert.equal(await rows.count(),0);
  await timeline.getByRole('button',{name:'再显示 1 条'}).click();
  assert.equal(await timeline.locator('[data-untimed-kind]').count(), 1, 'a single left label survives expanding the date-only group');
  await timeline.locator('[class*=untimed]').first().screenshot({path:output.replace(/\.png$/,'-spectrum-untimed.png'),animations:'disabled'});
  await setTheme('vintage');
  const dateOnly=timeline.getByRole('button',{name:/无时刻记录 4/});
  await dateOnly.click();
  assert.equal(await dateOnly.getAttribute('aria-expanded'),'true');
  assert.equal(await timeline.locator('[data-expanded="true"] [class*="listDetails"]').getByText('仅日期',{exact:true}).count(),0,'date-only status remains in the summary');
  await page.emulateMedia({reducedMotion:'reduce'});
  await dateOnly.press('Escape');
  assert.equal(await dateOnly.getAttribute('aria-expanded'),'false');
  await setTheme("spectrum");
  await page.getByRole("button",{name:new RegExp("^"+staggerDay)}).click();
  const middleCard = timeline.locator('[data-timeline-card="calendar:41:'+staggerDay+'"]');
  await middleCard.waitFor();
  const groupMembership = () => rows.evaluateAll(elements => elements.map(row=>row.parentElement.dataset.overlapRow ?? null));
  const geometry = () => rows.evaluateAll(elements => elements.map(row=>{
    const rect = row.querySelector("[data-timeline-card]").parentElement.getBoundingClientRect();
    return { left:rect.left, right:rect.right, top:rect.top, bottom:rect.bottom, time:row.querySelector("time").getBoundingClientRect().left };
  }));
  for(const width of [320,402]) {
    await page.setViewportSize({width,height:874});
    assert.deepEqual(await groupMembership(),["member","member","member",null]);
    const [a,b,c,d] = await geometry();
    assert.equal(a.left,b.left); assert.equal(b.left,c.left);
    assert.equal(a.right,b.right); assert.equal(b.right,c.right);
    assert.equal(a.time,b.time); assert.equal(b.time,c.time);
    assert(a.bottom < b.top && b.bottom < c.top,"group rows remain individually legible");
    assert(d.top > c.bottom,"touching event remains outside the group");
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  }
  for(const mode of ["light","dark"]) {
    await page.locator("html").evaluate((element,value)=>{element.dataset.mode=value}, mode);
    await timeline.locator("[class*=chronology]").first().screenshot({path:output.replace(/\.png$/,"-stagger-"+mode+".png"),animations:"disabled"});
  }
  await middleCard.getByRole("button").first().click();
  assert.equal(await middleCard.getByRole("button").first().getAttribute("aria-expanded"),"true");
  assert.deepEqual(await groupMembership(),["member","member","member",null],"opening a card preserves the group");
  await middleCard.getByRole("button").first().press("Escape");
  assert.deepEqual(await groupMembership(),["member","member","member",null]);
  await setTheme("vintage");
  await compact.getByText("3 条",{exact:true}).waitFor();
  assert.deepEqual(await groupMembership(),["member","member","member",null],"Vintage preserves the same overlap members");
  await checkDotAlignment();
  assert.deepEqual(errors,[]);
  await page.getByRole("button",{name:new RegExp("^"+summaryDay)}).click();
  const summaryCard=id=>timeline.locator('[data-timeline-card="'+id+'"]');
  const summaryRows=[
    ["health:60",["58.25 kg"]],["drink:61",["250 ml","转角咖啡"]],["food:62",["香菇饭","晚餐","≈530 kcal","小馆"]],
    ["person:63",["见面","丹妮、Ruby"]],["training:64",["有氧 · 新手椭圆机","35m"]],
    ["journal:49:"+summaryDay,["回家之后 逛公园"]],["journal:50:"+summaryDay,["1 张照片"]],
    ["journal:51:"+summaryDay,["Autumn Song"]],["journal:52:"+summaryDay,["晚饭后的小事"]],
  ];
  for(const theme of ["vintage","spectrum"]) {
    await setTheme(theme);
    for(const mode of ["light","dark"])for(const width of [320,402]) {
      await page.locator("html").evaluate((element,value)=>{element.dataset.mode=value},mode);
      await page.setViewportSize({width,height:874});
      for (const [id,fragments] of summaryRows) {
        const row=summaryCard(id);
        await row.waitFor();
        for(const fragment of fragments)assert((await row.innerText()).includes(fragment),theme+" "+mode+" "+id+" "+fragment);
        assert((await row.boundingBox()).width<=(await timeline.boundingBox()).width);
      }
      const note=summaryCard("journal:49:"+summaryDay);
      const journalLink=note.getByRole("link");
      assert.equal(await journalLink.getAttribute("href"),"/journal/49");
      assert.equal(await note.getByRole("button").count(),0);
      assert.equal(await journalLink.evaluate(el=>{const style=getComputedStyle(el,"::after");return style.display==="none"||["none","normal"].includes(style.content)}),true);
      assert(!/private-diary|r2-day:|PRIVATE_BODY_NOT_IN_TIMELINE/.test(await timeline.innerText()));
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    }
  }
  await summaryCard("journal:49:"+summaryDay).getByRole("link").click();
  await timeline.waitFor({state:"hidden"});
  console.log(JSON.stringify({passed:true,latestFirst:true,completeTitles:true,calendarDots:true,sameTime:true,compactSleep:true,inlineDetails:true,widths:[320,402,1280]}));

} finally {
  await browser?.close();await server?.close();
  const {createServer:probeServer}=await import('node:net');await new Promise((resolve,reject)=>{const probe=probeServer();probe.once('error',reject);probe.listen(port,'127.0.0.1',()=>probe.close(error=>error?reject(error):resolve()));});console.log(JSON.stringify({closedTestPort:port}));
}
