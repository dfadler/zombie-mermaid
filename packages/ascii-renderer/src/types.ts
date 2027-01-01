// ============================================================================
// ASCII renderer — type definitions
//
// Ported from AlexanderGrooff/mermaid-ascii (Go).
// These types model the grid-based coordinate system, 2D text canvas,
// and graph structures used by the ASCII/Unicode renderer.
// ============================================================================

import type {
  MermaidGraph,
  MermaidSubgraph,
  NodeShape,
} from '@zombie-mermaid/core'
import type { Grid } from './grid-occupancy.ts'
import type { AsciiEdgeHint, AsciiLayoutHints } from './layout-hints.ts'

// Re-export NodeShape for convenience
export type { NodeShape }

/**
 * Shape type for ASCII rendering — maps parser shapes to ASCII renderers.
 * Most shapes from the parser are supported, with fallback to 'rectangle'.
 */
export type AsciiNodeShape = NodeShape | ClassNodeShape

/**
 * Shapes only the class diagram's LR/RL lowering (class-flow.ts) produces: a
 * multi-compartment class box, a rounded note box, and a box-less interface
 * name. They are set on the converted `AsciiNode`, never by a parser.
 */
export type ClassNodeShape = 'class-box' | 'class-note' | 'class-name'

/** Logical grid coordinate — nodes occupy 3x3 blocks on this grid. */
export interface GridCoord {
  x: number
  y: number
}

/**
 * A mutable, render-wide A* iteration budget shared across every getPath
 * call made while routing one graph's edges (see pathfinder.ts's getPath
 * and grid.ts's createMapping). Bounds total pathfinding work for the whole
 * render, independent of any single call's own per-call iteration cap.
 */
export interface PathBudget {
  remaining: number
}

/** Character-level coordinate on the 2D text canvas. */
export interface DrawingCoord {
  x: number
  y: number
}

/**
 * Direction constants model positions on a node's 3x3 grid block.
 * Each node occupies grid cells [x..x+2, y..y+2].
 * Directions are offsets into that block, used for edge attachment points.
 *
 *   (0,0) UL   (1,0) Up   (2,0) UR
 *   (0,1) Left (1,1) Mid  (2,1) Right
 *   (0,2) LL   (1,2) Down (2,2) LR
 */
export interface Direction {
  readonly x: number
  readonly y: number
}

export const Up: Direction = { x: 1, y: 0 }
export const Down: Direction = { x: 1, y: 2 }
export const Left: Direction = { x: 0, y: 1 }
export const Right: Direction = { x: 2, y: 1 }
export const UpperRight: Direction = { x: 2, y: 0 }
export const UpperLeft: Direction = { x: 0, y: 0 }
export const LowerRight: Direction = { x: 2, y: 2 }
export const LowerLeft: Direction = { x: 0, y: 2 }
export const Middle: Direction = { x: 1, y: 1 }

/** All named directions for iteration. */
export const ALL_DIRECTIONS: readonly Direction[] = [
  Up,
  Down,
  Left,
  Right,
  UpperRight,
  UpperLeft,
  LowerRight,
  LowerLeft,
  Middle,
]

/** Compare directions by value (not reference). */
export function dirEquals(a: Direction, b: Direction): boolean {
  return a.x === b.x && a.y === b.y
}

declare const cardinalDirectionBrand: unique symbol

/**
 * The 4 pure cardinal directions — Up/Down/Left/Right — the only Direction
 * values pathfinder.ts's routeEdge/tryDirectPath know how to turn into a
 * single L-shaped route (horizontal-first for Left/Right, vertical-first
 * for Up/Down). The other 5 Direction values (the four diagonals, plus
 * Middle) don't correspond to one routing axis. Direction can't
 * structurally distinguish these on its own — all 9 constants share the
 * same {x, y} shape — so this is a nominal brand: requireCardinalDirection
 * below is the only way to produce one, and it checks the actual value
 * rather than trusting a caller's claim.
 */
export type CardinalDirection = Direction & {
  readonly [cardinalDirectionBrand]: true
}

function isCardinalDirection(d: Direction): d is CardinalDirection {
  return (
    dirEquals(d, Up) ||
    dirEquals(d, Down) ||
    dirEquals(d, Left) ||
    dirEquals(d, Right)
  )
}

/**
 * Narrow a Direction into a CardinalDirection, throwing if it isn't one of
 * Up/Down/Left/Right. Mirrors requireGridCoord/requirePathBudget elsewhere
 * in this module family: the invariant that routeEdge only ever receives a
 * cardinal direction lives in caller logic spread across edge-routing.ts
 * and edge-bundling.ts, not in Direction's type, so it's checked explicitly
 * at the boundary rather than trusted silently across modules.
 */
export function requireCardinalDirection(d: Direction): CardinalDirection {
  if (!isCardinalDirection(d)) {
    throw new Error(
      `Expected a cardinal direction (Up/Down/Left/Right); got {x:${d.x}, y:${d.y}}`,
    )
  }
  return d
}

/**
 * 2D text canvas — column-major (canvas[x][y]).
 * Each cell holds a single character (or space).
 */
export type Canvas = string[][]

/** A node in the ASCII graph, positioned on the grid. */
export interface AsciiNode {
  /**
   * Columns the box is drawn off its grid cell (negative: left). A top-to-bottom
   * fan's target, which mermaid centres on its entries, not under the cluster
   * (#3372). Every stroke end at the node moves with it (port-offsets.ts).
   */
  drawOffset?: number
  /** Unique identity key — the original node ID from the parser (e.g. "A", "B"). */
  name: string
  /** Human-readable label for rendering inside the box (e.g. "Web Server"). */
  displayLabel: string
  /** Node shape from the parser (e.g. "rectangle", "diamond", "circle"). */
  shape: AsciiNodeShape
  index: number
  gridCoord: GridCoord | null
  drawingCoord: DrawingCoord | null
  drawing: Canvas | null
  drawn: boolean
  /**
   * Set by grid layout when a plain fan-in child was centered across its
   * parents' cross-axis slots (`fanInCenter`). Edge routing then leaves each
   * parent through its graph-direction face (LR: right) and joins in the gap
   * before the child, instead of exiting the parents' bottom/top faces.
   */
  fanInCentered?: boolean
  /**
   * Set by grid layout when an LR node was centred over exactly two children
   * (`centerParentsOverChildren`). Edge routing then leaves each branch
   * through the right face and enters the child's left face (#2351).
   */
  fanOutCentered?: boolean
  /**
   * Rows of `drawing` holding the label's lines (inclusive), set by drawBox.
   * Lets the BT flip restore the label's reading order exactly, rather than
   * inferring which text cells belong to one label.
   */
  labelRows?: { top: number; bottom: number }
  /** Per drawing row, columns a hexagon's diagonal takes at each end (#2164). */
  labelInsets?: number[]
  /** Right-hand columns per row when they differ from `labelInsets` (a parallelogram leans). */
  labelInsetsRight?: number[]
  /**
   * `class-name` nodes only: which end of its cell the text hugs, so it
   * sits next to the circle its edge ends in (see class-flow.ts).
   */
  textAlign?: 'start' | 'center' | 'end'
  /**
   * An empty flowchart subgraph's bare title on a vertical edge: the edge runs
   * through its row, and the text is drawn over the stroke, as in mermaid (#2784).
   */
  titleOnly?: boolean
  styleClassName: string
  styleClass: AsciiStyleClass
}

/** Style class for colored node text (ported from Go's classDef). */
export interface AsciiStyleClass {
  name: string
  styles: Record<string, string>
}

/** Edge line style for ASCII rendering. */
export type AsciiEdgeStyle = 'solid' | 'dotted' | 'thick' | 'invisible'

/**
 * Terminator drawn at an edge end instead of the plain arrowhead. `circle` and
 * `cross` come from flowchart `o--`/`x--`; the `class-*` ones from the class
 * diagram's LR/RL lowering, where the glyph also follows the way the line
 * arrives (see `markerArrowChar`).
 */
export type AsciiEdgeMarker =
  | 'circle'
  | 'cross'
  | 'class-triangle'
  | 'class-arrow'
  | 'class-diamond'
  | 'class-diamond-filled'
  | 'class-circle'

/** An edge in the ASCII graph, with a routed path. */
export interface AsciiEdge {
  from: AsciiNode
  to: AsciiNode
  text: string
  /** Index of the parsed edge this came from (some parsed edges are dropped), for layout hints. */
  parsedIndex?: number
  /**
   * Closes a cycle through a subgraph boundary (mermaid 12's
   * `orientFeedbackEdges`): layered as if it ran target -> source (#2111).
   */
  feedback?: boolean
  path: GridCoord[]
  labelLine: GridCoord[]
  startDir: Direction
  endDir: Direction
  /** Line style: solid (default), dotted (-.->) or thick (==>) */
  style: AsciiEdgeStyle
  /** Whether to render an arrowhead at the start (source end) of the edge */
  hasArrowStart: boolean
  /** Whether to render an arrowhead at the end (target end) of the edge */
  hasArrowEnd: boolean
  /**
   * Terminator shape at the source end when it's a circle/cross marker
   * (`o--`/`x--`) rather than a plain arrowhead. Undefined draws the
   * regular arrowhead glyph (per `hasArrowStart`). See issue #330.
   */
  startMarker?: AsciiEdgeMarker
  /** Terminator shape at the target end (`--o`/`--x`). See `startMarker`. */
  endMarker?: AsciiEdgeMarker
  /**
   * The first and last stroke cell as drawn (the cells the end markers
   * occupy) and the way the line travels through each. Set by `drawArrow`;
   * read by the class diagram's LR/RL cardinality pass.
   */
  /** Leave the source's right face and enter the target's left face (LR), even on a diagonal. */
  sideFaces?: boolean
  ends?: {
    start: DrawingCoord & { dir: Direction }
    end: DrawingCoord & { dir: Direction }
  }
  /** Bundle this edge belongs to (if any). Set during bundling analysis. */
  bundle?: EdgeBundle
  /**
   * For bundled edges: path from source/target to the junction point.
   * The full visual path is: pathToJunction + bundle.sharedPath (for fan-in)
   * or bundle.sharedPath + pathToJunction (for fan-out).
   */
  pathToJunction?: GridCoord[]
  /**
   * Set when this edge connects the same *pair* of nodes as one or more
   * sibling edges — either in the same direction (`A -->|One| B` and
   * `A -->|Two| B`) or, for a pair laid out side by side, in opposite
   * directions (`A -->|req| B` and `B -->|res| A`). See
   * `parallelGroupKey` in edge-routing.ts for the exact rule. This is as
   * opposed to edges that merely share one endpoint, which `bundle` above
   * already handles via fan-in/fan-out junctions.
   *
   * `index` is this edge's 0-based position within the group (declaration
   * order); `total` is the group's size. `index === 0` keeps the ordinary
   * single-edge route (determinePath's ordinary preferred/alternative
   * search), so a graph with no parallel edges renders identically to
   * before this field existed. `index > 0` routes through an offset lane
   * instead — see determinePath in edge-routing.ts — so sibling edges never
   * compute the identical path (and therefore identically-positioned,
   * mutually-corrupting labels; see #329 and #629).
   *
   * `usedOffsets` is the *same* Set object, by reference, on every edge in
   * the group (assigned once in assignParallelEdgeLanes) — the lane-offset
   * search in buildParallelLanePath can land two different lane indices on
   * the same actual offset when both have to detour around the same
   * obstacle (see that function's doc), so each successful search records
   * its chosen offset here and skips any offset a sibling already claimed,
   * keeping every lane in the group on a genuinely distinct path.
   */
  /** determinePath routed this lane-group edge between ELK's faces, so port-offsets.ts places its ports (#2902). */
  hintedLane?: boolean
  /** Routed between ELK's faces (the hint held), not the grid's own. */
  hintedFaces?: boolean
  /** One of two exits of a cluster routed straight to one target (`straightExitPair`, #3295). */
  straightExit?: boolean
  /** A later lane of a pair between neighbouring layers, on its lead's Z (`nearZLead`, #3346). */
  zLane?: boolean
  /** A Z whose two corners share a grid cell, between a crowded decision and the node in its column (`decisionColumnZ`, #3269). */
  cellZ?: boolean
  /** Routed round the far side of the node between its ends (`farSideBackRoute`, #3318). */
  farSideBack?: boolean
  /** A back stroke of a facing pair whose riser beside the target is one drawn row long (#3231). */
  denseRiser?: boolean
  /** A back edge that enters by the gutter cell below its target's bottom face, clear of a frame. */
  gutterBack?: boolean
  parallelLane?: { index: number; total: number; usedOffsets: Set<number> }
  /**
   * Flow-axis face lane plan (#2121, `assignFaceLanes`): the gutter lane slot
   * beside the column and the drawn offsets, along the flow, of the edge's
   * departure and arrival runs within their gutter rows.
   */
  faceLanePlan?: { slot: number; dep: number; arr: number }
  /**
   * One of a cluster's sibling exits into a common target that mermaid@12.3.0
   * draws round the target (`planClusterFans`): a rise beside the cluster, a run
   * over (or under) the target and a drop beside it. `slot` counts from the
   * outermost of the `count` on that side.
   */
  clusterFan?: {
    /**
     * `beside`: another exit of the cluster, which drops straight down in the rise column.
     * `jog`: the middle sibling, straight but for a one-row step (`jog`).
     * `stair`: an exit of a top-to-bottom fan, drawn from its own port with one-column steps (`stair`).
     * `slant`: a sibling whose target lies a row or more off the cluster's, one Z beside the target (`late`) or beside the cluster.
     */
    side: 'over' | 'under' | 'beside' | 'jog' | 'stair' | 'slant'
    /** A `slant` that turns in the track before the target (#3247). */
    late?: boolean
    /**
     * A `stair`'s port on the cluster wall, in columns from the face's middle, and its
     * steps: where each lies along the flow (`AsciiEdgeHint.steps`) and the columns it
     * moves. `ats` are the fan's step positions in order, one drawn row each (#3233).
     */
    stair?: {
      port: number
      moves: { at: number; dx: number }[]
      ats: number[]
      /** An exit to a node a layer past the fan's target: it drops beside the target (#3373). */
      far?: boolean
    }
    /** A `jog`'s step: down the canvas or up, beside the target (`late`) or beside the cluster. */
    jog?: {
      down: boolean
      late: boolean
      two?: boolean
      /** Where each drawn step lies along the gap (`AsciiEdgeHint.steps`), in path order (#3238). */
      ats: number[]
    }
    /**
     * Rows every exit of the fan is drawn off its port (negative: up), where the middle
     * sibling is a stair of two one-row steps: the exits are two rows apart, so the
     * whole fan moves for its exit to lie two rows from its entry (#3310).
     */
    lift?: number
    /** Rows an over or under sibling's run lies from its exit, where it is a bump beside the target, not a run round it (#3289). */
    bump?: number
    slot: number
    count: number
    /** Columns the rise moves right, past an exit that drops beside the cluster first. */
    bias: number
    /** The fan's target, whose rise column every exit of the cluster shares. */
    target: AsciiNode
  }
  /** determinePath wanted this self-loop on its top face but the first row has no room above (#2100). */
  loopTopWanted?: boolean
  /** A TD self-loop ELK hooks out of the left face, on a first column with no room beside it (#2888). */
  loopLeftWanted?: boolean
  /**
   * Set when this hooked self-loop shares its node and face with others (#2913):
   * mermaid nests them, the innermost (index 0) a hook of its own and each next
   * one drawn around the last. `count` is how many loops the node has there.
   */
  loopNest?: { index: number; count: number }
  /**
   * Set by determinePath when the edge was routed as planned. Its ports are
   * placed by port-offsets.ts's allocateFaces, like a lane's.
   */
  faceLane?: boolean
  /** An edge of a bypass triangle (#2731, #2739): its ends take cells of their own on a shared face. */
  ownPorts?: boolean
  /**
   * The subgraph this edge was originally addressed *from* (`Processing -->
   * Done` where `Processing` is a subgraph id), before the converter
   * redirected `from` to a stand-in member node (see
   * `resolveSubgraphEndpoint`). Unset for an ordinary edge, including a
   * direct edge from that same member node — the two are otherwise
   * indistinguishable once converted. Consumed by cluster-boundary.ts.
   */
  clusterSource?: AsciiSubgraph
  /**
   * The subgraph this edge was originally addressed *to* (`X --> Sub` where
   * `Sub` is a subgraph id), before the converter redirected `to` to the
   * cluster's entry member. Unset for an ordinary edge, including a direct
   * edge to that same member. Consumed by the level placement in grid.ts.
   */
  clusterTarget?: AsciiSubgraph
  /**
   * Set when `determinePath` gave this edge the cluster-entry shape: the path
   * ends at a gutter cell just outside `clusterTarget`'s flow-side wall, and
   * the arrow is drawn up to that wall instead of on into the frame. See
   * `buildClusterEntryRoute`.
   */
  clusterEntered?: boolean
}

/**
 * Grid-space extent of a subgraph's member nodes, inclusive on both ends
 * (a node's 3x3 block spans `gridCoord.x .. gridCoord.x + 2`).
 */
export interface ClusterGridBox {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/**
 * Routing plan for one subgraph whose 2+ outgoing edges share an exit. Built
 * once by `planClusterExits` (cluster-boundary.ts) before per-edge routing;
 * absent for every subgraph that doesn't engage, which keeps its edges on
 * the ordinary routing path byte for byte.
 */
export interface ClusterExitPlan {
  box: ClusterGridBox
  /** The stand-in member node every edge in `edges` departs from. */
  anchor: AsciiNode
  /** Gutter cell just past the cluster's flow-side wall, in the anchor's column/row. */
  gutter: GridCoord
  /**
   * Staircase bus (#1331): each exit's own gutter cell, one track further out
   * than the one before, so its turn is on a row (column) no sibling shares.
   * Absent for an exit that stays on `gutter`.
   */
  gutters?: Map<AsciiEdge, GridCoord>
  /** Edges that route through the shared stub. */
  edges: Set<AsciiEdge>
}

/** The gutter cell where `edge` turns off the stub: its own, else the plan's. */
export function exitGutter(plan: ClusterExitPlan, edge: AsciiEdge): GridCoord {
  return plan.gutters?.get(edge) ?? plan.gutter
}

/** A subgraph container with bounding box for rendering. */
export interface AsciiSubgraph {
  name: string
  /** Concurrency region (state diagram `--`): border drawn dashed, no title. */
  region?: boolean
  nodes: AsciiNode[]
  parent: AsciiSubgraph | null
  children: AsciiSubgraph[]
  minX: number
  minY: number
  maxX: number
  maxY: number
  /** Optional direction override for layout within this subgraph (LR or TD). */
  direction?: 'LR' | 'TD'
  /** Un-normalized direction (RL/BT kept) when the override is honored; drives the post-draw region flip. */
  rawDirection?: 'LR' | 'RL' | 'TD' | 'BT'
  /**
   * The frame ends up vertically mirrored (root `BT`, or an honored `BT`
   * override), so the title band is laid out at the bottom and the flip brings
   * it to the top, where mermaid draws it in every direction.
   */
  titleBelow?: boolean
  /**
   * Extra interior columns added (split across both sides) so the title can
   * clear a vertical edge entering the frame (#1222). Set by layout only.
   */
  titleRoom?: number
  /** The parsed subgraph this was built from (sibling-order ties, #2111). */
  source?: MermaidSubgraph
}

// ============================================================================
// Padding defaults
//
// Shared by every renderer that reads AsciiConfig's padding fields. Layouts
// that predate `paddingX`/`paddingY`/`boxBorderPadding` becoming configurable
// (sequence, class, ER — see issue #343) compute their own spacing as an
// offset from these defaults rather than substituting the raw config value
// directly, so that *not* passing a padding option still renders exactly as
// it always has (no baseline/snapshot churn) while explicitly passing one
// still visibly changes spacing. The flowchart/state grid layout (grid.ts)
// predates this convention and uses `paddingX`/`paddingY` directly as its
// column/row gap — don't "fix" that to go through these constants too, its
// existing default already equals them, so behavior is identical. The one
// exception: grid.ts's LR/RL sibling gap is `paddingY - 1` (#2350), so `-y 5` no
// longer gives the old LR gap (use 6); TD still uses `paddingY` directly.
// ============================================================================

/** `AsciiConfig.paddingX`'s default — see the block comment above. */
export const DEFAULT_PADDING_X = 5
/** `AsciiConfig.paddingY`'s default — see the block comment above. */
export const DEFAULT_PADDING_Y = 5
/** `AsciiConfig.boxBorderPadding`'s default — see the block comment above. */
export const DEFAULT_BOX_BORDER_PADDING = 1

/**
 * Derive a diagram-local spacing constant from a padding option, offset from
 * that option's default so a diagram whose own historical constant differs
 * from the shared default (e.g. class diagrams' 4-column gap vs. the shared
 * default of 5) still renders unchanged when the caller passes no explicit
 * padding override. `-x`/`-y`/`-p` still visibly widen or tighten spacing
 * because they shift `configValue` away from `defaultValue`.
 *
 * Shared by sequence.ts/class-diagram.ts/er-diagram.ts so the three
 * renderers wired up for issue #343 apply padding the same way instead of
 * each re-deriving this arithmetic.
 *
 * @param floor - Minimum result, so a large negative padding can't collapse
 *   the spacing to zero or negative (which would overlap adjacent elements).
 */
export function paddingOffset(
  configValue: number,
  defaultValue: number,
  base: number,
  floor: number,
): number {
  return Math.max(floor, base + (configValue - defaultValue))
}

/** Configuration for ASCII rendering. */
export interface AsciiConfig {
  /** True = ASCII chars (+,-,|), false = Unicode box-drawing (┌,─,│). Default: false */
  useAscii: boolean
  /** Horizontal spacing between nodes. Default: 5 */
  paddingX: number
  /** Vertical spacing between nodes. Default: 5; in LR and RL the gap between sibling nodes is `paddingY - 1`, minimum 1 (#2350). */
  paddingY: number
  /** Padding inside node boxes. Default: 1 */
  boxBorderPadding: number
  /** Graph direction: "LR" or "TD". */
  graphDirection: 'LR' | 'TD'
}

/** Inclusive bounding rectangle of one label on the canvas. */
export interface LabelRect {
  x0: number
  y0: number
  x1: number
  y1: number
  /** A node rect whose left side is notched (asymmetric `>x]`); a horizontal flip keeps the notch on the left (#2164). */
  leftNotch?: boolean
  /** A hexagon, circle or diamond: its `╱`/`╲` (`/`/`\`) swap on a vertical flip so BT reads like TD (#2388). */
  diagonals?: boolean
  /** A trapezoid: its outline rows swap on a vertical flip so the wide edge stays at the bottom (or top, for `trapezoid-alt`) as in mermaid's BT (#2164). */
  trapezoid?: boolean
  /** A parallelogram: it leans the same way in every direction, so an RL flip mirrors its outline within the rect (#2164). */
  parallelogram?: boolean
}

/** Full ASCII graph state used during layout and rendering. */
export interface AsciiGraph {
  /** The parsed graph, for the sibling-order rules shared with SVG (#2111). */
  parsed?: MermaidGraph
  /** Take layer and order from the registered layout provider (flowchart and state only, #2645). */
  useLayoutHints?: boolean
  /** Hints the caller computed itself (architecture, #2724); read before the registered provider. */
  ownHints?: AsciiLayoutHints
  /** ELK's face and order for each edge end, faces mirrored to the grid's own TD/LR orientation, when the grid placed nodes from the same hints (#2645, PR 4b). */
  edgeHints?: Map<AsciiEdge, AsciiEdgeHint>
  /** Edges (by index) that must not take flow-axis face lanes (#2121). */
  faceLaneOff?: ReadonlySet<number>
  /** Planned face lanes that were rejected by this layout (#2121). */
  faceLaneRejected?: Set<number>
  /** Exit pairs (by edge index) not to route straight: they crossed an edge (#3295). */
  exitPairOff?: ReadonlySet<number>
  /** Layout keeps a free grid row above the top node row (loops on a top face, #2100). */
  topMargin?: boolean
  /** A self-loop wanted a top face but the first row has no room above it. */
  wantsTopMargin?: boolean
  /** Layout keeps a free grid column left of the first node column (TD loops on a left face, #2888). */
  leftMargin?: boolean
  /** Nodes whose self-loop hook an edge had to cross, and those left unhooked for it (#3364). */
  hookRejected?: Set<string>
  hookOff?: Set<string>
  /** A TD self-loop wanted a left face but the first column has no room beside it. */
  wantsLeftMargin?: boolean
  nodes: AsciiNode[]
  edges: AsciiEdge[]
  canvas: Canvas
  /** Role canvas — tracks the role of each character for colored output. */
  roleCanvas: RoleCanvas
  /**
   * Bounding rectangles (canvas coords, inclusive) of every node and edge
   * label, recorded by drawGraph. Text cells inside one rectangle are one
   * label; `mirrorLabelRows` uses them to pre-compensate the BT flip.
   */
  labelRects?: LabelRect[]
  /**
   * Outer bounding rectangle (canvas coords, inclusive) of every drawn node
   * box. The RL flip uses them to keep each shape's corner glyphs unmirrored
   * (#1701).
   */
  nodeRects?: LabelRect[]
  /** Skipped nodes `sidestepSkippedNodes` moved aside, with the end node they sit beside. */
  sidesteps?: { node: AsciiNode; anchor: AsciiNode }[]
  /** Grid occupancy map — tracks which "x,y" cells are reserved. */
  grid: Grid
  columnWidth: Map<number, number>
  rowHeight: Map<number, number>
  subgraphs: AsciiSubgraph[]
  config: AsciiConfig
  /** Offset applied to all drawing coords to accommodate subgraph borders. */
  offsetX: number
  offsetY: number
  /** Edge bundles for parallel link visualization. Set during bundling analysis. */
  bundles: EdgeBundle[]
  /**
   * Render-wide A* iteration budget shared across every getPath call made
   * while routing this graph's edges. Bounds total pathfinding work (and
   * therefore memory) for graphs with many edges, independent of any
   * single call's own iteration cap. Set at the start of createMapping's
   * edge-routing phase; undefined before then. See pathfinder.ts's
   * PathBudget for details.
   */
  pathBudget?: PathBudget
  /**
   * While set, A* breaks ties between equally short routes by fewest bends
   * (see getPath's `preferStraight`). Raised only around style-conflict
   * reroutes in graphs with an engaged cluster exit — see grid.ts.
   */
  preferStraightRoutes?: boolean
  /** Engaged cluster-exit plans, keyed by subgraph. Set by createMapping. */
  clusterExitPlans?: Map<AsciiSubgraph, ClusterExitPlan>
  /**
   * Cells to slide a whole rank sideways (the x of grid row `y`, top-down flows
   * only), read by `gridToDrawingCoord`. Set once the frames are sized, to centre
   * a lone column of nodes on the region frame it feeds.
   */
  rankShift?: Map<number, number>
}

// ============================================================================
// Coordinate helpers
// ============================================================================

export function gridCoordEquals(a: GridCoord, b: GridCoord): boolean {
  return a.x === b.x && a.y === b.y
}

export function drawingCoordEquals(a: DrawingCoord, b: DrawingCoord): boolean {
  return a.x === b.x && a.y === b.y
}

/** Apply a direction offset to a grid coordinate (move into the 3x3 block). */
export function gridCoordDirection(c: GridCoord, dir: Direction): GridCoord {
  return { x: c.x + dir.x, y: c.y + dir.y }
}

/** Key for storing GridCoord in a Map. */
export function gridKey(c: GridCoord): string {
  return `${c.x},${c.y}`
}

/**
 * Get a node's grid coordinate. Every consumer of a node's `gridCoord` after
 * layout (edge routing, edge bundling, drawing) runs strictly after
 * `createMapping` (grid.ts) has placed every node, so this is always defined
 * for a real graph — but that guarantee lives in layout's control flow, not
 * in `AsciiNode`'s type (`gridCoord: GridCoord | null`), so it's narrowed
 * here explicitly rather than trusted silently across the module boundary.
 *
 * Lives here (not in grid.ts, where it originated) because it's a pure
 * predicate over `AsciiNode` with zero dependency on grid/layout state —
 * keeping it here lets `draw-boxes.ts` and `draw-bundles.ts` reuse it
 * without pulling in all of grid.ts's transitive imports.
 */
export function requireGridCoord(node: AsciiNode): GridCoord {
  const gc = node.gridCoord
  if (gc === null) {
    /* v8 ignore next */
    throw new Error(
      `Node "${node.name}" has no gridCoord; grid layout must run before it is read`,
    )
  }
  return gc
}

/** Default empty style class. */
export const EMPTY_STYLE: AsciiStyleClass = { name: '', styles: {} }

// ============================================================================
// Character role types for colored output
// ============================================================================

/**
 * Role of a character in the ASCII diagram, used for theming.
 * Each role maps to a different color when colors are enabled.
 */
export type CharRole =
  | 'text' // Node labels, edge labels
  | 'border' // Node box borders, subgraph borders
  | 'line' // Edge lines (paths between nodes)
  | 'arrow' // Arrowheads (▲▼◄► or ^v<>)
  | 'corner' // Corner characters at path bends
  | 'junction' // Junction characters (┬┴├┤ where edges meet boxes)

/**
 * Role canvas — parallel to Canvas, tracks the role of each character.
 * Same column-major structure: roleCanvas[x][y] gives the role at (x, y).
 * null means the character has no role (whitespace).
 */
export type RoleCanvas = (CharRole | null)[][]

/**
 * Theme colors for ASCII output — hex color strings.
 * Derived from the SVG theme system for visual consistency.
 */
export interface AsciiTheme {
  /** Text color (labels); default `'inherit'` = the terminal's own foreground */
  fg: string
  /** Box border color (node borders, subgraph borders) */
  border: string
  /** Edge line color (paths between nodes) */
  line: string
  /** Arrowhead color (▲▼◄► or ^v<>) */
  arrow: string
  /** Theme accent color (optional, used by xycharts for series 0) */
  accent?: string
  /** Background color (optional, used by xycharts for dark-mode-aware shading) */
  bg?: string
  /** Corner character color (optional, defaults to line) */
  corner?: string
  /** Junction character color (optional, defaults to border) */
  junction?: string
}

/** Color mode for output. */
export type ColorMode =
  | 'none' // No colors (plain text)
  | 'ansi16' // 16-color ANSI (basic terminals)
  | 'ansi256' // 256-color ANSI (xterm)
  | 'truecolor' // 24-bit RGB (modern terminals)
  | 'html' // HTML <span> tags with inline color styles (browsers)

// ============================================================================
// Edge bundling types
// ============================================================================

/**
 * Edge bundle — groups edges that share a common source or target.
 * Used to visually merge parallel links before they reach the shared node.
 *
 * For fan-in (A & B --> C): multiple sources converge to one target.
 * For fan-out (A --> B & C): one source diverges to multiple targets.
 */
export interface EdgeBundle {
  /** Bundle type: fan-in = many→one, fan-out = one→many */
  type: 'fan-in' | 'fan-out'
  /** Edges in this bundle */
  edges: AsciiEdge[]
  /** The common node (target for fan-in, source for fan-out) */
  sharedNode: AsciiNode
  /** The non-shared nodes (sources for fan-in, targets for fan-out) */
  otherNodes: AsciiNode[]
  /** Junction point where edges merge/split — set during routing */
  junctionPoint: GridCoord | null
  /** Path from junction to shared node (drawn once for all edges) */
  sharedPath: GridCoord[]
  /** Direction when entering/exiting the junction */
  junctionDir: Direction
  /** Direction when entering/exiting the shared node */
  sharedNodeDir: Direction
}
