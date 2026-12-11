// ============================================================================
// zombie-mermaid — ASCII renderer public API
//
// Renders Mermaid diagrams to ASCII or Unicode box-drawing art.
// No external dependencies — pure TypeScript.
//
// Supported diagram types:
//   - Flowcharts (graph TD / flowchart LR) — grid-based layout with A* pathfinding
//   - State diagrams (stateDiagram-v2) — same pipeline as flowcharts
//   - Sequence diagrams (sequenceDiagram) — column-based timeline layout
//   - Class diagrams (classDiagram) — level-based UML layout
//   - ER diagrams (erDiagram) — grid layout with crow's foot notation
//   - Pie charts (pie) — one stacked bar plus a table (see pie.ts)
//   - Quadrant charts (quadrantChart) — a four-cell grid with numbered markers (see quadrant.ts)
//   - Mindmaps (mindmap) — an indented tree with shape delimiters (see mindmap.ts)
//   - Gantt charts (gantt) — a labelled row per task over a time axis (see gantt.ts)
//   - Timelines (timeline) — a vertical spine of periods and events (see timeline.ts)
//   - GitGraphs (gitGraph) — one row per commit, one column per branch (see gitgraph.ts)
//   - Packets (packet) — bit-field boxes in rows of bits (see packet.ts)
//   - Radar charts (radar-beta) — a group of bars per axis on a ruler (see radar.ts)
//   - User journeys (journey) — tasks as score-height columns (see journey.ts)
//   - Kanban boards (kanban) — stacked column blocks of boxed cards (see kanban.ts)
//   - Event models (eventmodeling) — swimlane bands, time running left to right (see eventmodeling.ts)
//   - Block diagrams (block) — a grid of boxed cells, groups as larger boxes (see block.ts)
//   - Sankey diagrams (sankey-beta) — each source with a bar per outgoing flow (see sankey.ts)
//   - Requirement diagrams (requirementDiagram) — boxes and labelled lines (see requirement.ts)
//   - Ishikawa diagrams (ishikawa) — a fishbone: causes slanting onto a spine (see ishikawa.ts)
//   - Wardley maps (wardley-beta) — components placed on a visibility/evolution grid (see wardley.ts)
//
// Usage:
//   import { renderMermaidASCII } from 'zombie-mermaid'
//   const ascii = renderMermaidASCII('graph LR\n  A --> B')
// ============================================================================

import {
  checkLimit,
  checkLineLength,
  detectDiagramType,
  extractAccessibility,
  assertThemeVariableColors,
  deriveBorderColor,
  extractInitConfig,
  parseHexColor,
} from '@zombie-mermaid/core'
import type { Direction, DiagramType, RenderLimits } from '@zombie-mermaid/core'
import { setMonospaceMetrics, setTrebuchetMetrics } from '@zombie-mermaid/core'
import { asciiRegistry } from './registry.ts'
import { addCoordsOverlay } from './coords.ts'
import { AsciiWidthError, COMPACT_SPACING, maxLineWidth } from './max-width.ts'
import { colorizeText } from './ansi.ts'
import { displayWidth } from './display-width.ts'
import {
  detectColorMode,
  DEFAULT_ASCII_THEME,
  diagramColorsToAsciiTheme,
} from './ansi.ts'
import type { AsciiConfig, AsciiTheme, ColorMode } from './types.ts'
import {
  DEFAULT_PADDING_X,
  DEFAULT_PADDING_Y,
  DEFAULT_BOX_BORDER_PADDING,
} from './types.ts'

export { LimitExceededError } from '@zombie-mermaid/core'
export { AsciiWidthError }
export { registerAsciiLayout, getAsciiLayout } from './layout-hints.ts'
export type {
  AsciiFace,
  AsciiNodeHint,
  AsciiEdgeEndHint,
  AsciiEdgeHint,
  AsciiLayoutHints,
  AsciiLayoutProvider,
} from './layout-hints.ts'
export type { RenderLimits }

// Re-export types for external use
export type { AsciiTheme, ColorMode }
export { DEFAULT_ASCII_THEME, detectColorMode, diagramColorsToAsciiTheme }

export interface AsciiRenderOptions {
  /**
   * `'markdown'`: paste-safe plain output (defaults `useAscii: true`,
   * `colorMode: 'none'`; explicit options win). Non-ASCII labels are kept;
   * their width is font-dependent.
   */
  profile?: 'markdown'
  /** Size limits checked before layout; exceeding one throws `LimitExceededError`. See `RenderLimits`. */
  limits?: RenderLimits
  /** True = ASCII chars (+,-,|,>), false = Unicode box-drawing (┌,─,│,►). Default: false */
  useAscii?: boolean
  /** Horizontal spacing between nodes. Default: 5 */
  paddingX?: number
  /** Vertical spacing between nodes. Default: 5 */
  paddingY?: number
  /** Padding inside node boxes. Default: 1 */
  boxBorderPadding?: number
  /**
   * Color mode for output.
   * - 'none': No colors (plain text)
   * - 'auto': Auto-detect (terminal ANSI capabilities, or HTML in browsers)
   * - 'ansi16': 16-color ANSI
   * - 'ansi256': 256-color xterm
   * - 'truecolor': 24-bit RGB
   * - 'html': HTML <span> tags with inline color styles (for browser rendering)
   * Default: 'auto'
   */
  colorMode?: ColorMode | 'auto'
  /** Theme colors for ASCII output. Uses default theme if not provided. */
  theme?: Partial<AsciiTheme>
  /**
   * Overlay spreadsheet-style row/column indices on the rendered output, to
   * help debug layout spacing. Off by default.
   */
  showCoords?: boolean
  /**
   * Force the diagram's layout direction, overriding the one its source
   * declares (a flowchart's `graph LR` header, or a state diagram's
   * top-level `direction LR` line). Applied after parsing and before
   * layout — the source text is never rewritten. Replaces only the
   * top-level direction: a nested subgraph's or composite state's own
   * `direction` line still applies on top of it, exactly as it does on top
   * of the diagram's own header.
   *
   * Flowchart and state diagrams only in ASCII output. The ASCII ER layout
   * has no direction concept (it already ignores a source `direction`
   * line), and sequence/class/XY-chart diagrams have none to override, so
   * all of those ignore this option (no error; output is identical with or
   * without it). Same semantics as `RenderOptions.direction` for SVG. See
   * issue #276.
   */
  direction?: Direction
  /**
   * Emit OSC 8 terminal hyperlinks: each node whose `click` directive
   * declared an http/https/mailto/relative href gets its label wrapped in
   * an `ESC ] 8 ; ; <url> ESC \` … `ESC ] 8 ; ; ESC \` pair, which
   * terminals that support OSC 8 (iTerm2, WezTerm, kitty, Windows
   * Terminal, VTE-based terminals) render as a clickable link. The
   * sequences are zero-width and never affect layout; `click ... call fn()`
   * bindings emit nothing. Off by default — not every terminal or pager
   * handles OSC 8 gracefully (`less` needs `-R`), and no capability
   * detection is attempted here; the caller decides. Ignored when
   * `colorMode` is 'html'.
   */
  hyperlinks?: boolean
  /**
   * Hard limit on output width, in terminal columns (color codes, OSC 8
   * links and, for `colorMode: 'html'`, tags are not counted). Unset (the
   * default; no profile sets it) means no limit and output is unchanged.
   * When set: render normally; if wider, retry once with compact spacing
   * (`paddingX: 1`, `paddingY: 1`, `boxBorderPadding: 0`, each only if that
   * tightens the value in effect); if still wider, throw `AsciiWidthError`.
   * Diagram structure is never wrapped, flipped or truncated. Must be a
   * positive integer.
   */
  maxWidth?: number
  /**
   * Honour a diagram's own `%%{init: {"themeVariables": {...}}}%%` colours
   * (default true since #2856, as in Mermaid; pass `false` to ignore them). Maps `lineColor` → `line`/`corner`,
   * `primaryBorderColor` → `border`/`junction`, `primaryTextColor` → `fg`
   * (the last two only with `theme: "base"`, as in Mermaid) and, for pie
   * charts, `pie1`..`pie12` → the slice colours. Hex values only (ANSI and
   * HTML output need a hex literal); `primaryColor` has no ASCII meaning (a
   * node has no fill). A key you set in `theme` always wins. Same option as
   * `RenderOptions.honorThemeVariables` for SVG.
   */
  honorThemeVariables?: boolean
}

/** The theme keys a diagram's `themeVariables` set (hex only), for the opt-in. */
function directiveTheme(
  text: string,
  caller: Partial<AsciiTheme> = {},
): Partial<AsciiTheme> {
  const tv = extractInitConfig(text.split(/\r\n?|\n/)).themeVariables
  const hex = (v?: string) => (v && parseHexColor(v) ? v : undefined)
  const line = hex(tv?.lineColor)
  // Mermaid derives the border from primaryColor when none is given (#3165).
  const border =
    hex(tv?.primaryBorderColor) ??
    (tv?.primaryColor
      ? (deriveBorderColor(tv.primaryColor) ?? undefined)
      : undefined)
  const out: Partial<AsciiTheme> = {}
  if (line) {
    out.line = line
    // corner/junction follow line/border, as in diagramColorsToAsciiTheme().
    if (caller.line === undefined) out.corner = line
  }
  if (border) {
    out.border = border
    if (caller.border === undefined) out.junction = border
  }
  const fg = hex(tv?.primaryTextColor)
  if (fg) out.fg = fg
  return out
}

/**
 * Render Mermaid diagram text to an ASCII/Unicode string.
 *
 * Synchronous — no async layout engine needed (unlike the SVG renderer).
 * Auto-detects diagram type from the header line and dispatches to
 * the appropriate renderer.
 *
 * @param source - Mermaid source text (any supported diagram type)
 * @param options - Rendering options
 * @returns Multi-line ASCII/Unicode string
 *
 * @example
 * ```ts
 * const result = renderMermaidASCII(`
 *   graph LR
 *     A --> B --> C
 * `, { useAscii: true })
 *
 * // Output:
 * // +---+     +---+     +---+
 * // |   |     |   |     |   |
 * // | A |---->| B |---->| C |
 * // |   |     |   |     |   |
 * // +---+     +---+     +---+
 * ```
 */
export function renderMermaidASCII(
  source: string,
  options: AsciiRenderOptions = {},
): string {
  const max = options.maxWidth
  if (max === undefined) return renderOnce(source, options)
  if (!Number.isInteger(max) || max < 1) {
    throw new RangeError(`maxWidth must be a positive integer, got: ${max}`)
  }
  const html = resolveColorMode(options) === 'html'
  let out = renderOnce(source, options)
  let width = maxLineWidth(out, html)
  let compactApplied = false
  if (width > max) {
    // Only retry when compacting tightens something (explicit values at or
    // below compact levels have nothing left to give).
    const compact = {
      paddingX: Math.min(
        options.paddingX ?? DEFAULT_PADDING_X,
        COMPACT_SPACING.paddingX,
      ),
      paddingY: Math.min(
        options.paddingY ?? DEFAULT_PADDING_Y,
        COMPACT_SPACING.paddingY,
      ),
      boxBorderPadding: Math.min(
        options.boxBorderPadding ?? DEFAULT_BOX_BORDER_PADDING,
        COMPACT_SPACING.boxBorderPadding,
      ),
    }
    if (
      compact.paddingX < (options.paddingX ?? DEFAULT_PADDING_X) ||
      compact.paddingY < (options.paddingY ?? DEFAULT_PADDING_Y) ||
      compact.boxBorderPadding <
        (options.boxBorderPadding ?? DEFAULT_BOX_BORDER_PADDING)
    ) {
      const retry = renderOnce(source, { ...options, ...compact })
      const retryWidth = maxLineWidth(retry, html)
      if (retryWidth < width) {
        out = retry
        width = retryWidth
        compactApplied = true
      }
    }
  }
  if (width > max) throw new AsciiWidthError(width, max, compactApplied)
  return out
}

/** The colour mode a render will use: `profile: 'markdown'` defaults to none; 'auto'/unset detect. */
function resolveColorMode(options: AsciiRenderOptions): ColorMode {
  return options.colorMode === undefined && options.profile === 'markdown'
    ? 'none'
    : options.colorMode === 'auto' || options.colorMode === undefined
      ? detectColorMode()
      : options.colorMode
}

function renderOnce(source: string, options: AsciiRenderOptions): string {
  // The ASCII layout keeps the Inter estimate; an earlier SVG render must not switch it.
  setTrebuchetMetrics(false)
  setMonospaceMetrics(false)
  // `profile` only fills in defaults; explicit options still win.
  const md = options.profile === 'markdown'
  const config: AsciiConfig = {
    useAscii: options.useAscii ?? md,
    paddingX: options.paddingX ?? DEFAULT_PADDING_X,
    paddingY: options.paddingY ?? DEFAULT_PADDING_Y,
    boxBorderPadding: options.boxBorderPadding ?? DEFAULT_BOX_BORDER_PADDING,
    graphDirection: 'TD', // Default; renderFlowchartAscii overrides this for flowcharts/state diagrams
  }

  // Resolve color mode ('auto' or unset → detect environment, otherwise use specified mode)
  const colorMode = resolveColorMode(options)

  // Merge user theme with defaults
  checkLimit('maxInputLength', source.length, options.limits)
  checkLineLength(source, options.limits)
  // accTitle/accDescr have no place in text output: drop them, never print.
  // The one exception is C4, where Mermaid draws accTitle as the title.
  const { text, accTitle, frontMatterTitle } = extractAccessibility(source)
  // Mermaid throws on a colour it cannot derive from (#3163).
  if (options.honorThemeVariables !== false) assertThemeVariableColors(text)
  const theme: AsciiTheme = {
    ...DEFAULT_ASCII_THEME,
    ...(options.honorThemeVariables !== false &&
      directiveTheme(text, options.theme)),
    ...options.theme,
  }
  const diagramType: DiagramType = detectDiagramType(text)

  // Registry dispatch (see src/ascii/registry.ts — issue #533 / #745):
  // every diagram type, including 'flowchart', is registered there and
  // dispatches to the exact same renderer calls each type's original
  // switch case (or, for 'flowchart', inline sequence) used to make.
  // `extras` carries every ASCII-only per-type option: `hyperlinks` (read
  // by 'class' and 'flowchart') and `direction` (read by 'flowchart'
  // only); both are ignored by every other registered type.
  let result = asciiRegistry[diagramType](text, config, colorMode, theme, {
    hyperlinks: options.hyperlinks ?? false,
    direction: options.direction,
    limits: options.limits,
    honorThemeVariables: options.honorThemeVariables !== false,
    accTitle,
  })

  // A front matter `title:` on flowchart/state/class/ER: a centred row over
  // the diagram (no colour/markup counted in the width), as pie does.
  if (frontMatterTitle) {
    // Width of the visible text only: skip ANSI escapes and HTML tags (a
    // measuring scan, not sanitisation; the text is never re-emitted).
    const visible = (l: string) => {
      let out = ''
      let skipTo = ''
      for (const c of l) {
        if (skipTo) {
          if (c === skipTo) skipTo = ''
        } else if (c === '\x1b') skipTo = 'm'
        else if (c === '<') skipTo = '>'
        else out += c
      }
      return displayWidth(out)
    }
    const width = Math.max(...result.split('\n').map(visible))
    const pad = Math.max(
      0,
      Math.floor((width - displayWidth(frontMatterTitle)) / 2),
    )
    result = `${' '.repeat(pad)}${colorizeText(frontMatterTitle, theme.fg, colorMode)}\n\n${result}`
  }

  return options.showCoords ? addCoordsOverlay(result) : result
}

/** @deprecated Use `renderMermaidASCII` */
export const renderMermaidAscii = renderMermaidASCII
