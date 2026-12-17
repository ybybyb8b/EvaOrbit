import assert from "node:assert/strict";
import { test } from "node:test";
import { recoveryTrainingVideo, trainingRecoveryMode, optionalTrainingChoices } from "./training-period.ts";
import type { TrainingLibraryItem } from "./training-library.ts";

test("Training recovery follows actual dates and does not guess an end", () => {
  const open = { startedOn: "2026-12-16", endedOn: null };
  assert.equal(trainingRecoveryMode([], "2026-12-16"), null);
  assert.equal(trainingRecoveryMode([open], "2026-12-15"), null);
  assert.equal(trainingRecoveryMode([open], "2026-12-16"), "rest");
  assert.equal(trainingRecoveryMode([open], "2026-12-17"), "rest");
  assert.equal(trainingRecoveryMode([open], "2026-12-18"), "optional");
  assert.equal(trainingRecoveryMode([open], "2027-01-01"), "optional");
  const ended = { startedOn: "2026-12-16", endedOn: "2026-12-21" };
  assert.equal(trainingRecoveryMode([ended], "2026-12-21"), "optional");
  assert.equal(trainingRecoveryMode([ended], "2026-12-22"), null);
  assert.equal(trainingRecoveryMode([ended, { startedOn: "2026-11-22", endedOn: null }], "2026-12-22"), null);
  assert.equal(trainingRecoveryMode([ended, { startedOn: "2026-12-23", endedOn: null }], "2026-12-22"), null);
});

test("The optional workout uses the exact stored video and does not guess a title match", () => {
  const course = { trainingType: "strength" as const, bodyParts: [], durationMinutes: null, teacher: "Anna", notes: "", exercises: [], videoEntry: true as const };
  const library: Extract<TrainingLibraryItem, {kind:"course"}>[] = [
    { id: 4, kind: "course", name: "Anna", course: { ...course, videos: [{ url: "https://www.bilibili.com/video/BV16Df6YTEtx/" }] } },
    { id: 5, kind: "course", name: "wrong host", course: { ...course, videos: [{ url: "https://example.test/video/BV1iz421m79N/" }] } },
    { id: 6, kind: "course", name: "wrong part", course: { ...course, videos: [{ url: "https://www.bilibili.com/video/BV1iz421m79N/?p=2" }] } },
    { id: 7, kind: "course", name: "手臂跟练", course: { ...course, videos: [{ url: "https://www.bilibili.com/video/BV1iz421m79N/" }] } },
  ];
  const arms=optionalTrainingChoices.find(choice=>choice.id==="arms")!;
  assert.deepEqual(recoveryTrainingVideo(arms,library.slice(0,-1)), arms.video);
  assert.deepEqual(recoveryTrainingVideo(arms,library), { title:"手臂跟练", teacher:"Anna", libraryId:7, url:library[3].course.videos[0].url });
  for (const choice of optionalTrainingChoices) assert.deepEqual(recoveryTrainingVideo(choice,[]),choice.video);
  assert.equal(optionalTrainingChoices.length, 4);
  assert.equal(new Set(optionalTrainingChoices.map(choice => choice.video.url)).size, optionalTrainingChoices.length);
  assert.ok(optionalTrainingChoices.every(choice => choice.bodyParts.every(part => !["腿","核心"].includes(part))));
});
