// ============================================================================
// ASCII renderer — direction system and edge path determination
//
// Ported from AlexanderGrooff/mermaid-ascii cmd/direction.go + cmd/mapping_edge.go.
// Handles direction constants, edge attachment point selection,
// and dual-path comparison for optimal edge routing.
// ============================================================================

import { buildClusterFanRoute } from './cluster-fans.ts'
import type {
  GridCoord,
  Direction,
  AsciiEdge,
  AsciiGraph,
  AsciiNode,
  ClusterExitPlan,
} from './types.ts'
import {
  Up,
  Down,
  Left,
  Right,
  UpperRight,
  UpperLeft,
  LowerRight,
  LowerLeft,
  Middle,
  gridCoordDirection,
  dirEquals,
  gridKey,
  requireCardinalDirection,
  exitGutter,
} from './types.ts'
import type { AsciiFace } from './layout-hints.ts'
import { routeEdge, mergePath } from './pathfinder.ts'
import {
  canBundle,
  crowdedTopFaceEnds,
  isStrokeFanIn,
} from './edge-bundling.ts'
import {
  getNodeSubgraph,
  gridToDrawingCoord,
  requireGridCoord,
  getEffectiveDirection,
} from './grid.ts'
import { maxLineWidth, splitLines } from './multiline-utils.ts'
import { displayWidth } from './display-width.ts'
import {
  buildClusterExitRoute,
  buildClusterEntryRoute,
  clusterFaceCapacity,
  clusterFlowGroup,
  clusterGridBox,
  clusterLaneSideRoute,
  type ClusterExitRoute,
} from './cluster-boundary.ts'
import {
  isFree,
  isOccupied,
  pathCells,
  runsAlong,
  segmentsOf,
  type Grid,
} from './grid-occupancy.ts'

// Re-exported for existing consumers (draw-arrows.ts, draw-lines.ts,
// draw-bundles.ts, shapes/*.ts) that import dirEquals from this module —
// the implementation itself lives in types.ts now, alongside the other
// coordinate-equality helpers (gridCoordEquals, drawingCoordEquals).
export { dirEquals }

// ============================================================================
// Direction utilities
// ============================================================================

export function getOpposite(d: Direction): Direction {
  if (d === Up) return Down
  if (d === Down) return Up
  if (d === Left) return Right
  if (d === Right) return Left
  if (d === UpperRight) return LowerLeft
  if (d === UpperLeft) return LowerRight
  if (d === LowerRight) return UpperLeft
  if (d === LowerLeft) return UpperRight
  return Middle
}

/**
 * Determine 8-way direction from one coordinate to another.
 * Uses the coordinate difference to pick one of 8 cardinal/ordinal directions.
 */
export function determineDirection(
  from: { x: number; y: number },
  to: { x: number; y: number },
): Direction {
  if (from.x === to.x) {
    return from.y < to.y ? Down : Up
  } else if (from.y === to.y) {
    return from.x < to.x ? Right : Left
  } else if (from.x < to.x) {
    return from.y < to.y ? LowerRight : UpperRight
  } else {
    return from.y < to.y ? LowerLeft : UpperLeft
  }
}

// ============================================================================
// Start/end direction selection for edges
// ============================================================================

/** Self-reference routing (node points to itself). */
function selfReferenceDirection(
  graphDirection: string,
): [Direction, Direction, Direction, Direction] {
  if (graphDirection === 'LR') return [Right, Down, Down, Right]
  return [Down, Right, Right, Down]
}

/**
 * Determine preferred and alternative start/end directions for an edge.
 * Returns [preferredStart, preferredEnd, alternativeStart, alternativeEnd].
 *
 * The edge routing tries both pairs and picks the shorter path.
 * Direction selection depends on relative node positions and graph direction (LR vs TD).
 */
export function determineStartAndEndDir(
  edge: AsciiEdge,
  graphDirection: string,
): [Direction, Direction, Direction, Direction] {
  if (edge.from === edge.to) return selfReferenceDirection(graphDirection)

  const d = determineDirection(
    requireGridCoord(edge.from),
    requireGridCoord(edge.to),
  )

  // A bypass triangle's edges leave and enter the flow-axis faces, as in
  // mermaid (#2731, #2739), a diagonal one included.
  if (edge.ownPorts && !dirEquals(d, Middle)) {
    return graphDirection === 'LR'
      ? [Right, Left, Right, Left]
      : [Down, Up, Down, Up]
  }

  let preferredDir: Direction
  let preferredOppositeDir: Direction
  let alternativeDir: Direction
  let alternativeOppositeDir: Direction

  const isBackwards =
    graphDirection === 'LR'
      ? dirEquals(d, Left) || dirEquals(d, UpperLeft) || dirEquals(d, LowerLeft)
      : dirEquals(d, Up) || dirEquals(d, UpperLeft) || dirEquals(d, UpperRight)

  if (
    graphDirection === 'LR' &&
    (edge.to.fanInCentered || edge.sideFaces || edge.from.fanOutCentered) &&
    (dirEquals(d, LowerRight) || dirEquals(d, UpperRight))
  ) {
    // A fan-in child centered between its parents (grid.ts `fanInCenter`):
    // every parent leaves through its right face and enters the child's left
    // face, so the paths meet in the gap column and share one arrowhead. The
    // vertical offset here is half the parents' spread, not a reason to exit
    // through a bottom/top face, which would grow the box and run a trunk
    // under the parents' centers.
    preferredDir = Right
    preferredOppositeDir = Left
    alternativeDir = Right
    alternativeOppositeDir = Left
  } else if (
    graphDirection === 'LR' &&
    dirEquals(d, UpperLeft) &&
    edge.to.fanOutCentered
  ) {
    // Back edge into a decision that fans out right: it re-enters the right
    // face, beside the branches, as mermaid draws it, not the bottom vertex.
    preferredDir = Left
    preferredOppositeDir = Right
    alternativeDir = Left
    alternativeOppositeDir = Right
  } else if (dirEquals(d, LowerRight)) {
    if (graphDirection === 'LR') {
      preferredDir = Down
      preferredOppositeDir = Left
      alternativeDir = Right
      alternativeOppositeDir = Up
    } else {
      preferredDir = Right
      preferredOppositeDir = Up
      alternativeDir = Down
      alternativeOppositeDir = Left
    }
  } else if (dirEquals(d, UpperRight)) {
    if (graphDirection === 'LR') {
      preferredDir = Up
      preferredOppositeDir = Left
      alternativeDir = Right
      alternativeOppositeDir = Down
    } else {
      preferredDir = Right
      preferredOppositeDir = Down
      alternativeDir = Up
      alternativeOppositeDir = Left
    }
  } else if (dirEquals(d, LowerLeft)) {
    if (graphDirection === 'LR') {
      preferredDir = Down
      preferredOppositeDir = Down
      alternativeDir = Left
      alternativeOppositeDir = Up
    } else {
      preferredDir = Left
      preferredOppositeDir = Up
      alternativeDir = Down
      alternativeOppositeDir = Right
    }
  } else if (dirEquals(d, UpperLeft)) {
    if (graphDirection === 'LR') {
      preferredDir = Down
      preferredOppositeDir = Down
      alternativeDir = Left
      alternativeOppositeDir = Down
    } else {
      preferredDir = Right
      preferredOppositeDir = Right
      alternativeDir = Up
      alternativeOppositeDir = Right
    }
  } else if (isBackwards) {
    if (graphDirection === 'LR' && dirEquals(d, Left)) {
      preferredDir = Down
      preferredOppositeDir = Down
      alternativeDir = Left
      alternativeOppositeDir = Right
    } else if (graphDirection === 'TD' && dirEquals(d, Up)) {
      preferredDir = Right
      preferredOppositeDir = Right
      alternativeDir = Up
      alternativeOppositeDir = Down
    } else {
      preferredDir = d
      preferredOppositeDir = getOpposite(d)
      alternativeDir = d
      alternativeOppositeDir = getOpposite(d)
    }
  } else {
    // Default: go in the natural direction
    preferredDir = d
    preferredOppositeDir = getOpposite(d)
    alternativeDir = d
    alternativeOppositeDir = getOpposite(d)
  }

  return [
    preferredDir,
    preferredOppositeDir,
    alternativeDir,
    alternativeOppositeDir,
  ]
}

// ============================================================================
// Parallel edge (multi-edge) lane assignment
// ============================================================================

/**
 * Grid rows (for a horizontal departure) or columns (for a vertical
 * departure) between successive parallel-edge lanes. See
 * `buildParallelLanePath` below.
 */
const PARALLEL_LANE_STEP = 2

/**
 * Bound on how far `buildParallelLanePath` will push a lane outward
 * (1 grid unit per attempt) to escape a cell occupied by some *other*
 * node's reserved block. Generous enough for any realistic diagram (a
 * stack of many dozens of sibling rows/columns), while still bounding the
 * search — see that function's doc for why an unbounded search isn't safe
 * to assume will terminate quickly on a pathological graph.
 */
const MAX_LANE_OFFSET_SEARCH = 200

/** Whether `cell` falls inside `node`'s own reserved 3x3 block. */
export function isCellInNodeBlock(node: AsciiNode, cell: GridCoord): boolean {
  const gc = node.gridCoord
  if (!gc) return false
  return (
    cell.x >= gc.x && cell.x <= gc.x + 2 && cell.y >= gc.y && cell.y <= gc.y + 2
  )
}

/**
 * Every cell in `cells` strictly between its own first and last entry is
 * free of any node's reserved block — except a block listed in `ownNodes`,
 * which is allowed. The first/last cells are excluded outright, because
 * callers use this on lines/paths whose two endpoints are expected to
 * touch a node border (where an edge departs/arrives) or an already-
 * validated waypoint; only cells genuinely *passed through* matter here.
 *
 * Two callers, two different `ownNodes`:
 *  - `determineLabelLine` calls this with no exemptions at all: label text
 *    drawn across *any* node's border — including the edge's own source or
 *    target — corrupts that node's box-drawing characters (see #329's
 *    "Second┬Arrow" regression), so nothing is exempt there.
 *  - `buildParallelLanePath` calls this with `[edge.from, edge.to]`
 *    exempted: an edge's line is *expected* to graze its own node's other
 *    border cells on the way to its actual attachment point — that's
 *    exactly how the ├/┤/┬/┴ box connector glyphs get chosen elsewhere in
 *    this renderer (see edge-cell-styles.ts's module doc for the same
 *    "an edge's own node border is a legitimate shared cell" reasoning).
 *    Only a *different*, unrelated node's block is a genuine collision
 *    there.
 */
export function interiorCellsClearOfNodes(
  graph: AsciiGraph,
  cells: readonly GridCoord[],
  ownNodes: readonly AsciiNode[] = [],
  grid: Grid = graph.grid,
): boolean {
  for (let i = 1; i < cells.length - 1; i++) {
    const cell = cells[i]!
    if (!isOccupied(grid, cell)) continue
    // Only the block's outer ring is grazed; its centre cell carries the
    // node's text, so a stroke through it blanks the node (#3256).
    if (
      ownNodes.some(
        (n) =>
          isCellInNodeBlock(n, cell) &&
          !(cell.x === n.gridCoord!.x + 1 && cell.y === n.gridCoord!.y + 1),
      )
    )
      continue
    return false
  }
  return true
}

/**
 * Whether `edge`'s two nodes are laid out side by side on the same grid
 * row — the layout in which every edge between them, in either direction,
 * routes through one *horizontal* channel and so shares one label row.
 *
 * This is the discriminator for whether a reverse-direction sibling needs a
 * lane of its own; see `parallelGroupKey` below for why.
 *
 * Deliberately symmetric in `from`/`to` (it only compares the two grid
 * coordinates), so an edge and its reciprocal partner always agree on the
 * answer and therefore on their group key. A node with no grid coordinate
 * yet answers `false`, which just leaves that edge on the conservative
 * ordered-pair grouping.
 */
function sharesHorizontalChannel(edge: AsciiEdge): boolean {
  const from = edge.from.gridCoord
  const to = edge.to.gridCoord
  if (!from || !to) return false
  return from.y === to.y && from.x !== to.x
}

/**
 * Grouping key for `assignParallelEdgeLanes` below: two edges get separate
 * lanes exactly when this returns the same key for both.
 *
 * The base case is the *ordered* pair (`A -->|One| B` twice, #329) — two
 * edges in the same direction always compute the identical center path,
 * whatever the layout.
 *
 * A *reverse*-direction sibling (`B --> A` alongside `A --> B`, #629) is a
 * different edge with its own natural route, so it collides in one specific
 * layout: when the two nodes sit side by side on the same grid row, both
 * edges route through the same horizontal channel, which puts both labels
 * on the same row and lets one edge's line overwrite the other's arrowhead.
 * That is the case this key folds together, by ordering the two node names.
 *
 * When the pair is stacked vertically instead, `drawTextOnLine`
 * (draw-arrows.ts) already de-collides the two labels by pulling each into
 * its own half of the shared vertical segment — a mechanism built for
 * exactly this shape (#530) that only applies to a vertical segment.
 * Grouping those two edges would route one of them through a lane and take
 * that mechanism out of play, so they stay in separate ordered groups.
 *
 * `JSON.stringify` over the name pair rather than a delimiter-joined
 * string: a node name may itself contain the delimiter, and `["A B", "C"]`
 * must not collide with `["A", "B C"]`.
 */
function parallelGroupKey(edge: AsciiEdge): string {
  const from = edge.from.name
  const to = edge.to.name
  if (sharesHorizontalChannel(edge) && to < from) {
    return JSON.stringify([to, from])
  }
  return JSON.stringify([from, to])
}

/**
 * #1716: three or more side-by-side strokes sit a spacing (2) apart, so a label
 * on its own stroke fits between its neighbours only up to 3 cells; only the
 * last (rightmost / bottom-most) label can move beside its stroke into free
 * space. A group with a wider label elsewhere keeps the side lanes.
 */
function labelsFitBesideStrokes(group: readonly AsciiEdge[]): boolean {
  if (group.length < 3) return true
  return group.every(
    (e, i) =>
      i === group.length - 1 ||
      splitLines(e.text).every((line) => displayWidth(line) <= 3),
  )
}

/**
 * Shapes whose side face takes an end on every interior row (`attachesAt`,
 * port-offsets.ts): a plain vertical border, or a parallelogram's slant, which
 * it accepts too. A circle, a decision, a hexagon or a trapezoid has side
 * glyphs that reject one.
 */
const PLAIN_SIDE_SHAPES: ReadonlySet<string> = new Set([
  'rectangle',
  'rounded',
  'stadium',
  'subroutine',
  'cylinder',
  'parallelogram',
  'parallelogram-alt',
  'document',
  'stacked-process',
])

/**
 * Unlabelled edges into `node` from different sources in earlier columns, none
 * on the node's own row, so every one bends into its flow-side face (#3293):
 * how many (`strokes`), and the most that come from one side (`legs`, each a
 * column of the gap before the node). Zero without three of them, with a layout
 * provider (its hints size the face), when a labelled or straight edge joins
 * them (those keep the placing `separateFanIns`, port-offsets.ts, gives them),
 * for a target whose side is not a plain border, or when a source sits in
 * another frame than the target: none of those is spread, so growing the face
 * would only stretch the node.
 */
export function bentSideFanIns(
  graph: AsciiGraph,
  node: AsciiNode,
): { strokes: number; legs: number } {
  const none = { strokes: 0, legs: 0 }
  if (
    graph.config.graphDirection !== 'LR' ||
    graph.edgeHints ||
    !PLAIN_SIDE_SHAPES.has(node.shape)
  )
    return none
  const at = requireGridCoord(node)
  const frame = getNodeSubgraph(graph, node)
  const sources = new Set<AsciiNode>()
  const columns = new Set<number>()
  let above = 0
  let straight = 0
  for (const e of graph.edges) {
    if (e.to !== node || e.from === node) continue
    const from = requireGridCoord(e.from)
    if (from.x >= at.x) continue
    if (
      e.text.length > 0 ||
      e.clusterSource ||
      e.clusterTarget ||
      sources.has(e.from) ||
      // A leg that crosses a frame wall is not moved (`landFanIn`).
      getNodeSubgraph(graph, e.from) !== frame
    )
      return none
    // A source on the node's own row is the one straight stroke between the
    // bent ones (#3291). One with a node between them is a bypass, which runs
    // under the row (#2043, #2044) and is not spread.
    if (
      from.y === at.y &&
      (straight > 0 ||
        graph.nodes.some((n) => {
          const c = requireGridCoord(n)
          return c.y === at.y && c.x > from.x && c.x < at.x
        }))
    )
      return none
    sources.add(e.from)
    columns.add(from.x)
    if (from.y < at.y) above++
    else if (from.y === at.y) straight++
  }
  const strokes = sources.size
  // With a straight stroke the bent ones are spread only when each has a leg
  // in the gap before the node, which a source in a nearer column has not (it
  // comes in by an elbow `landFanIn` leaves alone): then the face keeps its
  // size instead of growing for strokes that stay on one trunk.
  return strokes < 3 || (straight > 0 && columns.size > 1)
    ? none
    : { strokes, legs: Math.max(above, strokes - above - straight) }
}

/** A group of 3+ parallel edges `spreadsOnFaces` can draw side by side. */
export interface SpreadCandidate {
  vertical: boolean
  strokes: number
  /** Label lines across the group (rows the gap must hold when vertical). */
  rows: number
  /** The node holding this entry is below its partner. */
  below: boolean
}

/**
 * Per node, the groups of 3+ parallel edges to a node in the same grid column
 * or row that `spreadsOnFaces` can draw side by side, once `setColumnWidth`
 * (grid.ts) makes room for them (#1716). One pass over the edges, so layout
 * stays linear; every node needs its grid coordinate.
 */
export function spreadCandidates(
  graph: AsciiGraph,
): Map<AsciiNode, SpreadCandidate[]> {
  const byPair = new Map<AsciiNode, Map<AsciiNode, AsciiEdge[]>>()
  for (const e of graph.edges) {
    if (e.from === e.to || e.clusterSource || e.clusterTarget) continue
    const a = requireGridCoord(e.from)
    const b = requireGridCoord(e.to)
    if (a.x !== b.x && a.y !== b.y) continue
    const targets = byPair.get(e.from) ?? new Map<AsciiNode, AsciiEdge[]>()
    byPair.set(e.from, targets)
    targets.set(e.to, [...(targets.get(e.to) ?? []), e])
  }
  const out = new Map<AsciiNode, SpreadCandidate[]>()
  // #2121: a face holding k flow-axis lane ends needs the interior of a face
  // with k + 1 strokes (the forward stem and a port per lane, outer side).
  const vertical = graph.config.graphDirection !== 'LR'
  // Strokes of the widest same-pair group a node's face takes beside its lanes.
  const spread = new Map<AsciiNode, number>()
  for (const [from, targets] of byPair) {
    for (const [to, group] of targets) {
      if (group.length < 2 || denseFacingPair(graph, group[0]!)) continue
      const a = requireGridCoord(from)
      const b = requireGridCoord(to)
      if (Math.abs(vertical ? a.y - b.y : a.x - b.x) > 4) continue
      for (const n of [from, to]) {
        spread.set(n, Math.max(spread.get(n) ?? 0, group.length))
      }
    }
  }
  for (const [n, load] of faceLaneLoads(graph)) {
    // The strokes of a spread group sit a stroke spacing apart about the
    // centre, a lane port per cell beyond the outermost.
    const wide = spread.get(n)
    out.set(n, [
      ...(out.get(n) ?? []),
      {
        vertical,
        // TD keeps a stroke spacing beside the stem for a single lane.
        strokes: wide
          ? wide + load
          : vertical
            ? Math.max(3, load + 1)
            : load + 1,
        rows: 0,
        below: false,
      },
    ])
  }
  // #2100: a top face holding a fan-in and an edge going up gives every end a
  // cell: the reciprocal pair sits either side of the centre, the rest beyond.
  if (vertical) {
    for (const n of graph.nodes) {
      const ends = crowdedTopFaceEnds(graph, n)
      if (ends === 0) continue
      out.set(n, [
        ...(out.get(n) ?? []),
        { vertical, strokes: 2 * ends - 2, rows: 0, below: false },
      ])
    }
  }
  // #3293: three or more unlabelled edges that all bend into one side face
  // (LR/RL, no layout provider) end on a cell each, a stroke spacing apart
  // (`landFanIn`): the face needs the interior of that many strokes.
  for (const n of graph.nodes) {
    const { strokes } = bentSideFanIns(graph, n)
    if (strokes === 0) continue
    out.set(n, [
      ...(out.get(n) ?? []),
      { vertical, strokes, rows: 0, below: false },
    ])
  }
  for (const [from, targets] of byPair) {
    for (const [to, group] of targets) {
      const a = requireGridCoord(from)
      const b = requireGridCoord(to)
      // #2102: a lone labelled edge between adjacent stacked nodes needs its
      // label rows, a plain stroke row above, and a plain stroke row plus the
      // arrowhead below, so the label sits ON the stroke (onStrokePlacement,
      // as Mermaid centres it) rather than on a box border or beside it at a
      // small `paddingY`. `rows + 3` (setColumnWidth) is then label rows + 3.
      const text = group.length === 1 ? group[0]!.text : ''
      if (text && a.x === b.x && Math.abs(a.y - b.y) <= 4) {
        const rows = splitLines(text).length
        const entry = { vertical: true, strokes: 1, rows }
        out.set(from, [
          ...(out.get(from) ?? []),
          { ...entry, below: a.y > b.y },
        ])
        out.set(to, [...(out.get(to) ?? []), { ...entry, below: b.y > a.y }])
      }
      if (
        group.length < 3 ||
        !labelsFitBesideStrokes(group) ||
        denseFacingPair(graph, group[0]!)
      ) {
        continue
      }
      const entry = {
        vertical: a.x === b.x,
        strokes: group.length,
        rows: group.reduce(
          (n, e) => n + (e.text ? splitLines(e.text).length : 0),
          0,
        ),
      }
      out.set(from, [...(out.get(from) ?? []), { ...entry, below: a.y > b.y }])
      out.set(to, [...(out.get(to) ?? []), { ...entry, below: b.y > a.y }])
    }
  }
  // A labeled flow-face fan-out edge carries its label on the drop into its
  // target, below the bend: the gap holds the bend, a plain stroke row, the
  // label, a plain stroke row and the arrowhead, with the bend mid-gap.
  for (const e of graph.edges) {
    if (
      e.text === '' ||
      !leavesFlowFace(graph, e, graph.config.graphDirection)
    ) {
      continue
    }
    const rows = FLOW_FAN_LABEL_ROWS + splitLines(e.text).length
    out.set(e.to, [
      ...(out.get(e.to) ?? []),
      { vertical: true, strokes: 1, rows, below: true },
    ])
  }
  // A straight stem with flow-face bends either side takes a stem each
  // (`staggerFanOuts` anchors the straight one and steps the bends out): the
  // face needs room for all of them, or the outer bend shares the straight
  // stem and reads as one edge forking.
  const fanSources = new Set<AsciiNode>()
  for (const e of graph.edges) {
    if (leavesFlowFace(graph, e, graph.config.graphDirection)) {
      fanSources.add(e.from)
    }
  }
  for (const from of fanSources) {
    const a = requireGridCoord(from)
    const outgoing = graph.edges.filter((e) => e.from === from && e.to !== from)
    if (!outgoing.some((e) => requireGridCoord(e.to).x === a.x)) continue
    // Bundled edges share one trunk, not stems.
    if (canBundle(outgoing, graph)) continue
    const mixed = new Set(outgoing.map((e) => e.style)).size > 1
    const stems = new Set<string>()
    for (const e of outgoing) {
      if (!leavesFlowFace(graph, e, graph.config.graphDirection)) continue
      const b = requireGridCoord(e.to)
      stems.add(
        `${Math.sign(b.x - a.x)}|${b.y - a.y}${mixed ? `|${e.style}` : ''}`,
      )
    }
    if (stems.size < 2) continue
    out.set(from, [
      ...(out.get(from) ?? []),
      { vertical: true, strokes: 1 + stems.size, rows: 0, below: false },
    ])
  }
  return out
}

/** Gap rows a flow-face fan-out label needs beyond its own lines. */
const FLOW_FAN_LABEL_ROWS = 2

/**
 * The plain edges back from a group's target to its source that join the group's
 * strokes on the facing faces: a duplicate pair (two or more) with a single
 * unlabeled reciprocal, all in one column. Empty otherwise.
 */
function reciprocalStrokes(
  graph: AsciiGraph,
  group: readonly AsciiEdge[],
): AsciiEdge[] {
  const { from, to } = group[0]!
  const back = graph.edges.filter((o) => o.from === to && o.to === from)
  const a = requireGridCoord(from)
  const b = requireGridCoord(to)
  return group.length >= 2 &&
    back.length === 1 &&
    back[0]!.text === '' &&
    group.every((e) => e.text === '') &&
    !back[0]!.clusterSource &&
    !back[0]!.clusterTarget &&
    a.x === b.x
    ? back
    : []
}

/**
 * Whether `group` (edges between one ordered pair of nodes) can run side by
 * side on the two nodes' facing faces (#1394) instead of taking side lanes:
 * unlabeled edges between nodes stacked in one grid column (or side by side in
 * one grid row) with a free channel between them, on faces wide enough to hold
 * one stroke per edge a stroke-spacing apart. `portShifts` (port-offsets.ts)
 * then spreads the strokes. Labels (#1455) stagger onto rows of the gap; a
 * vertical group with more label lines than rows keeps the lanes.
 */
function spreadsOnFaces(
  graph: AsciiGraph,
  group: readonly AsciiEdge[],
): boolean {
  const { from, to } = group[0]!
  const a = requireGridCoord(from)
  const b = requireGridCoord(to)
  if (group.some((e) => e.from !== from || e.to !== to)) {
    return false
  }
  if (group.some((e) => e.clusterSource || e.clusterTarget)) return false
  if (!labelsFitBesideStrokes(group)) return false
  // Defensive: a diagonal pair has a second parent/child toward its partner,
  // which the edge check below already refuses; kept so the axis is never
  // guessed for a pair on neither a shared row nor a shared column.
  /* v8 ignore next */
  if (a.x !== b.x && a.y !== b.y) return false
  const vertical = a.x === b.x
  const size = vertical ? graph.columnWidth : graph.rowHeight
  const at = vertical ? a.x : a.y
  const extent = [0, 1, 2].reduce((n, i) => n + size.get(at + i)!, 0)
  // A plain reciprocal edge between the pair takes a stroke of its own among
  // them (`spreadParallelEdges`), as Mermaid draws a pair with duplicates.
  const recip = reciprocalStrokes(graph, group)
  if (extent < 2 * (group.length + recip.length) + 1) return false
  // #1455: labels on side-by-side vertical strokes stagger onto their own
  // rows (a label wider than the 2-cell stroke spacing would overprint its
  // neighbour), so the gap needs a plain-stroke row-pair clear at each end
  // (arrowhead end: three) plus one row per label line.
  if (vertical) {
    const rows = group.reduce(
      (n, e) => n + (e.text ? splitLines(e.text).length : 0),
      0,
    )
    const top = gridToDrawingCoord(graph, { x: a.x, y: Math.min(a.y, b.y) + 2 })
    const bottom = gridToDrawingCoord(graph, { x: a.x, y: Math.max(a.y, b.y) })
    if (rows > bottom.y - top.y - 4) return false
  }
  // Nothing else may use the facing faces, which would put a stroke on top of
  // the spread ones: every other edge at either node must leave from the far
  // side of that node (a chain onward), never toward the partner or level.
  const axis = vertical ? 'y' : 'x'
  for (const e of graph.edges) {
    if (group.includes(e) || recip.includes(e) || e.from === e.to) continue
    // Face lanes take the outer end of the faces, beside the strokes (#2121).
    if (e.faceLanePlan) continue
    for (const [node, here, there] of [
      [from, a, b],
      [to, b, a],
    ] as const) {
      if (e.from !== node && e.to !== node) continue
      const far = requireGridCoord(e.from === node ? e.to : e.from)
      const towards = Math.sign(there[axis] - here[axis])
      if (Math.sign(far[axis] - here[axis]) !== -towards) return false
    }
  }
  // Any node between the two would be linked to one of them by an edge toward
  // the other, which the loop above has already refused: the channel is clear.
  return true
}

/**
 * Unlabeled duplicate edges out of a decision leave from separate cells of its
 * slanted face (`hintedFaces`) as Mermaid draws them, not from offset lanes.
 */
function decisionDuplicates(
  graph: AsciiGraph,
  group: readonly AsciiEdge[],
): boolean {
  const { from, to } = group[0]!
  // Only a plain decision: its branches are all it has, at most the slant's
  // three cells of them (no loop, no edge into it). A diamond target has no
  // straight face for them to land on side by side: it keeps the lanes.
  const touching = graph.edges.filter((e) => e.from === from || e.to === from)
  // With ELK's hints a busier decision (a return edge, a loop) spreads them too:
  // each end has a slant of its own (`allocateFaces`).
  const plain =
    graph.config.graphDirection === 'LR' &&
    group.every((e) => graph.edgeHints?.has(e))
  return (
    from.shape === 'diamond' &&
    to.shape !== 'diamond' &&
    (plain ||
      (touching.length <= 3 &&
        touching.every((e) => e.from === from && e.to !== from))) &&
    group.every((e) => e.from === from && e.to === to && !e.text)
  )
}

/**
 * Group edges that connect the same pair of nodes — two edges in the same
 * direction (`A -->|One| B` and `A -->|Two| B`), or, when the two nodes are
 * laid out side by side, an edge and its reverse-direction partner
 * (`A -->|req| B` and `B -->|res| A`) — and tag each with its 0-based
 * position in the group plus the group's size, via `edge.parallelLane`.
 * `parallelGroupKey` above defines exactly which pairs group together, and
 * why a vertically-stacked reciprocal pair is deliberately left out.
 *
 * `determinePath` below reads this to route every edge past the first
 * through a distinct offset lane instead of the shared center path they
 * would otherwise all compute independently (see #329: identical paths
 * meant identically-positioned labels drawn on top of each other,
 * corrupting each other's text — and #629, the same defect between an edge
 * and its reverse-direction partner).
 *
 * Self-loops are excluded (`edge.from === edge.to`): they're routed and
 * drawn as a dedicated loop shape, not a lane-offset line between two
 * distinct nodes, so they're out of scope here.
 *
 * Must run before `analyzeEdgeBundles` (edge-bundling.ts): that module's
 * `canBundle` also refuses to fold a lane-assigned group into one shared
 * fan-in/fan-out trunk (see its own doc comment), but the two checks are
 * independent — this function is the one that actually assigns lanes for
 * `determinePath` to use.
 *
 * Must also run after node placement: `sharesHorizontalChannel` reads both
 * nodes' grid coordinates (grid.ts's call site satisfies this — it runs
 * this immediately before bundling analysis, well after layout).
 */
/**
 * #3161: in a vertical flow ELK orders a decision's strokes left to right along
 * its flow face (left slant, bottom, right slant); the lanes of a group bound
 * for one side nest, the stroke that turns nearest the node being the one
 * outermost towards that side, so a group's lane order follows ELK's.
 */
function orderByHints(graph: AsciiGraph, group: AsciiEdge[]): void {
  const hints = graph.edgeHints
  if (!hints || graph.config.graphDirection === 'LR') return
  const rank = (e: AsciiEdge): number | undefined => {
    const s = hints.get(e)?.start
    const face = s && ['L', 'B', 'R'].indexOf(s.face)
    return s && face! >= 0 ? face! * 100 + s.order : undefined
  }
  const ranks = group.map(rank)
  if (ranks.some((r) => r === undefined)) return
  const right =
    requireGridCoord(group[0]!.to).x > requireGridCoord(group[0]!.from).x
  const by = new Map(group.map((e, i) => [e, ranks[i]!]))
  group.sort((a, b) =>
    right ? by.get(b)! - by.get(a)! : by.get(a)! - by.get(b)!,
  )
}

export function assignParallelEdgeLanes(graph: AsciiGraph): void {
  const groups = new Map<string, AsciiEdge[]>()
  for (const edge of graph.edges) {
    if (edge.from === edge.to) continue // self-loop: not in scope here
    // A planned face lane is its own route (#2121); no lane group for it.
    if (edge.faceLanePlan || flowLanes.has(edge)) continue
    const key = parallelGroupKey(edge)
    const existing = groups.get(key)
    if (existing) existing.push(edge)
    else groups.set(key, [edge])
  }

  const laneGroups: AsciiEdge[][] = []
  for (const group of groups.values()) {
    if (
      group.length < 2 ||
      spreadsOnFaces(graph, group) ||
      denseFacingPair(graph, group[0]!, true) ||
      decisionDuplicates(graph, group)
    )
      continue
    const usedOffsets = new Set<number>()
    orderByHints(graph, group)
    for (let i = 0; i < group.length; i++) {
      group[i]!.parallelLane = { index: i, total: group.length, usedOffsets }
    }
    laneGroups.push(group)
  }

  // #1826: past the 3 cells of a box face, every sibling still needs a cell of
  // its own, so lengthen the face rather than let them merge. A stacked
  // (TD/BT) pair's forward and back groups are separate groups but share the
  // same two side faces, so their siblings (all but each group's first, which
  // takes the flow face) are counted together. So are the pairs of a node with
  // several neighbours, whose lanes share its faces (#2072). Cluster exits split over two
  // faces instead (`laneSide`, cluster-boundary.ts).
  // Deliberately not covered: lane groups from several sources into one
  // target (`splitSharedLabeledLane`) keep sharing the target's face, which
  // keeps `Labeled Fan-In (LR)` as it is (#1826). docs/known-differences.md
  // gets the entry once PR #2090 lands.
  // #2645: a dense facing pair gives each edge a row of its own on the faces.
  for (const e of graph.edges) {
    if (!denseFacingPair(graph, e)) continue
    const pair = graph.edges.filter(
      (o) =>
        o.from !== o.to &&
        (o.from === e.from || o.to === e.from) &&
        (o.from === e.to || o.to === e.to),
    )
    // Once per pair, by its first edge (all of them may run from the later node).
    if (pair[0] !== e) continue
    const n = pair.length
    const at = requireGridCoord(e.from).y + 1
    graph.rowHeight.set(at, Math.max(graph.rowHeight.get(at) ?? 0, n + 1))
  }
  // #2902: a group routed between ELK's faces needs a cell for every end ELK
  // puts on those faces, so lengthen the nodes' side faces to hold them.
  const hints = graph.edgeHints
  for (const e of hints ? graph.edges : []) {
    // A frame with its own direction keeps hints for its loops only (#3053):
    // an edge ELK did not hint has no faces to make room for.
    if (
      !hints!.has(e) ||
      e.parallelLane?.index !== 0 ||
      !(farGroup(graph, e) || e.clusterSource || overflowsFace(graph, e))
    )
      continue
    const h = hints!.get(e)!
    for (const [node, end] of [
      [e.from, h.start],
      [e.to, h.end],
    ] as const) {
      // A side face grows its rows, a top or bottom face its columns.
      const side = end.face === 'L' || end.face === 'R'
      const table = side ? graph.rowHeight : graph.columnWidth
      const ends = graph.edges.reduce((n, o) => {
        const oh = hints!.get(o)
        return (
          n +
          Number(o.from === node && oh?.start.face === end.face) +
          Number(o.to === node && oh?.end.face === end.face)
        )
      }, 0)
      // A cluster exit's face holds the default three cells as it is (#1826).
      if (e.clusterSource && ends <= 3) continue
      const at = requireGridCoord(node)[side ? 'y' : 'x'] + 1
      table.set(at, Math.max(table.get(at)!, ends + 1))
    }
  }
  const need = new Map<number, { siblings: number; pairs: Set<string> }>()
  for (const group of laneGroups) {
    const to = group[0]!.to
    if (group[0]!.clusterSource && clusterFlowGroup(graph, group[0]!)) continue
    if (group[0]!.clusterSource) {
      // The target's side faces take the siblings two ways (`laneSide`).
      const cells = clusterFaceCapacity(group.length)
      if (cells > 3) {
        const lr = graph.config.graphDirection === 'LR'
        const sizes = lr ? graph.columnWidth : graph.rowHeight
        const at = requireGridCoord(to)[lr ? 'x' : 'y'] + 1
        sizes.set(at, Math.max(sizes.get(at)!, cells))
      }
      continue
    }
    // #2072: the lane groups of every pair a node is in share its side faces,
    // and the first edge of each pair beyond the first can land there too, so
    // count per node: siblings, plus one for each further pair.
    const pair = [group[0]!.from.index, group[0]!.to.index].sort().join('|')
    for (const n of [group[0]!.from, group[0]!.to]) {
      const at = need.get(n.index) ?? { siblings: 0, pairs: new Set<string>() }
      at.siblings += group.length - 1
      at.pairs.add(pair)
      need.set(n.index, at)
    }
  }
  // A back-edge or skip not in a lane group also lands on a side face.
  const grouped = new Set(laneGroups.flat())
  const others = (n: AsciiNode): number =>
    graph.edges.filter((e) => {
      if (grouped.has(e) || e.from === e.to) return false
      if (e.from !== n && e.to !== n) return false
      const axis = graph.config.graphDirection === 'LR' ? 'x' : 'y'
      const d = requireGridCoord(e.to)[axis] - requireGridCoord(e.from)[axis]
      return d < 0 || d > 4
    }).length
  for (const group of laneGroups) {
    if (group[0]!.clusterSource) continue
    const lr = graph.config.graphDirection === 'LR'
    const sizes = lr ? graph.columnWidth : graph.rowHeight
    for (const n of [group[0]!.from, group[0]!.to]) {
      const { siblings, pairs } = need.get(n.index)!
      // Each self-loop end takes a cell of its own on the same face.
      const loops = graph.edges.filter((e) => e.from === n && e.to === n).length
      const total = siblings + pairs.size - 1 + loops + others(n)
      if (total < 4) continue
      const at = requireGridCoord(n)[lr ? 'x' : 'y'] + 1
      sizes.set(at, Math.max(sizes.get(at)!, total))
    }
  }
}

/**
 * #1467 (LR only): labeled edges from different sources into one target can
 * route onto the same under-row lane and final drop, so their labels cannot be
 * told apart. After `edge` is routed, if its path shares a run (2+ cells,
 * ignoring the two cells at each end) with an earlier labeled edge into the
 * same target, tag it as a parallel-lane sibling and re-route it through its
 * own lane (`buildParallelLanePath`). Unlabeled sharers are left alone: a
 * shared trunk with one label stays readable. `lanes` holds per-target state
 * (lane count and the shared `usedOffsets` set) for the whole layout pass.
 */
export function splitSharedLabeledLane(
  graph: AsciiGraph,
  edge: AsciiEdge,
  lanes: Map<AsciiNode, { count: number; usedOffsets: Set<number> }>,
): void {
  if (
    graph.config.graphDirection !== 'LR' ||
    edge.text.length === 0 ||
    edge.bundle ||
    edge.clusterSource ||
    edge.clusterTarget ||
    edge.from === edge.to
  ) {
    return
  }
  // Cached per path array (paths are replaced, never mutated in place).
  const inner = (e: AsciiEdge): Set<string> => {
    let set = innerCells.get(e.path)
    if (!set) {
      const cells = pathCells(e.path).slice(2, -2)
      innerCells.set(e.path, (set = new Set(cells.map(cellKey))))
    }
    return set
  }
  const mine = inner(edge)
  // A straight run into the target's final approach is a plain tee whose
  // branches are all visible (#1392); a run that bends or sits mid-path is
  // the lane-and-drop that hides which label belongs to which edge.
  const mineCells = pathCells(edge.path)
  const last = mineCells[mineCells.length - 3]
  const lastKey = last ? `${last.x},${last.y}` : ''
  const isTee = (keys: string[]): boolean => {
    const xs = new Set(keys.map((k) => k.split(',')[0]))
    const ys = new Set(keys.map((k) => k.split(',')[1]))
    return (xs.size === 1 || ys.size === 1) && keys.includes(lastKey)
  }
  for (const other of graph.edges) {
    if (other === edge) break
    if (other.to !== edge.to || other.text.length === 0) continue
    if (other.from === edge.from || other.path.length === 0) continue
    const shared = [...inner(other)].filter((k) => mine.has(k))
    if (shared.length < 2 || isTee(shared)) continue
    let state = lanes.get(edge.to)
    if (!state) {
      // Start at 1: the shared center path already holds the first lane row.
      state = { count: 1, usedOffsets: new Set() }
      lanes.set(edge.to, state)
      // Lane siblings into this target (same-source groups, #329) must not
      // land on a row a split lane takes: share one offset set among them.
      for (const e of graph.edges) {
        if (e.to !== edge.to || !e.parallelLane) continue
        for (const o of e.parallelLane.usedOffsets) state.usedOffsets.add(o)
        e.parallelLane.usedOffsets = state.usedOffsets
      }
    }
    state.count++
    edge.parallelLane = {
      index: state.count,
      total: Math.max(edge.parallelLane?.total ?? 0, state.count + 1),
      usedOffsets: state.usedOffsets,
    }
    determinePath(graph, edge)
    return
  }
}

/**
 * Build an offset-lane path for a non-first edge in a parallel-edge group:
 * leave the source node at the same attachment point every sibling in the
 * group shares (consistent with how two edges are already allowed to share
 * a node's own border cell — see edge-cell-styles.ts's module doc), travel
 * an offset lane, then return to the target's attachment point. Two
 * candidate shapes are tried per offset, in order:
 *
 *  - **"wide"**: descend/cross straight down `fromAttach`'s own column/row,
 *    travel the *full* node-to-node span at the offset lane, then rise back
 *    up `toAttach`'s own column/row. This is what `determineLabelLine`
 *    wants — a segment already wide enough to host the label outright —
 *    and is correct whenever nothing else occupies that column/row at the
 *    chosen offset.
 *  - **"gutter"**: like "wide", but the two short jogs near each endpoint
 *    step one extra grid unit into the gutter column/row immediately
 *    before/after that node — reserved by every node's own
 *    `setColumnWidth` padding (`columnWidth.set(gc.x - 1, ...)` in
 *    grid.ts) and never claimed by `placeBlock` for *any* node, at *any*
 *    row/column, by construction of the grid-level spacing scheme (`x`/`y`
 *    levels are always `NODE_BLOCK_SIZE` + 1 apart). "wide" fails exactly
 *    when a second, independent `X --> Y` chain placed directly below
 *    `A`/`B` (a completely ordinary "second flow stacked under the first"
 *    layout) shares `A`'s/`B`'s exact border column, so "wide"'s straight
 *    descent runs right through `X`'s/`Y`'s own reserved block — "gutter"
 *    detours around exactly that, at the cost of a narrower (often single-
 *    column) middle segment; still a legitimate label location, just via
 *    determineLabelLine's node-avoidance fallback tier rather than its
 *    width-based one. (Routing each jog through `routeEdge`/A* was tried
 *    before landing on this: A* has no notion of "this occupied cell is my
 *    *own* node's, so it's fine to graze", so it detoured *away* from the
 *    source's/target's own border on every lane, producing a self-crossing
 *    zigzag instead of a clean jog.)
 *
 * Each candidate is validated via `interiorCellsClearOfNodes` (the edge's
 * own two nodes exempted — grazing them is expected, exactly like the
 * `edge-cell-styles.ts` "own node border is a legitimate shared cell"
 * reasoning) before being accepted. If neither shape is clear at the
 * current offset, it's pushed out one more grid unit and both are retried
 * — bounded by `MAX_LANE_OFFSET_SEARCH` — mirroring `findNonNodeColumn`'s
 * "search outward for a non-node column" pattern above, generalized to a
 * whole path.
 *
 * The offset always grows in one direction (never negative) so it can
 * never land on a grid row/column that already exists above/left of the
 * node block — `gridToDrawingCoord`'s row/column summation only handles
 * coordinates from 0 upward, and `increaseGridSizeForPath` (grid.ts) is
 * what actually grows the canvas for a lane's newly-introduced row/column.
 *
 * `preferredDir`/`preferredOppositeDir` are whatever `determineStartAndEndDir`
 * computed for this edge (identical for every edge in the group, since they
 * share the same from/to nodes) — always one of the four cardinal
 * directions. A horizontal departure (Left/Right) offsets by row; a
 * vertical departure (Up/Down) offsets by column.
 *
 * If every offset within the search bound is still blocked for both shapes
 * (a genuinely pathological, densely-stacked graph), the last attempted
 * path is returned anyway rather than failing the whole render — the same
 * graceful-degradation-over-a-hard-failure choice `findNonNodeColumn` and
 * `determinePath`'s Case-4 direct fallback already make elsewhere in this
 * file.
 */
/** A lane path plus the segment `determinePath` should use directly as
 * this edge's label line — see `buildParallelLanePath`'s doc for why this
 * is computed explicitly here rather than left to `determineLabelLine`'s
 * general (width-based) heuristic. */
interface ParallelLaneRoute {
  path: GridCoord[]
  labelSegment: [GridCoord, GridCoord]
  /** Set when the lane leaves/enters different faces than the caller asked for. */
  faces?: { startDir: Direction; endDir: Direction }
  /** Set when every offset was blocked and `path` is only the last attempt. */
  exhausted?: true
}

/**
 * Edges whose latest `determinePath` ended in `buildParallelLanePath`'s
 * exhausted fallback: a placeholder path up to MAX_LANE_OFFSET_SEARCH rows
 * out, not a route. `rerouteAroundStyleConflicts` keeps the previous path
 * instead of adopting it (#2030, #2025).
 */
const exhaustedLaneEdges = new WeakSet<AsciiEdge>()
export function laneSearchExhausted(edge: AsciiEdge): boolean {
  return exhaustedLaneEdges.has(edge)
}

/**
 * Whether a segment of `path` other than its two stems runs along part of
 * another routed edge, or doubles back along `path` itself (#2025): two lanes
 * of different groups, or a lane and a self-loop or plain edge, drawn on one
 * line read as one stroke and close a box with their stems, and a fold draws a
 * spike. The stems are left to port-offsets.ts.
 */
function runTaken(
  graph: AsciiGraph,
  edge: AsciiEdge,
  path: GridCoord[],
  ignorePlanned = false,
  // Other edges' segments; callers probing many candidate paths pass a
  // precomputed list (the other edges' paths do not change between probes).
  others = otherSegments(graph, edge, ignorePlanned),
): boolean {
  const own = segmentsOf(path)
  return own.slice(1, -1).some(
    ([a, b], i) =>
      runsAlong(
        a,
        b,
        own.filter((_, j) => j !== i + 1),
      ) || runsAlong(a, b, others),
  )
}

function otherSegments(
  graph: AsciiGraph,
  edge: AsciiEdge,
  ignorePlanned: boolean,
) {
  // Planned face lanes (assignFaceLanes) share gutter rows by design: each
  // horizontal run is drawn on a row of its own.
  return graph.edges.flatMap((o) =>
    o === edge || (ignorePlanned && o.faceLanePlan) ? [] : segmentsOf(o.path),
  )
}

/** `mergePath` after dropping repeated points (gutter cells can coincide). */
function lanePath(points: GridCoord[]): GridCoord[] {
  return mergePath(
    points.filter(
      (p, i) => i === 0 || p.x !== points[i - 1]!.x || p.y !== points[i - 1]!.y,
    ),
  )
}

function buildParallelLanePath(
  graph: AsciiGraph,
  edge: AsciiEdge,
  preferredDir: Direction,
  preferredOppositeDir: Direction,
  laneIndex: number,
  avoidRuns: boolean,
  keepFaces = false,
): ParallelLaneRoute {
  let others: ReturnType<typeof otherSegments> | undefined
  const clear = (path: GridCoord[]): boolean =>
    !avoidRuns ||
    !runTaken(
      graph,
      edge,
      path,
      false,
      (others ??= otherSegments(graph, edge, false)),
    )
  const fromAttach = gridCoordDirection(
    requireGridCoord(edge.from),
    preferredDir,
  )
  const toAttach = gridCoordDirection(
    requireGridCoord(edge.to),
    preferredOppositeDir,
  )
  const horizontalDeparture =
    dirEquals(preferredDir, Left) || dirEquals(preferredDir, Right)
  const ownNodes = [edge.from, edge.to]
  // Shared, by reference, across every edge in this parallel group (see
  // types.ts's parallelLane doc) — records every offset a sibling lane has
  // already committed to, so two lanes that each have to detour around the
  // same obstacle can't converge on the identical offset (and therefore
  // the identical path — the exact bug this whole mechanism exists to
  // prevent, just between two lanes instead of the original center path).
  const usedOffsets = edge.parallelLane!.usedOffsets

  // One grid unit further from each node, in the direction the edge
  // already departs/arrives — lands in the permanently node-free gutter
  // (see doc above) rather than the node's own border column/row.
  const fromStep = dirEquals(preferredDir, Right)
    ? 1
    : dirEquals(preferredDir, Left)
      ? -1
      : dirEquals(preferredDir, Down)
        ? 1
        : -1
  const toStep = dirEquals(preferredOppositeDir, Right)
    ? 1
    : dirEquals(preferredOppositeDir, Left)
      ? -1
      : dirEquals(preferredOppositeDir, Down)
        ? 1
        : -1
  // Each gutter steps along its own face's axis: a diagonal pair leaves one
  // node vertically and enters the other horizontally (or the reverse), so the
  // arrival's axis is not the departure's. Stepping the wrong axis put the
  // gutter on the target's own border corner (#2025).
  const isHorizontal = (d: Direction): boolean =>
    dirEquals(d, Left) || dirEquals(d, Right)
  const fromGutter = isHorizontal(preferredDir)
    ? { x: fromAttach.x + fromStep, y: fromAttach.y }
    : { x: fromAttach.x, y: fromAttach.y + fromStep }
  const toGutter = isHorizontal(preferredOppositeDir)
    ? { x: toAttach.x + toStep, y: toAttach.y }
    : { x: toAttach.x, y: toAttach.y + toStep }

  // Always-valid fallback (ignores occupancy entirely) in case every
  // offset attempt below fails outright — mirrors determinePath's own
  // Case-4 direct fallback: an edge must always end up with *some* path so
  // its arrowhead can still be drawn. Its label segment is the same
  // degenerate zero-length line determineLabelLine itself falls back to
  // for a path with no real segments — see this function's caller.
  let path: GridCoord[] = [fromAttach, toAttach]
  let labelSegment: [GridCoord, GridCoord] = [fromAttach, toAttach]

  const startingOffset = PARALLEL_LANE_STEP * laneIndex
  for (let step = 0; step < MAX_LANE_OFFSET_SEARCH; step++) {
    const offset = startingOffset + step
    if (usedOffsets.has(offset)) continue
    const laneMain = fromAttach.y + offset
    const laneCross = fromAttach.x + offset

    // Candidate U ("side lane"): leave the source's side face and enter the
    // target's matching side face (bottom in horizontal graphs, right in
    // vertical ones), so this lane gets its own arrowhead instead of backing
    // into the first edge's run, where the first edge's label hides the
    // junction cell.
    if (!keepFaces) {
      const sideDir = horizontalDeparture ? Down : Right
      const fromSide = gridCoordDirection(requireGridCoord(edge.from), sideDir)
      const toSide = gridCoordDirection(requireGridCoord(edge.to), sideDir)
      const sideLabelSegment: [GridCoord, GridCoord] = horizontalDeparture
        ? [
            { x: fromSide.x, y: Math.max(fromSide.y, toSide.y) + offset - 1 },
            { x: toSide.x, y: Math.max(fromSide.y, toSide.y) + offset - 1 },
          ]
        : [
            { x: Math.max(fromSide.x, toSide.x) + offset - 1, y: fromSide.y },
            { x: Math.max(fromSide.x, toSide.x) + offset - 1, y: toSide.y },
          ]
      const sidePath = mergePath([fromSide, ...sideLabelSegment, toSide])
      if (
        clear(sidePath) &&
        interiorCellsClearOfNodes(graph, pathCells(sidePath), ownNodes)
      ) {
        usedOffsets.add(offset)
        return {
          path: sidePath,
          labelSegment: sideLabelSegment,
          faces: { startDir: sideDir, endDir: sideDir },
        }
      }
    }

    // Candidate A ("wide"): travel the offset lane across the *full*
    // node-to-node span (fromAttach.x..toAttach.x, or the vertical
    // equivalent). Its middle segment is always genuinely wide (it spans
    // two distinct nodes' attachment columns/rows), so it's used directly
    // as the label segment — no need to search for it afterward. Tried
    // first because it's clearly the better-looking result whenever safe.
    const wideLabelSegment: [GridCoord, GridCoord] = horizontalDeparture
      ? [
          { x: fromAttach.x, y: laneMain },
          { x: toAttach.x, y: laneMain },
        ]
      : [
          { x: laneCross, y: fromAttach.y },
          { x: laneCross, y: toAttach.y },
        ]
    // End the lane with the same one-gutter-cell approach every other edge
    // makes into its target (`toGutter` -> `toAttach`), instead of running
    // the last leg along the target's own border, where it drew a stray
    // arrowhead/junction on the border cell itself (#1230).
    const wideCandidate = lanePath([
      fromAttach,
      wideLabelSegment[0],
      horizontalDeparture
        ? { x: toGutter.x, y: laneMain }
        : { x: laneCross, y: toGutter.y },
      toGutter,
      toAttach,
    ])
    // No exemption for the edge's own nodes: a lane that leaves along a
    // border row/column draws over the node's corner and edge glyphs (#2025).
    if (
      clear(wideCandidate) &&
      interiorCellsClearOfNodes(graph, pathCells(wideCandidate))
    ) {
      usedOffsets.add(offset)
      return { path: wideCandidate, labelSegment: wideLabelSegment }
    }
    path = wideCandidate
    labelSegment = wideLabelSegment

    // Candidate B ("gutter"): candidate A travels along fromAttach's/
    // toAttach's own border column/row for the vertical/horizontal jog,
    // which can run straight through an unrelated node sharing that same
    // column/row (see this function's doc) — candidate A's occupancy
    // check just caught exactly that. Detour those two short jogs through
    // the permanently node-free gutter instead.
    //
    // `fromGutter`/`toGutter` coincide exactly whenever the two nodes sit
    // on directly adjacent grid levels (the ordinary case for "two edges
    // between the same pair") — there being only one gutter column/row
    // between them. When that happens the "travel" segment collapses to a
    // single point, which every sibling lane's gutter candidate would
    // share identically — reintroducing #329's own bug, just between two
    // *lanes* instead of the original center path (this was caught while
    // building this fix: see ascii-parallel-edges-329.test.ts's "no lane
    // path passes through a cell owned by the unrelated X/Y chain" test).
    // Use the vertical/horizontal "spike" descent instead in that case — a
    // zero-length point *at* this lane's own offset depth, not a segment
    // spanning from the attach row/column down to it: drawTextOnLine
    // centers text at a line's *midpoint*, so a segment running from (say)
    // row 1 down to row 7 centers its label at row 4, not row 7 — two
    // lanes at different depths (rows 5 and 7, say) can still produce the
    // *same* midpoint as some other lane's own row, corrupting labels all
    // over again (also caught by the same test named above). A point's
    // min/max/midpoint are all itself, so the label always lands exactly
    // at this lane's own unique depth — narrow (its column/row is widened
    // below like any single-segment label host), but unique per lane.
    const gutterTravelHasWidth = horizontalDeparture
      ? fromGutter.x !== toGutter.x
      : fromGutter.y !== toGutter.y
    // The gutter jog runs toward the target's side: a lane past both ends
    // doubles back along its own row, and the reversal draws as a stray `+`.
    // Only when another edge of the node already heads that way (its own
    // branch there would share the row).
    const crowded = (axis: 'x' | 'y', sign: number): boolean =>
      graph.edges.some(
        (e) =>
          e !== edge &&
          e.from === edge.from &&
          e.to !== edge.to &&
          e.to !== edge.from &&
          Math.sign(
            requireGridCoord(e.to)[axis] - requireGridCoord(edge.from)[axis],
          ) === sign,
      )
    const gMain =
      fromAttach.y +
      (toAttach.y < fromAttach.y && crowded('y', 1) ? -offset : offset)
    const gCross =
      fromAttach.x +
      (toAttach.x < fromAttach.x && crowded('x', 1) ? -offset : offset)
    const gutterLabelSegment: [GridCoord, GridCoord] = horizontalDeparture
      ? gutterTravelHasWidth
        ? [
            { x: fromGutter.x, y: gMain },
            { x: toGutter.x, y: gMain },
          ]
        : [
            { x: fromGutter.x, y: gMain },
            { x: fromGutter.x, y: gMain },
          ]
      : gutterTravelHasWidth
        ? [
            { x: gCross, y: fromGutter.y },
            { x: gCross, y: toGutter.y },
          ]
        : [
            { x: gCross, y: fromGutter.y },
            { x: gCross, y: fromGutter.y },
          ]
    const gutterCandidate = horizontalDeparture
      ? lanePath([
          fromAttach,
          fromGutter,
          { x: fromGutter.x, y: gMain },
          { x: toGutter.x, y: gMain },
          toGutter,
          toAttach,
        ])
      : lanePath([
          fromAttach,
          fromGutter,
          { x: gCross, y: fromGutter.y },
          { x: gCross, y: toGutter.y },
          toGutter,
          toAttach,
        ])
    if (
      clear(gutterCandidate) &&
      interiorCellsClearOfNodes(graph, pathCells(gutterCandidate), ownNodes)
    ) {
      usedOffsets.add(offset)
      return { path: gutterCandidate, labelSegment: gutterLabelSegment }
    }
    // Defensive — shouldn't normally happen. The gutter candidate's
    // vertical/horizontal travel runs entirely through the permanently
    // node-free gutter column/row (see this function's doc: every node's
    // own column-width padding reserves it, and placeBlock never claims
    // it for any node), so gutterCandidate failing this check would mean
    // that structural guarantee didn't hold for this graph's layout.
    // Recorded anyway so the loop's very last iteration still has a
    // best-effort path/labelSegment to fall back to.
    /* v8 ignore next */
    path = gutterCandidate
    /* v8 ignore next */
    labelSegment = gutterLabelSegment
  }
  // Defensive — shouldn't normally happen, for the same reason as above:
  // reaching here means every offset up to MAX_LANE_OFFSET_SEARCH failed
  // both candidates, which requires the gutter's structural guarantee to
  // not hold. Mirrors determinePath's own Case-4 direct fallback and
  // findNonNodeColumn's "every column occupied" fallback elsewhere in this
  // file: graceful degradation over a hard failure, not a case expected to
  // be exercised by a realistic graph.
  return { path, labelSegment, exhausted: true }
}

// ============================================================================
// Edge path determination
// ============================================================================

/**
 * #3295: the straight stroke of one of two exits from a cluster to a target
 * below it in a vertical flow, without layout hints. mermaid@12.3.0 draws the
 * two side by side from the cluster's wall to the target's facing side, not
 * the second round the frame. Three or more engage the cluster's exit plan
 * (`planClusterExits`). Undefined for any other edge.
 */
function straightExitPair(
  graph: AsciiGraph,
  edge: AsciiEdge,
): [GridCoord, GridCoord] | undefined {
  if (
    graph.config.graphDirection === 'LR' ||
    !edge.clusterSource ||
    edge.parallelLane?.total !== 2 ||
    hintedFaces(graph, edge) ||
    // With an edge back there are three strokes and no room for their labels.
    graph.edges.some((o) => o.from === edge.to && o.to === edge.from) ||
    // The pair takes two cells of the target's facing side, all a narrow box
    // has: any other edge into the target would share one, and its arrowhead.
    // Which side that edge takes is not known yet.
    graph.edges.some(
      (o) =>
        o.to === edge.to &&
        o.parallelLane?.usedOffsets !== edge.parallelLane!.usedOffsets,
    )
  )
    return undefined
  const group = graph.edges.filter(
    (e) => e.parallelLane?.usedOffsets === edge.parallelLane!.usedOffsets,
  )
  // Not a pair whose strokes came out across another edge.
  if (group.some((e) => graph.exitPairOff?.has(graph.edges.indexOf(e))))
    return undefined
  const a = gridCoordDirection(requireGridCoord(edge.from), Down)
  const b = gridCoordDirection(requireGridCoord(edge.to), Up)
  // Known ceiling: the first stroke's label goes on its left, and one wider than
  // this can be left no room there and drawn over the wall, so such a pair
  // keeps the side lane. Lift when the columns are sized for it.
  const [lead] = group
  return a.x === b.x &&
    a.y < b.y &&
    maxLineWidth(lead!.text) <= 4 &&
    interiorCellsClearOfNodes(graph, pathCells([a, b]), [edge.from, edge.to])
    ? [a, b]
    : undefined
}

/**
 * Route for a lane sibling (`parallelLane.index > 0`) of an engaged cluster
 * exit: the shared stub to the gutter, then a leg that ends on the target's
 * side face (see `clusterLaneSideRoute`), so the lane's drop and label lie
 * outside the cluster wall and its arrowhead sits beside the target's border
 * rather than on it. Same shape as `buildClusterExitRoute`'s result, or null
 * when no side route is clear.
 */
function buildClusterLaneRoute(
  graph: AsciiGraph,
  plan: ClusterExitPlan,
  edge: AsciiEdge,
): ClusterExitRoute | null {
  const vertical = graph.config.graphDirection !== 'LR'
  const startDir = vertical ? Down : Right
  const face = gridCoordDirection(requireGridCoord(plan.anchor), startDir)
  const side = clusterLaneSideRoute(graph, plan, edge)
  // planClusterExits only engages a lane group whose siblings all have a
  // side route, so this is null only when a style-conflict reroute has
  // temporarily blocked a cell on it; the caller then routes the edge
  // ordinarily, as it does when `buildClusterExitRoute` returns null.
  /* v8 ignore next */
  if (!side) return null
  return {
    path: [face, ...side.path],
    startDir,
    endDir: side.endDir,
    labelSegment: side.labelSegment,
  }
}

/**
 * #3095: the skip edge of a sidestepped bypass (`A --> C` past `B`, #2739). The
 * skipped node sits off its row, and mermaid 12.3.0 takes the skip edge to the
 * other side of the row (17 px below for a `B` above, above for a `B` below)
 * and back: out of A's right face, one gap column on, along A's and C's
 * border row, up into C's left face. The path in grid cells, or undefined.
 */
function bypassDip(
  graph: AsciiGraph,
  edge: AsciiEdge,
): GridCoord[] | undefined {
  if (!edge.ownPorts) return undefined
  const a = requireGridCoord(edge.from)
  const c = requireGridCoord(edge.to)
  if (a.y !== c.y || c.x - a.x <= 4) return undefined
  // `ownPorts` is only set by `sidestepSkippedNodes`, which records the node.
  const b = requireGridCoord(
    graph.sidesteps!.find((s) => s.anchor === edge.from)!.node,
  )
  // The border row on the side away from the skipped node.
  return dipPath(a, c, b.y < a.y ? a.y + 2 : a.y)
}

/** Out of `a`'s right face, one gap column on, along `row`, back into `c`'s left face. */
const dipPath = (
  a: GridCoord,
  c: GridCoord,
  row: number,
  outX = a.x + 3,
  inX = c.x - 1,
): GridCoord[] => {
  // A back edge leaves by the left face and enters by the right one.
  const back = c.x < a.x
  return [
    { x: back ? a.x : a.x + 2, y: a.y + 1 },
    { x: outX, y: a.y + 1 },
    { x: outX, y: row },
    { x: inX, y: row },
    { x: inX, y: c.y + 1 },
    { x: back ? c.x + 2 : c.x, y: c.y + 1 },
  ]
}

/**
 * #3362: a labelled edge past a chain (`A --> B --> C`, `A -->|lab| C`).
 * mermaid@12.3.0 lays the label out below (or above) the row and takes the
 * edge to it and back: `[164,79] [184,79] [184,113] [376,113] [376,79]
 * [396,79]`, a bump of 34 px, the label on the low run. The provider gives
 * the two steps (`AsciiEdgeHint.steps`: a row one way beside the source, a
 * row back beside the target); the grid draws the run on the border row of
 * the two ends, as `bypassDip` does. A back edge (`C -->|lab| A`) is the same
 * bump the other way, and a frame's exit (`S -->|lab| C`) is one that turns
 * outside the wall. The path in grid cells, or undefined.
 */
function hintedBump(
  graph: AsciiGraph,
  edge: AsciiEdge,
): GridCoord[] | undefined {
  const steps = graph.edgeHints?.get(edge)?.steps ?? []
  const [out, back] = steps
  const a = requireGridCoord(edge.from)
  const c = requireGridCoord(edge.to)
  if (
    edge.text.length === 0 ||
    steps.length !== 2 ||
    // Ponytail: one- and two-row bumps only (the border row, the gap row past it); deeper ones keep the search
    Math.abs(out!.rows) > 2 ||
    out!.rows + back!.rows !== 0 ||
    // Out and back to one row: ends on different rows are a Z, not a bump.
    a.y !== c.y ||
    // Ponytail: an entry into a frame has no steps: the frame's hint is keyed
    // by its own id (`gridEdgeHints`), and keying it here merges two entries.
    edge.clusterTarget !== undefined ||
    // Ponytail: a decision's ends are slants, with ports of their own; not drawn as bumps yet
    edge.from.shape === 'diamond' ||
    edge.to.shape === 'diamond'
  ) {
    return undefined
  }
  const rev = c.x < a.x
  let outX = rev ? a.x - 1 : a.x + 3
  // A frame's exit turns in its plan's gutter, outside the wall.
  if (edge.clusterSource) {
    const plan = graph.clusterExitPlans?.get(edge.clusterSource)
    if (!plan || rev) return undefined
    outX = exitGutter(plan, edge).x
  }
  const inX = rev ? c.x + 3 : c.x - 1
  // Neighbours have one gap column: no room for the run between two corners.
  if (rev ? inX >= outX : inX <= outX) return undefined
  // Ponytail: an edge that bumps further out on the same side from or into one
  // of this edge's nodes comes back through this bump's corner cell (mermaid
  // draws the two descents 20 px apart; the grid has one gap column). This one
  // stays straight then; lift when `planJogRows` can place two descents in a gap.
  // Not so where the source's edges differ in line style: the bump's stub then
  // sends a sibling round the style conflict, off its face.
  const mixed = graph.edges.some(
    (o) => o.from === edge.from && o.style !== edge.style,
  )
  const outer = graph.edges.some((o) => {
    const theirs = graph.edgeHints!.get(o)?.steps
    if (o === edge || !theirs?.length) return false
    // Out of a shared node: where `o` first steps to. Into one: a bump's two
    // ends agree, while a Z that only comes in from the other side (`B --> C`
    // down into C) is not further out on this one.
    const further = (rows: number): boolean =>
      rows * out!.rows > 0 && Math.abs(rows) > Math.abs(out!.rows)
    return (
      ((o.from === edge.from || (rev && o.from === edge.to)) &&
        further(theirs[0]!.rows)) ||
      ((o.to === edge.to || (rev && o.to === edge.from)) &&
        further(theirs[0]!.rows) &&
        (mixed || further(-theirs[theirs.length - 1]!.rows)))
    )
  })
  // One row: the ends' border row. Two: the gap row past it.
  const row = a.y + 1 + out!.rows
  if (outer || row < 0) return undefined
  const path = dipPath(a, c, row, outX, inX)
  // A node on the ends' own row has its border on the run's row. Read from the
  // nodes, not the grid: a style-conflict reroute (grid.ts) blocks cells for one
  // call, and the bump would give way to a straight stroke.
  const hit = pathCells(path).some((p) =>
    graph.nodes.some((n) => {
      const g = requireGridCoord(n)
      return (
        n !== edge.from &&
        n !== edge.to &&
        p.x >= g.x &&
        p.x <= g.x + 2 &&
        p.y >= g.y &&
        p.y <= g.y + 2
      )
    }),
  )
  return hit ? undefined : path
}

/**
 * #3317: an edge mermaid@12.3.0 takes down (or up) in two steps, one beside
 * each end, its label on the long run between them: `[974,133]
 * [954,133] [954,163] [764,163] [764,198] [744,198]`. The provider gives two
 * steps of one sign (`AsciiEdgeHint.steps`); the grid draws the run on a row
 * between the ends' rows, split as the steps are. The path in grid cells, or
 * undefined.
 */
function hintedStairs(
  graph: AsciiGraph,
  edge: AsciiEdge,
): GridCoord[] | undefined {
  const steps = graph.edgeHints?.get(edge)?.steps ?? []
  const [out, back] = steps
  const a = requireGridCoord(edge.from)
  const c = requireGridCoord(edge.to)
  const drop = c.y - a.y
  if (
    steps.length !== 2 ||
    // Both steps the way of the target.
    out!.rows * drop <= 0 ||
    back!.rows * drop <= 0 ||
    // One grid row between the ends' rows, for the run.
    Math.abs(drop) < 2 ||
    // Neighbours have one gap column: no room for the run between two corners.
    c.x - a.x <= 4 ||
    // A frame's exits and entries are planned with the frame (cluster-fans.ts).
    (edge.clusterSource ?? edge.clusterTarget) ||
    // Ponytail: a decision's ends are slants, with ports of their own.
    edge.from.shape === 'diamond' ||
    edge.to.shape === 'diamond' ||
    // A frame beside the run that holds neither end: the run would lie along
    // its wall, into the labels of the edges leaving it.
    graph.subgraphs.some(
      (g) =>
        !g.nodes.includes(edge.from) &&
        !g.nodes.includes(edge.to) &&
        g.nodes.some((n) => {
          const x = requireGridCoord(n).x
          return x >= a.x && x <= c.x
        }),
    )
  ) {
    return undefined
  }
  // An edge of another line style that turns once, the same way, beside this
  // source (or this target) runs down the corner's gap column: the style
  // conflict then sends it the long way round (grid.ts).
  const clash = graph.edges.some((o) => {
    const theirs = graph.edgeHints!.get(o)?.steps
    if (o.style === edge.style || theirs?.length !== 1) return false
    const beside = theirs[0]!.at < 0.5 ? o.from === edge.from : o.to === edge.to
    return beside && theirs[0]!.rows * drop > 0
  })
  if (clash) return undefined
  const share = Math.round((drop * out!.rows) / (out!.rows + back!.rows))
  // Never on an end's own row: that is one turn, not two.
  const off = Math.min(Math.abs(drop) - 1, Math.max(1, Math.abs(share)))
  const row = a.y + 1 + Math.sign(drop) * off
  // Two edges that would cross this one's run. One into the same target from
  // beyond the run rises through it (a second edge of the same pair among
  // them): mermaid orders the two rises so they miss, the grid has one column
  // for both. One out of the same source to beyond the run and further along,
  // turning once and climbing at least as far: the search takes it up through
  // the run.
  const beyond = (end: AsciiNode, mine: GridCoord): boolean =>
    (requireGridCoord(end).y + 1 - row) * (mine.y + 1 - row) < 0
  const crossed = graph.edges.some((o) => {
    if (o === edge) return false
    const theirs = graph.edgeHints!.get(o)?.steps
    return (
      (o.to === edge.to && beyond(o.from, c)) ||
      (o.from === edge.from &&
        requireGridCoord(o.to).x > c.x &&
        beyond(o.to, a) &&
        theirs?.length === 1 &&
        theirs[0]!.rows / (out!.rows + back!.rows) >= 1)
    )
  })
  if (crossed) return undefined
  const path = dipPath(a, c, row)
  return interiorCellsClearOfNodes(graph, pathCells(path), [edge.from, edge.to])
    ? path
    : undefined
}

/**
 * #3362: `hintedBump` for a vertical flow. mermaid@12.3.0 takes the labelled
 * edge sideways and back: `[174,60] [174,80] [216,80] [216,168] [174,168]
 * [174,188]`, the label on the run. A step row is 24 px; the run lies on the
 * ends' border column up to two (216 is inside a node ending at 224) and on the
 * gap column past it up to four. The path in grid cells, or undefined.
 */
function hintedSideBump(
  graph: AsciiGraph,
  edge: AsciiEdge,
): GridCoord[] | undefined {
  const steps = graph.edgeHints?.get(edge)?.steps ?? []
  const [out, back] = steps
  const a = requireGridCoord(edge.from)
  const c = requireGridCoord(edge.to)
  if (
    edge.text.length === 0 ||
    steps.length !== 2 ||
    Math.abs(out!.rows) > 4 ||
    out!.rows + back!.rows !== 0 ||
    (edge.clusterSource ?? edge.clusterTarget) ||
    a.x !== c.x ||
    // Neighbours have one gap row: no room for the run between two corners.
    c.y - a.y <= 4 ||
    edge.from.shape === 'diamond' ||
    edge.to.shape === 'diamond' ||
    // A same-pair group is spread over lanes of its own.
    graph.edges.some(
      (o) => o !== edge && o.from === edge.from && o.to === edge.to,
    ) ||
    // A frame beside the run that does not hold both ends: its width comes from
    // its title, so its wall may stand across the run.
    graph.subgraphs.some(
      (g) =>
        !(g.nodes.includes(edge.from) && g.nodes.includes(edge.to)) &&
        g.nodes.some((n) => {
          const y = requireGridCoord(n).y
          return y > a.y && y < c.y
        }),
    )
  ) {
    return undefined
  }
  const side = Math.sign(out!.rows)
  // Columns off the ends' middle one: the border, or the gap column past it.
  const off = (rows: number): number => (Math.abs(rows) > 2 ? 2 : 1)
  // An edge that bumps into the gap from or into one of these nodes would cross
  // this one's corner on the border column (as in `hintedBump`).
  const outer = graph.edges.some((o) => {
    const first = graph.edgeHints!.get(o)?.steps?.[0]?.rows ?? 0
    return (
      o !== edge &&
      (o.from === edge.from || o.to === edge.to) &&
      first * side > 0 &&
      off(first) > off(out!.rows)
    )
  })
  const col = a.x + 1 + side * off(out!.rows)
  if (outer || col < 0) return undefined
  const x = a.x + 1
  const path = [
    { x, y: a.y + 2 },
    { x, y: a.y + 3 },
    { x: col, y: a.y + 3 },
    { x: col, y: c.y - 1 },
    { x, y: c.y - 1 },
    { x, y: c.y },
  ]
  return interiorCellsClearOfNodes(graph, pathCells(path), [edge.from, edge.to])
    ? path
    : undefined
}

/** Whether `edge` was routed as `path`, undefined for no such route. */
const isPath = (edge: AsciiEdge, path: GridCoord[] | undefined): boolean =>
  path?.every((p, i) => p.x === edge.path[i]?.x && p.y === edge.path[i]?.y) ===
  true

/** Whether `edge` was routed as `hintedStairs` draws it. */
const onStairs = (graph: AsciiGraph, edge: AsciiEdge): boolean =>
  hintedStairs(graph, edge)?.every(
    (p, i) => p.x === edge.path[i]?.x && p.y === edge.path[i]?.y,
  ) === true

/** Whether a node sits between `edge`'s ends on the same grid row (LR). */
function jumpsNodeOnRow(graph: AsciiGraph, edge: AsciiEdge): boolean {
  const a = edge.from.gridCoord
  const b = edge.to.gridCoord
  if (!a || !b || a.y !== b.y || a.x >= b.x) return false
  return graph.nodes.some((n) => {
    const c = n.gridCoord
    return c !== null && c.y === a.y && c.x > a.x && c.x < b.x
  })
}

/**
 * Whether an LR edge runs under its row (#2043, #2044): it jumps a node on
 * its own row, so its east-to-west route would share the origin's and the
 * target's side faces with the edge through that node. Left as is: an edge
 * whose ends already carry a self-loop or a backwards edge on the bottom face
 * (they would merge there), a node that another jumping edge leaves while
 * this one enters it (or the reverse), and a labeled edge that shares an end
 * with another jumping edge (each label needs a lane of its own, #1467).
 */
export function runsUnderRow(graph: AsciiGraph, edge: AsciiEdge): boolean {
  if (!underRunCandidate(graph, edge)) return false
  const ends = new Set([edge.from, edge.to])
  // A self-loop at an end, or a back-edge that keeps its bottom-face U, would
  // merge with the run. A back-edge `backStraight` draws as a stroke between
  // the facing faces leaves the bottom faces free (#2100).
  return !graph.edges.some(
    (o) =>
      o !== edge &&
      (ends.has(o.from) || ends.has(o.to)) &&
      (o.from === o.to || (isBackOnRow(o) && !backStraight(graph, o))),
  )
}

function isBackOnRow(o: AsciiEdge): boolean {
  const a = o.from.gridCoord
  const b = o.to.gridCoord
  return a !== null && b !== null && a.x > b.x
}

/**
 * The part of `runsUnderRow` that does not look at self-loops or back-edges at
 * the ends: the edge jumps a node and no other jumping edge, label or node
 * role in the way would put two strokes on one bottom-face cell.
 */
function underRunCandidate(graph: AsciiGraph, edge: AsciiEdge): boolean {
  if (!jumpsNodeOnRow(graph, edge)) return false
  const sharedWith = graph.edges.filter(
    (o) =>
      o !== edge &&
      (o.from === edge.from || o.to === edge.to) &&
      jumpsNodeOnRow(graph, o),
  )
  if (edge.text.length > 0 && sharedWith.length > 0) return false
  // A node that one jumping edge enters and another leaves would have both on
  // its bottom face, in one cell.
  return !graph.edges.some(
    (o) =>
      (o.to === edge.from || o.from === edge.to) && jumpsNodeOnRow(graph, o),
  )
}

/**
 * A back-edge on the row from a node to its right-hand neighbour's partner
 * (`C --> A` beside `A --> C`, nothing between) that shares an end with an
 * under-running skip edge (#2100). It is drawn as a second stroke between the
 * facing side faces, beside the forward one, so the bottom faces stay free
 * for the skip edge instead of holding this edge's U.
 */
export function backStraight(graph: AsciiGraph, edge: AsciiEdge): boolean {
  if (graph.config.graphDirection !== 'LR' || edge.text.length > 0) return false
  const f = edge.from.gridCoord
  const t = edge.to.gridCoord
  if (!f || !t || f.y !== t.y || f.x <= t.x || edge.from === edge.to) {
    return false
  }
  if (edge.clusterSource || edge.clusterTarget || edge.bundle) return false
  const between = graph.nodes.some((n) => {
    const c = n.gridCoord
    return c !== null && c.y === f.y && c.x > t.x && c.x < f.x
  })
  if (between) return false
  const partner = graph.edges.some(
    (o) =>
      o !== edge &&
      o.from === edge.to &&
      o.to === edge.from &&
      o.text.length === 0 &&
      !o.bundle,
  )
  if (!partner) return false
  // Ceiling: only the sample's shape, a pair, a skip edge and a loop at most
  // on each end; busier nodes keep the U, whose side-face strokes this layout
  // cannot yet keep apart (#2100).
  const busy = [edge.from, edge.to].some(
    (n) =>
      graph.edges.filter((o) => o.from !== o.to && (o.from === n || o.to === n))
        .length > 3,
  )
  if (busy) return false
  // The loop-on-top margin row is not drawn around frames yet.
  if (graph.subgraphs.length > 0) return false
  return graph.edges.some(
    (j) =>
      j !== edge &&
      underRunCandidate(graph, j) &&
      // A loop at an end of `j` keeps `j` off the bottom faces (runsUnderRow).
      !graph.edges.some(
        (l) => l.from === l.to && (l.from === j.from || l.from === j.to),
      ) &&
      (j.from === edge.from ||
        j.from === edge.to ||
        j.to === edge.from ||
        j.to === edge.to),
  )
}

/**
 * An edge that runs under its row (see `runsUnderRow`) needs the row it runs
 * along tall enough for a stroke row and an arrowhead row, at any `paddingY`.
 */
export function reserveUnderRow(graph: AsciiGraph, edge: AsciiEdge): void {
  const a = edge.from.gridCoord
  const b = edge.to.gridCoord
  if (!dirEquals(edge.startDir, Down) || !dirEquals(edge.endDir, Down)) return
  if (!a || !b || a.y !== b.y || a.x >= b.x) return
  for (const c of edge.path) {
    if (c.y > a.y + 2) {
      graph.rowHeight.set(c.y, Math.max(graph.rowHeight.get(c.y) ?? 0, 2))
    }
  }
}

/**
 * The back stroke of a facing pair between a decision and a neighbour that ELK
 * bends beside its target (`bend` past the middle), on a decision with a third
 * edge: it takes its own row beside the forward stroke, with a riser one row
 * long at the target, as mermaid@12.3.0 draws it (#3231). Ceiling: a lone pair
 * keeps the shared stem, and a bigger group the rows `denseFacingPair` gives it.
 */
function hintedBackPair(graph: AsciiGraph, edge: AsciiEdge): boolean {
  const bend = graph.edgeHints?.get(edge)?.bend
  const [f, t] = [edge.from, edge.to]
  if (
    bend === undefined ||
    bend < 0.5 ||
    // The slant ports of ASCII-only borders are not spread yet (`attachesAt`
    // reads only the box-drawing slants), so that charset keeps its lane.
    graph.config.useAscii ||
    f === t ||
    (f.shape !== 'diamond' && t.shape !== 'diamond') ||
    requireGridCoord(f).x <= requireGridCoord(t).x ||
    requireGridCoord(f).y !== requireGridCoord(t).y
  )
    return false
  const between = (o: AsciiEdge): boolean =>
    (o.from === f && o.to === t) || (o.from === t && o.to === f)
  const decision = f.shape === 'diamond' ? f : t
  return (
    graph.edges.filter(between).length === 2 &&
    graph.edges.filter(
      (o) => o.from !== o.to && (o.from === decision || o.to === decision),
    ).length >= 3
  )
}

/**
 * A dense reciprocal group (#2645): three or more unlabeled edges between two
 * neighbours on one row, some each way, as in a multigraph. Mermaid draws
 * every one as a stroke of its own between the facing side faces, so the
 * bottom faces stay free; the strokes take a row each (`allocateFaces`).
 * Ceiling: LR without frames, neighbours with nothing between them.
 *
 * With ELK's hints (PR 4c) any group of two or more whose every edge ELK draws
 * between the facing side faces qualifies, labelled (one line) or not;
 * `hintedOnly` asks for that case alone.
 */
export function denseFacingPair(
  graph: AsciiGraph,
  edge: AsciiEdge,
  hintedOnly = false,
): boolean {
  if (graph.config.graphDirection !== 'LR' || edge.from === edge.to) {
    return false
  }
  const f = edge.from.gridCoord
  const t = edge.to.gridCoord
  if (!f || !t || f.y !== t.y || graph.subgraphs.length > 0) return false
  // A circle's face has one port cell, not a run of them; a diamond's slants
  // give it a run, which only ELK's hints use (#2913).
  const flat = (n: AsciiNode): boolean =>
    n.shape === 'rectangle' ||
    n.shape === 'rounded' ||
    n.shape === 'stadium' ||
    (n.shape === 'diamond' && graph.edgeHints !== undefined)
  if (!flat(edge.from) || !flat(edge.to)) return false
  const lo = Math.min(f.x, t.x)
  const hi = Math.max(f.x, t.x)
  if (
    graph.nodes.some(
      (n) => n.gridCoord?.y === f.y && n.gridCoord.x > lo && n.gridCoord.x < hi,
    )
  ) {
    return false
  }
  const group = graph.edges.filter(
    (o) =>
      o.from !== o.to &&
      ((o.from === edge.from && o.to === edge.to) ||
        (o.from === edge.to && o.to === edge.from)),
  )
  const plain = (o: AsciiEdge): boolean =>
    !o.bundle && !o.clusterSource && !o.clusterTarget
  // #2645, PR 4c: ELK draws every edge of a side-by-side pair as a stroke of its
  // own between the facing side faces, so with its hints that is what the
  // group does, labelled or not.
  const hinted = group.every((o) => {
    const h = graph.edgeHints?.get(o)
    const [s, e] =
      requireGridCoord(o.from).x < requireGridCoord(o.to).x
        ? ['R', 'L']
        : ['L', 'R']
    // ELK puts an end on a diamond's upper or lower slant: still its side face.
    const side = (n: AsciiNode, face: string | undefined, want: string) =>
      face === want || (n.shape === 'diamond' && (face === 'T' || face === 'B'))
    return (
      side(o.from, h?.start.face, s) &&
      side(o.to, h?.end.face, e) &&
      plain(o) &&
      splitLines(o.text).length <= 1
    )
  })
  // A decision joined by three or more edges to one neighbour gives each its own
  // slant (#2913); a pair keeps its shared-stem routing.
  const diamondPair =
    edge.from.shape === 'diamond' || edge.to.shape === 'diamond'
  // ... except a pair whose back stroke ELK bends beside its target (#3231).
  const hintedBack = group.some((o) => hintedBackPair(graph, o))
  return (
    (group.length >= (diamondPair && !hintedBack ? 3 : 2) && hinted) ||
    (!hintedOnly &&
      group.length >= 6 &&
      edge.from.shape === 'rectangle' &&
      edge.to.shape === 'rectangle' &&
      group.some((o) => o.from === edge.from) &&
      group.some((o) => o.to === edge.from) &&
      group.every((o) => o.text.length === 0 && plain(o)))
  )
}

/** A lone self-loop hooked out of the left face and back into it (#3158). */
export function isPlainLeftHook(edge: AsciiEdge): boolean {
  return (
    edge.from === edge.to &&
    !edge.loopNest &&
    edge.path.length === 4 &&
    dirEquals(edge.startDir, Left) &&
    dirEquals(edge.endDir, Left)
  )
}

/** A lone self-loop hooked out of the top face and back into it (#3365). */
export function isPlainTopHook(edge: AsciiEdge): boolean {
  return (
    edge.from === edge.to &&
    !edge.loopNest &&
    edge.path.length === 4 &&
    dirEquals(edge.startDir, Up) &&
    dirEquals(edge.endDir, Up)
  )
}

/**
 * #3364, without a layout: whether the grid line beside `node`'s loop face (the
 * column to its left, or `lr` the row above it) is part of another node's box:
 * a node centred between two neighbours is half a node off their rows.
 */
export function loopLineTaken(
  graph: AsciiGraph,
  node: AsciiNode,
  lr: boolean,
): boolean {
  if (graph.edgeHints) return false
  const axis = lr ? 'y' : 'x'
  const c = requireGridCoord(node)[axis]
  return graph.nodes.some((n) => {
    const before = c - requireGridCoord(n)[axis]
    return before >= 1 && before <= 3
  })
}

/**
 * #3364: whether a hook beside a taken line has only empty space past it: no
 * node in the node's own rows (columns) on that side. Its legs and labels then
 * run out there and the canvas grows to hold them; widening the line would
 * widen the other node's box. Not in a graph with subgraphs, whose frame walls
 * may stand there.
 */
export function hookRunsOut(
  graph: AsciiGraph,
  node: AsciiNode,
  lr: boolean,
): boolean {
  if (graph.subgraphs.length > 0 || !loopLineTaken(graph, node, lr))
    return false
  const c = requireGridCoord(node)
  return !graph.nodes.some((n) => {
    const at = requireGridCoord(n)
    return lr
      ? at.y < c.y && Math.abs(at.x - c.x) <= 2
      : at.x < c.x && Math.abs(at.y - c.y) <= 2
  })
}

/**
 * Whether labelled nested hooks beside `node` would have to widen a column
 * another node's box spans by a label and two legs per hook, and that box with
 * it: a node stands in the node's rows, so they cannot run out past it.
 */
function widensNeighbour(graph: AsciiGraph, node: AsciiNode): boolean {
  const loops = graph.edges.filter((e) => e.from === node && e.to === node)
  return (
    loops.length > 1 &&
    loops.some((e) => e.text !== '') &&
    !hookRunsOut(graph, node, false)
  )
}

/**
 * The face a self-loop hooks out of and back into: ELK's (#2888), or with no
 * layout hints the one mermaid@12.3.0 uses, the left face in a vertical flow
 * and the top face in a horizontal one (#3364).
 */
export function hintedLoopFace(
  graph: AsciiGraph,
  edge: AsciiEdge,
): AsciiFace | undefined {
  if (edge.from !== edge.to) return undefined
  if (!graph.edgeHints) {
    const lr = getEffectiveDirection(graph, edge.from) === 'LR'
    // The hook lies in the two cells of the grid line beside that face that
    // the node's own content spans. Another node's box may include that line
    // (a node centred between two neighbours is half a node off their rows),
    // half a layer away.
    const off =
      loopLineTaken(graph, edge.from, lr) &&
      // An edge can only be routed through the hook's cells.
      (graph.hookOff?.has(edge.from.name) ||
        (!lr && widensNeighbour(graph, edge.from)))
    return off ? undefined : lr ? 'T' : 'L'
  }
  const h = graph.edgeHints.get(edge)
  // A diamond's apex is one cell, too narrow for a hook's two legs.
  return h?.start.face === h?.end.face ? h?.start.face : undefined
}

/**
 * The hooked loops of `edge`'s node on its face, innermost first (ELK nests
 * duplicates: the loop whose ends lie nearest each other is the inner hook).
 */
export function loopNestOf(
  graph: AsciiGraph,
  edge: AsciiEdge,
): { index: number; count: number } {
  const face = hintedLoopFace(graph, edge)
  if (!face) return { index: 0, count: 1 }
  // With no hints the loops nest in the order they were written.
  const span = (e: AsciiEdge): number => {
    const h = graph.edgeHints?.get(e)
    return h ? Math.abs(h.end.order - h.start.order) : 0
  }
  const group = graph.edges
    .filter(
      (e) =>
        e.from === edge.from &&
        e.to === edge.to &&
        hintedLoopFace(graph, e) === face,
    )
    .sort((a, b) => span(a) - span(b))
  return { index: group.indexOf(edge), count: group.length }
}

/**
 * Whether a hinted loop's start takes the low cell of its face in the grid
 * (left on a top face, upper on a left face). ELK's order is in SVG
 * orientation, and RL and BT are flipped after drawing.
 */
export function loopStartsLow(graph: AsciiGraph, edge: AsciiEdge): boolean {
  const h = graph.edgeHints?.get(edge)
  // No layout: mermaid's own order, out of the low cell and back into the
  // next. A loop the layout gave no hint keeps the order it had (#2645).
  if (!h) return !graph.edgeHints
  const flipped =
    graph.parsed?.direction ===
    (h.start.face === 'T' || h.start.face === 'B' ? 'RL' : 'BT')
  return h.start.order <= h.end.order !== flipped
}

const hintedTopLoop = (graph: AsciiGraph, edge: AsciiEdge): boolean =>
  hintedLoopFace(graph, edge) === 'T'

/** A self-loop on a node that ends a `backStraight` pair (#2100). */
function loopOnTop(graph: AsciiGraph, edge: AsciiEdge): boolean {
  if (edge.from !== edge.to) return false
  return graph.edges.some(
    (o) =>
      o.from !== o.to &&
      (o.from === edge.from || o.to === edge.from) &&
      (denseFacingPair(graph, o) ||
        backStraight(graph, o) ||
        graph.edges.some(
          (p) => p.from === o.to && p.to === o.from && backStraight(graph, p),
        )),
  )
}

/**
 * Whether the node's bottom face (in an LR graph) is already used by another
 * edge: a lower neighbour's edge, a reciprocal, or a parallel lane, which all
 * leave or enter by that face. An LR self-loop re-enters there by default, on
 * top of those strokes (#2025); with the bottom taken and the top free it
 * re-enters the top face instead.
 */
function loopEntersTop(
  graph: AsciiGraph,
  edge: AsciiEdge,
  effectiveDir: string,
): boolean {
  const node = edge.from
  if (edge.from !== edge.to || effectiveDir !== 'LR') return false
  if (requireGridCoord(node).y === 0) return false
  const uses = (face: Direction): boolean =>
    graph.edges.some((e) => {
      if (e === edge || e.from === e.to) return false
      if (e.from !== node && e.to !== node) return false
      const lane = e.parallelLane !== undefined && e.parallelLane.index > 0
      const [start, end] = determineStartAndEndDir(e, effectiveDir)
      return (
        (e.from === node &&
          (lane ? dirEquals(Down, face) : dirEquals(start, face))) ||
        (e.to === node && (lane ? dirEquals(Down, face) : dirEquals(end, face)))
      )
    })
  return uses(Down) && !uses(Up)
}

/**
 * Whether `edge` is the forward half of a cluster-boundary cycle (#3034):
 * `X --> B` with `B` inside `S` and `S --> X` leaving the cluster for a target
 * above it (mermaid reverses that edge to break the cycle). Both would take the
 * same two faces and the same cells, so the reroute detours the cycle edge up
 * through the cluster. Mermaid has the forward edge leave `X`'s flow face and
 * enter `B`'s, and the cycle edge go round the cluster's side, so the forward
 * edge keeps the flow faces and leaves the side face of `B` to the cycle edge.
 */
function pairedWithClusterBackEdge(
  graph: AsciiGraph,
  edge: AsciiEdge,
  effectiveDir: string,
): boolean {
  if (effectiveDir === 'LR' || edge.clusterSource || edge.clusterTarget) {
    return false
  }
  if (requireGridCoord(edge.from).y >= requireGridCoord(edge.to).y) return false
  return graph.edges.some(
    (o) =>
      o.clusterSource !== undefined &&
      o.from === edge.to &&
      o.to === edge.from &&
      !graph.clusterExitPlans?.get(o.clusterSource)?.edges.has(o),
  )
}

/**
 * Flow-axis face lanes (#2121). Mermaid draws an edge that runs along the
 * flow between nodes in one column (row, in LR) but not between neighbouring
 * levels on the flow-axis faces: out of the source's face, one gutter cell on,
 * across to a lane in the gutter beside the column (right in TD, below in
 * LR), along the flow, and in at the target's face. A back-edge leaves the near
 * face and enters the far one; a forward skip (`A --> C` over `B`) shares the
 * gutter, its lanes inside the back-edges'. Ports are spread along each face,
 * outer lanes at the outer end, and the horizontal runs of lanes in one
 * gutter row take rows of their own, so nothing crosses.
 */
interface FaceLaneCandidate {
  edge: AsciiEdge
  /** +1 along the flow (forward skip), -1 against it (back-edge). */
  sign: 1 | -1
  vertical: boolean
  /** Grid coordinate along / across the flow, at the source and target. */
  fm: number
  fc: number
  tm: number
  tc: number
}

/** Direction `determinePath` routes `edge` in (a subgraph can override it). */
function effectiveDirection(graph: AsciiGraph, edge: AsciiEdge): string {
  const sourceSg = getNodeSubgraph(graph, edge.from)
  const targetSg = getNodeSubgraph(graph, edge.to)
  return sourceSg && sourceSg === targetSg && sourceSg.direction
    ? sourceSg.direction
    : graph.config.graphDirection
}

/**
 * The edges that take flow-axis face lanes: back-edges between nodes in one
 * column (row, in LR), and forward skips over a level in a column that has
 * one. A reciprocal pair on neighbouring levels is excluded: it is two
 * strokes between the facing faces (#530, #1284). Needs grid coordinates.
 */
function faceLaneCandidates(graph: AsciiGraph): FaceLaneCandidate[] {
  const all: FaceLaneCandidate[] = []
  for (const [i, edge] of graph.edges.entries()) {
    if (edge.from === edge.to || edge.clusterSource || edge.clusterTarget) {
      continue
    }
    if (graph.faceLaneOff?.has(i)) continue
    if (flowLanes.has(edge)) continue
    const dir = effectiveDirection(graph, edge)
    if (dir !== 'TD' && dir !== 'LR') continue
    const vertical = dir === 'TD'
    const f = requireGridCoord(edge.from)
    const t = requireGridCoord(edge.to)
    const [fm, fc, tm, tc] = vertical
      ? [f.y, f.x, t.y, t.x]
      : [f.x, f.y, t.x, t.y]
    if (fc !== tc || fm === tm) continue
    const sign = tm > fm ? 1 : -1
    // #3269: ELK routes it between the facing flow faces of a decision and the
    // node its column strokes run to, where every stroke has a cell of its own.
    const hf =
      columnStrokeNode(graph, edge.from) === edge.to ||
      columnStrokeNode(graph, edge.to) === edge.from
        ? hintedFaces(graph, edge)
        : undefined
    if (
      hf &&
      dirEquals(hf[0], sign === 1 ? Down : Up) &&
      dirEquals(hf[1], sign === 1 ? Up : Down)
    )
      continue
    // Neighbouring levels are 4 grid units apart (3 for the node, 1 gutter).
    if (Math.abs(tm - fm) <= 4) {
      if (sign === 1) continue
      if (graph.edges.some((o) => o.from === edge.to && o.to === edge.from)) {
        continue
      }
    }
    all.push({ edge, sign, vertical, fm, fc, tm, tc })
  }
  const backColumns = new Set(
    all.filter((c) => c.sign === -1).map((c) => `${c.vertical}|${c.fc}`),
  )
  return all.filter(
    (c) => c.sign === -1 || backColumns.has(`${c.vertical}|${c.fc}`),
  )
}

/**
 * Most lane ends any one face of `node` takes, for `spreadCandidates`: the
 * face holds the forward stem and a port per lane on its outer side.
 */
export function faceLaneLoads(graph: AsciiGraph): Map<AsciiNode, number> {
  const faces = new Map<string, number>()
  const bump = (n: AsciiNode, face: string): void => {
    const k = `${n.index}|${face}`
    faces.set(k, (faces.get(k) ?? 0) + 1)
  }
  for (const c of faceLaneCandidates(graph)) {
    bump(c.edge.from, c.sign === 1 ? 'after' : 'before')
    bump(c.edge.to, c.sign === 1 ? 'before' : 'after')
  }
  const out = new Map<AsciiNode, number>()
  for (const n of graph.nodes) {
    const load = Math.max(
      faces.get(`${n.index}|before`) ?? 0,
      faces.get(`${n.index}|after`) ?? 0,
    )
    if (load > 0) out.set(n, load)
  }
  return out
}

/**
 * Plan every flow-axis face lane before any edge is routed (#2121): a gutter
 * lane per edge (forward skips inside back-edges, so the lanes nest), and a
 * row of its own for each horizontal run in a gutter row, with the gutter
 * grown to hold them. Run after node placement and `assignParallelEdgeLanes`.
 */
export function assignFaceLanes(graph: AsciiGraph): void {
  const cands = faceLaneCandidates(graph)
  const columns = new Map<string, FaceLaneCandidate[]>()
  for (const c of cands) {
    const k = `${c.vertical}|${c.fc}`
    columns.set(k, [...(columns.get(k) ?? []), c])
  }
  interface Run {
    c: FaceLaneCandidate
    slot: number
    which: 'dep' | 'arr'
    /** The face the run attaches to lies before the gutter along the flow. */
    upper: boolean
  }
  const gutters = new Map<string, Run[]>()
  for (const list of columns.values()) {
    const ordered = [
      ...list.filter((c) => c.sign === 1),
      ...list.filter((c) => c.sign === -1),
    ]
    ordered.forEach((c, slot) => {
      c.edge.faceLanePlan = { slot, dep: 0, arr: 0 }
      const depG = c.sign === 1 ? c.fm + 3 : c.fm - 1
      const arrG = c.sign === 1 ? c.tm - 1 : c.tm + 3
      for (const [which, g, upper] of [
        ['dep', depG, c.sign === 1],
        ['arr', arrG, c.sign === -1],
      ] as const) {
        const k = `${c.vertical}|${c.fc}|${g}`
        gutters.set(k, [...(gutters.get(k) ?? []), { c, slot, which, upper }])
      }
    })
  }
  for (const [k, runs] of gutters) {
    const g = Number(k.split('|')[2])
    const top = [...runs].filter((r) => r.upper).sort((a, b) => b.slot - a.slot)
    const bottom = [...runs]
      .filter((r) => !r.upper)
      .sort((a, b) => a.slot - b.slot)
    const rows = [...top, ...bottom]
    rows.forEach((r, j) => {
      r.c.edge.faceLanePlan![r.which] = (j - (rows.length - 1) / 2) * 2
    })
    const size = 2 * rows.length + 3
    const sizes = rows[0]!.c.vertical ? graph.rowHeight : graph.columnWidth
    sizes.set(g, Math.max(sizes.get(g) ?? 0, size))
  }
}

/**
 * Note the planned face lanes that did not come out as planned: routed some
 * other way, or run along an edge routed after them (#2121). The caller lays
 * the graph out again without them (`faceLaneOff`), so the room they asked
 * for is not left behind.
 */
export function noteRejectedFaceLanes(graph: AsciiGraph): void {
  for (const [i, e] of graph.edges.entries()) {
    if (!e.faceLanePlan) continue
    if (!e.faceLane || runTaken(graph, e, e.path, true)) {
      graph.faceLaneRejected ??= new Set()
      graph.faceLaneRejected.add(i)
    }
  }
}

function buildFaceLaneRoute(
  graph: AsciiGraph,
  edge: AsciiEdge,
): { path: GridCoord[]; startDir: Direction; endDir: Direction } | null {
  const plan = edge.faceLanePlan
  if (!plan || edge.bundle) return null
  const c = faceLaneCandidates(graph).find((x) => x.edge === edge)
  if (!c) return null
  const { sign, vertical, fm, fc, tm, tc } = c
  const pt = (cross: number, m: number): GridCoord =>
    vertical ? { x: cross, y: m } : { x: m, y: cross }
  const lane = fc + 3 + plan.slot
  const srcFace = sign === 1 ? fm + 2 : fm
  const dstFace = sign === 1 ? tm : tm + 2
  const path = lanePath([
    pt(fc + 1, srcFace),
    pt(fc + 1, srcFace + sign),
    pt(lane, srcFace + sign),
    pt(lane, dstFace - sign),
    pt(tc + 1, dstFace - sign),
    pt(tc + 1, dstFace),
  ])
  if (path.length !== 6) return null
  if (!interiorCellsClearOfNodes(graph, pathCells(path))) return null
  if (runTaken(graph, edge, path, true)) return null
  const [out, into] =
    sign === 1
      ? vertical
        ? [Down, Up]
        : [Right, Left]
      : vertical
        ? [Up, Down]
        : [Left, Right]
  return { path, startDir: out, endDir: into }
}

// ============================================================================
// Same-pair groups on the flow faces (TD)
// ============================================================================

/**
 * One edge of a TD group of 4+ edges between two stacked nodes (forward and
 * back together). Mermaid gives each its own port, the same cell on both
 * faces, and a Z: down from the port to a jog row, across to a lane beside
 * the group, along it (the label sits there), and back across to the port.
 * Lanes lie both sides of the centre; the outermost edge jogs nearest the
 * nodes, so the left and right jogs share rows and nothing crosses.
 */
export interface FlowLane {
  /** Port offset from the nodes' centre column, the same on both faces. */
  dx: number
  /** Lane offset from the centre column (equals `dx` for a straight edge). */
  lane: number
  /** 1 = outermost (jogs nearest the nodes); 0 for a straight edge. */
  level: number
  /** Jog levels either side of the label rows, and the label rows' count. */
  levels: number
  labelRows: number
  /** Row of its label below the first label row; undefined centres it in the rows. */
  row: number | undefined
  lines: readonly string[]
}

const flowLanes = new WeakMap<AsciiEdge, FlowLane>()

/** The planned flow-face lane of `edge`, if it is in a same-pair group. */
export function flowLaneOf(edge: AsciiEdge): FlowLane | undefined {
  return flowLanes.get(edge)
}

/** Edges needed in one stacked pair before they take flow-face lanes. */
const FLOW_LANE_MIN = 4

/** Whether a group's nodes and neighbours leave the facing faces and the sides clear. */
function flowLaneRoom(
  graph: AsciiGraph,
  group: readonly AsciiEdge[],
  upper: AsciiNode,
  lower: AsciiNode,
): boolean {
  const u = requireGridCoord(upper)
  const l = requireGridCoord(lower)
  if (u.x !== l.x || l.y - u.y !== 4) return false
  if (getNodeSubgraph(graph, upper) || getNodeSubgraph(graph, lower)) {
    return false
  }
  // Lanes run beside both nodes: no other node on their rows.
  for (const n of graph.nodes) {
    if (n === upper || n === lower) continue
    const c = requireGridCoord(n)
    if (c.y <= l.y + 2 && c.y + 2 >= u.y) return false
  }
  // Nothing else may use the facing faces.
  for (const e of graph.edges) {
    if (group.includes(e)) continue
    for (const [node, away] of [
      [upper, -1],
      [lower, 1],
    ] as const) {
      if (e.from !== node && e.to !== node) continue
      if (e.from === e.to) return false
      const far = requireGridCoord(e.from === node ? e.to : e.from)
      if (Math.sign(far.y - requireGridCoord(node).y) !== away) return false
    }
  }
  return true
}

/**
 * Plan the flow-face lanes of every stacked pair joined by 4+ edges that
 * `spreadsOnFaces` does not already draw side by side, and make room: the
 * faces one cell per port, the gap rows for the jogs and labels, and the
 * right-hand margin for the lanes. Run after `setColumnWidth`.
 */
export function assignFlowLanes(graph: AsciiGraph): void {
  if (graph.config.graphDirection !== 'TD') return
  const pairs = new Map<string, AsciiEdge[]>()
  for (const e of graph.edges) {
    if (e.from === e.to || e.clusterSource || e.clusterTarget) continue
    const key = [e.from.index, e.to.index].sort((a, b) => a - b).join('|')
    pairs.set(key, [...(pairs.get(key) ?? []), e])
  }
  for (const group of pairs.values()) {
    // Three edges whose labels are too wide to sit beside their strokes
    // (`labelsFitBesideStrokes`) take the lanes too (#2736).
    const min = labelsFitBesideStrokes(group) ? FLOW_LANE_MIN : 3
    if (group.length < min || spreadsOnFaces(graph, group)) continue
    const first = group[0]!
    const [upper, lower] =
      requireGridCoord(first.from).y < requireGridCoord(first.to).y
        ? [first.from, first.to]
        : [first.to, first.from]
    if (!flowLaneRoom(graph, group, upper, lower)) continue
    planFlowLanes(graph, group, upper)
  }
}

function planFlowLanes(
  graph: AsciiGraph,
  group: readonly AsciiEdge[],
  upper: AsciiNode,
): void {
  // Forward edges first, then back edges: one port order on both faces.
  const ordered = [
    ...group.filter((e) => e.from === upper),
    ...group.filter((e) => e.from !== upper),
  ]
  const n = ordered.length
  const fc = requireGridCoord(upper).x
  const fm = requireGridCoord(upper).y
  const width = Math.max(graph.columnWidth.get(fc + 1) ?? 0, 2 * n - 1)
  graph.columnWidth.set(fc + 1, width)

  const lines = ordered.map((e) => splitLines(e.text))
  const wide = lines.map((ls) => Math.max(1, ...ls.map((l) => displayWidth(l))))
  const dx = ordered.map((_, i) => (i - (n - 1) / 2) * 2)
  // The middle one (two, for an even group) runs straight down its port.
  const lo = Math.ceil(n / 2) - 1
  const hi = Math.floor(n / 2)
  // A label of width w centred on x covers x - floor(w/2) .. x + ceil(w/2) - 1.
  const left = (i: number, x: number): number => x - Math.floor(wide[i]! / 2)
  const right = (i: number, x: number): number =>
    x + Math.ceil(wide[i]! / 2) - 1
  const lane = [...dx]
  let bound = Math.min(...[lo, hi].map((i) => left(i, dx[i]!)))
  for (let i = lo - 1; i >= 0; i--) {
    // Lanes sit clear of the ports and of the label beside them.
    const x = Math.min(
      i === lo - 1 ? dx[0]! - 1 : Infinity,
      bound - 2 - Math.ceil(wide[i]! / 2) + 1,
    )
    lane[i] = x
    bound = left(i, x)
  }
  bound = Math.max(...[lo, hi].map((i) => right(i, dx[i]!)))
  for (let i = hi + 1; i < n; i++) {
    const x = Math.max(
      i === hi + 1 ? dx[n - 1]! + 1 : -Infinity,
      bound + 2 + Math.floor(wide[i]! / 2),
    )
    lane[i] = x
    bound = right(i, x)
  }
  const levels = Math.max(lo, n - 1 - hi)
  // Two straight strokes a port apart: their labels take a row each.
  const stagger = lo !== hi && right(lo, dx[lo]!) + 2 > left(hi, dx[hi]!)
  const labelRows = Math.max(
    1,
    ...lines.map((ls) => ls.length),
    stagger ? lines[lo]!.length + lines[hi]!.length : 0,
  )
  ordered.forEach((e, i) => {
    const level = i < lo ? i + 1 : i > hi ? n - i : 0
    flowLanes.set(e, {
      dx: dx[i]!,
      lane: lane[i]!,
      level,
      levels,
      labelRows,
      row:
        stagger && i === lo
          ? 0
          : stagger && i === hi
            ? lines[lo]!.length
            : undefined,
      lines: lines[i]!,
    })
    e.parallelLane = { index: i, total: n, usedOffsets: new Set() }
  })

  // A stroke row, the jog rows, the label rows, then the same back down.
  const rows = 2 * (levels + 1) + labelRows + 1
  const gap = fm + 3
  graph.rowHeight.set(gap, Math.max(graph.rowHeight.get(gap) ?? 0, rows))
  // The lanes may reach past the nodes' right border.
  const reach = Math.max(...ordered.map((_, i) => right(i, lane[i]!)))
  const beyond = reach - (width - Math.floor(width / 2)) + 1
  const at = fc + 3
  graph.columnWidth.set(at, Math.max(graph.columnWidth.get(at) ?? 0, beyond))
}

/**
 * `edge`'s drawn polyline, source to target, for a planned flow-face lane:
 * straight down (up, for a back edge) its port, or the Z described at
 * `FlowLane`. Undefined for any other edge.
 */
export function flowLanePolyline(
  graph: AsciiGraph,
  edge: AsciiEdge,
): { x: number; y: number }[] | undefined {
  const plan = flowLanes.get(edge)
  if (!plan) return undefined
  const a = requireGridCoord(edge.from)
  const b = requireGridCoord(edge.to)
  const up = a.y > b.y
  const [top, bottom] = up ? [b, a] : [a, b]
  const cx = gridToDrawingCoord(graph, { x: top.x + 1, y: top.y }).x
  const yTop = gridToDrawingCoord(graph, { x: top.x + 1, y: top.y + 2 }).y
  const yBottom = gridToDrawingCoord(graph, { x: bottom.x + 1, y: bottom.y }).y
  const x = cx + plan.dx
  const down: { x: number; y: number }[] = [{ x, y: yTop }]
  if (plan.level > 0) {
    const rows = yBottom - yTop - 1
    const jogTop = yTop + plan.level + 1
    const jogBottom = yTop + rows - plan.level - 1
    const lane = cx + plan.lane
    down.push(
      { x, y: jogTop },
      { x: lane, y: jogTop },
      { x: lane, y: jogBottom },
      { x, y: jogBottom },
    )
  }
  down.push({ x, y: yBottom })
  return up ? down.reverse() : down
}

/** Where a planned flow-face lane's label goes: on its lane, in the label rows. */
export function flowLaneLabel(
  graph: AsciiGraph,
  edge: AsciiEdge,
): { x: number; y: number; text: string }[] | undefined {
  const plan = flowLanes.get(edge)
  if (!plan) return undefined
  const a = requireGridCoord(edge.from)
  const b = requireGridCoord(edge.to)
  const top = a.y > b.y ? b : a
  const cx = gridToDrawingCoord(graph, { x: top.x + 1, y: top.y }).x
  const yTop = gridToDrawingCoord(graph, { x: top.x + 1, y: top.y + 2 }).y
  const start =
    yTop +
    plan.levels +
    2 +
    (plan.row ?? Math.floor((plan.labelRows - plan.lines.length) / 2))
  return plan.lines.map((text, i) => ({
    x: cx + plan.lane - Math.floor(displayWidth(text) / 2),
    y: start + i,
    text,
  }))
}

const FACE_DIR: Record<AsciiFace, Direction> = {
  T: Up,
  B: Down,
  L: Left,
  R: Right,
}

/**
 * A same-pair group running over more than a layer, back (#2902) or
 * forward (#2919): ELK gives each edge its own faces, where a neighbour group
 * keeps its lanes together (`assignParallelEdgeLanes`).
 */
function farGroup(graph: AsciiGraph, edge: AsciiEdge): boolean {
  const axis = graph.config.graphDirection === 'LR' ? 'x' : 'y'
  return (
    Math.abs(
      requireGridCoord(edge.from)[axis] - requireGridCoord(edge.to)[axis],
    ) > 4 &&
    // A diamond's side face is a slant: the lanes' ports there are not drawn yet.
    edge.from.shape !== 'diamond' &&
    edge.to.shape !== 'diamond'
  )
}

/**
 * A decision with four or more edges besides its loops gives each of them a cell
 * of its slants, so its neighbour groups take ELK's faces too (#2919); a lone
 * pair keeps its shared stem.
 */
function crowdedDecision(graph: AsciiGraph, edge: AsciiEdge): boolean {
  return [edge.from, edge.to].some(
    (n) =>
      n.shape === 'diamond' &&
      graph.edges.filter((e) => e.from !== e.to && (e.from === n || e.to === n))
        .length >= 4,
  )
}

/**
 * A back edge in a horizontal flow as ELK draws it (`AsciiEdgeHint.bend` at or
 * past the middle): a short jog off the source, the long run on a row of its
 * own, and the riser in the gutter beside the target's face. The search takes
 * the shortest route, which puts the riser beside the source and the run on the
 * target's row. `from` leaves a left face and `to` is a right face; the least
 * detour whose three legs are free and whose riser is the longer of the two
 * vertical legs, or `null` when there is none.
 */
function riserBesideTarget(
  graph: AsciiGraph,
  edge: AsciiEdge,
  from: GridCoord,
  to: GridCoord,
): GridCoord[] | null {
  // Cells other edges already run along, with the axes they run on there (both
  // at a corner): the route keeps off them, except to cross a straight stroke
  // square on, as a connector crossing another reads as two. Its two port
  // cells, one off each face, are shared with the edges on the same port
  // (port-offsets.ts draws them apart).
  const taken = new Map<string, Set<'x' | 'y'>>()
  for (const o of graph.edges) {
    if (o === edge || o.from !== edge.from) continue
    const cells = pathCells(o.path)
    for (let i = 1; i < cells.length - 1; i++) {
      const p = cells[i - 1]!
      const n = cells[i + 1]!
      const axes = taken.get(gridKey(cells[i]!)) ?? new Set<'x' | 'y'>()
      if (p.x !== n.x) axes.add('x')
      if (p.y !== n.y) axes.add('y')
      taken.set(gridKey(cells[i]!), axes)
    }
  }
  const riser = to.x + 1
  const rows = graph.nodes.map((n) => requireGridCoord(n).y)
  const top = Math.min(...rows)
  const bottom = Math.max(...rows) + 8
  let best: GridCoord[] | null = null
  let bestCost = Infinity
  for (let jog = from.x - 1; jog > riser; jog--) {
    const ports = new Set([
      gridKey({ x: from.x - 1, y: from.y }),
      gridKey({ x: jog, y: from.y }),
      gridKey({ x: riser, y: to.y }),
    ])
    for (let row = top; row <= bottom; row++) {
      const rise = Math.abs(row - to.y)
      const drop = Math.abs(row - from.y)
      if (rise <= drop || drop === 0) continue
      const cost = rise + drop + drop / 100 + (from.x - 1 - jog) / 10
      if (cost >= bestCost) continue
      const path = mergePath([
        from,
        { x: jog, y: from.y },
        { x: jog, y: row },
        { x: riser, y: row },
        { x: riser, y: to.y },
        to,
      ])
      const cells = pathCells(path)
      const corners = new Set(path.map(gridKey))
      if (
        cells.slice(1, -1).every((c, i) => {
          const k = gridKey(c)
          if (ports.has(k)) return true
          if (!isFree(graph.grid, c)) return false
          const axes = taken.get(k)
          if (!axes) return true
          const p = cells[i]!
          const n = cells[i + 2]!
          // Straight through, on the one axis the other edges do not use.
          return !corners.has(k) && !axes.has(p.x !== n.x ? 'x' : 'y')
        })
      ) {
        best = path
        bestCost = cost
      }
    }
  }
  return best
}

/**
 * A forward edge across more than one layer as ELK draws it (`AsciiEdgeHint.bend`
 * past the middle): its run along the source's row and the drop in the last
 * gutter column, beside the target, where the search puts it in the first,
 * beside the source. The column nearest the target whose two legs are free, or
 * `null` when there is none.
 */
function dropBesideTarget(
  graph: AsciiGraph,
  edge: AsciiEdge,
  from: GridCoord,
  to: GridCoord,
): GridCoord[] | null {
  // Cells other edges of this source already run along: a stroke laid over one
  // reads as one connector (the source's own port cell is shared). The run
  // along the source's own row is the exception: siblings leave one port on
  // that row and part where each turns, as mermaid@12.3.0 draws `Edges Into
  // and Out of Subgraphs` C->W and C->X, which drop in one column, one up and
  // one down (#3232). The owner of the cell (16,7) there is C->X's own corner.
  const taken = new Set(
    graph.edges.flatMap((o) =>
      o === edge || o.from !== edge.from
        ? []
        : pathCells(o.path).slice(1, -1).map(gridKey),
    ),
  )
  // One cell short of the face: the last leg carries the arrowhead.
  for (let col = to.x - 2; col > from.x + 1; col--) {
    const path = mergePath([
      from,
      { x: col, y: from.y },
      { x: col, y: to.y },
      to,
    ])
    const cells = pathCells(path)
    if (
      cells
        .slice(1, -1)
        .every(
          (c) =>
            (c.x === from.x + 1 && c.y === from.y) ||
            (isFree(graph.grid, c) &&
              (!taken.has(gridKey(c)) || c.y === from.y)),
        )
    )
      return path
  }
  return null
}

/**
 * A lane of a far same-pair group whose ends sit on different rows (columns in
 * a vertical flow). Offset lanes measure from the source's row, so they cannot
 * run beside the first route; such a lane takes the same hinted Z and
 * `planJogRows` (port-offsets.ts) gives each its own bend row or column.
 */
function hintedZLane(graph: AsciiGraph, edge: AsciiEdge): boolean {
  const lr = graph.config.graphDirection === 'LR'
  const cross = lr ? 'y' : 'x'
  if (edge.parallelLane === undefined || edge.clusterSource) return false
  // #3269: out of the flow face of a decision with column strokes every stroke
  // has a cell of its own (`spreadDiamondFaces`, port-offsets.ts), so a
  // duplicate takes the first one's route, straight or bent, on its own cells.
  const hf = hintedFaces(graph, edge)
  if (
    edge.to.shape !== 'diamond' &&
    columnStrokeNode(graph, edge.from) !== undefined &&
    hf !== undefined &&
    dirEquals(hf[0], Down)
  )
    return true
  return (
    // A diamond's side faces are slants: the Z's ports there are not drawn yet.
    edge.from.shape !== 'diamond' &&
    edge.to.shape !== 'diamond' &&
    requireGridCoord(edge.from)[cross] !== requireGridCoord(edge.to)[cross]
  )
}

/**
 * The first edge of the same-pair group `edge` is a later lane of, when the two
 * nodes are in neighbouring layers of a vertical flow, in different columns,
 * and both ELK and the grid draw the first edge as a Z out of the flow face into
 * the facing one (#3346). mermaid@12.3.0 draws every edge of such a group as a
 * Z of its own, so the lane takes that route too (`planJogRows`,
 * port-offsets.ts, gives each its own bend row). An offset lane has no room
 * between neighbouring layers: it runs out along the gap's row and folds back
 * over itself, under whichever edge runs there next. Undefined for any other
 * edge.
 */
function nearZLead(graph: AsciiGraph, edge: AsciiEdge): AsciiEdge | undefined {
  // Asked only of a hinted edge (`hintedFaces`, `determinePath`).
  const hints = graph.edgeHints!
  const h = hints.get(edge)
  const lane = edge.parallelLane
  if (
    graph.config.graphDirection === 'LR' ||
    !lane ||
    lane.index === 0 ||
    h?.start.face !== 'B' ||
    h.end.face !== 'T' ||
    edge.clusterSource !== undefined ||
    // A diamond's side faces are slants: the Z's ports there are not drawn.
    edge.from.shape === 'diamond' ||
    edge.to.shape === 'diamond' ||
    requireGridCoord(edge.from).x === requireGridCoord(edge.to).x ||
    farGroup(graph, edge)
  )
    return undefined
  const group = graph.edges.filter(
    (o) => o.parallelLane?.usedOffsets === lane.usedOffsets,
  )
  const lead = group.find((o) => o.parallelLane!.index === 0)
  // Not where the two bend on different sides of the middle in ELK's routes:
  // a label on the one would lie over the other's bend. Nor where a back edge
  // ends on the source's flow face: its port there is not placed with theirs.
  // (An edge ELK draws straight has no bend: `undefined >= 0.5` is false.)
  const sides = new Set(group.map((o) => Number(hints.get(o)?.bend) >= 0.5))
  const backEnd = graph.edges.some(
    (o) =>
      o.to === edge.from && o.from !== o.to && hints.get(o)?.end.face === 'B',
  )
  // Nor where a labelled one's leg stands in the first grid column: its label,
  // centred on the stroke, has no room on the canvas's left and is pushed onto
  // the other's bend.
  const atEdge = group.some(
    (o) =>
      o.text.length > 0 &&
      Math.min(requireGridCoord(o.from).x, requireGridCoord(o.to).x) === 0,
  )
  // Nor where ELK bends one within a tenth of the middle: the rows of the gap
  // cannot be relied on to put its bend on the side its label is laid out for.
  const nearMiddle = group.some(
    (o) => Math.abs(Number(hints.get(o)?.bend) - 0.5) < 0.1,
  )
  if (sides.size > 1 || backEnd || atEdge || nearMiddle) return undefined
  return lead &&
    group.length <= NEAR_Z_GROUP &&
    lead.from === edge.from &&
    lead.path.length === 4 &&
    dirEquals(lead.startDir, Down) &&
    dirEquals(lead.endDir, Up)
    ? lead
    : undefined
}
const NEAR_Z_GROUP = 2

/**
 * One of a same-pair group of back edges that goes round the far side of the
 * node between its ends (#3318). That node hangs straight under the target (so
 * a vertical flow: a layered layout puts no edge inside a layer). ELK ends this
 * edge on the side of the stroke down to that node that looks away from the
 * source, and a sibling on the near side, which keeps the hinted Z.
 * mermaid@12.3.0 draws such a duplicate pair one each side of the node.
 * `'margin'` when the far side is off the grid (a first column): the layout is
 * redone with a margin column.
 * `planJogRows` (port-offsets.ts) gives both of its Zs a bend row.
 */
function farSideBackRoute(
  graph: AsciiGraph,
  edge: AsciiEdge,
): GridCoord[] | 'margin' | undefined {
  const hints = graph.edgeHints
  const h = hints?.get(edge)
  if (h?.start.face !== 'T' || h.end.face !== 'B' || !hintedZLane(graph, edge))
    return undefined
  const a = requireGridCoord(edge.from)
  const b = requireGridCoord(edge.to)
  const side = Math.sign(a.x - b.x)
  // Which side of the straight stroke out of the target's flow face, down to a
  // node between the two ends, ELK ends `o` on: 1 the far side, -1 the near.
  const sideOf = (o: AsciiEdge): number =>
    Math.max(
      -1,
      ...graph.edges.map((s) => {
        const sh = hints!.get(s)
        const c = requireGridCoord(s.to)
        return s.from === edge.to &&
          sh?.start.face === 'B' &&
          c.x === b.x &&
          c.y > b.y &&
          c.y < a.y
          ? Math.sign(sh.start.order - hints!.get(o)!.end.order) * side
          : -1
      }),
    )
  const group = graph.edges.filter(
    (o) => o.from === edge.from && o.to === edge.to,
  )
  // `sideOf` reads each member's hint: a provider that hints only some of the
  // group leaves it on the hinted route.
  if (group.some((o) => !hints!.has(o))) return undefined
  // One edge each side: two on the far side would share this one route.
  if (sideOf(edge) !== 1 || group.filter((o) => sideOf(o) === 1).length !== 1)
    return undefined
  const col = side > 0 ? b.x - 1 : b.x + 3
  if (col < 0) return 'margin'
  const path = [
    { x: a.x + 1, y: a.y },
    { x: a.x + 1, y: a.y - 1 },
    { x: col, y: a.y - 1 },
    { x: col, y: b.y + 3 },
    { x: b.x + 1, y: b.y + 3 },
    { x: b.x + 1, y: b.y + 2 },
  ]
  // Only the two port cells may lie in a node's block.
  return pathCells(path).filter((c) =>
    graph.nodes.some((n) => isCellInNodeBlock(n, c)),
  ).length === 2
    ? path
    : undefined
}

/**
 * Where the label of an edge of a pair round a node goes (`farSideBackRoute`):
 * the edge's longest vertical run, which is the one past that node. For the
 * far-side route that is its far column; its sibling leaves the same top face,
 * so it has one too. Undefined for an edge of any other group.
 */
function besideNodeRun(
  graph: AsciiGraph,
  edge: AsciiEdge,
): [GridCoord, GridCoord] | undefined {
  if (
    !graph.edges.some(
      (o) => o.farSideBack && o.from === edge.from && o.to === edge.to,
    )
  )
    return undefined
  const runs = edge.path
    .slice(1)
    .map((q, i): [GridCoord, GridCoord] => [edge.path[i]!, q])
    .filter(([p, q]) => p.x === q.x)
  return runs.reduce((a, b) =>
    Math.abs(b[0].y - b[1].y) > Math.abs(a[0].y - a[1].y) ? b : a,
  )
}

/**
 * ELK ends of `edge`'s group on a face of `node`, counting every edge ELK routes
 * onto that face.
 */
function hintedEnds(
  graph: AsciiGraph,
  node: AsciiNode,
  face: AsciiFace,
): number {
  return graph.edges.reduce((n, o) => {
    const oh = graph.edgeHints?.get(o)
    return (
      n +
      Number(o.from === node && oh?.start.face === face) +
      Number(o.to === node && oh?.end.face === face)
    )
  }, 0)
}

/**
 * A neighbour group whose ELK face holds more ends than a face's three cells:
 * the lane router would spill the siblings onto the side faces, where ELK keeps
 * them all on the one face, so the group takes ELK's faces (#2919).
 */
function overflowsFace(graph: AsciiGraph, edge: AsciiEdge): boolean {
  const h = graph.edgeHints?.get(edge)
  return (
    h !== undefined &&
    // Labels on a hinted lane group are not placed yet (#2919): they stay on lanes.
    !graph.edges.some(
      (o) =>
        o.parallelLane?.usedOffsets === edge.parallelLane?.usedOffsets &&
        o.text,
    ) &&
    (hintedEnds(graph, edge.from, h.start.face) > 3 ||
      hintedEnds(graph, edge.to, h.end.face) > 3)
  )
}

/**
 * A forward edge made the lane sibling of a back edge between the same two
 * nodes (`n1 --> n0` declared before `n0 --> n1`), where the back edge did not
 * take the gap between them: the lane exists to keep off the lead's direct
 * route, and here that route is free. Kept a lane, the forward edge of two
 * adjacent nodes folds back over its own path (#3302). Without hints only: ELK's
 * faces place a hinted group.
 */
function leadWentRound(graph: AsciiGraph, edge: AsciiEdge): boolean {
  const lane = edge.parallelLane
  if (!lane || lane.index === 0 || graph.edgeHints) return false
  const axis = graph.config.graphDirection === 'LR' ? 'x' : 'y'
  const from = requireGridCoord(edge.from)
  if (requireGridCoord(edge.to)[axis] <= from[axis]) return false
  const lead = graph.edges.find(
    (o) =>
      o.parallelLane?.usedOffsets === lane.usedOffsets &&
      o.parallelLane.index === 0,
  )
  if (!lead || lead.from !== edge.to || lead.path.length === 0) return false
  // The cell beside the source's flow face, where a direct route starts.
  const gap = { x: from.x + 1, y: from.y + 1 }
  gap[axis] += 2
  return !pathCells(lead.path).some((c) => c.x === gap.x && c.y === gap.y)
}

/**
 * ELK's flow faces for a parallel-lane sibling whose grid faces (`preferredDir`)
 * lie on the other axis (a diagonal pair): out of the flow face, into the
 * target's opposite one. Undefined without a hint, or when the hint is not
 * that pair.
 */
function flowFaceHint(
  graph: AsciiGraph,
  edge: AsciiEdge,
  preferredDir: Direction,
): [Direction, Direction] | undefined {
  const h = graph.edgeHints?.get(edge)
  if (!h || edge.from === edge.to) return undefined
  const lr = graph.config.graphDirection === 'LR'
  const [out, into] = lr ? (['R', 'L'] as const) : (['B', 'T'] as const)
  const flowAxis = lr ? 'x' : 'y'
  if (h.start.face !== out || h.end.face !== into) return undefined
  // Only the diagonal pair: the grid's own faces are not on the flow axis.
  if (preferredDir[flowAxis] !== 1) return undefined
  return [FACE_DIR[out], FACE_DIR[into]]
}

/** The faces ELK's route leaves and enters by, as grid directions, or undefined without a hint. */
function hintedFaces(
  graph: AsciiGraph,
  edge: AsciiEdge,
): [Direction, Direction] | undefined {
  const h = graph.edgeHints?.get(edge)
  const lr = graph.config.graphDirection === 'LR'
  if (
    !h ||
    edge.from === edge.to ||
    (edge.parallelLane &&
      !edge.clusterSource &&
      !farGroup(graph, edge) &&
      !nearZLead(graph, edge) &&
      !crowdedDecision(graph, edge) &&
      !overflowsFace(graph, edge)) ||
    edge.clusterTarget
  )
    return undefined
  // A cluster exit takes ELK's faces only on the flow axis, out of the frame's
  // flow face into the far one: a back or side route round the frame keeps the
  // grid's, which draws it as Mermaid does (#3034).
  if (edge.clusterSource) {
    const [out, into, axis] = lr
      ? (['R', 'L', 'x'] as const)
      : (['B', 'T', 'y'] as const)
    if (
      h.start.face !== out ||
      h.end.face !== into ||
      requireGridCoord(edge.to)[axis] <= requireGridCoord(edge.from)[axis]
    )
      return undefined
  }
  // ELK's top or bottom start on an LR decision is a slant: its right face, one
  // cell of its own (#2913).
  const slant =
    lr &&
    edge.from.shape === 'diamond' &&
    (h.start.face === 'T' || h.start.face === 'B')
  // In TD and BT ELK's left or right start on a decision is its lower slant: the
  // bottom face, on a cell of its own (#2919).
  const side =
    !lr &&
    edge.from.shape === 'diamond' &&
    (h.start.face === 'L' || h.start.face === 'R')
  return [
    slant ? Right : side ? Down : FACE_DIR[h.start.face],
    FACE_DIR[h.end.face],
  ]
}

/**
 * Determine the path for an edge by trying two candidate routes (preferred + alternative)
 * and picking the shorter one. Sets edge.path, edge.startDir, edge.endDir.
 *
 * When both A* paths fail (common for edges crossing subgraph boundaries), falls back
 * to a direct path using the start/end points. This ensures edges always have a path
 * for arrowhead rendering.
 *
 * Uses the effective direction for edge routing, respecting subgraph direction overrides
 * when both source and target are in the same subgraph.
 */
/**
 * A TD edge from a fan-out source (two or more distinct targets) to a child
 * diagonally below it, outside any subgraph: it takes the flow faces.
 */
export function leavesFlowFace(
  graph: AsciiGraph,
  edge: AsciiEdge,
  effectiveDir: string,
): boolean {
  return flowFanOut(graph, edge, effectiveDir, false)
}

/** LR mirror of `leavesFlowFace`: out of the right face, into the left. */
export function leavesRightFace(
  graph: AsciiGraph,
  edge: AsciiEdge,
  effectiveDir: string,
): boolean {
  return flowFanOut(graph, edge, effectiveDir, true)
}

function flowFanOut(
  graph: AsciiGraph,
  edge: AsciiEdge,
  effectiveDir: string,
  lr: boolean,
): boolean {
  if ((effectiveDir === 'LR') !== lr || edge.from === edge.to) return false
  // A centred fan-out/fan-in already leaves and enters by the flow faces.
  if (lr && (edge.from.fanOutCentered || edge.to.fanInCentered)) return false
  if (edge.clusterSource || edge.clusterTarget) return false
  const a = requireGridCoord(edge.from)
  const b = requireGridCoord(edge.to)
  if (lr ? b.x <= a.x || b.y === a.y : b.y <= a.y || b.x === a.x) return false
  // A reciprocal pair keeps the paired routing of #1349 / #530.
  if (graph.edges.some((o) => o.from === edge.to && o.to === edge.from)) {
    return false
  }
  // #2660: a TD fan-out inside one subgraph fans like any other; LR and an edge
  // crossing a subgraph border keep their own routing.
  const sgFrom = getNodeSubgraph(graph, edge.from)
  const sgTo = getNodeSubgraph(graph, edge.to)
  if ((sgFrom || sgTo) && (lr || sgFrom !== sgTo)) return false
  const out = graph.edges.filter((o) => o.from === edge.from)
  // A self-loop or a reciprocal edge at the source keeps the routing it was
  // laid out with (#2025-#2030, #1349).
  if (
    lr &&
    out.some(
      (o) =>
        o.to === edge.from ||
        graph.edges.some((r) => r.from === o.to && r.to === o.from),
    )
  ) {
    return false
  }
  // Two targets on this edge's side with different line styles would share the
  // bar column, and one edge would show the other's glyphs on the shared rows.
  const mine = Math.sign(b.y - a.y)
  const styles = new Set(
    out
      .filter((o) => Math.sign(requireGridCoord(o.to).y - a.y) === mine)
      .map((o) => o.style),
  )
  if (lr && styles.size > 1) return false
  return new Set(out.map((o) => o.to)).size > 1
}

/**
 * The start and end faces of a back edge whose reverse edge has another line style, off
 * the grid's own diagonal (a shared row or column keeps its own routes): the
 * face looking at the target, into the face looking back. Undefined otherwise.
 */
function reciprocalBackFaces(
  graph: AsciiGraph,
  edge: AsciiEdge,
  dir: string,
): [Direction, Direction] | undefined {
  if (edge.from === edge.to || edge.clusterSource || edge.clusterTarget) {
    return undefined
  }
  if (getNodeSubgraph(graph, edge.from) || getNodeSubgraph(graph, edge.to)) {
    return undefined
  }
  if (
    !graph.edges.some(
      (o) =>
        o !== edge &&
        o.from === edge.to &&
        o.to === edge.from &&
        // A pair of one style may share cells (port-offsets.ts draws it
        // apart, #1349); two styles cannot, so each takes a route of its own.
        o.style !== edge.style,
    )
  ) {
    return undefined
  }
  const a = requireGridCoord(edge.from)
  const b = requireGridCoord(edge.to)
  if (a.x === b.x || a.y === b.y) return undefined
  if (dir === 'TD' && b.y < a.y) return [Up, Down]
  if (dir === 'BT' && b.y > a.y) return [Down, Up]
  if (dir === 'LR' && b.x < a.x) return [Left, Right]
  if (dir === 'RL' && b.x > a.x) return [Right, Left]
  return undefined
}

/**
 * #3295: a cluster's exit and the edge back from its target (`S --> C` +
 * `C --> S`) in a horizontal flow, with `C` on the stand-in's row past the
 * frame's flow-side wall and nothing between. mermaid@12.3.0 draws both
 * between the wall and `C`'s facing side; whichever is routed second is a lane
 * sibling here, which goes under the row and round the frame. Returns the
 * faces of the stroke between the facing sides, or undefined for any other
 * edge. port-offsets.ts gives each of the two its own row.
 */
function clusterPairFaces(
  graph: AsciiGraph,
  edge: AsciiEdge,
  dir: string,
): [Direction, Direction] | undefined {
  const sg = edge.clusterTarget ?? edge.clusterSource
  const box = sg && clusterGridBox(sg)
  if (dir !== 'LR' || !box || edge.clusterFan) return undefined
  const [inner, outer] = edge.clusterTarget
    ? [edge.to, edge.from]
    : [edge.from, edge.to]
  const [a, b] = [requireGridCoord(inner), requireGridCoord(outer)]
  if (a.y !== b.y || b.x <= box.maxX) return undefined
  const twin = graph.edges.some(
    (o) =>
      o !== edge &&
      o.from === edge.to &&
      o.to === edge.from &&
      (edge.clusterTarget ? o.clusterSource : o.clusterTarget) === sg,
  )
  if (!twin) return undefined
  return edge.clusterTarget ? [Left, Right] : [Right, Left]
}

export function determinePath(graph: AsciiGraph, edge: AsciiEdge): void {
  routePath(graph, edge)
  const z = decisionColumnZ(graph, edge)
  edge.cellZ = z !== undefined
  if (z) edge.path = z
}

/**
 * #3269: the node a crowded decision's column strokes run to, in a hinted
 * vertical flow: the node in the decision's grid column, two or more layers
 * below it, with two or more edges between the two (either way). ELK has those
 * edges side by side along the decision's lower half (no other end between
 * them), and nothing else on the node's facing face: each stroke then has a
 * cell of its own at both ends. Undefined when `d` is no such decision.
 */
export function columnStrokeNode(
  graph: AsciiGraph,
  d: AsciiNode,
): AsciiNode | undefined {
  const a = d.gridCoord
  const hints = graph.edgeHints
  const at = graph.edges.filter(
    (e) => e.from !== e.to && (e.from === d || e.to === d),
  )
  if (
    graph.config.graphDirection === 'LR' ||
    !hints ||
    d.shape !== 'diamond' ||
    !a ||
    at.length < 4
  )
    return undefined
  // ELK's ends along the lower half: down the left slant, the bottom face, up
  // the right slant.
  const along = (e: AsciiEdge): number | undefined => {
    const h = hints.get(e)
    const end = e.from === d ? h?.start : h?.end
    return end?.face === 'L'
      ? end.order - 1000
      : end?.face === 'R'
        ? 1000 - end.order
        : end?.face === 'B'
          ? end.order
          : undefined
  }
  const lower = at
    .filter((e) => along(e) !== undefined)
    .sort((x, y) => along(x)! - along(y)!)
  // The lower half holds a cell each for five strokes at most
  // (`spreadDiamondFaces`, port-offsets.ts): a fuller one keeps the grid's
  // own drawing.
  if (lower.length > 5) return undefined
  return graph.nodes.find((n) => {
    const between = at.filter((o) => o.from === n || o.to === n)
    const first = lower.findIndex((e) => between.includes(e))
    return (
      n.shape !== 'diamond' &&
      n.gridCoord?.x === a.x &&
      // Neighbouring layers are 4 grid units apart.
      n.gridCoord.y - a.y > 4 &&
      between.length >= 2 &&
      first >= 0 &&
      between.every((o) => lower.indexOf(o) - first < between.length) &&
      between.every((o) => lower.includes(o)) &&
      // Each of them bends under the decision in ELK's route (`bend` runs from
      // the edge's own start). One mermaid bends above the node keeps its long
      // leg under the decision, a cell from its neighbours, with no room for
      // their labels: such a decision keeps the grid's own drawing.
      between.every((o) => {
        const bend = hints.get(o)?.bend
        return bend === undefined || (o.from === d ? bend <= 0.5 : bend >= 0.5)
      }) &&
      !graph.edges.some(
        (o) =>
          !between.includes(o) &&
          ((o.to === n && hints.get(o)?.end.face === 'T') ||
            (o.from === n && hints.get(o)?.start.face === 'T')),
      )
    )
  })
}

/**
 * #3269: a stroke between the lower half of a crowded decision and the node in
 * its column, where two or more strokes run between the two. mermaid@12.3.0
 * draws each as a Z: its ends are further apart on the node's face than on the
 * decision's slants (a label fits beside the middle one), and each bends in the
 * gap under the decision, on a row of its own. The grid has both ends in one
 * column, so the Z's two corners share one grid cell: `spreadCellZs`
 * (port-offsets.ts) draws them apart, each end on its own face cell. Returns
 * the four-point route, or undefined for any other edge.
 */
function decisionColumnZ(
  graph: AsciiGraph,
  edge: AsciiEdge,
): GridCoord[] | undefined {
  const p = edge.path
  const [d, other] =
    edge.from.shape === 'diamond' ? [edge.from, edge.to] : [edge.to, edge.from]
  if (
    p.length < 2 ||
    p.some((c) => c.x !== p[0]!.x) ||
    columnStrokeNode(graph, d) !== other
  )
    return undefined
  // The gap row under the decision's block.
  const bend = { x: p[0]!.x, y: requireGridCoord(d).y + 3 }
  return [p[0]!, bend, { ...bend }, p[p.length - 1]!]
}

function routePath(graph: AsciiGraph, edge: AsciiEdge): void {
  exhaustedLaneEdges.delete(edge)
  edge.hintedFaces = false
  edge.farSideBack = false
  edge.zLane = false
  edge.gutterBack = false
  edge.straightExit = false
  // A planned same-pair flow-face lane (assignFlowLanes): a straight stem
  // between the facing faces; the Z is drawn from the plan (flowLanePolyline).
  if (flowLanes.has(edge)) {
    const down = requireGridCoord(edge.from).y < requireGridCoord(edge.to).y
    ;[edge.startDir, edge.endDir] = down ? [Down, Up] : [Up, Down]
    edge.faceLane = true
    edge.path = [
      gridCoordDirection(requireGridCoord(edge.from), edge.startDir),
      gridCoordDirection(requireGridCoord(edge.to), edge.endDir),
    ]
    return
  }
  // Determine effective direction for this edge
  // If both nodes are in the same subgraph with a direction override, use it
  // Otherwise, use the graph's direction (not source's effective direction)
  const sourceSg = getNodeSubgraph(graph, edge.from)
  const targetSg = getNodeSubgraph(graph, edge.to)
  const effectiveDir =
    sourceSg && sourceSg === targetSg && sourceSg.direction
      ? sourceSg.direction
      : graph.config.graphDirection

  const dip =
    effectiveDir === 'LR'
      ? (bypassDip(graph, edge) ??
        hintedBump(graph, edge) ??
        hintedStairs(graph, edge))
      : undefined
  const sideBump =
    effectiveDir === 'TD' ? hintedSideBump(graph, edge) : undefined
  if (sideBump) {
    edge.startDir = Down
    edge.endDir = Up
    edge.path = sideBump
    return
  }
  if (dip) {
    const rev = dip[1]!.x < dip[0]!.x
    edge.startDir = rev ? Left : Right
    edge.endDir = rev ? Right : Left
    edge.path = dip
    // `determineLabelLine` leaves a frame's planned exit and a later parallel
    // lane to their route, so this one places the label: on the run.
    if (
      edge.text.length > 0 &&
      (edge.parallelLane?.index ||
        graph.clusterExitPlans?.get(edge.clusterSource!)?.edges.has(edge))
    ) {
      applyLabelLine(graph, edge, [dip[2]!, dip[3]!], displayWidth(edge.text))
    }
    return
  }

  let [
    preferredDir,
    preferredOppositeDir,
    alternativeDir,
    alternativeOppositeDir,
  ] = determineStartAndEndDir(edge, effectiveDir)
  // The first edge of a diagonal parallel group takes the same flow faces as
  // its siblings (see `routeAsLane`), so the group leaves one face (#3311).
  if (edge.parallelLane && !hintedFaces(graph, edge)) {
    const flow = flowFaceHint(graph, edge, preferredDir)
    if (flow) {
      ;[preferredDir, preferredOppositeDir] = flow
      ;[alternativeDir, alternativeOppositeDir] = flow
    }
  }
  // Mermaid leaves every edge of a fan-out by the flow face (bottom in TD) and
  // enters each target by its top face, so a diagonal child is reached from
  // the source's bottom, not by a side-face L. port-offsets.ts gives each
  // edge its own stem. Cluster edges and members keep their own routing.
  const flowFan = leavesFlowFace(graph, edge, effectiveDir)
  if (flowFan) {
    ;[preferredDir, preferredOppositeDir] = [Down, Up]
  }
  // An unlabeled edge of a fan-in leaves its source by the bottom and enters by
  // the top: mermaid ends each on a cell of its own (`separateFanIns`), where a
  // side-face L would share one trunk and one arrowhead with its siblings
  // (#2678).
  if (effectiveDir === 'TD' && isStrokeFanIn(graph, edge)) {
    ;[preferredDir, preferredOppositeDir] = [Down, Up]
    ;[alternativeDir, alternativeOppositeDir] = [Down, Up]
  }
  const rightFan = leavesRightFace(graph, edge, effectiveDir)
  if (rightFan) {
    ;[preferredDir, preferredOppositeDir] = [Right, Left]
  }
  if (pairedWithClusterBackEdge(graph, edge, effectiveDir)) {
    ;[preferredDir, preferredOppositeDir] = [Down, Up]
    ;[alternativeDir, alternativeOppositeDir] = [Down, Up]
  }
  // The back edge of a reciprocal pair runs between the two flow faces, back up
  // the gap beside its forward partner, as mermaid@12.3.0 draws it (#3256). With
  // layout hints ELK's own faces apply instead.
  const backFaces = hintedFaces(graph, edge)
    ? undefined
    : reciprocalBackFaces(graph, edge, effectiveDir)
  if (backFaces) {
    ;[preferredDir, preferredOppositeDir] = backFaces
    ;[alternativeDir, alternativeOppositeDir] = backFaces
  }
  if (loopEntersTop(graph, edge, effectiveDir)) {
    ;[preferredDir, preferredOppositeDir] = [Right, Up]
    ;[alternativeDir, alternativeOppositeDir] = [Right, Up]
  }

  // #2100: a self-loop on a node whose side faces hold a straight pair
  // leaves and re-enters the top face, as mermaid draws it. The first row has
  // no room above it: ask for a margin row (the layout is redone with one).
  edge.loopTopWanted = false
  edge.loopLeftWanted = false
  edge.loopNest = undefined
  // #2888: a TD loop ELK hooks out of the left face and back into it. A first
  // column has no room beside it: ask for a margin column (the layout is redone).
  if (effectiveDir === 'TD' && hintedLoopFace(graph, edge) === 'L') {
    const c = requireGridCoord(edge.from)
    if (graph.leftMargin || c.x > 0) {
      // ELK's order puts the start on the upper cell and the end on the lower.
      const [a, b] = loopStartsLow(graph, edge) ? [1, 2] : [2, 1]
      edge.startDir = Left
      edge.endDir = Left
      edge.faceLane = false
      const nest = loopNestOf(graph, edge)
      edge.loopNest = nest.count > 1 ? nest : undefined
      edge.path = [
        { x: c.x, y: c.y + a },
        { x: c.x - 1, y: c.y + a },
        { x: c.x - 1, y: c.y + b },
        { x: c.x, y: c.y + b },
      ]
      return
    }
    // A margin column is only made for a graph without subgraphs.
    edge.loopLeftWanted = true
  }
  if (
    effectiveDir === 'LR' &&
    (loopOnTop(graph, edge) || hintedTopLoop(graph, edge))
  ) {
    if (graph.topMargin || requireGridCoord(edge.from).y > 0) {
      ;[preferredDir, preferredOppositeDir] = [Right, Up]
      ;[alternativeDir, alternativeOppositeDir] = [Right, Up]
    } else {
      edge.loopTopWanted = true
    }
  }

  // #2043/#2044: an LR edge that jumps over a node on its own row would leave
  // the origin's right face and enter the target's left face, the very cells
  // the edge through that node uses, so the two strokes and arrowheads merge.
  // Run it under the row instead, from the origin's bottom face to the
  // target's (the U shape a backwards LR edge already takes).
  if (effectiveDir === 'LR' && runsUnderRow(graph, edge)) {
    preferredDir = alternativeDir = Down
    preferredOppositeDir = alternativeOppositeDir = Down
  }

  // A sibling exit that mermaid draws round its target (cluster-fans.ts).
  if (edge.clusterFan) {
    const fan = buildClusterFanRoute(edge)
    if (
      interiorCellsClearOfNodes(graph, pathCells(fan.path), [
        edge.from,
        edge.to,
      ])
    ) {
      edge.startDir = fan.startDir
      edge.endDir = fan.endDir
      edge.path = fan.path
      edge.hintedFaces = true
      if (edge.text.length > 0) {
        applyLabelLine(graph, edge, fan.labelSegment, displayWidth(edge.text))
      }
      return
    }
    delete edge.clusterFan
  }

  // An edge leaving a cluster that engaged cluster-boundary routing (see
  // cluster-boundary.ts) takes the cluster's shared exit instead of the
  // ordinary search below. Dispatching here, in determinePath, rather than
  // in createMapping's loop, means rerouteAroundStyleConflicts' re-calls
  // keep the cluster shape too. The label is placed directly, like a
  // parallel lane's, and determineLabelLine skips the edge — see its guard.
  const clusterPlan = edge.clusterSource
    ? graph.clusterExitPlans?.get(edge.clusterSource)
    : undefined
  if (clusterPlan?.edges.has(edge)) {
    const route =
      edge.parallelLane &&
      edge.parallelLane.index > 0 &&
      !clusterFlowGroup(graph, edge)
        ? buildClusterLaneRoute(graph, clusterPlan, edge)
        : buildClusterExitRoute(graph, clusterPlan, edge)
    if (route) {
      edge.startDir = route.startDir
      edge.endDir = route.endDir
      edge.path = route.path
      if (edge.text.length > 0) {
        applyLabelLine(graph, edge, route.labelSegment, displayWidth(edge.text))
      }
      return
    }
    // The outside leg can no longer be routed (a style-conflict reroute
    // blocked its way). Drop this edge from the plan so it, and
    // determineLabelLine, treat it as an ordinary edge from here on.
    clusterPlan.edges.delete(edge)
    edge.labelLine = []
  }

  // An edge addressed to a subgraph id ends at the cluster's wall, not at
  // the member the converter stood in for it. Falls through to ordinary
  // routing when the cluster-entry shape doesn't fit (see
  // buildClusterEntryRoute); a style-conflict reroute re-enters here.
  if (edge.clusterTarget) {
    const route = buildClusterEntryRoute(graph, edge)
    if (route) {
      edge.startDir = route.startDir
      edge.endDir = route.endDir
      edge.path = route.path
      edge.clusterEntered = true
      // The arrow runs on to the wall, past the gutter cell, so the
      // label's column needs room for the text, the arrowhead and the wall.
      const gutter = route.path[route.path.length - 1]!
      if (edge.text.length > 0 && graph.config.graphDirection === 'LR') {
        const current = graph.columnWidth.get(gutter.x) ?? 0
        graph.columnWidth.set(
          gutter.x,
          Math.max(current, displayWidth(edge.text) + 5),
        )
      }
      return
    }
    edge.clusterEntered = false
  }

  // #3295: a cluster's exit and the edge back are two strokes between the
  // frame's flow-side wall and the facing side of the node beside it.
  const pairFaces = clusterPairFaces(graph, edge, effectiveDir)
  if (pairFaces) {
    const path = [
      gridCoordDirection(requireGridCoord(edge.from), pairFaces[0]),
      gridCoordDirection(requireGridCoord(edge.to), pairFaces[1]),
    ]
    if (
      interiorCellsClearOfNodes(graph, pathCells(path), [edge.from, edge.to])
    ) {
      ;[edge.startDir, edge.endDir] = pairFaces
      edge.faceLane = false
      edge.path = path
      if (edge.text.length > 0) {
        applyLabelLine(
          graph,
          edge,
          [path[0]!, path[1]!],
          displayWidth(edge.text),
        )
        // The edge back has its arrowhead on the wall, and the label is
        // centred between the two faces, the stand-in's inside the frame: the
        // gap holds the frame's padding and wall, the head, a stroke cell
        // either side of the label and the partner's border as well.
        if (edge.clusterTarget) {
          const gap = path[1]!.x + 1
          graph.columnWidth.set(
            gap,
            Math.max(
              /* v8 ignore next -- the gap between two placed nodes has a width */
              graph.columnWidth.get(gap) ?? 0,
              maxLineWidth(edge.text) + 9,
            ),
          )
        }
      }
      return
    }
  }

  // #2100: a back-edge beside its forward partner, when a skip edge needs the
  // bottom faces, is a second stroke between the facing side faces.
  // #2645: a loop on a dense pair's node is a hook over the top face, out of
  // one top cell and back into the next, as Mermaid draws it.
  if (
    edge.from === edge.to &&
    effectiveDir === 'LR' &&
    !edge.loopTopWanted &&
    (hintedTopLoop(graph, edge) ||
      (loopOnTop(graph, edge) &&
        graph.edges.some(
          (o) =>
            denseFacingPair(graph, o) &&
            (o.from === edge.from || o.to === edge.from),
        )))
  ) {
    const c = requireGridCoord(edge.from)
    edge.startDir = Up
    edge.endDir = Up
    edge.faceLane = false
    const nest = loopNestOf(graph, edge)
    edge.loopNest = nest.count > 1 ? nest : undefined
    // ELK's order puts the start on the left cell and the end on the right (the old shape: right to left).
    const [a, b] = loopStartsLow(graph, edge) ? [1, 2] : [2, 1]
    edge.path = [
      { x: c.x + a, y: c.y },
      { x: c.x + a, y: c.y - 1 },
      { x: c.x + b, y: c.y - 1 },
      { x: c.x + b, y: c.y },
    ]
    return
  }
  const dense = denseFacingPair(graph, edge)
  const back =
    backStraight(graph, edge) ||
    (dense && requireGridCoord(edge.from).x > requireGridCoord(edge.to).x)
  if (
    dense ||
    back ||
    graph.edges.some(
      (o) => o.from === edge.to && o.to === edge.from && backStraight(graph, o),
    )
  ) {
    const [out, into] = back ? [Left, Right] : [Right, Left]
    edge.startDir = out
    edge.endDir = into
    edge.faceLane = false
    const a = gridCoordDirection(requireGridCoord(edge.from), out)
    const b = gridCoordDirection(requireGridCoord(edge.to), into)
    // ELK bends a back stroke of a facing pair beside its target (`bend` past
    // the middle): the run stays on the source's row and a riser one row long
    // meets the target's face, as in mermaid@12.3.0 (#3231). port-offsets.ts
    // draws that riser one row, not the grid row's height.
    const riser =
      back && a.y === b.y && a.x - b.x > 2 && hintedBackPair(graph, edge)
    edge.denseRiser = riser
    edge.path = riser
      ? [
          a,
          { x: b.x + 1, y: a.y },
          { x: b.x + 1, y: a.y + 1 },
          { x: b.x, y: a.y + 1 },
        ]
      : [a, b]
    return
  }

  // #2492: a back edge into a decision's right face, from a node below it,
  // runs left along its own row and then up the column of the port. The search
  // cannot draw this: the port cell's lower neighbour belongs to the diamond's
  // block, so it floods to its cap and the edge falls back to this very L. Draw
  // it directly when the cells under the diamond are free.
  if (
    effectiveDir === 'LR' &&
    edge.to.fanOutCentered &&
    // A later parallel edge takes its own lane below, not the first one's path.
    !(edge.parallelLane && edge.parallelLane.index > 0) &&
    dirEquals(preferredDir, Left) &&
    dirEquals(preferredOppositeDir, Right)
  ) {
    const start = gridCoordDirection(requireGridCoord(edge.from), Left)
    const end = gridCoordDirection(requireGridCoord(edge.to), Right)
    const corner = { x: end.x, y: start.y }
    const clear = (a: GridCoord, b: GridCoord): boolean =>
      pathCells([a, b]).every((c) => !isOccupied(graph.grid, c))
    if (
      start.x > end.x &&
      start.y > end.y + 1 &&
      clear({ x: start.x - 1, y: start.y }, corner) &&
      clear({ x: corner.x, y: end.y + 2 }, corner)
    ) {
      edge.startDir = Left
      edge.endDir = Right
      edge.faceLane = false
      // A diamond's right face takes the arrival level, down its slant, so
      // the return runs up the gutter and ends in a horizontal run (#2645);
      // the column of the port serves a face with no slant to spare.
      const lane = end.x + 1
      const bend = [
        { x: start.x, y: start.y },
        { x: lane, y: start.y },
        { x: lane, y: end.y },
        end,
      ]
      edge.path =
        edge.to.shape === 'diamond' &&
        start.x > lane &&
        // Strokes of other edges already run along the gutter lane, so only
        // a node in the way rules it out.
        pathCells([
          { x: lane, y: end.y },
          { x: lane, y: start.y },
        ]).every((c) => !graph.nodes.some((n) => isCellInNodeBlock(n, c)))
          ? bend
          : [start, corner, end]
      return
    }
  }

  // A back-edge between nodes in one column (row, in LR) leaves the source's
  // near flow face and enters the target's far one (#2121).
  const faceRoute = buildFaceLaneRoute(graph, edge)
  edge.faceLane = faceRoute !== null
  if (faceRoute) {
    edge.startDir = faceRoute.startDir
    edge.endDir = faceRoute.endDir
    edge.path = faceRoute.path
    return
  }

  // Edges after the first in a true-parallel (same source AND target) group
  // skip the normal preferred/alternative search entirely: that search
  // would just find the identical center path every sibling edge shares,
  // which is the root cause of #329. Route through an offset lane instead
  // so this edge's path — and its label — never overlaps a sibling's.
  //
  // The label line is set directly here (via applyLabelLine), not left for
  // determineLabelLine's later call to work out: buildParallelLanePath
  // already knows exactly which segment of the lane it just built is the
  // correct, sibling-distinct place for the label (see its own doc for why
  // determineLabelLine's general width-based heuristic can't reliably
  // re-derive that from the finished path alone). determineLabelLine
  // itself skips lane edges for exactly this reason — see its own guard.
  if (leadWentRound(graph, edge)) edge.parallelLane = undefined
  // #3295: both strokes take the flow faces, each on cells of its own
  // (`allocateFaces`, port-offsets.ts), as they do with layout hints.
  const straight = straightExitPair(graph, edge)
  if (straight) {
    edge.startDir = Down
    edge.endDir = Up
    edge.hintedLane = true
    edge.straightExit = true
    edge.path = straight
    if (edge.text.length > 0) {
      applyLabelLine(
        graph,
        edge,
        [straight[0]!, straight[1]!],
        displayWidth(edge.text),
      )
    }
    return
  }
  const laneSibling =
    edge.parallelLane !== undefined && edge.parallelLane.index > 0
  const routeAsLane = (): void => {
    // A reverse-direction sibling (`B --> A` alongside `A --> B`, #629) runs
    // "backwards" relative to the graph direction, so determineStartAndEndDir
    // hands back a degenerate *same-side* pair — Down/Down in LR, Right/Right
    // in TD — describing a U-shaped detour that leaves and re-enters on the
    // same face. buildParallelLanePath's offset math can't express that
    // shape: it picks its offset axis from whether the *departure* is
    // horizontal, which for a Down/Down U-shape is exactly inverted (it
    // offsets by column when the lane actually travels horizontally and needs
    // a row offset), landing the lane on the nodes' own border rows. Use the
    // alternative (straight-through) pair for such an edge instead, making a
    // reverse-direction lane the mirror image of a forward one — the shape
    // #329's fix already produces for a same-direction sibling. A forward
    // edge's preferred and alternative pairs are identical (see
    // determineStartAndEndDir's default branch), so this never changes how an
    // existing same-direction group routes.
    const degenerateFace = dirEquals(preferredDir, preferredOppositeDir)
    // ELK's faces for the group (#2902): the lanes run between those faces.
    const hf = hintedFaces(graph, edge)
    edge.hintedLane = hf !== undefined
    // A sibling past the first of a diagonal pair would leave by the grid's
    // side face (bottom in LR) and enter by the target's near side, a route
    // that doubles back on its own lane. ELK, like mermaid@12.3.0, leaves every
    // edge of the group by the flow face: take those faces for the lane (#3311).
    const flowFaces = flowFaceHint(graph, edge, preferredDir)
    const faces = hf ?? flowFaces
    const laneDir = faces
      ? faces[0]
      : degenerateFace
        ? alternativeDir
        : preferredDir
    const laneOppositeDir = faces
      ? faces[1]
      : degenerateFace
        ? alternativeOppositeDir
        : preferredOppositeDir
    edge.startDir = laneDir
    edge.endDir = laneOppositeDir
    const lane = (avoid: boolean): ParallelLaneRoute =>
      buildParallelLanePath(
        graph,
        edge,
        laneDir,
        laneOppositeDir,
        edge.parallelLane!.index,
        avoid,
        faces !== undefined,
      )
    // Keeping off other edges' runs is a preference: with no such offset,
    // share a run rather than fall back to the placeholder.
    let route = lane(true)
    if (route.exhausted) route = lane(false)
    edge.path = route.path
    if (route.exhausted) exhaustedLaneEdges.add(edge)
    if (route.faces) {
      edge.startDir = route.faces.startDir
      edge.endDir = route.faces.endDir
    }
    if (edge.text.length > 0) {
      // Out of a decision's slant the label rides the drop into the target, as
      // mermaid puts it, like the first edge of the group.
      const drop =
        hf &&
        edge.from.shape === 'diamond' &&
        graph.config.graphDirection !== 'LR' &&
        edge.path.length === 4
          ? ([edge.path[2]!, edge.path[3]!] as [GridCoord, GridCoord])
          : route.labelSegment
      applyLabelLine(graph, edge, drop, displayWidth(edge.text))
    }
  }
  // An overflowing group's sibling takes ELK's faces below instead, and falls
  // back to its lane only when the hinted route is rejected (see after
  // `hintedPath`).
  const overflowHinted =
    overflowsFace(graph, edge) && hintedFaces(graph, edge) !== undefined
  if (
    laneSibling &&
    !(edge.clusterSource && hintedFaces(graph, edge)) &&
    !overflowHinted &&
    !(hintedZLane(graph, edge) && hintedFaces(graph, edge))
  ) {
    routeAsLane()
    return
  }

  // A fan-in child centered between its parents sits diagonally from each,
  // and the preferred route for every one of them ends on the child's top
  // face, so two labeled edges share a path and one label is lost. Send a
  // labeled parent down its own column and in through the child's near side.
  if (
    hasLabeledFanIn(graph, edge.to) &&
    !dirEquals(preferredDir, alternativeDir)
  ) {
    const sideFrom = gridCoordDirection(
      requireGridCoord(edge.from),
      alternativeDir,
    )
    const sideTo = gridCoordDirection(
      requireGridCoord(edge.to),
      alternativeOppositeDir,
    )
    const sidePath = routeEdge(
      graph,
      sideFrom,
      sideTo,
      requireCardinalDirection(alternativeDir),
    )
    if (sidePath !== null) {
      edge.startDir = alternativeDir
      edge.endDir = alternativeOppositeDir
      edge.path = sidePath
      return
    }
  }

  // #3318: a duplicate back edge ELK ends past the straight stroke out of its
  // target goes round the far side of the node between them.
  const farSide = farSideBackRoute(graph, edge)
  if (farSide === 'margin') edge.loopLeftWanted = true
  else if (farSide) {
    edge.startDir = Up
    edge.endDir = Down
    edge.path = farSide
    edge.hintedFaces = true
    edge.hintedLane = true
    edge.farSideBack = true
    return
  }

  // #2645: with ELK hints, each end takes the face ELK's route uses, which
  // supersedes the heuristic faces above (the reciprocal and subgraph gates of
  // `flowFanOut` included).
  // Only where that route exists, or the plain L between the ports clears every
  // node; a column that ELK threads past a node the grid cannot pass keeps the
  // grid's own faces.
  const hinted = hintedFaces(graph, edge)
  const lrFlow = graph.config.graphDirection === 'LR'
  let hintedPath: GridCoord[] | null = null
  let detour: GridCoord[] | null = null
  if (hinted) {
    const from = gridCoordDirection(requireGridCoord(edge.from), hinted[0])
    const to = gridCoordDirection(requireGridCoord(edge.to), hinted[1])
    // A lane group enters by the gutter cell in front of its end face, so the
    // last leg runs into the face, not along it (as the lane siblings do).
    // A cardinal direction is (1, 1) plus its step.
    const gate =
      edge.parallelLane ||
      edge.clusterSource ||
      (lrFlow &&
        edge.to.shape !== 'diamond' &&
        (hinted[1] === Left || hinted[1] === Right) &&
        hintedEnds(graph, edge.to, graph.edgeHints!.get(edge)!.end.face) > 3)
        ? { x: to.x + hinted[1].x - 1, y: to.y + hinted[1].y - 1 }
        : undefined
    const via = gate
      ? routeEdge(graph, from, gate, requireCardinalDirection(hinted[0]))
      : null
    // The plain L can run along the wall of a frame the edge has no end in,
    // which only the search keeps clear of.
    const unrelated = graph.subgraphs
      .filter(
        (sg) => !sg.nodes.includes(edge.from) && !sg.nodes.includes(edge.to),
      )
      .map((sg) => clusterGridBox(sg))
    const nearFrame = (cells: GridCoord[], margin = 1): boolean =>
      pathCells(cells).some((c) =>
        unrelated.some(
          (b) =>
            b &&
            c.x >= b.minX - 1 &&
            c.x <= b.maxX + 1 &&
            c.y >= b.minY - margin &&
            c.y <= b.maxY + margin,
        ),
      )
    // A back edge into a node's bottom face in a vertical flow: the search may
    // climb the gutter along an unrelated frame's wall and bend beside it (a
    // retry arrow into a state above a composite). Entering by the gutter cell
    // below the face bends clear of the frame instead.
    const gated =
      !lrFlow && !gate && dirEquals(hinted[1], Down)
        ? { x: to.x, y: to.y + 1 }
        : undefined
    const viaGate = via && mergePath([...via, to])
    const search = viaGate
      ? null
      : routeEdge(graph, from, to, requireCardinalDirection(hinted[0]))
    const gatedVia =
      gated && search && nearFrame(search, 0)
        ? routeEdge(graph, from, gated, requireCardinalDirection(hinted[0]))
        : null
    // `gatedVia` is only searched when the ordinary route runs beside a frame.
    detour =
      gatedVia && !nearFrame(gatedVia, 0) ? mergePath([...gatedVia, to]) : null
    const found = viaGate ?? detour ?? search
    // Out of a decision's slant the stroke drops into the gap and bends there,
    // as mermaid draws it, not along the decision's own bottom row.
    const dropsThroughGap =
      !lrFlow &&
      edge.from.shape === 'diamond' &&
      dirEquals(hinted[0], Down) &&
      to.y - from.y >= 2 &&
      to.x !== from.x
    const plain = expandDiagonalSegments(
      dropsThroughGap
        ? [from, { x: from.x, y: from.y + 1 }, { x: to.x, y: from.y + 1 }, to]
        : [from, to],
    )
    // A re-route (`edge.path` is set: a style conflict blocked a cell) keeps the
    // faces too: its caller restores the old path when the detour runs through a node.
    const besideFrame = nearFrame(plain)
    hintedPath =
      found ??
      (!besideFrame &&
      (edge.path.length > 0 ||
        pathCells(plain)
          .slice(1, -1)
          .every((c) => !graph.nodes.some((n) => isCellInNodeBlock(n, c))))
        ? plain
        : null)
  }
  // A back edge ELK bends beside the target takes its riser there, not beside
  // the source where the shortest route puts it.
  if (hinted && hintedPath && lrFlow && !edge.parallelLane) {
    const hint = graph.edgeHints!.get(edge)!
    const bend = hint.bend
    if (
      bend !== undefined &&
      bend >= 0.5 &&
      dirEquals(hinted[0], Left) &&
      dirEquals(hinted[1], Right) &&
      edge.from !== edge.to &&
      // Another end on the target's face would share the riser's column with
      // this one: the search keeps each its own.
      !graph.edges.some(
        (o) =>
          o !== edge &&
          o.to === edge.to &&
          graph.edgeHints!.get(o)?.end.face === hint.end.face,
      )
    ) {
      hintedPath =
        riserBesideTarget(
          graph,
          edge,
          gridCoordDirection(requireGridCoord(edge.from), hinted[0]),
          gridCoordDirection(requireGridCoord(edge.to), hinted[1]),
        ) ?? hintedPath
    }
  }
  // A forward edge across layers that ELK bends beside the target takes its
  // drop there, not beside the source where the shortest route puts it.
  if (hinted && hintedPath && lrFlow && !edge.parallelLane) {
    const bend = graph.edgeHints!.get(edge)!.bend
    const [a, b] = [requireGridCoord(edge.from), requireGridCoord(edge.to)]
    if (
      bend !== undefined &&
      bend >= 0.55 &&
      dirEquals(hinted[0], Right) &&
      dirEquals(hinted[1], Left) &&
      edge.from !== edge.to &&
      b.x - a.x >= 4
    ) {
      hintedPath =
        dropBesideTarget(
          graph,
          edge,
          gridCoordDirection(a, hinted[0]),
          gridCoordDirection(b, hinted[1]),
        ) ?? hintedPath
    }
  }
  // A reciprocal pair between the same two faces runs one route, each edge on
  // its own ports (`planJogRows` gives each its own bend row): the second takes
  // the first's route reversed, which the search would otherwise detour round.
  const twin =
    hinted && hintedPath && !lrFlow
      ? graph.edges.find(
          (o) =>
            o !== edge &&
            o.from === edge.to &&
            o.to === edge.from &&
            o.path.length === 4 &&
            dirEquals(o.startDir, hinted[1]) &&
            dirEquals(o.endDir, hinted[0]),
        )
      : undefined
  if (twin) hintedPath = [...twin.path].reverse()
  // #3346: a lane of a pair of Zs between neighbouring layers is its lead's Z.
  const zLead = hinted ? nearZLead(graph, edge) : undefined
  if (zLead) {
    hintedPath = zLead.path.map((c) => ({ ...c }))
    edge.zLane = true
  }
  // A labelled reciprocal pair on one route in a horizontal flow: the second
  // keeps the grid's faces only where either end is on a decision face that
  // holds more ends than its three cells (a plain node grows a cell per end,
  // `hintedFaceCells`), so its arrowhead would land on another end's stroke.
  const crowded = (): boolean => {
    const h = graph.edgeHints!.get(edge)!
    return (
      (edge.from.shape === 'diamond' &&
        hintedEnds(graph, edge.from, h.start.face) > 3) ||
      (edge.to.shape === 'diamond' &&
        hintedEnds(graph, edge.to, h.end.face) > 3)
    )
  }
  const sameRoute = (o: AsciiEdge): boolean =>
    o !== edge &&
    o.from === edge.to &&
    o.to === edge.from &&
    o.text !== '' &&
    edge.text !== '' &&
    o.path.length === hintedPath!.length &&
    o.path.every((c, i) => {
      const r = hintedPath![hintedPath!.length - 1 - i]!
      return c.x === r.x && c.y === r.y
    })
  if (lrFlow && hintedPath && graph.edges.some(sameRoute) && crowded())
    hintedPath = null
  // The hinted route was rejected: an overflowing group's sibling keeps its lane
  // (#329) rather than the shared centre path of the ordinary search.
  if (
    laneSibling &&
    (overflowHinted || hintedZLane(graph, edge)) &&
    !hintedPath
  ) {
    routeAsLane()
    return
  }
  if (edge.parallelLane) edge.hintedLane = Boolean(hinted && hintedPath)
  edge.hintedFaces = Boolean(hinted && hintedPath)
  edge.gutterBack = detour !== null && hintedPath === detour
  if (hinted && hintedPath) {
    ;[preferredDir, alternativeDir] = [hinted[0], hinted[0]]
    ;[preferredOppositeDir, alternativeOppositeDir] = [hinted[1], hinted[1]]
  }

  // Try preferred path — routeEdge tries an unobstructed direct L-shape
  // before falling back to A* (see routeEdge / tryDirectPath in
  // pathfinder.ts). determineStartAndEndDir only ever produces one of the
  // four pure cardinal directions (see its implementation above), but that
  // invariant lives in this function's control flow, not in Direction's
  // type, so it's narrowed explicitly at the routeEdge boundary rather than
  // trusted silently across the module.
  let prefFrom = gridCoordDirection(requireGridCoord(edge.from), preferredDir)
  let prefTo = gridCoordDirection(
    requireGridCoord(edge.to),
    preferredOppositeDir,
  )
  const preferredPath =
    hintedPath ??
    routeEdge(graph, prefFrom, prefTo, requireCardinalDirection(preferredDir))

  // Try alternative path
  const altFrom = gridCoordDirection(
    requireGridCoord(edge.from),
    alternativeDir,
  )
  const altTo = gridCoordDirection(
    requireGridCoord(edge.to),
    alternativeOppositeDir,
  )
  const alternativePath =
    hintedPath ??
    routeEdge(graph, altFrom, altTo, requireCardinalDirection(alternativeDir))

  // Case 1: Both paths found — pick the shorter one (routeEdge already merged each)
  if (preferredPath !== null && alternativePath !== null) {
    if (flowFan || rightFan || preferredPath.length <= alternativePath.length) {
      edge.startDir = preferredDir
      edge.endDir = preferredOppositeDir
      edge.path = preferredPath
    } else {
      edge.startDir = alternativeDir
      edge.endDir = alternativeOppositeDir
      edge.path = alternativePath
    }
    return
  }

  // Case 2: Only preferred path found
  if (preferredPath !== null) {
    edge.startDir = preferredDir
    edge.endDir = preferredOppositeDir
    edge.path = preferredPath
    return
  }

  // Case 3: Only alternative path found
  if (alternativePath !== null) {
    edge.startDir = alternativeDir
    edge.endDir = alternativeOppositeDir
    edge.path = alternativePath
    return
  }

  // Case 4: Both paths failed — create a direct fallback path
  // This happens for edges crossing subgraph boundaries where A* can't find
  // a clear route. We create a direct path from source to target exit points
  // so arrowheads can still be rendered correctly.
  //
  // `[prefFrom, prefTo]` alone is a single non-axis-aligned (diagonal) grid
  // segment whenever the two points differ on both axes. draw-lines.ts's
  // drawLine never draws that as a straight diagonal — it draws it as an L,
  // horizontal-first (see expandDiagonalSegments' own doc, and #418/#1083,
  // which already had to special-case this same diagonal-vs-drawn-L gap for
  // label placement and arrowhead direction respectively). Everything else
  // that reasons about `edge.path` — in particular edge-cell-styles.ts's
  // cross-style overlap detection, which walks `edge.path` via `pathCells`
  // assuming it already matches the drawn geometry — implicitly assumes a
  // path is axis-aligned. Left as a raw diagonal pair, `pathCells` walks a
  // Bresenham diagonal that visits a completely different set of cells than
  // the L drawLine actually draws, so two Case-4 edges (or a Case-4 edge and
  // an ordinary routed one) whose *drawn* horizontal legs genuinely overlap
  // are never flagged as a conflict, and the later-drawn edge's style
  // silently overwrites the earlier one's on that shared row (#1067, "All
  // Edge Styles": the dotted edge's horizontal leg rendered as the thick
  // edge's heavy ━ instead of dashed). Expanding here — once, at the
  // source — keeps every downstream consumer (drawing, label placement,
  // conflict detection, corner glyphs) working from the same axis-aligned
  // path instead of each needing its own diagonal-awareness.
  // A target below and beyond the source in a horizontal flow, with no clear
  // route out of the bottom face: leave the right face for the left face, as
  // mermaid does (#3282).
  const toLeftFace =
    effectiveDir === 'LR' &&
    dirEquals(preferredDir, Down) &&
    dirEquals(preferredOppositeDir, Left)
  if (toLeftFace) {
    preferredDir = Right
    ;[prefFrom, prefTo] = [
      gridCoordDirection(requireGridCoord(edge.from), Right),
      gridCoordDirection(requireGridCoord(edge.to), Left),
    ]
  }
  edge.startDir = preferredDir
  edge.endDir = preferredOppositeDir
  // A side-face port whose gap cell another edge already holds is sealed
  // (#1474), and the horizontal-first L would run its vertical leg up the
  // node's own wall column, over the wall (#3132). Run it in the gap column
  // beside the wall instead, and join the port from the side.
  const side = dirEquals(preferredOppositeDir, Left)
    ? -1
    : dirEquals(preferredOppositeDir, Right)
      ? 1
      : 0
  const gap = prefTo.x + side
  if (side !== 0 && prefFrom.y !== prefTo.y && (prefFrom.x - gap) * side > 0) {
    edge.path = [
      prefFrom,
      { x: gap, y: prefFrom.y },
      { x: gap, y: prefTo.y },
      prefTo,
    ]
    return
  }
  const plain = expandDiagonalSegments([prefFrom, prefTo])
  // The horizontal-first L runs back along the source's own face or through its
  // text when the target lies behind the start face (#3256): step out of the
  // face first, then run across, so the stroke never re-enters the block.
  const second = pathCells(plain)[1]
  if (second && isCellInNodeBlock(edge.from, second)) {
    const out = { x: preferredDir.x - 1, y: preferredDir.y - 1 }
    const step = { x: prefFrom.x + out.x, y: prefFrom.y + out.y }
    edge.path = lanePath([
      prefFrom,
      step,
      out.x !== 0 ? { x: step.x, y: prefTo.y } : { x: prefTo.x, y: step.y },
      prefTo,
    ])
    return
  }
  edge.path = plain
}

/**
 * Whether `node` was centered between its parents on fan-in and at least one
 * of the edges into it carries a label. Those edges route into the node's
 * sides (see determinePath); an all-unlabeled fan-in bundles into one trunk
 * instead.
 */
function hasLabeledFanIn(graph: AsciiGraph, node: AsciiNode): boolean {
  return (
    node.fanInCentered === true &&
    !graph.edges.some((e) => e.to === node && e.clusterTarget) &&
    graph.edges.some((e) => e.to === node && e.text.length > 0)
  )
}

/** Check whether grid column `x` falls inside any node's reserved 3-column block. */
export function isNodeOccupiedColumn(graph: AsciiGraph, x: number): boolean {
  for (const node of graph.nodes) {
    const gc = node.gridCoord
    if (gc && x >= gc.x && x <= gc.x + 2) return true
  }
  return false
}

/**
 * Find the column closest to `ideal` (within [minX, maxX]) that isn't part
 * of any node's reserved block, searching outward in both directions. Falls
 * back to `ideal` itself if every column in range is node-occupied (e.g. a
 * very short segment squeezed between two nodes) — there's no better option.
 */
function findNonNodeColumn(
  graph: AsciiGraph,
  minX: number,
  maxX: number,
  ideal: number,
): number {
  if (!isNodeOccupiedColumn(graph, ideal)) return ideal
  for (let d = 1; d <= maxX - minX; d++) {
    const right = ideal + d
    if (right <= maxX && !isNodeOccupiedColumn(graph, right)) return right
    const left = ideal - d
    if (left >= minX && !isNodeOccupiedColumn(graph, left)) return left
  }
  return ideal
}

/**
 * What `determineLabelLine` needs to know about the *other* edges. Label
 * lines are chosen once every path is routed, so an edge can tell which of
 * its segments another edge also runs along (a label there would read as
 * belonging to both, #1347) and which segments another label already holds.
 */
export interface LabelContext {
  /** Edges whose path covers each grid cell. */
  cover: Map<string, Set<AsciiEdge>>
  /** Label segment each edge has been given so far. */
  chosen: Map<AsciiEdge, [GridCoord, GridCoord]>
  /** Cell key -> edges whose `chosen` segment covers it (index of `chosen`). */
  held: Map<string, Set<AsciiEdge>>
}

const innerCells = new WeakMap<GridCoord[], Set<string>>()

const cellKey = (c: GridCoord): string => `${c.x},${c.y}`

/** Record `line` as `edge`'s label segment, keeping `held` in step with `chosen`. */
export function holdLine(
  ctx: LabelContext,
  edge: AsciiEdge,
  line: [GridCoord, GridCoord],
): void {
  const old = ctx.chosen.get(edge)
  if (old)
    for (const c of pathCells(old)) ctx.held.get(cellKey(c))?.delete(edge)
  ctx.chosen.set(edge, line)
  for (const c of pathCells(line)) {
    const k = cellKey(c)
    const set = ctx.held.get(k)
    if (set) set.add(edge)
    else ctx.held.set(k, new Set([edge]))
  }
}

/** True when a segment other than `except`'s holds any of `keys`. */
export function heldByOther(
  ctx: LabelContext,
  keys: Iterable<string>,
  except?: AsciiEdge,
): boolean {
  for (const k of keys) {
    const set = ctx.held.get(k)
    if (set && set.size > (set.has(except!) ? 1 : 0)) return true
  }
  return false
}

export function createLabelContext(graph: AsciiGraph): LabelContext {
  const cover = new Map<string, Set<AsciiEdge>>()
  const ctx: LabelContext = { cover, chosen: new Map(), held: new Map() }
  for (const edge of graph.edges) {
    for (const cell of pathCells(expandDiagonalSegments(edge.path))) {
      const key = `${cell.x},${cell.y}`
      const set = cover.get(key)
      if (set) set.add(edge)
      else cover.set(key, new Set([edge]))
    }
    // Labels fixed during routing (cluster exits, parallel lanes) are taken.
    if (edge.labelLine.length === 2) {
      holdLine(ctx, edge, [edge.labelLine[0]!, edge.labelLine[1]!])
    }
  }
  return ctx
}

/**
 * A hinted Z between plain nodes in a horizontal flow, its three legs in one
 * gap column: `planJogRows` (port-offsets.ts) draws its vertical at ELK's bend,
 * so the bend, not a fan-out, says which run carries the label (#3318). A Z
 * that spans ranks bends in a column too narrow to move it.
 */
export function bendsInGap(graph: AsciiGraph, edge: AsciiEdge): boolean {
  const p = edge.path
  return (
    graph.config.graphDirection === 'LR' &&
    graph.edgeHints?.get(edge)?.bend !== undefined &&
    edge.from.shape !== 'diamond' &&
    edge.to.shape !== 'diamond' &&
    p.length === 4 &&
    // One column out, a vertical, one column on: the path is axis-aligned.
    p[1]!.x === p[2]!.x &&
    Math.abs(p[1]!.x - p[0]!.x) === 1 &&
    Math.abs(p[3]!.x - p[2]!.x) === 1
  )
}

/**
 * #3345: a hinted edge out of a decision, drawn as a Z in a horizontal flow.
 * Each such edge leaves a slant port of its own (`planJogRows`,
 * port-offsets.ts, draws its vertical at ELK's bend, where ELK's route has
 * one), so its label goes on a run of its own edge, as
 * mermaid@12.3.0 has it on the run between the edge's two turns: the run out
 * of the decision when the vertical is beside the target, the run into the
 * target when it is beside the decision. Not into a decision: the edges ELK
 * spreads over its slants still end on one port cell there, and their labels
 * would meet on the shared last run.
 */
function decisionZ(graph: AsciiGraph, edge: AsciiEdge): boolean {
  const p = edge.path
  return (
    graph.config.graphDirection === 'LR' &&
    graph.edgeHints?.has(edge) === true &&
    edge.from.shape === 'diamond' &&
    edge.to.shape !== 'diamond' &&
    !edge.clusterSource &&
    !edge.clusterTarget &&
    p.length === 4 &&
    p[0]!.y === p[1]!.y &&
    p[1]!.x === p[2]!.x &&
    p[2]!.y === p[3]!.y
  )
}

/**
 * Find the best line segment in an edge's path to place a label on.
 * Prefers vertical segments for TD/BT graphs and horizontal for LR/RL to avoid
 * label collisions when multiple edges share initial segments.
 * Falls back to the widest segment if none are suitable.
 * Also increases the column width at the label position to fit the text.
 *
 * No-ops for an edge past the first in a parallel-edge group
 * (`edge.parallelLane.index > 0`): `determinePath` already called
 * `applyLabelLine` directly for it, with a segment `buildParallelLanePath`
 * chose explicitly rather than one this function's own width-based search
 * could reliably re-derive from the finished lane path alone (see that
 * function's doc) — re-running the search here would risk picking a
 * different, sibling-colliding segment instead.
 */
export function determineLabelLine(
  graph: AsciiGraph,
  edge: AsciiEdge,
  ctx?: LabelContext,
): void {
  if (edge.text.length === 0 || flowLanes.has(edge) || edge.clusterFan) return
  // #3318: each edge of a pair round a node carries its label on its own
  // vertical beside that node, as mermaid@12.3.0 places it.
  const beside = besideNodeRun(graph, edge)
  if (beside) {
    applyLabelLine(graph, edge, beside, displayWidth(edge.text))
    return
  }
  if (
    edge.parallelLane &&
    edge.parallelLane.index > 0 &&
    !(edge.clusterSource && edge.hintedFaces) &&
    // A lane edge whose route set no label (a hinted Z lane, or a face lane
    // from buildFaceLaneRoute, #3103) leaves its label to this search.
    !(
      edge.labelLine.length === 0 &&
      (hintedZLane(graph, edge) || edge.faceLane)
    ) &&
    // Nor a lane of a pair out of a decision: the lane route's label segment is
    // the corner both lanes share on the grid, on neither drawn stroke (#3345).
    !decisionZ(graph, edge)
  )
    return
  // Likewise a cluster-exit edge: determinePath placed its label directly
  // on the first segment outside the cluster. The width-based search below
  // would centre it on the stub, i.e. on the cluster wall.
  if (
    edge.clusterSource &&
    graph.clusterExitPlans?.get(edge.clusterSource)?.edges.has(edge)
  ) {
    return
  }

  const lenLabel = displayWidth(edge.text)

  // #3362: a sideways bump's label is on its run, as mermaid@12.3.0 has it.
  if (isPath(edge, hintedSideBump(graph, edge))) {
    const [a, b] = [edge.path[2]!, edge.path[3]!]
    // The border column is a node's: widening it would widen the box.
    if (isNodeOccupiedColumn(graph, a.x)) edge.labelLine = [a, b]
    else applyLabelLine(graph, edge, [a, b], lenLabel)
    if (ctx) holdLine(ctx, edge, [a, b])
    return
  }

  // #3317: the label of a two-step route is on the run between the steps.
  if (onStairs(graph, edge)) {
    applyLabelLine(graph, edge, [edge.path[2]!, edge.path[3]!], lenLabel)
    return
  }

  // #3346: each Z of a same-pair group between neighbouring layers carries its
  // label beside its own long vertical leg, as mermaid@12.3.0 lays it out: the
  // drop into the target when it bends before the middle (the label is below
  // the bend), the leg out of the source when it bends after it. `planJogRows`
  // (port-offsets.ts) draws the bend on that side.
  if (
    edge.path.length === 4 &&
    graph.edges.some((o) => o.zLane && o.from === edge.from && o.to === edge.to)
  ) {
    const bend = graph.edgeHints!.get(edge)!.bend
    const late = bend !== undefined && bend >= 0.5
    const [a, b] = edge.path.slice(late ? 0 : 2, late ? 2 : 4)
    applyLabelLine(graph, edge, [a!, b!], lenLabel)
    return
  }

  // #3269: a Z out of or into a crowded decision's lower half, its corners in
  // one grid cell: the label goes beside the long leg at the node's face, as
  // mermaid@12.3.0 has it on the stroke past the bend.
  if (edge.cellZ) {
    const at = edge.from.shape === 'diamond' ? 2 : 0
    const [a, b] = edge.path.slice(at, at + 2)
    applyLabelLine(graph, edge, [a!, b!], lenLabel)
    return
  }

  // A riser beside the target (#3231) is one row: the label rides the long run.
  if (edge.denseRiser) {
    applyLabelLine(graph, edge, [edge.path[0]!, edge.path[1]!], lenLabel)
    return
  }

  // A side-entry route into a centered fan-in child (see determinePath) is
  // an L whose horizontal leg is a single gap wide; the label goes on the
  // vertical drop beside the parent, not on that stub.
  if (
    hasLabeledFanIn(graph, edge.to) &&
    (dirEquals(edge.endDir, Left) || dirEquals(edge.endDir, Right)) &&
    edge.path.length >= 2 &&
    edge.path[0]!.x === edge.path[1]!.x
  ) {
    applyLabelLine(graph, edge, [edge.path[0]!, edge.path[1]!], lenLabel)
    return
  }

  // A bent route into a centered, labelled LR/RL fan-in carries its label on the
  // run out of the source, as mermaid puts it, not beside the drop (#3258).
  if (
    edge.path.length === 4 &&
    edge.to.fanInCentered === true &&
    graph.edges.every((e) => e.to !== edge.to || e.text.length > 0) &&
    edge.path[0]!.y === edge.path[1]!.y &&
    edge.path[1]!.x !== edge.path[0]!.x &&
    edge.path[2]!.y === edge.path[3]!.y &&
    graph.config.graphDirection === 'LR'
  ) {
    // The gap column past the source's border holds the run, and the label is
    // centred between the border and the corner in the middle of that column:
    // it needs twice the label and its stroke cells. Widen that column alone (a
    // line's width would count the source node's own column too).
    const gap = edge.path[1]!.x
    graph.columnWidth.set(
      gap,
      Math.max(graph.columnWidth.get(gap) ?? 0, 2 * (lenLabel + 2)),
    )
    edge.labelLine = [edge.path[0]!, edge.path[1]!]
    return
  }

  // A straight run into a labelled side-face fan-in keeps a stroke cell either
  // side of its label, as mermaid's line shows on both sides of it (#3258): the
  // lane that used to widen this gap is gone now each edge lands on its own cell.
  // The `+ 1` is the arrowhead's cell: a lone labelled edge gets it too.
  if (
    edge.path.length === 2 &&
    edge.path[0]!.y === edge.path[1]!.y &&
    hasLabeledFanIn(graph, edge.to)
  ) {
    applyLabelLine(graph, edge, [edge.path[0]!, edge.path[1]!], lenLabel + 1)
    return
  }

  // A flow-face fan-out edge that bends carries its label on the drop into
  // the target, as Mermaid does, not on the bar it shares with its siblings.
  if (
    edge.path.length >= 3 &&
    !bendsInGap(graph, edge) &&
    (leavesFlowFace(graph, edge, graph.config.graphDirection) ||
      leavesRightFace(graph, edge, graph.config.graphDirection))
  ) {
    const [a, b] = edge.path.slice(-2) as [GridCoord, GridCoord]
    // Not when, in a horizontal flow, that drop runs up the target's own border
    // column (a hinted route into a side face): the label beside it would widen the column and
    // with it the node's box, over the strokes on its other face (#3318).
    // mermaid@12.3.0 labels the run out of the source there; the search below
    // finds it.
    if (
      graph.config.graphDirection !== 'LR' ||
      a.x !== b.x ||
      !isNodeOccupiedColumn(graph, a.x)
    ) {
      applyLabelLine(graph, edge, [a, b], lenLabel)
      return
    }
  }

  // Every routed path is axis-aligned (A* is 4-directional and
  // tryDirectPath builds explicit L-shapes), with one exception:
  // determinePath's Case-4 direct fallback, `[prefFrom, prefTo]`, which is
  // a single *diagonal* segment. draw-lines.ts's drawLine never draws a
  // diagonal — it draws that segment as an L, horizontal-first (along
  // from.y to to.x, then down/up to to.y). A label centered on the
  // diagonal itself lands mid-way between the two legs, in open grid that
  // has nothing to do with this edge and is often right next to some
  // *other* edge's connector (#418, "All Edge Styles": the `thick` label
  // abutting the dotted edge's column). Expand any diagonal segment into
  // the same two legs drawLine will draw, so the label search below only
  // ever considers line segments that actually get drawn.
  const points = expandDiagonalSegments(edge.path)
  const pathLen = points.length

  // Collect all segments with their widths and orientation
  const segments: {
    line: [GridCoord, GridCoord]
    width: number
    index: number
    isVertical: boolean
  }[] = []

  for (let i = 1; i < pathLen; i++) {
    const p1 = points[i - 1]!
    const p2 = points[i]!
    const line: [GridCoord, GridCoord] = [p1, p2]
    const width = calculateLineWidth(graph, line)
    // A segment is vertical if X coords are same, horizontal if Y coords are same
    const isVertical = p1.x === p2.x
    segments.push({ line, width, index: i, isVertical })
  }

  // A segment whose *interior* (every cell strictly between its own two
  // endpoints — not the endpoints themselves, which are expected to touch
  // a node border or a path corner) passes through a cell owned by some
  // node's 3x3 block is a bad place for a label: the label text would be
  // drawn across that node's own box-drawing characters instead of open
  // grid. An ordinary A*/direct-routed path never does this (routing
  // itself avoids node-occupied cells), but edge-routing.ts's parallel
  // lane paths (buildParallelLanePath, for true multi-edges — see #329)
  // are constructed directly rather than pathfound, and their short jog
  // back into the target can otherwise look, by the width-only heuristic
  // below, like the best available segment even though it runs straight
  // across the target's own border row/column.
  const clearOfNodes = (line: [GridCoord, GridCoord]): boolean =>
    interiorCellsClearOfNodes(graph, pathCells(line))

  // A segment is "terminal" when one of its own two endpoints IS the
  // source's or target's box-border attachment point — i.e. it's the very
  // first or very last segment of the path. `clearOfNodes` above can't
  // catch a bad terminal segment on its own: it only inspects *interior*
  // cells (by design — a path's endpoints are expected to touch a node
  // border), so a short, node-adjacent segment with no interior cells at
  // all (e.g. the single-grid-step box-start connector straight into a
  // node) sails through as "clear" even though its own endpoint sits
  // exactly on that node's border column/row. Centering a label on such a
  // segment lands the text right where the border glyph (or box-start
  // connector) is drawn, silently erasing it (#450) — the label canvas is
  // merged on top of the node box canvas, so whichever writes last wins.
  // Excluding both terminal segments (not just the first, as before) from
  // the primary and "later" fallback tiers below keeps a label away from
  // either node's border, symmetric with how the first segment was already
  // excluded for being "often shared between edges from the same source
  // node".
  const isTerminalSegment = (s: (typeof segments)[number]): boolean =>
    s.index === 1 || s.index === segments.length

  // Find segments wide enough for the label, excluding terminal segments
  // (the first, often shared between edges from the same source node; and
  // the last, which is the box-start connector straight into the target —
  // see isTerminalSegment above).
  let suitableSegments = segments.filter(
    (s) => s.width >= lenLabel && !isTerminalSegment(s) && clearOfNodes(s.line),
  )
  // #2902: ELK puts a horizontal-flow label on a long horizontal run, not on the
  // vertical between two short ones. A first or last run with room for the
  // label and its stroke ends qualifies, where no horizontal run did.
  if (
    graph.config.graphDirection === 'LR' &&
    graph.edgeHints?.has(edge) &&
    // A diamond's slant leaves no room beside its tip for a label.
    edge.from.shape !== 'diamond' &&
    edge.to.shape !== 'diamond' &&
    !suitableSegments.some((s) => !s.isVertical)
  ) {
    const long = segments.filter(
      (s) => !s.isVertical && s.width >= lenLabel + 4 && clearOfNodes(s.line),
    )
    if (long.length > 0) {
      suitableSegments = [long.reduce((a, b) => (b.width > a.width ? b : a))]
    }
  }

  // A Z in a horizontal flow: ELK's bend says which end its vertical sits
  // beside (`AsciiEdgeHint.bend`), and the label goes on the long run on the
  // other side, as mermaid puts it, not beside a stroke on the vertical.
  const fromDecision = decisionZ(graph, edge)
  // Where ELK's own route has no turn (the grid's Z is the grid's), mermaid's
  // label is near the decision: the run out of it, as for a bend beside the
  // target.
  const bend =
    graph.edgeHints?.get(edge)?.bend ?? (fromDecision ? 1 : undefined)
  if (
    bend !== undefined &&
    // A diamond's slant leaves no room beside its tip for a label; a Z out of
    // a decision starts on a slant port of its own (#3345).
    (fromDecision ||
      (edge.from.shape !== 'diamond' && edge.to.shape !== 'diamond')) &&
    !edge.clusterSource &&
    !edge.clusterTarget &&
    graph.config.graphDirection === 'LR' &&
    segments.length === 3 &&
    segments[1]!.isVertical &&
    !segments[0]!.isVertical &&
    !segments[2]!.isVertical
  ) {
    const [far, near] =
      bend < 0.5 ? [segments[2]!, segments[0]!] : [segments[0]!, segments[2]!]
    // Where the grid bends on the other side of the gap than ELK does, the run
    // ELK would label is the short one: keep the search below.
    // ... or where ELK's vertical sits beside the source: that run out of the
    // source's wall is a stub of the bend's own width, too short for any label
    // (the gap column's width goes to the far run), so the label goes on the far
    // one as mermaid@12.3.0 draws it (#3311).
    // Each run is measured without its node's own border column: a stadium's
    // is a cell wider than a box's, which says nothing about the runs (#3317).
    const run = (s: (typeof segments)[number], end: GridCoord): number =>
      s.width - graph.columnWidth.get(end.x)!
    const short =
      bend >= 0.5 && run(far, points[0]!) < run(near, points[pathLen - 1]!)
    if (!short) {
      // #3345: the run into the target is the share of the gap column past
      // the vertical, drawn at ELK's bend. Widen the column so that share
      // holds the label, a stroke cell each side and the arrowhead (the
      // width `applyLabelLine` gives a Z between plain nodes, #3317).
      if (
        fromDecision &&
        far === segments[2] &&
        Math.abs(points[3]!.x - points[0]!.x) === 2
      ) {
        const gap = points[1]!.x
        const plain = lenLabel + 2
        graph.columnWidth.set(
          gap,
          Math.max(
            // The vertical's own width: the gap column's, as measured above.
            segments[1]!.width,
            plain + 2,
            Math.ceil((plain + 1.5) / (1 - bend)) - 1,
          ),
        )
      }
      applyLabelLine(graph, edge, far.line, lenLabel)
      return
    }
  }

  // Segments a label would sit on, best first: not already holding another
  // edge's label, then running along as few cells of other edges as possible.
  // Without `ctx` (a caller that routes one edge at a time) nothing is known
  // about the other edges, so every segment ranks equal and the original
  // "closest to the target" order decides.
  const ownEnds = new Set(
    [edge.path[0], edge.path[edge.path.length - 1]].map((c) =>
      c ? `${c.x},${c.y}` : '',
    ),
  )
  const rank = (line: [GridCoord, GridCoord]): [number, number] => {
    if (!ctx) return [0, 0]
    const cells = pathCells(line)
    let shared = 0
    for (const cell of cells) {
      const key = `${cell.x},${cell.y}`
      if (ownEnds.has(key)) continue
      const others = ctx.cover.get(key)
      if (others && [...others].some((o) => o !== edge)) shared++
    }
    const keys = new Set(cells.map((c) => `${c.x},${c.y}`))
    return [heldByOther(ctx, keys, edge) ? 1 : 0, shared]
  }
  const byRank = (
    a: { line: [GridCoord, GridCoord]; index: number },
    b: { line: [GridCoord, GridCoord]; index: number },
  ): number => {
    const ra = rank(a.line)
    const rb = rank(b.line)
    // #3158: a hook's last leg carries the arrowhead into its node, so a
    // self-loop's label goes on the first leg, not over the arrowhead.
    const toward = isPlainLeftHook(edge) ? a.index - b.index : b.index - a.index
    return ra[0] - rb[0] || ra[1] - rb[1] || toward
  }

  let largestLine: [GridCoord, GridCoord]

  if (suitableSegments.length > 0) {
    // Prefer segments near the end of the path (closer to target)
    // This avoids the shared initial segments from source
    suitableSegments.sort(byRank)
    largestLine = suitableSegments[0]!.line
  } else {
    // Fall back to any suitable segment, including a terminal one (the
    // first or last — see isTerminalSegment above): a very short path with
    // no non-terminal segment at all has nothing better to offer, and a
    // label landing on a terminal segment's *interior* is still preferable
    // to no label at all. (A terminal segment with literally zero interior
    // cells — the box-start-connector case #450 was filed against — can
    // still slip through here; that's an accepted last-resort trade-off,
    // not a regression, since this tier only runs once every non-terminal
    // segment has already been ruled out.)
    // A vertical segment no other edge runs along qualifies however narrow
    // it is: its label goes beside the stroke (draw-arrows.ts), so the
    // column's width is no limit, and it beats landing on a segment another
    // edge shares (#1347).
    const alone = (s: (typeof segments)[number]): boolean => {
      if (!ctx || !s.isVertical) return false
      // Widening a node's own column to make room would inflate its box.
      if (isNodeOccupiedColumn(graph, s.line[0].x)) return false
      const [taken, shared] = rank(s.line)
      return taken === 0 && shared === 0
    }
    let fallbackSegments = segments.filter(
      (s) => (s.width >= lenLabel || alone(s)) && clearOfNodes(s.line),
    )
    // Every candidate already holds another edge's label: writing over it
    // erases one of the two (#1392). A vertical segment nobody else uses
    // still takes the label beside its stroke, even if that widens a node's
    // own column; that beats losing a label.
    if (
      ctx &&
      graph.config.graphDirection === 'LR' &&
      fallbackSegments.length > 0 &&
      fallbackSegments.every((s) => rank(s.line)[0] === 1)
    ) {
      // Its end cells are corners shared with the other path; only the
      // interior decides whether a label already sits on it.
      const holdsLabel = (line: [GridCoord, GridCoord]): boolean => {
        const inner = new Set(
          pathCells(line)
            .slice(1, -1)
            .map((c) => `${c.x},${c.y}`),
        )
        return heldByOther(ctx, inner, edge)
      }
      const free = segments.filter(
        (s) => s.isVertical && clearOfNodes(s.line) && !holdsLabel(s.line),
      )
      if (free.length > 0) fallbackSegments = free
    }
    if (fallbackSegments.length > 0) {
      fallbackSegments.sort(byRank)
      largestLine = fallbackSegments[0]!.line
    } else {
      // No segment both wide enough and clear of nodes — prefer the
      // widest segment that's at least clear of nodes (its column can
      // still be widened below to fit the label). Still prefer a
      // non-terminal segment here too: a multi-segment lane path
      // (buildParallelLanePath) can have every one of its later segments
      // come up too narrow for this tier (e.g. a single-gutter-column
      // "gutter" candidate — see that function's doc), and without this,
      // the widest-clear-segment sort below would happily fall back to the
      // *first* segment purely because it's typically the widest (it's on
      // the shared trunk row every sibling edge from the same source
      // uses) — reintroducing the exact same-row label collision this
      // whole terminal-segment exclusion exists to prevent, just via this
      // tier instead of the ones above. Only fall back further — first to
      // *any* clear segment regardless of terminal-ness, then to every
      // segment — when nothing clear survives even that relaxation (a
      // single-segment edge with no room to exclude anything, or a segment
      // that runs through a node with no alternative at all).
      const clearLaterSegments = segments.filter(
        (s) => !isTerminalSegment(s) && clearOfNodes(s.line),
      )
      const clearSegments = segments.filter((s) => clearOfNodes(s.line))
      const pool =
        clearLaterSegments.length > 0
          ? clearLaterSegments
          : clearSegments.length > 0
            ? clearSegments
            : segments
      // A segment no other edge runs along comes first: a label on a shared
      // one reads as belonging to every edge on it (#1347). Width decides
      // between equals, as before.
      const poolRank = (s: (typeof segments)[number]): [number, number] => {
        const [taken, shared] = rank(s.line)
        // A segment too short for the label whose every column belongs to a
        // node can only be widened by inflating that node's box, so it comes
        // last (a vertical one is a single such column).
        const lo = Math.min(s.line[0].x, s.line[1].x)
        const hi = Math.max(s.line[0].x, s.line[1].x)
        let inflates = s.width < lenLabel
        for (let x = lo; inflates && x <= hi; x++) {
          if (!isNodeOccupiedColumn(graph, x)) inflates = false
        }
        return [taken, shared + (inflates ? 1000 : 0)]
      }
      pool.sort((a, b) => {
        const ra = poolRank(a)
        const rb = poolRank(b)
        return ra[0] - rb[0] || ra[1] - rb[1] || b.width - a.width
      })
      if (pool.length > 0) {
        largestLine = pool[0]!.line
      } else {
        // No segments at all: edge.path has fewer than 2 points. This
        // happens when a routed edge's preferred from/to grid coordinates
        // coincide (e.g. closely-spaced/adjacent nodes), so getPath (see
        // pathfinder.ts) returns a single-point path. Treat it as a
        // degenerate zero-length line at that point instead of indexing
        // past the end of a 1-element (or empty) array.
        const only = edge.path[0] ?? { x: 0, y: 0 }
        largestLine = [only, only]
      }
    }
  }

  // #1413: two edges sharing a lane can pick the very same segment, and the
  // later label then overwrites the earlier one. When the pick's interior
  // already holds another edge's label, move to a vertical segment of this
  // edge whose interior is free; its label goes beside the stroke.
  if (ctx && graph.config.graphDirection !== 'LR') {
    const holdsOther = (line: [GridCoord, GridCoord]): boolean => {
      const inner = new Set(
        pathCells(line)
          .slice(1, -1)
          .map((c) => `${c.x},${c.y}`),
      )
      // This edge isn't in `chosen` yet (labels fixed in routing return early).
      return heldByOther(ctx, inner)
    }
    if (holdsOther(largestLine)) {
      const free = segments.filter(
        (s) =>
          s.isVertical &&
          !isTerminalSegment(s) &&
          clearOfNodes(s.line) &&
          !isNodeOccupiedColumn(graph, s.line[0].x) &&
          !holdsOther(s.line),
      )
      if (free.length > 0) largestLine = free.sort(byRank)[0]!.line
    }
  }

  applyLabelLine(graph, edge, largestLine, lenLabel)
  if (ctx) holdLine(ctx, edge, largestLine)
}

/**
 * Replace every diagonal step in `path` (consecutive points that differ in
 * both x and y) with the two axis-aligned legs draw-lines.ts's drawLine
 * actually draws for it: horizontal first, to the corner `{x: next.x,
 * y: prev.y}`, then vertical. Axis-aligned steps pass through unchanged, so
 * an ordinary routed path comes back identical. Only determinePath's Case-4
 * direct fallback produces a diagonal in practice — see determineLabelLine.
 */
export function expandDiagonalSegments(path: GridCoord[]): GridCoord[] {
  const out: GridCoord[] = []
  for (const point of path) {
    const prev = out[out.length - 1]
    if (prev && prev.x !== point.x && prev.y !== point.y) {
      out.push({ x: point.x, y: prev.y })
    }
    out.push(point)
  }
  return out
}

/**
 * Finish assigning a label to `line`: widen whichever column its midpoint
 * falls in enough to fit the label, then commit `edge.labelLine`. Shared
 * tail for `determineLabelLine`'s own segment-search heuristic above and
 * `buildParallelLanePath`'s explicit segment choice below — the latter
 * already knows exactly which segment is correct for its own lane (see
 * that function's doc for why the heuristic above can't reliably infer it
 * for a parallel-lane path), so it skips straight to this shared finish
 * instead of going through the search.
 *
 * The chosen column must not be one a node itself occupies (its 3-column
 * border/content/border block, reserved in reserveSpotInGrid): a shared
 * trunk segment often passes directly over/adjacent to another node's
 * reserved columns on its way elsewhere, and if the label's midpoint
 * happens to land there, widening it to fit the label inflates that
 * node's own border-column width — which then drags things anchored to
 * that column's *center* (like the box-start ├/┤/┬/┴ connector in
 * draw-arrows.ts, computed via gridToDrawingCoord) away from the node's
 * actual, fixed-width rendered border. Search outward from the ideal
 * midpoint for the nearest column in the segment that isn't node-owned.
 */
function applyLabelLine(
  graph: AsciiGraph,
  edge: AsciiEdge,
  line: [GridCoord, GridCoord],
  lenLabel: number,
): void {
  const minX = Math.min(line[0].x, line[1].x)
  const maxX = Math.max(line[0].x, line[1].x)
  const idealX = minX + Math.floor((maxX - minX) / 2)
  const middleX = findNonNodeColumn(graph, minX, maxX, idealX)

  // A segment already wide enough for the label needs no widening. When its
  // only candidate column is a node's own, widening it anyway inflates that
  // node's box (a long label on a short hop out of `Reconnecting` made the
  // node and everything in its column ten cells wider, #1349).
  const pairWidth = pairColumnWidth(graph, edge, lenLabel)
  // A horizontal stroke's start arrowhead takes the first stroke cell (#1438),
  // beside the end arrowhead's, so the label needs one more cell.
  const horizontal = line[0].y === line[1].y
  // A straight edge out of a right-face decision crosses the branch trunk at
  // its column's centre; the label sits right of it, between a gap cell and
  // the arrowhead (#2366).
  const crossesTrunk =
    horizontal && edge.from.fanOutCentered === true && edge.path.length === 2
  // A hinted Z whose three legs lie in one gap column, between plain nodes:
  // the column also holds the vertical, drawn at ELK's bend between the two
  // faces and at least two cells off either (`planJogRows`, port-offsets.ts),
  // so the run left for the label is the larger share of the column, not all
  // of it (#3317).
  const p = edge.path
  const zInGap =
    horizontal &&
    edge.hintedFaces === true &&
    p.length === 4 &&
    Math.abs(p[3]!.x - p[0]!.x) === 2 &&
    maxX - minX === 1 &&
    edge.from.shape !== 'diamond' &&
    edge.to.shape !== 'diamond'
  const plain = lenLabel + 2 + (horizontal && edge.hasArrowStart ? 2 : 0)
  const bend = (zInGap && graph.edgeHints!.get(edge)!.bend) || 1
  // A vertical flow's self-loop leg between two corners, widened at the column
  // one of the corners stands in: the stroke reaches only that column's centre,
  // so half its width is the leg's. mermaid@12.3.0 shows line on both sides of
  // a label; twice the label and a cell leaves a stroke cell each side, one
  // more for an even label, which is centred a cell to the left (#3346).
  const loopLeg =
    horizontal &&
    edge.from === edge.to &&
    graph.config.graphDirection !== 'LR' &&
    (middleX === minX || middleX === maxX) &&
    p.indexOf(line[0]) > 0
  // A lone left hook's label is drawn left of its vertical leg (draw-arrows.ts,
  // #3158), and the leg stands two cells from its node (port-offsets.ts). In
  // the first column the canvas grows to the left for the label; in a later
  // one the gutter column holds it: a blank cell, the label, a blank cell, the
  // leg and its two-cell run, so the label keeps clear of the node to its
  // left, as mermaid@12.3.0 keeps it (#3363).
  const besideHook =
    isPlainLeftHook(edge) && minX > 0 && splitLines(edge.text).length === 1
  const need = crossesTrunk
    ? 2 * lenLabel + 5
    : besideHook
      ? lenLabel + 5
      : loopLeg
        ? 2 * (lenLabel + 1) - (lenLabel % 2)
        : zInGap
          ? Math.max(
              plain + 2,
              Math.ceil((plain + 1.5) / Math.max(bend, 1 - bend)) - 1,
            )
          : plain
  // A vertical segment's label goes beside the stroke and needs the column's
  // own width, so only a horizontal one is exempt.
  const wideEnough =
    horizontal &&
    isNodeOccupiedColumn(graph, middleX) &&
    pairWidth === 0 &&
    calculateLineWidth(graph, line) >= need
  // A label wider than its layer's columns is centred on them all the same and
  // makes its room in the gaps either side, not half way along the run (#3361).
  const spilled =
    (horizontal ? gapStretch(graph, edge, line, lenLabel) : undefined) ??
    layerStretch(graph, edge, line, lenLabel, true)
  // #3364: a left hook's label with nothing but empty space to its left is
  // drawn out into it (the canvas grows), so the gap column, which another
  // node's box may span, keeps its width.
  const runsOut =
    edge.from === edge.to &&
    dirEquals(edge.startDir, Left) &&
    dirEquals(edge.endDir, Left) &&
    splitLines(edge.text).length === 1 &&
    minX > 0 &&
    hookRunsOut(graph, edge.from, false)
  if (!wideEnough && !spilled && !runsOut) {
    const current = graph.columnWidth.get(middleX) ?? 0
    graph.columnWidth.set(middleX, Math.max(current, need, pairWidth))
  }

  edge.labelLine = spilled ??
    layerStretch(graph, edge, line, lenLabel, false) ?? [line[0], line[1]]
}

/**
 * #3317: mermaid@12.3.0 lays the label of an edge that spans layers out in the
 * middle one, so it sits over that layer's nodes, not half way along the run.
 * The provider names a node of that layer (`AsciiEdgeHint.labelOver`); where a
 * horizontal run passes the node's three grid columns, the label line is the
 * stretch across them (a vertical run never spans three). Not where another
 * edge crosses or shares the stretch: the label stays centred on the run.
 *
 * A label wider than the columns (`spill`) is still centred on them, as
 * mermaid centres it on the layer, and its ends reach into the gap column on
 * each side: those are widened, since widening a node's column would widen its
 * box (#3361). The run has to pass both gap columns whole.
 */
function layerStretch(
  graph: AsciiGraph,
  edge: AsciiEdge,
  line: [GridCoord, GridCoord],
  lenLabel: number,
  spill: boolean,
): [GridCoord, GridCoord] | undefined {
  const over = graph.edgeHints?.get(edge)?.labelOver
  // The hint is a provider's: an id that names no placed node is ignored.
  const col = graph.nodes.find((n) => n.name === over && n.gridCoord)
    ?.gridCoord!.x
  if (col === undefined) return undefined
  const y = line[0].y
  const across: [GridCoord, GridCoord] = [
    { x: col, y },
    { x: col + 2, y },
  ]
  // Cells of the label and its stroke cell past the node's columns, per side.
  const past = Math.ceil((lenLabel + 2 - calculateLineWidth(graph, across)) / 2)
  // A run that ends in one of those gap columns ends on a corner there, drawn
  // wherever `planJogRows` (port-offsets.ts) puts the bend: no room is known.
  // Not so the run of a bump (#3362): its corners stand at their columns'
  // centres, so half of an end column is the run's.
  // The same for the run between two steps (#3317).
  const bump = onStairs(graph, edge) || isPath(edge, hintedBump(graph, edge))
  const pad = spill ? (bump ? 1 : 2) : 0
  const lo = Math.min(line[0].x, line[1].x)
  const hi = Math.max(line[0].x, line[1].x)
  if (col - pad < lo || col + 2 + pad > hi || past > 0 !== spill) {
    return undefined
  }
  const crossed = graph.edges.some(
    (o) =>
      o !== edge &&
      o.path.some((b, i) => {
        const a = o.path[Math.max(i - 1, 0)]!
        return (
          Math.min(a.x, b.x) <= col + 2 &&
          Math.max(a.x, b.x) >= col &&
          Math.min(a.y, b.y) <= y &&
          Math.max(a.y, b.y) >= y
        )
      }),
  )
  if (crossed) return undefined
  if (spill) {
    // The run passes both gap columns, so each has a width already.
    for (const gap of [col - 1, col + 3]) {
      // Between two steps (#3317) an even label, centred a cell to the left,
      // takes a cell more, or it would touch the corner.
      const slack = lenLabel % 2 === 0 && onStairs(graph, edge) ? 3 : 1
      const need = gap === lo || gap === hi ? 2 * past + slack : past
      graph.columnWidth.set(gap, Math.max(graph.columnWidth.get(gap)!, need))
    }
  }
  return line[0].x < line[1].x ? across : [across[1], across[0]]
}

/**
 * #3360: mermaid@12.3.0 lays a label out in a layer of its own when the middle
 * of its edge falls between two node layers, so the label sits in that gap,
 * beside the labels of the edges between those two layers. The provider names
 * a node of the layer before the gap (`AsciiEdgeHint.labelAfter`); where a
 * horizontal run passes the gap column after that node, the label line is the
 * stretch from the column before it to the one after, centred on the gap,
 * which is widened to hold the label and a stroke cell each side. A run that
 * ends in the gap column ends on a corner at its centre: the label takes the
 * half past the corner. Not where another edge crosses the stretch.
 */
function gapStretch(
  graph: AsciiGraph,
  edge: AsciiEdge,
  line: [GridCoord, GridCoord],
  lenLabel: number,
): [GridCoord, GridCoord] | undefined {
  const after = graph.edgeHints?.get(edge)?.labelAfter
  // Ponytail: not after a node in a frame: the column past it holds the
  // frame's wall, and mermaid has the label outside the wall. Lift when the
  // gap past the wall can be named.
  const node = graph.nodes.find(
    (n) => n.name === after && n.gridCoord && !getNodeSubgraph(graph, n),
  )
  const y = line[0].y
  const lo = Math.min(line[0].x, line[1].x)
  const hi = Math.max(line[0].x, line[1].x)
  const gap = node ? node.gridCoord!.x + 3 : NaN
  // The hint is a provider's: an id that names no placed node is ignored, as
  // is a node whose gap the run does not pass.
  if (!(gap >= lo && gap <= hi)) return undefined
  const from = Math.max(lo, gap - 1)
  const to = Math.min(hi, gap + 1)
  const crossed = graph.edges.some(
    (o) =>
      o !== edge &&
      o.path.some((b, i) => {
        const a = o.path[Math.max(i - 1, 0)]!
        return (
          Math.min(a.x, b.x) <= to &&
          Math.max(a.x, b.x) >= from &&
          Math.min(a.y, b.y) <= y &&
          Math.max(a.y, b.y) >= y
        )
      }),
  )
  if (crossed) return undefined
  // Half a column past a corner: the label and a stroke cell each side, and a
  // cell more for an even label, which is centred a cell towards the corner.
  const need =
    to - from === 2 ? lenLabel + 2 : 2 * (lenLabel + 3) + 1 - (lenLabel % 2)
  graph.columnWidth.set(gap, Math.max(graph.columnWidth.get(gap)!, need))
  const across: [GridCoord, GridCoord] = [
    { x: from, y },
    { x: to, y },
  ]
  return line[0].x < line[1].x ? across : [across[1], across[0]]
}

/**
 * #1284: a straight vertical reciprocal pair draws its two strokes one cell
 * either side of the column centre with each label beside its own stroke
 * (draw-arrows.ts's `strokeShift`), so the column needs a label's width plus
 * the stroke and a blank cell on each side of the centre: `2 * (label + 2)`.
 * 0 for any other edge.
 */
function pairColumnWidth(
  graph: AsciiGraph,
  edge: AsciiEdge,
  lenLabel: number,
): number {
  const from = edge.from.gridCoord
  const to = edge.to.gridCoord
  if (!from || !to || from.x !== to.x || from.y === to.y) return 0
  const partner = graph.edges.find(
    (o) => o !== edge && o.from === edge.to && o.to === edge.from,
  )
  if (!partner) return 0
  return 2 * (Math.max(lenLabel, displayWidth(partner.text)) + 2)
}

/** Calculate the total character width of a line segment by summing column widths. */
function calculateLineWidth(
  graph: AsciiGraph,
  line: [GridCoord, GridCoord],
): number {
  let total = 0
  const startX = Math.min(line[0].x, line[1].x)
  const endX = Math.max(line[0].x, line[1].x)
  for (let x = startX; x <= endX; x++) {
    total += graph.columnWidth.get(x) ?? 0
  }
  return total
}
