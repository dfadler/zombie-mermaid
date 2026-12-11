// ============================================================================
// @zombie-mermaid/svg-renderer — SVG emission and ELK-backed layout
//
// Every file re-exported below was grep-verified (zombie-mermaid#625,
// umbrella #620) as unreachable from `src/ascii/index.ts` except through
// the SVG-side modules the umbrella still owns — so nothing here can put
// `elkjs` on the ASCII renderer's dependency path once #623 extracts it.
//
// This package depends on `@zombie-mermaid/core` and, since #624, on
// `@zombie-mermaid/mermaid-parser` too — an ordinary, acyclic dependency
// (both `svg-renderer` and the future `ascii-renderer` depend on
// `mermaid-parser` directly, per the scoping doc's finding 2), not a cycle:
// every per-type `layout.ts`/`renderer.ts` below needs the positioned-
// diagram types `mermaid-parser`'s `types.ts` halves own, and
// `class/layout.ts` needs `formatClassMember` from `mermaid-parser`'s
// `class/format.ts`. It deliberately does NOT re-export the internal
// `layout-engine/` modules the umbrella never imports
// (`constants.ts` — whose `DEFAULTS` would collide with `core`'s theme
// `DEFAULTS` anyway — plus `edge-bundling.ts`, `from-elk.ts`,
// `layer-alignment.ts` and `to-elk.ts`): they are `layoutGraphSync()`'s
// implementation, not its API. `elk-graph-builder.ts` is the exception:
// `class/layout.ts` and `er/layout.ts` (moved into this package under
// #624) call its primitives directly (zombie-mermaid#616), so it is part
// of the public API alongside `elk-adapter-utils.ts`.
//
// `layout.ts` used to be a thin re-export of `layoutGraphSync` from
// `layout-engine.ts`; it was folded into `layout-engine.ts` directly
// (#1109), so `layoutGraphSync` now comes from the one star-export below.
//
// `class/`, `er/`, `sequence/`, `xychart/` hold each diagram type's
// renderer half (`layout.ts` + `renderer.ts`) — the other half
// (`parser.ts`/`types.ts`, plus `class/format.ts`, `sequence/box-color.ts`,
// `sequence/activation-check.ts`, `xychart/colors.ts`) moved to
// `@zombie-mermaid/mermaid-parser` under the same issue (#624), per the
// scoping doc's finding 1: each per-type directory used to mix both halves
// in one place, and the split point already existed at the file level.
//
// `renderMermaidSVG` (below) is the single "Mermaid text in, SVG out" front
// door — moved here from the umbrella's `src/index.ts` under issue #1111,
// for parity with `@zombie-mermaid/ascii-renderer`'s `renderMermaidASCII`.
// `./registry.ts` (not re-exported — same as ascii-renderer's own
// `registry.ts` — it's this front door's internal dispatch table, not part
// of the public API) drives per-diagram-type dispatch; see that file's
// header for why it's a separate module from the ASCII side's table.
// ============================================================================

export { loadEmbeddedFont } from './embedded-font.ts'
export { pointsToPath } from './edge-curves.ts'
export {
  ElkNotRegisteredError,
  registerElk,
  createLayoutCache,
  elkLayoutSync,
} from './elk-instance.ts'
export type { LayoutCache } from './elk-instance.ts'
export {
  layoutGraphSync,
  layoutFlowchartSync,
  convertToElkFormat,
} from './layout-engine.ts'
export {
  extractEdgePoints,
  extractEdgeLabelPosition,
} from './layout-engine/elk-adapter-utils.ts'
export {
  ELK_DIRECTION_FALLBACK,
  directionToElk,
  elkPadding,
  baseElkLayoutOptions,
  buildElkLeafNode,
  INLINE_CENTERED_EDGE_LABEL,
  buildElkEdgeLabel,
  buildElkEdge,
} from './layout-engine/elk-graph-builder.ts'
export type {
  ElkDirection,
  ElkPaddingSides,
  ElkEdgeLabelStyle,
} from './layout-engine/elk-graph-builder.ts'
export { renderSvg, withDataSrc } from './renderer.ts'
export { evaluateCssColorValue, resolveCssColors } from './resolve-colors.ts'
export { clipEdgeToShape } from './shape-clipping.ts'
export {
  estimateTextWidth,
  estimateMonoTextWidth,
  MONO_FONT,
  MONO_FONT_STACK,
  FONT_SIZES,
  resolveFontSizes,
  FONT_WEIGHTS,
  GROUP_HEADER_CONTENT_PAD,
  ASYMMETRIC_NOTCH,
  NODE_PADDING,
  STROKE_WIDTHS,
  TEXT_BASELINE_SHIFT,
  ARROW_HEAD,
  buildSvgStyleBlock,
} from './styles.ts'
export type { FontSizes, FontSizeOptions } from './styles.ts'

export {
  CLS,
  classNoteId,
  classBackEdges,
  layoutClassDiagramSync,
} from './class/layout.ts'
export { renderClassSvg } from './class/renderer.ts'
export { layoutErDiagramSync } from './er/layout.ts'
export { renderErSvg } from './er/renderer.ts'
export {
  SELF_LOOP_CONTROL,
  SELF_LOOP_EXTENT,
  SELF_LOOP_HEIGHT,
  boxLabelHeight,
  ACTOR_LABEL_OFFSET,
  hasLabelBelowIcon,
  layoutSequenceDiagram,
} from './sequence/layout.ts'
export { renderSequenceSvg } from './sequence/renderer.ts'
export {
  layoutXYChart,
  xLabelStep,
  niceTickValues,
  formatTickLabels,
} from './xychart/layout.ts'
export {
  renderXYChartSvg,
  straightLinePath,
  smoothCurvePath,
} from './xychart/renderer.ts'
export { PIE, layoutPieChart } from './pie/layout.ts'
export { pieColorValue, renderPieSvg } from './pie/renderer.ts'
export { QUADRANT, layoutQuadrantChart } from './quadrant/layout.ts'
export { renderQuadrantSvg } from './quadrant/renderer.ts'
export { MINDMAP, layoutMindmap } from './mindmap/layout.ts'
export { renderMindmapSvg } from './mindmap/renderer.ts'
export {
  TIMELINE,
  layoutTimeline,
  textWidth as timelineTextWidth,
  wrapTimelineText,
} from './timeline/layout.ts'
export { renderTimelineSvg } from './timeline/renderer.ts'
export { EVENTMODELING, layoutEventModeling } from './eventmodeling/layout.ts'
export { renderEventModelingSvg } from './eventmodeling/renderer.ts'
export { layoutGitGraph } from './gitgraph/layout.ts'
export { renderGitGraphSvg } from './gitgraph/renderer.ts'
export { PACKET, layoutPacket } from './packet/layout.ts'
export type {
  PositionedPacket,
  PositionedPacketBlock,
  PositionedPacketBit,
} from './packet/layout.ts'
export { renderPacketSvg } from './packet/renderer.ts'
export { RADAR, layoutRadar } from './radar/layout.ts'
export { renderRadarSvg } from './radar/renderer.ts'
export { KANBAN, layoutKanban } from './kanban/layout.ts'
export { renderKanbanSvg } from './kanban/renderer.ts'
export { BLOCK, layoutBlock } from './block/layout.ts'
export { renderBlockSvg } from './block/renderer.ts'
export { SANKEY, layoutSankey } from './sankey/layout.ts'
export { renderSankeySvg } from './sankey/renderer.ts'
export { TREEMAP, layoutTreemap } from './treemap/layout.ts'
export { renderTreemapSvg } from './treemap/renderer.ts'
export {
  JOURNEY,
  layoutJourney,
  wrapLegendLabel,
  wrapTaskLabel,
} from './journey/layout.ts'
export { renderJourneySvg } from './journey/renderer.ts'
export {
  REQUIREMENT,
  layoutRequirementDiagramSync,
} from './requirement/layout.ts'
export { renderRequirementSvg } from './requirement/renderer.ts'
export {
  ISHIKAWA,
  layoutIshikawa,
  wrapIshikawaText,
} from './ishikawa/layout.ts'
export type { PositionedIshikawa } from './ishikawa/layout.ts'
export { renderIshikawaSvg } from './ishikawa/renderer.ts'
export { WARDLEY, renderWardleySvg } from './wardley/renderer.ts'

import { decodeXML } from 'entities'
import type {
  RenderOptions,
  DiagramColors,
  SvgEmitOptions,
  DiagramType,
  InitConfig,
} from '@zombie-mermaid/core'
import {
  DEFAULTS,
  themeStyleDeclarations,
  isMonospaceFont,
  setMonospaceMetrics,
  isTrebuchetFont,
  setTrebuchetMetrics,
  MERMAID_FONT_STACK,
  detectDiagramType,
  splitStatements,
  extractAccessibility,
  checkLimit,
  checkLineLength,
  checkGraphSize,
  applyThemeVariables,
  assertThemeVariableColors,
  deriveBorderGradientEnd,
} from '@zombie-mermaid/core'
import { resolveCssColors } from './resolve-colors.ts'
import { resolveFontSizes } from './styles.ts'
import { isStateGraph } from './layout-engine/to-elk.ts'
import type { MermaidGraph } from '@zombie-mermaid/core'
import { loadEmbeddedFont, resolveBodyFont } from './embedded-font.ts'
import { diagramRegistry } from './registry.ts'
import { addFrontMatterTitle } from './front-matter-title.ts'
import type { SvgRenderContext } from './registry.ts'

/**
 * Build a DiagramColors object from render options.
 * Uses DEFAULTS for bg/fg when not provided, and passes through
 * optional enrichment colors (line, accent, muted, surface, border).
 */
function buildColors(options: RenderOptions): DiagramColors {
  return {
    bg: options.bg ?? DEFAULTS.bg,
    fg: options.fg ?? DEFAULTS.fg,
    line: options.line,
    accent: options.accent,
    // The zinc-light default pair needs its own muted to clear 4.5:1 (#2000);
    // a custom bg/fg gets the color-mix fallback instead.
    muted:
      options.muted ?? (options.bg || options.fg ? undefined : DEFAULTS.muted),
    surface: options.surface,
    border: options.border,
  }
}

/**
 * The exact CSS declaration list the root `<svg style="…">` attribute would
 * carry for these options — `--bg`, `--fg`, whichever enrichment colours
 * were given, and (unless `transparent`) `background: var(--bg)`.
 *
 * For hosts with a strict `Content-Security-Policy`: a `style=` attribute
 * can't be nonced, so a `style-src` without `'unsafe-inline'` drops it and
 * the diagram loses its colours. Render with `styleAttribute: false` and
 * put this string in your own stylesheet on the SVG (or any ancestor —
 * custom properties inherit) instead. Pass the same options object to both
 * calls so the declarations match what the render expects. See
 * `RenderOptions.styleAttribute` / `RenderOptions.nonce` and issue #216.
 *
 * Built by the same function that fills the attribute in normal renders,
 * so there is one variable list to keep in sync. The string is compact
 * (`--bg:#fff;--fg:#000;background:var(--bg)`) — valid inside any rule
 * block — and the colour values are yours, unescaped, exactly as the
 * attribute has always carried them.
 *
 * @example
 * ```ts
 * const opts = { bg: '#1a1b26', fg: '#a9b1d6', nonce, styleAttribute: false }
 * const svg = renderMermaidSVG('graph TD\n  A --> B', opts)
 * const css = `.diagram svg { ${themeCssVariables(opts)} }`
 * ```
 */
export function themeCssVariables(options: RenderOptions = {}): string {
  return themeStyleDeclarations(buildColors(options), options.transparent)
}

/**
 * Resolve the effective strict-CSP emission controls from the public
 * options. Kept as one object so every renderer takes it as a single
 * trailing parameter — see `SvgEmitOptions` in packages/core/src/theme.ts.
 */
function resolveSvgEmit(options: RenderOptions): SvgEmitOptions {
  return {
    nonce: options.nonce,
    styleAttribute: options.styleAttribute,
    bodyFont: resolveBodyFont(options),
  }
}

// Interactivity-derived render gates — whether xychart hover tooltips
// render, whether flowchart/state edge animation (`e1@{ animate: true }`)
// plays, and whether `click`-based links/`<title>` tooltips render — all
// now live next to their diagram type's registry entry in ./registry.ts
// (`resolveAnimationEnabled`/`resolveLinksEnabled` there, duplicated rather
// than imported since that module is imported BY this file — see those
// functions' own comments for why), since every diagram type's SVG dispatch
// is fully handled by the registry lookup below and there is no remaining
// switch case here for them to serve.

/**
 * Render Mermaid diagram text to an SVG string — synchronously.
 *
 * Uses elk.bundled.js with a direct FakeWorker bypass (no setTimeout(0) delay).
 * The ELK singleton is created lazily on first use and cached forever.
 *
 * Use this in React components with useMemo() to avoid flash:
 *   const svg = useMemo(() => renderMermaidSVG(code, opts), [code])
 *
 * @param text - Mermaid source text
 * @param options - Rendering options (colors, font, spacing)
 * @returns A self-contained SVG string
 *
 * @example
 * ```ts
 * const svg = renderMermaidSVG('graph TD\n  A --> B')
 *
 * // With theme
 * const svg = renderMermaidSVG('graph TD\n  A --> B', {
 *   bg: '#1a1b26', fg: '#a9b1d6'
 * })
 *
 * // With CSS variables (for live theme switching)
 * const svg = renderMermaidSVG('graph TD\n  A --> B', {
 *   bg: 'var(--background)', fg: 'var(--foreground)', transparent: true
 * })
 *
 * // With the original source stamped onto the root <svg> as data-src —
 * // handy for a "copy source" button or an "open in Mermaid Live" link
 * // without re-attaching it via string surgery on the output.
 * const svg = renderMermaidSVG('graph TD\n  A --> B', { embedSource: true })
 *
 * // With an accessible name — role="img" + aria-labelledby pointing at a
 * // <title> child, so assistive tech announces the diagram instead of
 * // reading every node label individually (see issue #215).
 * const svg = renderMermaidSVG('graph TD\n  A --> B', {
 *   title: 'Flowchart: Build → Test → Ship'
 * })
 *
 * // Decorative diagram — already described in surrounding prose, so it's
 * // hidden from assistive tech (aria-hidden="true") instead of named.
 * const svg = renderMermaidSVG('graph TD\n  A --> B', { decorative: true })
 * ```
 */
export function renderMermaidSVG(
  text: string,
  options: RenderOptions = {},
): string {
  const { svg, colors } = renderMermaidSVGRaw(text, options)
  const scoped = scopeSvgIds(svg)
  return options.resolveColors ? resolveCssColors(scoped, colors) : scoped
}

/** mermaid@12.3.0's default `primaryColor` under `theme: base`. */
const BASE_PRIMARY_COLOR = '#fff4dd'

/**
 * Draw the node border as mermaid@12.3.0 does under `theme: base`: a
 * left-to-right gradient from the border colour to `primaryColor` with its hue
 * shifted -120deg (saturation -40, lightness -10). Points `--_node-stroke` at
 * the gradient inside the base `<style>` rule, so the contrast and
 * forced-colors overrides below it still win. A `primaryColor` that cannot be
 * derived from (a named colour) leaves the border solid. Flowchart and state
 * only: the other types do not read `themeVariables`.
 */
function addBorderGradient(
  svg: string,
  primaryColor: string = BASE_PRIMARY_COLOR,
): string {
  const end = deriveBorderGradientEnd(primaryColor)
  const base = /--_node-stroke:(\s+)([^;]+);/.exec(svg)
  if (!end || !base || !svg.includes('</defs>')) return svg
  const stop = (offset: number, color: string) =>
    `<stop offset="${offset}%" stop-color="${color}" />`
  const gradient =
    `<linearGradient id="border-gradient" gradientUnits="objectBoundingBox" x1="0%" y1="0%" x2="100%" y2="0%">` +
    `${stop(0, 'var(--_node-border)')}${stop(100, end)}</linearGradient>`
  const withVar = svg.replace(
    base[0],
    `--_node-border:${base[1]}${base[2]};\n    --_node-stroke:${base[1]}url(#border-gradient);`,
  )
  return withVar.replace('</defs>', `${gradient}\n</defs>`)
}

/**
 * Prefix every `id` in the SVG (and each `url(#…)`, `href="#…"` reference to
 * it) with a hash of the SVG itself, so two diagrams inlined in one HTML
 * document never share marker/mask ids. Without this every `url(#arrowhead)`
 * resolves to the first diagram's marker, which draws nothing when that
 * diagram is in a `display: none` subtree (#1397). Hashing the whole output
 * (not just the source) keeps same-text renders with different options apart.
 */
function scopeSvgIds(svg: string): string {
  const ids = new Set(
    Array.from(svg.matchAll(/\sid="([^"]+)"/g), (m) => m[1] ?? ''),
  )
  if (ids.size === 0) return svg
  let h = 0x811c9dc5
  for (let i = 0; i < svg.length; i++) {
    h = Math.imul(h ^ svg.charCodeAt(i), 0x01000193)
  }
  const prefix = `zm${(h >>> 0).toString(36)}-`
  // Ids already carrying the zm- prefix (aria title/desc, title-gap mask) are unique already
  const scoped = (id: string) =>
    ids.has(id) && !id.startsWith('zm-') ? prefix + id : id
  return svg
    .replace(
      /(\sid=")([^"]+)"/g,
      (_, a: string, id: string) => `${a}${scoped(id)}"`,
    )
    .replace(/url\(#([^)]+)\)/g, (_, id: string) => `url(#${scoped(id)})`)
    .replace(
      /(href=")#([^"]+)"/g,
      (_, a: string, id: string) => `${a}#${scoped(id)}"`,
    )
}

/**
 * Diagram types whose text mermaid 12.3.0 draws as SVG `<text>`, so a typed
 * `&lt;` / `&amp;` shows literally (checked against real renders, #2997).
 * The rest draw HTML labels, where the browser decodes entities.
 */
const LITERAL_ENTITY_TYPES: ReadonlySet<DiagramType> = new Set([
  'pie',
  'packet',
  'gantt',
  'timeline',
  'xychart',
  'sankey',
  'treemap',
  'radar',
  'sequence',
])

/**
 * Decode XML entities that may leak from markdown parsers (e.g. rehype-raw),
 * except for the diagram types above, where mermaid keeps them as typed.
 */
function decodeSourceEntities(text: string): string {
  return LITERAL_ENTITY_TYPES.has(detectDiagramType(text))
    ? text
    : decodeXML(text)
}

/**
 * Parse `text` with the same detection and parser the renderer would use, but
 * lay out and draw nothing. Throws the parser's error (usually `Line N: ...`);
 * returns normally when the source parses.
 */
export function validateMermaid(text: string): void {
  const decoded = extractAccessibility(decodeSourceEntities(text)).text
  diagramRegistry[detectDiagramType(decoded)].parse(
    splitStatements(decoded),
    decoded,
  )
}

/** The renderer proper — `renderMermaidSVG` minus the optional `resolveColors` post-pass. */
function renderMermaidSVGRaw(
  text: string,
  options: RenderOptions,
): { svg: string; colors: DiagramColors } {
  // Decode XML entities that may leak from markdown parsers (e.g. rehype-raw).
  // Without this, escapeXml() double-encodes them: &lt; → &amp;lt; → literal "&lt;" in SVG.
  // Skipped for diagram types where mermaid draws them literally (#2997).
  // `text` itself is left untouched so `embedSource` below stamps the exact
  // string the caller passed in, not this entity-decoded copy used
  // internally for parsing.
  checkLimit('maxInputLength', text.length, options.limits)
  checkLineLength(text, options.limits)
  const acc = extractAccessibility(decodeSourceEntities(text))
  const decoded = acc.text
  // Mermaid throws on a colour it cannot derive from (#3163).
  if (options.honorThemeVariables !== false) assertThemeVariableColors(decoded)

  // Mermaid's own stack unless a font (or the embedded Inter subset) is asked for.
  const font =
    options.font ??
    (options.embedFont === 'subset' ? 'Inter' : MERMAID_FONT_STACK)
  // Box sizing depends on the metrics model, so pick it before any layout runs.
  setMonospaceMetrics(isMonospaceFont(font))
  setTrebuchetMetrics(isTrebuchetFont(font))
  const transparent = options.transparent ?? false
  let fontSizes = resolveFontSizes(options.fontSizes)
  const diagramType: DiagramType = detectDiagramType(decoded)
  const embedSource = options.embedSource ? text : undefined
  const title = options.title ?? acc.accTitle
  const decorative = options.decorative
  const emit = { ...resolveSvgEmit(options), description: acc.accDescr }

  const lines = splitStatements(decoded)

  // Registry dispatch (see ./registry.ts): every diagram type, including
  // 'flowchart' (and the 'state' pipeline it shares), is registered there.
  // `parse` takes both `lines` (what every already-registered type's parser
  // wants) and `decoded` (the raw text flowchart/state's parser needs
  // instead — see the `parse` doc comment on `DiagramModule` in
  // ./registry.ts).
  const registered = diagramRegistry[diagramType]
  const diagram = registered.parse(lines, decoded)
  // Mermaid 12.3.0 draws C4 `accTitle` in the title slot, replacing any `title`.
  if (diagramType === 'c4' && acc.accTitle) {
    ;(diagram as { title?: string }).title = acc.accTitle.replace(/\s+/g, ' ')
  }
  const g = diagram as { nodes?: unknown; edges?: unknown }
  if (g.nodes instanceof Map && Array.isArray(g.edges)) {
    checkGraphSize(g.nodes.size, g.edges.length, options.limits)
  }
  let layoutOptions: typeof options & {
    layoutEdgeLabelFontSize?: number
    mermaidLabelBoxes?: boolean
  } = options
  // mermaid@12.3.0 draws flowchart node labels at 16px (state keeps 13px) (#2931).
  if (
    diagramType === 'flowchart' &&
    options.fontSizes?.nodeLabel === undefined &&
    !isStateGraph(diagram as MermaidGraph)
  ) {
    fontSizes = resolveFontSizes({ ...options.fontSizes, nodeLabel: 16 })
    layoutOptions = { ...options, fontSizes }
    // Mermaid boxes a flowchart edge label at 16px for ELK, whatever size is
    // drawn; with subgraphs that sets how far apart the layers sit (#3235).
    if ((diagram as MermaidGraph).subgraphs.length > 0) {
      layoutOptions = {
        ...layoutOptions,
        layoutEdgeLabelFontSize: 16,
        mermaidLabelBoxes: true,
      }
    }
  }
  const positioned = registered.layoutForSvg(diagram, layoutOptions)
  // Opt-in: the diagram's own `themeVariables` fill colours the caller left
  // unset (only flowchart/state carry an `initConfig`; pie reads its own).
  const colors = buildColors(
    options.honorThemeVariables !== false
      ? applyThemeVariables(
          options,
          (diagram as { initConfig?: InitConfig }).initConfig,
        )
      : options,
  )
  const ctx: SvgRenderContext = {
    colors,
    font,
    transparent,
    fontSizes,
    embedSource,
    title,
    decorative,
    emit,
  }
  let svg = registered.renderSvg(positioned, ctx, options)
  const initConfig = (diagram as { initConfig?: InitConfig }).initConfig
  if (
    diagramType === 'flowchart' &&
    options.honorThemeVariables !== false &&
    initConfig?.theme === 'base'
  ) {
    svg = addBorderGradient(svg, initConfig.themeVariables?.primaryColor)
  }
  if (acc.frontMatterTitle)
    svg = addFrontMatterTitle(svg, acc.frontMatterTitle, diagramType)
  return { svg, colors }
}

/**
 * Render Mermaid diagram text to an SVG string — async.
 *
 * Same result as renderMermaidSVG() but returns a Promise.
 * Useful in async contexts (server handlers, data loaders, etc.)
 */
export async function renderMermaidSVGAsync(
  text: string,
  options: RenderOptions = {},
): Promise<string> {
  if (options.embedFont === 'subset') await loadEmbeddedFont()
  return renderMermaidSVG(text, options)
}

// ---------------------------------------------------------------------------
// Backward-compatible aliases
// ---------------------------------------------------------------------------

/** @deprecated Use `renderMermaidSVG` */
export const renderMermaidSync = renderMermaidSVG

/** @deprecated Use `renderMermaidSVGAsync` */
export const renderMermaid = renderMermaidSVGAsync
