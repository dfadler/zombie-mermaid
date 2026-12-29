/**
 * Cluster-exit sibling fans in a left-to-right flow (#2886).
 *
 * mermaid@12.3.0 gives three or more edges that leave one cluster for one
 * target ports 14.6px apart on the cluster and 4.8px apart on the target, and
 * ELK routes the outer ones round the target: the first siblings rise beside
 * the cluster, run over the target and drop beside it; the last ones dip under
 * it the same way; the middle one stays straight. The routes nest, the first
 * sibling outermost, so nothing crosses.
 *
 * `planClusterFans` finds those edges from the ELK hint (a bend beside the
 * target, `AsciiEdgeHint.bend` of 0.55 or more) and grows the grid with the
 * rows and columns they run on. `buildClusterFanRoute` draws each as a
 * six-point path, and port-offsets.ts spreads the runs of a side into their
 * own rows and columns.
 *
 * The middle sibling is not always straight: where the target sits off the
 * cluster's middle, mermaid steps it across by a few px (#3310). The hint's
 * `steps` say so, and it is drawn with a one-row step (`side: 'jog'`).
 */

import type {
  AsciiEdge,
  AsciiGraph,
  AsciiNode,
  Direction,
  GridCoord,
} from './types.ts'
import { Left, Right, gridCoordDirection, requireGridCoord } from './types.ts'
import { insertGridTrack } from './cluster-boundary.ts'

/** A bend this far along the flow is beside the target (mermaid draws a stroke past it as a drop). */
const FAN_MIN_BEND = 0.55

/** Siblings needed before the outer ones go round the target. */
const FAN_MIN_SIBLINGS = 3

/** Rows (columns) between two nested runs. */
export const FAN_PITCH = 2

/** Size of a track holding `k` nested runs, with a cell clear on each side. */
const trackSize = (k: number): number => FAN_PITCH * k + 1

const bendOf = (graph: AsciiGraph, edge: AsciiEdge): number | undefined =>
  graph.edgeHints?.get(edge)?.bend

interface FanGroup {
  over: AsciiEdge[]
  under: AsciiEdge[]
  /** Other exits of the cluster, to a target further on, that drop beside it before or after the fan. */
  above: AsciiEdge[]
  below: AsciiEdge[]
  /** The middle siblings mermaid bumps, which `over` and `under` hold as well. */
  bumped: AsciiEdge[]
  /** The lone middle sibling, where mermaid steps it across a row (#3310). */
  jog?: { edge: AsciiEdge; down: boolean; late: boolean; two: boolean }
  to: AsciiNode
}

/** The cluster-exit fans of `graph` (LR only), without touching the grid. */
export function findClusterFans(graph: AsciiGraph): FanGroup[] {
  if (graph.config.graphDirection !== 'LR' || !graph.edgeHints) return []
  const groups = new Map<string, AsciiEdge[]>()
  for (const edge of graph.edges) {
    if (!edge.clusterSource || edge.bundle || edge.from === edge.to) continue
    if (!graph.edgeHints.has(edge)) continue
    const key = `${edge.clusterSource.name}|${edge.to.index}`
    groups.set(key, [...(groups.get(key) ?? []), edge])
  }
  return [...groups.values()].flatMap((g) => {
    const fan = analyse(graph, g)
    return fan ? [fan] : []
  })
}

/**
 * Rows a right face needs for its ends when `node` is the stand-in of a fan: the
 * exits sit two rows apart, so the drop into the target is the longer leg, as
 * mermaid's ports (15px apart on the cluster, 5px on the target) make it.
 */
export function fanExitRows(graph: AsciiGraph, node: AsciiNode): number {
  let ends = 0
  for (const fan of findClusterFans(graph)) {
    const edges = [...fan.over, ...fan.under]
    if (edges[0]?.from !== node) continue
    ends += edges.length + fan.above.length + fan.below.length
  }
  return ends === 0 ? 0 : 2 * ends + 1
}

/** Tag the cluster-exit fans of `graph` and insert the tracks they run on. Call before any edge is routed. */
export function planClusterFans(graph: AsciiGraph): void {
  for (const edge of graph.edges) delete edge.clusterFan
  for (const fan of findClusterFans(graph)) planGroup(graph, fan)
}

/**
 * Which siblings go over the target and which under, from whether each goes round
 * it (its bend is beside the target): the leading round ones go over, the trailing
 * ones under, and the ones that do not stay straight between them. `null` when a
 * round one lies between straight ones (it would have to cross them) or fewer than
 * two go round.
 */
export function splitSiblings(
  round: readonly boolean[],
): { over: number; under: number } | null {
  const straight = round.flatMap((r, i) => (r ? [] : [i]))
  if (straight.length === 0) {
    const half = Math.ceil(round.length / 2)
    return { over: half, under: round.length - half }
  }
  const first = straight[0]!
  const last = straight[straight.length - 1]!
  if (round.slice(first, last + 1).some(Boolean)) return null
  const under = round.length - 1 - last
  return first + under < 2 ? null : { over: first, under }
}

function analyse(graph: AsciiGraph, group: AsciiEdge[]): FanGroup | null {
  if (group.length < FAN_MIN_SIBLINGS) return null
  const from = group[0]!.from
  const to = group[0]!.to
  const a = requireGridCoord(from)
  const t = requireGridCoord(to)
  // The rise column needs a gutter of its own between the cluster and the target.
  if (t.x - 1 < a.x + 3) return null
  const goesRound = (e: AsciiEdge): boolean =>
    (bendOf(graph, e) ?? 0) >= FAN_MIN_BEND
  const split = splitSiblings(group.map(goesRound))
  if (!split) return null
  let over = group.slice(0, split.over)
  let under = group.slice(group.length - split.under)
  // A lone middle sibling that real draws as a bump round the middle of the
  // target (a hint bend below the round threshold, not the jog the provider
  // drops) takes the innermost run of the side with fewer siblings.
  const middle = group.slice(split.over, group.length - split.under)
  // With several middle siblings, each one real bumps (it has a hint bend) joins a side in
  // order: the first middle ones to the over side, the last ones to the under side, as nested.
  const bumped = middle.filter((e) => bendOf(graph, e) !== undefined)
  // The hint's steps give a lone bump's side (down the canvas first: under);
  // without them, the side with fewer siblings.
  const first = graph.edgeHints!.get(middle[0]!)?.steps?.[0]?.rows
  if (middle.length === 1 && bumped.length === 1) {
    if (first === undefined ? over.length < under.length : first < 0)
      over = [...over, middle[0]!]
    else under = [middle[0]!, ...under]
  } else if (middle.length > 1) {
    const toUnder = bumped.filter((e) => middle.indexOf(e) >= middle.length / 2)
    const toOver = bumped.filter((e) => !toUnder.includes(e))
    over = [...over, ...toOver]
    under = [...toUnder, ...under]
  }

  // Another exit of the cluster, to a target further on, drops beside the
  // cluster before any of the fan's, so the fan's rises give way to it: below
  // the fan for the under siblings, above it for the over ones.
  const sg = group[0]!.clusterSource
  const others = graph.edges.filter(
    (e) =>
      e.clusterSource === sg &&
      !group.includes(e) &&
      e.from === from &&
      !e.bundle &&
      e.to !== to &&
      graph.edgeHints!.has(e) &&
      !goesRound(e) &&
      requireGridCoord(e.to).x > a.x + 3,
  )
  // The one middle sibling with no bend (its runs are under the provider's
  // `MIN_FAN_RUN`) whose ends are a row or more apart: a one-row step, where
  // its largest step lies. The stand-in and the target share a grid row, so the
  // step is drawn by moving the exit a row (port-offsets.ts).
  // A stair of two one-row steps (#3310 case 2) is drawn as both, the whole fan's
  // exits two rows off their ports (`lift`): mermaid's exit ports lie that far
  // from the target's middle.
  // ponytail: one or two rows. A larger stair is drawn as its largest step.
  const plain = middle.filter((e) => !bumped.includes(e))
  const steps = (plain[0] && graph.edgeHints!.get(plain[0])?.steps) || []
  const net = steps.reduce((sum, s) => sum + s.rows, 0)
  const jog =
    plain.length === 1 && net !== 0 && a.y === t.y
      ? {
          edge: plain[0]!,
          down: net > 0,
          // The largest step, the first of equals (a stable sort).
          late:
            [...steps].sort((p, q) => Math.abs(q.rows) - Math.abs(p.rows))[0]!
              .at >= 0.5,
          two:
            steps.length === 2 &&
            steps.every((s) => Math.abs(s.rows) === 1) &&
            Math.abs(net) === 2,
        }
      : undefined
  const index = (e: AsciiEdge): number => graph.edges.indexOf(e)
  const firstIdx = index(group[0]!)
  const lastIdx = index(group[group.length - 1]!)
  return {
    over,
    under,
    to,
    bumped,
    ...(jog ? { jog } : {}),
    below: others.filter((e) => index(e) > lastIdx),
    above: others.filter((e) => index(e) < firstIdx),
  }
}

function planGroup(graph: AsciiGraph, fan: FanGroup): void {
  const { over, under, above, below, to } = fan
  const t = requireGridCoord(to)
  // A middle sibling mermaid bumps (`fan.bumped`), innermost on its side, whose
  // steps go out and back by the same few rows: its run lies that many rows
  // from its exit, beside the target, not round it (#3289).
  const bumpOf = (e: AsciiEdge, innermost: boolean): { bump?: number } => {
    const steps = graph.edgeHints!.get(e)?.steps
    return innermost &&
      fan.bumped.includes(e) &&
      steps?.length === 2 &&
      steps[0]!.rows === -steps[1]!.rows
      ? { bump: Math.abs(steps[0]!.rows) }
      : {}
  }
  const lift = fan.jog?.two ? { lift: fan.jog.down ? -2 : 2 } : {}
  const bias = (list: AsciiEdge[]): number => (list.length > 0 ? FAN_PITCH : 0)
  const k = Math.max(
    over.length + bias(above) / FAN_PITCH,
    under.length + bias(below) / FAN_PITCH,
  )
  // Under track first, so the over track's insertion does not move its index.
  if (under.length > 0) {
    insertGridTrack(graph, 'y', t.y + 3, trackSize(under.length))
  }
  if (over.length > 0) {
    insertGridTrack(graph, 'y', t.y, trackSize(over.length))
  }
  // A drop column just before the target; the old gutter column becomes the rise column.
  insertGridTrack(graph, 'x', t.x, trackSize(k))
  // And a track between the two, which no route turns in: a label on a run widens
  // it, leaving the rise beside the cluster and the drop beside the target.
  insertGridTrack(graph, 'x', t.x, 1)
  const rise = t.x - 1
  // The cluster's wall takes the track's second cell, and no rise runs on it.
  graph.columnWidth.set(rise, trackSize(k) + 2)

  over.forEach((edge, slot) => {
    edge.clusterFan = {
      side: 'over',
      slot,
      count: over.length,
      bias: bias(above),
      target: to,
      ...lift,
      ...bumpOf(edge, slot === over.length - 1),
    }
  })
  // The last sibling is the outermost under the target.
  under.forEach((edge, i) => {
    edge.clusterFan = {
      side: 'under',
      slot: under.length - 1 - i,
      count: under.length,
      bias: bias(below),
      target: to,
      ...lift,
      ...bumpOf(edge, i === 0),
    }
  })
  for (const e of [...above, ...below]) {
    e.clusterFan = {
      side: 'beside',
      slot: 0,
      count: 1,
      bias: 0,
      target: to,
      ...lift,
    }
  }
  if (fan.jog) {
    const { edge, down, late, two } = fan.jog
    edge.clusterFan = {
      side: 'jog',
      slot: 0,
      count: 1,
      bias: 0,
      target: to,
      ...lift,
      jog: { down, late, ...(two ? { two } : {}) },
    }
  }
}

export interface ClusterFanRoute {
  path: GridCoord[]
  startDir: Direction
  endDir: Direction
  /** The run along the target, where the label goes. */
  labelSegment: [GridCoord, GridCoord]
}

/**
 * The route of a tagged fan edge, from the grid as `planClusterFans` left it: the
 * tracks it runs on were inserted there, so the rise column (one cell past the
 * cluster's wall, two columns before the target) lies clear of the stand-in.
 */
export function buildClusterFanRoute(edge: AsciiEdge): ClusterFanRoute {
  const fan = edge.clusterFan!
  const a = requireGridCoord(edge.from)
  const t = requireGridCoord(edge.to)
  const from = gridCoordDirection(a, Right)
  const to = gridCoordDirection(t, Left)
  // The fan target's rise column, whichever target this exit goes to.
  const rise = requireGridCoord(fan.target).x - 3
  const drop = t.x - 1
  // A bump's run takes the grid row beside the exit's (a turn either end, as
  // any run has): port-offsets.ts draws it `bump` rows from the exit.
  const out = fan.side === 'over' ? -1 : 1
  const row =
    fan.bump !== undefined
      ? from.y + out
      : fan.side === 'over'
        ? t.y - 1
        : t.y + 3
  if (fan.side === 'jog') {
    // One grid row end to end: the step is the exit's drawn row (port-offsets.ts).
    // Beside the target it turns in the track between the rise and the drop.
    if (fan.jog!.two) {
      // Two steps: one beside the cluster, one beside the target.
      const path = [
        from,
        { x: rise, y: from.y },
        { x: rise, y: from.y },
        { x: t.x - 2, y: to.y },
        { x: t.x - 2, y: to.y },
        to,
      ]
      return {
        path,
        startDir: Right,
        endDir: Left,
        labelSegment: [path[2]!, path[3]!],
      }
    }
    const x = fan.jog!.late ? t.x - 2 : rise
    const path = [from, { x, y: from.y }, { x, y: to.y }, to]
    return {
      path,
      startDir: Right,
      endDir: Left,
      // The long run.
      labelSegment: fan.jog!.late ? [path[0]!, path[1]!] : [path[2]!, path[3]!],
    }
  }
  const path: GridCoord[] =
    fan.side === 'beside'
      ? [from, { x: rise, y: from.y }, { x: rise, y: to.y }, to]
      : [
          from,
          { x: rise, y: from.y },
          { x: rise, y: row },
          { x: drop, y: row },
          { x: drop, y: to.y },
          to,
        ]
  return {
    path,
    startDir: Right,
    endDir: Left,
    labelSegment: [path[2]!, path[3]!],
  }
}
