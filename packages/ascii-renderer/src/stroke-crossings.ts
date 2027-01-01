/**
 * #3295: where drawn strokes run across each other, to refuse a port that adds
 * a crossing mermaid@12.3.0 does not have.
 */
import type { DrawingCoord } from './types.ts'

/** `points` without the ones a straight run passes through. */
function corners(points: readonly DrawingCoord[]): DrawingCoord[] {
  return points.filter((p, i) => {
    const [a, b] = [points[i - 1], points[i + 1]]
    return (
      !a ||
      !b ||
      !((a.x === p.x && p.x === b.x) || (a.y === p.y && p.y === b.y))
    )
  })
}

/**
 * How often a stroke of `a` runs across one of `b`, both passing on: a fork or
 * a corner is not a crossing.
 */
export function crossingCount(
  a: readonly DrawingCoord[],
  b: readonly DrawingCoord[],
): number {
  const inside = (v: number, p: number, q: number): boolean =>
    v > Math.min(p, q) && v < Math.max(p, q)
  const [m, n] = [corners(a), corners(b)]
  let count = 0
  for (let i = 1; i < m.length; i++) {
    for (let j = 1; j < n.length; j++) {
      const [p, q, r, t] = [m[i - 1]!, m[i]!, n[j - 1]!, n[j]!]
      const [v, h] =
        p.x === q.x
          ? [
              [p, q],
              [r, t],
            ]
          : [
              [r, t],
              [p, q],
            ]
      if (
        v[0]!.x === v[1]!.x &&
        h[0]!.y === h[1]!.y &&
        inside(v[0]!.x, h[0]!.x, h[1]!.x) &&
        inside(h[0]!.y, v[0]!.y, v[1]!.y)
      )
        count++
    }
  }
  return count
}
