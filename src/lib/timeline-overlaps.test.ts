import assert from "node:assert/strict";
import test from "node:test";
import { timelineOverlapGroups, timelineOverlapMs, timelineOverlaps } from "./timeline-overlaps.ts";

test("marks only actual intersections, not whole connected event groups", () => {
  assert.deepEqual(timelineOverlaps([{ start: 0, end: 100 }, { start: 10, end: 20 }, { start: 80, end: 120 }]), [{ start: 10, end: 20 }, { start: 80, end: 100 }]);
});

test("merges continuous coverage by multiple events", () => {
  assert.deepEqual(timelineOverlaps([{ start: 0, end: 100 }, { start: 10, end: 50 }, { start: 30, end: 80 }]), [{ start: 10, end: 80 }]);
});

test("ignores points, touching endpoints, and invalid intervals", () => {
  assert.deepEqual(timelineOverlaps([{ start: 0, end: 10 }, { start: 10, end: 20 }, { start: 5, end: 5 }, { start: NaN, end: 20 }, { start: 9, end: 1 }]), []);
});

test("supports intervals clipped to the start of a day", () => {
  assert.deepEqual(timelineOverlaps([{ start: 0, end: 35 }, { start: 0, end: 15 }]), [{ start: 0, end: 15 }]);
});

test("compact timeline reports the actual intersection, excluding touching and point records", () => {
  const sleep = { start: 6 * 60_000, end: 560 * 60_000 };
  assert.equal(timelineOverlapMs(sleep, { start: 0, end: 6 * 60_000 }), 0);
  assert.equal(timelineOverlapMs(sleep, { start: 0, end: 11 * 60_000 }), 5 * 60_000);
  assert.equal(timelineOverlapMs(sleep, { start: 7 * 60_000, end: 7 * 60_000 }), 0);
  assert.equal(timelineOverlapMs(sleep, { start: 0, end: NaN }), 0);
});

test("groups three consecutive short events with their shared overnight event", () => {
  const result = timelineOverlapGroups([
    { start: 159, end: 599 }, { start: 126, end: 126 }, { start: 108, end: 113 },
    { start: 98, end: 108 }, { start: 91, end: 98 }, { start: 0, end: 159 }
  ]);
  assert.deepEqual(result.groups, [[2, 3, 4, 5]]);
  assert.deepEqual(result.matches[5], [{ index: 2, ms: 5 }, { index: 3, ms: 10 }, { index: 4, ms: 7 }]);
  assert.deepEqual(result.matches[2], [{ index: 5, ms: 5 }]);
  assert.deepEqual(result.matches[0], []);
  assert.deepEqual(result.matches[1], []);
});

test("keeps disjoint groups separate, including touching and point records between members", () => {
  assert.deepEqual(timelineOverlapGroups([
    { start: 30, end: 45 }, { start: 35, end: 35 }, { start: 32, end: 39 },
    { start: 10, end: 30 }, { start: 12, end: 24 }
  ]).groups, [[0, 2], [3, 4]]);
});
