/**
 * Topology agreement between the ASCII grid and the ELK layout (#2645, PR 1).
 *
 * Per node pair: the flow-axis layer relation (same layer / before / after;
 * ELK tolerance 20 px, grid tolerance 1 cell, RL and BT mirrored on the ASCII
 * side only), the in-layer order for pairs ELK puts in one layer, and a
 * normalised cross-axis alignment (centre offset in node widths, so pixels and
 * cells compare). Per edge end: the face against the ELK hints. Measured from
 * the grid's own coordinates through `renderGraphAscii`'s `afterDraw` hook.
 * `scripts/ascii-topology.ts` runs it over the gallery; Q3 of #2645 gates each
 * ASCII placement PR on these numbers not dropping.
 */
import { parseMermaid } from '@zombie-mermaid/mermaid-parser'
import {
  DEFAULT_ASCII_THEME,
  type AsciiFace,
  type AsciiLayoutHints,
  registerAsciiLayout,
} from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../../src/index.ts'
import { bendOf } from '../../src/ascii-layout-provider.ts'
import { pathToDrawing } from '../../packages/ascii-renderer/src/port-offsets.ts'
import { strokeShift } from '../../packages/ascii-renderer/src/draw-arrows.ts'
import { renderGraphAscii } from '../../packages/ascii-renderer/src/flowchart.ts'
import type { AsciiGraph } from '../../packages/ascii-renderer/src/types.ts'
import {
  asciiLayoutProvider,
  buildHints,
  LAYER_TOLERANCE,
} from '../../src/ascii-layout-provider.ts'
import { oracleLayout } from './oracle-layout.ts'
import { startRealMermaid } from './real-mermaid.ts'
import type { RealMermaidSession } from './real-mermaid.ts'

export const GRID_TOLERANCE = 1
/** Two nodes agree on alignment when their normalised offsets differ by at most this many node widths. */
export const ALIGN_TOLERANCE = 0.5

/** A node centre and its cross-axis size. `main`/`cross` are along/across the flow in SVG orientation. */
export interface Spot {
  main: number
  cross: number
  size: number
}

export interface Counts {
  layerPairs: number
  layerOk: number
  orderPairs: number
  orderOk: number
  alignOk: number
  /** Sum of |normalised offset difference| over all pairs, for the mean. */
  alignDev: number
  faceEnds: number
  faceOk: number
  /** Self-loop edges in the source (mermaid draws each as its own hook). */
  loops: number
  /** Per node, the distinct hook paths the grid drew for those loops (at most `loops`). */
  loopHooks: number
  /** Per target node and face, the distinct end positions the hints give (non-loop edges). */
  endCellsWant: number
  /** Of those, how many the grid drew in a cell of their own (distinct end cells, capped at the want). */
  endCells: number
  /** Edges that carry an arrowhead (each end with one counts). */
  arrowsWant: number
  /** Arrowhead glyphs found in the drawn text. */
  arrows: number
  /** Edges with an ELK bend and a drawn one (`AsciiEdgeHint.bend`). */
  bends: number
  /** Of those, how many bend on the same side of the gap's middle. */
  bendOk: number
  /** Non-loop flowchart edges scored against real mermaid's route (`compareRealBends`). */
  realBends: number
  /** Of those, how many bend on the same side of the middle as real mermaid's. */
  realBendOk: number
}

export const emptyCounts = (): Counts => ({
  endCellsWant: 0,
  endCells: 0,
  arrowsWant: 0,
  arrows: 0,
  bends: 0,
  bendOk: 0,
  realBends: 0,
  realBendOk: 0,
  layerPairs: 0,
  layerOk: 0,
  orderPairs: 0,
  orderOk: 0,
  alignOk: 0,
  alignDev: 0,
  faceEnds: 0,
  faceOk: 0,
  loops: 0,
  loopHooks: 0,
})

export const addCounts = (a: Counts, b: Counts): Counts => {
  const out = emptyCounts()
  for (const k of Object.keys(out) as (keyof Counts)[]) out[k] = a[k] + b[k]
  return out
}

const rel = (d: number, tol: number): number =>
  Math.abs(d) <= tol ? 0 : Math.sign(d)

/**
 * Pairwise comparison of node spots, both in SVG orientation (the grid's main
 * axis already mirrored for RL/BT).
 */
export function compareSpots(
  elk: Record<string, Spot>,
  grid: Record<string, Spot>,
): Counts {
  const c = emptyCounts()
  const ids = Object.keys(elk).filter((i) => grid[i])
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const [ea, eb] = [elk[ids[i]!]!, elk[ids[j]!]!]
      const [ga, gb] = [grid[ids[i]!]!, grid[ids[j]!]!]
      const er = rel(ea.main - eb.main, LAYER_TOLERANCE)
      c.layerPairs++
      if (er === rel(ga.main - gb.main, GRID_TOLERANCE)) c.layerOk++
      if (er === 0) {
        c.orderPairs++
        if (Math.sign(ea.cross - eb.cross) === Math.sign(ga.cross - gb.cross))
          c.orderOk++
      }
      const dev = Math.abs(
        (ea.cross - eb.cross) / ((ea.size + eb.size) / 2) -
          (ga.cross - gb.cross) / ((ga.size + gb.size) / 2),
      )
      c.alignDev += dev
      if (dev <= ALIGN_TOLERANCE) c.alignOk++
    }
  }
  return c
}

/** The faces a grid end direction can stand for; a slant counts as either neighbour. */
const ADJ: Record<string, AsciiFace[]> = {
  '1,0': ['T'],
  '1,2': ['B'],
  '0,1': ['L'],
  '2,1': ['R'],
  '2,0': ['T', 'R'],
  '0,0': ['T', 'L'],
  '2,2': ['B', 'R'],
  '0,2': ['B', 'L'],
  '1,1': [],
}
const MIRROR_H: Record<AsciiFace, AsciiFace> = {
  T: 'T',
  B: 'B',
  L: 'R',
  R: 'L',
}
const MIRROR_V: Record<AsciiFace, AsciiFace> = {
  T: 'B',
  B: 'T',
  L: 'L',
  R: 'R',
}

const facesOf = (d: { x: number; y: number }, dir: string): AsciiFace[] =>
  (ADJ[`${d.x},${d.y}`] ?? []).map((f) =>
    dir === 'RL' ? MIRROR_H[f] : dir === 'BT' ? MIRROR_V[f] : f,
  )

/**
 * The end direction of a decision's start, read off the drawn first stroke cell.
 * LR/RL (grid start Right): above the diamond's middle row is its upper slant (T or R, as `ADJ`
 * reads a diagonal end), below it the lower one (B or R), on it the right tip (R).
 * TD/BT (grid start Down): left of the diamond's middle column is its lower-left
 * slant (B or L), right of it the lower-right one (B or R), on it the vertex (B).
 * The grid's own start direction is the flow face for all of them, so the face
 * comes from the drawing. mermaid and ELK leave a decision on its slants.
 */
function diamondStartDir(
  e: AsciiGraph['edges'][number],
  dir: string,
): { x: number; y: number } | undefined {
  const at = e.ends?.start
  const n = e.from
  if (n.shape !== 'diamond' || !n.drawingCoord || !n.drawing || !at)
    return undefined
  if (dir === 'LR' || dir === 'RL') {
    if (e.startDir.x !== 2 || e.startDir.y !== 1) return undefined
    const mid = n.drawingCoord.y + (n.drawing[0]!.length - 1) / 2
    return at.y < mid ? { x: 2, y: 0 } : at.y > mid ? { x: 2, y: 2 } : undefined
  }
  if (e.startDir.x !== 1 || e.startDir.y !== 2) return undefined
  const mid = n.drawingCoord.x + (n.drawing.length - 1) / 2
  return at.x < mid ? { x: 0, y: 2 } : at.x > mid ? { x: 2, y: 2 } : undefined
}

export interface GridRender {
  spots: Record<string, Spot>
  /** Grid edge ends as faces (already un-mirrored to the SVG side), in graph edge order. */
  edges: {
    from: string
    to: string
    start: AsciiFace[]
    end: AsciiFace[]
    /** The drawn end cells as text, to tell two drawn hooks from one drawn twice. */
    path?: string
    /** The cell the end stroke (arrowhead) was drawn in, after port shifts. */
    endCell?: string
    /** Arrowheads this edge draws (start and end). */
    arrows: number
    /** Where its drawn longest cross-axis run lies, as `AsciiEdgeHint.bend`. */
    bend?: number
    /** Every drawn cross-axis run in path order (`runsOf`), for the real-mermaid score. */
    runs?: Run[]
    /** The drawn path in canvas cells, after port shifts (`drawnGeometry`). */
    pts?: Cell[]
    /** For an edge from or to a subgraph id: where its stroke meets the frame (`wallEnds`). */
    wall?: WallEnds
    /** Set on the edges of one fan bundle: they share a trunk by design, so it is no stacked run. */
    bundle?: string
  }[]
  /** Edge-label rectangles on the canvas (inclusive), node labels left out. */
  labels?: { x0: number; y0: number; x1: number; y1: number }[]
  /** Arrowhead glyphs in the drawn text. */
}

/**
 * The drawn path of `e`, its flow-axis start moved from the stand-in node's face to the
 * cluster wall the stroke leaves from (#3310). Real mermaid's route, and the hint's
 * bend, start on the cluster frame: measured from the node's face inside it, a bend
 * drawn a quarter of the way along the gap reads as the middle.
 */
function fromFrame(
  g: AsciiGraph,
  e: AsciiGraph['edges'][number],
  horiz: boolean,
): { x: number; y: number }[] {
  const pts = pathToDrawing(g, e)
  // `afterDraw` sees the grid in its drawn (TD/LR) frame for every direction, so the wall a stroke leaves is `maxX` or `maxY`.
  const wall = e.clusterSource?.[horiz ? 'maxX' : 'maxY']
  const m = horiz ? 'x' : 'y'
  const first = pts[0]![m]
  const last = pts[pts.length - 1]![m]
  if (wall === undefined || (wall - first) * (last - wall) <= 0) return pts
  return [{ ...pts[0]!, [m]: wall }, ...pts.slice(1)]
}

/**
 * `pts` with its first leg starting at the drawn cell `at`: cut there when the leg
 * runs through it, moved sideways onto it when the stroke is drawn beside the leg.
 * Unchanged when `at` is not alongside the first leg.
 */
export function startAt(pts: Cell[], at: Cell): Cell[] {
  const [a, b, c] = pts
  if (!a || !b) return pts
  const [m, x] = a.x === b.x ? (['y', 'x'] as const) : (['x', 'y'] as const)
  if ((at[m] - a[m]) * (b[m] - at[m]) < 0) return pts
  const head = { x: at.x, y: at.y }
  if (at[x] === b[x]) return [head, ...pts.slice(1)]
  const turn = { ...b, [x]: at[x] }
  // A run across the leg at its far end is met where the moved leg reaches it.
  return [head, turn, ...pts.slice(c && c[m] !== b[m] ? 1 : 2)]
}

interface Rect {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/**
 * `pts` started on the wall of `r` when its first cell is beside it: `ends` names the
 * cell under the wall's junction, and a run crossing the stroke there would be missed.
 */
export function fromWall(pts: Cell[], r: Rect): Cell[] {
  const at = pts[0]
  if (!at) return pts
  const wall = {
    x: Math.min(r.maxX, Math.max(r.minX, at.x)),
    y: Math.min(r.maxY, Math.max(r.minY, at.y)),
  }
  const gap = Math.abs(wall.x - at.x) + Math.abs(wall.y - at.y)
  return gap === 1 ? [wall, ...pts] : pts
}

/**
 * The drawn path of `e`. An edge from or to a subgraph id is routed from a member
 * node, but its stroke starts at a wall cell of its own (`e.ends`): on the routed
 * path several exits share the part inside the frame, which would read as a
 * stacked run nobody can see.
 */
function drawnPart(g: AsciiGraph, e: AsciiGraph['edges'][number]): Cell[] {
  // `drawArrow` moves a straight vertical reciprocal pair's strokes a cell
  // apart outside `pathToDrawing` (#1284): unshifted, the two read as one.
  const dx = strokeShift(g, e)
  const routed = pathToDrawing(g, e)
  const pts = dx ? routed.map((p) => ({ x: p.x + dx, y: p.y })) : routed
  if (!e.ends || !(e.clusterSource || e.clusterTarget)) return pts
  const from = startAt(pts, e.ends.start)
  const head = e.clusterSource ? fromWall(from, e.clusterSource) : from
  return startAt(head.toReversed(), e.ends.end).toReversed()
}

export interface WallEnds {
  start?: { face: AsciiFace; cell: Cell }
  end?: { face: AsciiFace; cell: Cell }
  /** The path between the two: what is drawn outside the frames. */
  pts: Cell[]
}

/**
 * Where a path that starts in (or just outside) `r` leaves it: the wall, the cell
 * on that wall, and the path from there. `undefined` when it never leaves.
 */
export function leaveFrame(
  pts: Cell[],
  r: Rect,
): { face: AsciiFace; cell: Cell; pts: Cell[] } | undefined {
  const side = (p: Cell): AsciiFace | undefined =>
    p.y > r.maxY
      ? 'B'
      : p.y < r.minY
        ? 'T'
        : p.x > r.maxX
          ? 'R'
          : p.x < r.minX
            ? 'L'
            : undefined
  const first = pts[0] && side(pts[0])
  if (first) return { face: first, cell: pts[0]!, pts }
  const i = pts.findIndex(side)
  if (i < 0) return undefined
  const face = side(pts[i]!)!
  const cell = {
    x: Math.min(r.maxX, Math.max(r.minX, pts[i]!.x)),
    y: Math.min(r.maxY, Math.max(r.minY, pts[i]!.y)),
  }
  return { face, cell, pts: [cell, ...pts.slice(i)] }
}

/** `leaveFrame` at each end of `e` that is a subgraph id, faces on the SVG side as `facesOf` gives them. */
function frameEnds(
  g: AsciiGraph,
  e: AsciiGraph['edges'][number],
  dir: string,
): WallEnds | undefined {
  if (!(e.clusterSource || e.clusterTarget) || e.path.length === 0)
    return undefined
  const face = (f: AsciiFace): AsciiFace =>
    dir === 'RL' ? MIRROR_H[f] : dir === 'BT' ? MIRROR_V[f] : f
  const out: WallEnds = { pts: drawnPart(g, e) }
  const from = e.clusterSource && leaveFrame(out.pts, e.clusterSource)
  if (from) {
    out.start = { face: face(from.face), cell: from.cell }
    out.pts = from.pts
  }
  const to =
    e.clusterTarget && leaveFrame(out.pts.toReversed(), e.clusterTarget)
  if (to) {
    out.end = { face: face(to.face), cell: to.cell }
    out.pts = to.pts.toReversed()
  }
  return out
}

/** Draws the sample and reads node spots and edge-end faces off the grid. */
export function readGrid(
  source: string,
  /** Draw without the layout provider, as the bare package does. */
  bare = process.argv.includes('--no-hints'),
): GridRender & { direction: string; arrowGlyphs: number; text: string } {
  const parsed = parseMermaid(source)
  const dir = parsed.direction
  const horiz = dir === 'LR' || dir === 'RL'
  const flip = dir === 'RL' || dir === 'BT' ? -1 : 1
  const out: GridRender = { spots: {}, edges: [] }
  const afterDraw = (g: AsciiGraph): void => {
    for (const n of g.nodes) {
      if (!n.gridCoord || !n.drawingCoord || !n.drawing) continue
      const w = n.drawing.length
      const h = n.drawing[0]?.length ?? 1
      // Order/layer use grid cells (the unit the layout works in); size uses
      // drawn characters, so a wide box reads as wide.
      const gx = n.gridCoord.x + 1
      const gy = n.gridCoord.y + 1
      // `main` is the flow-leading edge (ELK aligns a layer on it; centres
      // drift by half the width difference), `cross` the centre.
      out.spots[n.name] = {
        main: flip * (horiz ? n.gridCoord.x : n.gridCoord.y),
        cross: horiz ? gy : gx,
        size: horiz ? h : w,
      }
    }
    for (const e of g.edges) {
      out.edges.push({
        // An edge addressed from or to a subgraph id is routed from a member node;
        // ELK's hint is on the frame, so match it by the subgraph's id.
        from: e.clusterSource?.source?.id ?? e.from.name,
        to: e.clusterTarget?.source?.id ?? e.to.name,
        start: facesOf(diamondStartDir(e, dir) ?? e.startDir, dir),
        end: facesOf(e.endDir, dir),
        // The drawn first and last stroke cells: nested loops share a grid path
        // and differ only here.
        path: JSON.stringify(e.ends),
        // A fan-in bundle draws one shared path and arrowhead, with no `ends`.
        endCell: e.ends
          ? `${e.ends.end.x},${e.ends.end.y}`
          : e.bundle?.type === 'fan-in'
            ? `bundle:${e.bundle.sharedNode.name}`
            : undefined,
        arrows: Number(e.hasArrowStart) + Number(e.hasArrowEnd),
        bend: bendOf(fromFrame(g, e, horiz), horiz),
        runs: runsOf(fromFrame(g, e, horiz), horiz),
        // An invisible link (`~~~`) has a path and no stroke.
        pts:
          e.path.length > 0 && e.style !== 'invisible'
            ? drawnPart(g, e)
            : undefined,
        bundle: e.bundle && `${e.bundle.type}:${e.bundle.sharedNode.name}`,
        wall: frameEnds(g, e, dir),
      })
    }
    const inNode = (r: { x0: number; y0: number }): boolean =>
      g.nodes.some(
        (n) =>
          n.drawingCoord &&
          n.drawing &&
          r.x0 >= n.drawingCoord.x &&
          r.x0 < n.drawingCoord.x + n.drawing.length &&
          r.y0 >= n.drawingCoord.y &&
          r.y0 < n.drawingCoord.y + (n.drawing[0]?.length ?? 0),
      )
    // `drawGraph` records the frames' titles after every other label.
    const titles = g.subgraphs.filter(
      (sg) => sg.nodes.length > 0 && !sg.region && sg.name.trim() !== '',
    ).length
    const rects = g.labelRects ?? []
    out.labels = rects
      .slice(0, rects.length - titles)
      .filter((r) => !inNode(r))
      .map(({ x0, y0, x1, y1 }) => ({ x0, y0, x1, y1 }))
  }
  registerAsciiLayout(bare ? undefined : asciiLayoutProvider)
  const text = renderGraphAscii(
    parsed,
    {
      useAscii: false,
      paddingX: 5,
      paddingY: 5,
      boxBorderPadding: 1,
      graphDirection: 'TD',
    },
    'none',
    DEFAULT_ASCII_THEME,
    { layoutHints: true },
    { afterDraw },
  )
  const arrowGlyphs = [...text.matchAll(/[▲▼◄►]/g)].length
  return { ...out, direction: dir, arrowGlyphs, text }
}

/**
 * Counts the grid's edge ends whose face is the hints' face (matched by from/to, in order).
 * Each end that differs is listed in `misses` (`ascii-topology.ts --misses`).
 */
export function compareFaces(
  grid: GridRender['edges'],
  hints: AsciiLayoutHints,
  misses: string[] = [],
): Counts {
  const c = emptyCounts()
  const used = new Set<number>()
  for (const h of hints.edges) {
    const i = grid.findIndex(
      (g, k) => !used.has(k) && g.from === h.from && g.to === h.to,
    )
    if (i < 0) continue
    used.add(i)
    for (const [end, want, got] of [
      ['start', h.start.face, grid[i]!.start],
      ['end', h.end.face, grid[i]!.end],
    ] as const) {
      c.faceEnds++
      if (got.includes(want)) c.faceOk++
      else
        misses.push(
          `${h.from}->${h.to} #${i} ${end}: ELK ${want}, grid ${got.join('/')}`,
        )
    }
  }
  return c
}

/**
 * Self-loops against drawn hooks. Mermaid draws one hook per self-loop edge
 * (duplicates nest), so a node with N loops should show N distinct paths; two
 * loops routed onto one path draw as one hook, and `compareFaces` cannot see
 * it (it scores a face per end, and the duplicates share their faces).
 */
export function compareLoops(grid: GridRender['edges']): Counts {
  const c = emptyCounts()
  const hooks = new Map<string, Set<string>>()
  for (const g of grid) {
    if (g.from !== g.to) continue
    c.loops++
    const set = hooks.get(g.from) ?? new Set<string>()
    set.add(g.path ?? '')
    hooks.set(g.from, set)
  }
  for (const set of hooks.values()) c.loopHooks += set.size
  return c
}

/** A bend this close to the gap's middle has no side. */
const BEND_TIE = 0.05
/** The drawing must sit at the middle too: mermaid draws it exactly there. */
const BEND_TIE_DRAWN = 0.05

/**
 * Edge ends that share one arrowhead cell. `compareFaces` scores a face per
 * end, so several edges landing on one cell of a face pass it while mermaid
 * draws each at its own position. Per target node and hinted face (self-loops
 * are `compareLoops`'s), the want is the distinct hint ranks; the got is the
 * distinct drawn end cells, capped at the want. Also the arrowhead glyphs
 * drawn against the arrowheads the edges carry.
 */
export function compareEnds(
  grid: GridRender['edges'],
  hints: AsciiLayoutHints,
  arrowGlyphs: number,
  bendMisses: string[] = [],
): Counts {
  const c = emptyCounts()
  const used = new Set<number>()
  const groups = new Map<string, { ranks: Set<number>; cells: Set<string> }>()
  for (const h of hints.edges) {
    const i = grid.findIndex(
      (g, k) => !used.has(k) && g.from === h.from && g.to === h.to,
    )
    if (i < 0) continue
    used.add(i)
    if (h.from === h.to || !grid[i]!.endCell) continue
    const key = `${h.to}|${h.end.face}`
    const grp = groups.get(key) ?? { ranks: new Set(), cells: new Set() }
    grp.ranks.add(h.end.order)
    grp.cells.add(grid[i]!.endCell!)
    groups.set(key, grp)
  }
  for (const { ranks, cells } of groups.values()) {
    c.endCellsWant += ranks.size
    c.endCells += Math.min(ranks.size, cells.size)
  }
  used.clear()
  for (const h of hints.edges) {
    const i = grid.findIndex(
      (g, k) => !used.has(k) && g.from === h.from && g.to === h.to,
    )
    if (i < 0) continue
    used.add(i)
    const drawn = grid[i]!.bend
    if (h.bend === undefined || drawn === undefined) continue
    c.bends++
    // A hint at the gap's middle (where mermaid@12.3.0 bends a lone Z) has no
    // side: the drawing is right when it stays near the middle.
    const middle = Math.abs(h.bend - 0.5) < BEND_TIE
    if (
      middle
        ? Math.abs(drawn - 0.5) <= BEND_TIE_DRAWN
        : h.bend < 0.5 === drawn < 0.5
    )
      c.bendOk++
    else
      bendMisses.push(
        `${h.from}->${h.to} #${i}: ELK bend ${h.bend.toFixed(2)}, grid ${drawn.toFixed(2)}`,
      )
  }
  c.arrowsWant = grid.reduce((n, g) => n + g.arrows, 0)
  c.arrows = arrowGlyphs
  return c
}

/** A run across the flow axis: where it lies (0..1 of the first-to-last span) and how long it is. */
export interface Run {
  at: number
  len: number
}

/** A canvas cell, or a point of mermaid's route in px. */
export interface Cell {
  x: number
  y: number
}

/**
 * A cross-axis run of mermaid's shorter than this (px) is no bend: half a cell is the
 * least a grid can show (the provider's `MIN_FAN_RUN`). mermaid@12.3.0 draws many
 * straight strokes with a jog of under a pixel, which read as bends without it.
 */
export const MIN_REAL_RUN = 8

const RUN_TOLERANCE = 0.5

/**
 * Every cross-axis run of a route in path order, positioned like `bendOf`
 * (`undefined`: no flow span, or no run). A Z has one; a U has two.
 */
export function runsOf(
  points: { x: number; y: number }[],
  horizontal: boolean,
  /** Runs shorter than this are left out (`MIN_REAL_RUN` for mermaid's routes). */
  minLen = 0,
): Run[] | undefined {
  const [m, c] = horizontal ? (['x', 'y'] as const) : (['y', 'x'] as const)
  const from = points[0]![m]
  const span = points[points.length - 1]![m] - from
  if (Math.abs(span) < RUN_TOLERANCE) return undefined
  const runs: Run[] = []
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!
    const b = points[i]!
    const len = Math.abs(b[c] - a[c])
    if (Math.abs(b[m] - a[m]) < RUN_TOLERANCE && len > 0 && len >= minLen)
      runs.push({
        at: Math.min(1, Math.max(0, (a[m] - from) / span)),
        len,
      })
  }
  return runs.length ? runs : undefined
}

/**
 * The drawn run that stands for real mermaid's longest one. Where real has one
 * run (a Z) it is the drawn longest; where real has several (a U) it is the
 * drawn run in the same place in the path (first, last), so the side does not
 * flip with which of the two runs is longer in our drawing.
 */
export function sameRun(real: Run[], drawn: Run[]): Run {
  const longest = (r: Run[]): number =>
    r.reduce((best, x, i) => (x.len > r[best]!.len ? i : best), 0)
  const i = longest(real)
  if (real.length > 1 && i === 0) return drawn[0]!
  if (real.length > 1 && i === real.length - 1) return drawn[drawn.length - 1]!
  return drawn[longest(drawn)]!
}

/**
 * Bend sides against real mermaid's route per edge (`real[h.index]`, in the
 * hints' edge order; points in SVG orientation). Self-loops are left out
 * (their longest run is a hook, not a Z). A real bend within `BEND_TIE` of the
 * middle needs a drawn one within `BEND_TIE_DRAWN` of it, else the same side.
 */
export function compareRealBends(
  grid: GridRender['edges'],
  hints: AsciiLayoutHints,
  real: ({ x: number; y: number }[] | undefined)[],
  horizontal: boolean,
  misses: string[] = [],
): Counts {
  const c = emptyCounts()
  const used = new Set<number>()
  for (const h of hints.edges) {
    const i = grid.findIndex(
      (g, k) => !used.has(k) && g.from === h.from && g.to === h.to,
    )
    if (i < 0) continue
    used.add(i)
    if (h.from === h.to) continue
    const rr = real[h.index] && runsOf(real[h.index]!, horizontal, MIN_REAL_RUN)
    const dr = grid[i]!.runs
    if (!rr || !dr) continue
    const want = rr.reduce((b, x) => (x.len > b.len ? x : b)).at
    const got = sameRun(rr, dr).at
    c.realBends++
    if (
      Math.abs(want - 0.5) < BEND_TIE
        ? Math.abs(got - 0.5) <= BEND_TIE_DRAWN
        : want < 0.5 === got < 0.5
    )
      c.realBendOk++
    else
      misses.push(
        `${h.from}->${h.to} #${i}: real bend ${want.toFixed(2)}, grid ${got.toFixed(2)}`,
      )
  }
  return c
}

/** Flowcharts only: state and ER diagrams have no edge-for-edge counterpart in mermaid's flowchart render. */
export const isFlowchart = (src: string): boolean =>
  /^\s*(flowchart|graph)\s/m.test(src.replace(/^---[\s\S]*?---/, '').trim())

/**
 * Real mermaid's edges with the nodes each runs between. `oracleLayout` reads
 * them out of the edge's DOM id (`L_A_B_0`). An edge with an id of its own
 * (`e1@-->`) has no endpoints in it, and an id whose node ids hold `_` or `-`
 * can split in the wrong place: mermaid emits edges in source order, so such an
 * edge takes the endpoints of the parsed edge at its position, as does any edge
 * whose id spells that parsed edge.
 */
export function realEnds<T extends { id: string; from: string; to: string }>(
  real: readonly T[],
  parsed: readonly { source: string; target: string }[],
): T[] {
  return real.map((e, i) => {
    const at = parsed[i]
    const spelt =
      at !== undefined &&
      ['_', '-'].some((sep) =>
        e.id.startsWith(`L${sep}${at.source}${sep}${at.target}${sep}`),
      )
    return at && (spelt || e.from === '?')
      ? { ...e, from: at.source, to: at.target }
      : e
  })
}

/**
 * Real mermaid's route for each hint, indexed by `AsciiEdgeHint.index` as
 * `compareRealBends` reads it. A hint is paired with the real edge of the same
 * source and target, the k-th hint of a pair with the k-th real edge of that
 * pair, each list in its own order. Not by position: the provider lists edges
 * in the layout's order, which puts self-loops last, and mermaid emits them in
 * source order, so a self-loop declared first shifted every later pairing by
 * one. A hint with no such real edge has no route (it is counted unscored).
 */
export function routesByHint(
  hints: AsciiLayoutHints,
  real: readonly { from: string; to: string; pts: [number, number][] }[],
): ({ x: number; y: number }[] | undefined)[] {
  const queue = new Map<string, { x: number; y: number }[][]>()
  for (const e of real) {
    const key = `${e.from}\0${e.to}`
    queue.set(key, [
      ...(queue.get(key) ?? []),
      e.pts.map(([x, y]) => ({ x, y })),
    ])
  }
  const routes: ({ x: number; y: number }[] | undefined)[] = []
  for (const h of hints.edges)
    routes[h.index] = queue.get(`${h.from}\0${h.to}`)?.shift()
  return routes
}

/** Counts against mermaid's own layout that the hint-based `Counts` cannot give (see `compareReal`). */
export interface RealCounts {
  /** Non-loop edges with a route in both drawings. */
  shapes: number
  /** Of those, straight in both or bent in both (mermaid's runs of `MIN_REAL_RUN` or more). */
  shapeOk: number
  /** Edge ends whose face mermaid's route gives. */
  realFaceEnds: number
  realFaceOk: number
  /** Pairs of ends on one face that mermaid puts at two positions. */
  portPairs: number
  /** Of those, drawn on two cells in mermaid's order. */
  portOk: number
  /** Pairs of drawn edges whose paths cross. */
  crossings: number
  /** Pairs of mermaid's routes that cross. */
  realCrossings: number
  /** Pairs of drawn edges, not of one bundle, that share a run of a cell or more: one hides the other. */
  stacked: number
  /** Drawn edges hidden along their whole length (`hiddenEdges`). */
  hidden: number
  /** Edge labels drawn. */
  labels: number
  /** Of those, against a path corner on their row or over the strokes of two edges. */
  labelBad: number
  /** Words of edge labels missing from the text, plus arrowheads not drawn (`lostText`). */
  lostText: number
}

export const emptyRealCounts = (): RealCounts => ({
  shapes: 0,
  shapeOk: 0,
  realFaceEnds: 0,
  realFaceOk: 0,
  portPairs: 0,
  portOk: 0,
  crossings: 0,
  realCrossings: 0,
  stacked: 0,
  hidden: 0,
  labels: 0,
  labelBad: 0,
  lostText: 0,
})

type Seg = { a: Cell; b: Cell }
/**
 * The straight runs of a path. A point in the middle of a run is dropped: a
 * crossing at that very point is inside neither half, and would go uncounted.
 */
const segsOf = (pts: Cell[]): Seg[] => {
  const out: Seg[] = []
  for (const [i, b] of pts.slice(1).entries()) {
    const a = pts[i]!
    if (a.x === b.x && a.y === b.y) continue
    const last = out.at(-1)
    const on =
      last &&
      Math.sign(last.b.x - last.a.x) === Math.sign(b.x - a.x) &&
      Math.sign(last.b.y - last.a.y) === Math.sign(b.y - a.y) &&
      (a.x === b.x || a.y === b.y)
    if (on) last.b = b
    else out.push({ a, b })
  }
  return out
}

/**
 * Crossings and stacked runs of the drawn paths, as pairs of edges, from the
 * cells the paths run through and not from the text: a crossing of two line
 * styles is often drawn with no `┼`, and an edge under another has no glyph
 * at all. Self-loops and the edges of one bundle are left out.
 */
export function drawnGeometry(edges: GridRender['edges']): {
  crossings: number
  stacked: number
} {
  let crossings = 0
  let stacked = 0
  const drawn = edges.filter((e) => e.pts && e.from !== e.to)
  for (let i = 0; i < drawn.length; i++) {
    for (let j = i + 1; j < drawn.length; j++) {
      const [p, q] = [drawn[i]!, drawn[j]!]
      if (p.bundle && p.bundle === q.bundle) continue
      let cross = false
      let over = false
      for (const s of segsOf(p.pts!)) {
        for (const u of segsOf(q.pts!)) {
          const sh = s.a.y === s.b.y
          if (sh !== (u.a.y === u.b.y)) {
            const [h, v] = sh ? [s, u] : [u, s]
            const x = v.a.x
            const y = h.a.y
            if (
              x > Math.min(h.a.x, h.b.x) &&
              x < Math.max(h.a.x, h.b.x) &&
              y > Math.min(v.a.y, v.b.y) &&
              y < Math.max(v.a.y, v.b.y)
            )
              cross = true
          } else if (sh ? s.a.y === u.a.y : s.a.x === u.a.x) {
            const k = sh ? 'x' : 'y'
            const shared =
              Math.min(Math.max(s.a[k], s.b[k]), Math.max(u.a[k], u.b[k])) -
              Math.max(Math.min(s.a[k], s.b[k]), Math.min(u.a[k], u.b[k]))
            if (shared >= 1) over = true
          }
        }
      }
      if (cross) crossings++
      if (over) stacked++
    }
  }
  return { crossings, stacked }
}

/** Every cell a path runs through, as `x,y`. */
function cellsOf(pts: Cell[]): Set<string> {
  const out = new Set<string>()
  for (const { a, b } of segsOf(pts)) {
    const [dx, dy] = [b.x - a.x, b.y - a.y]
    // Counted, not "until it meets b": a slanted stroke would never meet it.
    const steps = Math.max(Math.abs(dx), Math.abs(dy))
    for (let k = 0; k <= steps; k++)
      out.add(
        `${a.x + Math.round((dx * k) / steps)},${a.y + Math.round((dy * k) / steps)}`,
      )
  }
  return out
}

/**
 * Edges hidden along their whole length: every cell of the path is also another
 * edge's (one or several), so no reader can tell the edge is there. An edge that
 * shares only a stub or a trunk is a stacked run (`drawnGeometry`), not hidden.
 * Self-loops and the edges of one bundle are left out, as there.
 */
export function hiddenEdges(edges: GridRender['edges']): number {
  const drawn = edges
    .filter((e) => e.pts && e.from !== e.to)
    .map((e) => ({ bundle: e.bundle, cells: cellsOf(e.pts!) }))
  return drawn.filter(
    (e) =>
      e.cells.size > 0 &&
      [...e.cells].every((at) =>
        drawn.some(
          (o) =>
            o !== e && !(e.bundle && e.bundle === o.bundle) && o.cells.has(at),
        ),
      ),
  ).length
}

/** Pairs of mermaid's routes (px, any angle) that cross; a shared port is no crossing. */
export function routeCrossings(routes: Cell[][]): number {
  const side = (p: Cell, q: Cell, r: Cell): number =>
    Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x))
  const toward = (a: Cell, b: Cell): Cell => {
    const l = Math.hypot(b.x - a.x, b.y - a.y)
    const by = Math.min(1, l / 2) / l
    return { x: a.x + (b.x - a.x) * by, y: a.y + (b.y - a.y) * by }
  }
  // A route is shortened by a pixel (half a short leg) where it meets its nodes, so two
  // that share a port do not count. Not at its corners: a sub-pixel jog would turn over.
  const trimmed = (route: Cell[]): Seg[] => {
    const legs = segsOf(route)
    return legs.map(({ a, b }, i) => ({
      a: i === 0 ? toward(a, b) : a,
      b: i === legs.length - 1 ? toward(b, a) : b,
    }))
  }
  const hit = (s: Seg, u: Seg): boolean =>
    side(s.a, s.b, u.a) * side(s.a, s.b, u.b) < 0 &&
    side(u.a, u.b, s.a) * side(u.a, u.b, s.b) < 0
  let n = 0
  for (let i = 0; i < routes.length; i++)
    for (let j = i + 1; j < routes.length; j++) {
      const us = trimmed(routes[j]!)
      if (trimmed(routes[i]!).some((s) => us.some((u) => hit(s, u)))) n++
    }
  return n
}

/**
 * Edge labels that touch a path corner on their own row (`lb3└`, `└call━`: no
 * stroke cell between, #3346) or lie over the strokes of two edges. It does not
 * see a label beside the wrong edge's stroke: a label rectangle names no edge.
 */
export function labelProblems(grid: GridRender): {
  labels: number
  labelBad: number
} {
  const key = (x: number, y: number): string => `${x},${y}`
  const corners = new Set<string>()
  const owners = new Map<string, Set<number>>()
  grid.edges.forEach((e, i) => {
    if (!e.pts) return
    e.pts.slice(1, -1).forEach((p, k) => {
      const [a, b] = [e.pts![k]!, e.pts![k + 2]!]
      if ((a.x === p.x) !== (p.x === b.x) || (a.y === p.y) !== (p.y === b.y))
        corners.add(key(p.x, p.y))
    })
    for (const at of cellsOf(e.pts))
      owners.set(at, (owners.get(at) ?? new Set()).add(i))
  })
  const rects = grid.labels ?? []
  let labelBad = 0
  for (const r of rects) {
    const under = new Set<number>()
    let corner = false
    for (let y = r.y0; y <= r.y1; y++) {
      if (corners.has(key(r.x0 - 1, y)) || corners.has(key(r.x1 + 1, y)))
        corner = true
      for (let x = r.x0; x <= r.x1; x++)
        for (const o of owners.get(key(x, y)) ?? []) under.add(o)
    }
    if (corner || under.size > 1) labelBad++
  }
  return { labels: rects.length, labelBad }
}

/**
 * Text the drawing lost: edge labels of the source that are not in the drawn
 * text, and arrowheads short of the edges that carry one. Labels are looked for
 * word by word, as a label can wrap or break (`<br/>`): tags, entities and icon
 * names are not text, and a word is what `\w+` matches.
 */
export function lostText(
  labels: (string | undefined)[],
  text: string,
  arrowsWant: number,
  arrowGlyphs: number,
  /** Node labels: not counted when missing, but a word inside one is not an edge's. */
  nodeLabels: string[] = [],
): number {
  const wordsOf = (l = ''): string[] =>
    l.replace(/<[^>]*>|[&#]\w+;|\bfa[a-z]?:[\w-]+/g, ' ').match(/\w+/g) ?? []
  const words = [
    ...labels.flatMap(wordsOf).map((word) => ({ word, edge: true })),
    ...nodeLabels.flatMap(wordsOf).map((word) => ({ word, edge: false })),
  ].sort((a, b) => b.word.length - a.word.length)
  let lost = Math.max(0, arrowsWant - arrowGlyphs)
  // Longest first, each taking its place in the text: `ab` is not drawn because `abcd`
  // is, while two labels drawn end to end (`abcd` for `ab` and `cd`) are both there.
  let left = text
  for (const { word, edge } of words) {
    const at = left.indexOf(word)
    if (at >= 0) left = `${left.slice(0, at)}\0${left.slice(at + word.length)}`
    else if (edge) lost++
  }
  return lost
}

/**
 * The sides a self-loop leaves its node by and comes back from, by the way its first
 * and last legs run. Not by where they end: on a decision both ends are on slants,
 * which belong to two sides each.
 */
export function hookSides(route: Cell[]): [AsciiFace, AsciiFace] | undefined {
  const legs = segsOf(route)
  const first = legs[0]
  const last = legs.at(-1)
  if (!first || !last) return undefined
  const side = (from: Cell, to: Cell): AsciiFace => {
    const [dx, dy] = [to.x - from.x, to.y - from.y]
    return Math.abs(dx) >= Math.abs(dy)
      ? dx < 0
        ? 'L'
        : 'R'
      : dy < 0
        ? 'T'
        : 'B'
  }
  return [side(first.a, first.b), side(last.b, last.a)]
}

/**
 * The drawn edges against mermaid's own layout, read as hints (`buildHints` on
 * mermaid's boxes and routes, so a face and an order along it mean what they
 * mean for the provider): straight or bent, the face of each end, and the
 * order of the ends on a face. `grid` ends are in the drawn frame, which is
 * mirrored along x for RL and along y for BT.
 */
export function compareReal(
  grid: GridRender['edges'],
  real: AsciiLayoutHints,
  routes: (Cell[] | undefined)[],
  dir: string,
): RealCounts {
  const c = emptyRealCounts()
  const horizontal = dir === 'LR' || dir === 'RL'
  const used = new Set<number>()
  const faces = new Map<string, { order: number; at: number }[]>()
  for (const h of real.edges) {
    const i = grid.findIndex(
      (g, k) => !used.has(k) && g.from === h.from && g.to === h.to,
    )
    if (i < 0) continue
    used.add(i)
    const g = grid[i]!
    if (h.from === h.to) {
      // A hook has no flow, so no shape or order; the side it hangs on is read.
      const hook = routes[h.index] && hookSides(routes[h.index]!)
      if (!hook) continue
      c.realFaceEnds += 2
      c.realFaceOk +=
        Number(g.start.includes(hook[0])) + Number(g.end.includes(hook[1]))
      continue
    }
    const route = routes[h.index]
    if (route) {
      c.shapes++
      const bent = runsOf(route, horizontal, MIN_REAL_RUN) !== undefined
      // A frame edge's shape is what shows outside the frame, where mermaid's route starts.
      const runs = g.wall ? runsOf(g.wall.pts, horizontal) : g.runs
      if (bent === (runs !== undefined)) c.shapeOk++
    }
    const cells = g.path
      ? (JSON.parse(g.path) as { start?: Cell; end?: Cell } | undefined)
      : undefined
    for (const [want, got, node, cell] of [
      [
        h.start,
        g.wall?.start ? [g.wall.start.face] : g.start,
        h.from,
        g.wall?.start?.cell ?? cells?.start,
      ],
      [
        h.end,
        g.wall?.end ? [g.wall.end.face] : g.end,
        h.to,
        g.wall?.end?.cell ?? cells?.end,
      ],
    ] as const) {
      c.realFaceEnds++
      if (!got.includes(want.face)) continue
      c.realFaceOk++
      if (!cell) continue
      const along = want.face === 'T' || want.face === 'B'
      const mirrored = along ? dir === 'RL' : dir === 'BT'
      const at = (along ? cell.x : cell.y) * (mirrored ? -1 : 1)
      const key = `${node}|${want.face}`
      faces.set(key, [...(faces.get(key) ?? []), { order: want.order, at }])
    }
  }
  for (const ends of faces.values())
    for (let a = 0; a < ends.length; a++)
      for (let b = a + 1; b < ends.length; b++) {
        if (ends[a]!.order === ends[b]!.order) continue
        c.portPairs++
        if (
          Math.sign(ends[a]!.order - ends[b]!.order) ===
          Math.sign(ends[a]!.at - ends[b]!.at)
        )
          c.portOk++
      }
  return c
}

/**
 * Every measure against real mermaid for one flowchart source (`session`,
 * headless Chromium): `compareRealBends`, `compareReal`, and the drawn paths'
 * crossings against mermaid's. `unscored` counts hint edges real has no route
 * for, so a shortfall is visible rather than silently passing.
 */
export async function measureRealBends(
  source: string,
  session: RealMermaidSession,
  id: string,
  misses: string[] = [],
  /** Test seam: where the real routes come from. */
  oracle: typeof oracleLayout = oracleLayout,
  /** As `readGrid`'s. */
  bare?: boolean,
): Promise<Counts & RealCounts & { unscored: number; text: string }> {
  const grid = readGrid(source, bare)
  const { edges, direction } = grid
  const parsed = parseMermaid(source)
  const hints = asciiLayoutProvider.graph!(parsed)!
  const real = await oracle(session, source, id)
  const named = realEnds(real.edges, parsed.edges)
  const routes = routesByHint(hints, named)
  const c = compareRealBends(
    edges,
    hints,
    routes,
    direction === 'LR' || direction === 'RL',
    misses,
  )
  // A self-loop's route too: the side it hangs on is scored from it.
  const unscored = hints.edges.filter((h) => !routes[h.index]).length
  const path = (e: { pts: [number, number][] }): Cell[] =>
    e.pts.map(([x, y]) => ({ x, y }))
  // mermaid's layout in the provider's hint shape: `index` is the position in `named`.
  const realHints = buildHints(
    real.nodes.map((n) => ({
      id: n.id,
      cx: n.x,
      cy: n.y,
      w: n.w,
      h: n.h,
      diamond: parsed.nodes.get(n.id)?.shape === 'diamond',
    })),
    named.map((e) => ({ from: e.from, to: e.to, points: path(e) })),
    parsed.direction,
    // mermaid@12.3.0 ends such a route on the frame, so its face and order are the frame's.
    (real.groups ?? []).map((f) => ({
      id: f.id,
      cx: f.x,
      cy: f.y,
      w: f.w,
      h: f.h,
    })),
  )
  return {
    ...c,
    ...compareReal(edges, realHints, named.map(path), direction),
    ...drawnGeometry(edges),
    hidden: hiddenEdges(edges),
    realCrossings: routeCrossings(
      named.filter((e) => e.from !== e.to).map(path),
    ),
    ...labelProblems(grid),
    lostText: lostText(
      parsed.edges.map((e) => e.label),
      grid.text,
      edges.reduce((n, e) => n + e.arrows, 0),
      grid.arrowGlyphs,
      [...parsed.nodes.values()].map((n) => n.label),
    ),
    unscored,
    text: grid.text,
  }
}

export const pct = (a: number, b: number): string =>
  `${a}/${b} (${b ? ((100 * a) / b).toFixed(1) : '-'}%)`

/**
 * The gate lines scored against real mermaid for flowchart `list` entries,
 * `bend sides (real)` first. Real mermaid needs headless Chromium; without it
 * the one line says SKIPPED, it never reads as a pass. `unscored` and render
 * failures are shown on the first line.
 */
export async function realLines(
  list: { title: string; source: string }[],
  /** Test seams: how the real session starts and where its routes come from. */
  start: () => Promise<RealMermaidSession> = startRealMermaid,
  oracle: typeof oracleLayout = oracleLayout,
): Promise<string[]> {
  let session: RealMermaidSession
  try {
    session = await start()
  } catch (err) {
    return [
      `bend sides (real) SKIPPED: headless Chromium unavailable (${String(err).split('\n')[0]}); run \`pnpm exec playwright install chromium\``,
    ]
  }
  let ok = 0
  let n = 0
  let unscored = 0
  let failed = 0
  const t = emptyRealCounts()
  let above = 0
  let stackedIn = 0
  for (const [k, e] of list.filter((e) => isFlowchart(e.source)).entries()) {
    const misses: string[] = []
    try {
      const c = await measureRealBends(
        e.source,
        session,
        `rb${k}`,
        misses,
        oracle,
      )
      ok += c.realBendOk
      n += c.realBends
      unscored += c.unscored
      for (const f of Object.keys(t) as (keyof RealCounts)[]) t[f] += c[f]
      if (c.crossings > c.realCrossings) above++
      if (c.stacked > 0) stackedIn++
    } catch (err) {
      failed++
      console.error(
        `bend sides (real): ${e.title}: ${String(err).slice(0, 100)}`,
      )
    }
    for (const l of missLines(
      `${e.title} (real)`,
      misses,
      process.argv.includes('--bend-misses'),
    ))
      console.log(l)
  }
  await session.close()
  return [
    `bend sides (real, mermaid@12.3.0, flowcharts, self-loops excluded) ${pct(ok, n)}` +
      (unscored || failed
        ? ` [UNSCORED: ${unscored} edges without a real route, ${failed} samples failed to render]`
        : ''),
    `straight or bent (real, runs of ${MIN_REAL_RUN}px or more) ${pct(t.shapeOk, t.shapes)}`,
    `edge-end faces (real) ${pct(t.realFaceOk, t.realFaceEnds)}`,
    `port order (real, pairs of ends on one face) ${pct(t.portOk, t.portPairs)}`,
    `path crossings (pairs of edges): drawn ${t.crossings}, mermaid ${t.realCrossings}, ${above} samples above mermaid`,
    `stacked runs (two edges on the same cells): ${t.stacked} pairs in ${stackedIn} samples, ${t.hidden} edges hidden whole`,
    `edge labels against a corner or over two strokes: ${t.labelBad} of ${t.labels}`,
    `text lost (words of edge labels, arrowheads): ${t.lostText}`,
  ]
}

/** The `bend sides (real)` gate line alone (the first of `realLines`). */
export async function realBendLine(
  ...args: Parameters<typeof realLines>
): Promise<string> {
  return (await realLines(...args))[0]!
}

const ER_RE = /^\s*erDiagram/m
export const isEr = (src: string): boolean =>
  ER_RE.test(src.replace(/^---[\s\S]*?---/, '').trim())

/** Every ASCII fork-fix entry plus the subgraph frame merge, flowchart/state/ER. */
export const inScope = (id: string): boolean =>
  id.startsWith('ascii-') ||
  id.startsWith('er-ascii-') ||
  id === 'subgraph-frame-merge'
export const isGraph = (src: string): boolean =>
  isEr(src) ||
  /^\s*(flowchart|graph|stateDiagram)/m.test(
    src.replace(/^---[\s\S]*?---/, '').trim(),
  )

/** Entity boxes read off drawn ER text: a `┌──┐` top border over a row holding the entity's label. */
export function readErText(
  text: string,
  labels: Record<string, string>,
): Record<string, Spot> {
  const rows = text.split('\n').map((l) => Array.from(l))
  const out: Record<string, Spot> = {}
  rows.forEach((row, y) => {
    for (const m of row.join('').matchAll(/┌─+┐/g)) {
      const a = Array.from(row.join('').slice(0, m.index)).length
      const w = Array.from(m[0]).length
      const name = (rows[y + 1] ?? [])
        .slice(a + 1, a + w - 1)
        .join('')
        .trim()
      const id = Object.keys(labels).find((k) => labels[k] === name)
      if (id && !out[id]) out[id] = { main: y, cross: a + w / 2, size: w }
    }
  })
  return out
}

/**
 * ER measure: entities as nodes, the provider's ER hints (ELK layer, order,
 * centre) as the reference, the drawn box rows and centres as the grid. Only
 * the top-down stacking has layers: `direction LR/RL` packs one row, no hints.
 */
export function measureEr(
  source: string,
  /** Test seam: what the grid is fed instead of the true hints (the reference stays true). */
  feed: (h: AsciiLayoutHints) => AsciiLayoutHints = (h) => h,
): Counts {
  let seen:
    | { labels: Record<string, string>; hints?: AsciiLayoutHints }
    | undefined
  registerAsciiLayout({
    er: (d) => {
      const hints = asciiLayoutProvider.er!(d)!
      seen = {
        labels: Object.fromEntries(d.entities.map((e) => [e.id, e.label])),
        hints,
      }
      return feed(hints)
    },
  })
  const text = renderMermaidASCII(source)
  if (!seen?.hints) return emptyCounts()
  const grid = readErText(text, seen.labels)
  const elk: Record<string, Spot> = {}
  for (const [id, h] of seen.hints.nodes)
    elk[id] = { main: h.layer * 1000, cross: h.cross, size: h.size }
  return compareSpots(elk, grid)
}

/** `--misses` output: the sample's title, then each edge end whose face differs from ELK's. */
export const missLines = (
  title: string,
  misses: string[],
  enabled: boolean,
): string[] =>
  enabled && misses.length > 0
    ? [`  ${title}`, ...misses.map((m) => `    ${m}`)]
    : []

/**
 * Full measure for one flowchart/state/ER source: grid versus ELK. With a
 * `title` and `--misses` on the command line it lists the face misses too.
 */
export function measureSample(source: string, title = ''): Counts {
  if (isEr(source)) return measureEr(source)
  const misses: string[] = []
  const parsed = parseMermaid(source)
  const { spots, edges, direction, arrowGlyphs } = readGrid(source)
  // ELK stays in SVG orientation; the grid side was mirrored to match it.
  // Layers are the provider's hint layers (the grouping `buildHints` uses, which
  // handles a diamond beside shorter boxes); `main` is spaced so they never fall
  // within the layer tolerance. The provider failing is a hard error here.
  // Positions are the hints' own: the layout the provider reads them from, which
  // for a graph with a cluster-exit fan is mermaid's sizes, not the legacy ones (#3233).
  const hints = asciiLayoutProvider.graph!(parsed)!
  const rev = direction === 'RL' || direction === 'BT'
  const elk: Record<string, Spot> = {}
  for (const [id, { layer, cross, size }] of hints.nodes)
    elk[id] = { main: (rev ? -layer : layer) * 1000, cross, size }
  const c = compareSpots(elk, spots)
  const faces = compareFaces(edges, hints, misses)
  const enabled = process.argv.includes('--misses')
  for (const l of missLines(title, misses, enabled)) console.log(l)
  const bendMisses: string[] = []
  const ends = compareEnds(edges, hints, arrowGlyphs, bendMisses)
  for (const l of missLines(
    title,
    bendMisses,
    process.argv.includes('--bend-misses'),
  ))
    console.log(l)
  return addCounts(addCounts(addCounts(c, faces), compareLoops(edges)), ends)
}

/** A sample is exact when every layer and in-layer-order pair agrees and every self-loop has its own hook. */
export const isExact = (c: Counts): boolean =>
  c.layerOk === c.layerPairs &&
  c.orderOk === c.orderPairs &&
  c.loopHooks === c.loops

/** One report line: layers and order, plus alignment and faces when `all`. */
export const describeSample = (
  title: string,
  c: Counts,
  all: boolean,
): string =>
  `layer ${c.layerOk}/${c.layerPairs} order ${c.orderOk}/${c.orderPairs}` +
  (all
    ? ` align ${c.alignOk}/${c.layerPairs} faces ${c.faceOk}/${c.faceEnds}`
    : '') +
  (c.loopHooks < c.loops ? ` self-loop hooks ${c.loopHooks}/${c.loops}` : '') +
  (c.endCells < c.endCellsWant
    ? ` end cells ${c.endCells}/${c.endCellsWant}`
    : '') +
  (c.arrows !== c.arrowsWant ? ` arrowheads ${c.arrows}/${c.arrowsWant}` : '') +
  (c.bendOk < c.bends ? ` bends ${c.bendOk}/${c.bends}` : '') +
  `  ${title}`

/** `source` redrawn in the flow direction after `--dir` (none: unchanged); a state diagram gets a `direction` line. */
export function redirectDirection(source: string): string {
  const at = process.argv.indexOf('--dir')
  const dir = at < 0 ? undefined : process.argv[at + 1]
  if (!dir) return source
  if (/^\s*stateDiagram/m.test(source)) {
    return source.replace(
      /^(\s*stateDiagram[^\n]*\n)(\s*direction \w+\n)?/m,
      `$1direction ${dir}\n`,
    )
  }
  return source.replace(/^(\s*(?:graph|flowchart))\s+\w+/m, `$1 ${dir}`)
}

/**
 * Duplicate self-loops on a node inside a subgraph (#2913 bullet 1): mermaid@12.3.0
 * nests one hook per loop there too. Generated per flow direction, labelled and
 * not, with other members and edges in the frame, on a decision, and in nested
 * frames. Scored apart from the gallery so its totals stay comparable.
 */
export function subgraphLoopCases(
  dirs: readonly string[] = ['TD', 'LR', 'RL', 'BT'],
): { title: string; source: string }[] {
  const out: { title: string; source: string }[] = []
  for (const d of dirs) {
    const f = `flowchart ${d}\n`
    const add = (title: string, body: string): number =>
      out.push({ title: `${d} ${title}`, source: f + body })
    add(
      '2 loops, lone member',
      '  subgraph S\n    a["a"]\n    a --> a\n    a --> a\n  end',
    )
    add(
      '3 loops, lone member',
      '  subgraph S\n    a["a"]\n    a --> a\n    a --> a\n    a --> a\n  end',
    )
    add(
      '2 loops, with a neighbour and an edge',
      '  subgraph S\n    a["a"]\n    b["b"]\n    a --> b\n    b --> b\n    b --> b\n  end',
    )
    add(
      '2 labelled loops',
      '  subgraph S\n    a["a"]\n    a -->|x| a\n    a -->|y| a\n  end',
    )
    add(
      '2 loops on a decision',
      '  subgraph S\n    d{"x"}\n    d --> d\n    d --> d\n  end',
    )
    add(
      '2 loops in nested frames, with an outside edge',
      '  subgraph O\n    subgraph I\n      a["a"]\n      a -->|x| a\n      a -->|y| a\n    end\n    b --> a\n  end\n  c --> b',
    )
  }
  return out
}

/** Scores `subgraphLoopCases`: exact when every loop has its hook and every end its face; `lines` names the misses. */
export function scoreSubgraphLoops(all = false): {
  cases: number
  exact: number
  counts: Counts
  lines: string[]
} {
  const at = process.argv.indexOf('--dir')
  const list = subgraphLoopCases(at < 0 ? undefined : [process.argv[at + 1]!])
  let counts = emptyCounts()
  let exact = 0
  const lines: string[] = []
  for (const e of list) {
    const c = measureSample(e.source)
    counts = addCounts(counts, c)
    const ok = isExact(c) && c.faceOk === c.faceEnds
    if (ok) exact++
    if (all || !ok)
      lines.push(`subgraph loops: ${describeSample(e.title, c, true)}`)
  }
  return { cases: list.length, exact, counts, lines }
}
