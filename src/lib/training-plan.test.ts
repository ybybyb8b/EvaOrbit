import assert from "node:assert/strict";
import test from "node:test";
import { localizeSavedVideoCycleDescriptions, parseTrainingPlanCompletion, parseTrainingPlanWrite, retainedTrainingDay, trainingDayDraft, trainingTemplate, videoCycleTemplate } from "./training-plan.ts";

test("training template reuses log fields, with no invented duration or video URL", () => {
  const template = trainingTemplate();
  const plan = parseTrainingPlanWrite({ ...template, expectedVersion: 0 });
  assert.equal(plan.days.length, 4);
  assert.deepEqual(plan.days.map(day => day.durationMinutes), [null, 25, null, null]);
  assert.ok(plan.days.every(day => day.videoUrls.length === 0));
  const draft = trainingDayDraft({ ...template, version: 1, updatedAt: "" });
  template.days[0].content = "changed";
  template.days[0].bodyParts.push("背");
  assert.equal(draft.notes, "");
  assert.equal(draft.sessionDetails.plan.content, "Anna 手臂塑形视频 + 自主核心训练");
  assert.deepEqual(draft.bodyParts, ["手臂", "核心"]);
  assert.equal(draft.course, "");
  assert.equal(draft.sessionDetails.plan.dayNumber, 1);
});

test("reordering preserves current identity; removing it chooses next survivor, and empty has no current day", () => {
  const { days } = trainingTemplate();
  assert.equal(retainedTrainingDay(days, [...days].reverse(), "day-2"), "day-2");
  assert.equal(retainedTrainingDay(days, [days[0], days[2], days[3]], "day-2"), "day-3");
  assert.equal(retainedTrainingDay(days, [days[0], days[1]], "day-4"), "day-1");
  assert.equal(retainedTrainingDay(days, [], "day-2"), null);
  assert.equal(retainedTrainingDay([], [days[0]], null), "day-1");
});

test("plan boundaries reject invalid references, duplicate days, unsafe links and fractional duration", () => {
  const valid = { ...trainingTemplate(), expectedVersion: 0 };
  assert.throws(() => parseTrainingPlanWrite({ ...valid, currentDayId: "missing" }));
  assert.throws(() => parseTrainingPlanWrite({ ...valid, days: [], currentDayId: "day-1" }));
  assert.deepEqual(parseTrainingPlanWrite({ ...valid, days: [], currentDayId: null }).days, []);
  assert.throws(() => parseTrainingPlanWrite({ ...valid, days: [valid.days[0], valid.days[0]] }));
  for (const videoUrls of [["javascript:alert(1)"], ["data:text/html,test"], ["not-a-url"], Array(9).fill("https://example.com")]) {
    assert.throws(() => parseTrainingPlanWrite({ ...valid, days: [{ ...valid.days[0], videoUrls }] }));
  }
  assert.throws(() => parseTrainingPlanWrite({ ...valid, days: [{ ...valid.days[0], durationMinutes: 1.5 }] }));
  const withLinks = parseTrainingPlanWrite({ ...valid, days: [{ ...valid.days[0], videoUrls: ["https://example.com/a", "https://example.com/b"] }] });
  assert.equal(trainingDayDraft({ ...withLinks, version: 1, updatedAt: "" }).sessionDetails.videos.length, 2);
  assert.throws(() => parseTrainingPlanCompletion({ expectedVersion: 1, dayId: "day-1", requestKey: "invalid", log: {} }));
});

test("video trial persists alternate videos without replacing the cycle position", () => {
  for (const english of [false,true]) {
    const template=videoCycleTemplate(english);
    const written=parseTrainingPlanWrite({...template,expectedVersion:2});
    const plan={...written,version:3,updatedAt:""};
    assert.equal(plan.days.length,3);
    const full=trainingDayDraft(plan);
    const short=trainingDayDraft(plan,true);
    assert.match(full.sessionDetails.videos[0].url,/BV1MLkvzME8o/);
    assert.match(short.sessionDetails.videos[0].url,/BV1iz421m79N/);
    assert.equal(full.sessionDetails.plan.dayNumber,short.sessionDetails.plan.dayNumber);
    assert.notEqual(full.durationMinutes,short.durationMinutes);
    assert.equal(full.sessionDetails.exercises[0].id,"video-cycle-knee-pushup");
    assert.equal(short.sessionDetails.exercises[0].id,"video-cycle-interval-row");
    assert.notEqual(full.sessionDetails.plan.content,short.sessionDetails.plan.content);
    const legacy=structuredClone(plan);
    delete legacy.days[0].shortVersion!.content;
    delete legacy.days[0].shortVersion!.exercises;
    const inherited=trainingDayDraft({...legacy,...parseTrainingPlanWrite({...legacy,expectedVersion:3})},true);
    assert.equal(inherited.sessionDetails.exercises[0].id,"video-cycle-knee-pushup");
    const b={...plan,currentDayId:plan.days[1].id};
    assert.equal(trainingDayDraft(b,true).sessionDetails.videos.length,1);
    assert.match(trainingDayDraft(b).sessionDetails.videos[0].url,/BV1PeLm6JEFw/);
    assert.match(trainingDayDraft(b,true).sessionDetails.videos[0].url,/BV1M64y117Mw/);
    const c={...plan,currentDayId:plan.days[2].id};
    assert.equal(trainingDayDraft(c,true).sessionDetails.exercises[0].target,"30s");
    assert.equal(trainingDayDraft(c).sessionDetails.exercises.length,0);
    assert.deepEqual(trainingDayDraft(c).sessionDetails.videos.map(v => v.url.split("/")[4]),["BV1X5411d71V","BV1oy4y167Ui"]);
  }
});
test("alternate videos reject unsafe links and invalid durations", () => {
  const template=videoCycleTemplate(false);
  const payload={...template,expectedVersion:0};
  template.days[0].shortVersion!.durationMinutes=0;
  assert.throws(()=>parseTrainingPlanWrite(payload));
  template.days[0].shortVersion!.durationMinutes=20;
  template.days[0].shortVersion!.videos[0].url="javascript:alert(1)";
  assert.throws(()=>parseTrainingPlanWrite(payload));
});

test("video cycle instructions stay Chinese across UI languages", () => {
  const english = videoCycleTemplate(true);
  const chinese = videoCycleTemplate(false);
  assert.notEqual(english.days[0].name, chinese.days[0].name);
  for (const [index, day] of english.days.entries()) {
    assert.match(day.content, /[\u4e00-\u9fff]/);
    assert.equal(day.content, chinese.days[index].content);
    assert.match(day.shortVersion!.content!, /[\u4e00-\u9fff]/);
    assert.equal(day.shortVersion!.content, chinese.days[index].shortVersion!.content);
  }
});

test("only exact old descriptions change without modifying the plan or its progress", () => {
  const template = videoCycleTemplate(true);
  const saved = {...template, currentDayId: template.days[2].id, version: 17, updatedAt: ""};
  saved.days[0].content = "Swap the seated back extensions for knee push-ups. One weight throughout. If the whole session feels easy and steady twice, try +0.5 kg next time.";
  saved.days[0].shortVersion!.content = "Follow Anna, then do slow standing rows. Lower slowly and pause at the top.";
  saved.days[1].content = "My own English note";
  const adapted = localizeSavedVideoCycleDescriptions(saved);
  assert.equal(adapted.days[0].content, videoCycleTemplate(false).days[0].content);
  assert.equal(adapted.days[0].shortVersion!.content, videoCycleTemplate(false).days[0].shortVersion!.content);
  assert.equal(adapted.days[1].content, "My own English note");
  assert.equal(adapted.currentDayId, saved.currentDayId);
  assert.equal(adapted.version, saved.version);
  assert.match(saved.days[0].content, /^Swap the seated/);
});
