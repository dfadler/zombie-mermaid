// ============================================================================
// ASCII renderer — grid-based layout
//
// Ported from AlexanderGrooff/mermaid-ascii cmd/graph.go + cmd/mapping_node.go.
// Places nodes on a logical grid, computes column/row sizes,
// converts grid coordinates to character-level drawing coordinates,
// and handles subgraph bounding boxes.
// ============================================================================

import type {
  GridCoord,
  DrawingCoord,
  Direction,
  AsciiEdge,
  AsciiGraph,
  AsciiNode,
  AsciiSubgraph,
} from './types.ts'
import {
  DEFAULT_PADDING_Y,
  dirEquals,
  gridKey,
  Left,
  Right,
  Up,
  paddingOffset,
  requireGridCoord,
} from './types.ts'
import { subgraphsTied } from '@zombie-mermaid/core'
import { setCanvasSizeToGrid, setRoleCanvasSizeToGrid } from './canvas.ts'
import {
  determinePath,
  interiorCellsClearOfNodes,
  laneSearchExhausted,
  determineLabelLine,
  createLabelContext,
  assignFlowLanes,
  assignParallelEdgeLanes,
  flowLanePolyline,
  assignFaceLanes,
  noteRejectedFaceLanes,
  splitSharedLabeledLane,
  reserveUnderRow,
  bentSideFanIns,
  isNodeOccupiedColumn,
  spreadCandidates,
  type SpreadCandidate,
  hintedLoopFace,
  isCellInNodeBlock,
  hookRunsOut,
  loopLineTaken,
  columnStrokeNode,
} from './edge-routing.ts'
import { analyzeEdgeBundles, processBundles } from './edge-bundling.ts'
import { createPathBudget } from './pathfinder.ts'
import { planClusterExits, widenClusterGutters } from './cluster-boundary.ts'
import { fanExitRows, fanTargetRows, planClusterFans } from './cluster-fans.ts'
import {
  blockUnrelatedFrames,
  unblock,
  widenFrameGutters,
  widenFramesForTitleStrokes,
} from './frame-avoidance.ts'
import {
  isBlockFree,
  createGrid,
  placeBlock,
  cloneGrid,
  pathCells,
  NODE_BLOCK_SIZE,
  type Grid,
} from './grid-occupancy.ts'
import {
  createEdgeCellStyles,
  claimPathCells,
  findStyleConflict,
  createEdgeCellOwners,
  claimPathOwners,
  findUnrelatedOverlap,
  loopTracksSharedWithEdge,
  isPortFixedEdge,
  separateFanInLane,
  type EdgeCellStyles,
  type EdgeCellOwners,
} from './edge-cell-styles.ts'
import { drawBox } from './draw.ts'
import { getShapeDimensions } from './shapes/index.ts'
import { splitLines } from './multiline-utils.ts'
import { displayWidth } from './display-width.ts'
import { edgeLabelPlacement, labelFit, twinLabelWidth } from './draw-arrows.ts'
import { jogGapSizes, pathToDrawing, withPortShifts } from './port-offsets.ts'
import { getAsciiLayout } from './layout-hints.ts'
import type {
  AsciiEdgeEndHint,
  AsciiEdgeHint,
  AsciiFace,
  AsciiLayoutHints,
  AsciiNodeHint,
} from './layout-hints.ts'

// `requireGridCoord` is defined in types.ts (a pure predicate over
// AsciiNode with no grid-state dependency) and re-exported here so the two
// existing call sites that import it from this module (edge-routing.ts,
// edge-bundling.ts) don't need to change.
export { requireGridCoord }

// ============================================================================
// Grid coordinate → drawing coordinate conversion
// ============================================================================

/**
 * Convert a grid coordinate to a drawing (character) coordinate.
 * Sums column widths up to the target column, and row heights up to the target row,
 * then centers within the cell.
 */
export function gridToDrawingCoord(
  graph: AsciiGraph,
  c: GridCoord,
  dir?: Direction,
): DrawingCoord {
  const target: GridCoord = dir ? { x: c.x + dir.x, y: c.y + dir.y } : c

  let x = 0
  for (let col = 0; col < target.x; col++) {
    x += graph.columnWidth.get(col) ?? 0
  }

  let y = 0
  for (let row = 0; row < target.y; row++) {
    y += graph.rowHeight.get(row) ?? 0
  }

  const colW = graph.columnWidth.get(target.x) ?? 0
  const rowH = graph.rowHeight.get(target.y) ?? 0
  return {
    x:
      x +
      Math.floor(colW / 2) +
      graph.offsetX +
      (graph.rankShift?.get(target.y) ?? 0),
    y: y + Math.floor(rowH / 2) + graph.offsetY,
  }
}

/** Convert a path of grid coords to drawing coords. */
export function lineToDrawing(
  graph: AsciiGraph,
  line: GridCoord[],
): DrawingCoord[] {
  return line.map((c) => gridToDrawingCoord(graph, c))
}

// ============================================================================
// Node placement on the grid
// ============================================================================

/**
 * Reserve a 3x3 block in the grid for a node.
 * If the requested position is occupied, recursively shift by 4 grid units
 * (in the perpendicular direction based on effective direction) until a free spot is found.
 *
 * @param effectiveDir - Optional direction override. If not provided, uses the node's
 *                       effective direction (subgraph direction if in a subgraph with override,
 *                       otherwise graph direction).
 */
export function reserveSpotInGrid(
  graph: AsciiGraph,
  node: AsciiNode,
  requested: GridCoord,
  effectiveDir?: 'LR' | 'TD',
): GridCoord {
  // Determine direction for collision handling
  const dir = effectiveDir ?? getEffectiveDirection(graph, node)

  if (!isBlockFree(graph.grid, requested, NODE_BLOCK_SIZE)) {
    // Collision — shift perpendicular to main flow direction
    if (dir === 'LR') {
      return reserveSpotInGrid(
        graph,
        node,
        { x: requested.x, y: requested.y + 4 },
        dir,
      )
    } else {
      return reserveSpotInGrid(
        graph,
        node,
        { x: requested.x + 4, y: requested.y },
        dir,
      )
    }
  }

  placeBlock(graph.grid, requested, NODE_BLOCK_SIZE)

  node.gridCoord = requested
  return requested
}

// ============================================================================
// Column width / row height computation
// ============================================================================

/**
 * Whether the slot before `node` is the content column of a node centered
 * between its parents (#1339), either `node`'s own parent (the left one) or
 * its centered child (for the right one). Padding that slot would stretch the
 * left parent wider than its sibling, or the centered child past both, and
 * push the trunk off center. The nodes stacked in the centered node's slot (`A --> Z`) sit in
 * the same columns and inherit this. Only a node with several parents counts:
 * a single child at a fan-out's centered parent's content column (#1340)
 * keeps its padding.
 */
function straddlesParent(
  graph: AsciiGraph,
  node: AsciiNode,
  axis: 'x' | 'y',
  seen: Set<AsciiNode> = new Set(),
): boolean {
  const gc = node.gridCoord
  if (!gc || seen.has(node)) return false
  seen.add(node)
  const parents = new Set<AsciiNode>()
  for (const e of graph.edges) {
    if (e.to === node && e.from !== node) parents.add(e.from)
  }
  for (const p of parents) {
    const pc = p.gridCoord
    if (!pc) continue
    if (parents.size > 1 && pc[axis] + 1 === gc[axis] - 1) return true
    if (pc[axis] === gc[axis] && straddlesParent(graph, p, axis, seen)) {
      return true
    }
  }
  // The right-hand sibling: the slot before it is the centered child's
  // content column, which padding would stretch past the parents' width.
  for (const e of graph.edges) {
    const c = e.from === node && e.to !== node ? e.to.gridCoord : null
    if (!c || c[axis] + 1 !== gc[axis] - 1) continue
    const sources = new Set<AsciiNode>()
    for (const f of graph.edges) {
      if (f.to === e.to && f.from !== e.to) sources.add(f.from)
    }
    if (sources.size > 1) return true
  }
  return false
}

/**
 * Rows an LR diamond needs for ELK's ends on one side face, each on a slant
 * cell of its own, two apart from the apex rows (#2913): as mermaid spreads the
 * ports of a decision with many edges, with no stem shared. 0 when it needs no
 * more than the label gives it.
 */
function diamondFaceRows(graph: AsciiGraph, node: AsciiNode): number {
  if (
    node.shape !== 'diamond' ||
    !graph.edgeHints ||
    graph.config.graphDirection !== 'LR'
  )
    return 0
  let right = 0
  let left = 0
  for (const e of graph.edges) {
    if (e.from === e.to || (e.from !== node && e.to !== node)) continue
    const other = e.from === node ? e.to : e.from
    const o = other.gridCoord
    const n = node.gridCoord
    if (!o || !n) continue
    if (o.x > n.x) right++
    else if (o.x < n.x) left++
  }
  // Up to three ends already have a cell each (the vertex and its slants).
  const most = Math.max(right, left)
  return most > 3 ? most + 4 : 0
}

/**
 * Cells a plain node's side face needs when ELK ends more than three edges on
 * it (a hub with back edges): one cell per end, so each lands on ELK's face
 * with an arrowhead of its own. 0 when the label's own height holds them.
 */
function hintedFaceCells(graph: AsciiGraph, node: AsciiNode): number {
  if (
    node.shape === 'diamond' ||
    !graph.edgeHints ||
    graph.config.graphDirection !== 'LR'
  )
    return 0
  const count = { L: 0, R: 0 }
  for (const e of graph.edges) {
    const h = graph.edgeHints.get(e)
    if (!h || e.from === e.to) continue
    for (const [n, f] of [
      [e.from, h.start.face],
      [e.to, h.end.face],
    ] as const)
      if (n === node && (f === 'L' || f === 'R')) count[f]++
  }
  const most = Math.max(count.L, count.R)
  return Math.max(most > 3 ? most : 0, fanExitRows(graph, node))
}

/**
 * An edge whose end lies on a face that grew a cell per end (`hintedFaceCells`):
 * its ends share the face's gutter cell in the grid and are given cells of their
 * own after routing, so the overlap there is not a conflict to detour round.
 */
function onCrowdedFace(graph: AsciiGraph, edge: AsciiEdge): boolean {
  return (
    edge.hintedFaces === true &&
    (hintedFaceCells(graph, edge.from) > 0 ||
      hintedFaceCells(graph, edge.to) > 0)
  )
}

/**
 * #3364: the nodes whose hook, in a line another node's box includes, has
 * another edge through its cells all the same (an edge with no other route
 * ignores the reservation). The layout is redone without those hooks.
 */
function noteRejectedHooks(graph: AsciiGraph): void {
  graph.hookRejected = new Set()
  for (const loop of graph.edges) {
    const face = hintedLoopFace(graph, loop)
    if (!face || !loopLineTaken(graph, loop.from, face === 'T')) continue
    const cells = new Set(loopHookCells(graph, loop.from, face).map(gridKey))
    const crossed = graph.edges.some((e) => {
      if (e.from === e.to) return false
      const run = pathCells(e.path)
      // ... or an edge of the node itself, left no face, is drawn through it.
      return (
        run.some((c) => cells.has(gridKey(c))) ||
        ((e.from === loop.from || e.to === loop.from) &&
          run.slice(1, -1).some((c) => isCellInNodeBlock(loop.from, c)))
      )
    })
    // A diamond widened past its own size (by the label of an edge turned away
    // from the hooked face) takes an arrowhead on its side inside its outline.
    const bulged =
      face === 'L' &&
      loop.from.shape === 'diamond' &&
      graph.edges.some(
        (e) =>
          e.from !== e.to &&
          e.to === loop.from &&
          e.hasArrowEnd &&
          (dirEquals(e.endDir, Left) || dirEquals(e.endDir, Right)),
      ) &&
      blockWidth(graph, loop.from) > naturalWidth(graph, loop.from)
    if (crossed || bulged) graph.hookRejected.add(loop.from.name)
  }
}

/** Cells across the three grid columns `node` is drawn in. */
function blockWidth(graph: AsciiGraph, node: AsciiNode): number {
  const { x } = requireGridCoord(node)
  return [0, 1, 2].reduce((sum, i) => sum + graph.columnWidth.get(x + i)!, 0)
}

/** Cells `node`'s own shape and label ask for across. */
function naturalWidth(graph: AsciiGraph, node: AsciiNode): number {
  return getShapeDimensions(node.shape, node.displayLabel, {
    useAscii: graph.config.useAscii,
    padding: graph.config.boxBorderPadding,
  }).gridColumns.reduce((a, b) => a + b, 0)
}

/** The two cells beside `node` that a hook on `face` turns in. */
function loopHookCells(
  graph: AsciiGraph,
  node: AsciiNode,
  face: AsciiFace,
): GridCoord[] {
  const c = requireGridCoord(node)
  return [1, 2].map((i) =>
    face === 'T' ? { x: c.x + i, y: c.y - 1 } : { x: c.x - 1, y: c.y + i },
  )
}

/**
 * How many self-loops ELK hooks out of `node`'s left face (TD) or top face (LR), when
 * there are duplicates to nest (#2913); 0 for a single loop, which keeps the
 * node's own size. A loop of a node inside a subgraph is routed another way.
 */
function nestedLoops(graph: AsciiGraph, node: AsciiNode): number {
  const face = getEffectiveDirection(graph, node) === 'TD' ? 'L' : 'T'
  const n = graph.edges.filter(
    (e) => e.from === node && hintedLoopFace(graph, e) === face,
  ).length
  return n > 1 ? n : 0
}

/**
 * Cells between the legs of a node's nested hooks (#2913): 2, and in a TD
 * graph wide enough besides for the longest loop label, which sits between two
 * legs on its own hook's row (an LR label sits in the row between two legs).
 */
export function nestStride(graph: AsciiGraph, node: AsciiNode): number {
  if (getEffectiveDirection(graph, node) !== 'TD') return 2
  const widest = widestLoopLabel(graph, node)
  return widest ? 3 + widest : 2
}

function widestLoopLabel(graph: AsciiGraph, node: AsciiNode): number {
  return Math.max(
    0,
    ...graph.edges
      .filter((e) => e.from === node && e.to === node)
      .map((e) => Math.max(0, ...splitLines(e.text).map(displayWidth))),
  )
}

/**
 * Cells from the node's border to its innermost hook's leg (#2913): 2, and in
 * a TD graph far enough that the widest loop label, centred on the leg, stays
 * clear of the border.
 */
export function nestInset(graph: AsciiGraph, node: AsciiNode): number {
  if (getEffectiveDirection(graph, node) !== 'TD') return 2
  return Math.max(2, Math.ceil(widestLoopLabel(graph, node) / 2) + 2)
}

/** Cells a gutter holds `nest` hooks of `node` in, from the far leg and the outermost label to the node's border (#2913). */
function nestGutter(graph: AsciiGraph, node: AsciiNode, nest: number): number {
  const stride = nestStride(graph, node)
  const base = stride === 2 ? 2 * nest + 1 : stride * nest
  return base + nestInset(graph, node) - 2
}

/**
 * #3318: in a hinted vertical flow, a plain node's top or bottom face that
 * holds a bundled end (a fan-out's trunk) and three or more other ends ELK
 * orders along it. The trunk stays on the face's middle cell and the others
 * take cells of their own beside it, two apart (`allocateFaces`,
 * port-offsets.ts): as mermaid@12.3.0 spreads the ports of a face, none shared.
 * The box grows until its face holds them on either side of the middle.
 */
function growBundledFaces(graph: AsciiGraph): void {
  const hints = graph.edgeHints
  if (!hints || graph.config.graphDirection === 'LR') return
  for (const node of graph.nodes) {
    if (node.shape === 'diamond') continue
    // Every node is placed and sized by now (`setColumnWidth`): its three
    // columns have a width.
    const gc = requireGridCoord(node)
    const width = (x: number): number => graph.columnWidth.get(x)!
    for (const face of ['T', 'B'] as const) {
      const ends = graph.edges.filter((e) => {
        const h = hints.get(e)
        return (
          e.from !== e.to &&
          ((e.from === node && h?.start.face === face) ||
            (e.to === node && h?.end.face === face))
        )
      })
      if (ends.length < 4 || ends.filter((e) => e.bundle).length !== 1) continue
      // `hintedFaces` (port-offsets.ts) leaves a face with an invisible end on
      // the grid's own placement: the wider box would go unused.
      if (ends.some((e) => e.style === 'invisible')) continue
      const want = 4 * (ends.length - 1) + 5 - width(gc.x) - width(gc.x + 2)
      graph.columnWidth.set(gc.x + 1, Math.max(width(gc.x + 1), want))
    }
  }
}

/**
 * Set column widths and row heights for a node's 3x3 grid block.
 * Each node occupies 3 columns (border, content, border) and 3 rows.
 * Uses shape-aware dimensions to properly size non-rectangular shapes.
 */
export function setColumnWidth(
  graph: AsciiGraph,
  node: AsciiNode,
  spreads: readonly SpreadCandidate[] = [],
): void {
  const gc = requireGridCoord(node)
  const padding = graph.config.boxBorderPadding

  // Get shape-aware dimensions
  const shapeDims = getShapeDimensions(node.shape, node.displayLabel, {
    useAscii: graph.config.useAscii,
    padding,
  })

  // Use shape-provided grid dimensions
  const colWidths = shapeDims.gridColumns
  const rowHeights = shapeDims.gridRows

  // #1716: a face holding k side-by-side parallel strokes (k >= 3) needs 2k - 1
  // interior cells, strokes a spacing of 2 apart and off the corners.
  const strokeCells = (vertical: boolean): number =>
    Math.max(
      0,
      ...spreads
        .filter((s) => s.vertical === vertical)
        .map((s) => 2 * s.strokes - 1),
    )

  // #2913: N nested hooks have 2N ends on one face (left in TD, top in LR),
  // two cells apart.
  const nest = nestedLoops(graph, node)
  const lr = getEffectiveDirection(graph, node) === 'LR'
  for (let idx = 0; idx < colWidths.length; idx++) {
    const xCoord = gc.x + idx
    const current = graph.columnWidth.get(xCoord) ?? 0
    const want =
      idx === 1
        ? Math.max(
            colWidths[idx]!,
            strokeCells(true),
            lr && nest ? 4 * nest - 1 : 0,
          )
        : colWidths[idx]!
    graph.columnWidth.set(xCoord, Math.max(current, want))
  }

  // #3364: nested hooks beside a node that is not in the first column lie in
  // the gap column to its left, which holds every leg, the outermost label
  // (centred on its leg) and a blank cell before the node on that side. The
  // first column has the margin column for this (`leftMargin`).
  if (nest && !lr && gc.x > 0 && !hookRunsOut(graph, node, lr)) {
    const want =
      nestGutter(graph, node, nest) +
      Math.floor(widestLoopLabel(graph, node) / 2) +
      1
    graph.columnWidth.set(
      gc.x - 1,
      Math.max(graph.columnWidth.get(gc.x - 1) ?? 0, want),
    )
  }

  // ... and nested hooks over a node that is not in the first row lie in the
  // gap row above it: a row per run and one between each two.
  if (nest && lr && gc.y > 0 && !hookRunsOut(graph, node, lr)) {
    graph.rowHeight.set(
      gc.y - 1,
      Math.max(graph.rowHeight.get(gc.y - 1) ?? 0, 2 * nest + 1),
    )
  }

  const slantRows = diamondFaceRows(graph, node)
  for (let idx = 0; idx < rowHeights.length; idx++) {
    const yCoord = gc.y + idx
    const current = graph.rowHeight.get(yCoord) ?? 0
    const want =
      idx === 1
        ? Math.max(
            rowHeights[idx]!,
            strokeCells(false),
            slantRows,
            hintedFaceCells(graph, node),
            !lr && nest ? 4 * nest - 1 : 0,
          )
        : rowHeights[idx]!
    graph.rowHeight.set(yCoord, Math.max(current, want))
  }

  // Padding column/row before the node (spacing between nodes), unless
  // the node straddles its parents (see `straddlesParent`).
  if (gc.x > 0 && !straddlesParent(graph, node, 'x')) {
    const current = graph.columnWidth.get(gc.x - 1) ?? 0
    graph.columnWidth.set(
      gc.x - 1,
      Math.max(
        current,
        graph.config.paddingX,
        lrFanInGap(graph, node),
        !lr && nest ? nestGutter(graph, node, nest) + 2 : 0,
      ),
    )
  }

  // LR: when the row above this node is another node's own block (a fan-in
  // child centered between its parents, `fanInCenter`), it is that node's
  // content row, not a gap between rows. Padding it would stretch the
  // neighbour into a tall box for no spacing benefit. `straddlesParent`
  // covers the centered node's own padding; this covers the one above its
  // lower parent, which lands on the centered node's content row.
  const rowAboveIsNodeBlock =
    graph.config.graphDirection === 'LR' &&
    graph.nodes.some((other) => {
      const oc = other.gridCoord
      return (
        other !== node &&
        oc !== null &&
        oc.y <= gc.y - 1 &&
        gc.y - 1 <= oc.y + 2 &&
        oc.x !== gc.x
      )
    })
  if (gc.y > 0 && !rowAboveIsNodeBlock && !straddlesParent(graph, node, 'y')) {
    // #2350: LR sibling gap is 4 at the default paddingY (5), offset from the
    // default like the other renderers; TD keeps paddingY as-is.
    let basePadding =
      graph.config.graphDirection === 'LR'
        ? paddingOffset(graph.config.paddingY, DEFAULT_PADDING_Y, 4, 1)
        : graph.config.paddingY
    // #3295: a labelled exit of a frame starts on the frame's wall, as
    // mermaid@12.3.0 draws it, with the line showing on both sides of the
    // label: a stroke row, a row per line, a stroke row and the arrowhead's
    // row between the wall and the target (one more for an arrowhead on the
    // wall). Two rows of this gap are the frame's own, before the rows added
    // below for a frame round the target or a title band. The edge back along
    // the exit has its label on the same rows.
    if (graph.config.graphDirection !== 'LR') {
      for (const e of graph.edges) {
        if (e.to !== node || !e.clusterSource) continue
        const lines = [
          e,
          ...graph.edges.filter((o) => o.from === e.to && o.to === e.from),
        ]
          .filter((o) => o.text !== '')
          .map((o) => splitLines(o.text).length)
        if (lines.length === 0) continue
        // Two rows more for each frame round the source's that the edge
        // leaves as well (four where its title band is on this side): the
        // label sits past the outermost.
        const around = subgraphChain(graph, node)
        let rows = Math.max(...lines) + (e.hasArrowStart ? 6 : 5)
        for (let g = e.clusterSource.parent; g && !around.includes(g);) {
          rows += g.titleBelow ? 4 : 2
          g = g.parent
        }
        basePadding = Math.max(basePadding, rows)
      }
    }
    // Extra vertical padding for nodes with incoming edges from outside their subgraph
    if (hasIncomingEdgeFromOutsideSubgraph(graph, node)) {
      const subgraphOverhead = 4
      basePadding += subgraphOverhead
      // A concurrency region is a second frame inside its composite's (#3013).
      if (subgraphChain(graph, node).some((sg) => sg.region)) {
        basePadding += subgraphOverhead
      }
    }
    // A frame mirrored later (`titleBelow`) keeps its title band on the side its
    // edges leave by; the band needs two more rows before the next layer.
    if (entersFromTitleBelowFrame(graph, node)) basePadding += 2
    // #1716: each label of a spread group takes a row of the gap, with a
    // plain stroke row-pair clear at the tail and three at the arrowhead.
    for (const s of spreads) {
      if (s.vertical && s.below) basePadding = Math.max(basePadding, s.rows + 3)
    }
    if (lr && nest) basePadding = Math.max(basePadding, 2 * nest + 3)
    const current = graph.rowHeight.get(gc.y - 1) ?? 0
    graph.rowHeight.set(gc.y - 1, Math.max(current, basePadding))
  }
}

/**
 * Narrowest gap before an LR node with several parents. The parents' edges
 * join in that gap: one column for the junction and one for the arrowhead.
 * In a 1- or 2-wide gap the farther edge's riser lands on the arrowhead cell
 * and reads as stopping beside the child with no junction (#1393).
 */
function lrFanInGap(graph: AsciiGraph, node: AsciiNode): number {
  if (graph.config.graphDirection !== 'LR') return 0
  const parents = new Set<AsciiNode>()
  for (const e of graph.edges) {
    if (e.to === node && e.from !== node) parents.add(e.from)
  }
  // #3293: bent fan-ins that take a cell each need a leg column per edge of
  // the fuller side, a stroke spacing apart, clear of the sources' border.
  const { legs } = bentSideFanIns(graph, node)
  if (parents.size > 1) return Math.max(3, 2 * legs + 1)
  // Origin gap (#1915): a same-row parent whose other edge bypasses this node
  // to a farther same-row node leaves east and drops in this gap, sharing the
  // parent's line. It too needs a junction column plus the arrowhead column.
  const gc = requireGridCoord(node)
  for (const p of parents) {
    const pc = requireGridCoord(p)
    if (pc.y !== gc.y) continue
    for (const e of graph.edges) {
      const c = e.from === p ? e.to.gridCoord : null
      if (c && c.y === gc.y && c.x > gc.x) return 3
    }
  }
  return 0
}

/**
 * #3313: an edge that runs along an earlier labelled edge out of the same
 * source (past their shared stem) leaves that label no run of its own.
 * mermaid@12.3.0 draws the two as separate paths. Re-route with the shared
 * cells blocked; keep the old route when none is clear.
 */
function keepOffLabelledRun(
  graph: AsciiGraph,
  edge: AsciiEdge,
  nodeOnlyGrid: Grid,
): void {
  if (graph.edgeHints || edge.bundle || edge.parallelLane) return
  const key = (c: GridCoord): string => `${c.x},${c.y}`
  for (const o of graph.edges) {
    if (
      o === edge ||
      o.text === '' ||
      o.from !== edge.from ||
      o.to === edge.to ||
      o.path.length < 3
    )
      continue
    const run = new Set(pathCells(o.path.slice(1)).map(key))
    const shared = pathCells(edge.path).filter((c) => run.has(key(c)))
    if (shared.length < 2) continue
    const added = shared.filter((c) => !graph.grid.has(c.x, c.y))
    for (const c of added) graph.grid.add(c.x, c.y)
    const { path, startDir, endDir, labelLine } = edge
    determinePath(graph, edge)
    for (const c of added) graph.grid.delete(c.x, c.y)
    const cells = pathCells(edge.path)
    if (
      cells.filter((c) => run.has(key(c))).length >= 2 ||
      !interiorCellsClearOfNodes(
        graph,
        cells,
        [edge.from, edge.to],
        nodeOnlyGrid,
      )
    )
      Object.assign(edge, { path, startDir, endDir, labelLine })
    return
  }
}

/** Ensure grid has width/height entries for all cells along an edge path. */
export function increaseGridSizeForPath(
  graph: AsciiGraph,
  path: GridCoord[],
): void {
  for (const c of path) {
    if (!graph.columnWidth.has(c.x)) {
      graph.columnWidth.set(c.x, Math.floor(graph.config.paddingX / 2))
    }
    if (!graph.rowHeight.has(c.y)) {
      graph.rowHeight.set(c.y, Math.floor(graph.config.paddingY / 2))
    }
  }
}

/**
 * Cap on re-route attempts for a single edge's cross-style conflicts.
 *
 * `determinePath`'s A* attempts respect the blocked cells added below, but
 * its Case-4 direct-fallback (used when both A* attempts fail outright)
 * draws a straight line ignoring occupancy entirely — so a pathological
 * layout where every route is blocked could keep "finding" the same
 * conflict forever. This bounds that to a handful of tries; if a genuine
 * conflict survives them, the edge keeps its last-routed (still
 * overlapping) path rather than looping — the same "graceful degradation
 * over a hard failure" the render-wide `PathBudget` already applies to A*
 * itself.
 */
/**
 * Without layout hints, duplicates of a diagonal LR pair can take one route,
 * which `spreadDuplicateZs` (port-offsets.ts) parts: give the two side faces a
 * row for each stroke and one either side, for a port already pushed off
 * centre.
 */
function growDuplicateRouteFaces(graph: AsciiGraph): void {
  if (graph.edgeHints || graph.config.graphDirection !== 'LR') return
  const routes = new Map<string, { edge: AsciiEdge; count: number }>()
  for (const edge of graph.edges) {
    if (edge.from === edge.to || edge.path.length !== 4) continue
    if (edge.bundle || edge.clusterSource || edge.clusterTarget) continue
    // A decision's vertex takes no strokes side by side, however tall it is.
    if (edge.from.shape === 'diamond' || edge.to.shape === 'diamond') continue
    const key = `${edge.from.index}>${edge.to.index}:${edge.path.map(gridKey).join(' ')}`
    const route = routes.get(key)
    if (route) route.count++
    else routes.set(key, { edge, count: 1 })
  }
  for (const { edge, count } of routes.values()) {
    if (count < 2) continue
    for (const node of [edge.from, edge.to]) {
      const at = requireGridCoord(node).y + 1
      graph.rowHeight.set(
        at,
        Math.max(graph.rowHeight.get(at)!, 2 * count + 3),
      )
    }
  }
}

const MAX_STYLE_CONFLICT_REROUTES = 8

/**
 * After `edge` has been routed, check whether its path crosses a cell
 * already claimed by a *different*-style edge, or by an unrelated edge's
 * run of cells long enough to read as one continuous connector (see
 * edge-cell-styles.ts's two conflict checks) and, if so, re-route it around
 * the conflicting cell(s).
 *
 * Works by temporarily adding the conflicting cell to `graph.grid` — the
 * same occupancy map A* already treats node cells as blocked through — so
 * `determinePath`'s A* search avoids it on the next attempt, then removing
 * that temporary block again once this edge is done (it must not
 * permanently block the cell for other, unrelated edges; only these two
 * conflict shapes are meant to be avoided, not all future overlap).
 *
 * `nodeOnlyGrid` — not `graph.grid` — is what gets passed to
 * `findStyleConflict`/`findUnrelatedOverlap`'s "is this cell node-owned, and
 * therefore not a real conflict" check. This must be a separate,
 * frozen-at-node-placement-time grid: `graph.grid` gets `add`ed to right
 * below for A*'s benefit, and if the *conflict check* used that same live
 * grid, a cell temporarily blocked on attempt 1 would look node-occupied on
 * attempt 2 — so if A*'s direct-fallback (which ignores occupancy) routes
 * right back through it, the loop would wrongly see "no conflict" and stop,
 * leaving the two edges still overlapping there. See
 * ascii-edge-cross-style-overlap.test.ts's regression test for this exact
 * scenario.
 */
function sharesFanOutStem(
  owners: EdgeCellOwners,
  edge: AsciiEdge,
  cell: GridCoord,
): boolean {
  if (
    edge.path.length < 2 ||
    edge.bundle ||
    edge.parallelLane ||
    edge.faceLane
  ) {
    return false
  }
  const stem = pathCells([edge.path[0]!, edge.path[1]!])
  if (!stem.some((c) => c.x === cell.x && c.y === cell.y)) return false
  const own = owners.get(gridKey(cell))
  return (
    own !== undefined &&
    own.size > 0 &&
    [...own].every((o) => o.from === edge.from && o !== edge && !o.bundle)
  )
}

function rerouteAroundStyleConflicts(
  graph: AsciiGraph,
  edge: AsciiEdge,
  cellStyles: EdgeCellStyles,
  cellOwners: EdgeCellOwners,
  nodeOnlyGrid: Grid,
): void {
  const temporarilyBlocked: GridCoord[] = []
  // Each reroute blocks one conflict cell, and the A* search around it
  // picks an arbitrary one of many equally short detours — in practice a
  // staircase hugging the cluster wall (#1148's `retry` edge) or a stair-step
  // round a reciprocal edge (#1349's `D --> A`). Prefer fewest bends instead.
  graph.preferStraightRoutes = true
  const entry = {
    path: edge.path,
    startDir: edge.startDir,
    endDir: edge.endDir,
    labelLine: edge.labelLine,
    hintedLane: edge.hintedLane,
    hintedFaces: edge.hintedFaces,
    gutterBack: edge.gutterBack,
    clusterFan: edge.clusterFan,
  }
  try {
    for (let i = 0; i < MAX_STYLE_CONFLICT_REROUTES; i++) {
      const conflict =
        findStyleConflict(
          nodeOnlyGrid,
          cellStyles,
          edge.path,
          edge.style,
          // Fan-out siblings share the stem out of one port; port-offsets.ts
          // (`staggerFanOuts`) gives each line style a stem of its own.
          (cell) => sharesFanOutStem(cellOwners, edge, cell),
        ) ??
        // A lane already keeps off other edges' runs (`runTaken`); the stem
        // it shares with a chain partner is split by port-offsets.ts.
        (edge.parallelLane?.index ||
        edge.faceLane ||
        edge.hintedLane ||
        onCrowdedFace(graph, edge)
          ? null
          : findUnrelatedOverlap(
              nodeOnlyGrid,
              cellOwners,
              edge.path,
              edge,
              (owner) =>
                owner.clusterSource !== undefined &&
                graph.clusterExitPlans
                  ?.get(owner.clusterSource)
                  ?.edges.has(owner) === true,
            ))
      if (!conflict) return
      graph.grid.add(conflict.x, conflict.y)
      temporarilyBlocked.push(conflict)
      const {
        path,
        startDir,
        endDir,
        labelLine,
        hintedLane,
        hintedFaces,
        gutterBack,
        clusterFan,
      } = edge
      determinePath(graph, edge)
      // With the conflict cell blocked, no clear route may remain, and
      // determinePath then falls back to a straight line that ignores
      // occupancy (#1411: A --> D drawn through B). A line that overlaps
      // another edge is better than one through a node: keep the old path.
      // A lane search that ran out of offsets returns a placeholder path
      // hundreds of rows long, and every earlier detour was only a
      // half-blocked fallback (a spike that draws a dangling stub, #2030):
      // restore the route the edge had before any reroute.
      if (laneSearchExhausted(edge)) {
        Object.assign(edge, entry)
        return
      }
      if (
        !interiorCellsClearOfNodes(
          graph,
          pathCells(edge.path),
          // A self-loop's detour must never cut through its own node's
          // block (#2028): the own-node exemption would allow it. Nor a
          // hinted route's, in any direction and whatever its ends (#3344,
          // #3345): its fallback is an L along the end node's own border
          // into the corner (#3317), where the old route's shared port cell
          // is drawn as a port per edge (port-offsets.ts), as mermaid@12.3.0
          // ends each edge on its own point of the face.
          edge.from === edge.to || edge.hintedFaces ? [] : [edge.from, edge.to],
          nodeOnlyGrid,
        )
      ) {
        Object.assign(edge, {
          path,
          startDir,
          endDir,
          labelLine,
          hintedLane,
          hintedFaces,
          gutterBack,
          clusterFan,
        })
        return
      }
    }
  } finally {
    graph.preferStraightRoutes = false
    for (const cell of temporarilyBlocked) graph.grid.delete(cell.x, cell.y)
  }
}

// ============================================================================
// Subgraph helpers
// ============================================================================

function isNodeInAnySubgraph(graph: AsciiGraph, node: AsciiNode): boolean {
  return graph.subgraphs.some((sg) => sg.nodes.includes(node))
}

/**
 * Get the innermost subgraph that directly contains this node.
 * Returns null if node is not in any subgraph.
 */
export function getNodeSubgraph(
  graph: AsciiGraph,
  node: AsciiNode,
): AsciiSubgraph | null {
  // Find the innermost (most deeply nested) subgraph containing the node
  let innermost: AsciiSubgraph | null = null
  for (const sg of graph.subgraphs) {
    if (sg.nodes.includes(node)) {
      // Check if this subgraph is deeper (more nested) than current innermost
      if (!innermost || isAncestorOrSelf(innermost, sg)) {
        innermost = sg
      }
    }
  }
  return innermost
}

/** Check if `candidate` is the same as or an ancestor of `target`. */
function isAncestorOrSelf(
  candidate: AsciiSubgraph,
  target: AsciiSubgraph,
): boolean {
  let current: AsciiSubgraph | null = target
  while (current !== null) {
    if (current === candidate) return true
    current = current.parent
  }
  return false
}

/**
 * Get the outermost (top-level, unnested) subgraph ancestor for a node.
 * Returns null if the node isn't in any subgraph.
 *
 * Used to group nodes for bounding-box-disjointness purposes: sibling
 * subgraphs nested under different top-level subgraphs are unrelated and
 * must never be allowed to overlap (#90), while a subgraph's own nested
 * children are already folded into its box via calculateSubgraphBoundingBox.
 */
function getTopLevelSubgraph(
  graph: AsciiGraph,
  node: AsciiNode,
): AsciiSubgraph | null {
  const sg = getNodeSubgraph(graph, node)
  if (!sg) return null
  let top = sg
  while (top.parent) top = top.parent
  return top
}

/** Recursively collect every node belonging to a subgraph, including nodes in nested subgraphs. */
function collectSubgraphMembers(sg: AsciiSubgraph): AsciiNode[] {
  const members = [...sg.nodes]
  for (const child of sg.children) {
    members.push(...collectSubgraphMembers(child))
  }
  return members
}

/** Whether `to` is reachable from `from` by following outgoing edges (BFS). */
function isReachableViaEdges(
  graph: AsciiGraph,
  from: AsciiNode,
  to: AsciiNode,
): boolean {
  if (from === to) return true
  const visited = new Set<AsciiNode>([from])
  const queue: AsciiNode[] = [from]
  while (queue.length > 0) {
    const current = queue.shift()!
    for (const child of getChildren(graph, current)) {
      if (child === to) return true
      if (!visited.has(child)) {
        visited.add(child)
        queue.push(child)
      }
    }
  }
  return false
}

/**
 * Get the effective direction for a node's layout.
 * Returns the subgraph's direction override if the node is in a subgraph with one,
 * otherwise returns the graph-level direction.
 */
export function getEffectiveDirection(
  graph: AsciiGraph,
  node: AsciiNode,
): 'LR' | 'TD' {
  const sg = getNodeSubgraph(graph, node)
  if (sg?.direction) {
    return sg.direction
  }
  return graph.config.graphDirection
}

/** An edge into `node` leaves a `titleBelow` frame that does not hold `node`. */
function entersFromTitleBelowFrame(
  graph: AsciiGraph,
  node: AsciiNode,
): boolean {
  return graph.edges.some(
    (e) =>
      e.to === node &&
      subgraphChain(graph, e.from).some(
        (sg) => sg.titleBelow && !sg.nodes.includes(node),
      ),
  )
}

/**
 * Check if a node has an incoming edge from outside its subgraph
 * AND is the topmost such node in its subgraph.
 * Used to add extra vertical padding for subgraph borders.
 */
function hasIncomingEdgeFromOutsideSubgraph(
  graph: AsciiGraph,
  node: AsciiNode,
): boolean {
  const nodeSg = getNodeSubgraph(graph, node)
  if (!nodeSg) return false

  let hasExternalEdge = false
  for (const edge of graph.edges) {
    if (edge.to === node) {
      const sourceSg = getNodeSubgraph(graph, edge.from)
      if (sourceSg !== nodeSg) {
        hasExternalEdge = true
        break
      }
    }
  }

  if (!hasExternalEdge) return false

  // Only return true for the topmost node with an external incoming edge
  const nodeY = requireGridCoord(node).y
  for (const otherNode of nodeSg.nodes) {
    if (otherNode === node || !otherNode.gridCoord) continue
    let otherHasExternal = false
    for (const edge of graph.edges) {
      if (edge.to === otherNode) {
        const sourceSg = getNodeSubgraph(graph, edge.from)
        if (sourceSg !== nodeSg) {
          otherHasExternal = true
          break
        }
      }
    }
    if (otherHasExternal && otherNode.gridCoord.y < nodeY) {
      return false
    }
  }

  return true
}

// ============================================================================
// Subgraph bounding boxes
// ============================================================================

function calculateSubgraphBoundingBox(
  graph: AsciiGraph,
  sg: AsciiSubgraph,
): void {
  if (sg.nodes.length === 0) return

  let minX = 1_000_000
  let minY = 1_000_000
  let maxX = -1_000_000
  let maxY = -1_000_000

  // Include children's bounding boxes
  for (const child of sg.children) {
    calculateSubgraphBoundingBox(graph, child)
    if (child.nodes.length > 0) {
      minX = Math.min(minX, child.minX)
      minY = Math.min(minY, child.minY)
      maxX = Math.max(maxX, child.maxX)
      maxY = Math.max(maxY, child.maxY)
    }
  }

  // Include node positions
  for (const node of sg.nodes) {
    if (!node.drawingCoord || !node.drawing) continue
    const nodeMinX = node.drawingCoord.x
    const nodeMinY = node.drawingCoord.y
    const nodeMaxX = nodeMinX + node.drawing.length - 1
    const nodeMaxY = nodeMinY + node.drawing[0]!.length - 1
    minX = Math.min(minX, nodeMinX)
    minY = Math.min(minY, nodeMinY)
    maxX = Math.max(maxX, nodeMaxX)
    maxY = Math.max(maxY, nodeMaxY)
  }

  // An edge between two of this frame's own nodes stays inside it: a loop
  // lane in the gap past the outermost node would otherwise sit on or beyond
  // the wall (#1399).
  const members = new Set(sg.nodes)
  for (const edge of graph.edges) {
    if (!members.has(edge.from) || !members.has(edge.to)) continue
    for (const p of edge.path) {
      const d = gridToDrawingCoord(graph, p)
      minX = Math.min(minX, d.x)
      maxX = Math.max(maxX, d.x)
    }
    // #3068: an unhinted loop's run below its node (LR) or past it must stay
    // inside the wall too, not share its row.
    if (edge.from === edge.to) {
      for (const p of edge.path) {
        const d = gridToDrawingCoord(graph, p)
        maxY = Math.max(maxY, d.y)
      }
    }
    // #2913: a hook beside a node (left, in TD) or over it (top, in LR) lies in
    // its gutter, which is a margin cell when the node is first: the frame
    // reaches past the outer leg, and past a label centred on it
    // (port-offsets.ts places the legs).
    if (edge.from !== edge.to || edge.path.length !== 4) continue
    const left = dirEquals(edge.startDir, Left)
    if (!left && !dirEquals(edge.startDir, Up)) continue
    const at = edge.path[1]!
    const size = (left ? graph.columnWidth : graph.rowHeight).get(
      left ? at.x : at.y,
    )!
    const here = gridToDrawingCoord(graph, at)
    const nest = edge.loopNest
    const leg =
      (left ? here.x : here.y) +
      (nest
        ? size -
          nestInset(graph, edge.from) -
          nestStride(graph, edge.from) * (nest.count - 1) -
          Math.floor(size / 2)
        : 0)
    if (left) {
      minX = Math.min(
        minX,
        leg - Math.floor(widestLoopLabel(graph, edge.from) / 2),
      )
    } else minY = Math.min(minY, leg)
  }

  const subgraphPadding = 2
  const subgraphLabelSpace = 2
  sg.minX = minX - subgraphPadding
  sg.minY = minY - subgraphPadding - (sg.titleBelow ? 0 : subgraphLabelSpace)
  sg.maxX = maxX + subgraphPadding
  sg.maxY = maxY + subgraphPadding + (sg.titleBelow ? subgraphLabelSpace : 0)

  // Widen the box, if necessary, so the subgraph's own cluster label fits
  // without truncation. `drawSubgraphLabel` (draw-subgraphs.ts) writes the
  // label into the interior columns `1..width-1` (width = maxX - minX), so
  // the box needs `width >= labelWidth + 1` to avoid clipping the label
  // against its own right border. Widening symmetrically (splitting any
  // extra columns across both sides) keeps the child nodes visually
  // centered inside the enlarged box rather than skewing it to one side.
  const labelWidth = Math.max(
    0,
    ...splitLines(sg.name).map((line) => displayWidth(line)),
  )
  const currentWidth = sg.maxX - sg.minX
  const requiredWidth = labelWidth + 1
  if (requiredWidth > currentWidth) {
    const extra = requiredWidth - currentWidth
    const extraLeft = Math.floor(extra / 2)
    const extraRight = extra - extraLeft
    sg.minX -= extraLeft
    sg.maxX += extraRight
  }

  // Extra room asked for by `widenFramesForTitleStrokes` (#1222).
  const room = sg.titleRoom ?? 0
  // Added on the right only: the title then sits to the right of an edge
  // entering at the node column, so the edge and the title both stay whole
  // (#1248). Splitting the room across both sides would move the frame wall
  // away from the edge by the same amount the title needs to clear it.
  if (room > 0) sg.maxX += room
}

/** Ensure non-overlapping root subgraphs have minimum spacing. */
function ensureSubgraphSpacing(graph: AsciiGraph): void {
  const minSpacing = 1
  const rootSubgraphs = graph.subgraphs.filter(
    (sg) => sg.parent === null && sg.nodes.length > 0,
  )

  for (let i = 0; i < rootSubgraphs.length; i++) {
    for (let j = i + 1; j < rootSubgraphs.length; j++) {
      const sg1 = rootSubgraphs[i]!
      const sg2 = rootSubgraphs[j]!

      // Horizontal overlap → adjust vertical
      if (sg1.minX < sg2.maxX && sg1.maxX > sg2.minX) {
        if (sg1.maxY >= sg2.minY - minSpacing && sg1.minY < sg2.minY) {
          sg2.minY = sg1.maxY + minSpacing + 1
        } else if (sg2.maxY >= sg1.minY - minSpacing && sg2.minY < sg1.minY) {
          sg1.minY = sg2.maxY + minSpacing + 1
        }
      }
      // Vertical overlap → adjust horizontal
      if (sg1.minY < sg2.maxY && sg1.maxY > sg2.minY) {
        if (sg1.maxX >= sg2.minX - minSpacing && sg1.minX < sg2.minX) {
          sg2.minX = sg1.maxX + minSpacing + 1
        } else if (sg2.maxX >= sg1.minX - minSpacing && sg2.minX < sg1.minX) {
          sg1.minX = sg2.maxX + minSpacing + 1
        }
      }
    }
  }
}

/** Columns a frame needs (`maxX - minX`) so its longest title line fits. */
function titleRequiredWidth(sg: AsciiSubgraph): number {
  return (
    Math.max(0, ...splitLines(sg.name).map((line) => displayWidth(line))) + 1
  )
}

/** Grid box spanned by all of a subgraph's members, nested ones included. */
function memberGridBox(
  sg: AsciiSubgraph,
): { minX: number; minY: number; maxX: number; maxY: number } | null {
  let box: { minX: number; minY: number; maxX: number; maxY: number } | null =
    null
  for (const m of collectSubgraphMembers(sg)) {
    const gc = m.gridCoord
    if (!gc) continue
    box = box
      ? {
          minX: Math.min(box.minX, gc.x),
          minY: Math.min(box.minY, gc.y),
          maxX: Math.max(box.maxX, gc.x + 2),
          maxY: Math.max(box.maxY, gc.y + 2),
        }
      : { minX: gc.x, minY: gc.y, maxX: gc.x + 2, maxY: gc.y + 2 }
  }
  return box
}

/**
 * Widen the grid gap between two side-by-side frames that a wide title made
 * touch (#1254, #1248). A frame grows past its nodes to fit its title (or the
 * room `widenFramesForTitleStrokes` gives it), into the gap beside it.
 *
 * - Root frames: `ensureSubgraphSpacing` separates touching ones by moving the
 *   right one's left wall, which narrows it; when its title needed that width
 *   the title is clipped ("Layer Two" -> "Layer T"). Widening the gap keeps
 *   both frames at their natural width instead. Frames whose title still fits
 *   after being pushed are left to `ensureSubgraphSpacing` as before.
 * - Nested sibling frames: nothing separates them, so they overlapped and
 *   their walls and nodes tangled. They get the same gap widening, always.
 *
 * Returns whether any column changed; drawing coordinates and boxes are
 * recomputed here.
 */
export function widenGapsForFrameTitles(graph: AsciiGraph): boolean {
  const framed = graph.subgraphs.filter((sg) => sg.nodes.length > 0)
  const related = (a: AsciiSubgraph, b: AsciiSubgraph): boolean =>
    isAncestorOrSelf(a, b) || isAncestorOrSelf(b, a)
  let changed = false
  for (let pass = 0; pass < 64; pass++) {
    // Raw boxes, before `ensureSubgraphSpacing` moves any wall.
    for (const sg of graph.subgraphs) calculateSubgraphBoundingBox(graph, sg)
    let widened = false
    for (const a of framed) {
      for (const b of framed) {
        if (related(a, b) || !(a.minX < b.minX)) continue
        if (!(a.minY < b.maxY && a.maxY > b.minY)) continue
        const deficit = a.maxX + 2 - b.minX
        if (deficit <= 0) continue
        const bothRoot = a.parent === null && b.parent === null
        // The pushed wall must also stay clear of b's own nodes: a wall pushed
        // onto a node's left edge draws a junction over its box corner (#1288).
        const pushedWall = a.maxX + 2
        const nodesClearWall = collectSubgraphMembers(b).every(
          (m) => !m.drawingCoord || m.drawingCoord.x > pushedWall,
        )
        if (
          bothRoot &&
          nodesClearWall &&
          b.maxX - pushedWall >= titleRequiredWidth(b)
        )
          continue
        const boxA = memberGridBox(a)
        const boxB = memberGridBox(b)
        if (!boxA || !boxB || boxA.maxX + 1 >= boxB.minX) continue
        const col = boxA.maxX + 1
        graph.columnWidth.set(col, (graph.columnWidth.get(col) ?? 0) + deficit)
        for (const node of graph.nodes) {
          node.drawingCoord = nodeDrawingCoord(graph, node)
        }
        widened = true
        changed = true
        break
      }
      if (widened) break
    }
    if (!widened) break
  }
  calculateSubgraphBoundingBoxes(graph)
  return changed
}

/**
 * Widen the gap column an edge label sits in until the label text clears every
 * frame wall. The frames take their padding and wall out of the gap between
 * two nodes' columns, so a label sized for the bare gap (`increaseGridSizeForPath`)
 * is drawn over the wall of a frame the edge crosses, erasing it. LR only. Returns
 * whether any column changed; boxes are recomputed here.
 */
function widenGapsForCrossingLabels(graph: AsciiGraph): boolean {
  const framed = graph.subgraphs.filter((sg) => sg.nodes.length > 0)
  // LR only: there the walls cross the flow axis a label is laid along.
  if (framed.length === 0 || graph.config.graphDirection !== 'LR') return false
  let changed = false
  for (let pass = 0; pass < 64; pass++) {
    let widened = false
    for (const edge of graph.edges) {
      if (edge.text === '') continue
      for (const { x, y, text } of edgeLabelPlacement(graph, edge) ?? []) {
        const end = x + displayWidth(text) - 1
        const hit = framed.some(
          (sg) =>
            y >= sg.minY &&
            y <= sg.maxY &&
            [sg.minX, sg.maxX].some((wall) => wall >= x && wall <= end),
        )
        // #3304: a label in the gap between two frames, touching the wall of
        // one, has no stroke cell on that side; mermaid@12.3.0 shows the line
        // on both sides of it (`stores` between two namespaces). A label
        // beside a single wall is left alone: only the gap between two facing
        // walls is sized for the label alone.
        const onRow = framed.filter((sg) => y >= sg.minY && y <= sg.maxY)
        const left = Math.max(
          -1,
          ...onRow.map((sg) => sg.maxX).filter((w) => w < x),
        )
        const right = Math.min(
          Infinity,
          ...onRow.map((sg) => sg.minX).filter((w) => w > end),
        )
        const walled =
          left >= 0 &&
          right !== Infinity &&
          (left === x - 1 || right === end + 1) &&
          !onRow.some((sg) => sg.minX > left && sg.maxX < right)
        if (!hit && !walled) continue
        const mid = x + (end - x) / 2
        let best: GridCoord | null = null
        // A walled label widens the gap itself: a node's own column would
        // grow the node, and its edges would start off its border.
        const cells = hit
          ? edge.path
          : pathCells(edge.path).filter(
              (c) => !isNodeOccupiedColumn(graph, c.x),
            )
        for (const c of cells) {
          if (
            !best ||
            Math.abs(gridToDrawingCoord(graph, c).x - mid) <
              Math.abs(gridToDrawingCoord(graph, best).x - mid)
          )
            best = c
        }
        if (!best) continue
        graph.columnWidth.set(best.x, (graph.columnWidth.get(best.x) ?? 0) + 1)
        for (const node of graph.nodes) {
          node.drawingCoord = nodeDrawingCoord(graph, node)
        }
        calculateSubgraphBoundingBoxes(graph)
        widened = changed = true
        break
      }
      if (widened) break
    }
    if (!widened) break
  }
  return changed
}

/**
 * Widen a gap to the size `planJogRows` asked for, so each of its jogs has a
 * bend row of its own with a clear row between them (#2888). Only grows a gap.
 */
function widenGapsForJogRows(graph: AsciiGraph): void {
  if (!graph.edgeHints) return
  const lr = graph.config.graphDirection === 'LR'
  const sizes = withPortShifts(graph, () => jogGapSizes(graph))
  const table = lr ? graph.columnWidth : graph.rowHeight
  let changed = false
  for (const [line, size] of sizes) {
    if ((table.get(line) ?? 0) >= size) continue
    table.set(line, size)
    changed = true
  }
  if (!changed) return
  for (const node of graph.nodes) {
    node.drawingCoord = nodeDrawingCoord(graph, node)
  }
  calculateSubgraphBoundingBoxes(graph)
}

/**
 * Widen the gap an LR edge's label was moved out of (off its own run, to a row
 * beside it) one cell at a time until the label fits on the run, as mermaid
 * draws it. A label that fits but touches a stroke or the arrowhead gets at
 * most `MAX_TIGHT_WIDENING` more cells. Capped: past the cap the label stays
 * where it is, which is still legible.
 */
const MAX_OFF_RUN_WIDENING = 6
const MAX_TIGHT_WIDENING = 4
function widenGapsForOffRunLabels(graph: AsciiGraph): void {
  const offN = new Map<AsciiEdge, number>()
  const tightN = new Map<AsciiEdge, number>()
  // The gap column of an edge's run: the one cell of its label line no node
  // block (3x3 grid cells) covers. A run over several free cells (a back edge
  // under the nodes, a run through a frame wall) has no one gap to widen.
  const runColumn = (edge: AsciiEdge): number | undefined => {
    const [a, b] = edge.labelLine
    const free: number[] = []
    for (let x = Math.min(a!.x, b!.x); x <= Math.max(a!.x, b!.x); x++) {
      const inNode = graph.nodes.some((n) => {
        const c = requireGridCoord(n)
        return x >= c.x && x <= c.x + 2 && a!.y >= c.y && a!.y <= c.y + 2
      })
      if (!inNode) free.push(x)
    }
    return free.length === 1 ? free[0] : undefined
  }
  for (let pass = 0; pass < 64; pass++) {
    // One scan per pass inside `withPortShifts`, so each label is resolved
    // once per layout state; widening happens after it, never inside it.
    const todo = withPortShifts(graph, () =>
      graph.edges.flatMap((e) => {
        const fit = labelFit(graph, e)
        if (fit === 'off' && (offN.get(e) ?? 0) < MAX_OFF_RUN_WIDENING)
          return [[e, offN] as const]
        // #3255: a twin edge on the same stroke needs room for its label too.
        if (
          fit === 'tight' &&
          (tightN.get(e) ?? 0) < MAX_TIGHT_WIDENING + twinLabelWidth(graph, e)
        )
          return [[e, tightN] as const]
        return []
      }),
    )
    if (todo.length === 0) return
    const columns = new Set<number>()
    for (const [e, count] of todo) {
      const run = runColumn(e)
      count.set(e, run === undefined ? 99 : (count.get(e) ?? 0) + 1)
      if (run !== undefined) columns.add(run)
    }
    for (const c of columns) {
      graph.columnWidth.set(c, (graph.columnWidth.get(c) ?? 0) + 1)
    }
    for (const node of graph.nodes) {
      node.drawingCoord = nodeDrawingCoord(graph, node)
    }
    calculateSubgraphBoundingBoxes(graph)
  }
}

export function calculateSubgraphBoundingBoxes(graph: AsciiGraph): void {
  for (const sg of graph.subgraphs) {
    calculateSubgraphBoundingBox(graph, sg)
  }
  ensureSubgraphSpacing(graph)
}

/**
 * Offset all drawing coordinates so subgraph borders don't go negative.
 * If any subgraph has negative min coordinates, shift everything positive.
 */
export function offsetDrawingForSubgraphs(graph: AsciiGraph): void {
  let minX = 0
  let minY = 0
  for (const sg of graph.subgraphs) {
    minX = Math.min(minX, sg.minX)
    minY = Math.min(minY, sg.minY)
  }
  // #2554: a label centred on a stroke in the leftmost column reaches left of
  // the canvas (`e1` drawn as `1`); shift everything right to make room.
  for (const edge of graph.edges) {
    // A flow-face lane (assignFlowLanes) may run left of the leftmost node.
    for (const pt of flowLanePolyline(graph, edge) ?? []) {
      minX = Math.min(minX, pt.x)
    }
    // #3364: a hook's legs may run out past the leftmost or top node.
    if (edge.from === edge.to) {
      for (const pt of withPortShifts(graph, () =>
        pathToDrawing(graph, edge),
      )) {
        minX = Math.min(minX, pt.x)
        minY = Math.min(minY, pt.y)
      }
    }
    if (edge.text === '' || edge.path.length < 2) continue
    withPortShifts(graph, () => edgeLabelPlacement(graph, edge))?.forEach(
      ({ x }) => {
        minX = Math.min(minX, x)
      },
    )
  }

  const offsetX = -minX
  const offsetY = -minY
  if (offsetX === 0 && offsetY === 0) return

  graph.offsetX = offsetX
  graph.offsetY = offsetY

  for (const sg of graph.subgraphs) {
    sg.minX += offsetX
    sg.minY += offsetY
    sg.maxX += offsetX
    sg.maxY += offsetY
  }

  for (const node of graph.nodes) {
    if (node.drawingCoord) {
      node.drawingCoord.x += offsetX
      node.drawingCoord.y += offsetY
    }
  }
}

/**
 * Group root nodes by which downstream target they feed into, preserving a
 * stable order: groups appear in the order their shared target was first
 * seen among `roots`, and a root with no children (or whose target no other
 * root shares) keeps its original relative position.
 *
 * Fixes fan-in root placement: without this, `createMapping` places roots
 * sequentially in whatever order they were discovered, so e.g. `A1, B1, A2,
 * B2` (all roots, A1/A2 feeding A and B1/B2 feeding B) land interleaved on
 * the grid instead of grouped as `A1, A2, B1, B2` — causing the two fan-in
 * bundles' trunk edges to share a row and visually cross.
 */
function groupRootsByDownstreamTarget(
  graph: AsciiGraph,
  roots: AsciiNode[],
): AsciiNode[] {
  const primaryTargetKey = (node: AsciiNode): string | null => {
    const children = getChildren(graph, node)
    return children.length > 0 ? children[0]!.name : null
  }

  // For each root, find the index (within `roots`) of the first root that
  // shares its primary target — that's this root's sort anchor.
  const firstIndexForTarget = new Map<string, number>()
  const anchorIndex: number[] = roots.map((node, i) => {
    const key = primaryTargetKey(node)
    if (key === null) return i // No downstream target: anchor to self
    const existing = firstIndexForTarget.get(key)
    if (existing !== undefined) return existing
    firstIndexForTarget.set(key, i)
    return i
  })

  return roots
    .map((node, i) => ({ node, i }))
    .sort((a, b) => anchorIndex[a.i]! - anchorIndex[b.i]! || a.i - b.i)
    .map(({ node }) => node)
}

/**
 * A node whose every incoming path loops back through itself (e.g. `A -->
 * B --> C --> A`, or a lone self-loop `A --> A`) is, correctly, never a
 * "root" — every node in the cycle has a real incoming edge. But the grid
 * layout still needs at least one seed node per such component to place
 * anything at all; with zero roots feeding it, that component would never
 * get a gridCoord and later crash (setColumnWidth calls `requireGridCoord`).
 *
 * The old order-dependent detection accidentally provided this seed — the
 * first node the scan reached "looked like" a root simply because it
 * hadn't been visited as a target *yet* — which is the exact bug fixed
 * above. This restores just the useful part of that behavior for genuine
 * cycles: for each weakly-connected component not reachable from any real
 * root, seed it with its first-declared (graph.nodes order) node.
 */
function addPseudoRootsForUnreachableCycles(
  graph: AsciiGraph,
  roots: AsciiNode[],
): AsciiNode[] {
  const reachable = new Set<string>()
  const floodFrom = (start: AsciiNode): void => {
    const queue: AsciiNode[] = [start]
    while (queue.length > 0) {
      const n = queue.shift()!
      if (reachable.has(n.name)) continue
      reachable.add(n.name)
      for (const child of getChildren(graph, n)) queue.push(child)
    }
  }
  for (const root of roots) floodFrom(root)

  // #3277: seed from a cycle nothing else feeds, not from the first-declared
  // node. A node downstream of the cycle (`c --> dsgu` with `u <--> c`) is no
  // root: seeded first it took a row of its own, where mermaid@12.3.0 ranks it
  // after the cycle on the cycle's row.
  const parents = new Map<AsciiNode, AsciiNode[]>(
    graph.nodes.map((n) => [n, []]),
  )
  for (const e of graph.edges) parents.get(e.to)!.push(e.from)
  const closure = (
    start: AsciiNode,
    next: (n: AsciiNode) => readonly AsciiNode[],
  ): Set<AsciiNode> => {
    const seen = new Set<AsciiNode>([start])
    const queue = [start]
    for (let n = queue.pop(); n; n = queue.pop()) {
      for (const m of next(n)) if (!seen.has(m)) queue.push((seen.add(m), m))
    }
    return seen
  }
  const feedsItself = (node: AsciiNode): boolean => {
    const below = closure(node, (n) => getChildren(graph, n))
    return [...closure(node, (n) => parents.get(n)!)].every((a) => below.has(a))
  }
  const result = [...roots]
  // Ponytail: one ancestor/descendant flood per candidate, quadratic on a
  // graph made of many chained cycles; condense to SCCs once if that shows up.
  for (;;) {
    const pending = graph.nodes.filter((n) => !reachable.has(n.name))
    const seed = pending.find(feedsItself)
    if (!seed) break
    result.push(seed)
    floodFrom(seed)
  }
  return result
}

/**
 * Find the node whose grid block originates at `coord`, if any.
 *
 * Only meaningful before edge routing starts: every reserved grid cell at
 * that point belongs to a placed node's block (edges haven't claimed any
 * cells yet), and every block's origin sits on the 4-unit lattice that
 * `reserveSpotInGrid` allocates from — so matching by exact origin equality
 * is safe; there's no partial-overlap case to worry about yet.
 */
function findNodeAtGridOrigin(
  graph: AsciiGraph,
  coord: GridCoord,
): AsciiNode | undefined {
  return graph.nodes.find(
    (n) =>
      n.gridCoord !== null &&
      n.gridCoord.x === coord.x &&
      n.gridCoord.y === coord.y,
  )
}

/**
 * Find a free grid slot adjacent to `anchor` along `axis`, without walking
 * through a node that belongs to a *different* top-level subgraph than
 * `ownTopSg`.
 *
 * A deferred subgraph root (see the module doc above createMapping) anchors
 * next to an already-placed sibling and slides along the shared axis until
 * it finds free space. Sliding blindly — the naive approach, via
 * `reserveSpotInGrid`'s generic collision handling — can walk straight
 * through an unrelated sibling subgraph's node that already occupies the
 * next slot over, landing the deferred node on the *far* side of that
 * foreign node. That foreign node then sits between the anchor and the
 * deferred node, so it falls inside this subgraph's bounding box and its own
 * frame/title is dropped (#301).
 *
 * Tries `preferredSign` first (the direction the old blind slide always
 * used), then the opposite sign. In each direction, stops — without
 * accepting the enclosure — the moment it would have to step past a node
 * belonging to a different top-level subgraph, and only continues past
 * nodes belonging to the *same* one. Returns null if both directions are
 * immediately foreign-blocked, so the caller can fall back to the old
 * (occasionally imperfect but non-looping) blind-slide behavior.
 */
function findSubgraphAdjacentSlot(
  graph: AsciiGraph,
  anchor: GridCoord,
  ownTopSg: AsciiSubgraph,
  axis: 'x' | 'y',
  preferredSign: 1 | -1,
): GridCoord | null {
  const other: 'x' | 'y' = axis === 'x' ? 'y' : 'x'

  const tryDirection = (sign: 1 | -1): GridCoord | null => {
    let offset = 4
    for (;;) {
      const axisVal = anchor[axis] + sign * offset
      if (axisVal < 0) return null
      const candidate: GridCoord =
        axis === 'x'
          ? { x: axisVal, y: anchor[other] }
          : { x: anchor[other], y: axisVal }
      if (isBlockFree(graph.grid, candidate, NODE_BLOCK_SIZE)) return candidate
      const occupant = findNodeAtGridOrigin(graph, candidate)
      if (!occupant || getTopLevelSubgraph(graph, occupant) !== ownTopSg) {
        return null // A foreign subgraph (or unexpected gap) blocks this side
      }
      offset += 4
    }
  }

  return (
    tryDirection(preferredSign) ?? tryDirection((preferredSign * -1) as 1 | -1)
  )
}

/**
 * Place any deferred nodes waiting on `rootNode`'s top-level subgraph
 * immediately adjacent to it, before returning control to the root-
 * placement loop — so an unrelated subgraph's root can never claim the slot
 * a deferred sibling needs first (#301). Removes the subgraph's entry from
 * `deferredByTopSg` once handled (a subgraph's deferred nodes attach to
 * whichever of its roots is placed *first*, not every one), and records each
 * placed node in `resolvedDeferred` so the later fallback pass (for deferred
 * nodes whose anchor turns out to be a non-root, only available after the
 * reachable-children traversal) skips them.
 */
function placeDeferredSiblingsNextToRoot(
  graph: AsciiGraph,
  rootNode: AsciiNode,
  deferredByTopSg: Map<AsciiSubgraph, AsciiNode[]>,
  resolvedDeferred: Set<AsciiNode>,
): void {
  const topSg = getTopLevelSubgraph(graph, rootNode)
  if (!topSg) return
  const waiting = deferredByTopSg.get(topSg)
  if (!waiting) return
  deferredByTopSg.delete(topSg)

  const anchor = requireGridCoord(rootNode)
  const axis: 'x' | 'y' =
    getEffectiveDirection(graph, rootNode) === 'LR' ? 'y' : 'x'

  for (const deferred of waiting) {
    const nodeDir = getEffectiveDirection(graph, deferred)
    const slot = findSubgraphAdjacentSlot(graph, anchor, topSg, axis, 1)
    reserveSpotInGrid(
      graph,
      graph.nodes[deferred.index]!,
      slot ?? anchor,
      nodeDir,
    )
    resolvedDeferred.add(deferred)
  }
}

/**
 * Whether `node` can sit half a slot over its children without a labelled
 * edge running out of room. A straddled parent's near border lines up with
 * the neighbouring child's border, so an edge leaving that side reaches the
 * child's centre after only half the child's width; the label has to fit in
 * that run (plus a cell either side) or it lands on the box.
 */
function fitsStraddled(graph: AsciiGraph, node: AsciiNode): boolean {
  // LR box: its label rides a horizontal run (#2561); a diamond's, a trunk.
  if (graph.config.graphDirection === 'LR' && node.shape !== 'diamond')
    return true
  const pad = graph.config.boxBorderPadding
  for (const e of graph.edges) {
    if (e.from !== node || !e.text) continue
    // A flow-face fan-out edge (leavesFlowFace) carries its label on the drop
    // into the child, so the child's width does not limit it.
    if (
      graph.config.graphDirection === 'TD' &&
      !e.clusterSource &&
      !e.clusterTarget &&
      !getNodeSubgraph(graph, e.from) &&
      !getNodeSubgraph(graph, e.to) &&
      !graph.edges.some((o) => o.from === e.to && o.to === e.from)
    ) {
      continue
    }
    const childWidth = displayWidth(e.to.displayLabel) + 2 * pad + 2
    if (Math.floor(childWidth / 2) < displayWidth(e.text) + 2) return false
  }
  return true
}

/** Release `gc`'s 3x3 block in the occupancy grid. */
function freeNodeBlock(graph: AsciiGraph, gc: GridCoord): void {
  for (let dx = 0; dx < NODE_BLOCK_SIZE; dx++)
    for (let dy = 0; dy < NODE_BLOCK_SIZE; dy++)
      graph.grid.delete(gc.x + dx, gc.y + dy)
}

/**
 * Move `node` to `to` if that block is free, else leave it where it is.
 * Returns whether it moved.
 */
function relocateNode(
  graph: AsciiGraph,
  node: AsciiNode,
  to: GridCoord,
): boolean {
  const from = requireGridCoord(node)
  freeNodeBlock(graph, from)
  const dest = isBlockFree(graph.grid, to, NODE_BLOCK_SIZE) ? to : from
  placeBlock(graph.grid, dest, NODE_BLOCK_SIZE)
  node.gridCoord = dest
  return dest === to
}

/**
 * Shift every node strictly past `after` on the cross axis (x for TD, y for
 * LR) by `by` grid units.
 */
function shiftCrossAxis(
  graph: AsciiGraph,
  lr: boolean,
  after: number,
  by: number,
): void {
  const moved = graph.nodes.filter(
    (n) => n.gridCoord !== null && (lr ? n.gridCoord.y : n.gridCoord.x) > after,
  )
  for (const n of moved) freeNodeBlock(graph, requireGridCoord(n))
  for (const n of moved) {
    const gc = requireGridCoord(n)
    n.gridCoord = lr ? { x: gc.x, y: gc.y + by } : { x: gc.x + by, y: gc.y }
    placeBlock(graph.grid, n.gridCoord, NODE_BLOCK_SIZE)
  }
}

/**
 * A forward skip edge (`A --> C` over `B`, #2731, #2739) runs straight along
 * the column (row, in LR) of its ends and the nodes it skips step aside, as in
 * mermaid, whose layout gives the skip edge a slot of its own at that rank:
 * the skipped nodes take the slot after it (right in TD, below in LR) when
 * the skip edge is declared before the edge into them, the slot before it
 * otherwise. A slot is opened for them by moving the nodes past it over.
 * Only ends and skipped nodes outside every subgraph move, and only graphs
 * with no self-loop (the routes around those are tuned to the nodes staying
 * put, see `centerParentsOverChildren`). A back edge or another edge of the
 * skipped node does not stop it: mermaid steps aside the same way (#3256).
 */
/**
 * Grid units the skipped node steps aside by: two of a node's three, the
 * most the grid allows without a whole slot (LR then narrows it to mermaid's
 * offset, see `tightenSidesteps`).
 */
const OFF = 2

function sidestepSkippedNodes(graph: AsciiGraph): void {
  if (graph.subgraphs.length > 0) return
  const lr = graph.config.graphDirection === 'LR'
  // Narrower gaps leave no room for a port and a lane each: keep the old layout.
  // ponytail: tune per direction if tighter gaps matter.
  if (graph.config.paddingX < 3 || (!lr && graph.config.paddingY < 2)) return
  const rank = (n: AsciiNode): number =>
    lr ? requireGridCoord(n).x : requireGridCoord(n).y
  const cross = (n: AsciiNode): number =>
    lr ? requireGridCoord(n).y : requireGridCoord(n).x
  if (
    graph.edges.some(
      (e) => e.clusterSource || e.clusterTarget || e.from === e.to,
    )
  ) {
    return
  }
  // Each pass moves one set of skipped nodes out of the column, so the count
  // of edges bounds the loop.
  for (let pass = 0; pass < graph.edges.length; pass++) {
    const skip = graph.edges.find((e) => {
      if (cross(e.from) !== cross(e.to) || rank(e.to) - rank(e.from) <= 4) {
        return false
      }
      const [n] = skipped(e)
      if (!n) return false
      // A back or same-rank edge must run from or to the skipped node, and not
      // touch an end of the skip edge: the other routes are tuned to the nodes
      // staying put (`centerParentsOverChildren`).
      return graph.edges.every(
        (o) =>
          rank(o.from) < rank(o.to) ||
          ((o.from === n || o.to === n) &&
            ![e.from, e.to].some((end) => o.from === end || o.to === end)),
      )
    })
    if (!skip) return
    const c = cross(skip.from)
    const moving = skipped(skip)
    const into = graph.edges.findIndex(
      (e) => e.from === skip.from && moving.includes(e.to),
    )
    const after = graph.edges.indexOf(skip) < into
    for (const e of graph.edges) {
      if (
        (e.from === skip.from || e.to === skip.to) &&
        (e === skip || moving.includes(e.from) || moving.includes(e.to))
      ) {
        e.ownPorts = true
      }
    }
    if (after) {
      shiftCrossAxis(graph, lr, c, OFF)
    } else {
      shiftCrossAxis(graph, lr, c - 1, OFF)
    }
    for (const n of moving) {
      ;(graph.sidesteps ??= []).push({ node: n, anchor: skip.from })
      relocateNode(
        graph,
        n,
        lr
          ? { x: rank(n), y: after ? c + OFF : c }
          : { x: after ? c + OFF : c, y: rank(n) },
      )
    }
  }

  /** Nodes in the column of `skip`'s ends, between them, on a path from one to the other. */
  function skipped(skip: AsciiEdge): AsciiNode[] {
    const found = graph.nodes.filter(
      (n) =>
        n !== skip.from &&
        n !== skip.to &&
        n.gridCoord !== null &&
        cross(n) === cross(skip.from) &&
        rank(n) > rank(skip.from) &&
        rank(n) < rank(skip.to) &&
        isReachableViaEdges(graph, skip.from, n) &&
        isReachableViaEdges(graph, n, skip.to),
    )
    // Only the plain triangle (`A --> N --> C` and `A --> C`, no labels, no
    // other edge between them): dense fan-ins keep their routes.
    // ponytail: longer skipped chains and labeled triangles keep the old layout.
    if (found.length !== 1) return []
    const n = found[0]!
    const tri = [
      skip,
      ...graph.edges.filter((e) => e.from === skip.from && e.to === n),
      ...graph.edges.filter((e) => e.from === n && e.to === skip.to),
    ]
    const ok =
      tri.length === 3 &&
      tri.every((e) => e.text.length === 0) &&
      // A reciprocal pair on the skipped node (a back edge and the edge it
      // answers) does not make it a dense fan (#3256).
      graph.edges.filter(
        (e) =>
          (e.to === n || e.from === n) &&
          !graph.edges.some((o) => o.from === e.to && o.to === e.from),
      ).length === 2 &&
      graph.edges.filter((e) => e.from === skip.from).length === 2 &&
      graph.edges.filter((e) => e.to === skip.to).length === 2
    return ok ? found : []
  }
}

/**
 * LR: mermaid offsets the skipped node by 0.46 node heights (checked against
 * mermaid 12.2.0 and 12.3.0 alike), but the grid only places it a whole slot
 * aside, 0.8 of a node. Once sizes are known, split the two rows that hold
 * the first block's box unevenly (same total): the box starts later in its
 * cell, so the offset shrinks to 2 of its 5 text rows while edge ports (cell
 * centres) stay on the box centre. Half a box is the smallest this reaches.
 * TD keeps the slot: mermaid bends the skip edge around the skipped node
 * there, and a smaller offset would leave the straight edge touching it.
 */
function tightenSidesteps(graph: AsciiGraph): void {
  if (graph.config.graphDirection !== 'LR' || graph.topMargin) return
  const sizes = graph.rowHeight
  /* v8 ignore next -- every row of a placed block has a size by now */
  const size = (i: number): number => sizes.get(i) ?? 0
  const row = (n: AsciiNode): number => requireGridCoord(n).y
  for (const { node, anchor } of graph.sidesteps ?? []) {
    const gap = row(node) - row(anchor)
    /* v8 ignore next -- defensive: a later sidestep moved this anchor */
    if (Math.abs(gap) !== OFF) continue
    // `lead` starts first, `trail` OFF rows on.
    const lead = gap < 0 ? node : anchor
    const trail = gap < 0 ? anchor : node
    const l = row(lead)
    const box = size(l) + size(l + 1)
    // Only these blocks (and the anchor's own row) may use the cells.
    const alone = graph.nodes.every((n) => {
      if (n === node || n.gridCoord === null || row(n) === row(anchor)) {
        return true
      }
      return row(n) + 2 < l || row(n) > l + OFF + 2
    })
    if (!alone) continue
    const want = Math.min(
      box - 1,
      Math.max(Math.ceil(box / 2), Math.round(0.46 * (box + 1))),
    )
    const first = 2 * (box - want + Math.floor(size(row(trail)) / 2))
    /* v8 ignore next -- defensive: needs a trail row taller than the box */
    if (first > box + 1) continue
    // The box starts `first / 2` rows into its cell: take them back from the
    // gap before it, or from the canvas top when it is the first cell.
    const lost = Math.floor(first / 2)
    /* v8 ignore next -- defensive: the gap above is always at least `lost` */
    if (l > 0 && size(l - 1) < lost) continue
    if (l > 0) sizes.set(l - 1, size(l - 1) - lost)
    else graph.offsetY -= lost
    sizes.set(l, first)
    sizes.set(l + 1, box - first)
  }
}

/**
 * Whether `node` is outside every subgraph, or the only member of each one it
 * is in. Moving it then moves the whole frame with it (frames are derived
 * from their members afterwards), so a cluster exit's stand-in member can be
 * centred over the exit targets (#1462). A cluster with other members would
 * be skewed.
 */
function onlyInLoneClusters(graph: AsciiGraph, node: AsciiNode): boolean {
  return graph.subgraphs.every(
    (sg) => !sg.nodes.includes(node) || sg.nodes.length === 1,
  )
}

/**
 * Whether every edge out of `node` is a cluster exit (`S --> X`) and there are
 * at least two, the shape `planClusterExits` engages on. A plain edge out of
 * the member (`a --> D`) leaves the frame sideways, so centring over its
 * targets only makes the route cross the wall. Parallel lanes (two exits to
 * one target, #1182) centre like any other exit (#1688).
 */
function leavesByClusterExits(graph: AsciiGraph, node: AsciiNode): boolean {
  const out = getEdgesFromNode(graph, node)
  return out.length >= 2 && out.every((e) => e.clusterSource !== undefined)
}

/**
 * LR decision (diamond) split two or more ways: every branch leaves the right
 * face, as mermaid's ports do (#2351, #2366). Plain boxes keep their top/bottom
 * faces (the upstream goldens in ascii.test.ts pin that). A straight middle
 * edge's label gets room beside the shared trunk in `applyLabelLine`.
 */
function markDecisionSplit(
  node: AsciiNode,
  lr: boolean,
  childCount: number,
): void {
  if (lr && childCount >= 2 && node.shape === 'diamond') {
    node.fanOutCentered = true
  }
}

/**
 * Move leaf `children` left so their midpoint `mid` lands on `target`, when
 * every moved block is free and stays on the grid. All or nothing.
 */
function slideChildrenOntoParent(
  graph: AsciiGraph,
  children: readonly AsciiNode[],
  target: number,
  mid: number,
  at: (rank: number, cross: number) => GridCoord,
  rankOf: (g: GridCoord) => number,
  crossOf: (g: GridCoord) => number,
): boolean {
  const by = mid - target
  if (children.some((c) => getChildren(graph, c).length > 0)) return false
  if (children.some((c) => crossOf(requireGridCoord(c)) - by < 0)) return false
  const old = children.map((c) => requireGridCoord(c))
  for (const g of old) freeNodeBlock(graph, g)
  const dest = old.map((g) => at(rankOf(g), crossOf(g) - by))
  const free = dest.every(
    (g, i) =>
      isBlockFree(graph.grid, g, NODE_BLOCK_SIZE) &&
      dest.every((h, j) => i === j || Math.abs(crossOf(g) - crossOf(h)) >= 4),
  )
  const final = free ? dest : old
  children.forEach((c, i) => {
    c.gridCoord = final[i]!
    placeBlock(graph.grid, final[i]!, NODE_BLOCK_SIZE)
  })
  return free
}

/**
 * Centre a node over its children, as dagre does, instead of leaving it above
 * the first one (a fan-out like `A --> B & C & D` otherwise hangs A over B and
 * leaves its other edges to leave sideways and come back down).
 *
 * TD and LR without subgraphs (RL is laid out as LR and mirrored afterwards;
 * in LR the "row" below is a column and "x" is y), and only for graphs where every edge
 * points to a later rank:
 * back edges and same-row edges route around the nodes they skip, and moving
 * nodes under them scrambles those routes. A node moves only when it is
 * outside every subgraph, or alone in each one and leaving only by cluster
 * exits (`onlyInLoneClusters`, `leavesByClusterExits`), its
 * children are outside every subgraph (a lone one may be inside a lone
 * cluster: frames of several are spaced apart after this pass, so a midpoint
 * over them would be wrong), the children are on the next row, and each has
 * no other parent. It only ever moves right, deepest rows first, so
 * a chain follows its moved child.
 *
 * With an odd number of children the midpoint is a node slot. With an even
 * number it falls on the padding column between the two middle children:
 *  - if every labelled edge to a child still fits (`fitsStraddled`), the node
 *    straddles that column and only the column widens;
 *  - otherwise one slot is opened by pushing the nodes right of the midpoint
 *    over, provided they all belong to this node's own subtree or fan-in
 *    (else the shift would drag unrelated branches wider, so it stays put).
 */
function centerParentsOverChildren(graph: AsciiGraph): void {
  const lr = graph.config.graphDirection === 'LR'
  // Ponytail: LR graphs with subgraphs keep the old layout; the cluster-exit
  // wall/lane routing is tuned to it. Extend once those routes are re-checked.
  if (lr && graph.subgraphs.length > 0) return
  // Rank axis (flow direction) and cross axis (where siblings spread).
  const rankOf = (g: GridCoord): number => (lr ? g.x : g.y)
  const crossOf = (g: GridCoord): number => (lr ? g.y : g.x)
  const at = (rank: number, cross: number): GridCoord =>
    lr ? { x: rank, y: cross } : { x: cross, y: rank }
  // Back edges and same-row edges route around the nodes they skip; moving
  // nodes under them scrambles those routes (State: Connection Lifecycle).
  // Only handle graphs where every edge points to a lower row.
  const flowsDown = graph.edges.every((e) => {
    const f = e.from.gridCoord
    const t = e.to.gridCoord
    if (f === null || t === null) return false
    if (rankOf(f) < rankOf(t)) return true
    // The reverse of a forward edge one rank down (`B --> D`, `D --> B`) into
    // a decision is the other half of a reciprocal pair, not a back edge that
    // skips nodes; mermaid centres the decision between its branches (#2492).
    return (
      e.to.shape === 'diamond' &&
      rankOf(f) === rankOf(t) + 4 &&
      graph.edges.some((o) => o.from === e.to && o.to === e.from && o !== e)
    )
  })
  if (!flowsDown) {
    // Nothing centres here, but a decision with a reciprocal pair (`B --> D`
    // and `D --> B`) still sends every branch out of its right face, so the
    // back edge can re-enter beside them (#2492). A self-loop already takes
    // the right face, and the extra lane only crowds it (`┼` on the trunk).
    for (const node of graph.nodes) {
      const reciprocal =
        !graph.edges.some((e) => e.from === node && e.to === node) &&
        graph.edges.some(
          (e) =>
            e.from === node &&
            e.to !== node &&
            graph.edges.some((r) => r.from === e.to && r.to === node),
        )
      if (reciprocal)
        markDecisionSplit(node, lr, new Set(getChildren(graph, node)).size)
    }
    return
  }
  // Deepest first so a moved child doesn't invalidate its parent's span.
  const order = graph.nodes
    .filter((n) => n.gridCoord !== null)
    .sort((a, b) => rankOf(requireGridCoord(b)) - rankOf(requireGridCoord(a)))
  for (const node of order) {
    const gc = requireGridCoord(node)
    if (
      isNodeInAnySubgraph(graph, node) &&
      !(onlyInLoneClusters(graph, node) && leavesByClusterExits(graph, node))
    ) {
      continue
    }
    // No self-loops here: `flowsDown` rejected them.
    // Parallel edges (`A --> B` twice) are one child: a duplicate would be
    // slid, freed and placed twice onto the same block (#2780).
    const children = [...new Set(getChildren(graph, node))]
    if (children.length < 1) continue
    let ok = true
    for (const c of children) {
      const cgc = c.gridCoord
      if (
        cgc === null ||
        rankOf(cgc) !== rankOf(gc) + 4 ||
        (isNodeInAnySubgraph(graph, c) &&
          !(children.length === 1 && onlyInLoneClusters(graph, c))) ||
        // Another parent, not a reciprocal partner returning from below.
        graph.edges.some(
          (e) =>
            e.to === c &&
            e.from !== node &&
            !(
              c.shape === 'diamond' &&
              e.from.gridCoord &&
              rankOf(e.from.gridCoord) > rankOf(cgc)
            ),
        )
      ) {
        ok = false
        break
      }
    }
    if (!ok) continue
    const xs = children.map((c) => crossOf(requireGridCoord(c)))
    // Node slots sit on a stride of 4, so the midpoint of the outermost
    // children is a slot only for an odd count.
    let mid = (Math.min(...xs) + Math.max(...xs)) / 2
    // A child centered over its own straddled children sits on an odd column,
    // so two such children can have a half-column midpoint. Grid coordinates
    // are integers (a fractional one hangs the pathfinder), so leave it be.
    if (!Number.isInteger(mid)) continue
    // Mermaid centres a fan-out's children under the parent; it does not drag
    // the parent (and its whole chain of ancestors) right to meet them. Slide
    // leaf children left onto the parent when their slots are free.
    if (
      mid > crossOf(gc) &&
      slideChildrenOntoParent(
        graph,
        children,
        crossOf(gc),
        mid,
        at,
        rankOf,
        crossOf,
      )
    ) {
      markDecisionSplit(node, lr, children.length)
      continue
    }
    if (mid % 4 !== 0) {
      // Defensive: placement puts a parent at or left of its children's midpoint.
      /* v8 ignore next */
      if (mid + 2 <= crossOf(gc)) continue
      if (fitsStraddled(graph, node)) {
        relocateNode(graph, node, at(rankOf(gc), mid))
        markDecisionSplit(node, lr, children.length)
        continue
      }
      const own = new Set<AsciiNode>([node])
      const queue = [...children]
      for (let n = queue.pop(); n; n = queue.pop()) {
        if (own.has(n)) continue
        own.add(n)
        queue.push(...getChildren(graph, n))
      }
      // Co-parents of the node itself (the other half of a fan-in such as
      // `A & B --> C`) move with it: widening the gap between them is what
      // keeps the node centered under both.
      for (const e of graph.edges) if (e.to === node) own.add(e.from)
      const foreign = graph.nodes.some(
        (n) =>
          n.gridCoord !== null && crossOf(n.gridCoord) > mid && !own.has(n),
      )
      if (foreign) continue
      shiftCrossAxis(graph, lr, mid, 4)
      mid += 2
    }
    if (mid > crossOf(gc)) relocateNode(graph, node, at(rankOf(gc), mid))
    markDecisionSplit(node, lr, children.length)
  }
  markLabeledFanIn(graph)
}

/**
 * Mermaid centres the row of targets a cluster links out to under the cluster
 * (#2738). The targets are placed from the cluster's members, so the cluster
 * sits at the left edge of a row that runs off to its right: slide the whole
 * cluster, and the free-standing chain feeding only it, right until its
 * centre meets the row's. TD only, and only when nothing else sits beside the
 * moved nodes or in the way.
 */
function centerClustersOverExits(graph: AsciiGraph): void {
  if (graph.config.graphDirection !== 'TD') return
  // Back and same-row edges route around the nodes they skip; moving nodes
  // scrambles those routes (see `centerParentsOverChildren`).
  const forward = graph.edges.every(
    (e) => requireGridCoord(e.from).y < requireGridCoord(e.to).y,
  )
  if (!forward) return
  for (const sg of graph.subgraphs) {
    if (sg.parent !== null) continue
    const members = collectSubgraphMembers(sg)
    // A lone member is centred by `centerParentsOverChildren` (#1462).
    if (members.length < 2 || members.some((m) => m.gridCoord === null))
      continue
    const targets = new Set<AsciiNode>()
    for (const e of graph.edges) {
      if (members.includes(e.from) && !members.includes(e.to)) targets.add(e.to)
    }
    if (targets.size < 2) continue
    const ty = [...targets].map((t) => t.gridCoord?.y)
    const my = Math.max(...members.map((m) => requireGridCoord(m).y))
    if (ty.some((y) => y === undefined || y !== ty[0] || y <= my)) continue
    if ([...targets].some((t) => isNodeInAnySubgraph(graph, t))) continue
    const tx = [...targets].map((t) => requireGridCoord(t).x)
    const mx = members.map((m) => requireGridCoord(m).x)
    // Only ever rightward: a cluster already right of the row stays put.
    const delta = Math.max(
      0,
      Math.floor(
        (Math.min(...tx) + Math.max(...tx)) / 2 -
          (Math.min(...mx) + Math.max(...mx)) / 2,
      ),
    )
    // The chain feeding only the cluster moves with it.
    const moving = new Set<AsciiNode>(members)
    for (let grew = true; grew;) {
      grew = false
      for (const n of graph.nodes) {
        const out = graph.edges.filter((e) => e.from === n && e.to !== n)
        if (
          !moving.has(n) &&
          !isNodeInAnySubgraph(graph, n) &&
          out.length > 0 &&
          out.every((e) => moving.has(e.to))
        ) {
          moving.add(n)
          grew = true
        }
      }
    }
    const minX = Math.min(...[...moving].map((n) => requireGridCoord(n).x))
    const top = Math.min(...[...moving].map((n) => requireGridCoord(n).y))
    // Nothing else may share the moved ranks to the right of the block.
    if (
      graph.nodes.some((n) => {
        const gc = n.gridCoord
        return (
          !moving.has(n) &&
          gc !== null &&
          gc.y >= top &&
          gc.y <= my &&
          gc.x >= minX
        )
      })
    )
      continue
    // Free by the check above: nothing else sits in these rows past `minX`.
    const old = [...moving].map((n) => requireGridCoord(n))
    for (const gc of old) freeNodeBlock(graph, gc)
    ;[...moving].forEach((n, i) => {
      n.gridCoord = { x: old[i]!.x + delta, y: old[i]!.y }
      placeBlock(graph.grid, n.gridCoord, NODE_BLOCK_SIZE)
    })
  }
}

/**
 * A node `fanInCenter` left alone because it fans out itself still takes
 * labelled edges from several parents: flag it so edge-routing gives each
 * edge its own side entry instead of one shared run that overprints the
 * labels (`X -->|one| A; Y -->|two| A; A --> B; A --> C`, #1364). Only reached
 * for TD graphs where every edge points down, which already rules out the
 * cycles `labeledFanInFits` guards; `hasLabeledFanIn` skips cluster edges.
 */
function markLabeledFanIn(graph: AsciiGraph): void {
  for (const node of graph.nodes) {
    if (node.fanInCentered) continue
    const into = graph.edges.filter((e) => e.to === node && e.from !== node)
    if (new Set(into.map((e) => e.from)).size < 2) continue
    if (!into.some((e) => e.text !== '')) continue
    node.fanInCentered = true
  }
}

/**
 * Place all currently-reachable, still-unplaced children of already-placed
 * nodes, level by level, mutating `highestPositionPerLevel` as it goes.
 * Multi-pass: iterates until no more progress can be made in a full pass
 * (handles non-topological node order, and simply leaves anything
 * unreachable from an already-placed node untouched).
 */
function placeReachableChildren(
  graph: AsciiGraph,
  highestPositionPerLevel: number[],
  minLevels: ReadonlyMap<AsciiNode, number>,
): void {
  // Set once a pass stalls with children still held back for a cluster
  // entry (see `clusterEntrySources`): their sources can't all be placed
  // first (a back-edge into the cluster), so they go in on what is known.
  let forceHeld = false
  const reservedSlot = new Set<AsciiNode>()
  const centered = new Set<AsciiNode>()
  let progressed = true
  while (progressed) {
    progressed = false
    let held = false

    // Visit already-placed nodes in cross-axis order (left-to-right for TD,
    // top-to-bottom for LR) rather than raw `graph.nodes` declaration
    // order. `highestPositionPerLevel[level]` hands out each level's next
    // free slot in visiting order, so a parent that's actually positioned
    // further along the cross axis must also be visited later — otherwise
    // its children claim an earlier (visually misaligned) slot than a
    // parent positioned before it, decoupling a child's column/row from its
    // own parent's. This matters once sibling placement order can diverge
    // from `graph.nodes` order — e.g. `compareBySiblingSubgraphOrder`
    // above, which places a later-declared sibling subgraph's root before
    // an earlier-declared one's (see issue #444).
    const crossAxisOf = (n: AsciiNode): number =>
      graph.config.graphDirection === 'LR'
        ? (n.gridCoord?.y ?? 0)
        : (n.gridCoord?.x ?? 0)
    const placedNodes = graph.nodes
      .filter((n) => n.gridCoord !== null)
      .sort((a, b) => crossAxisOf(a) - crossAxisOf(b))

    for (const node of placedNodes) {
      const gc = node.gridCoord
      if (gc === null) continue // Unreachable: `placedNodes` is pre-filtered

      // Sort children so siblings that land in different subgraphs get
      // mermaid.js's reversed-declaration-order sibling placement (see
      // compareBySiblingSubgraphOrder) instead of raw edge-declaration
      // order — the sort is stable, so pairs with no subgraph-order
      // preference (the common case) keep their original relative order.
      const children = [...getChildren(graph, node)].sort((x, y) =>
        compareBySiblingSubgraphOrder(graph, x, y),
      )
      for (const child of children) {
        if (child.gridCoord !== null) continue // Already placed

        // An edge addressed to a subgraph (`Y --> Sub`) must land the whole
        // cluster below its source, as real mermaid ranks the cluster as
        // one node. Hold the entry member until every such source is on the
        // grid, then place it past the deepest one.
        const entrySources = clusterEntrySources(graph, child)
        if (!forceHeld && entrySources.some((s) => s.gridCoord === null)) {
          held = true
          // Keep the slot the held child would have taken at this level, so
          // a sibling placed meanwhile stays in line with its own parent
          // and the held child's edge drops through the gap.
          if (!reservedSlot.has(child)) {
            reservedSlot.add(child)
            const level =
              graph.config.graphDirection === 'LR' ? gc.x + 4 : gc.y + 4
            highestPositionPerLevel[level] =
              (highestPositionPerLevel[level] ?? 0) + 4
          }
          continue
        }

        // Determine direction for this edge (parent -> child)
        // Use subgraph direction only if both are in the same subgraph with override
        const parentSg = getNodeSubgraph(graph, node)
        const childSg = getNodeSubgraph(graph, child)
        const edgeDir =
          parentSg && parentSg === childSg && parentSg.direction
            ? parentSg.direction
            : graph.config.graphDirection

        let childLevel = edgeDir === 'LR' ? gc.x + 4 : gc.y + 4
        if (edgeDir === graph.config.graphDirection) {
          // Longest-path layering: a child sits below its deepest forward
          // parent even when a shallower parent happens to place it first.
          /* v8 ignore next -- every node reachable here was ranked by the DFS */
          childLevel = Math.max(childLevel, minLevels.get(child) ?? 0)
          for (const source of entrySources) {
            const sgc = source.gridCoord
            if (!sgc) continue
            childLevel = Math.max(
              childLevel,
              edgeDir === 'LR' ? sgc.x + 4 : sgc.y + 4,
            )
          }
        }

        // Determine position based on direction context
        let highestPosition: number
        if (edgeDir !== graph.config.graphDirection) {
          // Cross-direction: use parent's perpendicular coordinate
          // This keeps children aligned with parent when direction changes
          highestPosition = edgeDir === 'LR' ? gc.y : gc.x
        } else {
          // Same direction: use level tracker, but a cluster's entry member
          // sits centered under (beside) its sources as mermaid.js draws the
          // cluster, not under the first one. Never earlier than the
          // tracker's next free slot, so it cannot land on a sibling already
          // placed at this level.
          const center = fanInCenter(graph, child, childLevel)
          highestPosition = Math.max(
            highestPositionPerLevel[childLevel] ?? 0,
            center ?? 0,
            // A child of a centered node stays under it, not back at the
            // level's left edge.
            // Likewise when longest-path layering has pushed siblings off
            // this level, leaving the slots left of the parent empty.
            clearSlotBelow(graph, gc, child, childLevel, edgeDir === 'LR'),
          )
          if (center !== undefined && highestPosition === center) {
            centered.add(child)
            child.fanInCentered = true
          }
        }

        const requested: GridCoord =
          edgeDir === 'LR'
            ? { x: childLevel, y: highestPosition }
            : { x: highestPosition, y: childLevel }
        reserveSpotInGrid(graph, graph.nodes[child.index]!, requested, edgeDir)

        // Only update level tracker for same-direction placements
        if (edgeDir === graph.config.graphDirection) {
          highestPositionPerLevel[childLevel] = highestPosition + 4
        }
        progressed = true
      }
    }
    if (!progressed && held && !forceHeld) {
      forceHeld = true
      progressed = true
    }
  }
}

/**
 * The cross-axis slot a child pushed `childLevel` away from its parent can
 * take: the parent's own slot, or the next one over while an unrelated node
 * already placed between them occupies it (so the edge is not forced to wrap around
 * that node, as `B --> D` does around `B --> C` when D ranks below C).
 */
function clearSlotBelow(
  graph: AsciiGraph,
  parent: GridCoord,
  child: AsciiNode,
  childLevel: number,
  lr: boolean,
): number {
  let slot = lr ? parent.y : parent.x
  const level = lr ? parent.x : parent.y
  const blocked = (): boolean =>
    graph.nodes.some((n) => {
      const c = n.gridCoord
      if (!c) return false
      const nl = lr ? c.x : c.y
      // A node that is itself a parent of the child is no obstacle: its
      // edge into the child runs alongside the longer one.
      return (
        (lr ? c.y : c.x) === slot &&
        nl > level &&
        nl < childLevel &&
        !getChildren(graph, n).includes(child)
      )
    })
  while (blocked()) slot += 4
  return slot
}

/**
 * The cross-axis slot that centers a cluster's entry member on the sources
 * already placed above it (left of it, for LR), or undefined when it is not a
 * cluster entry or fewer than two sources are. Back edges
 * (a parent at or past `childLevel`) say nothing about where the child sits
 * and are ignored. Parent slots are one node block wide, so the midpoint of
 * the outermost two is the centered block's origin.
 */
function fanInCenter(
  graph: AsciiGraph,
  child: AsciiNode,
  childLevel: number,
): number | undefined {
  const lr = graph.config.graphDirection === 'LR'
  const slots = new Set<number>()
  const parents = new Set<AsciiNode>()
  let entersCluster = false
  let labeled = false
  for (const edge of graph.edges) {
    if (edge.to !== child || edge.from === child) continue
    const gc = edge.from.gridCoord
    if (!gc || (lr ? gc.x : gc.y) >= childLevel) continue
    slots.add(lr ? gc.y : gc.x)
    parents.add(edge.from)
    if (edge.clusterTarget) entersCluster = true
    if (edge.text !== '') labeled = true
  }
  if (slots.size < 2) return undefined
  // A plain node with a labeled incoming edge centers only where each edge
  // can take a path of its own (see labeledFanInFits): unlabeled edges
  // bundle into one trunk, but labeled ones sharing the gap between the
  // parents would draw one label over the other.
  if (labeled && !entersCluster && !labeledFanInFits(graph, child)) {
    return undefined
  }
  // Nor when a parent also feeds another node. `A & B --> C & D`: the
  // siblings would all claim the same midpoint and the later ones slide off
  // it, leaving the set lopsided against its parents. `B --> C; B --> D;
  // C --> D`: D's edge from C would ride the corridor of B's edge to C and
  // read as one that never arrives. They keep their own parents' slots.
  if (
    !entersCluster &&
    graph.edges.some(
      (e) => e.from !== e.to && e.to !== child && parents.has(e.from),
    )
  ) {
    return undefined
  }
  // Nor when the child fans out itself: `centerParentsOverChildren` already
  // positions it between its own children, and the two would pull it apart.
  if (!entersCluster) {
    const kids = new Set<AsciiNode>()
    for (const e of graph.edges) {
      if (e.from === child && e.to !== child) kids.add(e.to)
    }
    if (kids.size > 1) return undefined
  }
  // Nor when the child has an edge back up to a node already placed at or
  // before its level (`E --> B` closing a loop): the loop routes around the
  // nodes it skips, and moving the child off its first parent's column
  // scrambles that route.
  if (!entersCluster) {
    const back = graph.edges.some((e) => {
      const gc = e.to.gridCoord
      return (
        e.from === child &&
        e.to !== child &&
        gc !== null &&
        (lr ? gc.x : gc.y) <= childLevel
      )
    })
    if (back) return undefined
  }
  const lo = Math.min(...slots)
  const hi = Math.max(...slots)
  return Math.floor((lo + hi) / 2)
}

/**
 * Whether a labeled fan-in into `child` is one the side-entry route
 * (edge-routing.ts) handles without losing a label (#1339). Chosen by
 * rendering thousands of random labeled graphs and counting labels that
 * vanish: the shapes below are where centering made that worse. A parent
 * with another outgoing edge is excluded for every fan-in by `fanInCenter`.
 *  - LR/RL fit too since #3258: each edge lands on a cell of the child's face
 *    of its own (`landFanIn`), so the edges no longer meet there.
 *  - A child on a cycle: a back edge's label widens the column the side
 *    entry ends in and detaches the arrowhead.
 */
function labeledFanInFits(graph: AsciiGraph, child: AsciiNode): boolean {
  return !reachesAnyParent(graph, child)
}

/** Whether following edges out of `node` leads back to a node that feeds it. */
function reachesAnyParent(graph: AsciiGraph, node: AsciiNode): boolean {
  const parents = new Set(
    graph.edges
      .filter((e) => e.to === node && e.from !== node)
      .map((e) => e.from),
  )
  const seen = new Set<AsciiNode>([node])
  const queue = [node]
  for (let n = queue.pop(); n; n = queue.pop()) {
    for (const e of graph.edges) {
      if (e.from !== n || seen.has(e.to)) continue
      if (parents.has(e.to)) return true
      seen.add(e.to)
      queue.push(e.to)
    }
  }
  return false
}

/**
 * The shallowest level (a multiple of 4, root = 0) each node may occupy under
 * longest-path layering, as dagre ranks it: a node sits below every parent
 * that reaches it over a forward edge. A forward DFS from `roots` classifies
 * back edges (an edge into a node still open on the stack, which closes a
 * cycle) and drops them, so `A --> B --> A` still ranks B one level below A.
 * Without this, `A --> B --> D` plus `A --> D` placed D beside B (its first
 * parent's level) and the `B --> D` edge ran sideways.
 */
function computeMinLevels(
  graph: AsciiGraph,
  roots: AsciiNode[],
): Map<AsciiNode, number> {
  const forward = new Map<AsciiNode, AsciiNode[]>()
  const state = new Map<AsciiNode, 'open' | 'done'>()
  let reversed = false
  const reaches = (from: AsciiNode, targets: AsciiNode[]): boolean => {
    const seen = new Set<AsciiNode>()
    const walk = (n: AsciiNode): boolean =>
      targets.includes(n) ||
      (!seen.has(n) &&
        (seen.add(n), (forward.get(n) ?? []).some((c) => walk(c))))
    return walk(from)
  }
  const dfs = (node: AsciiNode): void => {
    state.set(node, 'open')
    const out: AsciiNode[] = []
    // A subgraph feedback edge ranks as if it ran the other way (#2111).
    const rankChildren = graph.edges.flatMap((e) =>
      e.feedback
        ? e.to === node
          ? [e.from]
          : []
        : e.from === node
          ? [e.to]
          : [],
    )
    // A cluster is one block to mermaid: a node reached from inside it ranks
    // below the whole cluster, not just below the member that links to it
    // (#2738), so every member also feeds the cluster's outside targets.
    for (const sg of subgraphChain(graph, node)) {
      const members = collectSubgraphMembers(sg)
      for (const e of graph.edges) {
        if (
          !e.feedback &&
          members.includes(e.from) &&
          !members.includes(e.to)
        ) {
          // A target already ranked from outside that leads back into the
          // cluster closes a cycle through its boundary; DFS order decides
          // which side is the back edge, as in dagre (#3001).
          if (state.get(e.to) === 'done' && reaches(e.to, members)) {
            reversed = true
            const out = forward.get(e.to)!
            for (const m of members) if (!out.includes(m)) out.push(m)
            continue
          }
          rankChildren.push(e.to)
        }
      }
    }
    for (const child of rankChildren) {
      if (child === node || state.get(child) === 'open') continue
      out.push(child)
      if (!state.has(child)) dfs(child)
    }
    forward.set(node, out)
    state.set(node, 'done')
  }
  for (const root of roots) if (!state.has(root)) dfs(root)

  // Longest path from any root over the acyclic forward edges, in reverse
  // post-order so every parent is ranked before its children.
  const levels = new Map<AsciiNode, number>()
  const order = [...forward.keys()].reverse()
  for (const node of order) levels.set(node, 0)
  // Repeat until stable: a reversed cluster edge (#3001) is not in post-order.
  for (let changed = true, pass = 0; changed && pass <= order.length; pass++) {
    changed = false
    for (const node of order) {
      /* v8 ignore next -- every node in `order` was seeded to 0 above */
      const next = (levels.get(node) ?? 0) + 4
      /* v8 ignore next -- every forward node has an entry */
      for (const child of forward.get(node) ?? []) {
        if (next > (levels.get(child) ?? 0)) {
          levels.set(child, next)
          changed = true
        }
      }
    }
  }
  // A source with no parent sits just above its shallowest child, as the
  // network-simplex ranker tightens it, not at the root level (#3001).
  const hasParent = new Set([...forward.values()].flat())
  for (const [node, kids] of forward) {
    if (!reversed || hasParent.has(node) || kids.length === 0) continue
    levels.set(node, Math.min(...kids.map((k) => levels.get(k)!)) - 4)
  }
  return levels
}

/**
 * Sources of edges the author addressed to a subgraph id that the converter
 * redirected onto `node`, the cluster's entry member. Empty for every other
 * node, so graphs without subgraph-addressed targets are untouched. A source
 * inside the cluster is not one of them: an internal edge says nothing about
 * where the cluster sits, and counting it would push the entry member below
 * its own member (the same rule `buildClusterEntryRoute` applies).
 */
function clusterEntrySources(graph: AsciiGraph, node: AsciiNode): AsciiNode[] {
  const sources: AsciiNode[] = []
  for (const edge of graph.edges) {
    if (edge.to !== node || !edge.clusterTarget) continue
    if (edge.from === node || sources.includes(edge.from)) continue
    if (collectSubgraphMembers(edge.clusterTarget).includes(edge.from)) continue
    sources.push(edge.from)
  }
  return sources
}

/**
 * After `node` is moved off a frame (#1283), bring along a parent that only
 * feeds `node`: a free-standing root (no incoming edge, in no subgraph) is
 * moved to the same cross-axis slot, so `W --> Y` keeps dropping straight down
 * instead of wrapping around from W's side. A parent with any other role is
 * left where it is.
 */
function alignSoleParent(
  graph: AsciiGraph,
  node: AsciiNode,
  placed: GridCoord,
  lr: boolean,
): void {
  const parents = new Set(
    graph.edges
      .filter((e) => e.to === node && e.from !== node)
      .map((e) => e.from),
  )
  if (parents.size !== 1) return
  const [parent] = [...parents]
  const gc = parent!.gridCoord
  if (!gc || isNodeInAnySubgraph(graph, parent!)) return
  if (
    graph.edges.some(
      (e) => e.to === parent || (e.from === parent && e.to !== node),
    )
  ) {
    return
  }
  if (lr ? gc.y === placed.y : gc.x === placed.x) return
  for (let dx = 0; dx < NODE_BLOCK_SIZE; dx++) {
    for (let dy = 0; dy < NODE_BLOCK_SIZE; dy++) {
      graph.grid.delete(gc.x + dx, gc.y + dy)
    }
  }
  reserveSpotInGrid(
    graph,
    parent!,
    lr ? { x: gc.x, y: placed.y } : { x: placed.x, y: gc.y },
  )
}

/**
 * Move any node that is not a member of a subgraph out of that subgraph's
 * grid span (#1252). A frame is drawn around the grid box of its members, and
 * level-based placement can drop an unrelated node into a column the box
 * spans (`Y` in `W --> Y --> Sub`, which only has an edge *into* the
 * cluster, lands beside `A` because both sit one level below their roots),
 * so the frame swallowed it. The node is released and re-reserved just past
 * the box's far edge on the cross axis (right in TD, below in LR), sliding on
 * as `reserveSpotInGrid` always does if that slot is taken. Repeats until no
 * frame holds a non-member, since the new slot can fall inside another frame.
 */
function separateNonMembersFromFrames(graph: AsciiGraph): void {
  const lr = graph.config.graphDirection === 'LR'
  for (let pass = 0; pass < graph.nodes.length + 1; pass++) {
    let moved = false
    for (const sg of graph.subgraphs) {
      const members = collectSubgraphMembers(sg)
      const box = memberGridBox(sg)
      if (!box) continue
      for (const node of graph.nodes) {
        const gc = node.gridCoord
        if (!gc || members.includes(node)) continue
        if (
          gc.x + 2 < box.minX ||
          gc.x > box.maxX ||
          gc.y + 2 < box.minY ||
          gc.y > box.maxY
        ) {
          continue
        }
        for (let dx = 0; dx < NODE_BLOCK_SIZE; dx++) {
          for (let dy = 0; dy < NODE_BLOCK_SIZE; dy++) {
            graph.grid.delete(gc.x + dx, gc.y + dy)
          }
        }
        const placed = reserveSpotInGrid(
          graph,
          node,
          lr ? { x: gc.x, y: box.maxY + 2 } : { x: box.maxX + 2, y: gc.y },
        )
        alignSoleParent(graph, node, placed, lr)
        moved = true
      }
    }
    if (!moved) return
  }
}

// ELK is slow and createMapping reruns for the same parsed graph (top margin,
// face-lane passes), so ask the provider once per parsed graph.
const hintCache = new WeakMap<
  object,
  { provider: object; hints: AsciiLayoutHints | undefined }
>()

/** The registered provider's hints for this graph, or `undefined` (grid placement stays). */
function layoutHintsFor(graph: AsciiGraph): AsciiLayoutHints | undefined {
  if (graph.ownHints) return graph.ownHints
  const parsed = graph.parsed
  const provider = getAsciiLayout()
  if (!graph.useLayoutHints || !parsed || !provider?.graph) return undefined
  const hit = hintCache.get(parsed)
  if (hit?.provider === provider) return hit.hints
  const hints = provider.graph(parsed)
  hintCache.set(parsed, { provider, hints })
  return hints
}

/**
 * An edge addressed to a composite that holds concurrent regions (`[*] --> W`,
 * `W --> Z`) is redirected by the converter to a member picked from the parsed
 * graph alone, which can sit in any region. Pick it again from ELK's layers:
 * an entry stands on the member nearest the flow's start and an exit on the one
 * nearest its end, ties going to the member nearest the composite's centre, so
 * the line runs straight into or out of the frame (#3013).
 */
function nodesOf(sg: AsciiSubgraph): AsciiNode[] {
  return [...new Set([...sg.nodes, ...sg.children.flatMap(nodesOf)])]
}

function retargetRegionClusterEdges(
  graph: AsciiGraph,
  hints: AsciiLayoutHints,
): void {
  const pick = (
    sg: AsciiSubgraph,
    end: 'entry' | 'exit',
    current: AsciiNode,
  ): AsciiNode => {
    const members = nodesOf(sg)
    const inside = new Set(members)
    const open = members.filter(
      (m) =>
        hints.nodes.has(m.name) &&
        !graph.edges.some((e) =>
          end === 'entry'
            ? e.to === m && inside.has(e.from)
            : e.from === m && inside.has(e.to),
        ),
    )
    if (open.length === 0) return current
    const h = (m: AsciiNode): AsciiNodeHint => hints.nodes.get(m.name)!
    const centre = open.reduce((s, m) => s + h(m).cross, 0) / open.length
    const flow = (m: AsciiNode): number =>
      end === 'entry' ? h(m).layer : -h(m).layer
    return open.reduce((best, m) =>
      flow(m) < flow(best) ||
      (flow(m) === flow(best) &&
        Math.abs(h(m).cross - centre) < Math.abs(h(best).cross - centre))
        ? m
        : best,
    )
  }
  const hasRegions = (sg: AsciiSubgraph): boolean =>
    sg.children.some((c) => c.region)
  for (const edge of graph.edges) {
    if (edge.clusterSource && hasRegions(edge.clusterSource)) {
      edge.from = pick(edge.clusterSource, 'exit', edge.from)
    }
    if (edge.clusterTarget && hasRegions(edge.clusterTarget)) {
      edge.to = pick(edge.clusterTarget, 'entry', edge.to)
    }
  }
}

/**
 * ELK centres the node that feeds a composite of concurrent regions (`[*] --> W`)
 * or takes its exit on the frame, and mermaid draws it there. The grid slots
 * come from ELK's centres at a fixed scale, so with regions of unequal drawn
 * width the slot is the line between two region tracks, which is not the
 * frame's middle. Once the frames are sized, slide the lone column of nodes on
 * that side of the frame (every node on it in one column, no other edge
 * crossing it) so it stands on the frame's middle cell (#2962).
 */
function centreFlowOnRegionFrames(
  graph: AsciiGraph,
  hints: AsciiLayoutHints,
  refresh: () => void,
): void {
  // ELK's own centre for the feeding node is off by more than a cell in LR and
  // RL, so nothing is slid there; the vertical flows are the ones that shift.
  if (graph.config.graphDirection === 'LR') return
  const flow = (c: GridCoord): number => c.y
  const mid = (n: AsciiNode): number => {
    const gc = requireGridCoord(n)
    return gridToDrawingCoord(graph, { x: gc.x + 1, y: gc.y }).x
  }
  const limit = [...graph.columnWidth.values()].reduce((s, w) => s + w, 0)
  const shifts = new Map<number, number>()
  for (const edge of graph.edges) {
    for (const entry of [true, false]) {
      const sg = entry ? edge.clusterTarget : edge.clusterSource
      if (!sg?.children.some((c) => c.region)) continue
      const out = entry ? edge.from : edge.to
      const members = nodesOf(sg)
      // Every node has a hint here (`trackSlots` gives up otherwise). A member
      // ELK gave no size to leaves the centre NaN, which the test below skips.
      const h = hints.nodes.get(out.name)!
      const hm = members.map((m) => hints.nodes.get(m.name)!)
      const lo = Math.min(...hm.map((x) => x.cross - x.size / 2))
      const hi = Math.max(...hm.map((x) => x.cross + x.size / 2))
      if (!(Math.abs(h.cross - (lo + hi) / 2) <= 1)) continue
      const delta = Math.floor((sg.minX + sg.maxX) / 2) - mid(out)
      // Slots lean toward the lower columns, so the shift is rightward; a
      // leftward one could take a self-loop leg off the canvas, so it is skipped.
      if (delta <= 0) continue
      const rails = members.map((m) => flow(requireGridCoord(m)))
      const first = Math.min(...rails)
      const last = Math.max(...rails) + 2
      const inBand = (f: number): boolean => (entry ? f < first : f > last)
      const column = graph.nodes.filter((n) =>
        inBand(flow(requireGridCoord(n))),
      )
      const at = mid(out)
      const bounds = column.map((n) => {
        const d = n.drawingCoord!
        const w = n.drawing!.length
        return [d.x, d.x + w - 1]
      })
      if (
        column.some((n) => mid(n) !== at) ||
        bounds.some(([, b]) => b! + delta >= limit)
      )
        continue
      const crossing = graph.edges.some((e) => {
        if (e === edge) return false
        const inside = e.path.filter((c) => inBand(flow(c))).length
        return inside > 0 && inside < e.path.length
      })
      if (crossing) continue
      let farthest = 0
      if (!entry) {
        for (const n of graph.nodes)
          farthest = Math.max(farthest, flow(requireGridCoord(n)) + 2)
        for (const e of graph.edges)
          for (const c of e.path) farthest = Math.max(farthest, flow(c))
      }
      const from = entry ? 0 : last + 1
      const to = entry ? first - 1 : farthest
      let free = true
      for (let f = from; f <= to; f++) if (shifts.has(f)) free = false
      if (!free) continue
      for (let f = from; f <= to; f++) shifts.set(f, delta)
    }
  }
  if (shifts.size === 0) return
  graph.rankShift = shifts
  refresh()
}

const MIRROR: Record<string, Record<AsciiFace, AsciiFace>> = {
  RL: { T: 'T', B: 'B', L: 'R', R: 'L' },
  BT: { T: 'B', B: 'T', L: 'L', R: 'R' },
}

/** ELK's edge-end faces per grid edge, mirrored into the grid's TD/LR orientation (RL and BT are flipped after drawing). */
function gridEdgeHints(
  graph: AsciiGraph,
  hints: AsciiLayoutHints,
  rootMirror = true,
): Map<AsciiEdge, AsciiEdgeHint> {
  const mirror = rootMirror ? MIRROR[graph.parsed!.direction] : undefined
  // The provider lists edges in the layout's order, which is not the parsed
  // order (self-loops come last), so an edge takes the next hint for its own
  // pair of nodes.
  const queue = new Map<string, AsciiEdgeHint[]>()
  for (const h of hints.edges) {
    const key = `${h.from}\0${h.to}`
    queue.set(key, [...(queue.get(key) ?? []), h])
  }
  const out = new Map<AsciiEdge, AsciiEdgeHint>()
  for (const edge of graph.edges) {
    // An edge out of a subgraph id is routed from a member; its hint is on the frame.
    const from = edge.clusterSource?.source?.id ?? edge.from.name
    const h = queue.get(`${from}\0${edge.to.name}`)?.shift()
    if (!h) continue
    const end = (e: AsciiEdgeEndHint): AsciiEdgeEndHint =>
      mirror ? { ...e, face: mirror[e.face] } : e
    out.set(edge, { ...h, start: end(h.start), end: end(h.end) })
  }
  return out
}

/**
 * Mermaid's gap between neighbouring nodes in provider units. One 4-cell slot
 * is the median node's cross-axis size plus this gap, so two siblings ELK puts
 * a node and a gap apart sit one slot apart. (A tighter unit of 0.8 x size
 * scored best on the topology script's alignment measure, which divides by node
 * size, but it put LR siblings 10 cells apart where Mermaid has 4.)
 */
const SLOT_GAP = 40

/** Part of a slot unit ELK's cross-axis gap must reach to keep a snapped tie apart. */
const TIE_GAP = 0.3

/** The most edge ends a node may have and still move to keep a tie apart. */
const TIE_MAX_ENDS = 3

/**
 * Grid slot of every node from ELK's layer and cross-axis centre. The flow
 * coordinate is `layer * 4`. The cross coordinate scales ELK's centre so a
 * median node plus `SLOT_GAP` is a 4-cell slot, snapped to even cells (a parent
 * centred between two children lands half a slot over), then pushed along each
 * layer in ELK's order so nodes never touch. Order and alignment follow ELK
 * without running it on cell sizes (#2685). `undefined` when a node has no hint.
 */
function trackSlots(
  graph: AsciiGraph,
  hints: AsciiLayoutHints,
): Map<AsciiNode, GridCoord> | undefined {
  const rows: { node: AsciiNode; h: AsciiNodeHint }[] = []
  for (const node of graph.nodes) {
    const h = hints.nodes.get(node.name)
    if (!h) return undefined
    rows.push({ node, h })
  }
  const sizes = rows.map((r) => r.h.size).sort((a, b) => a - b)
  const unit = sizes[sizes.length >> 1]! + SLOT_GAP
  const origin = Math.min(...rows.map((r) => r.h.cross))
  const snap = (h: AsciiNodeHint): number =>
    2 * Math.round(((h.cross - origin) / unit) * 2)
  // A cluster-exit fan's target that mermaid centres on the fan's exits takes
  // the stand-in's row where the title's room alone snaps it half a slot off (#3310).
  const fanRow = fanTargetRows(graph, hints)
  const cell = (r: { h: AsciiNodeHint }): number => {
    const standIn = fanRow.get(r.h)
    return standIn && Math.abs(snap(standIn) - snap(r.h)) === 2
      ? snap(standIn)
      : snap(r.h)
  }
  // A back edge between nodes that snap to one cell, though ELK puts them
  // `TIE_GAP` of a unit apart, would draw its jog and riser the same length:
  // the lower end takes the next slot down, so ELK's longer riser survives.
  const lr = graph.config.graphDirection === 'LR'
  const lowered = new Set<string>()
  for (const e of hints.edges) {
    const a = hints.nodes.get(e.from)
    const b = hints.nodes.get(e.to)
    if (!lr || !a || !b || a.layer <= b.layer) continue
    if (cell({ h: a }) !== cell({ h: b })) continue
    if (Math.abs(a.cross - b.cross) < TIE_GAP * unit) continue
    const moved = a.cross > b.cross ? e.from : e.to
    // A node with many ends keeps its slot: moving it re-rows every one of them.
    const ends = hints.edges.filter((o) => o.from === moved || o.to === moved)
    if (ends.length <= TIE_MAX_ENDS) lowered.add(moved)
  }
  const slots = new Map<AsciiNode, GridCoord>()
  const byLayer = new Map<number, typeof rows>()
  for (const r of rows)
    byLayer.set(r.h.layer, [...(byLayer.get(r.h.layer) ?? []), r])
  for (const [layer, members] of byLayer) {
    let next = 0
    const flow = layer * 4
    for (const r of members.sort((a, b) => a.h.order - b.h.order)) {
      const at = Math.max(cell(r) + (lowered.has(r.node.name) ? 2 : 0), next)
      next = at + 4
      slots.set(r.node, lr ? { x: flow, y: at } : { x: at, y: flow })
    }
  }
  return slots
}

/**
 * Whether a stroke of an edge that does not end on `node` runs through its box
 * as drawn, or against its side walls.
 */
function strokeOnBox(graph: AsciiGraph, node: AsciiNode): boolean {
  const at = node.drawingCoord!
  const [x0, x1] = [at.x - 1, at.x + node.drawing!.length]
  const [y0, y1] = [at.y, at.y + node.drawing![0]!.length - 1]
  return graph.edges.some((edge) => {
    if (edge.from === node || edge.to === node || edge.path.length < 2)
      return false
    const points = pathToDrawing(graph, edge)
    return points.some((p, i) => {
      const q = points[i + 1] ?? p
      return (
        Math.min(p.x, q.x) <= x1 &&
        Math.max(p.x, q.x) >= x0 &&
        Math.min(p.y, q.y) <= y1 &&
        Math.max(p.y, q.y) >= y0
      )
    })
  })
}

/** Widenings of one gutter `settleOffsets` tries before it gives a box's offset up. */
const SETTLE_TRIES = 16

/**
 * A box drawn off its grid cell (#3372) was placed before any edge was routed,
 * with room made for the nodes beside it alone. Now that every stroke has its
 * drawn place, a moved box that stands on one, or against one, gets room: the
 * gutter it moved into grows a cell at a time (a stroke in it stays near its
 * middle, so the box gains half of each cell) until the box is clear.
 */
function settleOffsets(graph: AsciiGraph, refresh: () => void): void {
  const onStroke = (): AsciiNode[] =>
    withPortShifts(graph, () =>
      graph.nodes.filter((n) => n.drawOffset && strokeOnBox(graph, n)),
    )
  for (let tries = 0; tries < SETTLE_TRIES; tries++) {
    const hit = onStroke()
    if (hit.length === 0) return
    for (const node of hit) {
      // The gutter on the side the box moved to: one column before its cell, or
      // one past it. It has a width, the box having moved into it.
      const gutter =
        requireGridCoord(node).x + 1 + 2 * Math.sign(node.drawOffset!)
      graph.columnWidth.set(gutter, graph.columnWidth.get(gutter)! + 1)
    }
    refresh()
  }
  // A stroke the gutter's width does not move the box off (none is known): the
  // box goes back on its cell rather than stand on it.
  /* v8 ignore start */
  for (const node of onStroke()) delete node.drawOffset
  refresh()
  /* v8 ignore stop */
}

/** Where a node's box is drawn: its grid cell, plus the columns a fan gave its target (#3372). */
function nodeDrawingCoord(graph: AsciiGraph, node: AsciiNode): DrawingCoord {
  const at = gridToDrawingCoord(graph, requireGridCoord(node))
  return { x: at.x + (node.drawOffset ?? 0), y: at.y }
}

// ============================================================================
// Main layout orchestrator
// ============================================================================

/**
 * createMapping performs the full grid layout:
 * 1. Place root nodes on the grid
 * 2. Place child nodes level by level
 * 3. Compute column widths and row heights
 * 4. Run A* pathfinding for all edges
 * 5. Determine label placement
 * 6. Convert grid coords → drawing coords
 * 7. Generate node box drawings
 * 8. Calculate subgraph bounding boxes
 */
export function createMapping(graph: AsciiGraph): void {
  const dir = graph.config.graphDirection
  // A sparse array, not a fixed-size preallocation: level indices grow with
  // chain depth (each level adds 4 to the coordinate), and a long enough
  // chain would silently read past a fixed bound. Reads default missing
  // levels to 0 via `?? 0` below instead.
  const highestPositionPerLevel: number[] = []

  // Identify root nodes — nodes that are never the target of any edge.
  //
  // This must be order-independent: a single forward pass over graph.nodes
  // (in Map-insertion / first-mention order) incorrectly treats a node as a
  // root whenever it hasn't been seen as an edge target *yet* at the point
  // it's visited. That misclassifies nodes when a `child -> parent` edge
  // appears in the source *after* a `parent -> grandchild` edge (e.g. `A -->
  // C` is declared before `A1 --> A`), since `A` looks unvisited-as-target
  // when the loop reaches it.
  //
  // Two-pass fix: first collect every node that appears as the target of a
  // non-self-loop edge (a self-loop shouldn't disqualify a node from being a
  // root — see edge-bundling.ts's identical self-loop skip), then anything
  // never targeted is a genuine root, independent of source order.
  const targetedNames = new Set<string>()
  for (const edge of graph.edges) {
    if (edge.from === edge.to) continue // self-loop: doesn't count as "targeted"
    targetedNames.add(edge.to.name)
  }
  const targetBasedRoots: AsciiNode[] = graph.nodes.filter(
    (node) => !targetedNames.has(node.name),
  )

  // A weakly-connected component that's entirely a cycle (e.g. `A --> B -->
  // C --> A`) correctly has zero target-based roots — every node in it has
  // a real incoming edge — but the grid layout still needs one seed node
  // per component to place anything at all. See
  // addPseudoRootsForUnreachableCycles for why and how.
  const initialRoots = addPseudoRootsForUnreachableCycles(
    graph,
    targetBasedRoots,
  )

  // No "has an incoming edge from outside its subgraph" filter is applied to
  // `initialRoots`: a true root is never an edge target (bar a self-loop, which
  // stays inside its own subgraph), so such a filter could only ever drop a
  // *pseudo*-root — and for a cycle across sibling subgraphs (`A --> C --> E
  // --> A`, each in its own subgraph) that is the component's only seed, so
  // dropping it left the whole component unplaced (#1197).
  const rootNodes = initialRoots
  const minLevels = computeMinLevels(graph, rootNodes)

  // Defer root nodes that belong to a subgraph which has OTHER members that
  // are (a) not roots themselves and (b) not even reachable from this root
  // via its own edges — i.e. members whose placement is driven by some
  // completely unrelated part of the graph. Placing such a node at the
  // generic root level — shared with roots of unrelated sibling subgraphs —
  // can scatter its own subgraph's members across disjoint regions of the
  // grid, making that subgraph's bounding box balloon out to enclose
  // unrelated sibling content (#90). Instead, anchor these nodes next to
  // their already-placed subgraph siblings once the normal placement pass
  // below has run.
  //
  // A sibling that *is* reachable from this root (e.g. a subgraph root with
  // its own intra-subgraph child) is left alone: the normal traversal below
  // already positions it correctly relative to this root, so deferring would
  // be both unnecessary and wrong.
  const rootNodeSet = new Set(rootNodes)
  const deferredRoots: AsciiNode[] = []
  const placementRoots: AsciiNode[] = []
  for (const node of rootNodes) {
    const topSg = getTopLevelSubgraph(graph, node)
    const hasUnrelatedNonRootSibling =
      topSg !== null &&
      collectSubgraphMembers(topSg).some(
        (m) =>
          m !== node &&
          !rootNodeSet.has(m) &&
          !isReachableViaEdges(graph, node, m),
      )
    if (hasUnrelatedNonRootSibling) {
      deferredRoots.push(node)
    } else {
      placementRoots.push(node)
    }
  }

  // Group the non-deferred root nodes by which downstream target they feed
  // into, so a fan-in cluster (e.g. A1, A2 -> A) is placed contiguously
  // instead of interleaving with roots that feed a *different* target (e.g.
  // B1 -> B landing between A1 and A2). Without this, unrelated fan-in
  // bundles can end up on the same grid row and their trunk edges visually
  // cross.
  //
  // Stable: each root's sort key is the position of the *first* root that
  // shares its primary (first) downstream target, so groups appear in the
  // order their target was first seen, and a root with no children (or a
  // target no other root shares) keeps its original relative position.
  const groupedRootNodes = groupRootsByDownstreamTarget(graph, placementRoots)

  // Deferred nodes grouped by their top-level subgraph, so the placement
  // loops below can attach each subgraph's deferred members to whichever of
  // its roots gets placed first — before any *other* subgraph's root gets a
  // chance to claim the adjacent slot (#301). Entries are removed as they're
  // resolved; `resolvedDeferred` then lets the later fallback pass skip
  // anything already placed this way.
  const deferredByTopSg = new Map<AsciiSubgraph, AsciiNode[]>()
  for (const node of deferredRoots) {
    const topSg = getTopLevelSubgraph(graph, node)!
    const list = deferredByTopSg.get(topSg)
    if (list) list.push(node)
    else deferredByTopSg.set(topSg, [node])
  }
  const resolvedDeferred = new Set<AsciiNode>()

  // In LR mode with both external and subgraph roots, separate them
  // so subgraph roots are placed one level deeper
  let hasExternalRoots = false
  let hasSubgraphRootsWithEdges = false
  for (const node of groupedRootNodes) {
    if (isNodeInAnySubgraph(graph, node)) {
      if (getChildren(graph, node).length > 0) hasSubgraphRootsWithEdges = true
    } else {
      hasExternalRoots = true
    }
  }
  const shouldSeparate =
    dir === 'LR' && hasExternalRoots && hasSubgraphRootsWithEdges

  let externalRootNodes: AsciiNode[]
  let subgraphRootNodes: AsciiNode[] = []

  if (shouldSeparate) {
    externalRootNodes = groupedRootNodes.filter(
      (n) => !isNodeInAnySubgraph(graph, n),
    )
    subgraphRootNodes = groupedRootNodes.filter((n) =>
      isNodeInAnySubgraph(graph, n),
    )
  } else {
    externalRootNodes = groupedRootNodes
  }

  // With ELK hints (flowchart and state), the slots replace every placement
  // heuristic below. Without them, or when a node has no hint or a subgraph
  // sets its own direction, the grid places as before.
  const hints = layoutHintsFor(graph)
  const slots =
    hints && graph.subgraphs.every((sg) => !sg.direction)
      ? trackSlots(graph, hints)
      : undefined
  // Only when the grid places by the hints: otherwise the retargeted member
  // would sit where the heuristic put it, not where ELK's layers say.
  if (hints && slots) retargetRegionClusterEdges(graph, hints)
  if (slots) {
    for (const [node, at] of slots) reserveSpotInGrid(graph, node, at)
  }
  graph.edgeHints = slots && hints ? gridEdgeHints(graph, hints) : undefined
  // #3053: a frame with its own direction keeps the grid's placement, but its
  // members' self-loops still take ELK's hooks (one per loop, nested). The hint
  // layout draws a loop by its frame's direction, as mermaid does (#2913), and
  // the frame is drawn in its own orientation (`flipSubgraphRegions` undoes the
  // root's flip), so the root's mirror does not apply to its loops.
  if (hints && !slots && graph.subgraphs.some((sg) => sg.direction)) {
    const loops = new Map<AsciiEdge, AsciiEdgeHint>()
    for (const [e, h] of gridEdgeHints(graph, hints, false))
      if (e.from === e.to && getNodeSubgraph(graph, e.from)?.direction)
        loops.set(e, h)
    // The layout runs a loop's ends against the reading order in an RL or BT
    // frame; the grid draws the frame in its own orientation and the flips then
    // undo that, so the ends reach it reversed only where the root flips along
    // the frame's axis (RL root: LR/RL frames; BT root: TD/BT frames).
    const root = graph.parsed!.direction
    const key = (e: AsciiEdge, end: AsciiEdgeEndHint): string =>
      `${e.from.name}${end.face}`
    const top = new Map<string, number>()
    for (const [e, h] of loops)
      for (const end of [h.start, h.end])
        top.set(key(e, end), Math.max(top.get(key(e, end)) ?? 0, end.order))
    const turn = (e: AsciiEdge, end: AsciiEdgeEndHint): AsciiEdgeEndHint => {
      const d = getNodeSubgraph(graph, e.from)!.rawDirection
      const horizontal = d === 'LR' || d === 'RL'
      const laidOutReversed = d === 'RL' || d === 'BT'
      const rootFlips = horizontal ? root === 'RL' : root === 'BT'
      return laidOutReversed === rootFlips
        ? end
        : { ...end, order: top.get(key(e, end))! - end.order }
    }
    for (const [e, h] of loops)
      loops.set(e, { ...h, start: turn(e, h.start), end: turn(e, h.end) })
    if (loops.size > 0) graph.edgeHints = loops
  }

  // Place external root nodes
  // A source lowered beside its child (#3001) goes first, and the level-0
  // roots start past it, so each sits over its own child as mermaid draws it.
  const byLevel = [...externalRootNodes].sort(
    (a, b) => minLevels.get(b)! - minLevels.get(a)!,
  )
  for (const node of slots ? [] : byLevel) {
    const lvl = minLevels.get(node)!
    const at =
      lvl === 0
        ? Math.max(0, ...Object.values(highestPositionPerLevel))
        : (highestPositionPerLevel[lvl] ?? 0)
    const requested: GridCoord =
      dir === 'LR' ? { x: lvl, y: at } : { x: at, y: lvl }
    reserveSpotInGrid(graph, graph.nodes[node.index]!, requested)
    highestPositionPerLevel[lvl] = at + 4
    placeDeferredSiblingsNextToRoot(
      graph,
      node,
      deferredByTopSg,
      resolvedDeferred,
    )
  }

  // Place subgraph root nodes at level 4 (one level in from the edge)
  if (!slots && shouldSeparate && subgraphRootNodes.length > 0) {
    const subgraphLevel = 4
    for (const node of subgraphRootNodes) {
      const requested: GridCoord =
        dir === 'LR'
          ? { x: subgraphLevel, y: highestPositionPerLevel[subgraphLevel] ?? 0 }
          : { x: highestPositionPerLevel[subgraphLevel] ?? 0, y: subgraphLevel }
      reserveSpotInGrid(graph, graph.nodes[node.index]!, requested)
      highestPositionPerLevel[subgraphLevel] =
        (highestPositionPerLevel[subgraphLevel] ?? 0) + 4
      placeDeferredSiblingsNextToRoot(
        graph,
        node,
        deferredByTopSg,
        resolvedDeferred,
      )
    }
  }

  // Place child nodes level by level (reachable from the roots placed so far).
  placeReachableChildren(graph, highestPositionPerLevel, minLevels)

  // Now place whatever deferred subgraph-orphan roots weren't already
  // resolved above (anchored to a root placed in this same subgraph) —
  // these are the ones whose anchor is itself a non-root, only placed by
  // the reachable-children traversal just above.
  for (const node of slots ? [] : deferredRoots) {
    if (resolvedDeferred.has(node)) continue
    const topSg = getTopLevelSubgraph(graph, node)!
    const nodeDir = getEffectiveDirection(graph, node)
    // Type predicate narrows `gridCoord` to non-null on every element, so the
    // loop below can read `.gridCoord.x`/`.y` directly instead of trusting
    // that this filter and the access stay in sync via a bare `!`.
    const placedSiblings = collectSubgraphMembers(topSg).filter(
      (m): m is AsciiNode & { gridCoord: GridCoord } =>
        m !== node && m.gridCoord !== null,
    )

    let requested: GridCoord
    if (placedSiblings.length > 0) {
      // Anchor to whichever placed sibling sits at the shallowest level
      // (topmost row for TD, leftmost column for LR).
      let anchor = placedSiblings[0]!
      for (const sibling of placedSiblings) {
        const isShallower =
          nodeDir === 'LR'
            ? sibling.gridCoord.x < anchor.gridCoord.x
            : sibling.gridCoord.y < anchor.gridCoord.y
        if (isShallower) anchor = sibling
      }
      // Slide along the shared axis to find free space next to the anchor,
      // staying clear of unrelated sibling subgraphs (#301) rather than
      // reserveSpotInGrid's subgraph-agnostic blind slide. Falls back to the
      // anchor's own coordinate (triggering the old blind slide inside
      // reserveSpotInGrid below) only when both directions are immediately
      // foreign-blocked.
      const axis: 'x' | 'y' = nodeDir === 'LR' ? 'y' : 'x'
      // An empty subgraph's bare title (a `class-name` node here) goes above
      // its LR siblings, as in mermaid 12.3.0 (#2784): open a row if the
      // anchor is on the first one.
      const above = node.shape === 'class-name' && nodeDir === 'LR'
      if (above && anchor.gridCoord.y < 4) {
        graph.grid = createGrid()
        for (const n of graph.nodes) {
          if (!n.gridCoord) continue
          n.gridCoord = { x: n.gridCoord.x, y: n.gridCoord.y + 4 }
          placeBlock(graph.grid, n.gridCoord)
        }
      }
      requested = findSubgraphAdjacentSlot(
        graph,
        anchor.gridCoord,
        topSg,
        axis,
        above ? -1 : 1,
      ) ?? { x: anchor.gridCoord.x, y: anchor.gridCoord.y }
    } else {
      // Defensive fallback — shouldn't normally happen, since we only defer
      // a node when it has a sibling that's guaranteed to be placed by the
      // traversal above. Fall back to ordinary root-level placement.
      requested =
        nodeDir === 'LR'
          ? { x: 0, y: highestPositionPerLevel[0] ?? 0 }
          : { x: highestPositionPerLevel[0] ?? 0, y: 0 }
      /* v8 ignore next */
      highestPositionPerLevel[0] = (highestPositionPerLevel[0] ?? 0) + 4
    }

    reserveSpotInGrid(graph, graph.nodes[node.index]!, requested, nodeDir)
  }

  // A deferred root may itself have children (edges) that couldn't be placed
  // above since it wasn't on the grid yet — give the traversal another pass.
  placeReachableChildren(graph, highestPositionPerLevel, minLevels)

  sidestepSkippedNodes(graph)
  if (!slots) {
    centerParentsOverChildren(graph)
    centerClustersOverExits(graph)

    separateNonMembersFromFrames(graph)
  }

  // A loop on a top face (#2100) needs a free grid row above the top nodes:
  // push every node down one row and rebuild the occupancy map.
  if (graph.topMargin) {
    graph.grid = createGrid()
    for (const n of graph.nodes) {
      const gc = requireGridCoord(n)
      n.gridCoord = { x: gc.x, y: gc.y + 1 }
      placeBlock(graph.grid, n.gridCoord)
    }
  }

  // The same on the left for a TD loop on a left face (#2888).
  if (graph.leftMargin) {
    graph.grid = createGrid()
    for (const n of graph.nodes) {
      const gc = requireGridCoord(n)
      n.gridCoord = { x: gc.x + 1, y: gc.y }
      placeBlock(graph.grid, n.gridCoord)
    }
    // The column belongs to the loops drawn in it: routed edges keep out.
    const rows = Math.max(...graph.nodes.map((n) => requireGridCoord(n).y + 3))
    for (let y = 0; y < rows; y++) graph.grid.add(0, y)
  }

  // Compute column widths and row heights
  const spreads = spreadCandidates(graph)
  for (const node of graph.nodes) {
    setColumnWidth(graph, node, spreads.get(node))
  }
  // The margin row is only as tall as the loop needs.
  if (graph.topMargin) {
    graph.rowHeight.set(
      0,
      Math.max(3, ...graph.nodes.map((n) => 2 * nestedLoops(graph, n) + 1)),
    )
  }
  if (graph.leftMargin) {
    graph.columnWidth.set(
      0,
      Math.max(
        3,
        ...graph.nodes.map((n) => {
          const k = nestedLoops(graph, n)
          return k ? nestGutter(graph, n, k) : 0
        }),
      ),
    )
  }
  tightenSidesteps(graph)

  // #3364: a hook in a line another node's box includes has its two cells to
  // itself, so no other edge is routed onto the face it leaves and returns by.
  for (const edge of graph.edges) {
    const face = hintedLoopFace(graph, edge)
    if (!face || !loopLineTaken(graph, edge.from, face === 'T')) continue
    for (const c of loopHookCells(graph, edge.from, face)) {
      graph.grid.add(c.x, c.y)
    }
  }

  // Fresh render-wide A* iteration budget for this layout pass. Shared by
  // every getPath call below (both bundled-edge routing and per-edge
  // determinePath), so total pathfinding work for the whole render is
  // hard-bounded regardless of edge count — a per-call iteration cap alone
  // isn't enough for dense fan-in/out graphs with hundreds of edges, since
  // each call is independently allowed to spend up to its own cap. See
  // pathfinder.ts's PathBudget for details.
  graph.pathBudget = createPathBudget()

  // Tag true parallel/multi-edges (same source AND target, e.g. two
  // separately-labeled A-->B edges) with a lane index before bundling
  // analysis runs, so determinePath below can route sibling edges past the
  // first through distinct offset lanes instead of all computing the
  // identical center path (see #329).
  assignFlowLanes(graph)
  assignFaceLanes(graph)
  assignParallelEdgeLanes(graph)

  // Give edges that leave a cluster through a shared exit (2+ of them) a
  // common flow-side stub — see cluster-boundary.ts. Needs the lane tags
  // above (parallel-lane edges keep lane routing) and the final node
  // placement, and runs before any edge is routed.
  planClusterFans(graph, hints)
  planClusterExits(graph)

  // Analyze edges for bundling (parallel links like A & B --> C)
  // This groups edges that share sources or targets for cleaner visualization
  graph.bundles = analyzeEdgeBundles(graph)
  growBundledFaces(graph)
  // A fan's exit planned to drop beside its target (#3373) ends on a port of
  // its own; where its own target is on a bundle, which is drawn outside the
  // port plan and would share its arrowhead, it is routed like any other edge.
  for (const edge of graph.edges)
    if (
      edge.clusterFan?.stair?.far &&
      graph.bundles.some((b) =>
        b.edges.some((e) => [e.from, e.to].includes(edge.to)),
      )
    )
      delete edge.clusterFan

  // Route bundled edges through junction points
  processBundles(graph)

  // Route non-bundled edges via A* and determine label positions.
  //
  // `cellStyles` tracks which line style has claimed each cell an edge's
  // path has passed through so far. After routing a non-bundled edge,
  // `rerouteAroundStyleConflicts` checks whether its path crosses a cell
  // already claimed by a *different*-style edge — e.g. a solid edge and a
  // dotted back-edge with no shared source or target, independently
  // finding the same empty column — and if so, re-routes just that edge
  // around the conflicting cell(s). Same-style overlap is left completely
  // untouched: it's how sibling/bundled edges are meant to share a trunk
  // (see edge-cell-styles.ts's module doc).
  //
  // `nodeOnlyGrid` snapshots `graph.grid` right here — after all node
  // placement and bundle routing (which doesn't itself reserve into
  // `graph.grid`; see routeBundledEdges), before any per-edge temporary
  // reroute reservations start mutating the live `graph.grid` below. See
  // `rerouteAroundStyleConflicts`'s doc for why the conflict check needs
  // this frozen copy instead of the live grid.
  const cellStyles = createEdgeCellStyles()
  const cellOwners = createEdgeCellOwners()
  const nodeOnlyGrid = cloneGrid(graph.grid)
  const frameAvoidingEdges = new Set<AsciiEdge>()
  const sharedLaneState = new Map<
    AsciiNode,
    { count: number; usedOffsets: Set<number> }
  >()
  // Offset lanes go last so they can keep off every other edge's runs (#2025).
  // Flow-axis face lanes go first: their gutter slots are planned, so nothing
  // routed later may take them (#2121).
  const lanesLast = [
    ...graph.edges.filter((e) => e.faceLanePlan),
    ...graph.edges.filter((e) => !e.faceLanePlan && !e.parallelLane?.index),
    ...graph.edges.filter((e) => !e.faceLanePlan && e.parallelLane?.index),
  ]
  for (const edge of lanesLast) {
    // Skip edges that were already routed as part of a bundle
    if (edge.bundle && edge.path.length > 0) {
      increaseGridSizeForPath(graph, edge.path)
      claimPathCells(nodeOnlyGrid, cellStyles, edge.path, edge.style)
      claimPathOwners(nodeOnlyGrid, cellOwners, edge.path, edge)
      continue
    }

    // Keep the route out of frames it has no endpoint in (#1197).
    const { added: frameCells, engaged } = blockUnrelatedFrames(graph, edge)
    if (engaged) frameAvoidingEdges.add(edge)
    const prevStraight = graph.preferStraightRoutes
    if (engaged) graph.preferStraightRoutes = true
    determinePath(graph, edge)
    splitSharedLabeledLane(graph, edge, sharedLaneState)
    rerouteAroundStyleConflicts(
      graph,
      edge,
      cellStyles,
      cellOwners,
      nodeOnlyGrid,
    )
    keepOffLabelledRun(graph, edge, nodeOnlyGrid)
    graph.preferStraightRoutes = prevStraight
    unblock(graph, frameCells)
    if (graph.config.graphDirection === 'TD' && !isPortFixedEdge(edge)) {
      separateFanInLane(nodeOnlyGrid, cellOwners, edge)
    }
    reserveUnderRow(graph, edge)
    increaseGridSizeForPath(graph, edge.path)
    claimPathCells(nodeOnlyGrid, cellStyles, edge.path, edge.style)
    claimPathOwners(nodeOnlyGrid, cellOwners, edge.path, edge)
  }

  growDuplicateRouteFaces(graph)
  noteRejectedFaceLanes(graph)
  graph.wantsTopMargin = graph.edges.some((e) => e.loopTopWanted)
  graph.wantsLeftMargin = graph.edges.some((e) => e.loopLeftWanted)

  // A self-loop that runs along another edge's cells gets one more drawn
  // cell in the tracks it turns in, so it can be drawn nearer its node (#2070).
  for (const edge of graph.edges) {
    if (edge.from !== edge.to || edge.path.length < 4) continue
    const { cols, rows } = loopTracksSharedWithEdge(
      nodeOnlyGrid,
      cellOwners,
      edge,
      requireGridCoord(edge.from),
    )
    // A track the loop only passes through has no entry (increaseGridSizeForPath
    // seeds waypoints only); `undefined + 2` was NaN and crashed mkCanvas.
    for (const x of cols) {
      graph.columnWidth.set(x, (graph.columnWidth.get(x) ?? 0) + 2)
    }
    for (const y of rows) {
      graph.rowHeight.set(y, (graph.rowHeight.get(y) ?? 0) + 2)
    }
  }

  // Choose each label's segment only now that every path exists, so a label
  // avoids segments another edge also runs along and segments another label
  // already holds (#1347).
  const labelContext = createLabelContext(graph)
  for (const edge of graph.edges) determineLabelLine(graph, edge, labelContext)
  // After the labels: one of them may be what widens a hooked node.
  noteRejectedHooks(graph)

  // #3269: a decision with column strokes gives each stroke of its lower half
  // a cell of its own (`spreadDiamondFaces`, port-offsets.ts). A vertex two
  // cells wide cannot hold four strokes, so a decision of even width grows by
  // a cell: an odd width has a flat cell between the slants. Done here, once
  // the labels have widened the columns they need.
  for (const node of graph.nodes) {
    if (columnStrokeNode(graph, node) === undefined) continue
    const gc = requireGridCoord(node)
    const width = (x: number): number => graph.columnWidth.get(x)!
    if ((width(gc.x) + width(gc.x + 1) + width(gc.x + 2)) % 2 === 0)
      graph.columnWidth.set(gc.x + 1, width(gc.x + 1) + 1)
  }

  // Convert grid coords → drawing coords and generate box drawings
  for (const node of graph.nodes) {
    node.drawingCoord = nodeDrawingCoord(graph, node)
    node.drawing = drawBox(node, graph)
  }

  // Compute subgraph bounding boxes and the resulting drawing offset
  // *before* sizing the canvas. `offsetDrawingForSubgraphs` can set
  // `graph.offsetX`/`offsetY` to a positive shift (needed whenever a
  // subgraph's own border padding would otherwise push its content
  // negative) — every `gridToDrawingCoord` call, including the ones
  // draw.ts makes later for edge lines, adds that offset to its result.
  // Sizing the canvas *before* this offset is known (the previous order)
  // left it too narrow/short by exactly `offsetX`/`offsetY`: node boxes
  // were retroactively shifted to the correct position (see below), but
  // nothing widened the canvas array to match, so any edge line whose
  // drawing coordinate landed in that unreserved margin was silently
  // dropped by `write()`'s out-of-bounds clip — invisible whenever
  // nothing happened to route that close to the diagram's far edge, but
  // a real, reproducible content loss once something did (see #1093,
  // the `Error --> Idle : retry` edge in the "State: Composite States"
  // sample, whose rerouted path was the first to reach it).
  calculateSubgraphBoundingBoxes(graph)
  // Keep side-by-side frames at their natural width when a wide title makes
  // them touch (#1254).
  widenGapsForFrameTitles(graph)
  widenGapsForCrossingLabels(graph)
  widenGapsForOffRunLabels(graph)
  widenGapsForJogRows(graph)
  // A cluster-exit gutter narrower than its cluster's drawn wall (padding,
  // nesting, or LR label widening) is widened here, where the wall is first
  // known. Widening only shifts what lies past the gutter, so node drawing
  // coordinates are refreshed and the boxes recomputed once.
  if (widenClusterGutters(graph)) {
    for (const node of graph.nodes) {
      node.drawingCoord = nodeDrawingCoord(graph, node)
    }
    calculateSubgraphBoundingBoxes(graph)
  }
  // A title-widened frame can reach past the gap column an avoiding edge
  // runs in; widen the gap until the edge clears the wall (#1197).
  const refreshBoxes = (): void => {
    for (const node of graph.nodes) {
      node.drawingCoord = nodeDrawingCoord(graph, node)
    }
    calculateSubgraphBoundingBoxes(graph)
  }
  widenFrameGutters(graph, frameAvoidingEdges, refreshBoxes)
  // A title that would still hide an entering edge gets room (#1222). Runs
  // after the gutters so avoiding edges are already outside the frames; the
  // wider walls may need the gap widened once more.
  // Each trial width also re-clears the avoiding edges: left where they were,
  // they fall inside the growing frame and read as title collisions, so the
  // frame over-widens (Layer Two came out 24 wide for a 9-wide title).
  const widenForTitles = (): void =>
    widenFramesForTitleStrokes(graph, () => {
      refreshBoxes()
      widenFrameGutters(graph, frameAvoidingEdges, refreshBoxes)
    })
  widenForTitles()
  // The room a frame was given may reach its neighbour; open the gap (#1248).
  // That gap restores a pushed neighbour to its natural width, so its title
  // can only now be seen to meet an entering edge: check again (#2111).
  if (widenGapsForFrameTitles(graph)) widenForTitles()
  widenGapsForFrameTitles(graph)
  widenFrameGutters(graph, frameAvoidingEdges, refreshBoxes)
  if (hints && slots) centreFlowOnRegionFrames(graph, hints, refreshBoxes)
  settleOffsets(graph, refreshBoxes)
  offsetDrawingForSubgraphs(graph)

  // Set canvas size, now covering the offset computed above.
  setCanvasSizeToGrid(
    graph.canvas,
    graph.columnWidth,
    graph.rowHeight,
    graph.offsetX,
    graph.offsetY,
  )
  setRoleCanvasSizeToGrid(
    graph.roleCanvas,
    graph.columnWidth,
    graph.rowHeight,
    graph.offsetX,
    graph.offsetY,
  )
}

// ============================================================================
// Graph traversal helpers
// ============================================================================

/** Get all edges originating from a node. */
function getEdgesFromNode(
  graph: AsciiGraph,
  node: AsciiNode,
): AsciiGraph['edges'] {
  return graph.edges.filter((e) => e.from.name === node.name)
}

/**
 * Outermost-to-innermost chain of subgraphs directly containing `node`
 * (empty if the node isn't in any subgraph).
 */
function subgraphChain(graph: AsciiGraph, node: AsciiNode): AsciiSubgraph[] {
  const innermost = getNodeSubgraph(graph, node)
  const chain: AsciiSubgraph[] = []
  let current: AsciiSubgraph | null = innermost
  while (current !== null) {
    chain.unshift(current)
    current = current.parent
  }
  return chain
}

/**
 * Order two nodes the way real mermaid.js orders the sibling subgraphs they
 * (transitively) belong to, when they diverge into *different* subgraphs
 * under a shared subgraph ancestor (or both at the top level) — otherwise 0
 * (no preference; the caller's sort is stable, so original edge-declaration
 * order is preserved).
 *
 * Verified against mermaid@11.17.2's bundled flowDb.getData()
 * (node_modules/mermaid/dist/mermaid.min.js): it builds the layout node list
 * by iterating the parsed `subGraphs` array *backwards* to emit cluster
 * nodes, so sibling subgraphs end up in reversed declaration order in the
 * graph the layout engine actually sees — see the matching comment in
 * `../layout-engine/to-elk.ts`'s `mermaidToElk`, and issue #444. The ASCII
 * grid has no compound-node concept for the layout engine to order — node
 * position here is driven entirely by BFS descent from edges (see
 * `placeReachableChildren`) — so this comparator recovers the same visual
 * left-right order by reordering sibling children at the point they'd
 * otherwise be placed in raw edge-declaration order.
 */
function compareBySiblingSubgraphOrder(
  graph: AsciiGraph,
  a: AsciiNode,
  b: AsciiNode,
): number {
  const chainA = subgraphChain(graph, a)
  const chainB = subgraphChain(graph, b)
  let i = 0
  while (i < chainA.length && i < chainB.length && chainA[i] === chainB[i]) {
    i++
  }
  const sgA = chainA[i]
  const sgB = chainB[i]
  if (!sgA || !sgB || sgA === sgB) return 0
  // Reversed declaration order: later-declared sibling sorts first. Sibling
  // relative declaration order is recovered from each one's position in the
  // flat `graph.subgraphs` list, which preserves source order (see
  // `convertSubgraph`'s pre-order-DFS push in converter.ts).
  const byDeclaration =
    graph.subgraphs.indexOf(sgB) - graph.subgraphs.indexOf(sgA)
  // Mermaid 12 (ELK) keeps declaration order for siblings tied by an edge
  // (#2111); mermaid 11 / unconnected siblings are reversed.
  return graph.parsed &&
    sgA.source &&
    sgB.source &&
    subgraphsTied(graph.parsed, sgA.source, sgB.source)
    ? -byDeclaration
    : byDeclaration
}

/** Get all direct children of a node (targets of outgoing edges). */
function getChildren(graph: AsciiGraph, node: AsciiNode): AsciiNode[] {
  // Mermaid hangs `Sub --> X` on the cluster's first member, so its long edge
  // lands right of what the other members link to. When the exit's source is
  // not that first member, its targets follow the node's own (#2738).
  const own = getEdgesFromNode(graph, node)
  const late = (e: AsciiGraph['edges'][number]) =>
    e.clusterSource !== undefined && e.clusterSource.nodes[0] !== node
  return [...own.filter((e) => !late(e)), ...own.filter(late)].map((e) => e.to)
}
