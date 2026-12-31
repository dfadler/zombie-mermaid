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
import {
  Down,
  Left,
  Right,
  Up,
  gridCoordDirection,
  requireGridCoord,
} from './types.ts'
import { insertGridTrack } from './cluster-boundary.ts'
import { nestInset, nestStride } from './grid.ts'
import type { AsciiLayoutHints, AsciiNodeHint } from './layout-hints.ts'
import { displayWidth } from './display-width.ts'
import { splitLines } from './multiline-utils.ts'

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
  jog?: {
    edge: AsciiEdge
    down: boolean
    late: boolean
    two: boolean
    ats: number[]
  }
  /**
   * The siblings of a fan whose target lies a row or more off the cluster's
   * (#3247), outermost first: the ones that turn beside the target, then the
   * ones that turn beside the cluster. `over` and `under` are empty.
   */
  slant?: { late: AsciiEdge[]; early: AsciiEdge[] }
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
    const edges = [
      ...fan.over,
      ...fan.under,
      ...(fan.slant?.late ?? []),
      ...(fan.slant?.early ?? []),
    ]
    if (edges[0]?.from !== node) continue
    ends += edges.length + fan.above.length + fan.below.length
  }
  return ends === 0 ? 0 : 2 * ends + 1
}

/**
 * The targets of a left-to-right cluster-exit fan that mermaid@12.3.0 centres on
 * the fan's exits, each with the hint of the cluster's stand-in (#3310). The
 * siblings' steps say so: a sibling's steps add up to how far its entry lies
 * from its exit, and across the fan that is under a row either way. The node
 * hints cannot: the stand-in's centre lies below the frame's by the title's room.
 */
export function fanTargetRows(
  graph: AsciiGraph,
  hints: AsciiLayoutHints,
): Map<AsciiNodeHint, AsciiNodeHint> {
  const out = new Map<AsciiNodeHint, AsciiNodeHint>()
  if (graph.config.graphDirection !== 'LR') return out
  const groups = new Map<string, AsciiEdge[]>()
  for (const edge of graph.edges) {
    const id = edge.clusterSource?.source?.id
    if (id === undefined) continue
    const key = `${id}\0${edge.to.name}`
    groups.set(key, [...(groups.get(key) ?? []), edge])
  }
  for (const [key, group] of groups) {
    const [from, to] = key.split('\0')
    const nets = hints.edges
      .filter((h) => h.from === from && h.to === to)
      .map((h) => (h.steps ?? []).reduce((sum, s) => sum + s.rows, 0))
    if (nets.length < FAN_MIN_SIBLINGS) continue
    const mean = nets.reduce((sum, n) => sum + n, 0) / nets.length
    // Every node has a hint here (`trackSlots` gives up otherwise).
    if (Math.abs(mean) < 1)
      out.set(hints.nodes.get(to!)!, hints.nodes.get(group[0]!.from.name)!)
  }
  return out
}

/** Tag the cluster-exit fans of `graph` and insert the tracks they run on. Call before any edge is routed. */
export function planClusterFans(
  graph: AsciiGraph,
  hints?: AsciiLayoutHints,
): void {
  for (const edge of graph.edges) delete edge.clusterFan
  for (const node of graph.nodes) delete node.drawOffset
  const fans = findClusterFans(graph)
  for (const fan of fans) if (!fan.slant) planGroup(graph, fan)
  planSlants(graph, fans)
  planStairs(graph)
  followOffsets(graph, hints)
  reserveOffsetRoom(graph)
}

/**
 * Room for `node`'s box to be drawn `want` columns off its grid cell: it keeps
 * two cells from the nearest node that shares its rows on that side, and the
 * gutter beside it grows by what is missing, so the box is centred in full
 * (#3372). Strokes are routed later: `settleOffsets` (grid.ts) makes room for
 * those.
 */
export function makeRoomFor(
  graph: AsciiGraph,
  node: AsciiNode,
  want: number,
): void {
  const c = requireGridCoord(node)
  const side = Math.sign(want)
  let room = Infinity
  for (const other of graph.nodes) {
    const o = other.gridCoord
    if (!o || other === node || o.y + 2 < c.y || o.y > c.y + 2) continue
    if (Math.sign(o.x - c.x) !== side) continue
    const [from, to] = side > 0 ? [c.x + 3, o.x - 1] : [o.x + 3, c.x - 1]
    let gap = 0
    // A column nothing stands in has no width.
    for (let x = from; x <= to; x++) gap += graph.columnWidth.get(x) ?? 0
    // Less what that node has already moved this way.
    const toward = Math.max(0, -side * (other.drawOffset ?? 0))
    room = Math.min(room, gap - 2 - toward)
  }
  const short = Math.abs(want) - room
  if (short <= 0) return
  const gutter = side > 0 ? c.x + 3 : c.x - 1
  graph.columnWidth.set(gutter, (graph.columnWidth.get(gutter) ?? 0) + short)
}

/**
 * A node straight below a fan's moved target, which the layout centres on the
 * same line (mermaid@12.3.0 keeps `T --> V` straight), is drawn off its cell by
 * as much, and so on down its column (#3372).
 */
export function followOffsets(
  graph: AsciiGraph,
  hints?: AsciiLayoutHints,
): void {
  if (!hints) return
  for (const target of graph.nodes.filter((n) => n.drawOffset)) {
    const t = requireGridCoord(target)
    // Every node has a hint here (the grid places by them, or plans no fan).
    const line = hints.nodes.get(target.name)!.cross
    // Top to bottom, so a chain follows link by link.
    const below = [...graph.nodes].sort(
      (p, q) => requireGridCoord(p).y - requireGridCoord(q).y,
    )
    for (const node of below) {
      const c = requireGridCoord(node)
      const cross = hints.nodes.get(node.name)!.cross
      if (c.x !== t.x || c.y <= t.y || node.drawOffset !== undefined) continue
      // On the target's line in the layout, or joined to it by an edge the grid
      // draws straight down this column (a moved end would bend it).
      const aligned = Math.abs(cross - line) < 4
      const joined = graph.edges.some(
        (e) =>
          e.to === node && e.from.drawOffset && e.from.gridCoord!.x === c.x,
      )
      if (!aligned && !joined) continue
      // A frame it is in moves with it.
      node.drawOffset = target.drawOffset!
      makeRoomFor(graph, node, node.drawOffset)
    }
  }
}

/**
 * Canvas room for the boxes drawn off their cells to the left: a track at the
 * left edge where one would pass it. A node with self-loops also keeps the
 * cells its hooks take beside it (`nestGutter`'s sum in grid.ts), or its whole
 * gutter column where that is wider. On the right the canvas grows with what
 * is drawn.
 */
function reserveOffsetRoom(graph: AsciiGraph): void {
  let left = 0
  for (const node of graph.nodes) {
    const by = node.drawOffset
    if (!by) continue
    const c = requireGridCoord(node)
    const loops = graph.edges.filter((e) => e.from === node && e.to === node)
    const stride = nestStride(graph, node)
    const hooks =
      loops.length === 0
        ? 0
        : Math.max(
            (stride === 2 ? 2 * loops.length + 1 : stride * loops.length) +
              nestInset(graph, node) -
              2,
            graph.columnWidth.get(c.x - 1) ?? 0,
          )
    let before = 0
    for (const [x, w] of graph.columnWidth) if (x < c.x) before += w
    left = Math.max(left, hooks - by - before)
  }
  if (left > 0) insertGridTrack(graph, 'x', 0, left)
}

/**
 * Tag the fans whose target lies a row or more off the cluster's (#3247).
 * mermaid@12.3.0 draws none of their siblings round the target: each is a Z, the
 * sibling that leaves farthest from the target turning nearest it, so the routes
 * nest. The fans into one target are planned together: they share its drop track
 * (one comes from above, the other from below) and each cluster's own gutter.
 */
function planSlants(graph: AsciiGraph, fans: FanGroup[]): void {
  const slants = fans.filter((f) => f.slant)
  for (const to of new Set(slants.map((f) => f.to))) {
    const into = slants.filter((f) => f.to === to)
    const k = Math.max(...into.map((f) => f.slant!.late.length))
    // The drop track, just before the target, and before it a track no route
    // turns in, which a label on a run widens (as in `planGroup`).
    const at = requireGridCoord(to).x
    insertGridTrack(graph, 'x', at, trackSize(k))
    insertGridTrack(graph, 'x', at, 1)
    for (const { slant } of into) {
      const { late, early } = slant!
      if (early.length > 0) {
        const rise = requireGridCoord(early[0]!.from).x + 3
        // The cluster's wall takes the track's second cell, as in `planGroup`.
        graph.columnWidth.set(
          rise,
          Math.max(graph.columnWidth.get(rise)!, trackSize(early.length) + 2),
        )
      }
      for (const list of [late, early])
        list.forEach((edge, slot) => {
          edge.clusterFan = {
            side: 'slant',
            slot,
            count: list.length,
            bias: 0,
            target: to,
            ...(list === late ? { late: true } : {}),
          }
        })
    }
  }
}

type Step = { at: number; rows: number }

/**
 * A sibling's steps as one-column moves (#3233). mermaid@12.3.0's are 5 to 50px
 * between ports 16 to 26px apart; here the ports of both faces are two columns
 * apart, so a sibling ends one column from its exit, on the side its route does.
 * One step moves a column; a step out and back moves two columns one way where
 * the route ends on that side; of two steps one way the larger is kept.
 * `null`: a shape of three turns or more, which is not drawn as a stair.
 */
export function stairMoves(
  steps: readonly Step[],
  wide = false,
): { at: number; dx: number }[] | null {
  const net = Math.sign(steps.reduce((sum, s) => sum + s.rows, 0))
  const kept: Step[] = []
  for (const s of steps) {
    const last = kept[kept.length - 1]
    if (!last || Math.sign(last.rows) !== Math.sign(s.rows)) kept.push(s)
    else if (Math.abs(s.rows) > Math.abs(last.rows)) kept[kept.length - 1] = s
  }
  if (kept.length > 2) return null
  return kept.map((s) => {
    const dir = Math.sign(s.rows)
    // `wide`: the step's own size, a column for each of its rows (8 px).
    if (wide) return { at: s.at, dx: s.rows }
    return { at: s.at, dx: dir * (kept.length === 2 && dir === net ? 2 : 1) }
  })
}

/** Columns between two ports of a fan whose strokes step out to their labels (mermaid's 26 px is 3.25 columns of 8 px; up to two more are tried). */
const STAIR_PITCH = 3

interface Stair {
  edge: AsciiEdge
  port: number
  moves: { at: number; dx: number }[]
  /** Another exit of the cluster: it turns once and runs to its own target, this way. */
  away?: number
  /** Another exit, the last on the wall, to a node a layer past the target: it drops beside the target. */
  far?: boolean
}

/**
 * Whether two strokes of a fan would share a cell: each is drawn down from its
 * port, across on the row of each move, and on down. Rows are the indices of
 * the fan's step positions.
 */
export function stairsClash(stairs: readonly Stair[], ats: number[]): boolean {
  const FAR = 1e6
  type Seg = { owner: number; x0: number; x1: number; y0: number; y1: number }
  const segs: Seg[] = []
  stairs.forEach((s, owner) => {
    let x = s.port
    let y = -1
    for (const m of s.moves) {
      const row = ats.indexOf(m.at)
      const to = s.away ? s.away * FAR : x + m.dx
      segs.push({ owner, x0: x, x1: x, y0: y, y1: row })
      segs.push({
        owner,
        x0: Math.min(x, to),
        x1: Math.max(x, to),
        y0: row,
        y1: row,
      })
      x = to
      y = row
    }
    if (!s.away) segs.push({ owner, x0: x, x1: x, y0: y, y1: FAR })
  })
  return segs.some((a, i) =>
    segs.some(
      (b, j) =>
        i < j &&
        a.owner !== b.owner &&
        a.x0 <= b.x1 &&
        b.x0 <= a.x1 &&
        a.y0 <= b.y1 &&
        b.y0 <= a.y1,
    ),
  )
}

/** The column of a sibling's stroke on the fan's label row: after its steps beside the cluster. */
const labelColumn = (s: Stair): number =>
  s.port + s.moves.filter((m) => m.at < 0.5).reduce((n, m) => n + m.dx, 0)

/**
 * Whether the siblings' labels, each centred on its stroke on the fan's label
 * row (the stroke's column after its steps before the gap's middle), all keep a
 * cell between them.
 */
export function labelsApart(stairs: readonly Stair[]): boolean {
  const spans = stairs
    .filter((s) => !s.away && !s.far && s.edge.text.length > 0)
    .map((s) => {
      const at = labelColumn(s)
      const width = displayWidth(s.edge.text)
      const from = at - Math.floor(width / 2)
      return [from, from + width - 1] as const
    })
    .sort((p, q) => p[0] - q[0])
  return spans.every((span, i) => i === 0 || span[0] - spans[i - 1]![1] >= 2)
}

/**
 * The cluster-exit fans of a top-to-bottom flow (#3233): three or more edges from
 * one cluster to one target right below it. mermaid@12.3.0 gives every exit of the
 * cluster its own port and steps each sibling across by a few px on a row it shares
 * with the siblings ELK bends at the same height. Each is tagged `stair`, with its
 * port and moves; port-offsets.ts draws them.
 */
function planStairs(graph: AsciiGraph): void {
  const hints = graph.edgeHints
  if (graph.config.graphDirection === 'LR' || !hints) return
  const usable = (e: AsciiEdge): boolean =>
    e.clusterSource !== undefined &&
    !e.bundle &&
    e.from !== e.to &&
    hints.has(e)
  const groups = new Map<string, AsciiEdge[]>()
  for (const edge of graph.edges) {
    if (!usable(edge)) continue
    const key = `${edge.clusterSource!.name}|${edge.to.index}`
    groups.set(key, [...(groups.get(key) ?? []), edge])
  }
  for (const group of groups.values()) {
    if (group.length < FAN_MIN_SIBLINGS) continue
    const { from, to, clusterSource } = group[0]!
    const a = requireGridCoord(from)
    const t = requireGridCoord(to)
    const face = hints.get(group[0]!)!.start.face
    const order = (e: AsciiEdge): number => hints.get(e)!.start.order
    // Every stroke that leaves the cluster by this face has a port on it.
    const exits = graph.edges
      .filter(
        (e) =>
          usable(e) &&
          e.clusterSource === clusterSource &&
          e.from === from &&
          hints.get(e)!.start.face === face,
      )
      .sort((p, q) => order(p) - order(q))
    // The labels share one row, each on its own stroke: a label of one line only,
    // and ports far enough apart for the widest with a cell between two.
    if (group.some((e) => splitLines(e.text).length > 1)) continue
    const plans: (Omit<Stair, 'port'> & { wide?: Stair['moves'] })[] = []
    for (const edge of exits) {
      const hint = hints.get(edge)!
      if (edge.to === to) {
        const moves = stairMoves(hint.steps ?? [])
        if (moves)
          plans.push({ edge, moves, wide: stairMoves(hint.steps ?? [], true)! })
        continue
      }
      const o = requireGridCoord(edge.to)
      // In the target's layer: on its row, or above it where a frame's title
      // room pushes the target down (#3372).
      if (o.y > a.y + 2 && o.y <= t.y && o.x !== t.x && hint.bend !== undefined)
        plans.push({
          edge,
          moves: [{ at: hint.bend, dx: 0 }],
          away: Math.sign(o.x - t.x),
        })
      // An exit to a node a layer further on (#3373): mermaid gives it the
      // outermost port and drops it straight past the target's edge.
      // ponytail: the last exit only. As the first one the target snaps half a
      // slot off the cluster's column and no fan is planned at all.
      else if (o.y > t.y && edge === exits[exits.length - 1])
        plans.push({ edge, moves: [], far: true })
    }
    if (plans.length !== exits.length) continue
    const place = (pitch: number, wide = false): Stair[] =>
      plans.map(({ wide: steps, ...plan }, rank) => ({
        ...plan,
        ...(wide && steps ? { moves: steps } : {}),
        port: Math.round(pitch * (rank - (plans.length - 1) / 2)),
      }))
    // A sibling's label sits where its stroke is after the steps beside the
    // cluster, which can be a column or two nearer a neighbour's: the ports
    // move apart until every two labels keep a cell between them.
    const widest = Math.max(2, ...group.map((e) => displayWidth(e.text) + 1))
    const atsOf = (list: Stair[]): number[] =>
      [...new Set(list.flatMap((s) => s.moves.map((m) => m.at)))].sort(
        (p, q) => p - q,
      )
    // Labels wider than the ports' own pitch (#3374): mermaid keeps the ports
    // 26 px apart and steps each stroke out to its label by the step's own size,
    // then back to entries 22 px apart. Drawn so where the labels then keep
    // apart and no two strokes share a cell; else the ports spread, as before.
    // An unlabelled sibling's stroke keeps a cell from its neighbours' labels too.
    const bare = (list: Stair[]): boolean =>
      labelsApart(
        list.map((s) =>
          s.away || s.far || s.edge.text
            ? s
            : { ...s, edge: { ...s.edge, text: '│' } },
        ),
      )
    const stepped = [0, 1, 2]
      .map((more) => STAIR_PITCH + more)
      .filter((pitch) => pitch < widest)
      .map((pitch) => place(pitch, true))
      .find((list) => bare(list) && !stairsClash(list, atsOf(list)))
    const stairs =
      stepped ??
      [0, 1, 2, 3, 4].map((more) => place(widest + more)).find(labelsApart)
    if (!stairs) continue
    const ats = atsOf(stairs)
    if (a.x !== t.x || t.y <= a.y || stairsClash(stairs, ats)) continue
    // The target is centred on its entries, as mermaid@12.3.0 has it, not under
    // the cluster (#3372): its box is drawn that many columns off its grid cell,
    // with room made beside it where a node stands in the way (`makeRoomFor`).
    const entries = stairs
      .filter((s) => !s.away && !s.far)
      .map((s) => s.port + s.moves.reduce((n, m) => n + m.dx, 0))
    const middle = Math.round((Math.min(...entries) + Math.max(...entries)) / 2)
    const offset = middle
    // An exit that drops beside the target leaves by the wall cell past the
    // member's box, and the target's box must lie a cell clear of it: it does
    // where the box is drawn off to the left. Its drop is drawn in the columns
    // right of the target's, so no other node may stand there between the
    // cluster and the exit's own target. Checked before anything is changed.
    const far = stairs.find((s) => s.far)
    if (far) {
      const o = requireGridCoord(far.edge.to)
      const blocked = graph.nodes.some((n) => {
        const c = n.gridCoord
        return (
          c !== null &&
          n !== from &&
          n !== to &&
          n !== far.edge.to &&
          c.y + 2 > a.y + 2 &&
          c.y < o.y &&
          c.x + 2 > t.x + 2 &&
          c.x <= t.x + 6
        )
      })
      if (offset >= 0 || blocked) continue
    }
    // Both boxes hold every port: the stand-in and the target share their columns.
    const reach = Math.max(
      ...stairs.flatMap((s) => [
        Math.abs(s.port),
        s.away ? 0 : Math.abs(s.port + s.moves.reduce((n, m) => n + m.dx, 0)),
      ]),
    )
    const width = Math.max(graph.columnWidth.get(t.x + 1)!, 2 * reach + 1)
    graph.columnWidth.set(t.x + 1, width)
    // Past the box as it is drawn: a long label makes it wider than its ports.
    if (far) far.port = Math.floor(width / 2) + 2
    if (offset !== 0) to.drawOffset = offset
    makeRoomFor(graph, to, offset)
    // A label that reaches past the target's box keeps two cells clear of another
    // exit's drop: the gutter before that exit's target grows by the shortfall.
    const widthOf = (x: number): number => graph.columnWidth.get(x)!
    for (const other of stairs) {
      const side = other.away
      if (!side) continue
      const o = requireGridCoord(other.edge.to)
      const extent = Math.max(
        ...stairs
          .filter((s) => !s.away && !s.far)
          .map((s) => side * labelColumn(s) + displayWidth(s.edge.text) / 2),
      )
      const [from, upTo] = side > 0 ? [t.x + 2, o.x] : [o.x + 2, t.x]
      let apart = (widthOf(t.x + 1) + widthOf(o.x + 1)) / 2
      for (let x = from; x <= upTo; x++) apart += widthOf(x)
      const gutter = side > 0 ? o.x - 1 : o.x + 3
      const short = Math.ceil(extent + 3 - apart)
      if (short > 0) graph.columnWidth.set(gutter, widthOf(gutter) + short)
    }
    // The strokes and labels that step out past the boxes need room on the
    // canvas: a column past the target on the right, a track at the left edge.
    const columns = [...graph.columnWidth.keys()]
    for (const side of [1, -1]) {
      const extent = Math.max(
        ...stairs
          .filter((s) => !s.away && !s.far)
          .map((s) => side * labelColumn(s) + displayWidth(s.edge.text) / 2),
      )
      const beside = columns
        .filter((x) => (side > 0 ? x > t.x + 1 : x < t.x + 1))
        .reduce((sum, x) => sum + widthOf(x), 0)
      const short = Math.ceil(extent + 1 - widthOf(t.x + 1) / 2 - beside)
      if (short <= 0) continue
      if (side > 0)
        graph.columnWidth.set(
          t.x + 3,
          (graph.columnWidth.get(t.x + 3) ?? 0) + short,
        )
      else insertGridTrack(graph, 'x', 0, short)
    }
    for (const { edge, port, moves, far: side } of stairs) {
      edge.clusterFan = {
        side: 'stair',
        slot: 0,
        count: 1,
        bias: 0,
        target: to,
        stair: { port, moves, ats, ...(side ? { far: true } : {}) },
      }
    }
  }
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
  // The target half a slot or more above or below the cluster: nothing goes round
  // it. The sibling that leaves farthest from it is the outermost, and the ones
  // that turn beside the target must be the outer ones, or two would cross (such
  // a fan keeps the drawing below).
  const outer = t.y > a.y ? group : [...group].reverse()
  const late = outer.filter(goesRound)
  if (a.y !== t.y && outer.slice(0, late.length).every(goesRound)) {
    return {
      over: [],
      under: [],
      above: [],
      below: [],
      bumped: [],
      to,
      slant: { late, early: outer.slice(late.length) },
    }
  }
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
  // The largest step, the first of equals (a stable sort).
  const largest = [...steps].sort(
    (p, q) => Math.abs(q.rows) - Math.abs(p.rows),
  )[0]
  const two =
    steps.length === 2 &&
    steps.every((s) => Math.abs(s.rows) === 1) &&
    Math.abs(net) === 2
  const jog =
    plain.length === 1 && net !== 0 && a.y === t.y
      ? {
          edge: plain[0]!,
          down: net > 0,
          late: largest!.at >= 0.5,
          two,
          // Where mermaid has each step drawn: both of a stair, else the largest.
          ats: two ? steps.map((s) => s.at) : [largest!.at],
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
  // A stair moves every exit two rows towards its first step, which makes the
  // first leg of each sibling on the far side two rows longer. One whose second
  // leg mermaid has the longer (#3238: 56 px out, 64 px back) keeps a row of
  // that back, and with it every exit beyond it on that side, so their order
  // on the wall stands.
  const all = fan.jog?.two ? (fan.jog.down ? -2 : 2) : 0
  const far = all < 0 ? under : [...over].reverse()
  const first = far.findIndex((e) => {
    const steps = graph.edgeHints!.get(e)?.steps
    return (
      steps?.length === 2 && Math.abs(steps[1]!.rows) > Math.abs(steps[0]!.rows)
    )
  })
  const eased = new Set(
    all !== 0 && first >= 0
      ? [...far.slice(first), ...(all < 0 ? below : above)]
      : [],
  )
  const liftOf = (e: AsciiEdge): { lift?: number } =>
    all === 0 ? {} : { lift: eased.has(e) ? all - Math.sign(all) : all }
  // The rise column is the gutter beside the cluster, whatever lies between it and the target.
  const rise = requireGridCoord([...over, ...under][0]!.from).x + 3
  // Another exit to a node right beside the cluster has that gutter for its whole
  // gap: mermaid's drop is a pitch off the wall there (0.25 of the gap), so the
  // track is two cells wider and every rise lies a column further right.
  const near = [...above, ...below].some(
    (e) => requireGridCoord(e.to).x === rise + 1 && rise + 1 < t.x,
  )
    ? 1
    : 0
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
  // The cluster's wall takes the track's second cell, and no rise runs on it.
  graph.columnWidth.set(rise, trackSize(k) + 2 + 2 * near)

  over.forEach((edge, slot) => {
    edge.clusterFan = {
      side: 'over',
      slot,
      count: over.length,
      bias: bias(above),
      target: to,
      ...liftOf(edge),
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
      ...liftOf(edge),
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
      ...liftOf(e),
    }
  }
  if (fan.jog) {
    const { edge, down, late, two, ats } = fan.jog
    edge.clusterFan = {
      side: 'jog',
      slot: 0,
      count: 1,
      bias: 0,
      target: to,
      ...liftOf(edge),
      jog: { down, late, ats, ...(two ? { two } : {}) },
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
  if (fan.stair) {
    // Every turn lies in the gap row above the target; port-offsets.ts gives
    // each its drawn row and column (two path points per move).
    const start = gridCoordDirection(a, Down)
    const end = gridCoordDirection(t, Up)
    const turn = (): GridCoord[] => [
      { x: start.x, y: end.y - 1 },
      { x: end.x, y: end.y - 1 },
    ]
    if (fan.stair.far) {
      // Down to the gap under the cluster, across to the gutter beside the fan's
      // target (drawn with no length: port-offsets.ts keeps the stroke in its
      // port's column), down that gutter, and into its own target from the row
      // above it.
      const f = requireGridCoord(fan.target)
      const gutter = f.x + 3
      const path = [
        start,
        { x: start.x, y: f.y - 1 },
        { x: gutter, y: f.y - 1 },
        { x: gutter, y: end.y - 1 },
        { x: end.x, y: end.y - 1 },
        end,
      ]
      return {
        path,
        startDir: Down,
        endDir: Up,
        labelSegment: [path[2]!, path[3]!],
      }
    }
    const early = fan.stair.moves.filter((m) => m.at < 0.5)
    const late = fan.stair.moves.filter((m) => m.at >= 0.5)
    // Another exit's label stays on its drop; a sibling's goes on one row
    // between the steps beside the cluster and those beside the target, as
    // mermaid's label band does: two points of the path hold that row.
    const band = start.x === end.x ? turn() : []
    const path = [
      start,
      ...early.flatMap(turn),
      ...band,
      ...late.flatMap(turn),
      end,
    ]
    const at = band.length > 0 ? 2 * early.length + 1 : path.length - 2
    return {
      path,
      startDir: Down,
      endDir: Up,
      labelSegment: [path[at]!, path[at + 1]!],
    }
  }
  const from = gridCoordDirection(a, Right)
  const to = gridCoordDirection(t, Left)
  if (fan.side === 'slant') {
    // One turn column: the track before the target, or the gutter beside the cluster.
    const x = fan.late ? t.x - 1 : a.x + 3
    const path = [from, { x, y: from.y }, { x, y: to.y }, to]
    return {
      path,
      startDir: Right,
      endDir: Left,
      // The long run, from the gutter beside the cluster on.
      labelSegment: fan.late
        ? [{ x: a.x + 3, y: from.y }, path[1]!]
        : [path[2]!, path[3]!],
    }
  }
  // The fan's rise column, beside the cluster, whichever target this exit goes to.
  const rise = a.x + 3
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
