/**
 * Straighten sub-pixel jogs in orthogonal edge routes.
 *
 * ELK spreads parallel edges across each node's side relative to that node's
 * own width, so two edges between differently sized, centered nodes leave and
 * arrive at slightly different offsets. The route then runs straight, steps
 * sideways by a fraction of a pixel, and runs straight again — a visible kink
 * that also tilts the arrowhead off the edge's axis (#1388).
 */

import type { Point } from '@zombie-mermaid/core'

/** Largest sideways step, in px, treated as an artifact rather than a bend. */
const MAX_JOG = 1.5

/** Slack for deciding two coordinates are "the same" run. */
const EPS = 0.01

/**
 * Collapse `run, tiny step, run` into one straight run along the shared axis.
 * Pattern (vertical form): A-B vertical, B-C horizontal with |dx| <= MAX_JOG,
 * C-D vertical. Returns a new array; the input is not mutated.
 */
export function straightenTinyJogs(points: Point[]): Point[] {
  const out = points.map((p) => ({ ...p }))
  let i = 0
  while (i + 3 < out.length) {
    const [a, b, c, d] = [out[i]!, out[i + 1]!, out[i + 2]!, out[i + 3]!]
    const vertical =
      Math.abs(a.x - b.x) < EPS &&
      Math.abs(c.x - d.x) < EPS &&
      Math.abs(b.y - c.y) < EPS &&
      Math.abs(b.x - c.x) <= MAX_JOG &&
      Math.abs(b.x - c.x) >= EPS
    const horizontal =
      Math.abs(a.y - b.y) < EPS &&
      Math.abs(c.y - d.y) < EPS &&
      Math.abs(b.x - c.x) < EPS &&
      Math.abs(b.y - c.y) <= MAX_JOG &&
      Math.abs(b.y - c.y) >= EPS
    if (vertical) {
      const x = (a.x + d.x) / 2
      out.splice(i, 4, { x, y: a.y }, { x, y: d.y })
    } else if (horizontal) {
      const y = (a.y + d.y) / 2
      out.splice(i, 4, { x: a.x, y }, { x: d.x, y })
    } else {
      i++
    }
  }
  return out
}

// ----------------------------------------------------------------------------
// Terminal jogs: mermaid@12.3.0's `straightenEdgeTerminals` (elk/render.ts)
// ----------------------------------------------------------------------------

/** Longest sideways step at an edge's end that mermaid@12.3.0 straightens (`TERMINAL_JOG_MAX`). */
const TERMINAL_JOG_MAX = 16
/** Longest first run before that step (`TERMINAL_RUN_MAX`). */
const TERMINAL_RUN_MAX = 30

interface Run {
  old: [Point, Point]
  new: [Point, Point]
}
/** An edge label's box: centre and size. */
export interface LabelBox {
  centre: Point
  width: number
  height: number
}

const axisOf = (a: Point, b: Point): 'h' | 'v' | undefined => {
  const dx = Math.abs(b.x - a.x)
  const dy = Math.abs(b.y - a.y)
  return dx > EPS && dy <= EPS ? 'h' : dy > EPS && dx <= EPS ? 'v' : undefined
}

/**
 * `short run, small step, run...` at the front of a route becomes one run on the
 * first point's line: ELK leaves a port, steps over to the lane of the edge's
 * label and goes on, and mermaid draws that run straight out of the port.
 */
function straightenFront(pts: Point[]): { points: Point[]; run: Run } | null {
  if (pts.length < 5) return null
  const [p0, p1, p2, p3] = pts as [Point, Point, Point, Point]
  const axis = axisOf(p0, p1)
  if (
    !axis ||
    axisOf(p2, p3) !== axis ||
    axisOf(p1, p2) !== (axis === 'h' ? 'v' : 'h')
  )
    return null
  if (Math.hypot(p1.x - p0.x, p1.y - p0.y) > TERMINAL_RUN_MAX) return null
  const jog = axis === 'h' ? Math.abs(p2.y - p1.y) : Math.abs(p2.x - p1.x)
  if (jog > TERMINAL_JOG_MAX) return null
  const forward =
    axis === 'h'
      ? Math.sign(p1.x - p0.x) === Math.sign(p3.x - p2.x)
      : Math.sign(p1.y - p0.y) === Math.sign(p3.y - p2.y)
  if (!forward) return null
  let last = 3
  while (last + 1 < pts.length && axisOf(pts[last]!, pts[last + 1]!) === axis)
    last++
  if (last === pts.length - 1) return null
  const moved = pts.map((p, i) =>
    i < 2 || i > last
      ? p
      : axis === 'h'
        ? { x: p.x, y: p0.y }
        : { x: p0.x, y: p.y },
  )
  const run: Run = {
    old: [pts[2]!, pts[last]!],
    new: [moved[2]!, moved[last]!],
  }
  moved.splice(1, 2)
  return { points: moved, run }
}

const crosses = (a1: Point, a2: Point, b1: Point, b2: Point): boolean => {
  const side = (o: Point, p: Point, q: Point): number =>
    (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x)
  const d1 = side(b1, b2, a1)
  const d2 = side(b1, b2, a2)
  const d3 = side(a1, a2, b1)
  const d4 = side(a1, a2, b2)
  return d1 * d2 < 0 && d3 * d4 < 0
}
const crossingCount = (a: Point[], b: Point[]): number => {
  let n = 0
  for (let i = 0; i < a.length - 1; i++)
    for (let j = 0; j < b.length - 1; j++)
      if (crosses(a[i]!, a[i + 1]!, b[j]!, b[j + 1]!)) n++
  return n
}

/**
 * Liang-Barsky: does segment a-b pass through the box? A segment lying along an
 * edge of the box counts, as in mermaid@12.3.0's `segmentHitsBox`.
 */
const hitsBox = (a: Point, b: Point, l: LabelBox): boolean => {
  let t0 = 0
  let t1 = 1
  const dx = b.x - a.x
  const dy = b.y - a.y
  for (const [p, q] of [
    [-dx, a.x - (l.centre.x - l.width / 2)],
    [dx, l.centre.x + l.width / 2 - a.x],
    [-dy, a.y - (l.centre.y - l.height / 2)],
    [dy, l.centre.y + l.height / 2 - a.y],
  ] as const) {
    if (p === 0) {
      if (q < 0) return false
    } else if (p < 0) t0 = Math.max(t0, q / p)
    else t1 = Math.min(t1, q / p)
  }
  return t0 < t1
}
const covers = (route: Point[], label: LabelBox | undefined): boolean =>
  !!label && route.some((p, i) => i > 0 && hitsBox(route[i - 1]!, p, label))

/** The point of the moved run that corresponds to `label`'s place on the old one. */
function project(label: Point, runs: Run[]): Point {
  let best: { d: number; point: Point } | undefined
  for (const run of runs) {
    const [a, b] = run.old
    const len = (b.x - a.x) ** 2 + (b.y - a.y) ** 2
    const t =
      len === 0
        ? 0
        : Math.max(
            0,
            Math.min(
              1,
              ((label.x - a.x) * (b.x - a.x) + (label.y - a.y) * (b.y - a.y)) /
                len,
            ),
          )
    const at = (s: [Point, Point]): Point => ({
      x: s[0].x + t * (s[1].x - s[0].x),
      y: s[0].y + t * (s[1].y - s[0].y),
    })
    const o = at(run.old)
    const d = (o.x - label.x) ** 2 + (o.y - label.y) ** 2
    if (!best || d < best.d) best = { d, point: at(run.new) }
  }
  return best!.point
}

/**
 * Straighten the small jog at each end of every route, in edge order, unless it
 * adds a crossing or puts a line through a label (mermaid@12.3.0 keeps ELK's
 * route then). A straightened edge's label moves with its run. Mutates `routes`
 * and `labels` in place.
 */
export function straightenTerminalJogs(
  routes: Point[][],
  labels: (LabelBox | undefined)[],
): void {
  routes.forEach((original, index) => {
    const runs: Run[] = []
    let candidate = original
    const front = straightenFront(candidate)
    if (front) {
      candidate = front.points
      runs.push(front.run)
    }
    const back = straightenFront([...candidate].reverse())
    if (back) {
      candidate = back.points.reverse()
      runs.push(back.run)
    }
    if (candidate === original) return
    const label = labels[index]
    const moved = label && { ...label, centre: project(label.centre, runs) }
    let crossings = 0
    let covered = 0
    routes.forEach((route, other) => {
      if (other === index || route.length < 2) return
      crossings +=
        crossingCount(candidate, route) - crossingCount(original, route)
      covered +=
        Number(covers(route, moved)) +
        Number(covers(candidate, labels[other])) -
        Number(covers(route, label)) -
        Number(covers(original, labels[other]))
    })
    if (crossings > 0 || covered > 0) return
    routes[index] = candidate
    labels[index] = moved
  })
}
