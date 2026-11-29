import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { createServer } from "vite";
import { buildCalendarTimelineEvents } from "../src/lib/calendar-timeline.ts";
import { dateRange } from "../src/lib/time.ts";
import { freeLocalPort } from "./local-navigation-browser.mjs";

const { chromium } = await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE || "playwright");
const output = process.argv[2] ?? "tmp/home-day-timeline.png";
const accountId = "10000000-0000-4000-8000-000000000001";
const date = "2026-11-25", previous = "2026-11-24", earlier = "2026-11-23";
const at = (time, day = date) => new Date(`${day}T${time}+08:00`).toISOString();
const capturedAt = at("13:30");

function record(id, sourceType, title, occurredAt, endAt = null, hasExplicitTime = true, detail = "", metadata = {}) {
  return { id: `${sourceType}:${id}`, sourceId: id, eventType: `${sourceType}.record`, sourceType, title, occurredAt,
    endAt, hasExplicitTime, detail, href: `/${sourceType}`, metadata, relatedPeople: [], relatedPets: [] };
}

function calendar(id, title, startAt, endAt, isAllDay = false) {
  return { id, title, startAt, endAt, isAllDay, status: "confirmed", timezone: "Asia/Shanghai", notes: "", location: "", createdAt: capturedAt, updatedAt: capturedAt, ...(id === 2 ? { calendarSource: { name: "Focus", color: "#54b3a1" } } : {}) };
}

const days = {
  [date]: [
    ...buildCalendarTimelineEvents([
      calendar(1, "图书馆还书日", date, "2026-11-26", true),
      calendar(2, "写作 · 上午专注", at("09:30"), at("11:00")),
    ], dateRange(date)),
    record(3, "cat", "给小满梳毛", at("12:00"), null, false),
    record(4, "food", "早餐", at("08:45"), null, true, "鸡蛋吐司"),
    record(5, "tracker", "晨间播放列表", at("10:05"), at("10:55")),
    record(6, "drink", "热拿铁", at("10:40:05")),
    record(7, "health", "站起来伸展", at("10:40:41")),
    record(8, "food", "午餐", at("12:30"), at("13:00"), false, "鳗鱼饭", {
      calendarMeal: { startAt: at("12:30"), endAt: at("13:00") },
    }),
  ],
  [previous]: [
    ...buildCalendarTimelineEvents([
      calendar(9, "跨夜阅读", at("23:25", earlier), at("00:35", previous)),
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
  const ticks = timeline.locator('[class*="timeTick"]');
  const bands = timeline.locator('[data-interval]');
  const dots = timeline.locator('[class*="timeDot"]');
  const coffee = timeline.getByRole("button", { name: /热拿铁/ });
  const stretch = timeline.getByRole("button", { name: /站起来伸展/ });
  await coffee.waitFor();await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(300);
  const [coffeeBox,stretchBox]=await page.evaluate(()=>['drink:6','health:7'].map(id=>{const r=document.querySelector('[data-timeline-card="'+id+'"] > button').getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};}));
  assert(Math.abs(coffeeBox.y-stretchBox.y)<.1,"simultaneous records align vertically");
  assert(coffeeBox.x + coffeeBox.width < stretchBox.x || stretchBox.x + stretchBox.width < coffeeBox.x, "two records get independent targets on opposite sides");
  assert.equal(await timeline.getByText("全天", { exact: true }).filter({visible:true}).count(), 1);
  assert.equal(await timeline.getByText("仅日期", { exact: true }).filter({visible:true}).count(), 1);
  const untimedRows = timeline.locator('[class*="untimedList"] > li');
  const mixedRows = await Promise.all((await untimedRows.all()).map(row => row.boundingBox()));
  assert.equal(mixedRows[0].x, mixedRows[1].x);
  assert(mixedRows[1].y >= mixedRows[0].y + mixedRows[0].height);
  assert.equal(await dots.count(), 2, "same-minute point records share a mark");
  await timeline.getByText("1 小时 30 分 间隔", { exact: true }).waitFor();
  const boxes = async locator => Promise.all((await locator.all()).map(item => item.boundingBox()));
  const points = await boxes(dots);
  const writing = await boxes(timeline.locator(`[data-interval="calendar:2:${date}"]`));
  assert.equal(await timeline.locator(`[data-interval="calendar:2:${date}"]`).first().getAttribute("data-calendar-color"), "#54b3a1");
  assert.notEqual(await timeline.getByRole("button", { name: /写作 · 上午专注/ }).evaluate(element => getComputedStyle(element).backgroundImage), "none", "source color keeps the shared glass highlight");
  const playlist = await timeline.locator('[data-interval="tracker:5"]').boundingBox();
  const lunch = await timeline.locator('[data-interval="food:8"]').boundingBox();
  const hour = (points[1].y - points[0].y) * 60 / 115;
  assert.equal(await ticks.count(), 0, "axis has no ruler ticks");
  assert(Math.abs(writing.reduce((total,band)=>total+band.height,0)-hour*1.5)<1);
  assert(Math.abs(playlist.height-hour*50/60)<1);
  assert(lunch.height>0,"Calendar-resolved meal colors the axis");
  const writingEnd = Math.max(...writing.map(band => band.y + band.height));
  assert(Math.abs(lunch.y - writingEnd - 62) < 1, "long empty interval is compressed and labeled");
  assert.equal(writing[1].y, playlist.y);
  assert.equal(playlist.x, writing[1].x);
  assert.equal(playlist.width, writing[1].width);
  assert.equal(await timeline.locator('[data-interval="tracker:5"]').getAttribute("data-overlap"), "true");

  await page.evaluate(() => document.fonts.ready);
  await fs.mkdir(path.dirname(output), { recursive: true });
  await timeline.screenshot({ path: output, animations: "disabled", style: ".mobile-global-header, .mobile-nav, [data-parlor-activity], .home-quick-log-trigger { visibility: hidden !important; }" });
  await page.locator("html").evaluate(element => { element.dataset.mode = "dark"; });
  await timeline.screenshot({ path: output.replace(/\.png$/, "-dark.png"), animations: "disabled", style: ".mobile-global-header, .mobile-nav, [data-parlor-activity], .home-quick-log-trigger { visibility: hidden !important; }" });
  await page.locator("html").evaluate(element => { element.dataset.mode = "light"; });
  await timeline.locator('[class*="timePlot"]').evaluate(element => { element.dataset.overlapStyle = "blend"; });
  await timeline.screenshot({ path: output.replace(/\.png$/, "-blend.png"), animations: "disabled", style: ".mobile-global-header, .mobile-nav, [data-parlor-activity], .home-quick-log-trigger { visibility: hidden !important; }" });
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 874 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  }
  await page.setViewportSize({ width: 402, height: 874 });
  await page.getByRole("button", { name: new RegExp(`^${previous}`) }).click();
  await timeline.getByRole("button", { name: /跨夜阅读/ }).waitFor();
  assert.match(await timeline.getByRole("button", { name: /跨夜阅读/ }).innerText(), /前一日 23:25/);
  const midnight = await timeline.locator('[class*="timeRuler"]').boundingBox();
  const overnight = await bands.first().boundingBox();
  assert(Math.abs(midnight.y + hour / 4 - overnight.y) < 1);
  assert(Math.abs(overnight.height - hour * 35 / 60) < .1);
  assert.equal(await timeline.getByText("7 小时 21 分",{exact:true}).filter({visible:true}).count(),0,"occupied compression does not duplicate event duration");
  const sleepBand = await timeline.locator(`[data-interval="calendar:20:${previous}"]`).boundingBox();
  assert(Math.abs(sleepBand.height - 80) < .1, "long sleep compresses while preserving its true duration label");
  await timeline.screenshot({ path: output.replace(/\.png$/, "-overnight.png"), animations: "disabled", style: ".mobile-global-header, .mobile-nav, [data-parlor-activity], .home-quick-log-trigger { visibility: hidden !important; }" });

  const groupButton=timeline.getByRole('button',{name:/01:00 \/ 01:05/});
  await groupButton.click();await page.waitForTimeout(350);
  const panel=timeline.locator('[data-expanded="true"]');assert.equal(await panel.count(),1);
  assert.equal(await page.getByRole('dialog').count(),0);
  await panel.getByRole('heading',{name:'整理相册',exact:true}).waitFor();
  const groupText=await panel.innerText();assert(groupText.indexOf('整理相册')<groupText.indexOf('喝水'));assert(groupText.indexOf('整理相册')<groupText.indexOf('记下今天的心情'));
  await timeline.screenshot({path:output.replace(/\.png$/,'-expanded-group.png'),animations:'disabled'});
  await panel.locator(':scope > button').click();await page.waitForTimeout(350);assert.equal(await panel.count(),0);
  await page.getByRole('button',{name:new RegExp('^'+date)}).click();
  const writingButton=timeline.getByRole('button',{name:/写作 · 上午专注/});await writingButton.waitFor();
  await writingButton.scrollIntoViewIfNeeded();const before=await timeline.getByRole('button',{name:/晨间播放列表/}).boundingBox();const beforeScroll=await page.evaluate(()=>scrollY);
  await writingButton.click();await page.waitForTimeout(350);
  const expanded=timeline.locator('[data-expanded="true"]');assert.equal(await expanded.count(),1);
  const after=await timeline.getByRole('button',{name:/晨间播放列表/}).boundingBox();assert(after.y+await page.evaluate(()=>scrollY)>before.y+beforeScroll+40,'following cards move down');
  const bounds=await expanded.boundingBox(),plot=await timeline.locator('[class*="timePlot"]').boundingBox();assert(Math.abs(bounds.width-plot.width)<2,'expanded card crosses the axis');
  assert.match(await expanded.innerText(),/09:30 → 11:00 · 1 小时 30 分/);
  assert.equal(await expanded.getByRole('button',{name:'解读规则',exact:true}).evaluate(element=>getComputedStyle(element).borderWidth),'0px');
  assert.equal(await expanded.getByText(/同步的日历事项/).count(),0);
  await timeline.screenshot({path:output.replace(/\.png$/,'-expanded.png'),animations:'disabled'});
  for(const mode of ['light','dark'])for(const width of [320,402,1280]){
    await page.locator('html').evaluate((element,mode)=>{element.dataset.mode=mode;},mode);await page.setViewportSize({width,height:874});await page.waitForTimeout(250);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await timeline.screenshot({path:output.replace(/\.png$/,'-expanded-'+mode+'-'+width+'.png'),animations:'disabled'});
  }
  await page.setViewportSize({width:402,height:874});
  const rich=timeline.locator('[data-timeline-card="calendar:22"]');assert.equal(await rich.getAttribute('data-full'),'true');
  await rich.scrollIntoViewIfNeeded();await rich.evaluate(element=>element.addEventListener('pointerdown',()=>{window.__timelineReadingTop=element.getBoundingClientRect().top;},{once:true}));await rich.locator(':scope > button').click();const readingTop=await page.evaluate(()=>window.__timelineReadingTop);await page.waitForTimeout(400);
  assert(Math.abs((await rich.boundingBox()).y-readingTop)<3,'switching expansion preserves reading position');
  assert.equal(await timeline.locator('[data-expanded="true"]').count(),1);await rich.getByText('阅读原始记录备注',{exact:true}).waitFor();assert.match(await rich.innerText(),/15:10 → 16:20 · 1 小时 10 分/);
  await timeline.screenshot({path:output.replace(/\.png$/,'-associated.png'),animations:'disabled'});
  const coffeeButton=timeline.getByRole('button',{name:/热拿铁/});await coffeeButton.click();await page.waitForTimeout(350);assert.equal(await timeline.locator('[data-expanded="true"]').count(),1);assert.match(await timeline.locator('[data-expanded="true"]').innerText(),/热拿铁/);
  const sibling=await timeline.locator('[data-timeline-card="health:7"]').boundingBox(),sharedDot=await timeline.locator('[data-timeline-card="health:7"]').locator('..').locator('[class*=timeDot]').boundingBox();assert(Math.abs(sharedDot.y+sharedDot.height/2-sibling.y-22)<1,'shared point follows the visible sibling card');
  await coffeeButton.press('Escape');await page.waitForTimeout(250);assert.equal(await timeline.locator('[data-expanded="true"]').count(),0);
  await page.emulateMedia({reducedMotion:'reduce'});await writingButton.press('Enter');assert.equal(await writingButton.getAttribute('aria-expanded'),'true');await writingButton.press('Enter');
  await page.getByRole('button',{name:new RegExp('^'+earlier)}).click();await timeline.getByRole('button',{name:'再显示 1 条'}).click();await timeline.getByRole('button',{name:/无时刻记录 4/}).click();assert.equal(await timeline.locator('[data-expanded="true"]').count(),1);assert.match(await timeline.locator('[data-expanded="true"]').innerText(),/仅日期/);
  assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,inline:true,mixedWidths:true,groupChronology:true,singleExpanded:true,reducedMotion:true,dateOnly:true,widths:[320,402,1280]}));
} finally {
  await browser?.close();await server?.close();
  const {createServer:probeServer}=await import('node:net');await new Promise((resolve,reject)=>{const probe=probeServer();probe.once('error',reject);probe.listen(port,'127.0.0.1',()=>probe.close(error=>error?reject(error):resolve()));});console.log(JSON.stringify({closedTestPort:port}));
}
