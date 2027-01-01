// ============================================================================
// ASCII renderer — arrow drawing (path, corners, arrowheads, box-start
// junctions, labels)
//
// Split out of draw.ts.
// ============================================================================

import {
  edgePointShifts,
  labelLineToDrawing,
  pathToDrawing,
  pathScope,
  portShifts,
  withPortShifts,
} from './port-offsets.ts'
import { crossingCount } from './stroke-crossings.ts'
import type {
  Canvas,
  DrawingCoord,
  GridCoord,
  Direction,
  AsciiGraph,
  AsciiEdge,
  AsciiEdgeMarker,
  AsciiEdgeStyle,
  AsciiNode,
  AsciiSubgraph,
} from './types.ts'
import {
  Up,
  Down,
  Left,
  Right,
  UpperLeft,
  UpperRight,
  LowerLeft,
  LowerRight,
  Middle,
  drawingCoordEquals,
  requireGridCoord,
} from './types.ts'
import { pseudoStateGlyph } from './draw-boxes.ts'
import { blankLayer, copyCanvas, drawText, write } from './canvas.ts'
import {
  denseFacingPair,
  determineDirection,
  dirEquals,
  flowLaneLabel,
  flowLanePolyline,
  isPlainLeftHook,
  isPlainTopHook,
} from './edge-routing.ts'
import { displayWidth, toDisplayCells } from './display-width.ts'
import { gridToDrawingCoord } from './grid.ts'
import { clusterFlowGroup, clusterLaneEndShift } from './cluster-boundary.ts'
import { exitGutter } from './types.ts'
import { splitLines } from './multiline-utils.ts'
import { drawLine, horizontalStroke, verticalStroke } from './draw-lines.ts'

/**
 * Draw a complete arrow (edge) between two nodes.
 * Returns 6 separate canvases for layered compositing:
 * [path, boxStart, arrowHeadEnd, arrowHeadStart, corners, label]
 *
 * Supports bidirectional arrows via edge.hasArrowStart and edge.hasArrowEnd.
 */
export function drawArrow(
  graph: AsciiGraph,
  edge: AsciiEdge,
): [Canvas, Canvas, Canvas, Canvas, Canvas, Canvas] {
  if (edge.path.length === 0) {
    const empty = blankLayer(graph.canvas)
    return [empty, empty, empty, empty, empty, empty]
  }

  const labelCanvas = drawArrowLabel(graph, edge)
  const wallEnd = clusterWallEnd(graph, edge)
  const wallStart = clusterWallStart(graph, edge)
  const flowLane = flowLanePolyline(graph, edge)
  const drop: EntryDrop | undefined = flowLane
    ? { points: flowLane, jog: [] }
    : wallEnd
      ? clusterEntryDrop(graph, edge, wallEnd)
      : clusterExitDrop(graph, edge, wallStart)
  const dx = strokeShift(graph, edge)
  const shifts =
    edgePointShifts(graph, edge) ??
    (dx === 0 ? undefined : edge.path.map(() => ({ x: dx, y: 0 })))
  const [pathCanvas, linesDrawn, lineDirs] = drawPath(
    graph,
    edge.path,
    edge.style,
    wallEnd,
    drop,
    shifts,
    // #3295: a reciprocal pair's exit leaves the wall on its own stroke.
    wallStart && { x: wallStart.x + dx, y: wallStart.y },
  )

  // A routed path can collapse to zero drawn line segments when every grid
  // point maps to the same drawing coordinate — e.g. a routed edge whose
  // preferred from/to grid coordinates coincide for closely-spaced/adjacent
  // nodes (pathfinder.ts's getPath can legitimately return a single-point
  // path in that case; see #153). With no segment to anchor to, there's
  // nothing for a box-start connector or an end arrowhead to attach to, so
  // both are skipped instead of indexing into the empty linesDrawn/lineDirs
  // arrays.
  const hasSegments = linesDrawn.length > 0
  if (hasSegments) {
    // Where the two ends were drawn, for passes that label them afterwards.
    const lastLine = linesDrawn[linesDrawn.length - 1]!
    edge.ends = {
      start: { ...linesDrawn[0]![0]!, dir: lineDirs[0]! },
      end: {
        ...lastLine[lastLine.length - 1]!,
        dir: lineDirs[lineDirs.length - 1]!,
      },
    }
  }

  /*
   * An invisible link (`A ~~~ B`) routes and reserves space like any other
   * edge, but must leave no mark. drawPath already writes spaces for its
   * segments; the box connector and corner glyphs are drawn by separate
   * passes that don't consult the line character set, so they're suppressed
   * explicitly here. Arrowheads need no guard — `~~~` carries no `>`/`o`/`x`
   * marker, so hasArrowStart/hasArrowEnd are already false.
   */
  const invisible = edge.style === 'invisible'

  const boxStartCanvas =
    hasSegments && !invisible && (!edge.hasArrowStart || wallStart)
      ? drawBoxStart(
          graph,
          edge.path,
          linesDrawn[0]!,
          edge.from,
          wallStart && { x: wallStart.x + dx, y: wallStart.y },
          edge.style,
        )
      : copyCanvas(graph.canvas)

  // An arrowless end has no glyph to bridge the last cell to the target's
  // border, which leaves a gap under a dotted stroke (┆ doesn't fill its
  // cell): tee into the border like the start does.
  if (!edge.hasArrowEnd && hasSegments && !invisible) {
    drawBoxEnd(
      graph,
      boxStartCanvas,
      linesDrawn[linesDrawn.length - 1]!,
      lineDirs[lineDirs.length - 1]!,
    )
  }

  // Draw end arrowhead only if hasArrowEnd is true (default behavior)
  let arrowHeadEndCanvas: Canvas
  if (edge.hasArrowEnd && hasSegments) {
    arrowHeadEndCanvas = drawArrowHead(
      graph,
      linesDrawn[linesDrawn.length - 1]!,
      lineDirs[lineDirs.length - 1]!,
      edge.endMarker,
    )
  } else {
    arrowHeadEndCanvas = blankLayer(graph.canvas)
  }

  // Draw start arrowhead for bidirectional edges, in the first stroke cell
  // (one cell out from the source border, mirroring the end head) so the
  // border stays intact and untee'd, like the end side's (#1438).
  let arrowHeadStartCanvas: Canvas
  if (edge.hasArrowStart && hasSegments) {
    arrowHeadStartCanvas = drawArrowHead(
      graph,
      [linesDrawn[0]![0]!],
      reverseDirection(lineDirs[0]!),
      edge.startMarker,
    )
  } else {
    arrowHeadStartCanvas = blankLayer(graph.canvas)
  }

  const cornersCanvas = invisible
    ? blankLayer(graph.canvas)
    : drawCorners(
        graph,
        edge.path,
        drop,
        shifts,
        // #3269: a Z between a decision and the node in its column whose two
        // ends are drawn in one column is a straight stroke, in its own style.
        edge.cellZ ? edge.style : undefined,
      )

  return [
    pathCanvas,
    boxStartCanvas,
    arrowHeadEndCanvas,
    arrowHeadStartCanvas,
    cornersCanvas,
    labelCanvas,
  ]
}

/**
 * Reverse a direction (for bidirectional arrow start heads).
 */
function reverseDirection(dir: Direction): Direction {
  if (dirEquals(dir, Up)) return Down
  if (dirEquals(dir, Down)) return Up
  if (dirEquals(dir, Left)) return Right
  if (dirEquals(dir, Right)) return Left
  if (dirEquals(dir, UpperLeft)) return LowerRight
  if (dirEquals(dir, UpperRight)) return LowerLeft
  if (dirEquals(dir, LowerLeft)) return UpperRight
  if (dirEquals(dir, LowerRight)) return UpperLeft
  return Middle
}

/**
 * Where a cluster-entry edge (`edge.clusterEntered`) ends: on the cluster's
 * flow-side wall, in the column (row) of its gutter cell, so the arrowhead
 * lands one cell outside it. Undefined for every other edge, and when the
 * wall isn't past the point the last leg starts from (the path then ends
 * where it is). Measured from that point, not from the gutter cell: at tight
 * padding the gutter cell can sit on or past the wall while the leg still
 * has room to reach it.
 */
function clusterWallEnd(
  graph: AsciiGraph,
  edge: AsciiEdge,
): DrawingCoord | undefined {
  const end = routedWallEnd(graph, edge) ?? backWallEnd(graph, edge)
  const sg = edge.clusterTarget
  if (!end || !sg) return end
  const landing = entryLandings(graph, sg).get(edge)
  if (landing === undefined) return end
  return graph.config.graphDirection === 'LR'
    ? { x: end.x, y: landing }
    : { x: landing, y: end.y }
}

/**
 * #3295: the wall end of an edge that comes back into its target frame from
 * below (`C --> S` with C under S in a vertical flow): mermaid@12.3.0 ends
 * every edge of a cluster on its border, so a last leg that comes up through
 * the bottom wall ends on that wall, the arrowhead one cell outside it, not on
 * the stand-in member inside. The mirror of `unplannedWallStart`. Undefined
 * when the last leg starts above the wall.
 */
function backWallEnd(
  graph: AsciiGraph,
  edge: AsciiEdge,
): DrawingCoord | undefined {
  const sg = edge.clusterTarget
  if (!sg || edge.path.length < 2) return undefined
  // The target is inside the frame, so a leg that starts below the wall
  // crosses it going up.
  const from = gridToDrawingCoord(graph, edge.path[edge.path.length - 2]!)
  const end = gridToDrawingCoord(graph, edge.path[edge.path.length - 1]!)
  // The edge back of an exit pair in a horizontal flow comes in through the
  // flow-side wall, from the right.
  if (graph.config.graphDirection === 'LR') {
    return sg.maxX < from.x && hasReciprocalPartner(graph, edge)
      ? { x: sg.maxX, y: end.y }
      : undefined
  }
  return sg.maxY < from.y ? { x: end.x, y: sg.maxY } : undefined
}

/** Any edge's drawn strokes, with its frame ends. */
function strokes(graph: AsciiGraph, edge: AsciiEdge): DrawingCoord[] {
  const end = clusterWallEnd(graph, edge)
  const drop = end
    ? clusterEntryDrop(graph, edge, end)
    : clusterExitDrop(graph, edge, clusterWallStart(graph, edge))
  return drop?.points ?? pathToDrawing(graph, edge)
}

/**
 * #3295: the straight exit pairs (their edges' indices) with a stroke that runs
 * across an edge outside the pair. mermaid@12.3.0 orders the ports so that it
 * does not; without that order the pair keeps the side lane.
 */
export function crossedExitPairs(graph: AsciiGraph): Set<number> {
  const crossed = new Set<number>()
  const straight = graph.edges.filter((e) => e.straightExit)
  if (straight.length === 0) return crossed
  withPortShifts(graph, () => {
    for (const exit of straight) {
      const group = graph.edges.filter(
        (e) => e.parallelLane?.usedOffsets === exit.parallelLane!.usedOffsets,
      )
      // Both strokes moved off the centre, the partner's too.
      const across = group.some((edge) => {
        // An exit is drawn from the wall, not from inside the frame.
        const [from, to] = pathToDrawing(graph, edge)
        const y = edge.clusterSource?.maxY ?? from!.y
        const drawn = [{ x: from!.x, y }, to!]
        return graph.edges.some(
          (o) =>
            !group.includes(o) &&
            o.path.length > 1 &&
            crossingCount(drawn, strokes(graph, o)) > 0,
        )
      })
      if (across) for (const e of group) crossed.add(graph.edges.indexOf(e))
    }
  })
  return crossed
}

/**
 * Where an engaged cluster exit (#1330) starts: on the cluster's flow-side
 * wall, in the stub's own column (row), instead of on
 * the stand-in member's face. The box-start connector then lands on the
 * wall (`┬`), so the edge reads as leaving the cluster and the member's own
 * border stays intact. Undefined for every other edge. The planner puts the
 * gutter cell past the wall (`planClusterExits`), so the first leg always
 * runs on beyond it.
 */
function clusterWallStart(
  graph: AsciiGraph,
  edge: AsciiEdge,
): DrawingCoord | undefined {
  const sg = edge.clusterSource
  if (!sg) return undefined
  if (graph.clusterExitPlans?.get(sg)?.edges.has(edge) !== true) {
    const at = unplannedWallStart(graph, edge, sg)
    if (!at) return undefined
    const dx = ownExitColumn(graph, edge, at)
    if (!dx) return at
    const own = { x: at.x + dx, y: at.y }
    return addsCrossing(graph, edge, at, own) ? at : own
  }
  // An engaged exit's path is the stub then the outside leg: >= 2 points.
  const start = gridToDrawingCoord(graph, edge.path[0]!)
  const landing = exitLandings(graph, sg).get(edge)
  return graph.config.graphDirection === 'LR'
    ? { x: sg.maxX, y: landing ?? start.y }
    : { x: landing ?? start.x, y: sg.maxY }
}

/** An exit's drawn strokes when it leaves the wall at `start`. */
function exitStrokes(
  graph: AsciiGraph,
  edge: AsciiEdge,
  start: DrawingCoord,
): DrawingCoord[] {
  return (
    clusterExitDrop(graph, edge, start)?.points ?? [
      start,
      ...pathToDrawing(graph, edge).slice(1),
    ]
  )
}

/** Any edge's drawn strokes, an exit's from its wall (no column of its own). */
function drawnStrokes(graph: AsciiGraph, edge: AsciiEdge): DrawingCoord[] {
  const sg = edge.clusterSource
  const start =
    sg &&
    (graph.clusterExitPlans?.get(sg)?.edges.has(edge)
      ? clusterWallStart(graph, edge)
      : unplannedWallStart(graph, edge, sg))
  return start ? exitStrokes(graph, edge, start) : pathToDrawing(graph, edge)
}

/**
 * #3295: whether moving an exit from `at` to `own` makes it cross an edge more
 * often. mermaid@12.3.0 orders the ports so that it does not; without that
 * order the exit keeps the shared stroke.
 */
function addsCrossing(
  graph: AsciiGraph,
  edge: AsciiEdge,
  at: DrawingCoord,
  own: DrawingCoord,
): boolean {
  const [before, after] = [
    exitStrokes(graph, edge, at),
    exitStrokes(graph, edge, own),
  ]
  return graph.edges.some((o) => {
    if (o === edge || o.path.length < 2) return false
    const other = drawnStrokes(graph, o)
    return crossingCount(after, other) > crossingCount(before, other)
  })
}

/** Columns between an exit and the member's edge it would leave beside. */
const OWN_EXIT_GAP = 2

/**
 * #3295: an exit that turns under the wall, and would leave it down the stroke
 * of an edge of the member inside (`S --> C` beside `a --> B`), starts a port
 * over, to the side it turns: mermaid@12.3.0 gives it a point of its own on
 * the border. `clusterExitDrop` draws the leg from there. 0 when the two
 * already have cells of their own, the exit does not turn or it ends on a frame. (A horizontal
 * flow's wall is a column right of every member's port, so none is shared.)
 */
function ownExitColumn(
  graph: AsciiGraph,
  edge: AsciiEdge,
  at: DrawingCoord,
): number {
  const turn = edge.path[2]
  // An edge into another frame is drawn from its entry drop, which starts on
  // the routed column: a tee moved off it would hang on nothing.
  if (!turn || edge.clusterTarget) return 0
  const column = (e: AsciiEdge): number =>
    gridToDrawingCoord(graph, e.path[0]!).x +
    (edgePointShifts(graph, e)?.[0]?.x ?? 0)
  const shared = graph.edges.some(
    (o) =>
      o !== edge &&
      !o.clusterSource &&
      o.from === edge.from &&
      o.path.length > 1 &&
      o.path[1]!.x === edge.path[0]!.x &&
      column(o) === at.x,
  )
  return shared
    ? Math.sign(gridToDrawingCoord(graph, turn).x - at.x) * OWN_EXIT_GAP
    : 0
}

/**
 * The wall start of an exit the planner did not engage (a sibling fan, a lone
 * exit): mermaid@12.3.0 starts every edge of a cluster on its border, so a
 * first leg that runs along the flow past the flow-side wall begins on the
 * wall, in the leg's own row (column), at the port shift the leg is drawn at,
 * not on the stand-in's face (#3278). Undefined when the first leg turns
 * before the wall or runs against the flow.
 */
function unplannedWallStart(
  graph: AsciiGraph,
  edge: AsciiEdge,
  sg: AsciiSubgraph,
): DrawingCoord | undefined {
  if (edge.path.length < 2) return undefined
  const lr = graph.config.graphDirection === 'LR'
  const shift = edgePointShifts(graph, edge)?.[0] ?? { x: 0, y: 0 }
  const start = gridToDrawingCoord(graph, edge.path[0]!)
  const next = gridToDrawingCoord(graph, edge.path[1]!)
  const [a, b, wall] = lr
    ? [start.x, next.x, sg.maxX]
    : [start.y, next.y, sg.maxY]
  if (!(a < wall && wall < b)) return undefined
  return lr
    ? { x: wall, y: start.y + shift.y }
    : { x: start.x + shift.x, y: wall }
}

/**
 * Where each engaged exit of `sg` leaves along its flow-side wall (#1182).
 * Real mermaid clips every edge at its own point on the cluster border; the
 * planner's shared stub puts them all on one cell. Each exit instead takes the
 * wall cell nearest its target's centre, in target order so the drops never
 * cross, kept apart by `PREFERRED_ENTRY_GAP` (or `MIN_ENTRY_GAP` when the wall
 * is narrow). A lane group (same stand-in and target) leaves together, so it
 * counts once. Empty (no override: all share the stub's cell) when the wall is
 * too narrow to give each exit its own cell. Like entry landings this is
 * drawn, not routed, so occupancy is unchanged.
 */
function exitLandings(
  graph: AsciiGraph,
  sg: AsciiSubgraph,
): Map<AsciiEdge, number> {
  const landings = new Map<AsciiEdge, number>()
  const plan = graph.clusterExitPlans?.get(sg)
  if (!plan) return landings
  const lr = graph.config.graphDirection === 'LR'

  // A flow group (#2737) leaves as strokes two cells apart about the target's
  // centre, straight down to its flow-side face.
  if (!lr) {
    for (const edge of plan.edges) {
      if (!clusterFlowGroup(graph, edge)) continue
      const to = requireGridCoord(edge.to)
      landings.set(
        edge,
        gridToDrawingCoord(graph, { x: to.x + 1, y: to.y }).x +
          clusterLaneEndShift(graph, edge),
      )
    }
  }
  const units = new Map<unknown, AsciiEdge[]>()
  for (const edge of plan.edges) {
    if (landings.has(edge)) continue
    const key = edge.parallelLane?.usedOffsets ?? edge
    const unit = units.get(key)
    if (unit) unit.push(edge)
    else units.set(key, [edge])
  }
  // A composite with regions engages on one exit (#3013): its stand-in sits in
  // a region, not at the target's column, so the exit still lands at the target.
  if (units.size < 2 && !sg.children.some((c) => c.region)) return landings

  const ranked = [...units.values()]
    .map((edges) => {
      const to = requireGridCoord(edges[0]!.to)
      const centre = gridToDrawingCoord(
        graph,
        lr ? { x: to.x, y: to.y + 1 } : { x: to.x + 1, y: to.y },
      )
      return { edges, want: lr ? centre.y : centre.x }
    })
    // Stable, so exits aimed at the same cell keep edge order.
    .sort((a, b) => a.want - b.want)
  // A cell clear of the corner reads better than a tee beside it; a wall too
  // narrow for that settles for the cell next to the corner.
  const first = lr ? sg.minY : sg.minX
  const last = lr ? sg.maxY : sg.maxX
  let spread: number[] | undefined
  for (const inset of [2, 1]) {
    const lo = first + inset
    const hi = last - inset
    const wanted = ranked.map((r) => Math.min(hi, Math.max(lo, r.want)))
    spread =
      pushApart(wanted, lo, hi, PREFERRED_ENTRY_GAP) ??
      pushApart(wanted, lo, hi, MIN_ENTRY_GAP)
    if (spread) break
  }
  if (!spread) return landings
  ranked.forEach((r, i) => {
    for (const edge of r.edges) landings.set(edge, spread[i]!)
  })
  return landings
}

/**
 * The drawn shape of an engaged exit whose landing is not the stub's cell:
 * from its wall cell straight out to the gutter line, then on along the
 * routed outside leg. Mirrors `clusterEntryDrop`; undefined when the edge
 * starts where it was routed.
 */
function clusterExitDrop(
  graph: AsciiGraph,
  edge: AsciiEdge,
  start: DrawingCoord | undefined,
): EntryDrop | undefined {
  if (!start || edge.path.length < 2) return undefined
  const lr = graph.config.graphDirection === 'LR'
  // Shifted, so a lane's end run (#1331) keeps its own row/column in the drop.
  const points = pathToDrawing(graph, edge)
  const stub = points[0]!
  if ((lr ? stub.y : stub.x) === (lr ? start.y : start.x)) return undefined

  const gutter = points[1]!
  const moved: DrawingCoord = lr
    ? { x: gutter.x, y: start.y }
    : { x: start.x, y: gutter.y }
  const rest = points.slice(2)
  // The routed leg left the gutter along the bus (or straight on, for a
  // collinear target); from the moved point it may now need an elbow.
  const next = rest[0]
  const elbow: DrawingCoord[] =
    next && next.x !== moved.x && next.y !== moved.y
      ? [lr ? { x: moved.x, y: next.y } : { x: next.x, y: moved.y }]
      : []
  // The landing can coincide with a routed corner, leaving a zero-length run
  // that `drawCorners` would read as a bend.
  const drawn = [start, moved, ...elbow, ...rest].filter(
    (p, i, all) => i === 0 || !drawingCoordEquals(p, all[i - 1]!),
  )
  return { points: drawn, jog: [moved, ...elbow] }
}

/** `clusterWallEnd` before any spreading: the gutter cell's own column (row). */
function routedWallEnd(
  graph: AsciiGraph,
  edge: AsciiEdge,
): DrawingCoord | undefined {
  const sg = edge.clusterTarget
  const last = edge.path[edge.path.length - 1]
  const prev = edge.path[edge.path.length - 2]
  if (!edge.clusterEntered || !sg || !last || !prev) return undefined
  const start = gridToDrawingCoord(graph, prev)
  const end = gridToDrawingCoord(graph, last)
  if (graph.config.graphDirection === 'LR') {
    return sg.minX > start.x ? { x: sg.minX, y: end.y } : undefined
  }
  return sg.minY > start.y ? { x: end.x, y: sg.minY } : undefined
}

/**
 * Where each entry into `sg` lands along its wall, for entries that would
 * otherwise share a landing cell or sit in adjacent ones. Real mermaid gives
 * every edge addressed to a cluster its own point on the border; routing
 * clamps each source's column (row) into the cluster's span, so when the
 * interior is narrow several sources collapse onto one cell and their
 * arrowheads merge. Entries are spread over the wall's interior in source
 * order, so the drops never cross. Empty (no override) when the routed
 * landings are already two or more cells apart, or when the wall is too
 * narrow to give every entry its own cell with a gap: those keep the routed
 * landing. The spread run is then centered on the entries' sources, so a
 * cluster fed from both sides gets landings balanced about its middle.
 */
function entryLandings(
  graph: AsciiGraph,
  sg: AsciiSubgraph,
): Map<AsciiEdge, number> {
  const lr = graph.config.graphDirection === 'LR'
  const group: { edge: AsciiEdge; at: number; from: number }[] = []
  for (const edge of graph.edges) {
    if (edge.clusterTarget !== sg) continue
    const end = routedWallEnd(graph, edge)
    const source = edge.path[0]
    if (!end || !source) continue
    const origin = gridToDrawingCoord(graph, source)
    group.push({
      edge,
      at: lr ? end.y : end.x,
      from: lr ? origin.y : origin.x,
    })
  }
  const landings = new Map<AsciiEdge, number>()
  if (group.length < 2) return landings

  // Array.prototype.sort is stable, so equal source positions keep edge order.
  group.sort((a, b) => a.from - b.from)
  const spaced = group.map((g) => g.at)
  if (spaced.every((at, i) => i === 0 || at - spaced[i - 1]! >= 2)) {
    return landings
  }

  // Two empty cells between arrowheads read better than one; a wall too
  // narrow for that settles for one, and one too narrow even for that keeps
  // the routed landings.
  const lo = lr ? sg.minY + 1 : sg.minX + 1
  const hi = lr ? sg.maxY - 1 : sg.maxX - 1
  const pushed =
    pushApart(spaced, lo, hi, PREFERRED_ENTRY_GAP) ??
    pushApart(spaced, lo, hi, MIN_ENTRY_GAP)
  if (!pushed) return landings

  // The run only moved as far as it had to, which can leave it hugging one
  // side while its sources sit evenly about the cluster. Slide it, rigid, to
  // center on the sources' midpoint, as far as the wall allows.
  const mid = (xs: number[]): number => (xs[0]! + xs[xs.length - 1]!) / 2
  const slide = Math.round(mid(group.map((g) => g.from)) - mid(pushed))
  const shift = Math.max(lo - pushed[0]!, Math.min(hi - pushed.at(-1)!, slide))
  group.forEach((g, i) => landings.set(g.edge, pushed[i]! + shift))
  return landings
}

/** Cells between the landings of two entries into one wall: preferred, minimum. */
const PREFERRED_ENTRY_GAP = 3
const MIN_ENTRY_GAP = 2

/**
 * Move sorted `positions` as little as needed to be at least `gap` apart and
 * inside `[lo, hi]`: a forward pass clears each from the one before it, a
 * backward pass pulls the run back inside the wall. Undefined when they do
 * not fit.
 */
function pushApart(
  positions: number[],
  lo: number,
  hi: number,
  gap: number,
): number[] | undefined {
  const out = [...positions]
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.max(out[i]!, i === 0 ? lo : out[i - 1]! + gap)
  }
  for (let i = out.length - 1; i >= 0; i--) {
    out[i] = Math.min(out[i]!, i === out.length - 1 ? hi : out[i + 1]! - gap)
  }
  return out[0]! < lo ? undefined : out
}

/**
 * The drawn shape of a cluster-entry edge that does not run straight into
 * the wall at its routed gutter column (row) (#1181). Two things cause it: a
 * source off the landing column, whose routed path jogs along the gutter, and
 * a landing that `entryLandings` moved so entries do not share an arrowhead.
 * Either way the edge is drawn from its first point down to the gutter,
 * along the gutter to its landing, and onto the wall, so its arrowhead points
 * into the cluster like its siblings'. The jog is kept two cells clear of the
 * wall (`turn`) so the arrowhead has its own cell between the jog and the
 * wall. Everything past the gutter is drawn, not routed, so occupancy is
 * unchanged.
 */
interface EntryDrop {
  /** Drawn polyline: source side, gutter arrival, jog end, wall cell. */
  points: DrawingCoord[]
  /** The drawn jog along the gutter: where a label sits. */
  jog: DrawingCoord[]
}

function clusterEntryDrop(
  graph: AsciiGraph,
  edge: AsciiEdge,
  end: DrawingCoord,
): EntryDrop | undefined {
  const last = edge.path[edge.path.length - 1]
  if (!last || edge.path.length < 2) return undefined
  const lr = graph.config.graphDirection === 'LR'
  const gutter = gridToDrawingCoord(graph, last)
  const start = gridToDrawingCoord(graph, edge.path[0]!)
  // The jog keeps one cell clear of the wall for the arrowhead; an arrowless
  // end needs no head, so its jog may sit in the gutter's only free cell.
  const clear = edge.hasArrowEnd ? 2 : 1
  const turn = lr
    ? Math.min(gutter.x, end.x - clear)
    : Math.min(gutter.y, end.y - clear)
  // No room between the source and the wall for a jog and an arrowhead:
  // leave the edge as routed.
  if (turn <= (lr ? start.x : start.y)) return undefined

  // The first routed point on the gutter line is where the edge arrives; any
  // routed run along the gutter past it is replaced by the drawn jog.
  const line = lr ? last.x : last.y
  const arrival = edge.path.findIndex((p) => (lr ? p.x : p.y) === line)
  if (arrival < 1) return undefined
  const at = gridToDrawingCoord(graph, edge.path[arrival]!)
  const landing = lr ? end.y : end.x
  if ((lr ? at.y : at.x) === landing) return undefined

  const points = edge.path
    .slice(0, arrival)
    .map((p) => gridToDrawingCoord(graph, p))
  const joint: DrawingCoord = lr ? { x: turn, y: at.y } : { x: at.x, y: turn }
  const corner: DrawingCoord = lr
    ? { x: turn, y: landing }
    : { x: landing, y: turn }
  points.push(joint, corner, end)
  return { points, jog: [joint, corner] }
}

/**
 * Draw the path lines for an edge.
 * Returns the canvas, the coordinates drawn for each segment, and the direction of each segment.
 */
function drawPath(
  graph: AsciiGraph,
  path: GridCoord[],
  style: AsciiEdgeStyle = 'solid',
  endOverride?: DrawingCoord,
  drop?: EntryDrop,
  shifts?: DrawingCoord[],
  startOverride?: DrawingCoord,
): [Canvas, DrawingCoord[][], Direction[]] {
  const canvas = copyCanvas(graph.canvas)
  // Path is non-empty: drawArrow (drawPath's sole caller) already returns
  // early when edge.path.length === 0.
  let previousCoord = path[0]!
  const linesDrawn: DrawingCoord[][] = []
  const lineDirs: Direction[] = []
  // #1284/#1350: strokes that share a port are drawn off the port centre;
  // `shifts[i]` is the offset of path point i.
  const shift = (c: DrawingCoord, i: number): DrawingCoord => {
    const by = shifts?.[i]
    return by === undefined || (by.x === 0 && by.y === 0)
      ? c
      : { x: c.x + by.x, y: c.y + by.y }
  }

  if (drop) {
    for (let i = 1; i < drop.points.length; i++) {
      const from = drop.points[i - 1]!
      const to = drop.points[i]!
      if (drawingCoordEquals(from, to)) continue
      const segment = drawLine(
        canvas,
        from,
        to,
        1,
        -1,
        graph.config.useAscii,
        style,
      )
      if (segment.length === 0) segment.push(from)
      linesDrawn.push(segment)
      lineDirs.push(determineDirection(from, to))
    }
    return [canvas, linesDrawn, lineDirs]
  }

  for (let i = 1; i < path.length; i++) {
    const nextCoord = path[i]!
    // The wall landing is already where the stroke is drawn: a flow group's
    // whole run is shifted (#2737), so shifting it again would double it.
    const prevDC =
      startOverride && i === 1
        ? startOverride
        : shift(gridToDrawingCoord(graph, previousCoord), i - 1)
    const nextDC =
      endOverride && i === path.length - 1
        ? shift(endOverride, i)
        : shift(gridToDrawingCoord(graph, nextCoord), i)

    if (drawingCoordEquals(prevDC, nextDC)) {
      previousCoord = nextCoord
      continue
    }

    const dir = determineDirection(previousCoord, nextCoord)
    const segment = drawLine(
      canvas,
      prevDC,
      nextDC,
      1,
      -1,
      graph.config.useAscii,
      style,
    )
    if (segment.length === 0) segment.push(prevDC)
    linesDrawn.push(segment)
    lineDirs.push(dir)
    previousCoord = nextCoord
  }

  return [canvas, linesDrawn, lineDirs]
}

/** Vertical box-border characters a horizontal connector can genuinely merge with. */
const VERTICAL_BORDER_CHARS = new Set(['│', '┃', '║', '┆', '┊', '|', '‖'])
/** Solid fork/join bar cell (Unicode / ASCII): nothing to connect to, nothing to overwrite. */
const BAR_CHARS = new Set(['█', '#'])
/** Horizontal box-border characters a vertical connector can genuinely merge with. */
export const HORIZONTAL_BORDER_CHARS = new Set([
  '─',
  '━',
  '═',
  '╌',
  '┄',
  '-',
  '=',
])

/**
 * Draw the junction character where an edge exits the source node's box.
 * Unicode mode uses shape-specific T-junction glyphs; ASCII mode uses the
 * same universal '+' already used for corners in draw-boxes.ts.
 * Skips drawing for state pseudo-states which have their own visual borders.
 *
 * A tee/junction character (┬┴├┤) is only correct when it's actually merging
 * with a real perpendicular border line at that exact cell — e.g. a grid
 * column widened by a sibling edge's label can push the computed box-start
 * position away from the node's actual border, landing on a blank cell with
 * no vertical (or horizontal) line to justify a junction. In that case fall
 * back to a plain line character matching the edge's own direction, instead
 * of fabricating a stray tee (see issue #86).
 */
function drawBoxStart(
  graph: AsciiGraph,
  path: GridCoord[],
  firstLine: DrawingCoord[],
  sourceNode: AsciiNode,
  wallAt?: DrawingCoord,
  style: AsciiEdgeStyle = 'solid',
): Canvas {
  const canvas = copyCanvas(graph.canvas)
  const useAscii = graph.config.useAscii

  // Skip box start connectors for state pseudo-states (they have their own
  // bordered design), unless the exit starts on a cluster wall (#1330).
  if (
    !wallAt &&
    pseudoStateGlyph(sourceNode, graph.config.useAscii) !== undefined
  ) {
    return canvas
  }

  // firstLine is guaranteed non-empty and path has >= 2 points: the sole
  // caller (drawArrow) only invokes drawBoxStart when drawPath produced at
  // least one line segment (see the `hasSegments` guard there), and
  // drawPath never pushes an empty segment into linesDrawn.
  const from = firstLine[0]!
  const dir = determineDirection(path[0]!, path[1]!)
  const junction = useAscii ? '+' : null

  // `canvas` (from copyCanvas) is a blank overlay layer — it never has
  // content of its own to check. Whether a genuine perpendicular border
  // line already occupies the target cell has to be read from
  // `graph.canvas`, which at this point in drawGraph already has node
  // boxes (and subgraph borders) merged onto it, before any edge layers.
  const existingOnBox = (x: number, y: number): string | undefined =>
    graph.canvas[x]?.[y]

  if (wallAt) {
    // A cluster exit (#1330) leaves through the cluster's own flow-side
    // wall, at the cell the path was started on: always a tee on that wall
    // (a stub runs Down in TD, Right in LR).
    const tee = dirEquals(dir, Down) ? '┬' : '├'
    write(canvas, wallAt.x, wallAt.y, junction ?? tee)
  } else if (dirEquals(dir, Up)) {
    const x = from.x
    const y = from.y + 1
    const existing = existingOnBox(x, y)
    const hasBorder =
      existing !== undefined && HORIZONTAL_BORDER_CHARS.has(existing)
    write(canvas, x, y, hasBorder ? (junction ?? '┴') : useAscii ? '|' : '│')
  } else if (dirEquals(dir, Down)) {
    const x = from.x
    const y = from.y - 1
    const existing = existingOnBox(x, y)
    if (existing !== undefined && BAR_CHARS.has(existing)) return canvas
    const hasBorder =
      existing !== undefined && HORIZONTAL_BORDER_CHARS.has(existing)
    write(canvas, x, y, hasBorder ? (junction ?? '┬') : useAscii ? '|' : '│')
  } else if (dirEquals(dir, Left) || dirEquals(dir, Right)) {
    // Anchor horizontal connectors to the source node's *own* rendered
    // border column, not to gridToDrawingCoord's grid-column-centered
    // position. That position is centered within the node's border grid
    // column using that column's *allocated* width — but a sibling edge's
    // label can land on that same column (its labelLine's chosen segment
    // just happens to pass through the node's border column on its way
    // elsewhere) and widen it well past the 1-character width the border
    // itself needs. Centering on the inflated width then drags the
    // connector away from the box's actual border character, which stays
    // put at a position that only depends on the box's own dimensions.
    //
    // Node dimensions are set before edge routing/drawing (see
    // createMapping in grid.ts), so drawingCoord/drawing should always be
    // present here — but that's a cross-module invariant the type checker
    // can't see, so it's validated explicitly rather than trusted silently.
    const dc = sourceNode.drawingCoord
    const drawing = sourceNode.drawing
    if (dc === null || drawing === null) {
      /* v8 ignore next */
      throw new Error(
        `drawBoxStart: node "${sourceNode.name}" has no drawingCoord/drawing assigned`,
      )
    }
    const boxWidth = drawing.length
    const left = dirEquals(dir, Left)
    let x = left ? dc.x : dc.x + boxWidth - 1
    const y = from.y
    // A slanted face (a diamond's) is blank at the border column off its
    // vertex: start beside the slant glyph instead, so the branch touches it.
    const row = drawing.map((col) => col[y - dc.y] ?? ' ')
    if (row[x - dc.x] === ' ' && row.some((c) => c !== ' ')) {
      const step = left ? 1 : -1
      while (row[x - dc.x] === ' ') x += step
      x -= step
    }
    const existing = existingOnBox(x, y)
    const hasBorder =
      existing !== undefined && VERTICAL_BORDER_CHARS.has(existing)
    write(
      canvas,
      x,
      y,
      hasBorder
        ? (junction ?? (dirEquals(dir, Left) ? '┤' : '├'))
        : horizontalStroke(style, useAscii),
    )
    // A widened border column starts the stroke past the real border; bridge
    // the blank cells between them so the connector isn't an orphan (#2027).
    const [lo, hi] = x < from.x ? [x + 1, from.x - 1] : [from.x + 1, x - 1]
    for (let gx = lo; gx <= hi; gx++)
      write(canvas, gx, y, horizontalStroke(style, useAscii))
  }

  return canvas
}

/**
 * Tee an arrowless edge end into the border it runs up to. Only fires when
 * the cell past the last stroke is a straight border facing the stroke, so a
 * diagonal or border-less end is left alone.
 */
function drawBoxEnd(
  graph: AsciiGraph,
  canvas: Canvas,
  lastLine: DrawingCoord[],
  dir: Direction,
): void {
  const last = lastLine[lastLine.length - 1]!
  const tee = [
    [Down, 0, 1, '┴', HORIZONTAL_BORDER_CHARS],
    [Up, 0, -1, '┬', HORIZONTAL_BORDER_CHARS],
    [Right, 1, 0, '┤', VERTICAL_BORDER_CHARS],
    [Left, -1, 0, '├', VERTICAL_BORDER_CHARS],
  ].find(([d]) => dirEquals(dir, d as Direction))
  /* v8 ignore next -- diagonal ends come only from determinePath's rare Case-4 fallback */
  if (!tee) return
  const [, dx, dy, glyph, borders] = tee as [
    Direction,
    number,
    number,
    string,
    ReadonlySet<string>,
  ]
  const x = last.x + dx
  const y = last.y + dy
  const existing = graph.canvas[x]?.[y]
  if (existing !== undefined && borders.has(existing)) {
    write(canvas, x, y, graph.config.useAscii ? '+' : glyph)
  }
}

/**
 * Fixed glyph for a `--o`/`--x` circle/cross terminator — direction-
 * independent, unlike the triangular arrowheads below, so callers don't
 * need to know which way the edge points to pick it. Returns undefined for
 * a plain arrowhead (no marker), so a caller can fall back to its own
 * directional glyph selection. Shared by drawArrowHead below (single-edge
 * arrowheads) and draw-bundles.ts (fan-in/fan-out bundled arrowheads) so
 * the glyph choice can't drift between the two. See issue #330.
 */
export function markerArrowChar(
  useAscii: boolean,
  marker: AsciiEdgeMarker | undefined,
  dir?: Direction,
): string | undefined {
  if (marker === 'circle') return useAscii ? 'o' : '●'
  if (marker === 'cross') return useAscii ? 'x' : '✕'
  if (marker === 'class-circle') return useAscii ? 'O' : '○'
  if (marker === 'class-diamond-filled') return useAscii ? '*' : '◆'
  if (marker === 'class-diamond') return useAscii ? 'o' : '◇'
  if (marker === 'class-triangle' || marker === 'class-arrow') {
    // `dir` is the way the line arrives at the glyph, into the box it marks;
    // the head points that way (the same glyphs class-diagram.ts's top-down
    // drawing uses).
    const i = dir
      ? [Up, Down, Left, Right].findIndex((d) => dirEquals(dir, d))
      : 3
    const hollow = marker === 'class-triangle'
    // An association/dependency head is Mermaid's open V in both charsets.
    return (!hollow || useAscii ? ['^', 'v', '<', '>'] : ['△', '▽', '◁', '▷'])[
      i < 0 ? 3 : i
    ]
  }
  return undefined
}

/**
 * Maps a direction to its Unicode arrowhead glyph, or `undefined` for a
 * direction with no arrowhead (`Middle`, or any other value this switch
 * doesn't recognize) — callers decide the ultimate fallback.
 *
 * Uses triangular Unicode symbols (▲▼◄►) for the four orthogonal
 * directions and diagonal arrow symbols (↗↖↘↙) for the four diagonal ones.
 * The diagonal glyphs are plain Arrows-block characters (U+2196–U+2199),
 * not filled triangles like the orthogonal set — JetBrains Mono NL (this
 * site's self-hosted ASCII font, see scripts/build-mono-font-subset.ts)
 * has no glyph at all for the filled diagonal triangles (◢◣◤◥, U+25E2–
 * U+25E5) that would otherwise match the orthogonal style; U+2196–U+2199
 * are real, correctly-directional glyphs the font does have, which beats
 * falling back to an unpinned system font for just these four characters.
 * See issue #1062.
 *
 * Exported (alongside {@link asciiArrowChar}) so tests can exercise every
 * direction directly — the ELK/pathfinder layout this module actually
 * draws from rarely if ever produces some direction combinations (e.g.
 * `LowerLeft` only arises from determinePath's rare Case-4 diagonal
 * fallback, and only for a specific relative source/target position no
 * existing sample or hand-written diagram happens to trigger), which would
 * otherwise leave this mapping's correctness for those directions unverified.
 */
export function unicodeArrowChar(dir: Direction): string | undefined {
  if (dirEquals(dir, Up)) return '▲'
  if (dirEquals(dir, Down)) return '▼'
  if (dirEquals(dir, Left)) return '◄'
  if (dirEquals(dir, Right)) return '►'
  if (dirEquals(dir, UpperRight)) return '↗'
  if (dirEquals(dir, UpperLeft)) return '↖'
  if (dirEquals(dir, LowerRight)) return '↘'
  if (dirEquals(dir, LowerLeft)) return '↙'
  return undefined
}

/** ASCII-mode counterpart of {@link unicodeArrowChar} — orthogonal only, no diagonals. */
export function asciiArrowChar(dir: Direction): string | undefined {
  if (dirEquals(dir, Up)) return '^'
  if (dirEquals(dir, Down)) return 'v'
  if (dirEquals(dir, Left)) return '<'
  if (dirEquals(dir, Right)) return '>'
  return undefined
}

/**
 * Draw the arrowhead at the end of an edge path.
 *
 * `marker` overrides the directional glyph with a fixed circle/cross glyph
 * for `--o`/`--x` (flowchart) terminators — those are direction-
 * independent, so the direction computed below is only used to place it,
 * never to pick which glyph to draw. See issue #330.
 */
function drawArrowHead(
  graph: AsciiGraph,
  lastLine: DrawingCoord[],
  fallbackDir: Direction,
  marker?: AsciiEdgeMarker,
): Canvas {
  const canvas = copyCanvas(graph.canvas)
  if (lastLine.length === 0) return canvas

  // Direction is derived from the *final step* into `lastPos` (its
  // immediate predecessor in `lastLine`), not from `lastLine`'s first
  // point. Those coincide for an ordinary straight segment, but
  // `determinePath`'s Case-4 diagonal fallback (edge-routing.ts) can hand
  // drawLine a single non-axis-aligned pair, which it then draws as an L
  // (horizontal run, then vertical run — see draw-lines.ts) folded into
  // one `lastLine` array. Using the first point there would span both
  // legs and read as diagonal even when the actual approach into the
  // arrowhead is a plain orthogonal step. See issue #1083.
  const lastPos = lastLine[lastLine.length - 1]!
  const from =
    lastLine.length >= 2 ? lastLine[lastLine.length - 2]! : lastLine[0]!
  let dir = determineDirection(from, lastPos)
  if (lastLine.length === 1 || dirEquals(dir, Middle)) dir = fallbackDir

  const markerChar = markerArrowChar(graph.config.useAscii, marker, dir)
  let char: string
  if (markerChar !== undefined) {
    char = markerChar
  } else if (!graph.config.useAscii) {
    const resolved = unicodeArrowChar(dir)
    // `resolved` is only ever undefined when `dir` itself is `Middle` (or
    // an unrecognized Direction) — which, given the reassignment above,
    // only happens when `fallbackDir` is itself `Middle`. No current
    // caller passes that; every drawArrow/draw-bundles.ts call site
    // computes a real directional fallback. Kept as a safety net rather
    // than a hard assumption.
    /* v8 ignore else */
    if (resolved !== undefined) {
      char = resolved
    } else {
      char = unicodeArrowChar(fallbackDir) ?? '●'
    }
  } else {
    const resolved = asciiArrowChar(dir)
    // Same defensive-only fallback as the unicode-mode branch above,
    // mirrored for ASCII mode.
    /* v8 ignore else */
    if (resolved !== undefined) {
      char = resolved
    } else {
      char = asciiArrowChar(fallbackDir) ?? '*'
    }
  }

  write(canvas, lastPos.x, lastPos.y, char)
  return canvas
}

/**
 * Draw corner characters at path bends (where the direction changes).
 * Uses ┌┐└┘ in Unicode mode, + in ASCII mode.
 */
function drawCorners(
  graph: AsciiGraph,
  path: GridCoord[],
  drop?: EntryDrop,
  shifts?: DrawingCoord[],
  /** The style a collinear vertical point is drawn in; the plain stroke without. */
  straight?: AsciiEdgeStyle,
): Canvas {
  const canvas = copyCanvas(graph.canvas)
  // An entry drop (clusterEntryDrop) is already a drawn polyline.
  // Directions are read off grid coordinates for a routed path, as always.
  const points: { x: number; y: number }[] = drop ? drop.points : path

  for (let idx = 1; idx < points.length - 1; idx++) {
    const base = drop
      ? drop.points[idx]!
      : gridToDrawingCoord(graph, path[idx]!)
    // A drop is drawn as given (its points already carry any shift).
    const by = drop ? undefined : shifts?.[idx]
    const dc = by ? { x: base.x + by.x, y: base.y + by.y } : base
    // Two points on one grid cell that a shift draws apart (a fan's one-row
    // jog, #3310) turn as drawn, not as routed.
    const drawnAt = (i: number): { x: number; y: number } => {
      const g = gridToDrawingCoord(graph, path[i]!)
      return { x: g.x + shifts![i]!.x, y: g.y + shifts![i]!.y }
    }
    const dirBetween = (i: number, j: number): Direction =>
      !drop &&
      shifts &&
      points[i]!.x === points[j]!.x &&
      points[i]!.y === points[j]!.y
        ? determineDirection(drawnAt(i), drawnAt(j))
        : determineDirection(points[i]!, points[j]!)
    // Two turns a shift draws on one cell (a jog whose ends the port shifts
    // put on one row) are no bend: each reads its direction past the other,
    // as drawn, so the run goes straight on (#3284).
    const coincide = (i: number, j: number): boolean => {
      if (drop || !shifts) return false
      const [a, b] = [drawnAt(i), drawnAt(j)]
      return a.x === b.x && a.y === b.y
    }
    const [before, after] = coincide(idx - 1, idx)
      ? [idx - 2, idx + 1]
      : coincide(idx, idx + 1)
        ? [idx - 1, idx + 2]
        : [idx - 1, idx + 1]
    const skips = before !== idx - 1 || after !== idx + 1
    // A path's ends are node faces, never one of such a pair: the clamp only
    // keeps the index in range.
    const drawnDir = (i: number, j: number): Direction =>
      determineDirection(
        drawnAt(Math.max(i, 0)),
        drawnAt(Math.min(j, points.length - 1)),
      )
    const prevDir = skips ? drawnDir(before, idx) : dirBetween(idx - 1, idx)
    const nextDir = skips ? drawnDir(idx, after) : dirBetween(idx, idx + 1)

    let corner: string
    if (!graph.config.useAscii) {
      if (dirEquals(prevDir, nextDir)) {
        // A collinear interior point is not a bend. Ordinary paths are
        // merged (mergePath) so never have one; a cluster-exit path keeps
        // its gutter point when the target lies straight ahead
        // (cluster-boundary.ts). The line layer leaves this cell blank
        // (lines stop short of path vertices), so draw the straight glyph;
        // a sibling's fan-out corner here then merges into a tee.
        corner = dirEquals(prevDir, Up) || dirEquals(prevDir, Down) ? '│' : '─'
      } else if (
        (dirEquals(prevDir, Right) && dirEquals(nextDir, Down)) ||
        (dirEquals(prevDir, Up) && dirEquals(nextDir, Left))
      ) {
        corner = '┐'
      } else if (
        (dirEquals(prevDir, Right) && dirEquals(nextDir, Up)) ||
        (dirEquals(prevDir, Down) && dirEquals(nextDir, Left))
      ) {
        corner = '┘'
      } else if (
        (dirEquals(prevDir, Left) && dirEquals(nextDir, Down)) ||
        (dirEquals(prevDir, Up) && dirEquals(nextDir, Right))
      ) {
        corner = '┌'
      } else if (
        (dirEquals(prevDir, Left) && dirEquals(nextDir, Up)) ||
        (dirEquals(prevDir, Down) && dirEquals(nextDir, Right))
      ) {
        corner = '└'
      } else {
        corner = '+'
      }
    } else if (dirEquals(prevDir, nextDir)) {
      // Collinear, as above: ASCII has no tee glyph to merge into, so a
      // straight run just continues (a sibling's corner here is a `+`).
      corner = dirEquals(prevDir, Up) || dirEquals(prevDir, Down) ? '|' : '-'
    } else {
      corner = '+'
    }

    const vertical = dirEquals(prevDir, Up) || dirEquals(prevDir, Down)
    if (straight && vertical && dirEquals(prevDir, nextDir))
      corner = verticalStroke(straight, graph.config.useAscii)
    write(canvas, dc.x, dc.y, corner)
  }

  return canvas
}

/**
 * True when `edge` has a sibling edge connecting the exact same two nodes in
 * the opposite direction (`A --> B` alongside `B --> A`) — a "reciprocal
 * pair". Node identity is compared by reference: `converter.ts` resolves
 * every edge's `from`/`to` from the same shared node map, so the same
 * logical node is always the same object across edges.
 */
function hasReciprocalPartner(graph: AsciiGraph, edge: AsciiEdge): boolean {
  return graph.edges.some(
    (other) =>
      other !== edge && other.from === edge.to && other.to === edge.from,
  )
}

/**
 * #1284: a straight vertical reciprocal pair (`A --> B` + `B --> A`, one
 * grid column) keeps its single column, but the two strokes are drawn apart:
 * the edge declared first one cell left of the column centre (-1), the other
 * one cell right (+1), as mermaid@12.3.0 orders them. The labels then sit
 * beside their own stroke. Returns 0 -
 * the strokes stay on the centre - unless the pair is straight and vertical,
 * both boxes are wide enough to hold two strokes, and every label has free
 * cells beside its stroke.
 */
export function strokeShift(graph: AsciiGraph, edge: AsciiEdge): 0 | 1 | -1 {
  return strokeShiftFor(graph, edge, true)
}

function strokeShiftFor(
  graph: AsciiGraph,
  edge: AsciiEdge,
  labelAware: boolean,
): 0 | 1 | -1 {
  const partner = verticalPairPartner(graph, edge)
  if (!partner) return 0
  // A pair that shares its port with other edges is spread by `portShifts`.
  const generic = portShifts(graph)
  if (generic.has(edge) || generic.has(partner)) return 0
  // mermaid@12.3.0 has the edge declared first on the left, whichever way it
  // points (`B --> A` then `A --> B`: x 66 and x 110, in TD and in BT).
  const first = graph.edges.find((e) => e === edge || e === partner)
  for (const e of [edge, partner]) {
    if (e.text.length === 0) continue
    const side = e === first ? 'left' : 'right'
    const beside = besideStroke(
      // #3295: a pair along a wall-start exit has its labels in the gap.
      wallGapSpot(graph, e)?.spot ??
        centredLabelPlacement(graph, e, labelAware),
      gridToDrawingCoord(graph, e.path[0]!).x + (side === 'right' ? 1 : -1),
      side,
    )
    if (!besideFree(graph, e, beside, labelAware, 1, true)) return 0
  }
  return edge === first ? -1 : 1
}

function verticalPairPartner(
  graph: AsciiGraph,
  edge: AsciiEdge,
): AsciiEdge | undefined {
  if (edge.from === edge.to || edge.path.length !== 2) return undefined
  const partner = graph.edges.find(
    (o) => o !== edge && o.from === edge.to && o.to === edge.from,
  )
  if (!partner || partner.path.length !== 2) return undefined
  if (isClusterExitEdge(graph, edge) || isClusterExitEdge(graph, partner)) {
    return undefined
  }
  const [a, b] = edge.path as [GridCoord, GridCoord]
  const [c, d] = partner.path as [GridCoord, GridCoord]
  if (a.x !== b.x || c.x !== d.x || a.x !== c.x || a.y === b.y) return undefined
  // Opposite directions, each box wide enough for two strokes (centre +-1
  // must stay inside the border, i.e. width >= 5).
  if (b.y > a.y === d.y > c.y) return undefined
  for (const n of [edge.from, edge.to]) {
    if (!n.drawing || n.drawing.length < 5) return undefined
  }
  return partner
}

/**
 * Where an edge's label goes, as the drawing-space cells its lines start at.
 * `null` for an unlabeled edge. The single source of truth for label
 * placement: `drawArrowLabel` draws from it, and cluster-boundary.ts
 * measures it to size a cluster-exit gutter that keeps the label clear of
 * the cluster wall and the arrowhead.
 */
export function edgeLabelPlacement(
  graph: AsciiGraph,
  edge: AsciiEdge,
): { x: number; y: number; text: string }[] | null {
  // #1466: one call resolves the same (edge, labelAware) pairs over and over
  // (every later edge re-resolves every other edge), so remember them for the
  // call. The layout cannot change mid-call, and the memo is dropped on exit,
  // so a layout change can never see a stale placement.
  // #1785: inside a `withPortShifts` scope the layout is fixed (the segment
  // index already relies on that), so the memo lives as long as the scope and
  // each edge's final placement is computed once, not once per draw call.
  const scope = pathScope(graph)
  if (scope) {
    placementMemo = scopedMemo.get(scope) ?? new Map()
    scopedMemo.set(scope, placementMemo)
    const key = memoKey(graph, edge, 'final')
    if (!placementMemo.has(key)) {
      placementMemo.set(key, resolveWithClearance(graph, edge))
    }
    return placementMemo.get(key)!
  }
  placementMemo = new Map()
  return resolveWithClearance(graph, edge)
}

/**
 * How an LR edge's single-line label sits on its own horizontal run: `off`
 * when it was moved to the row above or below (`clearOfSiblingStrokes`),
 * `tight` when it is on the run but touches a stroke or the arrowhead beside
 * it, `ok` otherwise (also for multi-line labels, which are not checked).
 * Layout widens the run's gap on `off` and `tight`, so the label sits on its
 * edge with a blank cell each side, as in mermaid.
 */
export function labelFit(
  graph: AsciiGraph,
  edge: AsciiEdge,
): 'off' | 'tight' | 'ok' {
  if (graph.config.graphDirection !== 'LR' || edge.text === '') return 'ok'
  const line = labelLineToDrawing(graph, edge)
  if (line.length < 2 || line[0]!.y !== line[1]!.y) return 'ok'
  const placed = edgeLabelPlacement(graph, edge) ?? []
  if (placed.length !== 1) return 'ok'
  if (placed[0]!.y !== line[0]!.y) return 'off'
  return comfortableOnRun(graph, edge, line, placed, true) ? 'ok' : 'tight'
}

/**
 * Set while a label is resolved for drawing. The layout sizes gaps from where
 * labels land (`labelFit`, the cluster gutters), so the last-resort moves below
 * (`labelRun`, `clearOfLabelClash`) apply only once it is done: to the drawn
 * label, kept apart in the memo by `memoKey`.
 */
let drawing = false

const memoKey = (graph: AsciiGraph, edge: AsciiEdge, kind: string): string =>
  `${drawing ? 'd' : ''}${graph.edges.indexOf(edge)}:${kind}`

/** Where `edge`'s label is drawn: its placement, last-resort moves included. */
function drawnLabelPlacement(
  graph: AsciiGraph,
  edge: AsciiEdge,
): { x: number; y: number; text: string }[] {
  drawing = true
  try {
    return edgeLabelPlacement(graph, edge) ?? []
  } finally {
    drawing = false
  }
}

/** Whether any cell of `placement` lies inside a node's box. */
function onNodeBox(
  graph: AsciiGraph,
  placement: { x: number; y: number; text: string }[],
): boolean {
  return placement.some(({ x, y, text }) =>
    graph.nodes.some(
      (n) =>
        n.drawingCoord &&
        n.drawing &&
        x + displayWidth(text) - 1 >= n.drawingCoord.x &&
        x < n.drawingCoord.x + n.drawing.length &&
        y >= n.drawingCoord.y &&
        y < n.drawingCoord.y + n.drawing[0]!.length,
    ),
  )
}

/**
 * #3317: the run an edge's label is drawn on. The routed label line can be a
 * stub beside a node (the first or last leg of a Z, one grid cell long) that is
 * shorter than the text, so the label centred on it was drawn over the node.
 * mermaid@12.3.0 puts such a label on the route's long run: when the line
 * cannot hold a one-line label and another horizontal run of the drawn path
 * holds it with a stroke cell each side, that run takes it. Only
 * for the drawn label (`drawing`): the layout widens a stub's gap first.
 */
function labelRun(graph: AsciiGraph, edge: AsciiEdge): DrawingCoord[] {
  const line = labelLineToDrawing(graph, edge)
  if (
    !drawing ||
    graph.config.graphDirection !== 'LR' ||
    line.length !== 2 ||
    line[0]!.y !== line[1]!.y ||
    // One grid cell beside a node, as routed.
    Math.abs(edge.labelLine[0]!.x - edge.labelLine[1]!.x) !== 1 ||
    splitLines(edge.text).length !== 1 ||
    isClusterExitEdge(graph, edge)
  ) {
    return line
  }
  const width = displayWidth(edge.text)
  const room = (a: DrawingCoord, b: DrawingCoord): number =>
    Math.abs(a.x - b.x) - 1
  if (room(line[0]!, line[1]!) >= width) return line
  // Only where the text centred on the stub reaches into a node's box.
  if (!onNodeBox(graph, labelTextPlacement(line, edge.text))) return line
  // A Z has one other horizontal run: the first that holds the label.
  const pts = pathToDrawing(graph, edge)
  const at = pts.findIndex(
    (b, i) =>
      i > 0 && pts[i - 1]!.y === b.y && room(pts[i - 1]!, b) >= width + 2,
  )
  return at < 0 ? line : [pts[at - 1]!, pts[at]!]
}

function resolveWithClearance(graph: AsciiGraph, edge: AsciiEdge) {
  const placed = resolveLabelPlacement(graph, edge, true)
  return (
    placed &&
    offRunEnd(
      graph,
      edge,
      clearOfLabelClash(graph, edge, clearOfEarlierLabels(graph, edge, placed)),
    )
  )
}

/**
 * #3346: mermaid shows the line on both sides of a label. A one-line label on
 * a horizontal run of its own edge that touches one end of the run (a corner,
 * a node's wall or an arrowhead), or lies over the arrowhead there, moves a
 * cell along the run where the other end has two stroke cells or more.
 */
function offRunEnd(
  graph: AsciiGraph,
  edge: AsciiEdge,
  placement: { x: number; y: number; text: string }[],
): { x: number; y: number; text: string }[] {
  // Only the drawn label, in a vertical flow: a horizontal flow sizes its
  // gaps from where labels land (`labelFit`) and already widens a tight run.
  if (
    !drawing ||
    graph.config.graphDirection === 'LR' ||
    placement.length !== 1 ||
    isClusterExitEdge(graph, edge)
  )
    return placement
  const { x, y, text } = placement[0]!
  const last = x + displayWidth(text) - 1
  const pts = pathToDrawing(graph, edge)
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1]!, pts[i]!]
    if (a.y !== y || b.y !== y || a.x === b.x) continue
    // The run's stroke cells: between its two ends, less the arrowhead's at
    // the target.
    const [l, r] = a.x < b.x ? [i - 1, i] : [i, i - 1]
    const head = (at: number): number =>
      at === pts.length - 1 && edge.hasArrowEnd ? 1 : 0
    const lo = pts[l]!.x + 1 + head(l)
    const hi = pts[r]!.x - 1 - head(r)
    // Stroke cells before and after the label: none where it touches that end
    // of the run, -1 where it lies over the arrowhead there.
    const [before, after] = [x - lo, hi - last]
    const tight = (cells: number, at: number): boolean =>
      cells === 0 || (cells === -1 && head(at) === 1)
    // Not onto a cell another edge crosses or joins the run in: the label
    // would break that edge's stroke.
    const free = (cell: number): boolean =>
      besideFree(graph, edge, [{ x: cell, y, text: ' ' }], false)
    if (tight(before, l) && after >= 2 && free(last + 1))
      return [{ x: x + 1, y, text }]
    if (tight(after, r) && before >= 2 && free(x - 1))
      return [{ x: x - 1, y, text }]
  }
  return placement
}

/**
 * Last resort for a label that would be lost. #3318: in a vertical flow, one
 * that still lands on an earlier edge's label (two edges into one node sharing
 * a horizontal run too short for both texts): `drawGraph` merges label overlays
 * last-wins, so one of the two vanished. A horizontal flow's runs are widened
 * until their labels fit (`labelFit`), so that half is for a vertical flow only.
 * Only for the drawn label (`drawing`).
 * #3317: in any flow, one that lands in a node's box, which is drawn over it.
 * The label moves to the nearest free spot along its own drawn path: beside a
 * vertical leg (one blank cell from the stroke) or on the row above or below a
 * horizontal one.
 */
function clearOfLabelClash(
  graph: AsciiGraph,
  edge: AsciiEdge,
  placement: { x: number; y: number; text: string }[],
): { x: number; y: number; text: string }[] {
  if (placement.length !== 1 || !drawing) return placement
  const overNode = onNodeBox(graph, placement)
  if (graph.config.graphDirection === 'LR' && !overNode) return placement
  const earlier = graph.edges
    .slice(0, graph.edges.indexOf(edge))
    .filter((e) => e.path.length >= 2)
    .flatMap((e) => finalPlacement(graph, e) ?? [])
  const clash = (p: typeof placement): boolean =>
    p.some((a) =>
      earlier.some(
        (b) =>
          a.y === b.y &&
          a.x <= b.x + displayWidth(b.text) - 1 &&
          b.x <= a.x + displayWidth(a.text) - 1,
      ),
    )
  if (!overNode && !clash(placement)) return placement
  const { text } = placement[0]!
  const width = displayWidth(text)
  const pts = pathToDrawing(graph, edge)
  for (let i = pts.length - 1; i > 0; i--) {
    const [a, b] = [pts[i - 1]!, pts[i]!]
    const vertical = a.x === b.x
    // Along the leg, clear of both its ends, nearest its middle first.
    const lo = (vertical ? Math.min(a.y, b.y) : Math.min(a.x, b.x)) + 1
    const hi =
      (vertical ? Math.max(a.y, b.y) : Math.max(a.x, b.x) - width + 1) - 1
    const mid = Math.floor((lo + hi) / 2)
    for (let d = 0; d <= hi - lo; d++) {
      for (const along of d === 0 ? [mid] : [mid + d, mid - d]) {
        if (along < lo || along > hi) continue
        const spots = vertical
          ? [a.x + 2, a.x - 1 - width].map((x) => ({ x, y: along, text }))
          : [a.y - 1, a.y + 1].map((y) => ({ x: along, y, text }))
        for (const spot of spots) {
          if (!clash([spot]) && besideFree(graph, edge, [spot], true)) {
            return [spot]
          }
        }
      }
    }
  }
  return placement
}

/** An earlier edge's label where it is drawn (after its own slide); only ever asks earlier edges, so no cycle. */
function finalPlacement(graph: AsciiGraph, edge: AsciiEdge): LabelLines {
  const key = memoKey(graph, edge, 'final')
  if (!placementMemo.has(key)) {
    placementMemo.set(key, resolveWithClearance(graph, edge))
  }
  return placementMemo.get(key)!
}

type LabelLines = { x: number; y: number; text: string }[] | null
/** Per-`edgeLabelPlacement`-call memo of `resolveLabelPlacement` (#1466). */
let placementMemo = new Map<string, LabelLines>()
const scopedMemo = new WeakMap<object, Map<string, LabelLines>>()

/**
 * #1433: two edges that share their last vertical leg (a lane's drop into one
 * node) both resolve to the same cell, and `drawGraph` merges label overlays
 * last-wins, so one label vanished. Each label is resolved against the others
 * unmoved, so both see the clash and move identically; the later edge alone
 * slides along the shared stroke to the nearest rows no other label covers
 * (#1463: a later edge's label on the lane included, or the slide just trades
 * one overprint for another).
 */
function clearOfEarlierLabels(
  graph: AsciiGraph,
  edge: AsciiEdge,
  placement: { x: number; y: number; text: string }[],
): { x: number; y: number; text: string }[] {
  const line = onEntryJog(graph, edge, labelRun(graph, edge))
  if (
    line.length < 2 ||
    line[0]!.x !== line[1]!.x ||
    isClusterExitEdge(graph, edge)
  ) {
    return placement
  }
  const at = graph.edges.indexOf(edge)
  const labelsOf = (edges: AsciiEdge[], place: (e: AsciiEdge) => LabelLines) =>
    edges
      .filter((other) => other.path.length >= 2)
      .flatMap((other) => place(other) ?? [])
  // An earlier label is taken where it is drawn, slide included: its unslid
  // cell can be free while the cell it slid to is what this label lands on.
  const earlier = labelsOf(graph.edges.slice(0, at), (e) =>
    finalPlacement(graph, e),
  )
  // A later label is taken where it will be drawn (label-aware, before its
  // own slide, which only ever looks at earlier ones: no cycle).
  const later = labelsOf(graph.edges.slice(at + 1), (e) =>
    resolveLabelPlacement(graph, e, true),
  )
  return slideClearOf(
    placement,
    earlier,
    Math.min(line[0]!.y, line[1]!.y),
    Math.max(line[0]!.y, line[1]!.y),
    later,
  )
}

/**
 * Shift `placement` along a vertical stroke spanning rows `lo`..`hi` to the
 * nearest rows strictly inside it (clear of both ends) that no label in
 * `taken` or `avoid` covers, staying put when it already clears `taken` (or
 * when no rows do).
 */
export function slideClearOf(
  placement: { x: number; y: number; text: string }[],
  taken: { x: number; y: number; text: string }[],
  lo: number,
  hi: number,
  avoid: { x: number; y: number; text: string }[] = [],
): { x: number; y: number; text: string }[] {
  const hits = (p: typeof placement, against = taken) =>
    p.some((a) =>
      against.some(
        (b) =>
          a.y === b.y &&
          a.x <= b.x + displayWidth(b.text) - 1 &&
          b.x <= a.x + displayWidth(a.text) - 1,
      ),
    )
  if (!hits(placement)) return placement
  for (let d = 1; d < hi - lo; d++) {
    for (const dy of [d, -d]) {
      const moved = placement.map((p) => ({ ...p, y: p.y + dy }))
      const ys = moved.map((m) => m.y)
      if (Math.min(...ys) <= lo || Math.max(...ys) >= hi) continue
      if (!hits(moved, [...taken, ...avoid])) return moved
    }
  }
  return placement
}

/**
 * `edgeLabelPlacement`'s body. `labelAware` says whether the beside-stroke
 * candidates are also checked against the other edges' labels (#1338). Those
 * labels are themselves resolved with `labelAware = false` (see
 * `otherLabelPlacements`), so the check never recurses and never depends on
 * the order the edges are drawn in.
 */
function resolveLabelPlacement(
  graph: AsciiGraph,
  edge: AsciiEdge,
  labelAware: boolean,
): LabelLines {
  const key = memoKey(graph, edge, String(labelAware))
  if (!placementMemo.has(key)) {
    placementMemo.set(
      key,
      resolveLabelPlacementUncached(graph, edge, labelAware),
    )
  }
  return placementMemo.get(key)!
}

/** How many rows above a top hook's run its label may take the first free one of (#3365). */
const TOP_HOOK_LABEL_ROWS = 4

function resolveLabelPlacementUncached(
  graph: AsciiGraph,
  edge: AsciiEdge,
  labelAware: boolean,
): LabelLines {
  if (edge.text.length === 0) return null
  const onLane = flowLaneLabel(graph, edge)
  if (onLane) return onLane
  // #2913: a nested hook's leg is too short for the on-stroke rules (its ends
  // are two cells apart), and the label would land on its arrowhead. It sits
  // centred on its own leg, at the leg's middle row, between the legs' strides.
  const line = edge.loopNest ? labelLineToDrawing(graph, edge) : []
  if (
    line.length === 2 &&
    line[0]!.x === line[1]!.x &&
    splitLines(edge.text).length === 1
  ) {
    return [
      {
        x: line[0]!.x - Math.floor(displayWidth(edge.text) / 2),
        y: Math.floor((line[0]!.y + line[1]!.y) / 2),
        text: edge.text,
      },
    ]
  }
  // #3158: a lone left hook's label sits left of its vertical leg, on the row
  // between the legs, clear of the stroke as mermaid draws it.
  if (isPlainLeftHook(edge) && splitLines(edge.text).length === 1) {
    const [, top, bottom] = pathToDrawing(graph, edge)
    return [
      {
        x: top!.x - 1 - displayWidth(edge.text),
        y: Math.floor((top!.y + bottom!.y) / 2),
        text: edge.text,
      },
    ]
  }
  // #3365: a lone top hook's label sits over its run, centred on it and clear
  // of the stroke, as mermaid@12.3.0 draws it (the label above the hook).
  if (isPlainTopHook(edge) && splitLines(edge.text).length === 1) {
    const [, left, right] = pathToDrawing(graph, edge)
    const x =
      Math.floor((left!.x + right!.x) / 2) -
      Math.floor(displayWidth(edge.text) / 2)
    // The label has a row of its own: the first one above the run that holds
    // no node, wall, stroke or label under the text or a cell either side.
    // Text left of the canvas is not clipped (the canvas grows for it,
    // `offsetDrawingForSubgraphs`), so only the part on the canvas is checked.
    const width = displayWidth(edge.text)
    const free = (at: number, y: number): boolean =>
      besideFree(
        graph,
        edge,
        [
          {
            x: Math.max(0, at),
            y,
            text: edge.text.slice(Math.max(0, -at)),
          },
        ],
        labelAware,
        1,
        true,
      )
    const top = left!.y - 1
    for (let y = top; y > top - TOP_HOOK_LABEL_ROWS; y--) {
      if (free(x, y)) return [{ x, y, text: edge.text }]
    }
    // A stroke that comes down between the hook's legs crosses every row over
    // the run: the label moves along the first row to the nearest clear cells.
    for (let by = 1; by <= width + 2; by++) {
      for (const at of [x + by, x - by]) {
        if (free(at, top)) return [{ x: at, y: top, text: edge.text }]
      }
    }
    return [{ x, y: top, text: edge.text }]
  }
  // #3233: a top-to-bottom fan's sibling has its label on its own stroke, on the
  // row the fan keeps between its two stacks of steps (mermaid's label band).
  const stair = edge.clusterFan?.stair
  if (stair && edge.path[0]!.x === edge.path[edge.path.length - 1]!.x) {
    const at = 2 * stair.moves.filter((m) => m.at < 0.5).length + 1
    const drawn = pathToDrawing(graph, edge)
    return [
      {
        x: drawn[at]!.x - Math.floor(displayWidth(edge.text) / 2),
        y: (drawn[at]!.y + drawn[at + 1]!.y) / 2,
        text: edge.text,
      },
    ]
  }
  const inGap = wallGapLabel(graph, edge, labelAware)
  if (inGap) return inGap
  const centred = centredLabelPlacement(graph, edge, labelAware)
  const dx = strokeShiftFor(graph, edge, labelAware)
  // #1408 option C: a vertical edge's label goes on its own stroke when the
  // gap and the cells around it allow; otherwise the placement below stands.
  const onStroke = onStrokePlacement(graph, edge, labelAware, dx, centred)
  if (onStroke) return onStroke
  if (dx === 0) return centred
  // #1284: the pair's strokes are drawn one cell either side of the column
  // centre (see strokeShift), so each label sits beside its own stroke,
  // clear of the other. strokeShift already checked these cells are free.
  return besideStroke(
    centred,
    gridToDrawingCoord(graph, edge.path[0]!).x + dx,
    dx > 0 ? 'right' : 'left',
  )
}

/**
 * #3295: the label of a vertical exit that starts on its frame's wall sits on
 * the stroke the reader sees, wall to arrowhead, centred with a stroke row on
 * each side, as mermaid@12.3.0 centres it on the edge from the cluster's
 * border. (`centredLabelPlacement` centres between the member and the target,
 * which is inside the frame when its title band is on this side.) The edge
 * coming back along a straight exit has its label on the same rows, as mermaid
 * draws the two side by side. Returns the stroke's column and the label
 * centred on it, or undefined when the gap has no such rows.
 */
function wallGapSpot(
  graph: AsciiGraph,
  edge: AsciiEdge,
): { x: number; spot: { x: number; y: number; text: string }[] } | undefined {
  // The exit itself, or the exit this edge comes back along.
  const back = graph.edges.find((o) => o.from === edge.to && o.to === edge.from)
  const exit = [edge, back].find(
    (e) => e?.clusterSource && unplannedWallStart(graph, e, e.clusterSource),
  )
  const drawn = pathToDrawing(graph, edge)
  if (!exit || drawn.some((p) => p.x !== drawn[0]!.x)) return undefined
  const at = unplannedWallStart(graph, exit, exit.clusterSource!)!
  // The open stretch of the stroke: past every frame it leaves, short of any
  // it enters (mermaid has the label in the rank gap, outside both). A stroke
  // that runs straight to a frame is drawn on to that frame's wall.
  const far = (
    (exit.path.length === 2 && clusterWallEnd(graph, exit)) ||
    gridToDrawingCoord(graph, exit.path[1]!)
  ).y
  const frames = graph.subgraphs.filter((g) => g.minX <= at.x && at.x <= g.maxX)
  const lo = Math.max(at.y, ...frames.map((g) => g.maxY).filter((y) => y < far))
  const hi = Math.min(far, ...frames.map((g) => g.minY).filter((y) => y > at.y))
  // Its rows between the two, less each arrowhead's own row.
  const words = splitLines(edge.text)
  const tail = exit.hasArrowStart ? 1 : 0
  const rows = hi - lo - 2 - tail
  if (rows < words.length + 2) return undefined
  const x = exit === edge ? at.x : drawn[0]!.x
  const top = lo + 1 + tail + Math.floor((rows - words.length) / 2)
  return {
    x,
    spot: words.map((text, i) => ({
      x: x - Math.floor(displayWidth(text) / 2),
      y: top + i,
      text,
    })),
  }
}

/**
 * Where the label of `wallGapSpot` is drawn. A reciprocal pair drawn as two
 * strokes (`strokeShift`) has each label beside its own. Otherwise the label
 * is on its stroke, or, where another stroke is on those cells or next to them
 * (a second exit to the same target), beside it on the same rows, a blank cell
 * away, on whichever side is free.
 */
function wallGapLabel(
  graph: AsciiGraph,
  edge: AsciiEdge,
  labelAware: boolean,
): LabelLines | undefined {
  const gap = wallGapSpot(graph, edge)
  if (!gap) return undefined
  const dx = strokeShiftFor(graph, edge, labelAware)
  if (dx !== 0) {
    return besideStroke(gap.spot, gap.x + dx, dx > 0 ? 'right' : 'left')
  }
  return [
    gap.spot,
    besideStroke(gap.spot, gap.x, 'left'),
    besideStroke(gap.spot, gap.x, 'right'),
  ].find((at) => besideFree(graph, edge, at, labelAware, 1, true))
}

/**
 * #1408 option C: draw a vertical edge's label ON its stroke, centred on the
 * stroke column, the way Mermaid centres it on the line. Terminal cells have
 * no background fill, so the text replaces the stroke cells under it and the
 * stroke carries on above and below.
 *
 * Rules:
 * - Row: the gap midpoint for a lone edge; a reciprocal partner keeps the
 *   #530 row (`preferred`) so each label stays next to its own arrowhead.
 * - The label rows need a plain stroke cell between them and each node
 *   border (two clear rows; three where an arrowhead is drawn at that end),
 *   so a gap too short for that is not eligible and the placement that
 *   applied before (beside the stroke where free, else centred on it)
 *   stands.
 * - The text must sit on nothing else (node, subgraph wall or title, another
 *   edge's stroke - which keeps it off a bypass edge's junction row - or
 *   another label). Rows slide away from the preferred one to find such a
 *   spot, looking for one a cell clear of other strokes first.
 *
 * Returns null when no row qualifies (or, for a pair, when its partner has
 * none). Cluster-exit edges are not handled.
 */
function onStrokePlacement(
  graph: AsciiGraph,
  edge: AsciiEdge,
  labelAware: boolean,
  dx: number,
  preferred: { x: number; y: number; text: string }[],
  checkPartner = true,
): { x: number; y: number; text: string }[] | null {
  // A reciprocal pair goes on its strokes together or not at all, so one
  // label never sits on its stroke while the other sits beside its own.
  const partner = verticalPairPartner(graph, edge)
  if (
    checkPartner &&
    partner &&
    partner.text.length > 0 &&
    !onStrokePlacement(
      graph,
      partner,
      false,
      strokeShiftFor(graph, partner, false),
      centredLabelPlacement(graph, partner, false),
      false,
    )
  ) {
    return null
  }
  const line = onEntryJog(graph, edge, labelRun(graph, edge))
  if (
    line.length < 2 ||
    line[0]!.x !== line[1]!.x ||
    line[0]!.y === line[1]!.y ||
    isClusterExitEdge(graph, edge)
  ) {
    return null
  }
  const strokeX = line[0]!.x + dx
  const lo = Math.min(line[0]!.y, line[1]!.y)
  const hi = Math.max(line[0]!.y, line[1]!.y)
  const lines = splitLines(edge.text)
  const span = lines.length - 1
  const paired = hasReciprocalPartner(graph, edge)
  // Rows to keep clear next to each border: one plain stroke cell, plus the
  // arrowhead's own cell when an arrowhead is drawn at that end. A pair's
  // labels stay on the #530 rows, next to their own arrowheads, so they only
  // keep the plain cell.
  const upward = line[1]!.y < line[0]!.y
  const arrow = paired ? 2 : 3
  const top = (upward ? edge.hasArrowEnd : edge.hasArrowStart) ? arrow : 2
  const bottom = (upward ? edge.hasArrowStart : edge.hasArrowEnd) ? arrow : 2
  const first = paired
    ? preferred[0]!.y
    : lo + Math.floor((hi - lo) / 2) - Math.floor(span / 2)
  const at = (y: number) =>
    lines.map((text, i) => ({
      x: strokeX - Math.floor(displayWidth(text) / 2),
      y: y + i,
      text,
    }))
  for (const clearance of [1, 0]) {
    for (let d = 0; d <= hi - lo; d++) {
      for (const y of d === 0 ? [first] : [first + d, first - d]) {
        if (y < lo + top || y + span > hi - bottom) continue
        const placement = at(y)
        if (besideFree(graph, edge, placement, labelAware, clearance)) {
          return placement
        }
      }
    }
  }
  return null
}

/**
 * #3049: a straight TD cluster exit beside a single exit that jogs right on
 * the gutter row puts its label on that row too, left of the jog's own label,
 * as mermaid@12.3.0 draws the pair (both at the same height). Any other
 * shape, with three or more exits among them, is returned untouched.
 */
function onSiblingJogRow(
  graph: AsciiGraph,
  edge: AsciiEdge,
  line: DrawingCoord[],
  placement: { x: number; y: number; text: string }[],
): { x: number; y: number; text: string }[] {
  const plan = edge.clusterSource
    ? graph.clusterExitPlans?.get(edge.clusterSource)
    : undefined
  if (
    graph.config.graphDirection === 'LR' ||
    plan?.edges.size !== 2 ||
    !plan.edges.has(edge) ||
    edge.path.some((c) => c.x !== edge.path[0]!.x) ||
    line.length < 2 ||
    line[0]!.x !== line[1]!.x ||
    placement.length !== 1
  ) {
    return placement
  }
  const jog = [...plan.edges].find(
    (o) =>
      o !== edge &&
      o.text.length > 0 &&
      o.path.length >= 3 &&
      o.path[1]!.y === o.path[2]!.y &&
      o.path[2]!.x > edge.path[0]!.x,
  )
  const at = jog && resolveLabelPlacement(graph, jog, false)
  if (!at || at.length !== 1) return placement
  return [{ ...placement[0]!, y: at[0]!.y }]
}

function centredLabelPlacement(
  graph: AsciiGraph,
  edge: AsciiEdge,
  labelAware: boolean,
): { x: number; y: number; text: string }[] {
  const drawingLine = onEntryJog(graph, edge, labelRun(graph, edge))

  // Determine if this is an upward edge (target is above source in the path)
  // This is used to offset labels on bidirectional edges to prevent overlap
  let isUpwardEdge: boolean | undefined
  if (edge.path.length >= 2) {
    const startY = edge.path[0]!.y
    const endY = edge.path[edge.path.length - 1]!.y
    // Edge goes up if end Y is less than start Y (smaller Y = higher on screen)
    if (endY < startY) {
      isUpwardEdge = true
    } else if (endY > startY) {
      isUpwardEdge = false
    }
    // If endY === startY, it's horizontal, leave isUpwardEdge undefined
  }

  // Only a genuine reciprocal pair (A-->B alongside B-->A) needs its label
  // pulled toward its own target instead of its own source — see #530 and
  // labelTextPlacement's doc comment below. A lone vertical edge keeps the
  // original "precede the arrow, near the source" placement.
  //
  // A TD cluster-exit edge whose first outside leg is vertical (its target
  // lies straight below the stub) also pulls toward its target: the fan-out
  // siblings put their labels on the gutter row, and a near-source label
  // here would land on that same row, so `done` and `fail` would read as one
  // run (`done────fail`). Pulled down, each label sits on its own segment.
  const pullTowardTarget =
    (hasReciprocalPartner(graph, edge) && !denseFacingPair(graph, edge)) ||
    (graph.config.graphDirection !== 'LR' &&
      edge.clusterSource !== undefined &&
      graph.clusterExitPlans?.get(edge.clusterSource)?.edges.has(edge) === true)

  const placed = clearOfJoiningStrokes(
    graph,
    edge,
    drawingLine,
    clearOfLaneJunction(
      graph,
      edge,
      clearOfSubgraphTitles(
        graph,
        clearOfClusterWalls(
          graph,
          labelTextPlacement(
            drawingLine,
            edge.text,
            isUpwardEdge,
            pullTowardTarget,
            (edge.hasArrowStart && edge.hasArrowEnd) ||
              // A dense pair's return stroke runs right to left with its head
              // at the near end: leave that cell to the head.
              (edge.hasArrowEnd &&
                drawingLine.length >= 2 &&
                drawingLine[0]!.x > drawingLine[1]!.x &&
                denseFacingPair(graph, edge)),
          ),
          drawingLine[0]?.x === drawingLine[1]?.x
            ? drawingLine[0]?.x
            : undefined,
        ),
        drawingLine,
      ),
    ),
  )
  const centred = onSiblingJogRow(graph, edge, drawingLine, placed)

  // #1284: every labelled vertical edge puts its label beside the stroke
  // instead of cutting through it, the down edge's to its right and the up
  // edge's to its left (a reciprocal pair shares one channel, so the two
  // sides also keep its labels apart). The row is the one chosen above (#530
  // pins it); only the column changes, and only when the cells beside the
  // stroke are clear — otherwise the label stays on the stroke.
  if (
    isUpwardEdge !== undefined &&
    drawingLine.length >= 2 &&
    drawingLine[0]!.x === drawingLine[1]!.x &&
    !isClusterExitEdge(graph, edge)
  ) {
    const beside = besideStroke(
      centred,
      drawingLine[0]!.x,
      isUpwardEdge ? 'left' : 'right',
    )
    if (besideFree(graph, edge, beside, labelAware)) {
      // Right beside another edge's stroke the label reads as that edge's
      // (#attribution). A label beside its own stroke has one blank cell to
      // it, so another stroke should be two or more away; failing that, one
      // blank cell clear. Slide along its own stroke to the nearest row that
      // manages it, keeping off the stroke's two ends.
      const top = Math.min(drawingLine[0]!.y, drawingLine[1]!.y) + 1
      const bottom = Math.max(drawingLine[0]!.y, drawingLine[1]!.y) - 1
      const rows = beside.map((b) => b.y)
      const span = Math.max(...rows) - Math.min(...rows)
      for (const clearance of [2, 1]) {
        if (besideFree(graph, edge, beside, labelAware, clearance))
          return beside
        for (let d = 1; d <= bottom - top; d++) {
          for (const dy of [d, -d]) {
            const moved = beside.map((b) => ({ ...b, y: b.y + dy }))
            const first = Math.min(...moved.map((m) => m.y))
            if (first < top || first + span > bottom) continue
            if (besideFree(graph, edge, moved, labelAware, clearance))
              return moved
          }
        }
      }
      return beside
    }
  }
  return clearOfSiblingStrokes(graph, edge, drawingLine, centred, labelAware)
}

/** A one-line label on an LR run with a blank cell each side: clear of the
 * strokes beside it and of the arrowhead. */
function comfortableOnRun(
  graph: AsciiGraph,
  edge: AsciiEdge,
  line: DrawingCoord[],
  placement: { x: number; y: number; text: string }[],
  labelAware: boolean,
): boolean {
  const end = placement[0]!.x + displayWidth(placement[0]!.text) - 1
  const headRoom = Math.max(line[0]!.x, line[1]!.x) - 2
  if (edge.hasArrowEnd && end >= headRoom) return false
  // Keep a stroke cell between the source's wall and the label, as Mermaid
  // draws the label mid-run (#3266). For a fan-out the cell after the wall is
  // the bend, so the same rule keeps a blank cell between bend and label.
  if (placement[0]!.x - Math.min(line[0]!.x, line[1]!.x) < 2) return false
  // Sideways only: a stroke on the row above or below can move with the gap,
  // so no amount of widening would clear it.
  return besideFree(graph, edge, placement, labelAware, 1, true)
}

/**
 * A label centred on a vertical stroke can reach across to a sibling stroke
 * that leaves the same node a few cells over (a fan-out's port-shifted stems)
 * and overwrite it, leaving that edge without a visible path. Slide the text
 * sideways to the nearest column where it sits on no other edge; it stays
 * where it is when nothing is free.
 */
function clearOfSiblingStrokes(
  graph: AsciiGraph,
  edge: AsciiEdge,
  line: DrawingCoord[],
  placement: { x: number; y: number; text: string }[],
  labelAware: boolean,
): { x: number; y: number; text: string }[] {
  if (line.length < 2 || isClusterExitEdge(graph, edge)) return placement
  const width = Math.max(...placement.map((p) => displayWidth(p.text)))
  if (besideFree(graph, edge, placement, labelAware)) {
    // A label that fits but touches another edge's stroke beside it reads as
    // that stroke's: on an LR run, slide along it to a spot with a blank cell
    // each side, if the run has one; else it stays.
    if (
      graph.config.graphDirection === 'LR' &&
      line[0]!.y === line[1]!.y &&
      line[0]!.x !== line[1]!.x &&
      placement.length === 1 &&
      !comfortableOnRun(graph, edge, line, placement, labelAware)
    ) {
      const lo = Math.min(line[0]!.x, line[1]!.x) + 2
      const hi = Math.max(line[0]!.x, line[1]!.x) - 1 - 2 * +edge.hasArrowEnd
      for (let d = 0; d <= hi - lo; d++) {
        for (const dx of d === 0 ? [0] : [-d, d]) {
          const moved = [{ ...placement[0]!, x: placement[0]!.x + dx }]
          if (moved[0]!.x < lo || moved[0]!.x + width - 1 > hi) continue
          if (comfortableOnRun(graph, edge, line, moved, labelAware))
            return moved
        }
      }
    }
    return placement
  }
  if (
    graph.config.graphDirection === 'LR' &&
    line[0]!.y === line[1]!.y &&
    line[0]!.x !== line[1]!.x
  ) {
    // #1433: the LR mirror. A label centred on a horizontal run can cover a
    // sibling's drop stem that leaves the same node a few cells over. Slide
    // along the run, then try the row above and below it, to the nearest spot
    // that sits on no other edge; the first and last run cells stay clear
    // (border / arrowhead).
    // An arrowhead's cell is kept clear too (the label was parked on it).
    // (Assumes the run is drawn left to right, start at the left.)
    const lo = Math.min(line[0]!.x, line[1]!.x) + 1 + +edge.hasArrowStart
    const hi = Math.max(line[0]!.x, line[1]!.x) - 1 - +edge.hasArrowEnd
    // On the run itself, a stroke cell is kept between the label and each end
    // first (mermaid shows line on both sides of a label).
    for (const [dy, inset] of [
      [0, 1],
      [0, 0],
      [-1, 0],
      [1, 0],
    ] as const) {
      for (const clearance of [1, 0]) {
        for (let d = 0; d <= hi - lo; d++) {
          for (const dx of d === 0 ? [0] : [-d, d]) {
            const moved = placement.map((p) => ({
              ...p,
              x: p.x + dx,
              y: p.y + dy,
            }))
            const first = Math.min(...moved.map((m) => m.x))
            if (first < lo + inset || first + width - 1 > hi - inset) continue
            if (besideFree(graph, edge, moved, labelAware, clearance))
              return moved
          }
        }
      }
    }
    return placement
  }
  if (line[0]!.x !== line[1]!.x || line[0]!.y === line[1]!.y) return placement
  // One blank cell clear of the sibling first, so it doesn't read as the
  // label's own stroke; flush against it only when that is all there is.
  for (const clearance of [1, 0]) {
    for (let d = 1; d <= width + clearance; d++) {
      for (const dx of [-d, d]) {
        const moved = placement.map((p) => ({ ...p, x: p.x + dx }))
        if (besideFree(graph, edge, moved, labelAware, clearance, true)) {
          return moved
        }
      }
    }
  }
  // No column is free: slide along the stroke to a row where the label sits
  // clear (a fan-in's landing strokes can box in the middle of a short stem).
  const lo = Math.min(line[0]!.y, line[1]!.y) + 1
  const hi = Math.max(line[0]!.y, line[1]!.y) - 2
  const rows = placement.map((p) => p.y)
  const span = Math.max(...rows) - Math.min(...rows)
  for (let d = 1; d <= hi - lo; d++) {
    for (const dy of [-d, d]) {
      const first = Math.min(...rows) + dy
      if (first < lo || first + span > hi) continue
      const moved = placement.map((p) => ({ ...p, y: p.y + dy }))
      if (besideFree(graph, edge, moved, labelAware)) return moved
    }
  }
  return placement
}

function isClusterExitEdge(graph: AsciiGraph, edge: AsciiEdge): boolean {
  return (
    edge.clusterSource !== undefined &&
    graph.clusterExitPlans?.get(edge.clusterSource)?.edges.has(edge) === true
  )
}

/**
 * Re-anchor label lines so they sit beside a vertical stroke at column
 * `strokeX`, one blank cell clear of it: starting at `strokeX + 2` for the
 * right side, ending at `strokeX - 2` for the left. Rows are kept.
 */
function besideStroke(
  placement: { x: number; y: number; text: string }[],
  strokeX: number,
  side: 'left' | 'right',
): { x: number; y: number; text: string }[] {
  return placement.map((item) => ({
    ...item,
    x: side === 'right' ? strokeX + 2 : strokeX - 1 - displayWidth(item.text),
  }))
}

/**
 * Whether label text at `placement` sits on nothing else the layout has
 * already fixed: inside the canvas's left edge, off every node box, off every
 * subgraph wall and title row, and off every other edge's path. Pure
 * geometry, so it also works where no canvas is drawn yet.
 */
export function besideCellsFree(
  graph: AsciiGraph,
  edge: AsciiEdge,
  placement: { x: number; y: number; text: string }[],
  clearance = 0,
): boolean {
  return besideFree(graph, edge, placement, true, clearance)
}

function besideFree(
  graph: AsciiGraph,
  edge: AsciiEdge,
  placement: { x: number; y: number; text: string }[],
  labelAware: boolean,
  clearance = 0,
  sidewaysOnly = false,
): boolean {
  return (
    besideGeometryFree(graph, edge, placement, clearance, sidewaysOnly) &&
    (!labelAware || !hitsOtherLabel(graph, edge, placement))
  )
}

/**
 * #1338: whether any line of `placement` shares a cell with another edge's
 * label. `drawGraph` merges label overlays last-wins, so an overlap would
 * overwrite text.
 */
function hitsOtherLabel(
  graph: AsciiGraph,
  edge: AsciiEdge,
  placement: { x: number; y: number; text: string }[],
): boolean {
  const others = otherLabelPlacements(graph, edge)
  return placement.some((a) =>
    others.some(
      (b) =>
        a.y === b.y &&
        a.x <= b.x + displayWidth(b.text) - 1 &&
        b.x <= a.x + displayWidth(a.text) - 1,
    ),
  )
}

/**
 * Every other labelled edge's label lines, placed without the label check
 * (`labelAware = false`) so this stays a pure function of the layout.
 */
function otherLabelPlacements(
  graph: AsciiGraph,
  edge: AsciiEdge,
): { x: number; y: number; text: string }[] {
  // Memoised like `resolveLabelPlacement`: every slide candidate re-asks.
  const key = memoKey(graph, edge, 'others')
  const hit = placementMemo.get(key)
  if (hit) return hit
  const out = computeOtherLabelPlacements(graph, edge)
  placementMemo.set(key, out)
  return out
}

function computeOtherLabelPlacements(
  graph: AsciiGraph,
  edge: AsciiEdge,
): { x: number; y: number; text: string }[] {
  const out: { x: number; y: number; text: string }[] = []
  const shifts = portShifts(graph)
  const at = graph.edges.indexOf(edge)
  for (const [i, other] of graph.edges.entries()) {
    if (other === edge || other.path.length < 2) continue
    // #1455: side-by-side siblings (same ends, both spread) stagger instead of
    // all sliding to the same row: a later sibling yields to this label, an
    // earlier one is taken where it is drawn (strictly earlier, so no cycle).
    const sibling =
      other.from === edge.from &&
      other.to === edge.to &&
      // The middle stroke of an odd group sits on its port (shift 0, so no
      // entry): one of the pair being shifted marks a spread group (#1716).
      (shifts.has(edge) || shifts.has(other))
    if (sibling && i > at) continue
    // #3239: a fan-in (or fan-out) shares one run, so two labels that both
    // slide off it land on the same row. An earlier edge into the same node is
    // taken where it is drawn, so this label slides clear of it.
    // Not for a reciprocal vertical pair: `strokeShiftFor` asks its partner's
    // aware placement, which would close a cycle back to this edge.
    // #3255: two parallel edges that were not spread (no port shift) draw on
    // one stroke too, so the same applies when both ends are shared.
    // #3282: a reciprocal pair whose bent paths share one run centres both
    // labels on the same cell; the later one yields, keeping a blank cell.
    const reciprocal = other.from === edge.to && other.to === edge.from
    const joined =
      i < at &&
      (other.to === edge.to || other.from === edge.from || reciprocal) &&
      other.from !== other.to &&
      edge.from !== edge.to &&
      !verticalPairPartner(graph, other) &&
      !verticalPairPartner(graph, edge)
    const placed = resolveLabelPlacement(graph, other, sibling || joined) ?? []
    out.push(
      ...(joined && reciprocal
        ? placed.map((p) => ({ ...p, x: p.x - 1, text: ` ${p.text} ` }))
        : placed),
    )
  }
  return out
}

/**
 * #3255: two parallel edges that were not spread route the very same path, so
 * each one's stroke is the other's too. A label may sit on it (the other label
 * is what it must avoid), and treating the twin as a foreign stroke left no
 * free cell on the run, so both labels stayed put and one overwrote the other.
 */
function sameStroke(graph: AsciiGraph, a: AsciiEdge, b: AsciiEdge): boolean {
  if (a.from !== b.from || a.to !== b.to || a.from === a.to) return false
  // The drawn polylines, so a spread pair (ports shifted apart) is not one.
  const pa = pathToDrawing(graph, a)
  const pb = pathToDrawing(graph, b)
  return (
    pa.length === pb.length &&
    pa.every((p, i) => p.x === pb[i]!.x && p.y === pb[i]!.y)
  )
}

/** Cells the labels of earlier edges on this edge's own stroke take (#3255), each with a blank cell. */
export function twinLabelWidth(graph: AsciiGraph, edge: AsciiEdge): number {
  const at = graph.edges.indexOf(edge)
  let width = 0
  for (const other of graph.edges.slice(0, at)) {
    if (other.text !== '' && sameStroke(graph, other, edge)) {
      width += displayWidth(other.text) + 1
    }
  }
  return width
}

type SegRow = { edge: AsciiEdge; minX: number; maxX: number }

/** Every drawn segment of every edge, bucketed by each row it spans (#1490). */
function buildSegmentRows(graph: AsciiGraph): Map<number, SegRow[]> {
  const rows = new Map<number, SegRow[]>()
  for (const edge of graph.edges) {
    const pts = pathToDrawing(graph, edge)
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!
      const b = pts[i]!
      const seg = {
        edge,
        minX: Math.min(a.x, b.x),
        maxX: Math.max(a.x, b.x),
      }
      for (let r = Math.min(a.y, b.y); r <= Math.max(a.y, b.y); r++) {
        const bucket = rows.get(r)
        if (bucket) bucket.push(seg)
        else rows.set(r, [seg])
      }
    }
  }
  return rows
}

/** Built once per `withPortShifts` scope; rebuilt per call outside one. */
const segmentRows = new WeakMap<object, Map<number, SegRow[]>>()

function besideGeometryFree(
  graph: AsciiGraph,
  edge: AsciiEdge,
  placement: { x: number; y: number; text: string }[],
  clearance = 0,
  sidewaysOnly = false,
): boolean {
  const scope = pathScope(graph)
  let index = scope && segmentRows.get(scope)
  if (!index) {
    index = buildSegmentRows(graph)
    if (scope) segmentRows.set(scope, index)
  }
  for (const { x, y, text } of placement) {
    const x0 = x
    const x1 = x + displayWidth(text) - 1
    // Off the canvas's left or top edge the text is clipped away: a run on the
    // first row has no row above it for a label.
    if (x0 < 0 || y < 0) return false
    for (const node of graph.nodes) {
      if (!node.drawingCoord || !node.drawing) continue
      const nx = node.drawingCoord.x
      const ny = node.drawingCoord.y
      if (
        x1 >= nx &&
        x0 < nx + node.drawing.length &&
        y >= ny &&
        y < ny + (node.drawing[0]?.length ?? 0)
      ) {
        return false
      }
    }
    for (const sg of graph.subgraphs) {
      if (sg.nodes.length === 0) continue
      const titleRows = splitLines(sg.name).length
      const inRows = y >= sg.minY && y <= sg.maxY
      const crossesSide = [sg.minX, sg.maxX].some((w) => w >= x0 && w <= x1)
      if (inRows && crossesSide) return false
      const onTopOrBottom = sg.titleBelow
        ? y === sg.minY || (y >= sg.maxY - titleRows && y <= sg.maxY)
        : y === sg.maxY || (y >= sg.minY && y <= sg.minY + titleRows)
      if (onTopOrBottom && x1 >= sg.minX && x0 <= sg.maxX) return false
    }
    // `clearance` keeps the text off cells *next to* another edge's
    // stroke too, where it would read as that stroke's label (#attribution).
    // `sidewaysOnly` counts it only across columns: a label already on its
    // own stroke can't be misread, and a stroke on the row above or below
    // ruled out the one-cell gap beside a stem whenever a junction row sat
    // right below (#1434).
    const rowClearance = sidewaysOnly ? 0 : clearance
    for (let r = y - rowClearance; r <= y + rowClearance; r++) {
      for (const s of index.get(r) ?? []) {
        if (
          s.edge !== edge &&
          !sameStroke(graph, s.edge, edge) &&
          x1 >= s.minX - clearance &&
          x0 <= s.maxX + clearance
        ) {
          return false
        }
      }
    }
  }
  return true
}

/**
 * A label on the jog of a cluster entry that drops onto the wall
 * (`clusterEntryDrop`) follows the jog to where it is drawn, instead of
 * staying on the stretch of gutter row (column) it was routed along: that
 * stretch can be the arrowhead's own row, and once the landing has moved it
 * no longer spans the drawn jog.
 */
function onEntryJog(
  graph: AsciiGraph,
  edge: AsciiEdge,
  line: DrawingCoord[],
): DrawingCoord[] {
  const end = clusterWallEnd(graph, edge)
  const drop = end ? clusterEntryDrop(graph, edge, end) : undefined
  const last = edge.path[edge.path.length - 1]
  if (!end && line.length >= 2) return onExitBus(graph, edge, line)
  if (!drop || !last || line.length < 2) return line
  const gutter = gridToDrawingCoord(graph, last)
  const lr = graph.config.graphDirection === 'LR'
  return line.every((c) => (lr ? c.x === gutter.x : c.y === gutter.y))
    ? drop.jog
    : line
}

/**
 * A label on the bus run of an exit that leaves the wall off its stub's cell
 * (`clusterExitDrop`) follows the run to where it is drawn: the run now starts
 * at the exit's own wall column (row), not the stub's, and a label centred on
 * the routed run would sit on the new corner. A label on any other leg stays.
 */
function onExitBus(
  graph: AsciiGraph,
  edge: AsciiEdge,
  line: DrawingCoord[],
): DrawingCoord[] {
  const drop = clusterExitDrop(graph, edge, clusterWallStart(graph, edge))
  if (!drop) return line
  const lr = graph.config.graphDirection === 'LR'
  const stub = gridToDrawingCoord(graph, edge.path[0]!)
  const bus = drop.jog[0]!
  if (!line.every((c) => (lr ? c.x === bus.x : c.y === bus.y))) return line
  return line.map((c) =>
    (lr ? c.y === stub.y : c.x === stub.x)
      ? lr
        ? { x: c.x, y: bus.y }
        : { x: bus.x, y: c.y }
      : c,
  )
}

/**
 * Keep label text off a subgraph's title rows (#1254). A label centred on a
 * vertical run that crosses a frame's header replaces a letter of the title
 * (`Two` -> `Txo`). Each line that lands on a title row, or the top border
 * above it, inside the frame's columns moves to the nearest row of its own segment that no title uses; a
 * label with no such row, or that touches no title, is left alone.
 */
function clearOfSubgraphTitles(
  graph: AsciiGraph,
  placement: { x: number; y: number; text: string }[],
  line: DrawingCoord[],
): { x: number; y: number; text: string }[] {
  if (line.length < 2 || graph.subgraphs.length === 0) return placement
  const loY = Math.min(line[0]!.y, line[1]!.y)
  const hiY = Math.max(line[0]!.y, line[1]!.y)
  const hitsTitle = (item: { x: number; y: number; text: string }, y: number) =>
    graph.subgraphs.some((sg) => {
      if (sg.nodes.length === 0) return false
      const rows = splitLines(sg.name).length
      return (
        (sg.titleBelow
          ? y >= sg.maxY - rows && y <= sg.maxY
          : y >= sg.minY && y <= sg.minY + rows) &&
        item.x <= sg.maxX &&
        item.x + displayWidth(item.text) - 1 >= sg.minX
      )
    })
  return placement.map((item) => {
    if (!hitsTitle(item, item.y)) return item
    let best: number | null = null
    for (let y = loY + 1; y < hiY; y++) {
      if (hitsTitle(item, y)) continue
      if (best === null || Math.abs(y - item.y) < Math.abs(best - item.y)) {
        best = y
      }
    }
    return best === null ? item : { ...item, y: best }
  })
}

/**
 * A label centred on a horizontal run another edge turns onto (a fan-in's
 * vertical stroke ending in a tee on this row) can cover the tee's cell and
 * erase the join (#1392). Slide the text to the nearest spot on the run that
 * clears every such column.
 */
function clearOfJoiningStrokes(
  graph: AsciiGraph,
  edge: AsciiEdge,
  line: DrawingCoord[],
  placement: { x: number; y: number; text: string }[],
): { x: number; y: number; text: string }[] {
  if (line.length < 2 || line[0]!.y !== line[1]!.y) return placement
  const lo = Math.min(line[0]!.x, line[1]!.x)
  const hi = Math.max(line[0]!.x, line[1]!.x)
  const gy = edge.labelLine[0]?.y
  const joins: number[] = []
  for (const other of graph.edges) {
    if (other === edge) continue
    // The drawn column, so a port-shifted stem's tee is found where it lands.
    const drawn = pathToDrawing(graph, other)
    other.path.forEach((p, i) => {
      if (i === 0 || i === other.path.length - 1 || p.y !== gy) return
      // A bend: the stroke arrives or leaves vertically.
      if (other.path[i - 1]!.y === p.y && other.path[i + 1]!.y === p.y) return
      const x = drawn[i]!.x
      if (x > lo && x < hi) joins.push(x)
    })
  }
  if (joins.length === 0) return placement
  return placement.map((item) => {
    const width = displayWidth(item.text)
    const hit = (x: number): boolean =>
      joins.some((j) => j >= x && j < x + width)
    // A label drawn off the run's own row can't cover a tee on it.
    if (item.y !== line[0]!.y || !hit(item.x)) return item
    let best: number | null = null
    for (let x = lo + 1; x + width - 1 < hi; x++) {
      if (hit(x)) continue
      if (best === null || Math.abs(x - item.x) < Math.abs(best - item.x)) {
        best = x
      }
    }
    return best === null ? item : { ...item, x: best }
  })
}

/**
 * In LR, a lane sibling of an engaged cluster exit (#1182) turns off the
 * gutter column's vertical and runs its label along the horizontal that
 * follows. Centred on a short run the text can start on that column and
 * overwrite the junction, so keep it one line cell clear. Everything else
 * is returned untouched.
 */
function clearOfLaneJunction(
  graph: AsciiGraph,
  edge: AsciiEdge,
  placement: { x: number; y: number; text: string }[],
): { x: number; y: number; text: string }[] {
  const plan = edge.clusterSource
    ? graph.clusterExitPlans?.get(edge.clusterSource)
    : undefined
  if (
    graph.config.graphDirection !== 'LR' ||
    !plan?.edges.has(edge) ||
    !edge.parallelLane ||
    edge.parallelLane.index === 0
  ) {
    return placement
  }
  const minX = gridToDrawingCoord(graph, exitGutter(plan, edge)).x + 2
  return placement.map((item) => (item.x < minX ? { ...item, x: minX } : item))
}

/**
 * Keep label text off a cluster's side walls. A line running one character
 * from a wall (an outside edge passing beside a cluster) centres a label
 * wider than that on the line, which overwrites the wall cell and leaves a
 * gap in it. Slide the text to the line's own side of the wall instead. Only for a
 * vertical line (`lineX`; a horizontal one is meant to cross the wall), and
 * a label whose line sits on the wall itself, or that doesn't reach a wall,
 * is left alone.
 */
function clearOfClusterWalls(
  graph: AsciiGraph,
  placement: { x: number; y: number; text: string }[],
  lineX: number | undefined,
): { x: number; y: number; text: string }[] {
  if (lineX === undefined) return placement
  return placement.map((item) => {
    const width = displayWidth(item.text)
    let { x } = item
    for (const sg of graph.subgraphs) {
      if (item.y <= sg.minY || item.y >= sg.maxY) continue
      for (const wall of [sg.minX, sg.maxX]) {
        if (wall < x || wall >= x + width || lineX === wall) continue
        x = lineX > wall ? wall + 1 : wall - width
      }
    }
    return x === item.x ? item : { ...item, x }
  })
}

/** Draw edge label text centered on the widest path segment. */
function drawArrowLabel(graph: AsciiGraph, edge: AsciiEdge): Canvas {
  const placements = drawnLabelPlacement(graph, edge)
  if (placements.length === 0) return blankLayer(graph.canvas)
  const canvas = copyCanvas(graph.canvas)
  for (const { x, y, text } of placements) {
    drawText(canvas, { x, y }, text)
  }
  return canvas
}

/**
 * Cells of `edge`'s drawn label that hold a literal space between two
 * characters of the text. `mergeCanvases` treats an overlay's space as
 * transparent, so a stroke the label sits on would show through the gap and
 * turn `long label` into `long─label` (#1348); the caller blanks these cells
 * after the merge, the way subgraph titles already do (#447).
 */
export function labelInteriorSpaces(
  graph: AsciiGraph,
  edge: AsciiEdge,
): DrawingCoord[] {
  const cells: DrawingCoord[] = []
  for (const { x, y, text } of drawnLabelPlacement(graph, edge)) {
    const glyphs = toDisplayCells(text)
    const first = glyphs.findIndex((g) => g !== ' ')
    const last = glyphs.findLastIndex((g) => g !== ' ')
    for (let i = first + 1; i < last; i++) {
      if (glyphs[i] === ' ') cells.push({ x: x + i, y })
    }
  }
  return cells
}

/**
 * Place text centered on a line segment defined by two drawing coordinates.
 * Supports multi-line labels.
 *
 * When isUpwardEdge is provided, offsets the label vertically to prevent
 * overlapping with labels from edges going the opposite direction:
 * - Upward edges: label placed in lower portion of segment (near its own
 *   source), unless `pullTowardTarget` is set — see below.
 * - Downward edges (isUpwardEdge=false): label placed in upper portion
 *   (near its own source), unless `pullTowardTarget` is set.
 * - No direction (isUpwardEdge=undefined): label centered (default)
 *
 * `pullTowardTarget` inverts both of the above, pulling the label toward
 * its own arrowhead (the edge's target end) instead of its source. This
 * only makes a visible difference for a genuine reciprocal pair sharing one
 * vertical channel (`A --> B` alongside `B --> A`, both routed through the
 * same column): pulling each label toward its own *source* there pulls it
 * right next to the *other* edge's arrowhead instead, since in a two-node
 * cycle one edge's source is the other edge's target. #530 is exactly that
 * bug — a same-pair bidirectional edge's two labels rendered swapped
 * relative to the arrowheads they sit beside. A lone edge (no reciprocal
 * partner) keeps the original near-source placement so its label still
 * reads as "preceding" its own arrow rather than crowding the arrowhead.
 */
function labelTextPlacement(
  line: DrawingCoord[],
  label: string,
  isUpwardEdge?: boolean,
  pullTowardTarget = false,
  bothHeads = false,
): { x: number; y: number; text: string }[] {
  if (line.length < 2) return []
  const minX = Math.min(line[0]!.x, line[1]!.x)
  const maxX = Math.max(line[0]!.x, line[1]!.x)
  const minY = Math.min(line[0]!.y, line[1]!.y)
  const maxY = Math.max(line[0]!.y, line[1]!.y)
  const middleX = minX + Math.floor((maxX - minX) / 2)
  let middleY = minY + Math.floor((maxY - minY) / 2)

  // Offset label vertically to prevent overlap on bidirectional edges
  // For vertical segments (same X), shift based on edge direction
  if (isUpwardEdge !== undefined && minX === maxX) {
    const segmentHeight = maxY - minY
    const offset = Math.max(1, Math.floor(segmentHeight / 4))
    // XOR: pullTowardTarget flips which portion each direction lands in.
    const towardMinY = pullTowardTarget ? isUpwardEdge : !isUpwardEdge
    if (towardMinY) {
      middleY = middleY - offset
    } else {
      middleY = middleY + offset
    }
  }

  // Support multi-line labels
  const lines = splitLines(label)
  const startY = middleY - Math.floor((lines.length - 1) / 2)

  // A horizontal edge with a head at each end centres the label between the
  // heads (border, head, ..., head, border), not on the border-to-border
  // midpoint, which sits half a cell off for an even-width label.
  const between = bothHeads && minY === maxY
  return lines.map((lineText, i) => ({
    x: between
      ? minX + 2 + Math.floor((maxX - minX - 3 - displayWidth(lineText)) / 2)
      : middleX - Math.floor(displayWidth(lineText) / 2),
    y: startY + i,
    text: lineText,
  }))
}
