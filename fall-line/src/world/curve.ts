/** Smooth curves through a few points, for the way of a run, its width and how steep it is. */
export type Points = readonly (readonly [at: number, value: number])[];

/** A smooth curve through the points that never swings past them. Before the first point and after the last one it stays level. */
export function through(points: Points): (at: number) => number {
  const n = points.length;
  const first = points[0]!;
  const last = points[n - 1]!;
  if (n === 1) return () => first[1];
  const slope: number[] = [];
  const steep: number[] = [];
  for (let i = 0; i + 1 < n; i += 1) steep.push((points[i + 1]![1] - points[i]![1]) / (points[i + 1]![0] - points[i]![0]));
  for (let i = 0; i < n; i += 1) {
    const a = steep[i - 1];
    const b = steep[i];
    // Level at the ends and at the turning points.
    slope.push(a === undefined || b === undefined || a * b <= 0 ? 0 : (2 * a * b) / (a + b));
  }
  let near = 0;
  return (at) => {
    if (at <= first[0]) return first[1];
    if (at >= last[0]) return last[1];
    // The next question is mostly about a place close to the last one.
    while (at < points[near]![0]) near -= 1;
    while (at >= points[near + 1]![0]) near += 1;
    const [x0, y0] = points[near]!;
    const [x1, y1] = points[near + 1]!;
    const wide = x1 - x0;
    const t = (at - x0) / wide;
    const t2 = t * t;
    const t3 = t2 * t;
    return y0 * (2 * t3 - 3 * t2 + 1) + slope[near]! * wide * (t3 - 2 * t2 + t) + y1 * (3 * t2 - 2 * t3) + slope[near + 1]! * wide * (t3 - t2);
  };
}
