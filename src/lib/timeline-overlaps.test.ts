import assert from "node:assert/strict";
import test from "node:test";
import { timelineOverlapMs, timelineOverlaps } from "./timeline-overlaps.ts";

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
