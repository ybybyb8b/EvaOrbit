/** Continuous intervals during which at least two duration records are active. */
export function timelineOverlaps(intervals: ReadonlyArray<{ start: number; end: number }>) {
  const changes = new Map<number, number>();
  for (const { start, end } of intervals) {
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    changes.set(start, (changes.get(start) ?? 0) + 1);
    changes.set(end, (changes.get(end) ?? 0) - 1);
  }
  const boundaries = [...changes.keys()].sort((a, b) => a - b);
  const ranges: Array<{ start: number; end: number }> = [];
  let active = 0;
  for (let index = 0; index < boundaries.length - 1; index++) {
    const start = boundaries[index], end = boundaries[index + 1];
    active += changes.get(start)!;
    if (active < 2) continue;
    const previous = ranges.at(-1);
    if (previous?.end === start) previous.end = end;
    else ranges.push({ start, end });
  }
  return ranges;
}

/** Intersection of two duration records; touching endpoints and point records contribute nothing. */
export function timelineOverlapMs(a: { start: number; end: number }, b: { start: number; end: number }) {
  const overlap = Math.min(a.end, b.end) - Math.max(a.start, b.start);
  return Number.isFinite(overlap) && overlap > 0 ? overlap : 0;
}

/** Connected duration records, with direct intersections tracked separately from groups. */
export function timelineOverlapGroups(intervals: ReadonlyArray<{ start: number; end: number }>) {
  const parents = intervals.map((_, index) => index);
  const matches = intervals.map(() => [] as Array<{ index: number; ms: number }>);
  function root(index: number): number {
    while (index !== parents[index]) {
      parents[index] = parents[parents[index]];
      index = parents[index];
    }
    return index;
  }
  intervals.forEach((interval, index) => {
    for (let other = index + 1; other < intervals.length; other++) {
      const ms = timelineOverlapMs(interval, intervals[other]);
      if (!ms) continue;
      parents[root(other)] = root(index);
      matches[index].push({ index: other, ms });
      matches[other].push({ index, ms });
    }
  });
  const groups = new Map<number, number[]>();
  intervals.forEach((_, index) => {
    if (!matches[index].length) return;
    const group = root(index);
    const indices = groups.get(group) ?? [];
    indices.push(index);
    groups.set(group, indices);
  });
  return { groups: [...groups.values()], matches };
}
