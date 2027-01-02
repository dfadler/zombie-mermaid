// ============================================================================
// ASCII renderer — stroke offsets for edges that share a node port
//
// An edge leaves or enters a node at a *port*: the grid cell on the node's
// border where its path starts or ends. Edges are routed on a coarse grid, so
// every edge that uses the same side of a node lands on the same cell, and
// without help their strokes are drawn on top of each other: a reciprocal pair
// plus a third edge off the same side share one column, with junctions and
// arrowheads piled up so no stroke can be followed (#1350).
//
// Mermaid draws each edge as its own path. Here an edge that shares a port
// with an edge going the other way is drawn one cell to the side of the port
// centre: a column left or right on the top and bottom sides, a row up or down
// on the left and right sides. The offset applies to the run of the path that
// touches the port (the first run for the source end, the last for the target
// end); everything past the first bend is left where the router put it, so the
// run just shifts sideways and the next segment starts from the shifted corner.
//
// Edges that leave a port in the same direction, or arrive from the same
// direction, share one trunk by design (fan-out, fan-in) and keep one position;
// only a port used both ways at once is split. The exception is a fan-out
// whose edges bend the same way at different distances from the port: the
// nearer bend would run along the whole stem of the farther one, so each
// distinct distance gets a stem of its own (#1308, `staggerFanOuts`).
// Edges that run straight from one
// port to another need one position at both ends, so their two ports are tied.
// Edges in a bundle, lane edges, cluster edges and self-loops keep their routed
// geometry and count as fixed occupants of the position they use.
// ============================================================================

import { FAN_PITCH } from './cluster-fans.ts'
import { maxLineWidth } from './multiline-utils.ts'
import type { AsciiEdge, AsciiGraph, AsciiNode, GridCoord } from './types.ts'
import {
  gridToDrawingCoord,
  lineToDrawing,
  nestInset,
  nestStride,
} from './grid.ts'
import type { DrawingCoord } from './types.ts'
import { dirEquals, Left, requireGridCoord, Up } from './types.ts'
import { isPortFixedEdge } from './edge-cell-styles.ts'
import { clusterLaneEndShift } from './cluster-boundary.ts'
import { runsAlong, segmentsOf } from './grid-occupancy.ts'
import {
  denseFacingPair,
  flowLanePolyline,
  flowLaneOf,
  leavesFlowFace,
  bendsInGap,
  leavesRightFace,
  loopStartsLow,
  columnStrokeNode,
} from './edge-routing.ts'

/** Cells between a fixed stroke and a moved one (one blank cell). */
const STROKE_SPACING = 2

/** Widest cell offset from the port centre for a stroke split off a shared port. */
const PAIR_SPREAD = 2

/** A run of an edge's path along one axis that touches a node port. */
export interface PortRun {
  /** `v` runs along a column (x offsets), `h` along a row (y offsets). */
  axis: 'v' | 'h'
  /** Grid column (`v`) or row (`h`) the run sits on. */
  line: number
  /** Index of its first and last path point. */
  from: number
  to: number
  /** Which side of the node it leaves from / arrives at. */
  side: 'top' | 'bottom' | 'left' | 'right'
  node: AsciiNode
  /** Cell in the node's block where the run touches the port. */
  cell: GridCoord
  /**
   * Direction the path moves across the run's axis next to the run: the
   * first move after a source run, the last move into a target run. -1, 0
   * (none) or 1 in grid units (x for `v`, y for `h`).
   */
  turn: -1 | 0 | 1
}

interface EdgeRuns {
  start?: PortRun
  end?: PortRun
  /** Straight edge: one run covers the whole path, so one offset serves both. */
  straight: boolean
}

/** Where a shifted run lies, for mapping path and label-line points. */
export interface ShiftedRun {
  axis: 'v' | 'h'
  line: number
  from: number
  to: number
}

/** Drawn-cell shift of the first and last run of an edge's path. */
export interface PortShift {
  start: number
  end: number
  startRun?: ShiftedRun
  endRun?: ShiftedRun
  /** Extra drawn shift per path point (a fan-in's leg moved to its own row). */
  points?: DrawingCoord[]
  /** The size this edge's gap needs for every jog in it to have a row of its own (#2888). */
  jogGap?: { line: number; size: number }
}

const portKey = (node: AsciiNode, cell: GridCoord): string =>
  `${node.index}|${cell.x},${cell.y}`

const isFixed = isPortFixedEdge

const sign = (n: number): -1 | 0 | 1 => (n > 0 ? 1 : n < 0 ? -1 : 0)

/** The run that starts the path at `from` (index 0) going toward index 1. */
function startRun(edge: AsciiEdge): PortRun | undefined {
  const p = edge.path
  const last = p.length - 1
  const a = p[0]!
  const b = p[1]!
  if (b.x === a.x && b.y !== a.y) {
    let end = 1
    while (end + 1 <= last && p[end + 1]!.x === a.x) end++
    const next = p[end + 1]
    return {
      axis: 'v',
      line: a.x,
      from: 0,
      to: end,
      side: b.y > a.y ? 'bottom' : 'top',
      node: edge.from,
      cell: a,
      turn: next ? sign(next.x - a.x) : 0,
    }
  }
  if (b.y === a.y && b.x !== a.x) {
    let end = 1
    while (end + 1 <= last && p[end + 1]!.y === a.y) end++
    const next = p[end + 1]
    return {
      axis: 'h',
      line: a.y,
      from: 0,
      to: end,
      side: b.x > a.x ? 'right' : 'left',
      node: edge.from,
      cell: a,
      turn: next ? sign(next.y - a.y) : 0,
    }
  }
  return undefined
}

/** The run that ends the path at the target, going into the last point. */
function endRun(edge: AsciiEdge): PortRun | undefined {
  const p = edge.path
  const last = p.length - 1
  const z = p[last]!
  const y = p[last - 1]!
  if (y.x === z.x && y.y !== z.y) {
    let start = last - 1
    while (start - 1 >= 0 && p[start - 1]!.x === z.x) start--
    const before = p[start - 1]
    return {
      axis: 'v',
      line: z.x,
      from: start,
      to: last,
      side: z.y > y.y ? 'top' : 'bottom',
      node: edge.to,
      cell: z,
      // Which side the path came in from: an edge arriving from the right.
      turn: before ? sign(z.x - before.x) : 0,
    }
  }
  if (y.y === z.y && y.x !== z.x) {
    let start = last - 1
    while (start - 1 >= 0 && p[start - 1]!.y === z.y) start--
    const before = p[start - 1]
    return {
      axis: 'h',
      line: z.y,
      from: start,
      to: last,
      side: z.x > y.x ? 'left' : 'right',
      node: edge.to,
      cell: z,
      turn: before ? sign(z.y - before.y) : 0,
    }
  }
  return undefined
}

function runsOf(edge: AsciiEdge): EdgeRuns | undefined {
  const start = startRun(edge)
  const end = endRun(edge)
  if (!start && !end) return undefined
  const last = edge.path.length - 1
  const straight =
    start !== undefined &&
    end !== undefined &&
    start.to === last &&
    end.from === 0
  const result: EdgeRuns = { straight }
  if (start) result.start = start
  if (end) result.end = end
  return result
}

interface Geometry {
  /** Drawing coordinate of the port centre along the run's offset axis. */
  centre: number
  /** Furthest cells along that axis a stroke may meet the node's border. */
  lo: number
  hi: number
  /** Index, within the node's drawing, of the border row (`v`) / column (`h`). */
  border: number
}

function portGeometry(graph: AsciiGraph, run: PortRun): Geometry | undefined {
  const node = run.node
  const dc = node.drawingCoord
  const drawing = node.drawing
  if (!dc || !drawing) return undefined
  const width = drawing.length
  const height = drawing[0]?.length ?? 0
  const centre = gridToDrawingCoord(graph, run.cell)
  if (run.axis === 'v') {
    if (width < 3 || height < 1) return undefined
    return {
      centre: centre.x,
      lo: dc.x + 1,
      hi: dc.x + width - 2,
      border: run.side === 'top' ? 0 : height - 1,
    }
  }
  if (height < 3 || width < 1) return undefined
  return {
    centre: centre.y,
    lo: dc.y + 1,
    hi: dc.y + height - 2,
    border: run.side === 'left' ? 0 : width - 1,
  }
}

/** A slanted border glyph: the box-drawing one, or its ASCII-only stand-in (#3259). */
const isSlant = (c: string | undefined): boolean =>
  c === '╲' || c === '╱' || c === '\\' || c === '/'

/** Whether a stroke at `pos` along the offset axis meets a plain border. */
function attachesAt(
  run: PortRun,
  pos: number,
  geo: Geometry,
  /** A diamond's slanted face takes a stroke too (`spreadDiamondFaces`). */
  diamond = false,
  /** A stroke beside a diamond's two-cell vertex leans on the slant (#2918). */
  beside = false,
  /** Four or more strokes share a decision's face: the outer ones sit beside its slant glyphs (#2919). */
  wide = false,
): boolean {
  if (pos < geo.lo || pos > geo.hi) return false
  const dc = run.node.drawingCoord!
  const drawing = run.node.drawing!
  if (run.axis === 'v') {
    const col = drawing[pos - dc.x]
    const ch = col?.[geo.border]
    // A diamond's vertex is two cells wide: a stroke beside it leans on the
    // slant one row in.
    const near = col?.[geo.border + (run.side === 'top' ? 1 : -1)]
    // A stroke beside a decision's vertex reads as leaving the slant glyph next to it.
    const next = [
      drawing[pos - dc.x - 1]?.[geo.border],
      drawing[pos - dc.x + 1]?.[geo.border],
    ]
    const inner = next.find(isSlant)
    // A fork/join bar is solid along its whole width.
    if (run.node.shape === 'fork-join' && (ch === '█' || ch === '#'))
      return true
    return (
      ch === '─' ||
      ch === '-' ||
      isSlant(ch) ||
      (wide && inner !== undefined) ||
      (beside && isSlant(near))
    )
  }
  // A slanted side (parallelogram, #2492) leaves blanks between the border
  // column and its glyph: take the first glyph met walking inward.
  const step = run.side === 'left' ? 1 : -1
  let ch: string | undefined = ' '
  for (let x = geo.border; ch === ' ' && drawing[x]; x += step)
    ch = drawing[x]![pos - dc.y]
  const slant =
    run.node.shape.startsWith('parallelogram') ||
    (diamond && run.node.shape === 'diamond')
  // A stadium's sides are parentheses (#2913).
  const round = run.node.shape === 'stadium' && (ch === '(' || ch === ')')
  return ch === '│' || ch === '|' || round || (slant && isSlant(ch))
}

/**
 * Which way a slot is pushed. Along a column, an edge travelling down sits
 * right of centre and one travelling up sits left (the #1284 pair convention).
 * Along a row, a bent edge sits on the side it turns toward, so it does not
 * cross its neighbours: a source run goes to the row its first turn heads
 * for, and a target run to the row opposite the way it came in from. A straight
 * run follows its travel direction.
 */
function pushOf(run: PortRun, role: 'S' | 'E'): 1 | -1 {
  if (run.axis === 'v') {
    return (role === 'S') === (run.side === 'bottom') ? 1 : -1
  }
  if (run.turn !== 0) {
    // Two bent edges between the same pair nest like L shapes. The column
    // convention puts the down-travelling edge on the outer (right) column
    // of a right-hand route, and the outer route must take the upper row to
    // avoid crossing the inner one, so on the right side the row is opposite
    // the adjacent leg's motion; on the left side the columns mirror, and so
    // does this.
    return run.side === 'right' ? (-run.turn as 1 | -1) : run.turn
  }
  return (role === 'S') === (run.side === 'right') ? 1 : -1
}

/** An edge leaving a port, for `staggerFanOuts`. */
export interface FanOutMember {
  edge: AsciiEdge
  run: PortRun
  /** The run is the whole edge: it goes straight to its target. */
  straight: boolean
}

/** How far the run travels from the port, in grid cells. */
function runExtent(edge: AsciiEdge, run: PortRun): number {
  const a = edge.path[run.from]!
  const b = edge.path[run.to]!
  return run.axis === 'v' ? Math.abs(b.y - a.y) : Math.abs(b.x - a.x)
}

/**
 * Give the edges of a fan-out that bend the same way at different distances a
 * stem each (#1308). They leave one port in one direction, so the nearer bend
 * would otherwise ride the whole stem of the farther one and the two cannot be
 * told apart. The farthest bend keeps `base`, the position the port gives the
 * slot; each nearer distance steps one stroke spacing further toward the side
 * it bends to, which keeps its turn clear of the stems it leaves behind. A
 * straight edge out of the same port counts as the farthest and keeps `base`.
 *
 * Edges bending the other way keep sharing the base stem (the usual tree), as
 * do edges that bend at the same distance. A group whose stems do not all
 * land on the node's border, or would land within a stroke spacing of another
 * edge at this port (`taken`, as offsets), is left sharing one stem.
 */
export function staggerFanOuts(
  graph: AsciiGraph,
  members: readonly FanOutMember[],
  base: number,
  taken: readonly number[],
  out: Map<AsciiEdge, number>,
): void {
  // One port cell can start edges out of different sides of the node (a corner
  // cell serves two); only edges leaving the same side share a stem, so group
  // by side before comparing bends or looking for a straight anchor.
  for (const side of ['top', 'bottom', 'left', 'right'] as const) {
    const group = members.filter((m) => m.run.side === side)
    const anchored = group.some((m) => m.straight)
    // Edges of different line styles cannot share a stem (one glyph per cell),
    // so each (distance, style) pair takes a stem of its own.
    const mixed = new Set(group.map((m) => m.edge.style)).size > 1
    const keyOf = (m: FanOutMember): string =>
      mixed
        ? `${runExtent(m.edge, m.run)}|${m.edge.style}`
        : String(runExtent(m.edge, m.run))
    for (const turn of [-1, 1] as const) {
      const bent = group.filter((m) => !m.straight && m.run.turn === turn)
      const extents = [...new Set(bent.map(keyOf))]
      extents.sort((a, b) => parseInt(b) - parseInt(a))
      // With no straight stem, mixed styles split the two turns a cell each
      // side of the port so a left and a right bend do not share one.
      const apart = mixed && !anchored
      if (extents.length === 0) continue
      if (!apart && extents.length + (anchored ? 1 : 0) < 2) continue
      const offsetOf = (key: string): number =>
        apart
          ? base + turn * (extents.indexOf(key) + 1) * (STROKE_SPACING / 2)
          : base +
            turn * STROKE_SPACING * (extents.indexOf(key) + (anchored ? 1 : 0))
      const geo = portGeometry(graph, bent[0]!.run)
      const fits =
        geo !== undefined &&
        extents.every((x) => {
          const offset = offsetOf(x)
          return (
            attachesAt(bent[0]!.run, geo.centre + offset, geo) &&
            taken.every((t) => Math.abs(t - offset) >= STROKE_SPACING)
          )
        })
      if (!fits) continue
      for (const m of bent) out.set(m.edge, offsetOf(keyOf(m)))
    }
  }
}

/**
 * An LR fan-out leaves the source's right face on a row of its own per edge,
 * as Mermaid does: a target above takes the row above the centre, one level
 * with the source keeps the centre, one below takes the row below. A shared
 * stem would read as one edge splitting, and could not carry two line styles.
 * Returns false (leaving the stems to `staggerFanOuts`) when two targets lie
 * the same side or the face has no room.
 */
// ponytail: one row per side, so a source with two targets above keeps the shared stem.
function spreadRightFan(
  graph: AsciiGraph,
  members: readonly FanOutMember[],
  out: Map<AsciiEdge, number>,
  taken: readonly number[],
): boolean {
  if (
    members.some((m) => m.run.side !== 'right') ||
    !members.some((m) =>
      leavesRightFace(graph, m.edge, graph.config.graphDirection),
    )
  ) {
    return false
  }
  const rowOf = (m: FanOutMember): number =>
    Math.sign(requireGridCoord(m.edge.to).y - requireGridCoord(m.edge.from).y)
  const rows = members.map(rowOf)
  const geo = portGeometry(graph, members[0]!.run)
  if (
    new Set(rows).size !== rows.length ||
    !geo ||
    !rows.every((o) => attachesAt(members[0]!.run, geo.centre + o, geo)) ||
    // A back edge into the same face holds its own row: leave the group to
    // `staggerFanOuts`, which keeps clear of `taken`.
    rows.some((o) => taken.includes(o))
  ) {
    return false
  }
  members.forEach((m, i) => out.set(m.edge, rows[i]!))
  return true
}

/**
 * The edges on a diamond's right face in LR (a decision's branches and a
 * return edge into it) each take a cell of the slanted face, ordered by where
 * their other end lies, as Mermaid spreads its ports: two take the upper and
 * lower slant, three add the vertex. Beyond three the face keeps the shared
 * stems.
 */
function spreadDiamondFaces(
  graph: AsciiGraph,
  runs: ReadonlyMap<AsciiEdge, RunEntry>,
): Map<AsciiEdge, { start?: number; end?: number }> {
  const out = new Map<AsciiEdge, { start?: number; end?: number }>()
  const dir = graph.config.graphDirection
  // BT is TD drawn flipped: its flow face is the bottom one here too.
  const flowSide = dir === 'LR' ? 'right' : 'bottom'
  const crossOf = (n: AsciiNode): number =>
    dir === 'LR' ? requireGridCoord(n).y : requireGridCoord(n).x
  interface Use {
    edge: AsciiEdge
    role: 'start' | 'end'
    y: number
    run: PortRun
  }
  const faces = new Map<AsciiNode, Use[]>()
  const add = (run: PortRun | undefined, u: Omit<Use, 'run'>): void => {
    if (!run || run.node.shape !== 'diamond' || run.side !== flowSide) return
    faces.set(run.node, [...(faces.get(run.node) ?? []), { ...u, run }])
  }
  for (const [edge, { r }] of runs) {
    add(r.start, {
      edge,
      role: 'start',
      y: crossOf(edge.to),
    })
    add(r.end, {
      edge,
      role: 'end',
      y: crossOf(edge.from),
    })
  }
  for (const uses of faces.values()) {
    // A decision with no return keeps its branches on the shared stem.
    if (
      uses.length < 2 ||
      uses.length > 5 ||
      !(
        // A return edge into a vertical-flow vertex keeps its own routing (#1284).
        (dir === 'LR' && uses.some((u) => u.role === 'end')) ||
        // Four or more strokes on a hinted decision's flow face (#2919).
        (dir !== 'LR' && uses.length >= 4 && graph.edgeHints !== undefined) ||
        uses.some((u) =>
          uses.some(
            (v) =>
              v !== u &&
              v.role === 'start' &&
              u.role === 'start' &&
              v.edge.to === u.edge.to,
          ),
        )
      )
    )
      continue
    const geo = portGeometry(graph, uses[0]!.run)
    const rows = [
      [-1, 1],
      [-1, 0, 1],
      [-2, -1, 1, 2],
      [-2, -1, 0, 1, 2],
    ][uses.length - 2]!
    if (
      !geo ||
      !rows.every(
        (o) =>
          o === 0 ||
          attachesAt(
            uses[0]!.run,
            geo.centre + o,
            geo,
            true,
            true,
            uses.length >= 4,
          ),
      )
    )
      continue
    // #3269: in a vertical flow ELK's order along the lower half: its ends on
    // the left slant going down, the bottom face's, the right slant's going up.
    // Only for a decision with column strokes, each of whose strokes is hinted.
    const hints = graph.edgeHints
    const hinted =
      hints !== undefined &&
      columnStrokeNode(graph, uses[0]!.run.node) !== undefined &&
      uses.every((u) => hints.has(u.edge))
    const along = (u: Use): number => {
      const h = hints!.get(u.edge)!
      const e = u.role === 'start' ? h.start : h.end
      return e.face === 'L'
        ? e.order - 1000
        : e.face === 'R'
          ? 1000 - e.order
          : e.order
    }
    uses
      .sort(
        (a, b) =>
          (hinted ? along(a) - along(b) : 0) ||
          a.y - b.y ||
          (a.role === b.role
            ? graph.edges.indexOf(a.edge) - graph.edges.indexOf(b.edge)
            : a.role === 'start'
              ? -1
              : 1),
      )
      .forEach((u, i) => {
        out.set(u.edge, { ...out.get(u.edge), [u.role]: rows[i]! })
      })
  }
  return out
}

export interface Slot {
  run: PortRun
  role: 'S' | 'E'
  fixed: boolean
  /** The edge is one L: a run out of the port, then one run into the far side. */
  elbow: boolean
  /** How far the run travels from the port, in grid cells. */
  extent: number
  /** Which row the far end of an elbow takes at its own node (`pushOf`). */
  far: number
  /** Column of the vertical lane the run on a side face turns onto, if any. */
  lane?: number
  /** +1 when the edge's left-to-right pair runs downward, -1 upward. */
  down: number
  /** The edge enters by a gutter cell below its target (`gutterBack`). */
  gutter?: boolean
}

/** The lane an `h` run turns onto: the column of the vertical run beside it. */
function laneOf(
  edge: AsciiEdge,
  run: PortRun,
  role: 'S' | 'E',
): number | undefined {
  if (run.axis !== 'h') return undefined
  const turn = role === 'S' ? run.to : run.from
  const last = edge.path.length - 1
  if (!(turn > 0 && turn < last)) return undefined
  // A return into a diamond is drawn a column left of the lane it shares.
  return edge.path[turn]!.x - (returnsToDiamond(edge) ? 0.5 : 0)
}

/** A Z back edge into a diamond's right face: out of the node, up, then in. */
function returnsToDiamond(edge: AsciiEdge): boolean {
  const p = edge.path
  return (
    edge.to.shape === 'diamond' &&
    p.length === 4 &&
    p[0]!.x > p[3]!.x &&
    p[0]!.y !== p[3]!.y
  )
}

/** Slope of an edge read left to right, so both edges of a pair agree. */
function downOf(edge: AsciiEdge): number {
  const a = edge.path[0]!
  const z = edge.path[edge.path.length - 1]!
  return Math.sign(z.y - a.y) * Math.sign(z.x - a.x)
}

/**
 * Two edges that meet at one side face from opposite ends (a decision and a
 * back edge to it), each turning onto its own vertical lane, cross unless their
 * rows follow their lanes: the edge whose lane is farther left takes the lower
 * rows at both nodes when the pair runs down, the upper rows when it runs up.
 * `pushOf` reads each end as an L, which sends the far end of a Z, or a Z
 * against an L, to the wrong row.
 */
export function nestedRow(
  slots: ReadonlyMap<string, Slot>,
  key: string,
  portOf: (key: string) => string,
): 1 | -1 | undefined {
  const me = slots.get(key)!
  if (me.lane === undefined) return undefined
  const other = [...slots].find(
    ([k, o]) =>
      k !== key &&
      portOf(k) === portOf(key) &&
      o.role !== me.role &&
      o.lane !== undefined &&
      o.lane !== me.lane,
  )?.[1]
  if (!other) return undefined
  return (me.lane < other.lane! ? me.down : -me.down) as 1 | -1
}

/**
 * A port used both ways by two edges whose legs run to a side (a stem leaving
 * a decision's bottom to the left, a back edge arriving from the right) crosses
 * unless each takes the cell on the side its leg heads for. When both heads the
 * same way they nest: the nearer bend takes that side and the farther one the
 * other, so the farther climb does not cut across the nearer leg.
 */
export function nestedSides(
  slots: ReadonlyMap<string, Slot>,
  key: string,
  portOf: (key: string) => string,
): 1 | -1 | undefined {
  const me = slots.get(key)!
  if (!me.gutter || me.run.axis !== 'v' || me.run.turn === 0) return undefined
  const side = (s: Slot): 1 | -1 =>
    (s.role === 'S' ? s.run.turn : -s.run.turn) as 1 | -1
  const other = [...slots].find(
    ([k, o]) =>
      k !== key &&
      portOf(k) === portOf(key) &&
      o.role !== me.role &&
      o.run.axis === 'v' &&
      o.run.side === me.run.side &&
      o.run.turn !== 0,
  )?.[1]
  if (!other) return undefined
  if (side(other) !== side(me)) return side(me)
  if (other.extent === me.extent) return undefined
  return me.extent < other.extent ? side(me) : (-side(me) as 1 | -1)
}

/** The row the far end of an L edge takes, from its own `pushOf`. */
export function farPush(edge: AsciiEdge, role: 'S' | 'E'): number {
  const far = role === 'S' ? endRun(edge) : startRun(edge)
  return far ? pushOf(far, role === 'S' ? 'E' : 'S') : 0
}

/**
 * Two bent edges that leave and enter one port face and bend the same way (a
 * reciprocal pair round a diamond vertex) cross unless they nest. The one that
 * bends nearer the node takes the column on the side they bend toward. Bends at
 * the same distance are ordered by the rows the far node gives them (`far`).
 * `pushOf` alone puts the down-travelling edge on the right whichever
 * way it bends, so a return bending right cut across it.
 */
export function nestedPush(
  slots: ReadonlyMap<string, Slot>,
  key: string,
  portOf: (key: string) => string,
): 1 | -1 | undefined {
  const me = slots.get(key)!
  if (!me.elbow || me.run.axis !== 'v' || me.run.turn === 0) return undefined
  const heading = (s: Slot): 1 | -1 =>
    (s.role === 'S' ? s.run.turn : -s.run.turn) as 1 | -1
  const other = [...slots].find(
    ([k, o]) =>
      k !== key &&
      portOf(k) === portOf(key) &&
      o.role !== me.role &&
      o.elbow &&
      o.run.axis === 'v' &&
      o.run.side === me.run.side &&
      o.run.turn !== 0 &&
      heading(o) === heading(me),
  )?.[1]
  if (!other) return undefined
  let nearer: boolean
  if (other.extent !== me.extent) nearer = me.extent < other.extent
  else if (other.far === me.far) return undefined
  else
    nearer = me.run.side === 'bottom' ? me.far < other.far : me.far > other.far
  return nearer ? heading(me) : (-heading(me) as 1 | -1)
}

/**
 * Work out each edge's port offsets.
 *
 * Edges that leave a port in the same direction (a fan-out), or arrive at it
 * from the same direction (a fan-in), share one trunk by design and keep one
 * position. What collides is a port used both ways at once: an edge leaving and
 * another arriving. Those are drawn apart by one cell either side of the port
 * centre (see `pushOf`). Ports used one way only keep their routed position
 * exactly.
 */
export function portShifts(graph: AsciiGraph): Map<AsciiEdge, PortShift> {
  return scopedShifts.get(graph) ?? computePortShifts(graph)
}

/**
 * `portShifts` is O(E²) and label placement asks for it once per candidate,
 * so a draw pass would repeat it many times over an unchanged layout. Within
 * `withPortShifts` the result is computed once; outside it nothing is cached,
 * so a later re-route can never see a stale map.
 */
const scopedShifts = new WeakMap<AsciiGraph, Map<AsciiEdge, PortShift>>()
/** Per-edge `pathToDrawing` results, valid for the same scope (#1458). */
const scopedPaths = new WeakMap<AsciiGraph, Map<AsciiEdge, DrawingCoord[]>>()

export function withPortShifts<T>(graph: AsciiGraph, run: () => T): T {
  if (scopedShifts.has(graph)) return run()
  scopedShifts.set(graph, computePortShifts(graph))
  scopedPaths.set(graph, new Map())
  try {
    return run()
  } finally {
    scopedShifts.delete(graph)
    scopedPaths.delete(graph)
  }
}

function computePortShifts(graph: AsciiGraph): Map<AsciiEdge, PortShift> {
  const result = new Map<AsciiEdge, PortShift>()
  // #3158, #3363: a lone self-loop still gets its ends placed: on a decision's
  // two slants beside the vertex, on a box's face cells either side of the
  // centre, not on the grid cell's own rows (a box's border row).
  const [only] = graph.edges
  if (graph.edges.length < 2 && only?.from !== only?.to) return result
  const shiftedRun = (run: PortRun): ShiftedRun => ({
    axis: run.axis,
    line: run.line,
    from: run.from,
    to: run.to,
  })

  // Slots: one per (port, role). Straight edges tie their two slots together.
  const parent = new Map<string, string>()
  const find = (k: string): string => {
    let root = k
    while (parent.get(root) !== root) root = parent.get(root)!
    parent.set(k, root)
    return root
  }
  const union = (a: string, b: string): void => {
    parent.set(find(a), find(b))
  }

  const slots = new Map<string, Slot>()
  const slotEdges = new Map<string, number>()
  const rolesAt = new Map<string, Set<'S' | 'E'>>()
  const addSlot = (
    node: AsciiNode,
    cell: GridCoord,
    role: 'S' | 'E',
    run: PortRun,
    fixed: boolean,
    edge: AsciiEdge,
  ): string => {
    const port = portKey(node, cell)
    const key = `${port}|${role}`
    if (!parent.has(key)) parent.set(key, key)
    slotEdges.set(key, (slotEdges.get(key) ?? 0) + 1)
    const existing = slots.get(key)
    if (!existing || (fixed && !existing.fixed)) {
      slots.set(key, {
        run,
        role,
        fixed,
        elbow: edge.path.length === 3,
        extent: runExtent(edge, run),
        far: farPush(edge, role),
        lane: laneOf(edge, run, role),
        down: downOf(edge),
        gutter: edge.gutterBack === true,
      })
    }
    const roles = rolesAt.get(port) ?? new Set<'S' | 'E'>()
    roles.add(role)
    rolesAt.set(port, roles)
    return key
  }

  const runs = new Map<AsciiEdge, { r: EdgeRuns; s?: string; e?: string }>()
  const startGroups = new Map<string, FanOutMember[]>()
  for (const edge of graph.edges) {
    if (edge.from === edge.to || edge.path.length < 2) continue
    // A flow-face back-edge takes the free cell beside the stems in allocateFaces
    // below; it must not push those stems off their ports.
    if (edge.faceLane) continue
    if (isFixed(edge)) {
      // A bundled, lane or cluster edge stays where it was routed, at both
      // ends; without a run of its own it still occupies its ports.
      const s = startRun(edge)
      const e = endRun(edge)
      if (s) addSlot(edge.from, edge.path[0]!, 'S', s, true, edge)
      if (e)
        addSlot(edge.to, edge.path[edge.path.length - 1]!, 'E', e, true, edge)
      const end = clusterLaneEndShift(graph, edge)
      if (end && e) {
        result.set(edge, { start: 0, end, endRun: shiftedRun(e) })
      }
      // #3295: a cluster's exit and the edge back from its target, two
      // straight strokes between the frame's wall and the facing side in a
      // horizontal flow (`clusterPairFaces`, edge-routing.ts): each takes a
      // row of its own, the edge declared first the upper one, as
      // mermaid@12.3.0 orders them.
      const frame = edge.clusterSource ?? edge.clusterTarget
      const twin = graph.edges.find(
        (o) =>
          o.from === edge.to &&
          o.to === edge.from &&
          frame !== undefined &&
          (edge.clusterSource ? o.clusterTarget : o.clusterSource) === frame,
      )
      if (
        twin &&
        s?.axis === 'h' &&
        e &&
        edge.path.length === 2 &&
        twin.path.length === 2 &&
        twin.path[0]!.y === edge.path[0]!.y
      ) {
        const by =
          graph.edges.indexOf(edge) < graph.edges.indexOf(twin) ? -1 : 1
        result.set(edge, {
          start: by,
          end: by,
          startRun: shiftedRun(s),
          endRun: shiftedRun(e),
        })
      }
      continue
    }
    const r = runsOf(edge)
    if (!r) continue
    const entry: { r: EdgeRuns; s?: string; e?: string } = { r }
    if (r.start) {
      entry.s = addSlot(r.start.node, r.start.cell, 'S', r.start, false, edge)
      const group = startGroups.get(entry.s) ?? []
      group.push({ edge, run: r.start, straight: r.straight })
      startGroups.set(entry.s, group)
    }
    if (r.end)
      entry.e = addSlot(r.end.node, r.end.cell, 'E', r.end, false, edge)
    if (r.straight && entry.s && entry.e) union(entry.s, entry.e)
    runs.set(edge, entry)
  }

  // Components of tied slots; a component moves when any of its ports is used
  // both ways, and never when it holds a fixed slot.
  const portOf = (key: string): string => key.slice(0, key.lastIndexOf('|'))
  const crowdedPort = (port: string): boolean =>
    (rolesAt.get(port)?.size ?? 0) > 1
  const components = new Map<string, string[]>()
  for (const key of slots.keys()) {
    const root = find(key)
    const list = components.get(root)
    if (list) list.push(key)
    else components.set(root, [key])
  }
  // A straight reciprocal pair alone on its two ports is drawn apart by
  // `strokeShift` (draw-arrows.ts), which also checks the labels fit, or by
  // the lane mechanism of #629; leave it to those.
  const pairOnly = new Set<string>()
  for (const [edge, { r, s, e }] of runs) {
    if (!r.straight || !s || !e) continue
    const other = graph.edges.find(
      (o) => o !== edge && o.from === edge.to && o.to === edge.from,
    )
    const partner = other && runs.get(other)
    if (!partner?.r.straight || !partner.s || !partner.e) continue
    const keys = [s, e, partner.s, partner.e]
    const alone = keys.every((k) => slotEdges.get(k) === 1)
    const ports = new Set(keys.map(portOf))
    if (
      alone &&
      ports.size === 2 &&
      keys.every((k) => crowdedPort(portOf(k)))
    ) {
      pairOnly.add(find(s))
    }
  }

  const offsets = new Map<string, number>() // Component root -> offset
  const offsetsAt = new Map<string, Set<number>>() // Port -> offsets taken
  // A bent edge's arrival picks its row first: a straight edge yields the row
  // it would share, as mermaid@12.3.0 draws the two (#3256).
  const byTies = [...components].sort((a, b) => a[1].length - b[1].length)
  for (const [root, keys] of byTies) {
    if (pairOnly.has(root)) continue
    const members = keys.map((k) => slots.get(k)!)
    if (members.some((m) => m.fixed)) continue
    const ports = keys.map(portOf)
    if (!ports.some(crowdedPort)) continue
    // Keep clear of a fixed stroke on the same port.
    const nearFixed = ports.some((port) =>
      [...slots.entries()].some(
        ([k, m]) => m.fixed && k.startsWith(`${port}|`),
      ),
    )
    // Prefer a wide split so the two strokes of a reciprocal pair read as two
    // edges (#1400); settle for a narrower one where the port is too short.
    // Where two bent edges meet on one face, one leaving or arriving by a
    // leg to one side of the port and one by a leg to the other, each takes the
    // row or column on its own side so the two do not cross (#3256).
    const leg = (m: Slot): number => (m.role === 'S' ? m.run.turn : -m.run.turn)
    const uncrossed =
      members.length === 1 &&
      ports.some((port) => {
        const legs = new Set(
          [...slots].filter(([k]) => portOf(k) === port).map(([, m]) => leg(m)),
        )
        return legs.has(-1) && legs.has(1)
      })
    const push =
      (uncrossed && leg(members[0]!) !== 0
        ? (leg(members[0]!) as 1 | -1)
        : undefined) ??
      nestedPush(slots, keys[0]!, portOf) ??
      nestedRow(slots, keys[0]!, portOf) ??
      nestedSides(slots, keys[0]!, portOf) ??
      pushOf(members[0]!.run, members[0]!.role)
    // A port that also fans out keeps the narrow split: `staggerFanOuts`
    // spaces its stems from this offset (#1308).
    const fansOut = ports.some((port) =>
      [...slotEdges].some(([k, n]) => n > 1 && portOf(k) === port),
    )
    const magnitudes =
      nearFixed || fansOut
        ? nearFixed
          ? [STROKE_SPACING, 1]
          : [1]
        : Array.from({ length: PAIR_SPREAD }, (_, i) => PAIR_SPREAD - i)
    const fits = (o: number): boolean =>
      members.every((m) => {
        const geo = portGeometry(graph, m.run)
        return geo !== undefined && attachesAt(m.run, geo.centre + o, geo)
      })
    // A row another component took on the same port is not free (#3256): the
    // arrival of a bent edge and the start of a straight one pick the same side.
    const taken = (o: number): boolean =>
      ports.some((port) => offsetsAt.get(port)?.has(o) === true)
    const wanted = magnitudes.map((m) => push * m)
    const offset =
      wanted.find((o) => fits(o) && !taken(o)) ??
      wanted.map((o) => -o).find((o) => fits(o) && !taken(o)) ??
      wanted.find(fits)
    if (offset !== undefined) {
      offsets.set(root, offset)
      for (const port of ports) {
        const at = offsetsAt.get(port) ?? new Set<number>()
        offsetsAt.set(port, at.add(offset))
      }
    }
  }

  const slotOffset = (key: string): number => offsets.get(find(key)) ?? 0
  const staggered = new Map<AsciiEdge, number>()
  for (const [key, members] of startGroups) {
    if (members.length < 2 || slots.get(key)!.fixed) continue
    const port = portOf(key)
    const taken = [...slots.keys()]
      .filter((k) => k !== key && portOf(k) === port)
      .map(slotOffset)
    if (!spreadRightFan(graph, members, staggered, taken)) {
      staggerFanOuts(graph, members, slotOffset(key), taken, staggered)
    }
  }

  const diamond = spreadDiamondFaces(graph, runs)
  const split = splitLabeledArrivals(runs)
  const spread = spreadParallelEdges(runs, rolesAt, portOf, slotEdges)
  const landings = separateFanIns(
    graph,
    runs,
    slots,
    slotEdges,
    rolesAt,
    portOf,
    slotOffset,
  )

  for (const [edge, { r, s, e }] of runs) {
    // A duplicate out of a decision takes its own cell of the slant (and keeps
    // that row to a straight end) rather than the pair's spread.
    const slant = diamond.get(edge)?.start
    const own =
      slant !== undefined &&
      spread.has(edge) &&
      (r.straight || graph.config.graphDirection !== 'LR')
        ? slant
        : spread.get(edge)
    const lane = landings.get(edge)
    const start =
      own ??
      lane?.start ??
      diamond.get(edge)?.start ??
      staggered.get(edge) ??
      (s ? slotOffset(s) : 0)
    const end =
      own ??
      lane?.end ??
      diamond.get(edge)?.end ??
      split.get(edge) ??
      (e ? (offsets.get(find(e)) ?? 0) : 0)
    if (start === 0 && end === 0 && !lane?.points && !diamond.has(edge))
      continue
    const shift: PortShift = { start, end }
    if (lane?.points) shift.points = lane.points
    if (r.start) shift.startRun = shiftedRun(r.start)
    if (r.end) shift.endRun = shiftedRun(r.end)
    result.set(edge, shift)
  }
  raiseFlowFanBars(graph, runs, result)
  nudgeDiamondReturns(graph, result)
  // A flow-face lane is drawn from its plan, on its own port: nothing to place.
  for (const e of graph.edges) {
    if (flowLaneOf(e)) result.set(e, { start: 0, end: 0 })
  }
  allocateFaces(graph, result, shiftedRun)
  // A straight duplicate out of a decision keeps its own cell of the vertex to
  // the target, so the pair arrives side by side (#2918).
  if (graph.config.graphDirection !== 'LR') {
    for (const [e, d] of diamond) {
      const sh = result.get(e)
      if (sh && d.start !== undefined && runs.get(e)?.r.straight) {
        sh.start = d.start
        sh.end = d.start
      }
    }
  }
  spreadFaceLaneRuns(graph, result)
  spreadClusterFanRuns(graph, result)
  nestDecisionDuplicates(graph, diamond, result)
  if (graph.edgeHints) {
    longerRisers(graph, result)
    planJogRows(graph, result)
    spreadCellZs(graph, diamond, result)
    shortenDenseRisers(graph, result)
  }
  spreadDuplicateZs(graph, result)
  return result
}

/**
 * Duplicate edges left on one Z route (no lane offset is clear for a diagonal
 * pair without layout hints) hide each other. mermaid@12.3.0 draws them side by
 * side between the same two faces: give each a stroke of its own, a stroke
 * spacing apart at both ends, the bends nested so that they do not cross.
 */
function spreadDuplicateZs(
  graph: AsciiGraph,
  result: Map<AsciiEdge, PortShift>,
): void {
  const groups = new Map<string, AsciiEdge[]>()
  for (const e of graph.edges) {
    if (e.from === e.to || e.path.length !== 4 || e.bundle) continue
    if (e.clusterSource || e.clusterTarget) continue
    const key = `${e.from.index}>${e.to.index}:${e.path.map((c) => `${c.x},${c.y}`).join(' ')}`
    const group = groups.get(key)
    if (group) group.push(e)
    else groups.set(key, [e])
  }
  for (const group of groups.values()) {
    const [first] = group as [AsciiEdge]
    // Only strokes drawn alike: ones already moved apart stay as they are.
    const moved = result.get(first)
    const same = JSON.stringify(moved)
    if (group.length < 2 || moved?.points) continue
    if (group.some((e) => JSON.stringify(result.get(e)) !== same)) continue
    // A four-point route has a run at each end, both on one axis.
    const { start, end } = runsOf(first) as Required<EdgeRuns>
    const offsets = group.map(
      (_, i) => STROKE_SPACING * i - (STROKE_SPACING * (group.length - 1)) / 2,
    )
    const fits = [
      [start, moved?.start ?? 0] as const,
      [end, moved?.end ?? 0] as const,
    ].every(([run, by]) => {
      const geo = portGeometry(graph, run)
      return (
        geo && offsets.every((o) => attachesAt(run, geo.centre + by + o, geo))
      )
    })
    if (!fits) continue
    // `along` runs with the two end legs, `cross` with the bend between them.
    const [along, cross] =
      start.axis === 'v' ? (['y', 'x'] as const) : (['x', 'y'] as const)
    const pts = first.path.map((c) => gridToDrawingCoord(graph, c))
    const turn =
      sign(pts[2]![cross] - pts[1]![cross]) *
      sign(pts[1]![along] - pts[0]![along])
    // Down a column, every bend moves toward the source, so that the leg into
    // the target keeps a row below the corner for a label (a label along a row
    // needs length, not rows). The source leg keeps a cell of stroke.
    const reach = Math.max(...offsets)
    const toward =
      start.axis === 'v' ? sign(pts[1]![along] - pts[0]![along]) : 0
    const source = Math.abs(pts[1]![along] - pts[0]![along])
    if (source < (toward ? 2 : 1) * reach + 2) continue
    group.forEach((edge, i) => {
      const o = offsets[i]!
      const points = edge.path.map(() => ({ x: 0, y: 0 }))
      for (const p of points) p[cross] = o
      for (const k of [1, 2]) points[k]![along] -= o * turn + reach * toward
      result.set(edge, { start: 0, end: 0, ...moved, points })
    })
  }
}

/**
 * #3269: draw the Zs whose corners share a grid cell (`decisionColumnZ`,
 * edge-routing.ts), the strokes between a crowded decision's lower half and the
 * node in its column. Each keeps its cell of the decision
 * (`spreadDiamondFaces`) and takes a cell of the node's face in the same order,
 * as mermaid@12.3.0 has them, far enough apart for a label beside a stroke.
 * Each bends in the gap under the decision on a row of its own, below every
 * other bend of that gap it would otherwise run through, the outermost first:
 * the rightmost of those that step right, then the leftmost of those that step
 * left (a later one's leg lies in the column the earlier one left).
 */
function spreadCellZs(
  graph: AsciiGraph,
  diamond: ReadonlyMap<AsciiEdge, { start?: number; end?: number }>,
  result: Map<AsciiEdge, PortShift>,
): void {
  const groups = new Map<AsciiNode, AsciiEdge[]>()
  for (const e of graph.edges) {
    if (!e.cellZ) continue
    const other = e.from.shape === 'diamond' ? e.to : e.from
    groups.set(other, [...(groups.get(other) ?? []), e])
  }
  for (const [other, es] of groups) {
    const fromDecision = (e: AsciiEdge): boolean => e.to === other
    const cellOf = (e: AsciiEdge): number | undefined =>
      fromDecision(e) ? diamond.get(e)?.start : diamond.get(e)?.end
    const run = (e: AsciiEdge): ShiftedRun | undefined =>
      fromDecision(e) ? result.get(e)?.endRun : result.get(e)?.startRun
    const box = other.drawingCoord
    if (!box || es.some((e) => cellOf(e) === undefined || !run(e))) continue
    es.sort((a, b) => cellOf(a)! - cellOf(b)!)
    const gap = es[0]!.path[1]!
    const base = gridToDrawingCoord(graph, gap)
    // Cells of the face either side of its middle, short of the corners.
    const room = Math.min(
      base.x - box.x - 1,
      box.x + other.drawing!.length - 2 - base.x,
    )
    // A label is centred on its stroke (an even one a cell to the left):
    // between two strokes lie the part of each one's label on that side and a
    // blank cell.
    const left = (e: AsciiEdge): number => Math.floor(maxLineWidth(e.text) / 2)
    const right = (e: AsciiEdge): number =>
      Math.max(0, Math.ceil(maxLineWidth(e.text) / 2) - 1)
    const steps = es.slice(1).map((e, i) => right(es[i]!) + left(e) + 2)
    // No step wider than its share of the face, nor narrower than two cells.
    const share = Math.max(2, Math.floor((2 * room) / steps.length))
    const at = [0]
    for (const step of steps)
      at.push(at[at.length - 1]! + Math.min(step, share))
    const middle = Math.round(at[at.length - 1]! / 2)
    const faceOf = new Map(es.map((e, i) => [e, at[i]! - middle]))
    // The gap under a placed decision has a height.
    const size = graph.rowHeight.get(gap.y)!
    const first = base.y - Math.floor(size / 2)
    // The bends other edges already have in this gap: row and columns.
    const placed = graph.edges
      .filter(
        (o) =>
          !o.cellZ &&
          o.path.length === 4 &&
          o.path[1]!.y === gap.y &&
          o.path[2]!.y === gap.y,
      )
      .map((o) => {
        const d = drawnPath(graph, o, result.get(o))
        return {
          row: d[1]!.y,
          lo: Math.min(d[1]!.x, d[2]!.x),
          hi: Math.max(d[1]!.x, d[2]!.x),
        }
      })
    const step = (e: AsciiEdge): number => faceOf.get(e)! - cellOf(e)!
    // A stroke whose two cells are in one column has no run: it comes last.
    const order = [
      ...es.filter((e) => step(e) > 0).reverse(),
      ...es.filter((e) => step(e) <= 0),
    ]
    const rows = new Map<AsciiEdge, number>()
    for (const e of order) {
      const lo = base.x + Math.min(cellOf(e)!, faceOf.get(e)!)
      const hi = base.x + Math.max(cellOf(e)!, faceOf.get(e)!)
      let row = first + 1
      for (const p of placed)
        if (p.lo <= hi && lo <= p.hi) row = Math.max(row, p.row + 2)
      placed.push({ row, lo, hi })
      rows.set(e, row)
    }
    // The gap holds every bend row and a row of stroke under the last.
    const need = Math.max(size, ...[...rows.values()].map((r) => r - first + 2))
    for (const e of es) {
      const sh = result.get(e)!
      const [cell, face] = [cellOf(e)!, faceOf.get(e)!]
      const by = rows.get(e)! - base.y
      const zero = { x: 0, y: 0 }
      result.set(e, {
        ...sh,
        start: fromDecision(e) ? cell : face,
        end: fromDecision(e) ? face : cell,
        startRun: { ...sh.startRun!, from: 0, to: 1 },
        endRun: { ...sh.endRun!, from: 2, to: 3 },
        points: [zero, { x: 0, y: by }, { x: 0, y: by }, zero],
        jogGap: { line: gap.y, size: need },
      })
    }
  }
}

/**
 * A back stroke of a facing pair that bends beside its target (`denseRiser`):
 * its riser is one grid row down, which draws as many rows as that grid row is
 * tall. Mermaid's is a few pixels, so pull the run into the target and the
 * riser's far end one row from the source's.
 */
function shortenDenseRisers(
  graph: AsciiGraph,
  result: Map<AsciiEdge, PortShift>,
): void {
  for (const edge of graph.edges) {
    if (!edge.denseRiser || edge.path.length !== 4) continue
    const shift = result.get(edge) ?? { start: 0, end: 0 }
    const d = drawnPath(graph, edge, shift)
    const by = Math.max(0, d[2]!.y - d[1]!.y - 1)
    const points = shift.points ?? edge.path.map(() => ({ x: 0, y: 0 }))
    for (const k of [2, 3]) points[k]!.y -= by
    result.set(edge, { ...shift, points })
  }
}

/**
 * A back edge ELK bends beside its target (`AsciiEdgeHint.bend` past the middle)
 * has the riser the longer vertical leg. Its two ends often share one grid row
 * (the source and the hub snap to a slot), so the jog and the riser come out as
 * long as each other and read as bending beside the source. Real mermaid has its
 * ports a few pixels apart; move the source's port one cell toward the run, where
 * the face has a free cell for it (#3230).
 */
function longerRisers(
  graph: AsciiGraph,
  result: Map<AsciiEdge, PortShift>,
): void {
  if (graph.config.graphDirection !== 'LR') return
  for (const edge of graph.edges) {
    const p = edge.path
    const bend = graph.edgeHints?.get(edge)?.bend
    if (
      bend === undefined ||
      bend < 0.5 ||
      !edge.hintedFaces ||
      edge.parallelLane ||
      p.length !== 6 ||
      p[0]!.x <= p[5]!.x ||
      p[0]!.y !== p[1]!.y ||
      p[2]!.y === p[1]!.y
    )
      continue
    const run = startRun(edge)
    const shift = result.get(edge)
    if (!run || run.axis !== 'h' || run.side !== 'left' || !shift) continue
    const d = drawnPath(graph, edge, shift)
    const jog = Math.abs(d[2]!.y - d[1]!.y)
    if (Math.abs(d[4]!.y - d[3]!.y) > jog || jog < 2) continue
    const next = shift.start + sign(d[2]!.y - d[1]!.y)
    const geo = portGeometry(graph, run)
    const row = d[0]!.y + sign(d[2]!.y - d[1]!.y)
    if (
      !geo ||
      !attachesAt(run, geo.centre + next, geo, true) ||
      graph.edges.some((o) => {
        if (o === edge) return false
        const od = drawnPath(graph, o, result.get(o))
        return (
          (o.from === edge.from && od[0]!.y === row) ||
          (o.to === edge.from && od[od.length - 1]!.y === row)
        )
      })
    )
      continue
    // A diamond's slant lies one cell deeper on the new row: the stroke starts
    // on the slant there, as `applyOffsets` places it.
    const points = shift.points
    if (run.node.shape === 'diamond' && points) {
      points[0]!.x += slantDepth(run, next) - slantDepth(run, shift.start)
    }
    result.set(edge, { ...shift, start: next, points })
  }
}

/**
 * Duplicate branches of a decision that bend to one target nest like L shapes
 * instead of sharing a column (#2780): the branch higher on the slant enters
 * the target higher, and the one leaving nearer the target turns first.
 */
function nestDecisionDuplicates(
  graph: AsciiGraph,
  diamond: ReadonlyMap<AsciiEdge, { start?: number }>,
  result: Map<AsciiEdge, PortShift>,
): void {
  // Straight duplicates keep their slant row all the way to the target.
  for (const [e, d] of diamond) {
    const sh = result.get(e)
    if (
      d.start === undefined ||
      !sh ||
      e.path.length !== 2 ||
      !graph.edges.some((o) => o !== e && o.from === e.from && o.to === e.to)
    )
      continue
    sh.end = sh.start
  }
  const bent = [...diamond.keys()].filter(
    (e) =>
      e.path.length === 4 &&
      result.get(e)?.points &&
      diamond.get(e)?.start !== undefined,
  )
  for (const a of bent) {
    const b = bent.find((o) => o !== a && o.to === a.to && o.from === a.from)
    if (!b || graph.edges.indexOf(a) > graph.edges.indexOf(b)) continue
    // ELK's lanes already take a port and a bend row each: they nest as drawn.
    if (a.hintedLane && b.hintedLane) continue
    const [hi, lo] = [a, b].sort(
      (x, y) => result.get(x)!.start - result.get(y)!.start,
    ) as [AsciiEdge, AsciiEdge]
    const sh = result.get(hi)!
    const sl = result.get(lo)!
    if (sh.end > sl.end) [sh.end, sl.end] = [sl.end, sh.end]
    const up = requireGridCoord(a.to).y < requireGridCoord(a.from).y
    const outer = up ? sl : sh
    // The outer turn needs a cell of stroke before the target's arrowhead.
    const turn = gridToDrawingCoord(graph, a.path[1]!).x + outer.points![1]!.x
    if (turn + 1 >= a.to.drawingCoord!.x - 1) continue
    for (const i of [1, 2]) outer.points![i]!.x += 1
  }
}

/**
 * A flow-face fan-out edge bends on the row two below its source's border,
 * not mid-gap: the drop into the target then has room for its label, the way
 * Mermaid draws the bend near the source and the label on the drop.
 */
function raiseFlowFanBars(
  graph: AsciiGraph,
  runs: ReadonlyMap<AsciiEdge, RunEntry>,
  result: Map<AsciiEdge, PortShift>,
): void {
  const lr = graph.config.graphDirection === 'LR'
  for (const [edge, { r }] of runs) {
    const p = edge.path
    if (
      r.straight ||
      p.length !== 4 ||
      !(lr ? leavesRightFace : leavesFlowFace)(
        graph,
        edge,
        graph.config.graphDirection,
      )
    ) {
      continue
    }
    // A routed node always has its drawing and coordinate.
    const from = edge.from.drawingCoord!
    const size = lr ? edge.from.drawing!.length : edge.from.drawing![0]!.length
    const at = gridToDrawingCoord(graph, p[1]!)
    const d = (lr ? from.x : from.y) + size + 1 - (lr ? at.x : at.y)
    /* v8 ignore next */
    if (d >= 0) continue
    // Raising the bar lengthens the run on the target's side of it: it must not
    // now run through a node between the two layers (a long edge's bend sits
    // beside its target on purpose, where the column past the nodes is free).
    const [mainAt, crossAt] = lr ? (['x', 'y'] as const) : (['y', 'x'] as const)
    const lo = requireGridCoord(edge.from)[mainAt] + 2
    const hi = p[1]![mainAt]
    const blocked = graph.nodes.some((n) => {
      const g = requireGridCoord(n)
      return (
        n !== edge.from &&
        n !== edge.to &&
        g[crossAt] <= p[2]![crossAt] &&
        p[2]![crossAt] <= g[crossAt] + 2 &&
        g[mainAt] + 2 > lo &&
        g[mainAt] < hi
      )
    })
    if (blocked) continue
    const shift = result.get(edge) ?? { start: 0, end: 0 }
    const points = shift.points ?? p.map(() => ({ x: 0, y: 0 }))
    for (const i of [1, 2]) points[i]![lr ? 'x' : 'y'] = d
    result.set(edge, { ...shift, points })
  }
}

/** One Z-shaped edge (out along the flow, across on its bend row, on along the flow) in a gap. */
export interface Jog {
  edge: AsciiEdge
  /** Index in the edge's path of the Z's first point. */
  at: number
  /** Drawn bend row (column for LR) before planning. */
  row: number
  /** Drawn cross-axis position of the leg nearer the gap's first side, and of the other. */
  near: number
  far: number
  /** Bend row of the grid path, before any shift. */
  base: number
  /** Where ELK bends it, 0 at the gap's first side to 1 at its far side (`AsciiEdgeHint.bend`). */
  want?: number
  /** `want` as a drawn row, on the scale from the gap's first face to its far one (set by the planner). */
  aim?: number
  /** A labelled stroke out of a decision in a vertical flow: its label sits on its own drop, so it may bend a row from its neighbours, as mermaid's do. */
  tight?: boolean
  /** The first Z of a route round a node (#3318): it bends beside its source. */
  leaving?: boolean
}

const spanOf = (j: Jog): [number, number] => [
  Math.min(j.near, j.far),
  Math.max(j.near, j.far),
]

const MAX_GAP_JOGS = 12
const sharesTrunk = (a: Jog, b: Jog): boolean =>
  a.near === b.near || a.far === b.far

/**
 * The cost of putting each jog of one gap on a row of its own (#2888): two
 * strokes on one row that overlap, or touch, merge into a shared run; a stroke
 * whose leg runs through another's bend row crosses it (`┼`).
 */
function jogCost(jogs: Jog[], rows: number[], lo: number): number {
  let cost = 0
  for (let i = 0; i < jogs.length; i++) {
    const aim = jogs[i]!.aim
    // Beside the end ELK bends it by when it says, else the first side.
    cost +=
      aim === undefined
        ? (rows[i]! - lo) * 0.01
        : Math.abs(rows[i]! - aim) * 0.05
    const [a0, a1] = spanOf(jogs[i]!)
    for (let j = i + 1; j < jogs.length; j++) {
      const [b0, b1] = spanOf(jogs[j]!)
      // Strokes out of one cell, or into one, are a trunk: they stay on one row.
      if (sharesTrunk(jogs[i]!, jogs[j]!)) {
        if (rows[i] !== rows[j]) cost += 5
        continue
      }
      if (a0 <= b1 && b0 <= a1) {
        if (rows[i] === rows[j]) cost += 100
        else if (Math.abs(rows[i]! - rows[j]!) === 1)
          cost += jogs[i]!.tight && jogs[j]!.tight ? 0 : 1
      }
      for (const [x, y] of [
        [i, j],
        [j, i],
      ] as const) {
        const [s0, s1] = spanOf(jogs[x]!)
        const o = jogs[y]!
        // The other's near leg runs from the gap's first side to its bend row,
        // its far leg from there to the gap's end.
        if (rows[x]! < rows[y]! && o.near > s0 && o.near < s1) cost += 10
        if (rows[x]! > rows[y]! && o.far > s0 && o.far < s1) cost += 10
      }
    }
  }
  return cost
}

/**
 * `jogCost` reads only each jog's `near` and `far`, so the answer is a pure
 * function of those, `lo` and `hi`. The planner asks for the same gap again on
 * every re-route of an unchanged layout (1156 searches for 8 distinct gaps in
 * the LR "Five Cluster Exit Siblings" sample, #3093), and each is up to 6^6
 * cost evaluations: memoize it.
 */
const jogRowsCache = new Map<string, number[]>()
const JOG_ROWS_CACHE_MAX = 500

/** The rows `lo..hi` that cost least for these jogs: exhaustive for the few a gap holds, else coordinate descent. */
export function bestJogRows(jogs: Jog[], lo: number, hi: number): number[] {
  const key = `${lo},${hi}|${jogs.map((j) => `${j.near},${j.far},${j.aim},${j.tight ? 1 : 0}`).join(';')}`
  const hit = jogRowsCache.get(key)
  if (hit) return [...hit]
  const rows = searchJogRows(jogs, lo, hi)
  if (jogRowsCache.size >= JOG_ROWS_CACHE_MAX) jogRowsCache.clear()
  jogRowsCache.set(key, rows)
  return [...rows]
}

function searchJogRows(jogs: Jog[], lo: number, hi: number): number[] {
  const n = jogs.length
  const count = hi - lo + 1
  let best = jogs.map(() => lo)
  let bestCost = Infinity
  if (count ** n <= 20000) {
    const rows = jogs.map(() => lo)
    for (let k = 0; k < count ** n; k++) {
      let rest = k
      for (let i = 0; i < n; i++) {
        rows[i] = lo + (rest % count)
        rest = Math.floor(rest / count)
      }
      const c = jogCost(jogs, rows, lo)
      if (c < bestCost) {
        bestCost = c
        best = [...rows]
      }
    }
    return best
  }
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < n; i++) {
      for (let r = lo; r <= hi; r++) {
        const trial = [...best]
        trial[i] = r
        const c = jogCost(jogs, trial, lo)
        if (c < bestCost) {
          bestCost = c
          best = trial
        }
      }
    }
  }
  return best
}

/**
 * Give each Z-shaped edge of a gap its own bend row when strokes that share
 * one would merge (#2888), as ELK keeps one jog per edge: the legs of a
 * stroke that runs through another's bend row cross, so the rows are chosen
 * to cross least, outermost strokes nearest the node they leave.
 */
function planJogRows(
  graph: AsciiGraph,
  result: Map<AsciiEdge, PortShift>,
): void {
  const lr = graph.config.graphDirection === 'LR'
  const main = lr ? 'x' : 'y'
  const cross = lr ? 'y' : 'x'
  const gaps = new Map<number, Jog[]>()
  for (const edge of graph.edges) {
    // A lane ELK routes between faces (#2902) ends in a Z too: its last four points.
    // A route round the far side of a node (#3318) starts in one as well.
    const last = edge.hintedLane && edge.path.length === 6 ? 2 : 0
    for (const at of edge.farSideBack ? [0, last] : [last]) planZ(edge, at)
  }
  function planZ(edge: AsciiEdge, at: number): void {
    const leaving = at === 0 && edge.farSideBack
    const p = edge.path.slice(at, leaving ? 4 : undefined)
    if (
      p.length !== 4 ||
      p[0]![cross] !== p[1]![cross] ||
      p[1]![main] !== p[2]![main] ||
      p[2]![cross] !== p[3]![cross] ||
      p[1]![cross] === p[2]![cross] ||
      edge.bundle ||
      edge.faceLane ||
      edge.from === edge.to ||
      flowLaneOf(edge)
    ) {
      return
    }
    const shift = result.get(edge)
    const d = drawnPath(graph, edge, shift).slice(at)
    // Near leg: the one on the side of the gap its grid row lies after.
    const forward = p[0]![main] < p[3]![main]
    // A flow-face fan-out edge keeps its label on the drop
    // (`determineLabelLine`) and room for the arrowhead past the bend: it
    // follows ELK only where ELK bends it mid-gap (mermaid@12.3.0 does for a
    // hub's strokes), not beside its target.
    // A decision's duplicate strokes follow it too where ELK starts one of the
    // pair on a side vertex (top or bottom in a left-to-right flow): mermaid
    // bends that outer lane mid-gap (#3284) and its inner mate beside the
    // target (#3345).
    const onSide = (e: AsciiEdge): boolean => {
      const face = graph.edgeHints?.get(e)?.start.face
      return face === 'T' || face === 'B'
    }
    const pairLane =
      lr &&
      edge.from.shape === 'diamond' &&
      graph.edges.some(
        (o) =>
          o !== edge &&
          o.from === edge.from &&
          o.to === edge.to &&
          (onSide(edge) || onSide(o)),
      )
    const hint =
      (edge.from.shape !== 'diamond' || pairLane) &&
      edge.to.shape !== 'diamond' &&
      !edge.clusterSource &&
      !edge.clusterTarget
        ? graph.edgeHints?.get(edge)?.bend
        : undefined
    const bend =
      hint !== undefined &&
      lr &&
      leavesRightFace(graph, edge, 'LR') &&
      Math.abs(hint - 0.5) > 0.05 &&
      !bendsInGap(graph, edge)
        ? undefined
        : hint
    const [n, f] = forward ? [d[0]!, d[3]!] : [d[3]!, d[0]!]
    const jog: Jog = {
      edge,
      at,
      row: d[1]![main],
      near: n[cross],
      far: f[cross],
      base: lineToDrawing(graph, p)[1]![main],
      // The Z out of the source bends beside it, under any stroke that
      // arrives between it and the far column (mermaid@12.3.0: 20px out).
      // The route runs against the flow, so its source is the gap's far side.
      ...(leaving
        ? { want: 1, leaving }
        : bend === undefined
          ? {}
          : { want: forward ? bend : 1 - bend }),
      ...(!lr && edge.from.shape === 'diamond' && edge.text.length > 0
        ? { tight: true }
        : {}),
    }
    const g = p[1]![main]
    gaps.set(g, [...(gaps.get(g) ?? []), jog])
  }
  for (const [g, jogs] of gaps) {
    // A gap with more jogs than this keeps its shared rows: the search is cubic in them.
    // One jog still moves when ELK says where it bends (below).
    if (
      jogs.length > MAX_GAP_JOGS ||
      (jogs.length < 2 && jogs[0]!.want === undefined)
    )
      continue
    const size = (lr ? graph.columnWidth : graph.rowHeight).get(g) ?? 0
    const first =
      lineToDrawing(graph, [{ x: g, y: g }])[0]![main] - Math.floor(size / 2)
    // A stroke leaving a frame bends past its wall, never on it.
    const wall = Math.max(
      first,
      ...jogs.map((j) =>
        j.edge.clusterSource
          ? j.edge.clusterSource[lr ? 'maxX' : 'maxY']
          : first,
      ),
    )
    const lo = wall + 1
    const hi = first + size - 2
    // ELK's fraction is of the way between the two node faces, one cell beyond the gap each side.
    for (const j of jogs)
      if (j.want !== undefined) j.aim = first - 1 + j.want * (size + 1)
    const shared = jogs.some((a, i) =>
      jogs.some((b, j) => {
        const [a0, a1] = spanOf(a)
        const [b0, b1] = spanOf(b)
        return (
          i < j && !sharesTrunk(a, b) && a.row === b.row && a0 <= b1 && b0 <= a1
        )
      }),
    )
    // #3346: the Zs of a same-pair group (`nearZLead`, edge-routing.ts) leave
    // and enter cells of their own, so `shared` may not see them: their gap is
    // widened all the same, for each to bend on the side of the middle ELK
    // bends it.
    const pair = jogs.filter((j) =>
      jogs.some(
        (o) =>
          o.edge.zLane &&
          o.edge.from === j.edge.from &&
          o.edge.to === j.edge.to,
      ),
    )
    // Beside a pair, a jog ELK gives no bend stays on the row it has.
    if (pair.length > 0)
      for (const j of jogs) if (j.want === undefined) j.aim = j.row
    if (!shared && pair.length === 0) {
      // Nothing merges: move each jog that has an ELK bend to its row, no widening.
      if (hi < lo || jogs.every((j) => j.want === undefined)) continue
      const rows = bestJogRows(jogs, lo, hi)
      jogs.forEach((jog, i) => {
        if (jog.want === undefined) return
        const shift = result.get(jog.edge) ?? { start: 0, end: 0 }
        const points = shift.points ?? jog.edge.path.map(() => ({ x: 0, y: 0 }))
        for (const k of [1, 2]) points[jog.at + k]![main] = rows[i]! - jog.base
        // A bend ELK puts before the gap's middle that the gap can only draw on
        // the middle (one free column between two frames) gets one more column,
        // so its row lies on ELK's side (#3284).
        const drawn = (rows[i]! - (first - 1)) / (size + 1)
        const short = jog.want < 0.45 && drawn >= 0.5
        result.set(jog.edge, {
          ...shift,
          points,
          ...(short ? { jogGap: { line: g, size: size + 1 } } : {}),
        })
      })
      continue
    }
    // Rows for every jog to have its own, with a clear row between and room
    // for a label and the arrowhead: what the gap is widened to (also when it
    // has no usable row yet).
    const own = bestJogRows(jogs, lo, lo + Math.max(hi - lo, jogs.length - 1))
    let need = 2 * new Set(own).size + 3 + (lo - first - 1)
    // The least height, up to three rows more, at which every Z of the pair
    // bends on ELK's side of the middle (mermaid@12.3.0 bends both before a
    // label laid out below them, or both after one above).
    for (let n = need; pair.length > 0 && n <= need + 3; n++) {
      const at = (j: Jog): Jog =>
        j.want === undefined ? j : { ...j, aim: first - 1 + j.want * (n + 1) }
      const rows = bestJogRows(jogs.map(at), lo, first + n - 2)
      const sided = pair.every((j) => {
        const drawn = (rows[jogs.indexOf(j)]! - (first - 1)) / (n + 1)
        return (
          j.want === undefined ||
          Math.abs(j.want - 0.5) < 0.05 ||
          j.want < 0.5 === drawn < 0.5
        )
      })
      if (sided) {
        need = n
        break
      }
    }
    const best = hi < lo ? undefined : bestJogRows(jogs, lo, hi)
    // A Z out of its source has no arrowhead or label in this gap: where the
    // rows it has already keep every jog clear of the others, it stays as wide.
    const fits =
      best !== undefined &&
      jogs.some((j) => j.leaving) &&
      jogCost(jogs, best, lo) < 1
    jogs.forEach((jog, i) => {
      const shift = result.get(jog.edge) ?? { start: 0, end: 0 }
      const points = shift.points ?? jog.edge.path.map(() => ({ x: 0, y: 0 }))
      if (best)
        for (const k of [1, 2]) points[jog.at + k]![main] = best[i]! - jog.base
      result.set(jog.edge, {
        ...shift,
        points,
        ...(fits ? {} : { jogGap: { line: g, size: need } }),
      })
    })
  }
}

/**
 * Draw a return into a diamond's right face (#2645) one column inside the
 * gutter lane it shares with the decision's own branch, and its ends on the
 * slant: the arrow meets the face as Mermaid's does, with no gap.
 */
function nudgeDiamondReturns(
  graph: AsciiGraph,
  result: Map<AsciiEdge, PortShift>,
): void {
  if (graph.config.graphDirection !== 'LR') return
  for (const edge of graph.edges) {
    if (!returnsToDiamond(edge)) continue
    const shift = result.get(edge) ?? { start: 0, end: 0 }
    const points = shift.points ?? edge.path.map(() => ({ x: 0, y: 0 }))
    points[1]!.x -= 1
    points[2]!.x -= 1
    points[3]!.x -= 2
    result.set(edge, { ...shift, points })
  }
}

/**
 * Draw the departure and arrival runs of flow-axis face lanes on the rows the
 * plan gave them (#2121), so lanes sharing a gutter row do not run along one
 * another. Path points 1-2 are the departure run, 3-4 the arrival run.
 */
function spreadFaceLaneRuns(
  graph: AsciiGraph,
  result: Map<AsciiEdge, PortShift>,
): void {
  const vertical = graph.config.graphDirection !== 'LR'
  for (const e of graph.edges) {
    const plan = e.faceLanePlan
    if (!plan || !e.faceLane || e.path.length !== 6) continue
    const shift = result.get(e) ?? { start: 0, end: 0 }
    const at = (by: number): DrawingCoord =>
      vertical ? { x: 0, y: by } : { x: by, y: 0 }
    const zero = at(0)
    shift.points = [
      zero,
      at(plan.dep),
      at(plan.dep),
      at(plan.arr),
      at(plan.arr),
      zero,
    ]
    result.set(e, shift)
  }
}

/**
 * Draw the rise, run and drop of the cluster-exit fans (cluster-fans.ts) each
 * on a row and column of its own, the outermost of a side farthest out, so the
 * nested routes never cross. Path points 1-2 are the rise, 2-3 the run, 3-4 the
 * drop.
 */
function spreadClusterFanRuns(
  graph: AsciiGraph,
  result: Map<AsciiEdge, PortShift>,
): void {
  // Where each over or under exit's rise sits from the track's middle (negative: further left).
  const rises = graph.edges.flatMap((e) => {
    const f = e.clusterFan
    return f && f.side !== 'beside' && f.side !== 'jog'
      ? [
          {
            target: f.target,
            at: FAN_PITCH * (f.slot - (f.count - 1) / 2) + f.bias,
          },
        ]
      : []
  })
  const rowsApart = (a: GridCoord, b: GridCoord): number =>
    gridToDrawingCoord(graph, a).y - gridToDrawingCoord(graph, b).y
  // A middle sibling mermaid bumps out and back by the same rows arrives on the
  // row it left: the fan's exits all move by the rows its drawn ends are apart (#3310).
  const level = new Map<AsciiNode, number>()
  for (const e of graph.edges) {
    const fan = e.clusterFan
    if (fan?.bump === undefined) continue
    const ends = { start: 0, end: 0, ...result.get(e) }
    const rows = rowsApart(e.path[5]!, e.path[0]!) + ends.end - ends.start
    // The wall has a spare row or two beyond its ports, no more.
    if (Math.abs(rows) <= FAN_PITCH) level.set(fan.target, rows)
  }
  for (const e of graph.edges) {
    const fan = e.clusterFan
    if (!fan) continue
    const shift: PortShift = { start: 0, end: 0, ...result.get(e) }
    if (fan.stair) {
      result.set(e, stairShift(graph, e, shift))
      continue
    }
    if (fan.side === 'slant') {
      // Nested: the outermost turns farthest right in its track (#3247).
      const x = FAN_PITCH * ((fan.count - 1) / 2 - fan.slot)
      const zero = { x: 0, y: 0 }
      shift.points = [zero, { x, y: 0 }, { x, y: 0 }, zero]
      result.set(e, shift)
      continue
    }
    // The fan's exits all move with the middle sibling's two-row stair (#3310).
    const lift = fan.lift ?? level.get(fan.target) ?? 0
    if (fan.jog) {
      // Each step in the column nearest where mermaid has it along the gap,
      // wall to target (#3238), kept inside what the path's tracks leave free.
      const base = lineToDrawing(graph, e.path)
      const wall = e.clusterSource!.maxX
      const span = base[base.length - 1]!.x - wall
      const columnAt = (at: number, from: number, to: number): number =>
        Math.min(to, Math.max(from, wall + Math.round(at * span)))
      // Beside the target a step keeps a cell clear of the nearest sibling's
      // drop, each drop in its own column of the track before the target.
      const beforeDrops =
        Math.min(
          ...graph.edges.flatMap((o) => {
            const f = o.clusterFan
            return f?.target === fan.target &&
              (f.side === 'over' || f.side === 'under')
              ? [
                  gridToDrawingCoord(graph, o.path[4]!).x -
                    FAN_PITCH * (f.slot - (f.count - 1) / 2),
                ]
              : []
          }),
        ) - 2
      if (fan.jog.two) {
        // Two steps: one beside the cluster, one beside the target.
        const step = -Math.sign(lift)
        const second = columnAt(fan.jog.ats[1]!, base[1]!.x + 2, beforeDrops)
        const first = columnAt(fan.jog.ats[0]!, base[1]!.x, second - 2)
        shift.points = [
          { x: 0, y: lift },
          { x: first - base[1]!.x, y: lift },
          { x: first - base[2]!.x, y: lift + step },
          { x: second - base[3]!.x, y: lift + step },
          { x: second - base[4]!.x, y: 0 },
          { x: 0, y: 0 },
        ]
        result.set(e, shift)
        continue
      }
      // The exits sit two rows apart and the entries one, so the exit takes the
      // step: a row up for a step down the canvas, a row down for one up.
      const y = fan.jog.down ? -1 : 1
      const x =
        (fan.jog.late
          ? columnAt(fan.jog.ats[0]!, wall + 1, beforeDrops)
          : columnAt(
              fan.jog.ats[0]!,
              base[1]!.x,
              wall + Math.floor(span / 2),
            )) - base[1]!.x
      shift.points = [
        { x: 0, y },
        { x, y },
        { x, y: 0 },
        { x: 0, y: 0 },
      ]
      result.set(e, shift)
      continue
    }
    if (fan.side === 'beside') {
      // The fan's leftmost rise column: an exit that drops beside the cluster takes it.
      const x = Math.min(
        0,
        ...rises.filter((r) => r.target === fan.target).map((r) => r.at),
      )
      shift.points = [
        { x: 0, y: lift },
        { x, y: lift },
        { x, y: 0 },
        { x: 0, y: 0 },
      ]
      result.set(e, shift)
      continue
    }
    // Negative for the outermost slot.
    const o = FAN_PITCH * (fan.slot - (fan.count - 1) / 2) + fan.bias
    // A bump's run lies `bump` drawn rows from its exit, wherever its grid row is.
    const run =
      fan.bump !== undefined
        ? rowsApart(e.path[0]!, e.path[2]!) +
          shift.start +
          lift +
          (fan.side === 'over' ? -1 : 1) * fan.bump
        : fan.side === 'over'
          ? o - fan.bias
          : -(o - fan.bias)
    const drop = -(o - fan.bias)
    // Keep the end shifts earlier placing gave (a diamond's slant).
    const prior = shift.points
    shift.points = [
      { x: prior?.[0]?.x ?? 0, y: lift },
      { x: o, y: lift },
      { x: o, y: run },
      { x: drop, y: run },
      { x: drop, y: 0 },
      { x: prior?.[5]?.x ?? 0, y: 0 },
    ]
    result.set(e, shift)
  }
}

/**
 * The drawn offsets of a top-to-bottom fan's exit (cluster-fans.ts, #3233): its
 * port on the wall, and each move on the row of its place along the flow. The
 * moves beside the cluster take the rows below the wall, the ones beside the
 * target the rows above the arrowheads, in the order mermaid stacks them.
 */
function stairShift(
  graph: AsciiGraph,
  edge: AsciiEdge,
  prior: PortShift,
): PortShift {
  const { port, moves, ats, far } = edge.clusterFan!.stair!
  const base = lineToDrawing(graph, edge.path)
  if (far) {
    // The whole drop in the port's column, whatever the gutter's own column is (#3373).
    const x = base[0]!.x + port - base[2]!.x
    // It steps into its own target's column on the first row under the fan's
    // target, above any run that comes to that target from the fan's.
    const box = edge.clusterFan!.target
    const y = box.drawingCoord!.y + box.drawing![0]!.length - base[3]!.y
    const points = [
      { x: port, y: 0 },
      { x: port, y: 0 },
      { x, y: 0 },
      { x, y },
      { x: 0, y },
      { x: 0, y: 0 },
    ]
    return { ...prior, start: 0, points }
  }
  const last = base.length - 1
  const wall = edge.clusterSource!.maxY
  // The arrowhead's row, with a stem above it; for a target inside frames, the
  // outermost frame's top wall, so every step lies in the gap above it (#3372).
  const frames = graph.subgraphs.filter(
    (sg) => sg.nodes.includes(edge.to) && !sg.nodes.includes(edge.from),
  )
  const tip = Math.min(base[last]!.y, ...frames.map((sg) => sg.minY)) - 1
  const early = ats.filter((at) => at < 0.5).length
  const late = ats.length - early
  const rowOf = (at: number): number => {
    const i = ats.indexOf(at)
    return i < early ? wall + 1 + i : tip - 1 - (ats.length - i)
  }
  // The label row, half way between the two stacks.
  const band = Math.floor((wall + early + tip - 1 - late) / 2)
  // Another exit of the cluster keeps the end its own target gave it.
  const away = edge.path[0]!.x !== edge.path[last]!.x
  const points: DrawingCoord[] = [{ x: port, y: 0 }]
  let x = port
  const push = (row: number): void => {
    points.push({ x, y: row - base[points.length]!.y })
  }
  const turn = (m: { at: number; dx: number }): void => {
    push(rowOf(m.at))
    x = away ? 0 : x + m.dx
    push(rowOf(m.at))
  }
  moves.filter((m) => m.at < 0.5).forEach(turn)
  if (!away) {
    push(band - 1)
    push(band + 1)
  }
  moves.filter((m) => m.at >= 0.5).forEach(turn)
  points.push({ x, y: 0 })
  // Rows for every step, three for the labels between the stacks, the stem and
  // the arrowhead; and each stack on its own side of the gap's middle.
  const need = Math.max(2 * early, 2 * late + 4, early + late + 5)
  const line = edge.path[last]!.y - 1
  const have = tip - wall
  const jogGap = {
    line,
    size: graph.rowHeight.get(line)! + Math.max(0, need - have),
  }
  return away
    ? { ...prior, start: 0, points, jogGap }
    : { start: 0, end: 0, points, jogGap }
}

/** One end of a lane edge or self-loop on a node face, for `allocateFaces`. */
interface FaceEnd {
  edge: AsciiEdge
  run: PortRun
  role: 'S' | 'E'
  /** Place in ELK's order along the face (smaller first), one cell of its own (#2645). */
  rank?: number
  /** A bundled end: it stays on its routed cell and the others are ordered round it (#3318). */
  held?: boolean
}

const endsOf = (e: AsciiEdge): [PortRun | undefined, 'S' | 'E'][] => [
  [startRun(e), 'S'],
  [endRun(e), 'E'],
]

const SIDE_FACE = { top: 'T', bottom: 'B', left: 'L', right: 'R' } as const

/**
 * The faces whose every end is a plain edge with an ELK hint for that very
 * face, as ends ranked by ELK's order along it (#2645). Within a reciprocal
 * pair ELK gives both ends one position: the forward end goes first. A face
 * with any other end (a loop, a bundle, a cluster edge, an end the hint puts
 * elsewhere) keeps the grid's own placement.
 */
function hintedFaces(graph: AsciiGraph): Map<string, FaceEnd[]> {
  const hints = graph.edgeHints
  const out = new Map<string, FaceEnd[]>()
  if (!hints) return out
  const all = new Map<string, FaceEnd[]>()
  for (const edge of graph.edges) {
    /* v8 ignore next */
    if (edge.path.length < 2) continue
    for (const [run, role] of endsOf(edge)) {
      /* v8 ignore next */
      if (!run) continue
      const k = `${run.node.index}|${run.side}`
      all.set(k, [...(all.get(k) ?? []), { edge, run, role }])
    }
  }
  const dir = graph.parsed?.direction
  const horizontal = graph.config.graphDirection === 'LR'
  for (const [k, list] of all) {
    const ranked = list.map((f) => {
      const h = hints.get(f.edge)
      const e = f.role === 'S' ? h?.start : h?.end
      // #3318: a bundled end keeps its routed cell (the trunk's), and is
      // ranked all the same: the face's other ends take ELK's order round it.
      const held = f.edge.bundle !== undefined
      const plain =
        f.edge.from !== f.edge.to &&
        (!f.edge.clusterSource || f.edge.hintedLane || f.edge.hintedFaces) &&
        !f.edge.clusterTarget &&
        f.edge.style !== 'invisible'
      if (!e || !plain || e.face !== SIDE_FACE[f.run.side]) return undefined
      // RL and BT are flipped after drawing: the order along the face flips too.
      const flip = f.run.axis === 'v' ? dir === 'RL' : dir === 'BT'
      const [a, b] = [
        requireGridCoord(f.edge.from),
        requireGridCoord(f.edge.to),
      ]
      const back = horizontal ? a.x > b.x : a.y > b.y
      const rank = e.order * 4 + (back ? 1 : 0)
      /* v8 ignore next */
      return { ...f, rank: flip ? -rank : rank, ...(held ? { held } : {}) }
    })
    if (list.length < 2 || ranked.some((r) => r === undefined)) continue
    // One bundled end at most (two share the trunk's cell), in a vertical
    // flow, on a plain node, with another end to order round it.
    const bundled = ranked.filter((r) => r!.held).length
    if (
      bundled > 1 ||
      (bundled === 1 &&
        (horizontal ||
          list[0]!.run.node.shape === 'diamond' ||
          list.length < 3))
    )
      continue
    out.set(k, ranked as FaceEnd[])
  }
  return out
}

/**
 * The one record of which cells of each node face are taken (#2025, #2028,
 * #2030). Lane edges and self-loops keep their routed geometry, so each of
 * their ends starts at the port centre, on top of whatever else uses the face.
 * Every other edge's end is placed by now and holds its cell; the lane and loop
 * ends of a face then get cells of their own (`placeFace`). Ends of one route
 * (duplicate self-loops, #2028) share a cell. Every edge keeps its own lane
 * (#2072, as Mermaid draws one path per edge); when a face is too short, ends
 * of one role may share a cell (a fan), and failing that the face's ends stay
 * at the centre. Last, a self-loop that runs along another
 * edge is drawn a cell closer to its node (`hugLoop`).
 */
function allocateFaces(
  graph: AsciiGraph,
  result: Map<AsciiEdge, PortShift>,
  shiftedRun: (run: PortRun) => ShiftedRun,
): void {
  const lanes = graph.edges.filter(
    (e) =>
      e.path.length >= 2 &&
      !result.has(e) &&
      (e.from === e.to ||
        e.faceLane === true ||
        e.ownPorts === true ||
        (e.parallelLane !== undefined &&
          !e.bundle &&
          (!e.clusterSource || e.hintedLane) &&
          !e.clusterTarget &&
          // A spike lane (#329) folds back on its stem: keep it there.
          new Set(e.path.map((p) => `${p.x},${p.y}`)).size === e.path.length)),
  )
  const faceOf = (run: PortRun): string => `${run.node.index}|${run.side}`
  // #2645: faces ELK orders are placed first, in its order, one cell per end.
  const ranked = hintedFaces(graph)
  const taken = new Set<string>()
  const fixed = new Map<AsciiEdge, number>()
  // #2913: a decision with four or more ends on its flow face gives each its
  // own slant row, ordered by where its other end lies, so no two share a stem
  // and none crosses another (as mermaid spreads the ports).
  if (graph.edgeHints && graph.config.graphDirection === 'LR') {
    const byFace = new Map<string, (FaceEnd & { y: number })[]>()
    for (const edge of graph.edges) {
      if (edge.from === edge.to || edge.path.length < 2) continue
      for (const [run, role] of endsOf(edge)) {
        if (!run || run.node.shape !== 'diamond' || run.side !== 'right')
          continue
        const other = role === 'S' ? edge.to : edge.from
        const k = faceOf(run)
        byFace.set(k, [
          ...(byFace.get(k) ?? []),
          { edge, run, role, y: requireGridCoord(other).y },
        ])
      }
    }
    for (const [face, ends] of byFace) {
      const geo = portGeometry(graph, ends[0]!.run)
      const n = ends.length
      // Three ends are placed here only when every one is a straight stroke
      // (between two decisions, say), which no other placing spreads; a bent one
      // among them keeps its own placing.
      if (
        n < 3 ||
        (n === 3 && !ends.every((f) => runsOf(f.edge)?.straight)) ||
        !geo
      )
        continue
      // Strokes leaving the node first, the arriving reciprocal's last: the order
      // GitHub's mermaid draws (the pinned 12.3.0 puts the reciprocal first).
      ends.sort(
        (a, b) =>
          a.y - b.y ||
          (a.role === b.role ? 0 : a.role === 'S' ? -1 : 1) ||
          graph.edges.indexOf(a.edge) - graph.edges.indexOf(b.edge),
      )
      // The slant rows nearest the vertex, half above it and half below, the
      // vertex row itself too when the count is odd. A taller decision has a
      // vertex of two rows (neither takes a stroke but the centre one), so the
      // rows are found, not counted off from the centre.
      const rows: number[] = []
      for (let p = geo.lo; p <= geo.hi; p++)
        if (p !== geo.centre && attachesAt(ends[0]!.run, p, geo, true, true))
          rows.push(p)
      const above = rows.filter((p) => p < geo.centre).reverse()
      const below = rows.filter((p) => p > geo.centre)
      const half = Math.floor(n / 2)
      /* v8 ignore next */
      if (above.length < half || below.length < half) continue
      const offs = [
        ...above.slice(0, half).reverse(),
        ...(n % 2 ? [geo.centre] : []),
        ...below.slice(0, half),
      ].map((p) => p - geo.centre)
      ends.forEach((f, i) => {
        f.rank = i
        if (!runsOf(f.edge)?.straight) return
        fixed.set(f.edge, offs[i]!)
        // The stroke's far end follows on its own face, which then keeps these
        // rows whatever order ELK ranked it in.
        const [run, role] = endsOf(f.edge).find(([r, w]) => r && w !== f.role)!
        if (!run) return
        applyOffsets(
          result,
          [{ edge: f.edge, run, role }],
          [offs[i]!],
          shiftedRun,
          false,
          true,
        )
        ranked.delete(faceOf(run))
      })
      applyOffsets(result, ends, offs, shiftedRun)
      ranked.delete(face)
      taken.add(face)
    }
  }
  // The fullest face first: it needs the closest spacing, and a straight edge
  // then carries its cell over to the other face (a face of two would spread
  // its pair a stroke spacing apart and leave no cell for a third end beside).
  const byFill = [...ranked].sort((a, b) => b[1].length - a[1].length)
  for (const [face, list] of byFill) {
    const trunk = list.find((f) => f.held)
    const offs = placeFace(
      graph,
      list,
      [],
      trunk ? new Map([...fixed, [trunk.edge, 0]]) : fixed,
      false,
    )
    if (!offs) continue
    list.forEach((f, i) => {
      if (f.held || !runsOf(f.edge)?.straight) return
      fixed.set(f.edge, offs[i]!)
      // A straight edge is one stroke: its other end moves with this one, unless
      // that face is ordered too, where `fixed` holds it to this cell.
      const [run, role] = endsOf(f.edge).find(([r, w]) => r && w !== f.role)!
      if (run && !ranked.has(faceOf(run)))
        applyOffsets(
          result,
          [{ edge: f.edge, run, role }],
          [offs[i]!],
          shiftedRun,
        )
    })
    applyOffsets(
      result,
      list.filter((f) => !f.held),
      offs.filter((_, i) => !list[i]!.held),
      shiftedRun,
    )
    taken.add(face)
  }
  const held = new Map<string, Held[]>()
  for (const e of graph.edges) {
    if (e.path.length < 2 || lanes.includes(e)) continue
    const shift = result.get(e)
    for (const [run, role] of endsOf(e)) {
      const geo = run && portGeometry(graph, run)
      if (!run || !geo) continue
      const by = (role === 'S' ? shift?.start : shift?.end) ?? 0
      const k = faceOf(run)
      held.set(k, [
        ...(held.get(k) ?? []),
        { ...shapeOf({ edge: e, run, role }), at: geo.centre + by },
      ])
    }
  }
  const faces = new Map<string, FaceEnd[]>()
  // Loops first: a face a loop shares with a straight lane is placed with the
  // loop in view, so the lane's other end follows it, not the reverse (#2100).
  const byLoop = [...lanes].sort(
    (a, b) => Number(b.from === b.to) - Number(a.from === a.to),
  )
  for (const edge of byLoop) {
    for (const [run, role] of endsOf(edge)) {
      if (!run || taken.has(faceOf(run))) continue
      faces.set(faceOf(run), [
        ...(faces.get(faceOf(run)) ?? []),
        { edge, run, role },
      ])
    }
  }
  const placed = new Map<FaceEnd, number>()
  // A straight lane is one run: the face placed first fixes it for both.
  for (const [face, list] of faces) {
    const has = held.get(face) ?? []
    const offs =
      placeFace(graph, list, has, fixed, false) ??
      placeFace(graph, list, has, fixed, true) ??
      list.map(() => 0)
    list.forEach((f, i) => {
      placed.set(f, offs[i]!)
      if (runsOf(f.edge)?.straight) fixed.set(f.edge, offs[i]!)
    })
  }
  // #2645: a dense pair's loop is a hook centred over the top face, as
  // Mermaid draws it (its cells were placed about the grid cell's corner).
  const slantStops = new Map<FaceEnd, number>()
  for (const f of placed.keys()) {
    const geo = portGeometry(graph, f.run)
    if (geo && (isDenseHook(f.edge) || isLeftHook(f.edge))) {
      // The loop's hook: out of the cell ELK's order puts first (the low one
      // with no hints, #3364), back into the other, as close to the centre as
      // the face allows (a 5-wide box has three cells).
      const left = loopStartsLow(graph, f.edge) ? -1 : 1
      const room = Math.floor((geo.hi - geo.lo) / 2)
      // #2913: nested duplicates take the cells two apart round the centre,
      // the inner hook nearest it and each next one outside the last.
      const nest = f.edge.loopNest
      const k = nest ? Math.min(room, 2 * nest.index + 1) : Math.min(2, room)
      const dc = f.run.node.drawingCoord
      if (f.run.node.shape === 'diamond' && dc) {
        // A diamond's hook flanks its vertex, on the two slants beside it (a
        // face of one or two cells has no room for a hook's legs).
        // #2913: nested hooks take the slants further from the vertex, the
        // inner hook the pair nearest it: on a side face the rows its tall
        // slant spans, on a top face the lines further down.
        const back = nest ? nest.count - 1 - nest.index : 0
        const vertical = f.run.axis === 'h'
        const [lo, hi] = slantGlyphs(f.run, !vertical && nest ? nest.index : 0)
        const at =
          (f.role === 'S') === left < 0
            ? lo + (vertical ? back : 0)
            : hi - (vertical ? back : 0)
        placed.set(f, (f.run.axis === 'h' ? dc.y : dc.x) + at - geo.centre)
        slantStops.set(f, slantBlanks(f.run, at))
        continue
      }
      placed.set(
        f,
        Math.round((geo.lo + geo.hi) / 2 - geo.centre) +
          (f.role === 'S' ? left : -left) * k,
      )
    }
  }
  applyOffsets(
    result,
    [...placed.keys()],
    [...placed.values()],
    shiftedRun,
    true,
  )
  // #2913: the legs of a nest stand a stride apart in the gutter beside the
  // node, the inner hook's nearest it (one cell short of the arrowhead's).
  for (const f of placed.keys()) {
    const nest = f.edge.loopNest
    const left = dirEquals(f.edge.startDir, Left)
    // #3363: a lone left hook's leg stands two cells from its node, as
    // mermaid@12.3.0 draws it (a 20 px run), however wide its gutter column.
    const lone = !nest && isLeftHook(f.edge)
    if ((!nest && !lone) || f.role !== 'S') continue
    const at = f.edge.path[1]!
    const width = (left ? graph.columnWidth : graph.rowHeight).get(
      left ? at.x : at.y,
    )!
    const by = nest
      ? width -
        nestInset(graph, f.edge.from) -
        nestStride(graph, f.edge.from) * nest.index -
        Math.floor(width / 2)
      : Math.max(0, width - 3 - Math.floor(width / 2))
    if (by === 0) continue
    const shift = result.get(f.edge)!
    shift.points ??= f.edge.path.map(() => ({ x: 0, y: 0 }))
    for (const i of [1, 2]) shift.points[i]![left ? 'x' : 'y'] += by
  }
  // A diamond hook's start sits on its slant glyph, its arrowhead on the blank
  // cell before it.
  // Hooks are on the top or left face (RL and BT are flipped after drawing), so
  // the glyph is always `blanks` cells in from the low edge.
  for (const [f, blanks] of slantStops) {
    const shift = result.get(f.edge)!
    shift.points ??= f.edge.path.map(() => ({ x: 0, y: 0 }))
    const p = shift.points[f.role === 'S' ? 0 : f.edge.path.length - 1]!
    if (f.run.axis === 'h') p.x += blanks
    else p.y += blanks
  }
  for (const loop of lanes) {
    if (loop.from === loop.to) hugLoop(graph, loop, result)
  }
}

/**
 * The two slant glyphs beside a diamond's vertex on a face, as positions along
 * it: the slant glyphs on the first line in from the face's border that has any.
 */
function slantGlyphs(run: PortRun, skip = 0): [number, number] {
  const d = run.node.drawing!
  const h = run.axis === 'h'
  const len = h ? d.length : d[0]!.length
  let seen = 0
  let last: [number, number] = [0, 0]
  for (let i = 0; i < len; i++) {
    const at = (h ? d[i]! : d.map((c) => c[i]!)).flatMap((c, k) =>
      c === '╱' || c === '╲' || c === '/' || c === '\\' ? [k] : [],
    )
    if (!at.length) continue
    last = [at[0]!, at[at.length - 1]!]
    // #2913: nested hooks of a face take the next line in, each wider than the last.
    if (seen++ === skip) return last
  }
  return last
}

/** Blank cells from a diamond's border in to its slant glyph, on the row (column) `at` of its drawing. */
function slantBlanks(run: PortRun, at: number): number {
  const d = run.node.drawing!
  const h = run.axis === 'h'
  let n = 0
  while ((h ? d[n]?.[at] : d[at]?.[n]) === ' ') n++
  return n
}

/** Cells from a diamond's side border in to the slant glyph on the row `by` off the centre. */
function slantDepth(run: PortRun, by: number): number {
  const drawing = run.node.drawing!
  const centreRow = Math.floor(drawing[0]!.length / 2)
  const step = run.side === 'left' ? 1 : -1
  let x = run.side === 'left' ? 0 : drawing.length - 1
  let n = 0
  while (drawing[x] && drawing[x]![centreRow + by] === ' ') {
    x += step
    n++
  }
  return n
}

/** Writes the placed offsets into the shifts; a zero keeps the routed one unless `skipZero` is false. */
function applyOffsets(
  result: Map<AsciiEdge, PortShift>,
  list: readonly FaceEnd[],
  offs: readonly number[],
  shiftedRun: (run: PortRun) => ShiftedRun,
  skipZero = false,
  /** The ends are on a diamond's slants though no ELK rank orders them. */
  slants = false,
): void {
  list.forEach((f, i) => {
    const by = offs[i]!
    if (by === 0 && skipZero) return
    const shift = result.get(f.edge) ?? { start: 0, end: 0 }
    if (f.role === 'S') {
      shift.start = by
      shift.startRun = shiftedRun(f.run)
    } else {
      shift.end = by
      shift.endRun = shiftedRun(f.run)
    }
    // A stroke on a diamond's side slant starts on the slant, two cells inside
    // the border, not a gap away from it.
    if (
      (f.rank !== undefined || slants) &&
      by !== 0 &&
      f.run.node.shape === 'diamond'
    ) {
      const d = slantDepth(f.run, by)
      if (f.run.axis === 'h' && d > 0) {
        shift.points ??= f.edge.path.map(() => ({ x: 0, y: 0 }))
        const at = f.role === 'S' ? 0 : f.edge.path.length - 1
        shift.points[at]!.x += f.run.side === 'right' ? -d : d
      }
    }
    result.set(f.edge, shift)
  })
}

/** A self-loop `determinePath` drew as a hook over the top face (#2645). */
function isDenseHook(e: AsciiEdge): boolean {
  return (
    e.from === e.to &&
    e.path.length === 4 &&
    dirEquals(e.startDir, Up) &&
    dirEquals(e.endDir, Up)
  )
}

/** A TD self-loop `determinePath` drew as a hook out of the left face (#2888). */
function isLeftHook(e: AsciiEdge): boolean {
  return (
    e.from === e.to &&
    e.path.length === 4 &&
    dirEquals(e.startDir, Left) &&
    dirEquals(e.endDir, Left)
  )
}

/** How an end leaves its face: which way it turns and how far out. */
function shapeOf(f: FaceEnd) {
  return {
    role: f.role,
    heading: f.role === 'S' ? f.run.turn : -f.run.turn,
    // A loop hugs its node: inside any lane it shares the face with.
    // Flow-axis face lanes: the outer lane's port sits farther out.
    depth: f.edge.faceLanePlan
      ? -f.edge.faceLanePlan.slot
      : runExtent(f.edge, f.run) - (f.edge.from === f.edge.to ? 0.5 : 0),
  }
}

/** A cell another edge's end holds on a face. */
type Held = ReturnType<typeof shapeOf> & { at: number }

/**
 * Cells for the lane and loop ends on one face, as offsets from each end's
 * port centre, or undefined when the face is too short. Ends heading one way
 * along the face sit on that side, the deeper (outer) lane farther from where
 * it goes, so the lanes nest instead of crossing or sharing a stem with a lane
 * that parts from it (a closed box). Cells are a stroke spacing apart, and
 * from the cells other edges hold, where the face is wide enough, else one
 * cell; with `share`, ends of one role may also share a cell. Among those the
 * cells nearest the centre win, on each end's own side, clear of other edges'
 * stems the end would run across.
 */
function placeFace(
  graph: AsciiGraph,
  list: FaceEnd[],
  held: Held[],
  fixed: ReadonlyMap<AsciiEdge, number>,
  share: boolean,
): number[] | undefined {
  const run = list[0]!.run
  const geo = portGeometry(graph, run)
  if (!geo) return undefined
  // ELK's own ends may sit on a diamond's slants (`spreadDiamondFaces`).
  const ranked = list.every((f) => f.rank !== undefined)
  const centre = geo.centre
  const info = list.map((f) => {
    const shape = shapeOf(f)
    return {
      ...shape,
      // Ends that turn the same way at the same depth run on together
      // beyond the stem: they are one route (a fan, or duplicate loops).
      // A dense facing pair (#2645) gives every edge a row of its own.
      key:
        f.rank === undefined
          ? `${shape.role}|${shape.heading}|${shape.depth}|${fixed.get(f.edge)}|${denseFacingPair(graph, f.edge) || f.edge.straightExit ? graph.edges.indexOf(f.edge) : ''}`
          : `${graph.edges.indexOf(f.edge)}|${f.role}`,
      rank: f.rank,
      // A straight lane: the #1284 pair side (down-travelling right).
      push: pushOf(f.run, f.role),
      // A flow-axis face lane stays on its outer side of every stem.
      lane: f.edge.faceLanePlan !== undefined,
      at: fixed.get(f.edge),
    }
  })
  type Route = (typeof info)[number]
  const routes = [...new Map(info.map((m) => [m.key, m])).values()]
  routes.sort(
    (a, b) =>
      // ELK's order among ends that head the same way. Ends heading apart keep
      // the grid's nesting (up before straight before down): the other order
      // would cross them.
      (a.rank !== undefined && b.rank !== undefined && a.heading === b.heading
        ? a.rank - b.rank
        : a.heading - b.heading) ||
      (a.heading < 0
        ? a.depth - b.depth
        : a.heading > 0
          ? b.depth - a.depth
          : a.push - b.push),
  )
  const cells: number[] = []
  for (let p = geo.lo; p <= geo.hi; p++) {
    // A diamond's side face has its vertex and the two slants beside it.
    const diamond = run.node.shape === 'diamond' && run.axis === 'h'
    if (ranked && diamond) {
      if (Math.abs(p - centre) > 1) continue
    }
    // #2660: a decision's two branches leave its flow face from the lower
    // slants, as mermaid@12.3.0 draws them, not as two stems under the vertex:
    // the cell is the first one out whose row one in holds a slant glyph.
    if (
      ranked &&
      run.node.shape === 'diamond' &&
      run.axis === 'v' &&
      (run.side === 'bottom' || run.side === 'top') &&
      list.length === 2
    ) {
      const glyph =
        run.node.drawing![p - run.node.drawingCoord!.x]?.[
          geo.border + (run.side === 'top' ? 1 : -1)
        ]
      if (Math.abs(p - centre) >= 2 && glyph && '╲╱\\/'.includes(glyph))
        cells.push(p)
      continue
    }
    // Its entry face's vertex is a cell too (#2913): three ends take it and
    // both slants. The flow face is `spreadDiamondFaces`'s.
    if (
      attachesAt(run, p, geo, ranked) ||
      (ranked &&
        diamond &&
        run.side === 'left' &&
        p === centre &&
        list.length === 3)
    )
      cells.push(p)
  }
  // A fan's entries are one row apart (mermaid's are 5px apart where its exits are 15px), so
  // each leg into the target is longer than the one out of the cluster.
  const fanEntry = list.some(
    (f) => f.role === 'E' && f.edge.clusterFan !== undefined,
  )
  // Two labelled strokes out of a decision land a label apart: mermaid@12.3.0
  // draws their labels on one row of the drops with room between them.
  const labelled =
    graph.config.graphDirection !== 'LR' &&
    list.length === 2 &&
    list.every((f) => f.edge.text.length > 0 && f.edge.from.shape === 'diamond')
  // #3346: the Zs of a same-pair group (`nearZLead`, edge-routing.ts) carry
  // their labels on their own legs, centred on the stroke: the face spaces its
  // ends so that such a label has a blank cell before the next stroke, where
  // the face is wide enough.
  const pairLabel = Math.max(
    0,
    ...list
      .filter((f) =>
        graph.edges.some(
          (o) => o.zLane && o.from === f.edge.from && o.to === f.edge.to,
        ),
      )
      .map((f) => maxLineWidth(f.edge.text)),
  )
  const pairGap = Math.floor(pairLabel / 2) + 2
  for (const gap of share
    ? [0]
    : fanEntry
      ? [1]
      : labelled
        ? [STROKE_SPACING + 1, STROKE_SPACING, 1]
        : list.length === 2 && pairGap > STROKE_SPACING
          ? [pairGap, STROKE_SPACING, 1]
          : [STROKE_SPACING, 1]) {
    // A cell `r` may take: off other edges' cells (one of its role, if
    // sharing), how far from the centre, and the stems it would run across.
    const cost = (r: Route, p: number): number => {
      if (r.at !== undefined && p !== centre + r.at) return Infinity
      // Running on with another edge's end: share its stem (a fan).
      const join = held.find(
        (h) =>
          h.role === r.role && h.heading === r.heading && h.depth === r.depth,
      )
      if (join) return p === join.at ? 0 : Infinity
      let c =
        2 * Math.abs(p - centre) -
        (Math.sign(p - centre) === (r.heading || r.push) ? 1 : 0)
      for (const h of held) {
        if (h.at === p && (gap > 0 || h.role !== r.role)) return Infinity
        if (Math.abs(h.at - p) < gap) return Infinity
        if (h.at === p) c += 4
        else if (Math.sign(h.at - p) === r.heading) {
          if (r.lane) return Infinity
          c += 3
        }
      }
      return c
    }
    // One entry per cell: the cheapest placing so far whose last route is there.
    let best = cells.map((p) => ({
      cost: cost(routes[0]!, p),
      at: [p],
      role: routes[0]!.role,
    }))
    for (const r of routes.slice(1)) {
      best = cells.map((p) => {
        const step = (b: (typeof best)[number]): number => {
          const d = p - b.at[b.at.length - 1]!
          return d >= Math.max(gap, 1)
            ? 0
            : d === 0 && gap === 0 && b.role === r.role
              ? 4
              : Infinity
        }
        const prev = best
          .map((b) => ({ b, c: b.cost + step(b) }))
          .sort((x, y) => x.c - y.c)[0]!
        return {
          cost: prev.c + cost(r, p),
          at: [...prev.b.at, p],
          role: r.role,
        }
      })
    }
    const win = best.sort((a, b) => a.cost - b.cost)[0]
    if (!win || win.cost === Infinity) continue
    const pos = new Map(routes.map((r, i) => [r.key, win.at[i]!]))
    return info.map((m) => pos.get(m.key)! - centre)
  }
  return undefined
}

/**
 * Draw a self-loop a cell closer to its node when its far legs run along
 * another edge's stroke, so it does not read as a branch of that edge
 * (#2025). Kept as routed when that would put a leg against the node, or
 * still run along something.
 */
function hugLoop(
  graph: AsciiGraph,
  loop: AsciiEdge,
  result: Map<AsciiEdge, PortShift>,
): void {
  const node = loop.from
  const dc = node.drawingCoord
  const drawing = node.drawing
  if (!dc || !drawing || loop.path.length < 4) return
  const box = {
    x0: dc.x,
    x1: dc.x + drawing.length - 1,
    y0: dc.y,
    y1: dc.y + (drawing[0]?.length ?? 0) - 1,
  }
  const others = graph.edges
    .filter((e) => e.from !== e.to && e.path.length >= 2)
    .flatMap((e) => segmentsOf(drawnPath(graph, e, result.get(e))))
  const shift = result.get(loop) ?? { start: 0, end: 0 }
  const along = (s: PortShift): boolean =>
    segmentsOf(drawnPath(graph, loop, s).slice(1, -1)).some(([a, b]) =>
      runsAlong(a, b, others),
    )
  if (!along(shift)) return
  const drawn = drawnPath(graph, loop, shift)
  const pull = (v: number, lo: number, hi: number): number =>
    v > hi ? -1 : v < lo ? 1 : 0
  // Keep the shift the loop already has (a nested hook's leg offset, a slant
  // end) and add the pull to it.
  const points = drawn.map((p, i) => {
    const own = shift.points?.[i] ?? { x: 0, y: 0 }
    return i === 0 || i === drawn.length - 1
      ? own
      : {
          x: own.x + pull(p.x, box.x0, box.x1),
          y: own.y + pull(p.y, box.y0, box.y1),
        }
  })
  const hugged: PortShift = { ...shift, points }
  // The arrowhead needs a cell of its own before the last corner.
  const d = drawnPath(graph, loop, hugged)
  const [y, z] = d.slice(-2) as [DrawingCoord, DrawingCoord]
  const tight = Math.abs(y.x - z.x) + Math.abs(y.y - z.y) < 2
  if (tight || along(hugged)) return
  result.set(loop, hugged)
}

/** Where a fan-in edge lands and which row its last leg runs along. */
interface Landing {
  /** Drawn x shift of the stem into the target (and of a straight edge's start). */
  end: number
  start?: number
  /** Extra shift per path point, moving the leg to its own row. */
  points?: DrawingCoord[]
}

type RunEntry = { r: EdgeRuns; s?: string; e?: string }

/**
 * Give unbundled edges into one node from different sources a stroke and an
 * arrowhead each (#1436), the way Mermaid draws them. Such edges used to share
 * a leg along the row above the node and merge into one arrowhead, so none
 * could be followed. A port with two or more of them on its top face is split:
 * stems land a stroke spacing apart, ordered left to right by where each edge
 * comes from so none cross, and bent edges from the same side take a row each,
 * the nearer lane on the upper row. A group is left merged when it would not
 * fit the node's width or the rows between the layers.
 */
function separateFanIns(
  graph: AsciiGraph,
  runs: ReadonlyMap<AsciiEdge, RunEntry>,
  slots: ReadonlyMap<string, Slot>,
  slotEdges: ReadonlyMap<string, number>,
  rolesAt: ReadonlyMap<string, Set<'S' | 'E'>>,
  portOf: (key: string) => string,
  slotOffset: (key: string) => number,
): Map<AsciiEdge, Landing> {
  const groups = new Map<string, AsciiEdge[]>()
  for (const [edge, { r, e }] of runs) {
    if (!e || !r.end || (r.end.axis === 'v' && r.end.side !== 'top')) continue
    const group = groups.get(e) ?? []
    group.push(edge)
    groups.set(e, group)
  }
  const out = new Map<AsciiEdge, Landing>()
  for (const [key, group] of groups) {
    const port = portOf(key)
    if (group.length < 2) continue
    if ([...slots].some(([k, m]) => m.fixed && portOf(k) === port)) continue
    if (new Set(group.map((g) => g.from)).size < 2) continue
    // Side faces (LR/RL) spread when an edge is labelled (two labels on one
    // stroke read as one edge, #3258) or every edge is bent into the face with
    // no port of its own: mermaid ends each on a cell of its own (#3274). A
    // straight edge among them, or a bypass that holds its own ports
    // (#2043), keeps the placing it has: neither's order is derived here.
    if (
      runs.get(group[0]!)!.r.end!.axis === 'h' &&
      !group.some((g) => g.text.length > 0) &&
      (group.some((g) => g.ownPorts || g.faceLane) ||
        // #3291: a straight edge among bent ones is spread with them; beside a
        // bypass (a same-row source that is not straight) the group keeps its
        // one trunk, since the bypass runs under the row (#2043, #2044).
        (group.some((g) => runs.get(g)!.r.straight) &&
          group.some(
            (g) =>
              !runs.get(g)!.r.straight &&
              g.from.gridCoord?.y === g.to.gridCoord?.y,
          )))
    )
      continue
    // A port that also sends an edge up (#2100): the cells those ends hold
    // stay where `offsets` put them, and the fan-in lands beyond them.
    const held =
      rolesAt.get(port)!.size > 1
        ? [...slots.keys()].filter((k) => portOf(k) === port).map(slotOffset)
        : undefined
    const crowded = held && { held, own: slotOffset(key) }
    landFanIn(graph, runs, slotEdges, rolesAt, portOf, group, out, crowded)
  }
  return out
}

function landFanIn(
  graph: AsciiGraph,
  runs: ReadonlyMap<AsciiEdge, RunEntry>,
  slotEdges: ReadonlyMap<string, number>,
  rolesAt: ReadonlyMap<string, Set<'S' | 'E'>>,
  portOf: (key: string) => string,
  group: AsciiEdge[],
  out: Map<AsciiEdge, Landing>,
  crowded?: { held: number[]; own: number },
): void {
  // A top face takes its strokes along x and its legs along rows; a side face
  // (LR/RL) takes them along y and its legs along columns (#3258).
  const h = runs.get(group[0]!)!.r.end!.axis === 'h'
  const across = (c: { x: number; y: number }): number => (h ? c.y : c.x)
  const depth = (c: { x: number; y: number }): number => (h ? c.x : c.y)
  // Which side each edge comes from, and how far its lane is from the port.
  const info = group.map((edge) => {
    const { r } = runs.get(edge)!
    const end = r.end!
    const p = edge.path
    const before = p[end.from - 1]
    const lane = p[end.from - 2]
    const bent = !r.straight && before !== undefined
    const from = bent ? sign(across(before) - across(end.cell)) : 0
    return {
      edge,
      r,
      end,
      bent,
      from,
      dist: bent ? Math.abs(across(before) - across(end.cell)) : 0,
      lane,
    }
  })
  for (const m of info) {
    if (!m.bent) continue
    const k = m.edge.path[m.end.from]!
    const l = m.edge.path[m.end.from - 1]!
    // Only a plain lane, leg and stem can move: a lane across the face into
    // a leg along it into the stem.
    if (
      depth(l) !== depth(k) ||
      m.from === 0 ||
      m.lane === undefined ||
      across(m.lane) !== across(l)
    )
      return
  }
  const order = [
    ...info.filter((m) => m.from < 0).sort((a, b) => b.dist - a.dist),
    ...info.filter((m) => m.from === 0),
    ...info.filter((m) => m.from > 0).sort((a, b) => a.dist - b.dist),
  ]
  const geo = portGeometry(graph, order[0]!.end)
  // A straight edge moves with both its ends, so its source port must be
  // used by it alone.
  const startOk = (m: (typeof order)[number], o: number): boolean => {
    const key = runs.get(m.edge)!.s!
    const st = m.r.start!
    const g = portGeometry(graph, st)
    return (
      g !== undefined &&
      slotEdges.get(key) === 1 &&
      rolesAt.get(portOf(key))!.size === 1 &&
      attachesAt(st, g.centre + o, g)
    )
  }
  const n = order.length
  const spacings: number[][] = [
    order.map((_, i) => STROKE_SPACING * (i - (n - 1) / 2)),
  ]
  const at = order.findIndex((m) => !m.bent)
  if (at >= 0) spacings.push(order.map((_, i) => STROKE_SPACING * (i - at)))
  if (crowded) {
    // The port's other ends keep their cells (and a straight edge its tied
    // one); each bent edge takes the next cell beyond them on its own side.
    const { held, own } = crowded
    spacings.length = 0
    spacings.push(
      order.map((m) => {
        if (!m.bent) return own
        const rank = order.filter(
          (o) => o.bent && o.from === m.from && o.dist <= m.dist,
        ).length
        return m.from > 0
          ? Math.max(...held) + STROKE_SPACING * rank
          : Math.min(...held) - STROKE_SPACING * rank
      }),
    )
  }
  const offs =
    geo &&
    spacings.find((os) =>
      order.every(
        (m, i) =>
          Number.isInteger(os[i]) &&
          attachesAt(m.end, geo.centre + os[i]!, geo) &&
          (m.bent || os[i] === 0 || crowded || startOk(m, os[i]!)),
      ),
    )
  if (!offs) return

  // Rows: bent edges from one side take a row each, stacked up from the one
  // just above the arrowheads, the nearer lane highest. Sitting low keeps the
  // legs clear of the sources' own legs in the gap above.
  const first = order[0]!.end
  const nodeAt = first.node.drawingCoord!
  // Legs sit between the lanes and the face: before it on a top or left face,
  // after it on a right one.
  const dir = first.side === 'right' ? 1 : -1
  const borderY = h
    ? nodeAt.x + (dir > 0 ? first.node.drawing!.length - 1 : 0)
    : nodeAt.y
  const dys = new Map<AsciiEdge, number>()
  for (const side of [-1, 1]) {
    const mine = order.filter((m) => m.bent && m.from === side)
    mine.sort((a, b) => a.dist - b.dist)
    for (const [i, m] of mine.entries()) {
      const row =
        borderY +
        dir * (STROKE_SPACING + STROKE_SPACING * (mine.length - 1 - i))
      const was = depth(gridToDrawingCoord(graph, m.edge.path[m.end.from]!))
      const dy = row - was
      const top = depth(gridToDrawingCoord(graph, m.lane!))
      // Stay out of a frame the leg was not already inside.
      const inFrame = (y: number): boolean =>
        graph.subgraphs.some((sg) =>
          h ? y > sg.minX && y < sg.maxX : y > sg.minY && y < sg.maxY,
        )
      // A side-face leg must not sit on a frame's wall column either: it would
      // read as part of the wall.
      const onWall = (x: number): boolean =>
        h && graph.subgraphs.some((sg) => x === sg.minX || x === sg.maxX)
      if (
        -dir * (row - top) < STROKE_SPACING ||
        (inFrame(row) && !inFrame(was)) ||
        (onWall(row) && !onWall(was))
      )
        return
      // Moving a leg stretches its lane along its own row (or column, into a
      // top face): leave the group merged when that stretch would cross a node
      // (#3258, #3344).
      const laneAt = across(gridToDrawingCoord(graph, m.lane!))
      const [d0, d1] = was < row ? [was, row] : [row, was]
      const crosses = graph.nodes.some((n) => {
        const at = n.drawingCoord
        const d = n.drawing
        if (!at || !d || n === m.end.node) return false
        const size = { x: d.length, y: d[0]!.length }
        return (
          laneAt >= across(at) &&
          laneAt < across(at) + across(size) &&
          d1 >= depth(at) &&
          d0 < depth(at) + depth(size)
        )
      })
      // Not a flow-face fan-out's Z: `raiseFlowFanBars` puts its bar back
      // beside the source afterwards, so the stretch is never drawn (#1436).
      const raised =
        !h &&
        m.edge.path.length === 4 &&
        leavesFlowFace(graph, m.edge, graph.config.graphDirection)
      if (crosses && !raised) return
      dys.set(m.edge, dy)
    }
  }
  order.forEach((m, i) => {
    const o = offs[i]!
    const dy = dys.get(m.edge)
    if (dy === undefined) {
      out.set(m.edge, { end: o, start: o })
      return
    }
    const points = m.edge.path.map(() => ({ x: 0, y: 0 }))
    points[m.end.from - 1]![h ? 'x' : 'y'] = dy
    points[m.end.from]![h ? 'x' : 'y'] = dy
    out.set(m.edge, { end: o, points })
  })
}

/**
 * Draw parallel edges (same ordered pair, unlabeled, each a straight run
 * between the same two ports, used by nothing else) side by side on the two
 * faces, one stroke spacing apart and centred on the port (#1394). A group
 * whose strokes would not all land on a plain border stays on one position.
 */
function spreadParallelEdges(
  runs: ReadonlyMap<AsciiEdge, { r: EdgeRuns; s?: string; e?: string }>,
  rolesAt: ReadonlyMap<string, Set<'S' | 'E'>>,
  portOf: (key: string) => string,
  slotEdges: ReadonlyMap<string, number>,
): Map<AsciiEdge, number> {
  // One group per pair of ports, either way round: a plain reciprocal edge
  // takes a stroke among a duplicate pair's (`reciprocalStrokes`).
  const groups = new Map<string, AsciiEdge[]>()
  for (const [edge, { r, s, e }] of runs) {
    if (!r.straight || !s || !e) continue
    const key = [portOf(s), portOf(e)].sort().join('>')
    const group = groups.get(key) ?? []
    group.push(edge)
    groups.set(key, group)
  }
  const out = new Map<AsciiEdge, number>()
  for (const group of groups.values()) {
    const first = runs.get(group[0]!)!
    // Another edge on either port. A mixed group (a duplicate pair with its
    // reciprocal) holds both roles at its ports itself.
    const shared = [first.s!, first.e!].some((k) => {
      const port = portOf(k)
      if (!mixed(group)) return rolesAt.get(port)!.size > 1
      return (
        [...slotEdges].reduce(
          (n, [key, c]) => n + (portOf(key) === port ? c : 0),
          0,
        ) > group.length
      )
    })
    // A plain reciprocal pair alone keeps its own routing: the strokes of a
    // mixed group are spread only with a duplicate in one direction.
    const duplicated = group.some(
      (e) => group.filter((o) => o.from === e.from).length > 1,
    )
    if (
      group.length < 2 ||
      shared ||
      (mixed(group) && (!duplicated || first.r.start?.axis !== 'v'))
    )
      continue
    const offsetOf = (i: number): number =>
      STROKE_SPACING * i - STROKE_SPACING * ((group.length - 1) / 2)
    // `spreadsOnFaces` (edge-routing.ts) already checked the faces are wide
    // enough, and every node shape keeps a plain border across its width.
    group.forEach((edge, i) => out.set(edge, offsetOf(i)))
  }
  return out
}

/** Whether a group runs both ways between its nodes. */
const mixed = (group: readonly AsciiEdge[]): boolean =>
  group.some((e) => e.from !== group[0]!.from)

/**
 * Give labeled edges that reach one port from opposite sides a stroke each.
 * One arriving from the left and one from the right of a vertical run meet in
 * the port's column and read as one edge with one label (#1399): each moves a
 * cell toward the side it comes from, so neither crosses the other. Unlabeled
 * edges keep sharing one trunk.
 */
function splitLabeledArrivals(
  runs: ReadonlyMap<AsciiEdge, { r: EdgeRuns; s?: string; e?: string }>,
): Map<AsciiEdge, number> {
  const byPort = new Map<string, { edge: AsciiEdge; run: PortRun }[]>()
  for (const [edge, { r, e }] of runs) {
    if (!e || r.end?.axis !== 'v' || r.straight) continue
    const group = byPort.get(e) ?? []
    group.push({ edge, run: r.end })
    byPort.set(e, group)
  }
  const out = new Map<AsciiEdge, number>()
  for (const group of byPort.values()) {
    const labeled = (turn: number): boolean =>
      group.some((m) => m.run.turn === turn && m.edge.text.length > 0)
    if (!labeled(-1) || !labeled(1)) continue
    for (const m of group) out.set(m.edge, -m.run.turn)
  }
  return out
}

/** Per-point drawn shift for `edge`'s path, or undefined when unshifted. */
export function edgePointShifts(
  graph: AsciiGraph,
  edge: AsciiEdge,
): DrawingCoord[] | undefined {
  const shift = portShifts(graph).get(edge)
  if (shift) return pointShifts(edge, shift)
  return edge.from.drawOffset || edge.to.drawOffset
    ? pointShifts(edge, { start: 0, end: 0 })
    : undefined
}

/**
 * The points of `edge`'s path that lie in the column of its end at a node drawn
 * off its grid cell (`AsciiNode.drawOffset`, #3372), each with that offset: a
 * run along the flow moves whole, a run across it gets longer or shorter. A
 * self-loop moves whole with its node. A fan's own entries are drawn at its
 * ports and stay. A point in the column of both ends moves with the source.
 */
function nodeOffsets(edge: AsciiEdge): Map<number, number> {
  const out = new Map<number, number>()
  const last = edge.path.length - 1
  for (const [node, end, step] of [
    [edge.from, 0, 1],
    [edge.to, last, -1],
  ] as const) {
    const by = node.drawOffset
    if (!by || (edge.clusterFan?.stair && edge.clusterFan.target === node))
      continue
    for (
      let i = end;
      i >= 0 &&
      i <= last &&
      (edge.from === edge.to || edge.path[i]!.x === edge.path[end]!.x);
      i += step
    )
      if (!out.has(i)) out.set(i, by)
  }
  return out
}

function pointShifts(edge: AsciiEdge, shift: PortShift): DrawingCoord[] {
  const shifts: DrawingCoord[] = edge.path.map(() => ({ x: 0, y: 0 }))
  for (const [run, by] of [
    [shift.startRun, shift.start],
    [shift.endRun, shift.end],
  ] as const) {
    if (!run) continue
    for (let i = run.from; i <= run.to; i++) {
      if (run.axis === 'v') shifts[i]!.x = by
      else shifts[i]!.y = by
    }
  }
  shift.points?.forEach((pt, i) => {
    shifts[i]!.x += pt.x
    shifts[i]!.y += pt.y
  })
  // After the runs, which set a point's shift outright: a stroke shifted to its
  // own port still moves with its node (#3372).
  for (const [i, by] of nodeOffsets(edge)) shifts[i]!.x += by
  return shifts
}

/** `edge`'s label line in drawing space, following any port shift. */
export function labelLineToDrawing(
  graph: AsciiGraph,
  edge: AsciiEdge,
): DrawingCoord[] {
  const base = lineToDrawing(graph, edge.labelLine)
  const shift = portShifts(graph).get(edge) ?? { start: 0, end: 0 }
  // A label follows its stroke where the node at its end is drawn off its cell (#3372).
  const moved = nodeOffsets(edge)
  const path = edge.path
  return base.map((dc, i) => {
    const g = edge.labelLine[i]!
    // A corner can lie on two runs at once (a vertical start run and a
    // horizontal end run meet at the bend), each shifting a different axis,
    // so every matching run applies. Stopping at the first left a label on
    // the unshifted row of its own stroke (#attribution).
    // At most one shift per axis: a straight edge's start and end runs are
    // one run, and applying its offset twice would double it.
    let x = dc.x
    let y = dc.y
    let shiftedX = false
    let shiftedY = false
    // #3269: the two corners of a same-cell Z share a grid cell and lie on
    // different runs, so its points are told apart by their place in the path.
    const at = edge.cellZ ? path.indexOf(g) : -1
    for (const [run, by] of [
      [shift.startRun, shift.start],
      [shift.endRun, shift.end],
    ] as const) {
      if (!run) continue
      if (at >= 0 && (at < run.from || at > run.to)) continue
      const a = path[run.from]!
      const b = path[run.to]!
      if (run.axis === 'v') {
        if (
          !shiftedX &&
          g.x === run.line &&
          g.y >= Math.min(a.y, b.y) &&
          g.y <= Math.max(a.y, b.y)
        ) {
          x += by
          shiftedX = true
        }
      } else if (
        !shiftedY &&
        g.y === run.line &&
        g.x >= Math.min(a.x, b.x) &&
        g.x <= Math.max(a.x, b.x)
      ) {
        y += by
        shiftedY = true
      }
    }
    // The path's own point where the line is one (two points of a fan's jog
    // share a grid cell and differ in their shift, #3310), else by position.
    const own = path.indexOf(g)
    const j = own >= 0 ? own : path.findIndex((q) => q.x === g.x && q.y === g.y)
    const extra = j >= 0 ? shift.points?.[j] : undefined
    return {
      x: x + (extra?.x ?? 0) + (moved.get(j) ?? 0),
      y: y + (extra?.y ?? 0),
    }
  })
}

/** Identity of the current `withPortShifts` scope's caches, or undefined outside one (#1490). */
export function pathScope(graph: AsciiGraph): object | undefined {
  return scopedPaths.get(graph)
}

/** `edge`'s whole path in drawing space, following any port shift. */
export function pathToDrawing(
  graph: AsciiGraph,
  edge: AsciiEdge,
): DrawingCoord[] {
  const cache = scopedPaths.get(graph)
  const hit = cache?.get(edge)
  if (hit) return hit
  const out = drawnPath(graph, edge, portShifts(graph).get(edge))
  cache?.set(edge, out)
  return out
}

function drawnPath(
  graph: AsciiGraph,
  edge: AsciiEdge,
  shift: PortShift | undefined,
): DrawingCoord[] {
  const lane = flowLanePolyline(graph, edge)
  if (lane) return lane
  const base = lineToDrawing(graph, edge.path)
  if (!shift && !edge.from.drawOffset && !edge.to.drawOffset) return base
  const shifts = pointShifts(edge, shift ?? { start: 0, end: 0 })
  return base.map((dc, i) => ({
    x: dc.x + shifts[i]!.x,
    y: dc.y + shifts[i]!.y,
  }))
}

/** The gap rows (columns for LR) whose size the jog rows of #2888 need widened, by grid line. */
export function jogGapSizes(graph: AsciiGraph): Map<number, number> {
  const out = new Map<number, number>()
  for (const shift of portShifts(graph).values()) {
    if (shift.jogGap) {
      out.set(
        shift.jogGap.line,
        Math.max(out.get(shift.jogGap.line) ?? 0, shift.jogGap.size),
      )
    }
  }
  return out
}
