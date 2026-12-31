# Known differences from mermaid.js

Places where zombie-mermaid renders or parses differently from mermaid.js and the
difference is either intentional or not yet fixed. The reference is the pinned
`mermaid` devDependency (12.3.0), rendered headless through
`scripts/lib/real-mermaid.ts`; GitHub renders 12.3.0 (the pin) and mermaid.live 12.4.1 (see the
table below; `tsx scripts/lib/renderer-versions.ts` re-reads both).
The pin moved from 11.17.2 in the bump that added this note, and entries not
listed below as re-checked were measured on 11.17.2: other versions may differ.
The "Labeled Fan-In (LR)" mirrored-order entry that used to sit under layout
tie-breaks was removed after a re-check: on 12.1.0 mermaid and zombie-mermaid agree
(100% / 100%, it was 17% on 11.17.2).

## Which mermaid each surface renders (re-read 2026-12-14, #3242)

| Surface                        | mermaid | Default layout | Evidence                                                                                                                                                                                      |
| ------------------------------ | ------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pinned oracle (`package.json`) | 12.3.0  | ELK            | `mermaid.mermaidAPI.getConfig().layout` is `elk` headless                                                                                                                                     |
| GitHub ` ```mermaid ` blocks   | 12.3.0  | ELK (config)   | Renderer bundle `viewscreen.githubusercontent.com/static/assets/mermaidMarkdown-20b4b27cacbfaf2217dc.js` calls `renderer.draw(e, t, "12.3.0")` (read 2026-12-14); it was 12.2.0 on 2026-11-09 |
| mermaid.live                   | 12.4.1  | ELK            | Its `/_app/immutable` chunk calls `renderer.draw` with `12.4.1` (read 2026-12-14 by `scripts/lib/renderer-versions.ts`); it was 12.3.0 on 2026-11-10 and 12.2.0 on 2026-11-08                 |

GitHub's renderer sits in a cross-origin iframe and its bundle reports `version:"0.0.0"`, so read
the version literal passed to `renderer.draw`. Identifier fingerprints (`upperCaseDirection`,
`isUnconnected`) are not version markers: an earlier check used them, found them absent, and
wrongly concluded 12.1.0 (#2976). 12.1.0 and 12.2.0 place the dense
samples identically (gallery "Dense Duplicate Edges" TD and LR, and the #2160 sample 3
with and without `n0["n0"]`/`n1["n1"]` declarations); `layout: dagre` places them
differently. That comparison covers 12.1.0 and 12.2.0 only. Re-run the check when the pin
moves; `tsx scripts/lib/mermaid-pin-freshness.ts` prints the last versions seen.

The pin stays at 12.3.0 while mermaid.live runs 12.4.1 (#3242). Compared through
`scripts/lib/oracle-layout.ts` on 2026-12-14 (mermaid 12.4.1 installed in an empty scratch
directory, 12.4.1 published 2026-12-01): npm mermaid 12.4.1 (the version mermaid.live reports; the site's own bundle was not rendered) differs from the pin by at most
5.6 px on the 59 flowchart samples checked (56 identical to under 0.01 px; three LR
parallel-edge samples differ: "Dense Duplicate Edges (LR)" by up to 3.24 px on a node centre
and 5.6 px on an edge point, "Labeled Fan-In (LR)" and "Five Parallel Edges with Reciprocals
(LR)" by up to 4.67 px on edge points). Other diagram types were not compared, nor SVG styling
or text.

### Re-verifying

`pnpm run doctor` runs `scripts/lib/renderer-versions.ts`, which fetches both bundles and
warns when either version differs from `SURFACE_VERSIONS` in
`scripts/lib/mermaid-pin-freshness.ts` (exit 1 when it moved or the `renderer.draw` literal
can no longer be found). When it warns: update `SURFACE_VERSIONS` and the table above, then
re-render any open parity claim that names the old version on the new one. A parity issue or
PR names the GitHub, mermaid.live and pin versions.

`.github/workflows/renderer-versions.yml` runs the same script every Monday and opens (or refreshes) one
issue titled "mermaid renderer versions moved" when it exits 1.

## Subgraph inner direction

Re-checked on 12.1.0 (and 11.17.2). Given `subgraph S` holding `a --> b --> c` in a
`graph TD`:

- **No `direction`.** mermaid 11.17.2 flipped an uncrossed subgraph perpendicular to
  its parent (row inside a `TD` graph). mermaid 12.1.0, mermaid.live and GitHub do
  not: the subgraph follows its parent (column). zombie-mermaid never flips, so it
  matches 12.x. A 11.x-based comparison shows a difference that is not one.
- **Explicit `direction`.** Both versions keep it unless an edge crosses the subgraph
  boundary, or an ancestor's. An edge to or from the subgraph's own id (`X --> S`,
  `S --> Y`) does not cross it, so `direction LR` plus `X --> S` is a row. An edge to
  or from a member (`X --> a`, `c --> Y`) crosses, and the subgraph follows its
  parent. zombie-mermaid counts the subgraph's own id as inside, so it draws a column
  for the id-edge cases (#1830 fixes this).

## Layout tie-breaks and placement

Since mermaid 12.0.0, mermaid.js lays out flowcharts, state, class and ER diagrams
with ELK by default (it was dagre in 11.x; see the
[12.0.0 release notes](https://github.com/mermaid-js/mermaid/releases/tag/mermaid%4012.0.0)),
and mermaid.live renders that layout. Both engines are now ELK, but with different
options: mermaid sets no `considerModelOrder` and breaks cycles depth-first, while
zombie-mermaid uses `considerModelOrder.strategy: NODES_AND_EDGES` (set in
`packages/svg-renderer/src/layout-engine/to-elk.ts`), so node order within a layer, and
cross-axis offsets between layers, can still differ even when both assign the same
layers. The 12.1.0 comparison is in
[#1834](https://github.com/dfadler/zombie-mermaid/issues/1834).

- **Sibling subgraph order and feedback edges.** zombie-mermaid still imitates
  mermaid 11's dagre layout in one place: depth-first back edges are reversed before
  ELK runs, which mermaid 12 does not do. Sibling subgraphs tied by an edge now keep
  declaration order ([#1982](https://github.com/dfadler/zombie-mermaid/pull/1982)), so
  "Nested Subgraphs" is 100% horizontal. The remaining difference is in "CI/CD Pipeline",
  where mermaid 12.1.0 keeps `Fix & Retry` beside `Build Image` and ours puts it below
  `QA Approved?` (horizontal 90% before the dead-band below, 100% after). Tracked in
  [#1904](https://github.com/dfadler/zombie-mermaid/issues/1904).
- **Remaining small differences are tie-breaks.** "System Architecture" scores 89%
  vertical against 12.2.0 (node-size tie-break, #2058) and is the accepted remaining
  difference; "Flowchart: CJK Labels" is 100% since #2358. Every
  disagreeing node pair is one renderer calling two centres level (within the 20 px
  tolerance) and the other offsetting them. In "LR Fan-In With Bypass Edge" `B` sits
  above `A` and `C` in both renderers, 22 px in mermaid (12.1.0 and 12.2.0) and 15 px
  in ours, whose boxes are 37 px tall to mermaid's 48 px (#2058). "CJK Labels"
  used to differ too (mermaid put `B` about 19 px below `A`, `C` and `D`, ours 29 px above):
  with the feedback edge `C --> A` reversed, its track sat on the wrong side of `B`. Listing
  subgraph feedback edges first in the ELK edge order fixes it (100% on 12.1.0, #2358; the
  issue was #1941).
  "Flowchart: Five Cluster Exit Siblings (TD)"
  agreed only after `elk.spacing.edgeEdge` was raised to 40 px for graphs with three or
  more labelled edges between the same pair (#1943).
- **The 20 px tolerance has a dead-band.** A fixed cut-off split pairs whose offsets
  sat on either side of it ("LR Bypass Edge In A Chain": 15 px in ours, 22 px in
  mermaid, from 37 px against 48 px boxes). A pair now also agrees when both layouts'
  offsets are within 10 px of the tolerance and point the same way (`TOLERANCE_BAND`).
  Measured on mermaid 12.1.0 across all 105 samples: 29 of 1802 pair-axes disagreed,
  13 of them such splits; the band clears 15 and moves no sample under its floor. The
  bypass, "Dense Duplicate Edges (LR)", "Self-Loop ... (LR)" and "CI/CD Pipeline"
  samples now score 100%. "Dense Duplicate Edges (TD)" (`c` 18.5 px right of `a`, 30.1 px in
  mermaid, 0.1 px outside the band) and "Self-Loop ... (TD)" (mermaid staggers 48 and 37 px, ours stacks) stay
  under the default floor.
  A fixed 15, 25 or 30 px tolerance, or one scaled by node height, only moved the
  cliff or split other samples; marking samples "oracle n/a" would not reach the
  non-ASCII ones (#2155).

## State diagram notes

mermaid 12.3.0 joins a note to its state with a dotted, arrowless edge whose direction follows
the side keyword: `note right of X` is `X -> note`, `note left of X` is `note -> X`. So a
right note ranks below its state and a left note above it. zombie-mermaid does the same
([#2829](https://github.com/dfadler/zombie-mermaid/issues/2829)); "State: Notes" scores 100%
vertical and horizontal agreement on 12.3.0 and has no sample floor. Before that it ignored the
side (both notes hung below), which scored 83% horizontal. Both renderers share the parse.

## Sequence SVG: self-message and lifeline spacing ([#2477](https://github.com/dfadler/zombie-mermaid/issues/2477))

Measured against mermaid 12.2.0 (the latest on npm, 2026-10-31) via `scripts/lib/real-mermaid.ts`.
Matched: the self-message loop is mermaid's cubic path (`M x,y C x+60,y-10 x+60,y+30 x,y+20`),
the label is centred on the lifeline, the extra drop after a self-message is 30 px, and the
lifeline is not cut around a self-message label.

Not matched:

- **Scale.** mermaid lays out at 16 px text with 74 px actor boxes: rows are 46 px apart and
  the label centre sits 15 px above its arrow. Here the text is 11 px, actors 40 px, rows 40 px
  and the rise 10 px. The loop and the 30 px drop are mermaid's absolute sizes, so a self-message
  looks slightly larger against the text than in mermaid.

Lifelines are no longer cut around message, block-tab or `else`/`and` labels: like mermaid
12.3.0, each is one straight line ([#2706](https://github.com/dfadler/zombie-mermaid/issues/2706)).

## Sequence: `%%{init}%%` options and `link`/`links` ([#2589](https://github.com/dfadler/zombie-mermaid/issues/2589))

Measured on mermaid 12.3.0 (headless Chromium, `%%{init: {"sequence": {...}}}%%` over a
three-message sample, viewBox compared with the default).

Honoured: `mirrorActors: false` (no participant row under the lifelines, SVG and ASCII) and
`showSequenceNumbers: true` (numbers messages like `autonumber`) and
`hideUnusedParticipants: true` (drops a participant no message, `activate` or note names; a
`box` membership alone does not keep it).

Layout keys (#2703), checked against mermaid 12.3.0 by rendering each key and reading the
rects and text anchors. This renderer lays out at its own scale (16 px text in mermaid, 11 px
here), so each size or margin key moves our constant by its distance from mermaid's default
(`actorMargin: 100` moves the second lifeline 50 px, as in mermaid); a key at its default, or
absent, changes nothing.

| Option                                     | SVG                                                      | ASCII                                        |
| ------------------------------------------ | -------------------------------------------------------- | -------------------------------------------- |
| `wrap` (with `width`, `actorMargin`)       | notes wrap at `width`, messages at `width + actorMargin` | same, at 8 px a column                       |
| `noteAlign`, `messageAlign` `left`/`right` | text-anchor start/end                                    | text sits at that side                       |
| `actorMargin`, `width`                     | lifeline gap, box width                                  | minimum lifeline gap, 20 px a column (#2783) |
| `height`                                   | box height                                               | no analogue (character cells)                |
| `boxMargin`, `noteMargin`                  | row spacing, note padding                                | no analogue                                  |
| `rightAngles`, `activationWidth`           | square self loop, bar width                              | loop is already square; no width analogue    |
| `diagramMarginX/Y`, `bottomMarginAdj`      | outer padding                                            | no analogue                                  |

Nothing to honour: mermaid 12.3.0 itself ignores `actorFontSize`, `messageFontSize`,
`noteFontSize` (text stays 16 px) and `messageMargin` (rows do not move), so we match by
ignoring them. Per-message and per-note `wrap:` / `nowrap:` prefixes are honoured (they override
`wrap`, and are not drawn); on a participant name they wrap it too (#2783). A word wider than the wrap
width in a message, note or participant name splits mid-word with a `-`, as mermaid's `breakString`
does, as does a block tab or divider label word wider than the frame (#2773, #2963). The split lands
within a few characters of mermaid's, since mermaid measures proportional text in pixels and the ASCII
renderer counts columns (8 px each). A message wraps twice, as mermaid does: at `width - 20`, which
sizes the lifeline gap, then at that gap, so the line count of a long word matches mermaid's at every
width tried (#3197). Two limits remain: the gap is taken as the distance between adjacent lifelines
(a message across several lifelines wraps wider in mermaid), and ordinary text can take one more line
than mermaid, whose font is narrower than our SVG font and than 8 px a column.

`link` / `links` (participant menus): measured on mermaid 12.3.0, the menu is a
`display="none"` `actorPopupMenu` group with `<a xlink:href>` entries that only a click in a
browser opens; the viewBox is identical with and without it. Nothing visible changes in a
static image, so the line is parsed and dropped (also `properties` and `details`).

## Escaped characters in titles

mermaid.js runs every diagram title through DOMPurify and draws the result as text, so `<`, `&`
and `>` appear as literal entities: `pie title Labels <&> "quotes"` renders `Labels &lt;&amp;&gt; "quotes"`.
zombie-mermaid does the same for pie, packet, gantt, timeline, quadrant, xychart and radar titles
(checked against mermaid 12.3.0, #2998). Sequence, C4 and journey titles are not covered yet. Duplicate slice
labels such as `"R&D"` keep the first value in both renderers
([#2084](https://github.com/dfadler/zombie-mermaid/issues/2084)).

## Pie charts

Found in the #1592 snapshot audit and re-checked on mermaid 12.2.0 (the pin, which is
also the latest on npm) for #2314; the audit also checked 12.1.0, what GitHub renders.

- **Tall legend.** A legend taller than the 450px frame (about 20 slices or more) is
  clipped at the top and bottom, as in mermaid 12.3.0: the viewBox height stays 450 and
  the rows outside it are cut off. A legend wider than the frame (top, bottom or center
  with very long labels) is clipped the same way: the viewBox keeps its 490px width
  ([#2781](https://github.com/dfadler/zombie-mermaid/issues/2781)); left and right grow it.
  The ASCII table deliberately still lists every slice: it has no frame to overflow, and
  it is the only place that shows slices under 1% or past the bar's 50-cell budget, so
  cutting rows would drop data
  ([#2722](https://github.com/dfadler/zombie-mermaid/issues/2722),
  [#2782](https://github.com/dfadler/zombie-mermaid/issues/2782)).
- **Empty pie.** When every slice is zero (general-105), zombie-mermaid draws no slice paths and one
  outline circle, matching mermaid 12.3.0 (0 paths, 1 circle; only the legend width differs
  by a few pixels, [#2826](https://github.com/dfadler/zombie-mermaid/issues/2826)).
  A title-only pie (general-104, no slices at all) also draws the one outline circle (a full
  circle, not the half arc of the all-zero case), and its canvas is as wide as the title alone:
  337px, as in 12.3.0
  ([#2975](https://github.com/dfadler/zombie-mermaid/issues/2975)).
- **Pie font (default changed).** With no `font` option a pie is drawn and sized in mermaid
  12.3.0's stack (`"trebuchet ms", verdana, arial, sans-serif`, Trebuchet MS widths), not
  Inter, so canvas widths match 12.3.0 within a pixel (title + legend 547, showData 592,
  all-zero 523 against 12.3.0's 546.97, 591.33, 522.03). An explicit `font` is used for both
  drawing and sizing; a `themeVariables` or init `fontFamily` is still not read (use `font`).
  What is left is that the browser measures hinted glyphs at the drawn size while the table
  holds the font's design advances, and the viewBox width is rounded up to a whole pixel.
- **ASCII legend.** Mermaid has no ASCII output. The table lists every slice with its
  share of the whole total, including slices that get no bar cell (under 1%, or past the
  bar's 50-cell budget); a nonzero share that rounds to 0% reads `<1%`
  ([#2313](https://github.com/dfadler/zombie-mermaid/issues/2313)).
  `pie.legendPosition` places the table against the bar as mermaid 12.3.0 places the legend
  against the pie (checked headless with `scripts/lib/real-mermaid.ts`; not checked on
  GitHub / mermaid.live): `top` above ([#2974](https://github.com/dfadler/zombie-mermaid/issues/2974)),
  `bottom` below, `right` in a column right of the bar, `left` in a column left of it, and
  `center` centred on the bar's columns. `right` is the default and what any unknown value
  gets, as in mermaid. A terminal bar is one row, so for `left`, `right` and `center` the bar
  sits on the table's middle row, as mermaid centres the legend on the pie's centre; `center`
  cannot print the table over the bar without hiding it, so its rows go above and below the
  bar. No value is left unrepresented.

## Quadrant charts

Checked on mermaid 12.2.0 (the pin, also npm `latest`). `pnpm run quadrant:oracle`
renders every `Quadrant:` sample through real mermaid and compares rect, line, circle and
text positions with `layoutQuadrantChart`; they match exactly, and the weekly layout-oracle
workflow fails on a drift (`packages/svg-renderer/src/__tests__/quadrant-svg.test.ts` also
pins the campaigns numbers). Colours (below) are not compared; empty quadrant labels are (checked on 12.3.0).

- **Point colour.** Mermaid 12.2.0's default theme emits `fill="hsl(240, 100%, NaN%)"`
  for every point without a `color`, which browsers drop, so mermaid.live and GitHub showed
  near-black dots (seen when they ran 12.2.0; not re-rendered on GitHub 12.3.0 or mermaid.live 12.4.1). zombie-mermaid draws them in `var(--fg)`: the same dot on a light
  theme, still visible on a dark one. A point's own `color`, `stroke-color` and
  `stroke-width` (or its class's) are drawn as written.
- **Palette.** With no theme accent on a light background (the default), cell fills,
  border and quadrant label text are mermaid 12.3.0's default-theme values (`#ECECFF`
  stepping to `#fbfbff`, border `#c7c7f1`). A theme with an accent, or a dark one, mixes
  the accent into the background at four falling strengths instead, so the chart stays
  legible; mermaid's other themes' primary colours are not computed.
- **Text widths.** Neither renderer measures text; this library's font is not mermaid's
  `trebuchet ms`, so a long label overflows at a slightly different point.
- **Init config and theme variables.** The `quadrantChart` block of `%%{init}%%`
  (`chartWidth`, `chartHeight`, the paddings and font sizes, `pointRadius`,
  `xAxisPosition`, `yAxisPosition`, the border stroke widths) is applied as mermaid
  does, checked against 12.2.0; a non-number, negative number or unknown position is
  dropped. The `quadrant*Fill`, `quadrant*TextFill`, `quadrantPoint*`, axis text, title
  and border `*StrokeFill` variables are read under any theme, like mermaid, but only
  unless `honorThemeVariables: false` ([themeVariables](diagrams.md#themevariables)).
  ASCII ignores both. Mermaid's other theme-derived colours are not computed.
- **Empty labels.** Like mermaid 12.3.0, a quadrant with no label gets an empty `<text>`
  at the position a label would have; axis, point and title text are dropped when empty,
  in both.
- **ASCII.** Mermaid has no ASCII output. The x axis is always below the grid (mermaid's
  SVG puts it on top of a chart with no points), and point labels are in a legend, not
  next to the markers.

## Mindmaps

Checked on mermaid 12.3.0 (npm `latest`, 2026-11-06), 12.2.0 (the pin, mermaid.live) and
12.1.0 (what GitHub renders, #2184): the three place the sample mindmaps identically
(node positions equal to the last digit). `pnpm run mindmap:oracle` renders every `Mindmap:`
sample through real mermaid and compares structure (text, shape, section, classes, parents,
edge classes) exactly, our shape sizes from mermaid's measured label boxes, and our
layout and edge paths from mermaid's measured node sizes (0.01px); the weekly layout-oracle
workflow fails on a drift. The layout is a dependency-free port of the CoSE-Bilkent force
layout mermaid runs through cytoscape, bit-identical to it for a tree.

Mermaid's layout itself is not reproducible across JavaScript engines for some inputs: V8's
`Math.pow` changed its last digit between the V8 versions of the two Node releases CI runs, which is enough to rearrange
`Mindmap: Many Branches` (12 leaves on one root). The port tabulates the one `pow` it needs
with the newer V8's values (current Chromium's), so it renders the same on every Node version and
agrees with a current Chromium; a browser with an older V8 can draw such a mindmap
differently in mermaid itself.

- **Label widths, and so positions.** Mermaid measures labels in "trebuchet ms"; this
  library uses its own font's metrics. Node sizes differ by the text-width difference and,
  the layout being a physics simulation, node positions move with them: a gallery sample with
  similar-sized leaves (`Mindmap: Shapes`) comes out with the same shapes and sections but the
  leaves arranged around the root in a different order, as it would with another font in
  mermaid itself. The oracle feeds the layout mermaid's
  own sizes, so it measures the algorithm, not the font.
- **Colours.** Sections use the theme accent and its shades mixed into the background (root
  in the foreground colour), not mermaid's default-theme hsl palette with black or white
  labels. The underline of the default shape follows its section colour.
- **Icons.** `::icon()` is parsed and kept on the node; mermaid 12.3.0 draws nothing for
  it without an icon font (a node with an icon only gets a `labelBkg` class), and neither
  do we. `:::class` names are added to the node's `class` attribute, but there is no
  stylesheet to define them.
- **Not read.** The `mindmap` block of `%%{init}%%` (`padding`, `maxNodeWidth`, `colorBy`),
  `layout`, `look` and the theme variables. Labels keep bold, italic and line breaks;
  other HTML tags are dropped.
- **Empty and header-only.** `mindmap` followed only by blank lines renders nothing in
  mermaid; here it is a parse error naming the missing node.
- **ASCII.** Mermaid has no ASCII output. The tree is indented rather than radial, and a
  node's shape shows as its delimiters.

## Gantt charts

Checked on mermaid 12.3.0 (npm `latest`; mermaid.live's 12.2.0 at the time rendered the same
figures). `pnpm run gantt:oracle` renders every `Gantt:` sample through real mermaid
and compares exclude ranges, stripes, bars, task-label rows and classes, axis ticks
and labels, section labels and the title with `layoutGantt` at the same width; they
match exactly, and the weekly layout-oracle workflow fails on a drift.

- **Width.** Mermaid sizes the chart to its container (and fills it with
  `width="100%"`); this library draws a fixed 1200px frame, Mermaid's own fallback.
  The oracle compares at 1264, the headless page's width.
- **Time zone.** Mermaid reads and draws dates in the viewer's time zone; this library
  uses UTC. They differ only for charts spanning a daylight-saving change (a day is
  then 23 or 25 hours there, shifting bars by a pixel) and for a date `dateFormat`
  does not match, which is read by `new Date()`.
- **`topAxis`.** Mermaid 12.3.0 (and 12.2.0) fails on the `topAxis` statement with
  `TopAxis is not a function` (the grammar calls a method ganttDb does not have),
  so there is nothing to match; the statement works here, and the `topAxis` config
  key works in both.
- **Today line.** Mermaid always draws it; here it is drawn only while today is
  inside the chart's dates, so a chart in the past or future is byte-stable.
- **Task labels.** Whether a label sits inside its bar, or to its right or left,
  depends on its measured width, which differs between this library's font and
  mermaid's `trebuchet ms`; the oracle reports such a difference as a note, not a
  mismatch. Labels are trimmed (Mermaid keeps trailing blanks, which SVG collapses).
- **Palette.** Colours come from the theme (accent bars, foreground-tinted done
  tasks and grid); the third section keeps Mermaid's yellow stripe and critical tasks
  keep its red. Mermaid's other theme-derived colours are not computed.
- **Ids.** Mermaid gives each bar and label an `id` made of the diagram id and the
  task id, which collide when two diagrams share a page; here they are
  `data-task` attributes, and exclude ranges carry `data-date`.
- **Unscheduled tasks.** A task whose `after` chain never resolves (a cycle), or
  whose first task has no start date, is a parse error here; Mermaid renders a
  broken chart.
- **Config.** The `gantt` keys of `%%{init}%%` that change what is drawn are read
  (see [Gantt Charts](diagrams.md#gantt-charts)), the size keys included (checked
  against mermaid 12.3.0); only `useWidth` is ignored, as the frame is a fixed 1200px.
- **`excludes` at the end of a chart.** A run of excluded days still open at the
  last day is not shaded, as in Mermaid.
- **ASCII.** Mermaid has no ASCII output; see [ASCII Gantt Charts](diagrams.md#ascii-gantt-charts).

## XY charts

Found in the #1592 snapshot audit and re-checked on mermaid 12.2.0 for #2314 (the audit
also covered 12.1.0). Unless noted, these are choices, not bugs.

- **SVG styling.** Matches mermaid 12.3.0 ([#2857](https://github.com/dfadler/zombie-mermaid/issues/2857)):
  square bars, no legend, and a second bar series drawn over the first. Lines are straight
  segments with no point markers, there is no grid, and each axis has a line and tick marks
  (mermaid has no option for curved lines in 12.2.0, 12.3.0 or on `develop`).
- **Bar thickness.** Bars follow mermaid 12.2.0's band formula ([#2515](https://github.com/dfadler/zombie-mermaid/issues/2515)):
  95% of the smaller of twice the axis padding and the tick distance. Mermaid pads by
  half the widest category label as it measures it in the browser, on a plot about 660 px
  wide; ours estimates the text on a 600 px plot, so with long labels (the Product Sales
  sample) a bar's share of the spacing can differ by up to about 0.13. The oracle allows 0.15.
- **Numeric x-axis range.** SVG uses mermaid's linear axis: a label at every d3 tick,
  points placed by value, a horizontal chart's range running bottom-up
  ([#1592](https://github.com/dfadler/zombie-mermaid/issues/1592)). The ASCII renderer
  has its own layout and still treats the range as evenly spaced labels at the data
  points, so `0 --> 100` with 5 bars labels 0, 25, 50, 75, 100 there.
- **Unquoted titles and labels drop their spaces, as in mermaid 12.3.0.** `title Week 1 sales`
  reads `Week1sales`, `x-axis [New Users]` reads `NewUsers`, `y-axis Y Z 0 --> 5` reads `YZ`
  (letters and digits only for titles; categories also allow `+ = * # _ . & -`). A one-word
  `x-axis Foo [a, b]` title works; `x-axis Foo Bar [a, b]` is rejected by mermaid and is
  not special-cased here. Quote a label (`"New Users"`) to keep its spaces.
- **Rejected input fails with our own error text, not mermaid's** ([#2785](https://github.com/dfadler/zombie-mermaid/issues/2785), checked against mermaid 12.3.0). Both reject the same sources (`x-axis [a;b, c]`, `x-axis [/users, b]`, `x-axis [a, , b]`, `x-axis [a, b`, `bar [1, x, 3]`, `bar [1, 2`, `line [1,,3]`, `title "unclosed`, `y-axis 0 --> x`, `bar 1,2,3`); nothing renders either way. Mermaid's message is its jison lexer/parser text: `Parse error on line N:`, a clipped source excerpt with a caret, and `Expecting 'SQUARE_BRACES_END', 'COMMA', got 'SEMI'` (or `Lexical error on line N. Unrecognized text.`). The expected-token list comes from its LALR tables and the excerpt is not reliable (it runs the header into the first line, `...chart-betax-axis [a;b, c]`), so it is not reproduced. Ours is `Line N: ...` naming the directive or value and what is allowed. Tools that match on mermaid's message text will not match ours. One accept/reject difference is not about text: `x-axis [a, b] extra` is rejected by mermaid (`got 'ALPHA'`) and accepted here, the trailing text ignored.
- **Negative and mixed-sign bars match mermaid 12.3.0** ([#2880](https://github.com/dfadler/zombie-mermaid/issues/2880), after #2772 for flat series). Mermaid draws every bar from the start of the value axis (the bottom, or the left edge when horizontal) to the value, never from zero. `bar [-5, 5]` is an 8 px stub next to a full-height bar, and `bar [-2, -5, -8]` gives three steps down (full, half, stub); horizontal bar lengths are linear in value from the left edge. Both SVG and ASCII do the same. A bar at the axis minimum is the stub, not nothing.
- **Value-axis padding and x labels match mermaid in SVG only; flat data matches in both**
  ([#2567](https://github.com/dfadler/zombie-mermaid/pull/2567), checked on mermaid 12.2.0;
  flat data in ASCII: [#2727](https://github.com/dfadler/zombie-mermaid/issues/2727), checked
  on mermaid 12.3.0). The value axis keeps half a label's height (half its width, horizontally)
  of padding inside its line, so the smallest bar and the lowest line point stay visible. A flat
  series (`bar [42]`, `[0, 0, 0]`: every value across all series equal, with no explicit
  `y-axis` range) gets one tick in the middle of the axis, as mermaid does, in both SVG and ASCII.
  Differing flat series (`bar [42, 42]` with `line [10, 10]`) and explicit ranges keep several ticks. Every x-axis category is labelled, even when neighbouring labels touch,
  as mermaid does (the #1243 thinning is gone from SVG). ASCII widens the plot instead (see the
  ASCII tick entry below).
- **ASCII category labels widen the chart; they are never cut** ([#2698](https://github.com/dfadler/zombie-mermaid/issues/2698), checked against mermaid 12.3.0). Mermaid prints every category in full on a plot of fixed width and lets neighbours overlap; it does not truncate or rotate (`Engineering`, `ProductManagement`, `CustomerSuccess`, `HumanResources` in the long-label gallery sample). A terminal cannot overlap text, so the ASCII renderer widens every band until no two neighbouring words touch (one blank cell between them). A 60-column plot gives each of up to 10 categories `60 / n` columns, and `6` columns each beyond that; the bands only grow once a word label leaves less than one blank cell to its neighbour, so eight categories fit labels up to 6 characters and `Marketing` makes the whole chart wider. The chart is as wide as its labels need, with no cap. Numbers and dates are still thinned (every n-th shown) rather than widening the chart, where mermaid shows them all. Words in a horizontal chart already get a gutter as wide as the longest label.
- **ASCII value and numeric-axis ticks: every mermaid tick is labelled**
  ([#2310](https://github.com/dfadler/zombie-mermaid/issues/2310), checked on mermaid 12.3.0;
  not checked on GitHub / mermaid.live). Mermaid has no ASCII output, so the comparison is the
  list of tick labels and their order. A label needs its own row and a blank row after it, so a
  vertical chart's plot is `max(20, 2 * (ticks - 1) + 1)` rows tall (21 rows for the usual 11
  ticks `0, 100 ... 1000`; at most ~41 for d3's largest tick counts) instead of dropping every
  other tick. A horizontal chart's value axis and a numeric x range are widened the same way
  until no tick label touches its neighbour. A horizontal chart with a numeric x range
  (`x-axis 2020 --> 2024`) draws it as mermaid does: a tick at every nice value up the left
  edge, the first point at the bottom. Horizontal charts also draw the category axis title,
  rotated down the left edge (`Month` in the init-config sample), which was missing
  ([#2678](https://github.com/dfadler/zombie-mermaid/issues/2678)).

## ASCII: LR/RL sibling gap is `paddingY - 1` ([#2350](https://github.com/dfadler/zombie-mermaid/issues/2350))

Intentional. In LR (and RL) layouts the blank-row gap between sibling nodes is `paddingY - 1` (never below 1),
4 rows at the default of 5, against mermaid 12.2.0's 40 px gap between 48 px nodes. TD keeps
`paddingY` as is. Because of the offset, `-y 5` no longer gives the old LR gap; pass `-y 6`
for it.

## ASCII: several sources into one target share the target's face

Intentional ([#1826](https://github.com/dfadler/zombie-mermaid/issues/1826)). The ASCII
renderer gives each of several edges between the _same pair_ of nodes its own lane and
arrowhead (`assignParallelEdgeLanes`, `packages/ascii-renderer/src/edge-routing.ts`), and
lengthens the box face when there are more than three. Edges from _different sources_ into
one target are left out of that: they keep merging onto the target's face. Giving each
its own face cell would change `Labeled Fan-In (LR)` and widen every fan-in diagram. No
output target (charset, width, markdown profile, MCP) forces this; it is a choice.

```mermaid
flowchart LR
  A -->|one| T
  B -->|two| T
  C -->|three| T
  D -->|four| T
```

- **zombie-mermaid (ASCII).** The four edges join into one trunk ending in a single
  arrowhead on `T` (`TD` does the same, one head per side). Each label stays on its own
  source's stroke, so every edge is still readable and attributable, but a reader cannot
  count four heads.
- **mermaid.js.** Four separate paths, each with its own arrowhead, stacked against the
  same face of `T`. The heads overlap and the stack looks cramped, but there are four.

Checked on mermaid 12.1.0 (the pinned `node_modules` build, rendered headless in Playwright
Chromium through `scripts/lib/real-mermaid.ts`; four `flowchart-link` paths, four
`marker-end` arrowheads, both `LR` and `TD`) and on the current renderer's ASCII output
(unicode charset). Not checked: mermaid 11.x, mermaid 12.2.0 or later, mermaid.live and
GitHub for this sample, the `ascii` charset, and fan-ins with more than the four sources
above.

## ASCII: a self-loop sits on the flow-side faces, not where mermaid puts it

Not fixed ([#2101](https://github.com/dfadler/zombie-mermaid/issues/2101)). Mermaid
12.1.0 and 12.2.0 (and mermaid.live, which ran 12.2.0 when checked) draw `a --> a` as a small loop on
the node's **left** face in `TD` and `BT`, and on its **top** face in `LR` and `RL`,
alone or beside other edges. The ASCII renderer draws it on the flow-side faces: out of
the bottom and back in at the right in `TD`/`BT`, out of the right and back in at the
bottom in `LR`/`RL` (`selfReferenceDirection`, `edge-routing.ts`). The SVG renderer does
match mermaid 12.3.0 here ([#2740](https://github.com/dfadler/zombie-mermaid/issues/2740)).

```mermaid
flowchart TD
  a --> a
  b --> a
  a --> c
  b --> c
  c --> a
```

- **Why not moved.** The left (`TD`/`BT`) or top (`LR`/`RL`) face of a node in the first
  grid column or row has no gutter beside it, so the layout would have to grow a leading
  column or row for it, and in the middle of a diagram that face is usually another
  edge's. The loop's legs, its arrowhead cell, duplicate loops, hugging a neighbour's lane
  (`hugLoop`, #2025/#2070) and labelled loops are all built around the current faces, so
  the move touches every self-loop, for a difference in where a small loop is drawn.
- **What does hold.** The loop shares no stroke with another edge ([#2098](https://github.com/dfadler/zombie-mermaid/pull/2098)),
  and the edges around it get a stroke and an arrowhead each ([#2100](https://github.com/dfadler/zombie-mermaid/issues/2100)).
- **Layout.** The two samples sit under the default 85% oracle floor for a placement
  reason that has nothing to do with the loop: mermaid staggers the three nodes
  (`SAMPLE_FLOORS`, `scripts/lib/layout-agreement.ts`).

Checked on mermaid 12.1.0 and 12.2.0 (headless Playwright) and mermaid.live (12.2.0, `TD`
only); GitHub's render was not reachable. See the comment on #2101 for the numbers.

## ASCII: node shapes are character-cell silhouettes ([#2164](https://github.com/dfadler/zombie-mermaid/issues/2164))

The owner decided nodes may grow (width or rows) to get a mermaid silhouette, one shape
family per PR. Done: **stadium**, **hexagon**, **diamond**, **circle**, **subroutine**, **asymmetric**, **trapezoid**, **parallelogram** and **double circle**. Mermaid 12.2.0 (the pin and npm latest
agree) draws a stadium as a pill with semicircular ends and a hexagon with points at the
left and right middle.

- **Stadium.** Rounded top and bottom rows (`╭─╮` / `╰─╯`, `.-.` / `'-'` in ASCII) with `(` `)` on
  every row between. Same grid cell as before. The grid could draw a semicircular end (the
  circle's), but at the default 5 rows that end is two columns deep, the same as the circle's, so a
  pill drawn that way would be the circle one column wider and the two shapes could not be
  told apart; the `(` `)` rows keep them distinct.
- **Hexagon.** Diagonals `╱ ╲` (`/ \`) cost one column per row and meet at `<` `>` on the
  middle row. A one-line label keeps the rectangle's width; a taller label, or a narrow one
  next to a tall one, grows the node so the diagonal stays a cell clear of the text.
  When a neighbour makes the row count even there are two point rows.
- **Charsets and wide glyphs.** No fallback to the old corner glyphs was needed: every
  border glyph is one cell wide in both charsets, so a CJK or emoji label (two cells per
  glyph) never moves the border, and `/ \ < >` read as a hexagon in ASCII.
- **Edges.** They still attach at the box faces (middle row on the sides, middle column on
  top and bottom); a side edge starts beside the `(`/`)`/`<`/`>` point instead of replacing it.
- **Diamond** (`{x}`). A rhombus with `<` `>` at the left and right middle and the top and
  bottom rows as a point (`╱╲` / `╲╱`, `/\` / `\/` in ASCII). Mermaid 12.3.0's diamond is as
  tall as it is wide at every label size, so the node grows rows with its width: about
  `columns / 2` (a cell is about twice as tall as wide), rounded to an odd count so one middle
  row carries the `<` `>` and the edges, and never fewer than the box's 5. A short label stays at 5
  rows; a 24-column diamond is 11 rows (#2707). Widths are rounded up to an even count so the top point is two
  glyphs; when a neighbour makes the width odd the point has a `─` between them. An edge
  leaving the top or bottom starts beside the point glyph rather than replacing it.
- **Circle** (`((x))`). An ellipse: rounded top and bottom rows, `╱ ╲` on the rows between,
  `(` `)` on the middle row (`.-.` / `'-'`, `/ \` in ASCII). Mermaid's circle is round in
  pixels and so is ours: rows grow with the width as for the diamond (#2707), so it is a
  7-column, 5-row minimum shape, and a 22-column one is 11 rows. Edges attach as for the stadium.
- **Corner glyphs of the outline.** `╭ ╮ ╰ ╯ . '` and the diagonals are now protected from
  an edge stroke like `( ) < >` are, so a port on a corner column starts beside it.
- **Cylinder** (`[(x)]`). Mermaid 12.3.0 (neo and classic looks) draws a full ellipse on top
  (back and front rim) and a single arc at the bottom. Ours has the rim rule `│───│` under
  the top edge and nothing above the bottom edge (`╰───╯` is the bottom arc), so a cylinder is
  as tall as a plain box. It used to draw a second rule above the bottom edge
  ([#2164](https://github.com/dfadler/zombie-mermaid/issues/2164)). The horizontal cylinder
  (`h-cyl`) shares this glyph set, so it lost the lower rule as well.
- **Subroutine** (`[[x]]`). Mermaid 12.2.0 draws a rectangle with a second vertical line
  just inside each side. Ours is the same: `┌┬──┬┐` / `││ x ││` / `└┴──┴┘` (`+` and `|` in
  ASCII), two columns wider than a plain box. The inner bars are on the node's own columns,
  so edges still attach at the outer border and the invariants are unchanged.
- **Asymmetric** (`>x]`, partial match). Mermaid 12.2.0 (also the npm latest) draws a
  rectangle with an inward point on the left side, in every direction (RL does not mirror
  it). Ours is a plain box whose left wall is blank on the middle row with a `>` tip one
  cell in and `╲` / `╱` on the rows beside it (`\` / `/` in ASCII; they replace the left
  corners in a 3-row box), widened by a column so the label clears the tip.
  Edges still attach at the outer border, so an edge arriving on the notch stops one cell
  short of the tip (`►` then a blank, then `>`); an edge leaving from the notch face in RL
  starts at the tip's neighbour (`┤>`). Mermaid's diagonal sides are not drawn.
- **Trapezoid** (`[/x\]`, `[\x/]`). Mermaid 12.2.0 (also the npm latest) slants both sides
  by half the node's height over its height, wide edge at the bottom for `[/x\]` and at
  the top for `[\x/]`, in every direction (BT does not flip it). Ours slants one column
  per row (`╱ ╲` / `/ \`; a cell is about half as wide as tall, so the slope matches),
  and the base row is `╱──╲` like the narrow one, so a node is wider by its slant (at
  least `2 × rows + 1` columns). A label row that would touch the slant flattens it
  there. A node a neighbour stretches taller than that width allows spreads the same
  slant over every row (a column may repeat) rather than losing it. Side edges attach at the node's outer face, then a post-pass extends the stroke
  (and moves an arrowhead) across the blank cells to the slanted wall.
- **Parallelogram** (`[/x/]`, `[\x\]`). Mermaid 12.2.0 (also the npm latest) leans both
  sides the same way, top edge shifted right for `[/x/]` and left for `[\x\]`, in every
  direction (BT and RL do not flip or mirror it). Ours leans one column per row (`╱` / `╲`,
  `/` / `\`) with `╱──╱` on the top and bottom rows, so a node is wider by its slant (at
  least `2 × rows + 1` columns). A wall that would touch a label row stops short of it.
  A node stretched taller than that width allows spreads the lean over every row.
  Edges attach as for the trapezoid: at the outer face, with a post-pass that extends the
  stroke (and moves an arrowhead) across the blank cells to the slanted wall. Under RL the
  outline is mirrored back within its own rect so the lean matches LR (#1701).
- **Double circle** (`(((x)))`). Mermaid 12.2.0 (also the npm latest) draws two
  concentric circles with a small gap, in every direction. Ours is the circle outline
  twice: the outer ring over the whole node, the inner one two columns and one row in
  (`╭╮ ╱╲ ( )` and `.'` `/\` in ASCII), so `( ( x ) )` on the middle row. The node is two
  rows taller and four columns wider than a circle, so a one-line label is 7 rows with a
  5-row inner circle (5 rows with a 3-row inner pill at `boxBorderPadding: 0`), the rows
  of every node on the same layout row grow with it, and the label rows keep the inner ring a cell clear of the text. Edges
  attach at the outer ring as for the circle. The ring gap is one cell, not mermaid's
  proportional gap. The outer ring grows rows with its width as for the circle (#2707),
  so 7 rows is the minimum and a wide label's node is about `columns / 2` rows.
- **Re-checked against 12.3.0.** Every shape above was rendered again in mermaid 12.3.0
  (`look: neo` and `look: classic`): same silhouette class as 12.2.0, except the
  cylinder's bottom (above). Circle, double circle and diamond are 1:1 in 12.3.0 at every
  label size, and ours now matches to within one row (#2707).
- Every shape in the issue is now drawn as a silhouette; the remaining differences are the
  ones listed per shape above (diagonals and curves quantised to cells).

## ASCII: LR skip edge beside a reciprocal pair (partial match)

[#2100](https://github.com/dfadler/zombie-mermaid/issues/2100). For the `LR`/`RL` form
of the sample above, the renderer now follows mermaid 12.2.0's topology: `b --> a` and
`b --> c` leave `b` on separate rows, `b --> c` runs under `a` with an arrowhead of its
own at `c`, the loop on `a` sits above it, and `a --> c` / `c --> a` are two strokes
between `a` and `c`. It is not a full match:

- **`b --> c` enters `c`'s bottom face.** Mermaid enters `c`'s left face. A second
  stroke on the left face would need a taller box.
- **The loop leaves `a`'s right face and re-enters its top.** Mermaid leaves and
  re-enters the top. The first row gets a blank margin row for it.
- **Narrow trigger** (`backStraight`, `edge-routing.ts`): `LR`/`RL`, no subgraphs, no
  labels on the pair, a skip edge sharing an end with the pair, no loop on that skip
  edge's ends, and at most 3 non-loop edges in total on each node of the pair (the
  pair's own two edges plus one more, the skip edge). Busier shapes and every other
  reciprocal pair keep the U under the row.
- **Boxes on the pair take 5 rows.** The two strokes need three cells on each side
  face (a 3-row box has one), so the pair's nodes grow, as boxes with several side-face
  edges already do. Mermaid's boxes do not change height.

Checked against mermaid 12.2.0 (the pin and npm latest), headless via
`scripts/lib/real-mermaid.ts`.

## Class: lollipop interfaces

Not a difference any more for one-ended lollipops
([#2117](https://github.com/dfadler/zombie-mermaid/issues/2117),
[#2135](https://github.com/dfadler/zombie-mermaid/issues/2135)): `A ()-- B` / `B --() A` draw
the name beside a small circle joined to `B` by a stem, with no `A` box unless `A` has
members, an annotation, another relationship, a note or a namespace, in both SVG and ASCII,
as mermaid.js does (12.1.0 and 12.2.0 agree). `()--()` is an ordinary boxed line with a
circle at both ends, in mermaid and here.

Dotted lollipops (`()..`, `..()`, `()..()`) parse and draw a dashed stem, as in mermaid
12.3.0.

## Class: edge corners in SVG

mermaid 12.1.0 and 12.2.0 draw class edges orthogonally with 7 px rounded corners (not
smooth curves, [#2104](https://github.com/dfadler/zombie-mermaid/issues/2104)); ours has
sharp corners. Relationship labels sit on the edge over a background plate in both.

## Class: LR and RL in ASCII

Class diagrams with `direction LR` or `direction RL` are drawn in ASCII like the SVG, with
each level in a column and `RL` as the mirror
([#2158](https://github.com/dfadler/zombie-mermaid/issues/2158); mermaid.js 12.1.0 and 12.2.0
agree on the arrangement). The top-down and `BT` drawings are the class renderer's own level
rows; `LR` and `RL` are lowered onto the flowchart ASCII grid instead (classes become boxed
nodes, relationships become edges, namespaces become frames), so a few things follow the
flowchart, not mermaid:

- Boxes in a column share one width and boxes on a row share one height; the extra rows stay
  empty at the bottom of the last compartment (a box with one compartment is centred).
  mermaid.js keeps each box at its own size.
- A parent with several children leaves by one face and branches off a shared trunk, instead
  of one line per child from the parent's flow-side face.
- A line that meets a box side on a compartment divider row is joined to it (`┼`); it can
  look as if it crosses the box.
- Namespace frames, labels and routing around obstacles are the flowchart's, so they differ
  in detail from the top-down class drawing.

`RenderOptions.direction` still does not apply to class diagrams.

## `themeVariables` are honoured by default, and only a subset

Added opt-in in [#2108](https://github.com/dfadler/zombie-mermaid/issues/2108), on by
default since [#2856](https://github.com/dfadler/zombie-mermaid/issues/2856) to match
mermaid 12.3.0 (`primaryColor` under `theme: base`, `lineColor` and `pie1` render the same
paint). Mermaid applies `%%{init: {"themeVariables": {...}}}%%`; zombie-mermaid maps a
subset onto its tokens, and a caller who wants the host's `bg`/`fg` theme to win over text
inside the diagram sets `honorThemeVariables: false`. Checked on mermaid 12.1.0 and 12.2.0 (headless Chromium, computed
paint, identical results):

| Input                                                                                             | mermaid.js 12.1.0 / 12.2.0              | zombie-mermaid                                                                                    |
| ------------------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `theme: base` + `primaryColor`, flowchart                                                         | node fill follows it                    | ignored; with the option: node fill (`surface`)                                                   |
| `primaryColor` under the default, `dark`, `forest`, `neutral` themes                              | ignored                                 | same                                                                                              |
| `primaryTextColor`, `primaryBorderColor` (`base`)                                                 | text colour; start of a border gradient | ignored; with the option: `fg`; `border` (flowchart and state: start of a border gradient, #3164) |
| `lineColor`, any theme                                                                            | edge and arrowhead colour               | ignored; with the option: `line`                                                                  |
| `pie1`..`pie12`, any theme                                                                        | the Nth slice in source order, wrapping | ignored; with the option: same                                                                    |
| unparsable `primaryColor`, `lineColor`, `primaryTextColor` (`#12345`; the last two under `base`)  | throws `Unsupported color format`       | same (`MermaidParseError`, #3163)                                                                 |
| invalid `pie1` (`notacolor`)                                                                      | slice painted `#333`                    | ignored, theme colour kept                                                                        |
| `secondaryColor`, `tertiaryColor`, `background`, `fontFamily`, `nodeBorder`, `pie*TextColor`, ... | applied or used to derive other colours | not supported, listed in `InitConfig.ignored`                                                     |

Mermaid derives many colours from `primaryColor` (secondary/tertiary, subgraph
fill, the other pie slices); zombie-mermaid does not, so a
`base` diagram with only `primaryColor` set does not look the same in both. Only
flowchart, state and pie read the directive. Details and the opt-in table:
[Configuration directives](diagrams.md#themevariables).

## Invalid colours are ignored, not refused

Decided in [#2345](https://github.com/dfadler/zombie-mermaid/issues/2345) (policy from
[#1523](https://github.com/dfadler/zombie-mermaid/issues/1523)). An invalid colour in a
`style`/`classDef` line (`fill:notacolor`, `stroke:#zzz`) does not fail the render:
mermaid.js 12.1.0 and 12.2.0 render the diagram without raising, and the browser drops
the bad declaration, so the default paint stays. zombie-mermaid also renders and drops
the value (it never reaches the SVG). The agentic-mermaid project refuses such input by
name instead. The difference is deliberate, not a gap: parity with mermaid.js here means
tolerating the input. (An unparsable `primaryColor`, `lineColor` or `primaryTextColor` is a separate case, listed in
the table above: mermaid throws and so does zombie-mermaid.)

## ASCII: opt-in layout-faithful mode (`--layout mermaid`)

The default ASCII renderer lays flowcharts out on its own grid, so node order and spacing
differ from mermaid's. `zombie-mermaid render <file> --ascii --layout mermaid` (library:
`renderMermaidASCIIWithLayout(src, { layout: 'mermaid' })` from `zombie-mermaid/ascii-layout`)
instead draws mermaid's own ELK layout (`packages/elk-layout`, `packages/ascii-layout`; #2177).
Opt-in only: without the flag the output is byte-identical to before.

- **Fallback, never silent.** Subgraphs, shapes the layout does not model, non-flowchart
  diagrams, a layout error, or a missing `elkjs-0.12.0` make it use the standard renderer; the
  CLI prints `layout-faithful: <reason>; used standard renderer` on stderr and the API returns
  `path: 'standard'` plus `fallbackReason`. On success stderr says `layout-faithful: used
  mermaid's ELK layout` and the result carries a `note`.
- **Width cap and fallback.** The drawing is capped at 120 columns (`--max-width <n>` /
  `maxCols` sets another cap): blank gaps between node groups are shrunk to fit, boxes never
  are. A diagram whose boxes alone exceed the cap (e.g. a long LR chain of wide labels) falls
  back to the standard renderer by default, with `layout-faithful: layout-faithful output is N
  columns, over the 120-column cap; used standard renderer` on stderr (API: `fallbackReason`).
  To get the wide layout-faithful text anyway, use `--layout mermaid-wide` (API:
  `maxCols: Infinity`).
- **Crowded faces grow the box.** Every parallel edge is drawn (mermaid@12.3.0 draws them all),
  one per character row or column, so a node with many edges on one face is taller or wider than
  mermaid's box: a character cell holds one line, so eight lanes need eight rows. The older
  merged drawing is opt-in (`facePolicy: 'merge-then-grow'` in `@zombie-mermaid/ascii-layout`).
- **Plain drawing at a fixed scale.** `-x/-y/-p`, `--coords`, `--theme` colors, `--hyperlinks`
  and `--max-width` compaction (it is the column cap instead) do not apply to it (they apply to a fallback render).
- **Pinned to mermaid 12.3.0 + elkjs 0.12.0.** The layout is only faithful to that pair, which
  matches the repo's oracle pin (`pnpm run elk-layout:oracle`; the flat gallery differences that
  remain are listed in `packages/elk-layout/README.md`, "Known gaps").
- **Dependency.** `elkjs-0.12.0` (`npm:elkjs@0.12.0`) is an optional peer dependency of
  `zombie-mermaid`, kept separate from the `elkjs` the SVG renderer uses. The layout
  code is bundled into lazy chunks that load only when the option is used. The MCP tool does not
  expose it.

## C4: a title-only diagram draws its title

`C4Context` with a `title` and no elements: mermaid.js 12.1.0 and 12.2.0 both emit
`viewBox="0 -70 200 187"` with the title at `x="-150"`, which is left of the
viewBox, so the title is clipped and invisible (checked headless in Chromium, #2282).
zombie-mermaid deliberately draws it: the SVG canvas is `2 * 50 + title width` by 80,
with the title inside, and the ASCII output prints the title (mermaid has no ASCII
output). A diagram with no title, elements, or boundaries still renders nothing.

## Flowchart SVG presentation (#2476, #2493)

Re-measured on current main against mermaid 12.3.0 (headless, `scripts/lib/real-mermaid.ts`
with a scratch `npm i mermaid@12.3.0`). Head colour, dotted pattern, thick width, arrowhead
size and shape, separate heads for edges into one node (spaced about a sixth of the node
width apart, as mermaid does), a `classDef`/`style` fill with no `color:` keeping the
default dark text ([#2637](https://github.com/dfadler/zombie-mermaid/issues/2637)), the
hexagon's angled-side inset (height / 3.5), and the LR/RL parallelogram yes/no routing
(including the `D --> B` back-edge, which enters the diamond's lower side) all match. The
edge-label background matches too: a box the size of the text, no border, no padding
([#2854](https://github.com/dfadler/zombie-mermaid/issues/2854)); only the fill colour is ours.

## Flowchart `curve` directive is ignored ([#2729](https://github.com/dfadler/zombie-mermaid/issues/2729))

mermaid 12.3.0 draws the same rounded orthogonal ELK edges for every
`%%{init: {"flowchart": {"curve": ...}}}%%` value (basis, linear, step, stepBefore,
stepAfter, natural, cardinal, monotoneX, bumpX, catmullRom: identical edge paths, checked
headless with a scratch `npm i mermaid@12.3.0`). So do we: the directive and front-matter
`config.flowchart.curve` are ignored. The `curve` render option still applies.

## Known limitations (not intentional, not yet fixed)

## ER diagrams

zombie-mermaid's ER parser (`packages/mermaid-parser/src/er/parser.ts`) is a
line-oriented parser rather than mermaid.js's grammar, so it is more lenient in
some places and stricter in others.

**Unquoted relationship labels.** Matches mermaid 12.3.0 ([#2853](https://github.com/dfadler/zombie-mermaid/issues/2853)):
an unquoted label is word tokens, and a word that starts with `one`, `many` or `to`
(also `only one`, `zero or more`, `many(0)`), a number, or a character such as `,` `(` `<`
is a parse error in both. Quote the label (`: "one-to-one"`) to keep it. `opt-to-many`,
`a-to-b`, `has owns` and `"one-to-one"` parse in both.

## YAML front matter: a subset ([#2585](https://github.com/dfadler/zombie-mermaid/issues/2585))

Checked against mermaid 12.3.0. A leading `---` ... `---` block is accepted on every diagram type, and `config:` is applied like the matching `%%{init}%%` directive (a later in-body init wins, as in mermaid). Differences:

- `title:` is drawn as in mermaid 12.3.0: above flowchart, state, class and ER (a 54px band, 18px centred text), and as the chart title of sequence, pie, xychart and quadrant, where the diagram's own `title` wins. C4 and architecture draw nothing, as in mermaid. In ASCII the title is a centred row above the diagram for flowchart, state, class and ER (mermaid has no ASCII output to compare).
- The YAML is a small indentation-based subset: nested `key: value` maps under `config:`, quoted and bare scalars, numbers, booleans, `#` comments. Flow style (`{a: 1}`), lists and multi-line scalars are skipped silently; mermaid parses full YAML and rejects malformed YAML with an error, we do not.
- Like mermaid, the opening `---` must be the very first line (a blank line, BOM, spaces or `%%` comment before it is not front matter) and an empty block is not accepted. An unterminated block errors at the opening line.

## Class, ER and state `%%{init}%%` / front-matter config ([#2786](https://github.com/dfadler/zombie-mermaid/issues/2786))

Measured on mermaid 12.3.0 (headless Chromium, each key rendered with and without). Init and front
matter share one code path. SVG only: ASCII has no pixel padding, so these keys do nothing there.

- **Read: `class.padding`** (default 12), as a delta from the default: box width gains 2 per unit,
  each compartment gains 2 above and below (mermaid: 6 per unit over three compartments). **`class.hideEmptyMembersBox`**
  drops both empty compartments of a class with no members (a class with one empty compartment keeps it, as in mermaid).
- **Read: `er.diagramPadding`** (default 20), **`er.entityPadding`** (default 15) and **`er.minEntityWidth`** (default 100),
  as deltas from the default on our scale: a bare entity grows 2 wide and 3 tall per unit of `diagramPadding`, each attribute
  column 1.25 wide; the header and every row grow 1.25 tall per unit of `entityPadding`; `minEntityWidth` floors the width of
  every entity (ours already floors a table at 140).
- **Not read, no effect in mermaid 12.3.0:** `class.titleTopMargin`, `dividerMargin`, `textHeight`, `nodeSpacing`, `rankSpacing`,
  `diagramPadding`; `er.layoutDirection`, `minEntityHeight`, `nodeSpacing`, `rankSpacing`, `stroke`, `fill`, `fontSize`;
  every `state` key except `useMaxWidth` (`padding`, `nodeSpacing`, `rankSpacing`, `fontSize`, `forkWidth`, `compositTitleSize`,
  `radius`, ...). The `state` block is reported as ignored.
- **Not read:** `class.layout` (changes the engine, see ELK note above) and `useMaxWidth` (only the `<svg>` sizing attributes).
- **Also measured:** the `architecture`, `xyChart` and `c4` blocks, in the sections below.

## Architecture `%%{init}%%` / front-matter config ([#2907](https://github.com/dfadler/zombie-mermaid/issues/2907))

Measured on mermaid 12.3.0 (headless Chromium, each key rendered with and without; its layout is
deterministic, two default renders agree exactly). Init and front matter share one code path. SVG only: ASCII
has no pixel units, so these keys do nothing there.

- **Read: `architecture.padding`** (default 40) pads the page and every group: the canvas grows 4 per unit on each
  axis, a group's border sits `padding + 2.5` from the services it holds. The `padding` render option still sets
  the page margin when the caller passes it; the group padding always follows the config.
- **Read: `architecture.iconSize`** (default 80) is the tile edge. The icon glyph and the empty-service box scale with it,
  a label wraps at 1.5 tiles. The group's corner icon is not tied to it: it is `padding * 0.75` (30 by default).
- **Read: `architecture.fontSize`** (default 16) only sets the room under a label: a group's bottom edge sits `fontSize + 1`
  below the tile, and the label is measured at that size. The text is still drawn at the same size, as in mermaid.
  At any size but 16, a group also widens to hold each member's label on one line in sans-serif at that size, as
  mermaid's does ([#3222](https://github.com/dfadler/zombie-mermaid/issues/3222)).
- **Read: `architecture.idealEdgeLengthMultiplier`** (default 1.5, values 0.1 to 100) puts neighbouring cells
  `iconSize * (1 + multiplier)` apart. Across a group border the gap is fcose's own separation (about 77 between boxes at
  the default tile), which follows `padding` and `iconSize`; we fit it to tiles 20 to 120 and it is within 8px, not exact.
- **Differences left:** below a multiplier of 1.5 mermaid's force layout compresses the pitch a little (up to 6px at
  0.1 to 1). Label widths come from our font metrics, so a label wider than its tile (`iconSize: 40`) can
  differ by a few pixels. At the default `fontSize`, mermaid's group also widens for a long member label and ours
  does not: with `Primary Database Server` in a group of two, mermaid's canvas is 496 wide and ours 456. A word wider than the wrap width stays whole, where mermaid cuts it mid-word.
- **Not read, no effect on mermaid 12.3.0 output:** `nodeSeparation`, `seed`, `randomize` (under 0.2px) and `useMaxWidth`
  (only the `<svg>` sizing). **`edgeElasticity`** and **`numIter`** only move the force layout's resting positions by a
  few pixels (`edgeElasticity` 0.1 shifts the rows about 2px; `numIter` 50 shifts the columns about 15px), which needs
  fcose itself to reproduce, so they are not read.

## Architecture ASCII labels ([#2678](https://github.com/dfadler/zombie-mermaid/issues/2678))

Checked against mermaid 12.3.0 (headless, `scripts/lib/real-mermaid.ts`) for the gallery architecture samples and the
fork-fix architecture sources; not checked on GitHub (renders 12.3.0, the pin, as of 2026-12-14) or mermaid.live (12.4.1).

- **Every service and group title is drawn.** An icon mermaid has no art for (`general-94`'s `not-a-real-icon`) shows its
  `?` as the first line of the box, above the label, where mermaid puts the glyph above the text. Known icons
  (`database`, `disk`, `server`, `cloud`, `internet`, `blank`) draw no glyph in ASCII: the grid has no icon art, so the
  shape (cylinder, stadium, circle) stands for it.
- **A group that the ports would fold into another keeps its box** (`general-96`: `jobs:R -- L:db` and `api:B -- T:db`
  make Backend L-shaped, which swallowed Storage). The group is stacked on its last layer and the foreign service steps
  one layer past it, which is the column mermaid draws. Group positions in ASCII follow the ports, not fcose, so a
  group's exact slot can differ (#2682, SVG layout, is decided separately).
- **Left ([#3043](https://github.com/dfadler/zombie-mermaid/issues/3043)):** an edge with no arrowhead that ends at a group (`api:B -- T:db{group}`) runs down the source
  group's wall. The same happens for `A --- Sub` in a flowchart, so it is the edge router's cluster-entry shape, not the
  architecture lowering. C4's text order differs from mermaid's only in DOM order; every label is present and reads in
  the same places.

## xyChart `%%{init}%%` / front-matter config ([#2905](https://github.com/dfadler/zombie-mermaid/issues/2905))

Measured on mermaid 12.3.0 (headless Chromium, each key of the `xyChart` block rendered with and without,
normalised SVG compared): every key changes mermaid's output except `showLegend`, `legendFontSize`,
`legendPadding` (no legend is drawn), `useMaxWidth` (only the `<svg>` sizing attributes) and `yAxis.labelRotation`.
Init and front matter share one code path.

- **Read, SVG and ASCII:** `chartOrientation` (`horizontal` overrides the header), `showTitle`, and `xAxis.showTitle` /
  `yAxis.showTitle` (drop the chart or axis title). `xAxis` is mermaid's category-or-x axis and `yAxis` its value axis,
  whatever the orientation.
- **Read, SVG only:** `width` and `height` (mermaid default 700 x 500): the canvas is exactly `width` x `height`, as in
  mermaid 12.3.0 (viewBox checked for every combination of hidden chart title, axis titles and axis labels, both
  orientations), and the plot takes the room the margins leave (minimum 50px), so a hidden title, label or axis title
  widens or heightens it. ASCII has no pixel sizes. Per axis `showLabel`, `showTick` and `showAxisLine` are read in
  SVG and ASCII (every combination of the four per-axis keys checked against 12.3.0, both orientations, band and linear x,
  with and without axis titles): a hidden label leaves no row or column, a tick without its axis line is a lone stub. The margins are our own (the plot rectangle is not mermaid's to the pixel; tick
  and data positions as fractions of each axis match, `pnpm run xychart:oracle`).
- **Read, SVG only** ([#3010](https://github.com/dfadler/zombie-mermaid/issues/3010)): `titleFontSize`, `titlePadding`,
  `plotReservedSpacePercent`, `showDataLabel`, `showDataLabelOutsideBar`, and per axis `labelFontSize`, `labelPadding`,
  `titleFontSize`, `titlePadding`, `tickLength`, `tickWidth`, `axisLineWidth` and `labelRotation` (the bottom axis of a
  vertical chart only, as in mermaid). A set key moves our fixed margins by its difference from mermaid 12.3.0's
  default and draws at its value; checked against 12.3.0 for each key, both orientations: the plot rectangle's edges
  move within 1px (a title or axis title font within 1px; 4px for a larger label font on the value axis, because text widths are
  estimated; 2px for a rotated label's room). Unset keys leave the output as it was, so the plot rectangle at the defaults is still our own.
  `showDataLabel` takes mermaid's font-size rule and positions (values from the first series, as mermaid does, one size per
  series), placed on our bars. `plotReservedSpacePercent` drops a title, axis title or label that does not fit in
  the share it leaves, only when set. ASCII reads none of these: a character grid has no pixel sizes.

## C4 `%%{init}%%` / front-matter config ([#2906](https://github.com/dfadler/zombie-mermaid/issues/2906))

Measured on mermaid 12.3.0 (headless Chromium, each `c4` key rendered with and without it; a
container diagram with a boundary, a db, a queue and wrapped labels). Init and front matter share
one code path. Row wrapping is the width-limit rule of [#2790](https://github.com/dfadler/zombie-mermaid/issues/2790).

- **Read, SVG and ASCII row wrapping:** `diagramMarginX`, `diagramMarginY`, `c4ShapeMargin`, `c4ShapePadding`,
  `width` (minimum shape width, and the width text wraps to less twice the padding), `nextLinePaddingX` and
  `wrap: false` (names, descriptions and relationship labels are not wrapped, so a shape widens to its longest line).
  `c4ShapePadding` grows a rectangle 2 per unit, a database 1 and a queue 0.5, as mermaid does. In ASCII only the
  row-breaking effect applies (shape widths, margins), since a character grid has no pixel padding.
- **Not read, no effect in mermaid 12.3.0:** `c4ShapeInRow` and `c4BoundaryInRow` (only the `UpdateLayoutConfig` statement
  changes them), `height`, `boxMargin`, `wrapPadding`, and `systemFontSize` and its siblings for kinds the diagram does not use.
- **Not read:** the per-kind `*FontSize`, `*FontFamily` and `*FontWeight` keys (they change mermaid's text measurement; ours uses
  its own Arial advance table, set with the `font` option), the `*_bg_color` / `*_border_color` colours (palette, [#2617](https://github.com/dfadler/zombie-mermaid/issues/2617))
  and `useMaxWidth` (only the `<svg>` sizing attributes).

## Radar charts

Checked against mermaid 12.3.0 with `pnpm run radar:oracle` (the pin, 12.2.0, has the same radar
code): the viewBox, rings, spokes, labels, curves, legend rows and title agree to 0.01px on every
gallery sample, eight edge cases and four init/front matter samples (one axis, two axes, fractional and zero ticks, a minimum above
the values, markup in labels).

- **Palette.** Curve and legend colours are the theme accent and its series shades; mermaid uses
  its `cScale` hues. Axis and graticule colours come from the theme too.
- **Rounding.** Coordinates are written to two decimals; mermaid writes the full float (`1.8e-14`
  for a coordinate that is zero).
- **Config.** `%%{init}%%` and front matter `radar` geometry keys (`width`, `height`, the four
  margins, `axisScaleFactor`, `axisLabelFactor`, `curveTension`) move the viewBox, rings, spokes,
  labels, curves, legend and title as in mermaid 12.3.0 (checked by `radar:oracle`). The
  `themeVariables.radar` sizes and opacities (`axisStrokeWidth`, `axisLabelFontSize`,
  `curveOpacity`, `curveStrokeWidth`, `graticuleOpacity`, `graticuleStrokeWidth`,
  `legendFontSize`) reach the CSS; mermaid 12.3.0 ignores those same keys under `radar`, so
  this library does too. A number outside 0..100000 or a string is dropped. `legendBoxSize`
  changes nothing in mermaid 12.3.0 (the box is always 12px). `useMaxWidth` only sets the
  `<svg>` sizing attributes. Colours (`axisColor`, `graticuleColor`) are palette, not read.
  ASCII ignores the config (no text mode).
- **Title element.** Written even when empty, as mermaid does.
- **Looks and themes.** Mermaid 12.3.0 draws radar identically under `look` `neo` and `redux`
  (`%%{init}%%`, `theme` `neo-dark`/`redux-dark` too): the SVG structure and the radar CSS equal
  the default look's. Other themes (`dark`, `forest`) change only the CSS colours, never the
  structure. This library ignores `look` for radar as well, so there is nothing to match.
- **mermaid.live.** Checked 2026-11-13 with the Radar: Grades sample: the diagram SVG equals the
  mermaid 12.3.0 render element for element (only the site's pan/zoom wrapper and `viewBox`
  differ). Re-checked 2026-11-15: mermaid.live shows v12.3.0.
- **GitHub.** Checked 2026-11-15 on the four `radar-beta` blocks in #2947's body, rendered by GitHub itself
  (mermaid 12.2.0: its viewscreen bundle calls `renderer.draw(…, "12.2.0", …)`). Every circle, polygon, axis
  line, text and curve path equals the mermaid.live 12.3.0 render, so 12.2.0 and 12.3.0 draw radar the same;
  ours matches both in structure and to 0.1px (mermaid writes `4.59e-15` where we write `0`). Findings:
  [#2946](https://github.com/dfadler/zombie-mermaid/issues/2946).
- **ASCII.** Mermaid has no ASCII output; the bar layout is this library's own.

## Wardley maps

Checked against mermaid 12.3.0 with `pnpm run wardley:oracle` (the repo's pin, `mermaid` in `package.json`, is 12.3.0): the viewBox and every line, circle, rectangle, path and text agree to 0.01px, in drawing
order, on the six gallery samples and twenty-eight edge cases (percentages above 1, a value of exactly 1,
custom stages with and without boundaries, quoted names, label offsets, every inertia and flow
form, links to unknown names, repeated evolves and components, pipelines, annotations, notes,
accelerators, comments, front matter).

- **Palette.** Strokes and text are the theme's `--fg` and `--_text`; the evolve arrows
  (mermaid's `#dc3545`) use the theme accent; the build, buy and outsource overlays (mermaid's
  `#eee`, `#ccc`, `#666`) are mixes of `--fg` into `--bg`. Mermaid draws its default theme's colours.
- **Rounding.** Coordinates are written to two decimals; mermaid writes the full float.
- **Annotations box.** Mermaid sizes it from the text's measured width in the browser; this
  library estimates the width, so the box can differ by a few percent (and where it is clamped
  against the right edge, move with it).
- **`themeVariables.wardley`.** The eleven colours mermaid 12.3.0 reads from a directive or front
  matter (`backgroundColor`, `axisColor`, `axisTextColor`, `componentFill`, `componentStroke`,
  `componentLabelColor`, `linkStroke`, `evolutionStroke`, `annotationStroke`, `annotationTextColor`,
  `annotationFill`) recolour the drawing; a value that is not a plain colour (`url()`, `var()`) is dropped.
  The oracle compares geometry only, so these are covered by unit tests, not `wardley:oracle`.
- **`wardley-beta` config keys are not read, and mermaid 12.3.0 does not read them either from a
  directive.** `width`, `height`, `padding`, `nodeRadius`, `nodeLabelOffset`, `axisFontSize`,
  `labelFontSize`, `showGrid` and `gridColor` only take effect through `mermaid.initialize({ 'wardley-beta': ... })`;
  in `%%{init}%%` and front matter `config:` mermaid drops the key (probed in headless 12.3.0: the viewBox stays
  900 x 600 and no grid is drawn). This library has no site-config option, so they are not applied. `size [w, h]`
  in the source is honoured, as in mermaid. `showGrid` defaults to off in mermaid too.
- **Degenerate links.** Two nodes on one spot draw no link; mermaid writes `NaN` coordinates.
- **mermaid.live and GitHub.** Checked 2026-11-14 with Playwright. mermaid.live renders with 12.3.0 (an
  `info` diagram prints `v12.3.0`), the pin's version: all six gallery samples agree with this library's
  SVG to 0.01px, in drawing order. GitHub's ` ```mermaid ` renderer calls `draw` with 12.2.0 (the constant in
  its `mermaidMarkdown` bundle); the Tea Shop block in `docs/diagrams.md` agrees the same way. The other five
  samples were not rendered on GitHub (that needs a block in a published issue or file), so 12.2.0 against
  12.3.0 is checked on that one sample only.
- **ASCII.** Mermaid has no ASCII output. The x axis is always below the grid (mermaid's
  SVG puts it on top of a chart with no points), and point labels are in a legend, not
  next to the markers.

## Mindmaps

Checked on mermaid 12.3.0 (npm `latest`, 2026-11-06), 12.2.0 (the pin, mermaid.live) and
12.1.0 (what GitHub renders, #2184): the three place the sample mindmaps identically
(node positions equal to the last digit). `pnpm run mindmap:oracle` renders every `Mindmap:`
sample through real mermaid and compares structure (text, shape, section, classes, parents,
edge classes) exactly, our shape sizes from mermaid's measured label boxes, and our
layout and edge paths from mermaid's measured node sizes (0.01px); the weekly layout-oracle
workflow fails on a drift. The layout is a dependency-free port of the CoSE-Bilkent force
layout mermaid runs through cytoscape, bit-identical to it for a tree.

Mermaid's layout itself is not reproducible across JavaScript engines for some inputs: V8's
`Math.pow` changed its last digit between the V8 versions of the two Node releases CI runs, which is enough to rearrange
`Mindmap: Many Branches` (12 leaves on one root). The port tabulates the one `pow` it needs
with the newer V8's values (current Chromium's), so it renders the same on every Node version and
agrees with a current Chromium; a browser with an older V8 can draw such a mindmap
differently in mermaid itself.

- **Label widths, and so positions.** Mermaid measures labels in "trebuchet ms"; this
  library uses its own font's metrics. Node sizes differ by the text-width difference and,
  the layout being a physics simulation, node positions move with them: a gallery sample with
  similar-sized leaves (`Mindmap: Shapes`) comes out with the same shapes and sections but the
  leaves arranged around the root in a different order, as it would with another font in
  mermaid itself. The oracle feeds the layout mermaid's
  own sizes, so it measures the algorithm, not the font.
- **Colours.** Sections use the theme accent and its shades mixed into the background (root
  in the foreground colour), not mermaid's default-theme hsl palette with black or white
  labels. The underline of the default shape follows its section colour.
- **Icons.** `::icon()` is parsed and kept on the node; mermaid 12.3.0 draws nothing for
  it without an icon font (a node with an icon only gets a `labelBkg` class), and neither
  do we. `:::class` names are added to the node's `class` attribute, but there is no
  stylesheet to define them.
- **Not read.** The `mindmap` block of `%%{init}%%` (`padding`, `maxNodeWidth`, `colorBy`),
  `layout`, `look` and the theme variables. Labels keep bold, italic and line breaks;
  other HTML tags are dropped.
- **Empty and header-only.** `mindmap` followed only by blank lines renders nothing in
  mermaid; here it is a parse error naming the missing node.
- **ASCII.** Mermaid has no ASCII output. The tree is indented rather than radial, and a
  node's shape shows as its delimiters.

## Gantt charts

Checked on mermaid 12.3.0 (npm `latest`; mermaid.live's 12.2.0 at the time rendered the same
figures). `pnpm run gantt:oracle` renders every `Gantt:` sample through real mermaid
and compares exclude ranges, stripes, bars, task-label rows and classes, axis ticks
and labels, section labels and the title with `layoutGantt` at the same width; they
match exactly, and the weekly layout-oracle workflow fails on a drift.

- **Width.** Mermaid sizes the chart to its container (and fills it with
  `width="100%"`); this library draws a fixed 1200px frame, Mermaid's own fallback.
  The oracle compares at 1264, the headless page's width.
- **Time zone.** Mermaid reads and draws dates in the viewer's time zone; this library
  uses UTC. They differ only for charts spanning a daylight-saving change (a day is
  then 23 or 25 hours there, shifting bars by a pixel) and for a date `dateFormat`
  does not match, which is read by `new Date()`.
- **`topAxis`.** Mermaid 12.3.0 (and 12.2.0) fails on the `topAxis` statement with
  `TopAxis is not a function` (the grammar calls a method ganttDb does not have),
  so there is nothing to match; the statement works here, and the `topAxis` config
  key works in both.
- **Today line.** Mermaid always draws it; here it is drawn only while today is
  inside the chart's dates, so a chart in the past or future is byte-stable.
- **Task labels.** Whether a label sits inside its bar, or to its right or left,
  depends on its measured width, which differs between this library's font and
  mermaid's `trebuchet ms`; the oracle reports such a difference as a note, not a
  mismatch. Labels are trimmed (Mermaid keeps trailing blanks, which SVG collapses).
- **Palette.** Colours come from the theme (accent bars, foreground-tinted done
  tasks and grid); the third section keeps Mermaid's yellow stripe and critical tasks
  keep its red. Mermaid's other theme-derived colours are not computed.
- **Ids.** Mermaid gives each bar and label an `id` made of the diagram id and the
  task id, which collide when two diagrams share a page; here they are
  `data-task` attributes, and exclude ranges carry `data-date`.
- **Unscheduled tasks.** A task whose `after` chain never resolves (a cycle), or
  whose first task has no start date, is a parse error here; Mermaid renders a
  broken chart.
- **Config.** The `gantt` keys of `%%{init}%%` that change what is drawn are read
  (see [Gantt Charts](diagrams.md#gantt-charts)), the size keys included (checked
  against mermaid 12.3.0); only `useWidth` is ignored, as the frame is a fixed 1200px.
- **`excludes` at the end of a chart.** A run of excluded days still open at the
  last day is not shaded, as in Mermaid.
- **ASCII.** Mermaid has no ASCII output; see [ASCII Gantt Charts](diagrams.md#ascii-gantt-charts).

## XY charts

Found in the #1592 snapshot audit and re-checked on mermaid 12.2.0 for #2314 (the audit
also covered 12.1.0). Unless noted, these are choices, not bugs.

- **SVG styling.** Matches mermaid 12.3.0 ([#2857](https://github.com/dfadler/zombie-mermaid/issues/2857)):
  square bars, no legend, and a second bar series drawn over the first. Lines are straight
  segments with no point markers, there is no grid, and each axis has a line and tick marks
  (mermaid has no option for curved lines in 12.2.0, 12.3.0 or on `develop`).
- **Bar thickness.** Bars follow mermaid 12.2.0's band formula ([#2515](https://github.com/dfadler/zombie-mermaid/issues/2515)):
  95% of the smaller of twice the axis padding and the tick distance. Mermaid pads by
  half the widest category label as it measures it in the browser, on a plot about 660 px
  wide; ours estimates the text on a 600 px plot, so with long labels (the Product Sales
  sample) a bar's share of the spacing can differ by up to about 0.13. The oracle allows 0.15.
- **Numeric x-axis range.** SVG uses mermaid's linear axis: a label at every d3 tick,
  points placed by value, a horizontal chart's range running bottom-up
  ([#1592](https://github.com/dfadler/zombie-mermaid/issues/1592)). The ASCII renderer
  has its own layout and still treats the range as evenly spaced labels at the data
  points, so `0 --> 100` with 5 bars labels 0, 25, 50, 75, 100 there.
- **Unquoted titles and labels drop their spaces, as in mermaid 12.3.0.** `title Week 1 sales`
  reads `Week1sales`, `x-axis [New Users]` reads `NewUsers`, `y-axis Y Z 0 --> 5` reads `YZ`
  (letters and digits only for titles; categories also allow `+ = * # _ . & -`). A one-word
  `x-axis Foo [a, b]` title works; `x-axis Foo Bar [a, b]` is rejected by mermaid and is
  not special-cased here. Quote a label (`"New Users"`) to keep its spaces.
- **Rejected input fails with our own error text, not mermaid's** ([#2785](https://github.com/dfadler/zombie-mermaid/issues/2785), checked against mermaid 12.3.0). Both reject the same sources (`x-axis [a;b, c]`, `x-axis [/users, b]`, `x-axis [a, , b]`, `x-axis [a, b`, `bar [1, x, 3]`, `bar [1, 2`, `line [1,,3]`, `title "unclosed`, `y-axis 0 --> x`, `bar 1,2,3`); nothing renders either way. Mermaid's message is its jison lexer/parser text: `Parse error on line N:`, a clipped source excerpt with a caret, and `Expecting 'SQUARE_BRACES_END', 'COMMA', got 'SEMI'` (or `Lexical error on line N. Unrecognized text.`). The expected-token list comes from its LALR tables and the excerpt is not reliable (it runs the header into the first line, `...chart-betax-axis [a;b, c]`), so it is not reproduced. Ours is `Line N: ...` naming the directive or value and what is allowed. Tools that match on mermaid's message text will not match ours. One accept/reject difference is not about text: `x-axis [a, b] extra` is rejected by mermaid (`got 'ALPHA'`) and accepted here, the trailing text ignored.
- **Negative and mixed-sign bars match mermaid 12.3.0** ([#2880](https://github.com/dfadler/zombie-mermaid/issues/2880), after #2772 for flat series). Mermaid draws every bar from the start of the value axis (the bottom, or the left edge when horizontal) to the value, never from zero. `bar [-5, 5]` is an 8 px stub next to a full-height bar, and `bar [-2, -5, -8]` gives three steps down (full, half, stub); horizontal bar lengths are linear in value from the left edge. Both SVG and ASCII do the same. A bar at the axis minimum is the stub, not nothing.
- **Value-axis padding and x labels match mermaid in SVG only; flat data matches in both**
  ([#2567](https://github.com/dfadler/zombie-mermaid/pull/2567), checked on mermaid 12.2.0;
  flat data in ASCII: [#2727](https://github.com/dfadler/zombie-mermaid/issues/2727), checked
  on mermaid 12.3.0). The value axis keeps half a label's height (half its width, horizontally)
  of padding inside its line, so the smallest bar and the lowest line point stay visible. A flat
  series (`bar [42]`, `[0, 0, 0]`: every value across all series equal, with no explicit
  `y-axis` range) gets one tick in the middle of the axis, as mermaid does, in both SVG and ASCII.
  Differing flat series (`bar [42, 42]` with `line [10, 10]`) and explicit ranges keep several ticks. Every x-axis category is labelled, even when neighbouring labels touch,
  as mermaid does (the #1243 thinning is gone from SVG). ASCII widens the plot instead (see the
  ASCII tick entry below).
- **ASCII category labels widen the chart; they are never cut** ([#2698](https://github.com/dfadler/zombie-mermaid/issues/2698), checked against mermaid 12.3.0). Mermaid prints every category in full on a plot of fixed width and lets neighbours overlap; it does not truncate or rotate (`Engineering`, `ProductManagement`, `CustomerSuccess`, `HumanResources` in the long-label gallery sample). A terminal cannot overlap text, so the ASCII renderer widens every band until no two neighbouring words touch (one blank cell between them). A 60-column plot gives each of up to 10 categories `60 / n` columns, and `6` columns each beyond that; the bands only grow once a word label leaves less than one blank cell to its neighbour, so eight categories fit labels up to 6 characters and `Marketing` makes the whole chart wider. The chart is as wide as its labels need, with no cap. Numbers and dates are still thinned (every n-th shown) rather than widening the chart, where mermaid shows them all. Words in a horizontal chart already get a gutter as wide as the longest label.
- **ASCII value and numeric-axis ticks: every mermaid tick is labelled**
  ([#2310](https://github.com/dfadler/zombie-mermaid/issues/2310), checked on mermaid 12.3.0;
  not checked on GitHub / mermaid.live). Mermaid has no ASCII output, so the comparison is the
  list of tick labels and their order. A label needs its own row and a blank row after it, so a
  vertical chart's plot is `max(20, 2 * (ticks - 1) + 1)` rows tall (21 rows for the usual 11
  ticks `0, 100 ... 1000`; at most ~41 for d3's largest tick counts) instead of dropping every
  other tick. A horizontal chart's value axis and a numeric x range are widened the same way
  until no tick label touches its neighbour. A horizontal chart with a numeric x range
  (`x-axis 2020 --> 2024`) draws it as mermaid does: a tick at every nice value up the left
  edge, the first point at the bottom. Horizontal charts also draw the category axis title,
  rotated down the left edge (`Month` in the init-config sample), which was missing
  ([#2678](https://github.com/dfadler/zombie-mermaid/issues/2678)).

## ASCII: LR/RL sibling gap is `paddingY - 1` ([#2350](https://github.com/dfadler/zombie-mermaid/issues/2350))

Intentional. In LR (and RL) layouts the blank-row gap between sibling nodes is `paddingY - 1` (never below 1),
4 rows at the default of 5, against mermaid 12.2.0's 40 px gap between 48 px nodes. TD keeps
`paddingY` as is. Because of the offset, `-y 5` no longer gives the old LR gap; pass `-y 6`
for it.

## ASCII: several sources into one target share the target's face

Intentional ([#1826](https://github.com/dfadler/zombie-mermaid/issues/1826)). The ASCII
renderer gives each of several edges between the _same pair_ of nodes its own lane and
arrowhead (`assignParallelEdgeLanes`, `packages/ascii-renderer/src/edge-routing.ts`), and
lengthens the box face when there are more than three. Edges from _different sources_ into
one target are left out of that: they keep merging onto the target's face. Giving each
its own face cell would change `Labeled Fan-In (LR)` and widen every fan-in diagram. No
output target (charset, width, markdown profile, MCP) forces this; it is a choice.

```mermaid
flowchart LR
  A -->|one| T
  B -->|two| T
  C -->|three| T
  D -->|four| T
```

- **zombie-mermaid (ASCII).** The four edges join into one trunk ending in a single
  arrowhead on `T` (`TD` does the same, one head per side). Each label stays on its own
  source's stroke, so every edge is still readable and attributable, but a reader cannot
  count four heads.
- **mermaid.js.** Four separate paths, each with its own arrowhead, stacked against the
  same face of `T`. The heads overlap and the stack looks cramped, but there are four.

Checked on mermaid 12.1.0 (the pinned `node_modules` build, rendered headless in Playwright
Chromium through `scripts/lib/real-mermaid.ts`; four `flowchart-link` paths, four
`marker-end` arrowheads, both `LR` and `TD`) and on the current renderer's ASCII output
(unicode charset). Not checked: mermaid 11.x, mermaid 12.2.0 or later, mermaid.live and
GitHub for this sample, the `ascii` charset, and fan-ins with more than the four sources
above.

## ASCII: a self-loop sits on the flow-side faces, not where mermaid puts it

Not fixed ([#2101](https://github.com/dfadler/zombie-mermaid/issues/2101)). Mermaid
12.1.0 and 12.2.0 (and mermaid.live, which ran 12.2.0 when checked) draw `a --> a` as a small loop on
the node's **left** face in `TD` and `BT`, and on its **top** face in `LR` and `RL`,
alone or beside other edges. The ASCII renderer draws it on the flow-side faces: out of
the bottom and back in at the right in `TD`/`BT`, out of the right and back in at the
bottom in `LR`/`RL` (`selfReferenceDirection`, `edge-routing.ts`). The SVG renderer does
match mermaid 12.3.0 here ([#2740](https://github.com/dfadler/zombie-mermaid/issues/2740)).

```mermaid
flowchart TD
  a --> a
  b --> a
  a --> c
  b --> c
  c --> a
```

- **Why not moved.** The left (`TD`/`BT`) or top (`LR`/`RL`) face of a node in the first
  grid column or row has no gutter beside it, so the layout would have to grow a leading
  column or row for it, and in the middle of a diagram that face is usually another
  edge's. The loop's legs, its arrowhead cell, duplicate loops, hugging a neighbour's lane
  (`hugLoop`, #2025/#2070) and labelled loops are all built around the current faces, so
  the move touches every self-loop, for a difference in where a small loop is drawn.
- **What does hold.** The loop shares no stroke with another edge ([#2098](https://github.com/dfadler/zombie-mermaid/pull/2098)),
  and the edges around it get a stroke and an arrowhead each ([#2100](https://github.com/dfadler/zombie-mermaid/issues/2100)).
- **Layout.** The two samples sit under the default 85% oracle floor for a placement
  reason that has nothing to do with the loop: mermaid staggers the three nodes
  (`SAMPLE_FLOORS`, `scripts/lib/layout-agreement.ts`).

Checked on mermaid 12.1.0 and 12.2.0 (headless Playwright) and mermaid.live (12.2.0, `TD`
only); GitHub's render was not reachable. See the comment on #2101 for the numbers.

## ASCII: node shapes are character-cell silhouettes ([#2164](https://github.com/dfadler/zombie-mermaid/issues/2164))

The owner decided nodes may grow (width or rows) to get a mermaid silhouette, one shape
family per PR. Done: **stadium**, **hexagon**, **diamond**, **circle**, **subroutine**, **asymmetric**, **trapezoid**, **parallelogram** and **double circle**. Mermaid 12.2.0 (the pin and npm latest
agree) draws a stadium as a pill with semicircular ends and a hexagon with points at the
left and right middle.

- **Stadium.** Rounded top and bottom rows (`╭─╮` / `╰─╯`, `.-.` / `'-'` in ASCII) with `(` `)` on
  every row between. Same grid cell as before. The grid could draw a semicircular end (the
  circle's), but at the default 5 rows that end is two columns deep, the same as the circle's, so a
  pill drawn that way would be the circle one column wider and the two shapes could not be
  told apart; the `(` `)` rows keep them distinct.
- **Hexagon.** Diagonals `╱ ╲` (`/ \`) cost one column per row and meet at `<` `>` on the
  middle row. A one-line label keeps the rectangle's width; a taller label, or a narrow one
  next to a tall one, grows the node so the diagonal stays a cell clear of the text.
  When a neighbour makes the row count even there are two point rows.
- **Charsets and wide glyphs.** No fallback to the old corner glyphs was needed: every
  border glyph is one cell wide in both charsets, so a CJK or emoji label (two cells per
  glyph) never moves the border, and `/ \ < >` read as a hexagon in ASCII.
- **Edges.** They still attach at the box faces (middle row on the sides, middle column on
  top and bottom); a side edge starts beside the `(`/`)`/`<`/`>` point instead of replacing it.
- **Diamond** (`{x}`). A rhombus with `<` `>` at the left and right middle and the top and
  bottom rows as a point (`╱╲` / `╲╱`, `/\` / `\/` in ASCII). Mermaid 12.3.0's diamond is as
  tall as it is wide at every label size, so the node grows rows with its width: about
  `columns / 2` (a cell is about twice as tall as wide), rounded to an odd count so one middle
  row carries the `<` `>` and the edges, and never fewer than the box's 5. A short label stays at 5
  rows; a 24-column diamond is 11 rows (#2707). Widths are rounded up to an even count so the top point is two
  glyphs; when a neighbour makes the width odd the point has a `─` between them. An edge
  leaving the top or bottom starts beside the point glyph rather than replacing it.
- **Circle** (`((x))`). An ellipse: rounded top and bottom rows, `╱ ╲` on the rows between,
  `(` `)` on the middle row (`.-.` / `'-'`, `/ \` in ASCII). Mermaid's circle is round in
  pixels and so is ours: rows grow with the width as for the diamond (#2707), so it is a
  7-column, 5-row minimum shape, and a 22-column one is 11 rows. Edges attach as for the stadium.
- **Corner glyphs of the outline.** `╭ ╮ ╰ ╯ . '` and the diagonals are now protected from
  an edge stroke like `( ) < >` are, so a port on a corner column starts beside it.
- **Cylinder** (`[(x)]`). Mermaid 12.3.0 (neo and classic looks) draws a full ellipse on top
  (back and front rim) and a single arc at the bottom. Ours has the rim rule `│───│` under
  the top edge and nothing above the bottom edge (`╰───╯` is the bottom arc), so a cylinder is
  as tall as a plain box. It used to draw a second rule above the bottom edge
  ([#2164](https://github.com/dfadler/zombie-mermaid/issues/2164)). The horizontal cylinder
  (`h-cyl`) shares this glyph set, so it lost the lower rule as well.
- **Subroutine** (`[[x]]`). Mermaid 12.2.0 draws a rectangle with a second vertical line
  just inside each side. Ours is the same: `┌┬──┬┐` / `││ x ││` / `└┴──┴┘` (`+` and `|` in
  ASCII), two columns wider than a plain box. The inner bars are on the node's own columns,
  so edges still attach at the outer border and the invariants are unchanged.
- **Asymmetric** (`>x]`, partial match). Mermaid 12.2.0 (also the npm latest) draws a
  rectangle with an inward point on the left side, in every direction (RL does not mirror
  it). Ours is a plain box whose left wall is blank on the middle row with a `>` tip one
  cell in and `╲` / `╱` on the rows beside it (`\` / `/` in ASCII; they replace the left
  corners in a 3-row box), widened by a column so the label clears the tip.
  Edges still attach at the outer border, so an edge arriving on the notch stops one cell
  short of the tip (`►` then a blank, then `>`); an edge leaving from the notch face in RL
  starts at the tip's neighbour (`┤>`). Mermaid's diagonal sides are not drawn.
- **Trapezoid** (`[/x\]`, `[\x/]`). Mermaid 12.2.0 (also the npm latest) slants both sides
  by half the node's height over its height, wide edge at the bottom for `[/x\]` and at
  the top for `[\x/]`, in every direction (BT does not flip it). Ours slants one column
  per row (`╱ ╲` / `/ \`; a cell is about half as wide as tall, so the slope matches),
  and the base row is `╱──╲` like the narrow one, so a node is wider by its slant (at
  least `2 × rows + 1` columns). A label row that would touch the slant flattens it
  there. A node a neighbour stretches taller than that width allows spreads the same
  slant over every row (a column may repeat) rather than losing it. Side edges attach at the node's outer face, then a post-pass extends the stroke
  (and moves an arrowhead) across the blank cells to the slanted wall.
- **Parallelogram** (`[/x/]`, `[\x\]`). Mermaid 12.2.0 (also the npm latest) leans both
  sides the same way, top edge shifted right for `[/x/]` and left for `[\x\]`, in every
  direction (BT and RL do not flip or mirror it). Ours leans one column per row (`╱` / `╲`,
  `/` / `\`) with `╱──╱` on the top and bottom rows, so a node is wider by its slant (at
  least `2 × rows + 1` columns). A wall that would touch a label row stops short of it.
  A node stretched taller than that width allows spreads the lean over every row.
  Edges attach as for the trapezoid: at the outer face, with a post-pass that extends the
  stroke (and moves an arrowhead) across the blank cells to the slanted wall. Under RL the
  outline is mirrored back within its own rect so the lean matches LR (#1701).
- **Double circle** (`(((x)))`). Mermaid 12.2.0 (also the npm latest) draws two
  concentric circles with a small gap, in every direction. Ours is the circle outline
  twice: the outer ring over the whole node, the inner one two columns and one row in
  (`╭╮ ╱╲ ( )` and `.'` `/\` in ASCII), so `( ( x ) )` on the middle row. The node is two
  rows taller and four columns wider than a circle, so a one-line label is 7 rows with a
  5-row inner circle (5 rows with a 3-row inner pill at `boxBorderPadding: 0`), the rows
  of every node on the same layout row grow with it, and the label rows keep the inner ring a cell clear of the text. Edges
  attach at the outer ring as for the circle. The ring gap is one cell, not mermaid's
  proportional gap. The outer ring grows rows with its width as for the circle (#2707),
  so 7 rows is the minimum and a wide label's node is about `columns / 2` rows.
- **Re-checked against 12.3.0.** Every shape above was rendered again in mermaid 12.3.0
  (`look: neo` and `look: classic`): same silhouette class as 12.2.0, except the
  cylinder's bottom (above). Circle, double circle and diamond are 1:1 in 12.3.0 at every
  label size, and ours now matches to within one row (#2707).
- Every shape in the issue is now drawn as a silhouette; the remaining differences are the
  ones listed per shape above (diagonals and curves quantised to cells).

## ASCII: LR skip edge beside a reciprocal pair (partial match)

[#2100](https://github.com/dfadler/zombie-mermaid/issues/2100). For the `LR`/`RL` form
of the sample above, the renderer now follows mermaid 12.2.0's topology: `b --> a` and
`b --> c` leave `b` on separate rows, `b --> c` runs under `a` with an arrowhead of its
own at `c`, the loop on `a` sits above it, and `a --> c` / `c --> a` are two strokes
between `a` and `c`. It is not a full match:

- **`b --> c` enters `c`'s bottom face.** Mermaid enters `c`'s left face. A second
  stroke on the left face would need a taller box.
- **The loop leaves `a`'s right face and re-enters its top.** Mermaid leaves and
  re-enters the top. The first row gets a blank margin row for it.
- **Narrow trigger** (`backStraight`, `edge-routing.ts`): `LR`/`RL`, no subgraphs, no
  labels on the pair, a skip edge sharing an end with the pair, no loop on that skip
  edge's ends, and at most 3 non-loop edges in total on each node of the pair (the
  pair's own two edges plus one more, the skip edge). Busier shapes and every other
  reciprocal pair keep the U under the row.
- **Boxes on the pair take 5 rows.** The two strokes need three cells on each side
  face (a 3-row box has one), so the pair's nodes grow, as boxes with several side-face
  edges already do. Mermaid's boxes do not change height.

Checked against mermaid 12.2.0 (the pin and npm latest), headless via
`scripts/lib/real-mermaid.ts`.

## Class: lollipop interfaces

Not a difference any more for one-ended lollipops
([#2117](https://github.com/dfadler/zombie-mermaid/issues/2117),
[#2135](https://github.com/dfadler/zombie-mermaid/issues/2135)): `A ()-- B` / `B --() A` draw
the name beside a small circle joined to `B` by a stem, with no `A` box unless `A` has
members, an annotation, another relationship, a note or a namespace, in both SVG and ASCII,
as mermaid.js does (12.1.0 and 12.2.0 agree). `()--()` is an ordinary boxed line with a
circle at both ends, in mermaid and here.

Dotted lollipops (`()..`, `..()`, `()..()`) parse and draw a dashed stem, as in mermaid
12.3.0.

## Class: edge corners in SVG

mermaid 12.1.0 and 12.2.0 draw class edges orthogonally with 7 px rounded corners (not
smooth curves, [#2104](https://github.com/dfadler/zombie-mermaid/issues/2104)); ours has
sharp corners. Relationship labels sit on the edge over a background plate in both.

## Class: LR and RL in ASCII

Class diagrams with `direction LR` or `direction RL` are drawn in ASCII like the SVG, with
each level in a column and `RL` as the mirror
([#2158](https://github.com/dfadler/zombie-mermaid/issues/2158); mermaid.js 12.1.0 and 12.2.0
agree on the arrangement). The top-down and `BT` drawings are the class renderer's own level
rows; `LR` and `RL` are lowered onto the flowchart ASCII grid instead (classes become boxed
nodes, relationships become edges, namespaces become frames), so a few things follow the
flowchart, not mermaid:

- Boxes in a column share one width and boxes on a row share one height; the extra rows stay
  empty at the bottom of the last compartment (a box with one compartment is centred).
  mermaid.js keeps each box at its own size.
- A parent with several children leaves by one face and branches off a shared trunk, instead
  of one line per child from the parent's flow-side face.
- A line that meets a box side on a compartment divider row is joined to it (`┼`); it can
  look as if it crosses the box.
- Namespace frames, labels and routing around obstacles are the flowchart's, so they differ
  in detail from the top-down class drawing.

`RenderOptions.direction` still does not apply to class diagrams.

## `themeVariables` are honoured by default, and only a subset

Added opt-in in [#2108](https://github.com/dfadler/zombie-mermaid/issues/2108), on by
default since [#2856](https://github.com/dfadler/zombie-mermaid/issues/2856) to match
mermaid 12.3.0 (`primaryColor` under `theme: base`, `lineColor` and `pie1` render the same
paint). Mermaid applies `%%{init: {"themeVariables": {...}}}%%`; zombie-mermaid maps a
subset onto its tokens, and a caller who wants the host's `bg`/`fg` theme to win over text
inside the diagram sets `honorThemeVariables: false`. Checked on mermaid 12.1.0 and 12.2.0 (headless Chromium, computed
paint, identical results):

| Input                                                                                             | mermaid.js 12.1.0 / 12.2.0              | zombie-mermaid                                                                                    |
| ------------------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `theme: base` + `primaryColor`, flowchart                                                         | node fill follows it                    | ignored; with the option: node fill (`surface`)                                                   |
| `primaryColor` under the default, `dark`, `forest`, `neutral` themes                              | ignored                                 | same                                                                                              |
| `primaryTextColor`, `primaryBorderColor` (`base`)                                                 | text colour; start of a border gradient | ignored; with the option: `fg`; `border` (flowchart and state: start of a border gradient, #3164) |
| `lineColor`, any theme                                                                            | edge and arrowhead colour               | ignored; with the option: `line`                                                                  |
| `pie1`..`pie12`, any theme                                                                        | the Nth slice in source order, wrapping | ignored; with the option: same                                                                    |
| invalid `primaryColor` (`#12345`)                                                                 | throws `Unsupported color format`       | ignored, renders                                                                                  |
| invalid `pie1` (`notacolor`)                                                                      | slice painted `#333`                    | ignored, theme colour kept                                                                        |
| `secondaryColor`, `tertiaryColor`, `background`, `fontFamily`, `nodeBorder`, `pie*TextColor`, ... | applied or used to derive other colours | not supported, listed in `InitConfig.ignored`                                                     |

Mermaid derives many colours from `primaryColor` (secondary/tertiary, subgraph
fill, the other pie slices); zombie-mermaid does not, so a
`base` diagram with only `primaryColor` set does not look the same in both. Only
flowchart, state and pie read the directive. Details and the opt-in table:
[Configuration directives](diagrams.md#themevariables).

## Invalid colours are ignored, not refused

Decided in [#2345](https://github.com/dfadler/zombie-mermaid/issues/2345) (policy from
[#1523](https://github.com/dfadler/zombie-mermaid/issues/1523)). An invalid colour in a
`style`/`classDef` line (`fill:notacolor`, `stroke:#zzz`) does not fail the render:
mermaid.js 12.1.0 and 12.2.0 render the diagram without raising, and the browser drops
the bad declaration, so the default paint stays. zombie-mermaid also renders and drops
the value (it never reaches the SVG). The agentic-mermaid project refuses such input by
name instead. The difference is deliberate, not a gap: parity with mermaid.js here means
tolerating the input. (An invalid `themeVariables` colour is a separate case, listed in
the table above, where mermaid itself throws.)

## ASCII: opt-in layout-faithful mode (`--layout mermaid`)

The default ASCII renderer lays flowcharts out on its own grid, so node order and spacing
differ from mermaid's. `zombie-mermaid render <file> --ascii --layout mermaid` (library:
`renderMermaidASCIIWithLayout(src, { layout: 'mermaid' })` from `zombie-mermaid/ascii-layout`)
instead draws mermaid's own ELK layout (`packages/elk-layout`, `packages/ascii-layout`; #2177).
Opt-in only: without the flag the output is byte-identical to before.

- **Fallback, never silent.** Subgraphs, shapes the layout does not model, non-flowchart
  diagrams, a layout error, or a missing `elkjs-0.12.0` make it use the standard renderer; the
  CLI prints `layout-faithful: <reason>; used standard renderer` on stderr and the API returns
  `path: 'standard'` plus `fallbackReason`. On success stderr says `layout-faithful: used
  mermaid's ELK layout` and the result carries a `note`.
- **Width cap and fallback.** The drawing is capped at 120 columns (`--max-width <n>` /
  `maxCols` sets another cap): blank gaps between node groups are shrunk to fit, boxes never
  are. A diagram whose boxes alone exceed the cap (e.g. a long LR chain of wide labels) falls
  back to the standard renderer by default, with `layout-faithful: layout-faithful output is N
  columns, over the 120-column cap; used standard renderer` on stderr (API: `fallbackReason`).
  To get the wide layout-faithful text anyway, use `--layout mermaid-wide` (API:
  `maxCols: Infinity`).
- **Crowded faces grow the box.** Every parallel edge is drawn (mermaid@12.3.0 draws them all),
  one per character row or column, so a node with many edges on one face is taller or wider than
  mermaid's box: a character cell holds one line, so eight lanes need eight rows. The older
  merged drawing is opt-in (`facePolicy: 'merge-then-grow'` in `@zombie-mermaid/ascii-layout`).
- **Plain drawing at a fixed scale.** `-x/-y/-p`, `--coords`, `--theme` colors, `--hyperlinks`
  and `--max-width` compaction (it is the column cap instead) do not apply to it (they apply to a fallback render).
- **Pinned to mermaid 12.3.0 + elkjs 0.12.0.** The layout is only faithful to that pair, which
  matches the repo's oracle pin (`pnpm run elk-layout:oracle`; the flat gallery differences that
  remain are listed in `packages/elk-layout/README.md`, "Known gaps").
- **Dependency.** `elkjs-0.12.0` (`npm:elkjs@0.12.0`) is an optional peer dependency of
  `zombie-mermaid`, kept separate from the `elkjs` the SVG renderer uses. The layout
  code is bundled into lazy chunks that load only when the option is used. The MCP tool does not
  expose it.

## C4: a title-only diagram draws its title

`C4Context` with a `title` and no elements: mermaid.js 12.1.0 and 12.2.0 both emit
`viewBox="0 -70 200 187"` with the title at `x="-150"`, which is left of the
viewBox, so the title is clipped and invisible (checked headless in Chromium, #2282).
zombie-mermaid deliberately draws it: the SVG canvas is `2 * 50 + title width` by 80,
with the title inside, and the ASCII output prints the title (mermaid has no ASCII
output). A diagram with no title, elements, or boundaries still renders nothing.

## Flowchart SVG presentation (#2476, #2493)

Re-measured on current main against mermaid 12.3.0 (headless, `scripts/lib/real-mermaid.ts`
with a scratch `npm i mermaid@12.3.0`). Head colour, dotted pattern, thick width, arrowhead
size and shape, separate heads for edges into one node (spaced about a sixth of the node
width apart, as mermaid does), a `classDef`/`style` fill with no `color:` keeping the
default dark text ([#2637](https://github.com/dfadler/zombie-mermaid/issues/2637)), the
hexagon's angled-side inset (height / 3.5), and the LR/RL parallelogram yes/no routing
(including the `D --> B` back-edge, which enters the diamond's lower side) all match. The
edge-label background matches too: a box the size of the text, no border, no padding
([#2854](https://github.com/dfadler/zombie-mermaid/issues/2854)); only the fill colour is ours.

## Flowchart `curve` directive is ignored ([#2729](https://github.com/dfadler/zombie-mermaid/issues/2729))

mermaid 12.3.0 draws the same rounded orthogonal ELK edges for every
`%%{init: {"flowchart": {"curve": ...}}}%%` value (basis, linear, step, stepBefore,
stepAfter, natural, cardinal, monotoneX, bumpX, catmullRom: identical edge paths, checked
headless with a scratch `npm i mermaid@12.3.0`). So do we: the directive and front-matter
`config.flowchart.curve` are ignored. The `curve` render option still applies.

## Known limitations (not intentional, not yet fixed)

## ER diagrams

zombie-mermaid's ER parser (`packages/mermaid-parser/src/er/parser.ts`) is a
line-oriented parser rather than mermaid.js's grammar, so it is more lenient in
some places and stricter in others.

**Unquoted relationship labels.** Matches mermaid 12.3.0 ([#2853](https://github.com/dfadler/zombie-mermaid/issues/2853)):
an unquoted label is word tokens, and a word that starts with `one`, `many` or `to`
(also `only one`, `zero or more`, `many(0)`), a number, or a character such as `,` `(` `<`
is a parse error in both. Quote the label (`: "one-to-one"`) to keep it. `opt-to-many`,
`a-to-b`, `has owns` and `"one-to-one"` parse in both.

## YAML front matter: a subset ([#2585](https://github.com/dfadler/zombie-mermaid/issues/2585))

Checked against mermaid 12.3.0. A leading `---` ... `---` block is accepted on every diagram type, and `config:` is applied like the matching `%%{init}%%` directive (a later in-body init wins, as in mermaid). Differences:

- `title:` is drawn as in mermaid 12.3.0: above flowchart, state, class and ER (a 54px band, 18px centred text), and as the chart title of sequence, pie, xychart and quadrant, where the diagram's own `title` wins. C4 and architecture draw nothing, as in mermaid. In ASCII the title is a centred row above the diagram for flowchart, state, class and ER (mermaid has no ASCII output to compare).
- The YAML is a small indentation-based subset: nested `key: value` maps under `config:`, quoted and bare scalars, numbers, booleans, `#` comments. Flow style (`{a: 1}`), lists and multi-line scalars are skipped silently; mermaid parses full YAML and rejects malformed YAML with an error, we do not.
- Like mermaid, the opening `---` must be the very first line (a blank line, BOM, spaces or `%%` comment before it is not front matter) and an empty block is not accepted. An unterminated block errors at the opening line.

## Class, ER and state `%%{init}%%` / front-matter config ([#2786](https://github.com/dfadler/zombie-mermaid/issues/2786))

Measured on mermaid 12.3.0 (headless Chromium, each key rendered with and without). Init and front
matter share one code path. SVG only: ASCII has no pixel padding, so these keys do nothing there.

- **Read: `class.padding`** (default 12), as a delta from the default: box width gains 2 per unit,
  each compartment gains 2 above and below (mermaid: 6 per unit over three compartments). **`class.hideEmptyMembersBox`**
  drops both empty compartments of a class with no members (a class with one empty compartment keeps it, as in mermaid).
- **Read: `er.diagramPadding`** (default 20), **`er.entityPadding`** (default 15) and **`er.minEntityWidth`** (default 100),
  as deltas from the default on our scale: a bare entity grows 2 wide and 3 tall per unit of `diagramPadding`, each attribute
  column 1.25 wide; the header and every row grow 1.25 tall per unit of `entityPadding`; `minEntityWidth` floors the width of
  every entity (ours already floors a table at 140).
- **Not read, no effect in mermaid 12.3.0:** `class.titleTopMargin`, `dividerMargin`, `textHeight`, `nodeSpacing`, `rankSpacing`,
  `diagramPadding`; `er.layoutDirection`, `minEntityHeight`, `nodeSpacing`, `rankSpacing`, `stroke`, `fill`, `fontSize`;
  every `state` key except `useMaxWidth` (`padding`, `nodeSpacing`, `rankSpacing`, `fontSize`, `forkWidth`, `compositTitleSize`,
  `radius`, ...). The `state` block is reported as ignored.
- **Not read:** `class.layout` (changes the engine, see ELK note above) and `useMaxWidth` (only the `<svg>` sizing attributes).
- **Also measured:** the `architecture`, `xyChart` and `c4` blocks, in the sections below.

## Architecture `%%{init}%%` / front-matter config ([#2907](https://github.com/dfadler/zombie-mermaid/issues/2907))

Measured on mermaid 12.3.0 (headless Chromium, each key rendered with and without; its layout is
deterministic, two default renders agree exactly). Init and front matter share one code path. SVG only: ASCII
has no pixel units, so these keys do nothing there.

- **Read: `architecture.padding`** (default 40) pads the page and every group: the canvas grows 4 per unit on each
  axis, a group's border sits `padding + 2.5` from the services it holds. The `padding` render option still sets
  the page margin when the caller passes it; the group padding always follows the config.
- **Read: `architecture.iconSize`** (default 80) is the tile edge. The icon glyph and the empty-service box scale with it,
  a label wraps at 1.5 tiles. The group's corner icon is not tied to it: it is `padding * 0.75` (30 by default).
- **Read: `architecture.fontSize`** (default 16) only sets the room under a label: a group's bottom edge sits `fontSize + 1`
  below the tile, and the label is measured at that size. The text is still drawn at the same size, as in mermaid.
  At any size but 16, a group also widens to hold each member's label on one line in sans-serif at that size, as
  mermaid's does ([#3222](https://github.com/dfadler/zombie-mermaid/issues/3222)).
- **Read: `architecture.idealEdgeLengthMultiplier`** (default 1.5, values 0.1 to 100) puts neighbouring cells
  `iconSize * (1 + multiplier)` apart. Across a group border the gap is fcose's own separation (about 77 between boxes at
  the default tile), which follows `padding` and `iconSize`; we fit it to tiles 20 to 120 and it is within 8px, not exact.
- **Differences left:** below a multiplier of 1.5 mermaid's force layout compresses the pitch a little (up to 6px at
  0.1 to 1). Label widths come from our font metrics, so a label wider than its tile (`iconSize: 40`) can
  differ by a few pixels. At the default `fontSize`, mermaid's group also widens for a long member label and ours
  does not: with `Primary Database Server` in a group of two, mermaid's canvas is 496 wide and ours 456. A word wider than the wrap width stays whole, where mermaid cuts it mid-word.
- **Not read, no effect on mermaid 12.3.0 output:** `nodeSeparation`, `seed`, `randomize` (under 0.2px) and `useMaxWidth`
  (only the `<svg>` sizing). **`edgeElasticity`** and **`numIter`** only move the force layout's resting positions by a
  few pixels (`edgeElasticity` 0.1 shifts the rows about 2px; `numIter` 50 shifts the columns about 15px), which needs
  fcose itself to reproduce, so they are not read.

## Architecture ASCII labels ([#2678](https://github.com/dfadler/zombie-mermaid/issues/2678))

Checked against mermaid 12.3.0 (headless, `scripts/lib/real-mermaid.ts`) for the gallery architecture samples and the
fork-fix architecture sources; not checked on GitHub (renders 12.3.0, the pin, as of 2026-12-14) or mermaid.live (12.4.1).

- **Every service and group title is drawn.** An icon mermaid has no art for (`general-94`'s `not-a-real-icon`) shows its
  `?` as the first line of the box, above the label, where mermaid puts the glyph above the text. Known icons
  (`database`, `disk`, `server`, `cloud`, `internet`, `blank`) draw no glyph in ASCII: the grid has no icon art, so the
  shape (cylinder, stadium, circle) stands for it.
- **A group that the ports would fold into another keeps its box** (`general-96`: `jobs:R -- L:db` and `api:B -- T:db`
  make Backend L-shaped, which swallowed Storage). The group is stacked on its last layer and the foreign service steps
  one layer past it, which is the column mermaid draws. Group positions in ASCII follow the ports, not fcose, so a
  group's exact slot can differ (#2682, SVG layout, is decided separately).
- **Left ([#3043](https://github.com/dfadler/zombie-mermaid/issues/3043)):** an edge with no arrowhead that ends at a group (`api:B -- T:db{group}`) runs down the source
  group's wall. The same happens for `A --- Sub` in a flowchart, so it is the edge router's cluster-entry shape, not the
  architecture lowering. C4's text order differs from mermaid's only in DOM order; every label is present and reads in
  the same places.

## xyChart `%%{init}%%` / front-matter config ([#2905](https://github.com/dfadler/zombie-mermaid/issues/2905))

Measured on mermaid 12.3.0 (headless Chromium, each key of the `xyChart` block rendered with and without,
normalised SVG compared): every key changes mermaid's output except `showLegend`, `legendFontSize`,
`legendPadding` (no legend is drawn), `useMaxWidth` (only the `<svg>` sizing attributes) and `yAxis.labelRotation`.
Init and front matter share one code path.

- **Read, SVG and ASCII:** `chartOrientation` (`horizontal` overrides the header), `showTitle`, and `xAxis.showTitle` /
  `yAxis.showTitle` (drop the chart or axis title). `xAxis` is mermaid's category-or-x axis and `yAxis` its value axis,
  whatever the orientation.
- **Read, SVG only:** `width` and `height` (mermaid default 700 x 500): the canvas is exactly `width` x `height`, as in
  mermaid 12.3.0 (viewBox checked for every combination of hidden chart title, axis titles and axis labels, both
  orientations), and the plot takes the room the margins leave (minimum 50px), so a hidden title, label or axis title
  widens or heightens it. ASCII has no pixel sizes. Per axis `showLabel`, `showTick` and `showAxisLine` are read in
  SVG and ASCII (every combination of the four per-axis keys checked against 12.3.0, both orientations, band and linear x,
  with and without axis titles): a hidden label leaves no row or column, a tick without its axis line is a lone stub. The margins are our own (the plot rectangle is not mermaid's to the pixel; tick
  and data positions as fractions of each axis match, `pnpm run xychart:oracle`).
- **Read, SVG only** ([#3010](https://github.com/dfadler/zombie-mermaid/issues/3010)): `titleFontSize`, `titlePadding`,
  `plotReservedSpacePercent`, `showDataLabel`, `showDataLabelOutsideBar`, and per axis `labelFontSize`, `labelPadding`,
  `titleFontSize`, `titlePadding`, `tickLength`, `tickWidth`, `axisLineWidth` and `labelRotation` (the bottom axis of a
  vertical chart only, as in mermaid). A set key moves our fixed margins by its difference from mermaid 12.3.0's
  default and draws at its value; checked against 12.3.0 for each key, both orientations: the plot rectangle's edges
  move within 1px (a title or axis title font within 1px; 4px for a larger label font on the value axis, because text widths are
  estimated; 2px for a rotated label's room). Unset keys leave the output as it was, so the plot rectangle at the defaults is still our own.
  `showDataLabel` takes mermaid's font-size rule and positions (values from the first series, as mermaid does, one size per
  series), placed on our bars. `plotReservedSpacePercent` drops a title, axis title or label that does not fit in
  the share it leaves, only when set. ASCII reads none of these: a character grid has no pixel sizes.

## C4 `%%{init}%%` / front-matter config ([#2906](https://github.com/dfadler/zombie-mermaid/issues/2906))

Measured on mermaid 12.3.0 (headless Chromium, each `c4` key rendered with and without it; a
container diagram with a boundary, a db, a queue and wrapped labels). Init and front matter share
one code path. Row wrapping is the width-limit rule of [#2790](https://github.com/dfadler/zombie-mermaid/issues/2790).

- **Read, SVG and ASCII row wrapping:** `diagramMarginX`, `diagramMarginY`, `c4ShapeMargin`, `c4ShapePadding`,
  `width` (minimum shape width, and the width text wraps to less twice the padding), `nextLinePaddingX` and
  `wrap: false` (names, descriptions and relationship labels are not wrapped, so a shape widens to its longest line).
  `c4ShapePadding` grows a rectangle 2 per unit, a database 1 and a queue 0.5, as mermaid does. In ASCII only the
  row-breaking effect applies (shape widths, margins), since a character grid has no pixel padding.
- **Not read, no effect in mermaid 12.3.0:** `c4ShapeInRow` and `c4BoundaryInRow` (only the `UpdateLayoutConfig` statement
  changes them), `height`, `boxMargin`, `wrapPadding`, and `systemFontSize` and its siblings for kinds the diagram does not use.
- **Not read:** the per-kind `*FontSize`, `*FontFamily` and `*FontWeight` keys (they change mermaid's text measurement; ours uses
  its own Arial advance table, set with the `font` option), the `*_bg_color` / `*_border_color` colours (palette, [#2617](https://github.com/dfadler/zombie-mermaid/issues/2617))
  and `useMaxWidth` (only the `<svg>` sizing attributes).

## Radar charts

Checked against mermaid 12.3.0 with `pnpm run radar:oracle` (the pin, 12.2.0, has the same radar
code): the viewBox, rings, spokes, labels, curves, legend rows and title agree to 0.01px on every
gallery sample, eight edge cases and four init/front matter samples (one axis, two axes, fractional and zero ticks, a minimum above
the values, markup in labels).

- **Palette.** Curve and legend colours are the theme accent and its series shades; mermaid uses
  its `cScale` hues. Axis and graticule colours come from the theme too.
- **Rounding.** Coordinates are written to two decimals; mermaid writes the full float (`1.8e-14`
  for a coordinate that is zero).
- **Config.** `%%{init}%%` and front matter `radar` geometry keys (`width`, `height`, the four
  margins, `axisScaleFactor`, `axisLabelFactor`, `curveTension`) move the viewBox, rings, spokes,
  labels, curves, legend and title as in mermaid 12.3.0 (checked by `radar:oracle`). The
  `themeVariables.radar` sizes and opacities (`axisStrokeWidth`, `axisLabelFontSize`,
  `curveOpacity`, `curveStrokeWidth`, `graticuleOpacity`, `graticuleStrokeWidth`,
  `legendFontSize`) reach the CSS; mermaid 12.3.0 ignores those same keys under `radar`, so
  this library does too. A number outside 0..100000 or a string is dropped. `legendBoxSize`
  changes nothing in mermaid 12.3.0 (the box is always 12px). `useMaxWidth` only sets the
  `<svg>` sizing attributes. Colours (`axisColor`, `graticuleColor`) are palette, not read.
  ASCII ignores the config (no text mode).
- **Title element.** Written even when empty, as mermaid does.
- **Looks and themes.** Mermaid 12.3.0 draws radar identically under `look` `neo` and `redux`
  (`%%{init}%%`, `theme` `neo-dark`/`redux-dark` too): the SVG structure and the radar CSS equal
  the default look's. Other themes (`dark`, `forest`) change only the CSS colours, never the
  structure. This library ignores `look` for radar as well, so there is nothing to match.
- **mermaid.live.** Checked 2026-11-13 with the Radar: Grades sample: the diagram SVG equals the
  mermaid 12.3.0 render element for element (only the site's pan/zoom wrapper and `viewBox`
  differ). Re-checked 2026-11-15: mermaid.live shows v12.3.0.
- **GitHub.** Checked 2026-11-15 on the four `radar-beta` blocks in #2947's body, rendered by GitHub itself
  (mermaid 12.2.0: its viewscreen bundle calls `renderer.draw(…, "12.2.0", …)`). Every circle, polygon, axis
  line, text and curve path equals the mermaid.live 12.3.0 render, so 12.2.0 and 12.3.0 draw radar the same;
  ours matches both in structure and to 0.1px (mermaid writes `4.59e-15` where we write `0`). Findings:
  [#2946](https://github.com/dfadler/zombie-mermaid/issues/2946).
- **ASCII.** Mermaid has no ASCII output; the bar layout is this library's own.

## Wardley maps

Checked against mermaid 12.3.0 with `pnpm run wardley:oracle` (the repo's pin, `mermaid` in `package.json`, is 12.3.0): the viewBox and every line, circle, rectangle, path and text agree to 0.01px, in drawing
order, on the six gallery samples and twenty-eight edge cases (percentages above 1, a value of exactly 1,
custom stages with and without boundaries, quoted names, label offsets, every inertia and flow
form, links to unknown names, repeated evolves and components, pipelines, annotations, notes,
accelerators, comments, front matter).

- **Palette.** Strokes and text are the theme's `--fg` and `--_text`; the evolve arrows
  (mermaid's `#dc3545`) use the theme accent; the build, buy and outsource overlays (mermaid's
  `#eee`, `#ccc`, `#666`) are mixes of `--fg` into `--bg`. Mermaid draws its default theme's colours.
- **Rounding.** Coordinates are written to two decimals; mermaid writes the full float.
- **Annotations box.** Mermaid sizes it from the text's measured width in the browser; this
  library estimates the width, so the box can differ by a few percent (and where it is clamped
  against the right edge, move with it).
- **`themeVariables.wardley`.** The eleven colours mermaid 12.3.0 reads from a directive or front
  matter (`backgroundColor`, `axisColor`, `axisTextColor`, `componentFill`, `componentStroke`,
  `componentLabelColor`, `linkStroke`, `evolutionStroke`, `annotationStroke`, `annotationTextColor`,
  `annotationFill`) recolour the drawing; a value that is not a plain colour (`url()`, `var()`) is dropped.
  The oracle compares geometry only, so these are covered by unit tests, not `wardley:oracle`.
- **`wardley-beta` config keys are not read, and mermaid 12.3.0 does not read them either from a
  directive.** `width`, `height`, `padding`, `nodeRadius`, `nodeLabelOffset`, `axisFontSize`,
  `labelFontSize`, `showGrid` and `gridColor` only take effect through `mermaid.initialize({ 'wardley-beta': ... })`;
  in `%%{init}%%` and front matter `config:` mermaid drops the key (probed in headless 12.3.0: the viewBox stays
  900 x 600 and no grid is drawn). This library has no site-config option, so they are not applied. `size [w, h]`
  in the source is honoured, as in mermaid. `showGrid` defaults to off in mermaid too.
- **Degenerate links.** Two nodes on one spot draw no link; mermaid writes `NaN` coordinates.
- **Not checked.** mermaid.live and a GitHub block were not compared when this was written (mermaid.live ran 12.2.0
  and GitHub 12.2.0 then; by 2026-12-14 GitHub runs 12.3.0, the pin, and mermaid.live 12.4.1), so the pin's agreement
  with 12.3.0 is the reference.
- **ASCII.** Mermaid has no ASCII output; the grid layout is this library's own.

## Sankey diagrams

Checked against mermaid 12.3.0 (12.2.0, the pin, lays the samples out identically):
node and ribbon positions and label positions agree to 0.01px, and so does the viewBox when no label overhangs the bars, on the gallery
samples and the edge cases (zero and negative flows, duplicates, every alignment, outlined
labels, custom sizes), measured with a throwaway script, not yet a checked-in oracle.

- **Palette.** Nodes use the theme accent and its series shades; mermaid uses d3's Tableau10
  (and its `nodeColors` and a literal `linkColor` are used as given here too).
- **Label measurement.** The viewBox grows to fit the labels, whose width is a sum of Trebuchet
  MS advances (as for timelines) with the 14px line box mermaid's `getBBox` reports there (13
  above the baseline, 3 below). On a machine without Trebuchet mermaid's own width differs a few px.
- **Font.** Labels are drawn in the render's font (mermaid's own stack by default; an explicit `font` such as Inter
  is about 10% wider than Trebuchet). A label that overhangs the bars (outlined labels left of the first column, or right of
  the last) widens the viewBox by a 12% allowance on its Trebuchet width so it is not cut off; mermaid's
  own viewBox is a few px narrower there. Diagrams whose labels sit inside the 600px frame are unaffected.
- **Values that cannot be drawn.** Mermaid draws `NaN` geometry for a text value (`A,B,abc`), for a
  diagram whose flows are all zero, and for a node whose flows add up past the largest double; here
  each is an error.
- **Colours.** `linkColor`, besides `gradient`, `source` and `target`, and `nodeColors` take a keyword,
  hex or colour function (`rgb()`, `hsl()`, `oklch()`...); anything else, notably `url(...)` (which an
  inline SVG would fetch), is ignored. Mermaid passes any string through. `prefix` and `suffix` lose control
  characters. Several `%%{init}%%` directives merge their `nodeColors` per node.
- **`accTitle` / `accDescr`.** Accepted like every type: `accTitle` is the SVG's accessible name and
  `accDescr` its description (a diagram with only `accDescr` has a description but no name, as for every
  type). Mermaid's sankey grammar rejects both lines.
- **Sizing.** `useMaxWidth` is ignored: the SVG carries a fixed `width` and `height`.
- **HTML in names.** Mermaid runs names through its HTML sanitiser (`<script>…</script>` is removed, `<img onerror>` loses its handler);
  names are drawn as plain text here.
- **Other renderers.** mermaid.live and GitHub: not checked on this run (no signed-in browser tool
  connected); only the headless mermaid builds above were compared.
- **ASCII.** Mermaid has no ASCII output; the flow list above is this library's own.

## Treemap diagrams

Checked against mermaid 12.3.0: section and leaf positions and sizes and the viewBox agree to
0.01px on the gallery samples, and the labels that are shown agree except where a label is fitted
one pixel off (see Label fitting), measured with `pnpm run treemap:oracle`. mermaid.live and
GitHub: not checked on this run (no signed-in browser tool connected); only the headless mermaid
build above was compared.

- **Palette.** Sections use mermaid's default-theme `cScale1..12` hues on a light background and
  the theme accent with its series shades on a dark one; mermaid draws the same pastels on any
  background. Text is `var(--_text)`; mermaid picks black or white per slot.
- **Label fitting.** Fitting measures with Trebuchet MS advances, as mermaid's headless render does
  on a machine that has the font. A label can still land one font size off (`Kotlin` 12 here, 13
  there), and bold section labels are measured as regular, so a truncation can differ by a letter.
  Non-ASCII text falls back to the library's Inter estimate.
- **Font.** Text is drawn in the render's font (mermaid's own stack by default), and there
  is no `clip-path` on labels: fitting already keeps them inside their cell.
- **`classDef`.** Only `fill`, `stroke`, `stroke-width` (cells) and `color` (text) are applied, and a
  colour with `url()` or markup is ignored. Mermaid copies every property to the cell with
  `!important`. An unknown `:::class` does nothing, as there.
- **Init keys.** `padding`, `nodeWidth`, `nodeHeight`, `showValues`, `valueFormat` and
  `diagramPadding` are not read: the canvas is 1000 x 400, values are written with d3's `,` format
  (12 significant digits), and 8px surround the drawing.
- **Values.** A value such as `.` or `_` reads as `NaN` in mermaid and draws garbage; here it is a
  parse error. Mermaid's grammar also has a "single root" check that its renderer does not apply, so
  several top-level rows are accepted, as there.
- **Accessibility.** `accTitle` / `accDescr` give the SVG its name and description; the `title` line is
  drawn, not used as the name. `useMaxWidth` is ignored: the SVG carries a fixed `width` and `height`.
- **ASCII.** Mermaid has no ASCII output; the tree list above is this library's own.

## Timelines

Checked against mermaid 12.3.0 with `pnpm run timeline:oracle` (12.2.0, the pin, renders
the samples identically): box positions, heights, wrapped lines, dashed lines and the
drawing size agree on every gallery sample.

- **Line breaks.** Mermaid wraps in the browser with whatever `trebuchet ms`, `verdana`,
  `arial` resolves to on that machine; this library sums Trebuchet MS advances (measured
  on macOS), so a label within a few pixels of 150px can break differently on a machine
  without Trebuchet. Characters outside printable ASCII are estimated (a full em for CJK).
- **Title width.** The title (33.47px bold) is measured the same way; it only moves the
  drawing's edges when it is wider than the content.
- **Font.** Text is drawn in the render's font (mermaid's own stack by default) inside Mermaid's
  Trebuchet-sized boxes; it can look a little wider.
- **Palette.** Box fills are the theme accent and its series shades mixed 30% into the
  background; mermaid uses its `cScale` hues.
- **`timeline TD` arrowheads.** None are drawn, as in Mermaid (its vertical renderer
  points its lines at `#arrowhead` but defines `#undefined-arrowhead`).
- **Whitespace after a label.** Mermaid keeps it, which after a single word wider than
  the box adds an invisible last line; this parser trims it. No box size changes.
- **Init config.** `%%{init: {"timeline": {...}}}%%` `leftMargin`, `padding` and
  `disableMulticolor` are read in SVG and match mermaid 12.3.0 (box, viewBox size and colour
  classes, LR and TD). Other `timeline` keys (`useMaxWidth`, `width`, `height`, `textPlacement`)
  do not change mermaid's drawing and are ignored. The ASCII output ignores all of them.
- **`neo` look and theme.** Not drawn: mermaid adds a `data-look="neo"` attribute, a
  gradient and neo-specific section colours and strokes (palette and stroke styling,
  excluded per #2617), and moves the title to `box.x * 2 + leftMargin`.
- **Other renderers.** mermaid.live (mermaid 12.2.0, checked in Chrome 2026-11-07) draws the
  same three section colour classes as 12.3.0 for the same source. GitHub renders blocks in a
  sandboxed cross-origin frame that a script cannot read; read through headless Chromium on
  2026-11-09, it runs mermaid 12.2.0 (the pin), and its 14 timeline blocks, `timeline TD`
  included, match 12.2.0 and 12.3.0 in box, line, connector and drawing-size agreement (#2914).
- **ASCII.** Mermaid has no ASCII output; the spine layout above is this library's own.

## Kanban boards

Checked against mermaid 12.3.0 with `pnpm run kanban:oracle`: column and card rectangles,
wrapped line counts, priority bars and the drawing size agree on every gallery sample.

- **Line breaks.** Mermaid wraps HTML labels in the browser with whatever `trebuchet ms`,
  `verdana`, `arial` resolves to; this library sums Trebuchet MS advances (measured on
  macOS) and models `break-spaces` and hyphen breaks, so a label within a pixel or two of
  175px can break differently on a machine without Trebuchet. Characters outside printable
  ASCII are estimated.
- **Palette.** Column fills are the theme accent and its series shades mixed into the
  background; mermaid uses its `cScale` hues. Priority bar colours are mermaid's.
- **Font.** Text is drawn in the render's font (mermaid's own stack by default) inside Mermaid's
  Trebuchet-sized boxes.
- **Labels are `<text>`.** Mermaid draws `foreignObject` HTML; the text is the same.
- **Repeated spaces** inside a wrapped label are collapsed (Mermaid keeps them).
- **Not drawn.** `::icon(...)` and `:::class` styling, as in Mermaid 12.3.0 (no icon font).
- **ASCII.** Mermaid has no ASCII output; the stacked column blocks are this library's own.

## Event modeling

Checked against mermaid 12.3.0 with `pnpm run eventmodeling:oracle`: swimlane and box
rectangles, lane labels, arrows and the drawing size agree on every gallery sample.

- **Lanes per namespaced frame.** Mermaid 12.3.0 never finds an existing lane by namespace
  (its lane records carry no namespace), so every frame of `Inv.A`, `Inv.B`, `Inv.C` gets
  its own "Stream: Inv" lane. The SVG reproduces that; the ASCII output puts frames that
  share a namespace in one lane, as Mermaid's documentation describes.
- **Text widths.** Mermaid measures `<b>Name</b><br/><br/><code>data</code>` as literal
  text in the browser (tags and `&nbsp;` included) and divides a box with data by three;
  this library sums Trebuchet MS bold advances plus kerning (measured on macOS), so a box
  can differ by a pixel on a machine without Trebuchet. Characters outside printable ASCII
  are estimated.
- **Colours.** The entity fills and strokes are Mermaid's defaults in every theme (blue
  commands, orange events, green read models); the lane bands, labels and arrows follow the
  theme. `themeVariables.em*` is not read.
- **Labels are `<text>`.** Mermaid draws `foreignObject` HTML; a multi-line `data` block
  flows as one paragraph there and here.
- **Not drawn.** `entity`, `note` and `gwt` parse and draw nothing, as in Mermaid 12.3.0;
  data type prefixes (`json`, `md`, ...) get no special treatment, as there.
- **ASCII.** Mermaid has no ASCII output; the horizontal lane bands are this library's own, with one column per frame instead of Mermaid's overlap.

## Block diagrams

Checked against mermaid 12.3.0 with `pnpm run block:oracle`: every block's drawn box and centre
(and, for a shape, its circle radii, polygon points or cylinder path), its corner radius, every
link's path and label place, and the drawing size agree on every gallery sample and on a case for
each shape, each block arrow direction list, a wider cell and a two-line label.

- **Text widths.** Mermaid measures labels in the browser; this library sums Trebuchet MS advances
  and ignores kerning, so a label can differ by about a pixel (`A label` measures 0.9px wider
  here). The gallery samples avoid such labels.
- **Palette.** Blocks use the theme's node fill and border; a group is a light mix of the border
  colour into the background. Mermaid uses its own purple and yellow.
- **Labels are `<text>`.** Mermaid draws `foreignObject` HTML; the text is the same.
- **Link labels** are not wrapped at 200px as Mermaid does, and sit on a half-transparent patch of
  the background instead of its `labelBkg` box.
- **Styles.** `classDef`, `class` and `style` items are applied as Mermaid does (inline on the
  rectangle, `color` on the label), except declarations with `url(`, `@import` or `expression(`,
  which are dropped. A `style` on a block declared later, or on several ids, is a parse error (Mermaid
  throws a `TypeError`); `class` on an id that is not declared is ignored.
- **Markdown strings** (`["`**x**`"]`) are a parse error in Mermaid 12.3.0 and are one here.
- **Shapes.** A stadium and an asymmetric block are rough.js paths in Mermaid (curved
  approximations of straight lines); here they are plain polygons with the same bounding box, and
  the oracle compares only that box and the centre.
- **Links at a 2 x 4px gap.** A block arrow's tip sits exactly 8px from the next cell, twice the 4px arrow marker offset. Mermaid's offset rule has a strict `<` there, so a last-digit difference in text width flips it and the link collapses to a point in one renderer and not the other. The oracle's ring-of-links cases leave block arrows out for this reason.
- **Links to a diamond.** Mermaid 12.3.0 throws `this.calcIntersect is not a function` when a link
  starts or ends at `{"x"}`, so the whole diagram fails to render there; here the link is clipped
  to the diamond's outline.
- **`~~~`.** Mermaid's lexer reads `~~~` as a block id (its id rule comes before the invisible-link rule); so does this parser.
- **ASCII.** Mermaid has no ASCII output; the box grid is this library's own.

## User journeys

Checked against mermaid 12.3.0 (`mermaid.render` in headless Chromium): viewBox, section
bars, task boxes, faces, dashed lines, actor dots and the axis agree on the gallery samples.

- **Text wrapping.** Mermaid puts task and section text in an HTML `foreignObject`, so the
  browser wraps it at the box width with whatever `trebuchet ms`/`Open Sans` resolves to;
  this library sums Trebuchet MS advances plus its kerning pairs (both measured on macOS in
  Chromium) and draws `<text>` lines. The legend width, which moves `leftMargin`, agrees
  with mermaid 12.3.0 to the pixel on the gallery samples; on a machine without Trebuchet
  mermaid's own widths change (its fallback is Verdana or Arial), and so would the layout there.
- **Palette.** Section bars and actor dots use the theme accent and its series shades
  (bars mixed 30% into the background); Mermaid uses fixed hues and white text.
- **Init config.** `%%{init: {"journey": {...}}}%%` geometry keys (`width`, `height`,
  `taskMargin`, `diagramMarginX`, `diagramMarginY`, `leftMargin`, `maxLabelWidth`) are read in
  SVG and match mermaid 12.3.0 (viewBox, boxes, bars, lines, axis, legend wrapping). `width` and
  `height` take numeric strings and every key but `height` takes negatives, as in mermaid
  12.3.0. Dropped: a number beyond ±100000, a negative `height` (mermaid draws negative-height
  rects and grows the viewBox by their bounds) and a string for any other key (mermaid
  concatenates it into the arithmetic, giving a garbage viewBox). `actorColours`, `sectionFills`,
  `sectionColours` and the themes' `fillType0-7` are palette, not read: this library colours
  from the theme (in mermaid 12.3.0 they change no geometry or class names). ASCII ignores the config (no text mode).
- **Non-numeric score.** Mermaid emits `NaN` face coordinates (browsers draw them at 0);
  this library emits `0` so the SVG stays valid.
- **ASCII.** Mermaid has no ASCII output; the row listing above is this library's own.

## Requirement diagrams

Checked against mermaid 12.3.0 with `pnpm run requirement:oracle` (12.2.0, the pin,
reads the same sources the same way): box sizes and text, relationship order,
labels and dashes, box positions and the drawing size agree on every gallery sample.

- **Layout.** Mermaid places boxes with dagre, this library with ELK, so boxes agree
  only where both put them in the same ranks. Checked against mermaid 12.3.0, they
  agree on chains, trees, `direction BT | LR | RL`, disconnected boxes and a
  self-relationship; they can differ by tens of pixels where two relationships join
  the same pair of boxes or a box is shared by two parents (a diamond shape), and
  on cycles. Box sizes and text always agree. Tracked in
  [#2966](https://github.com/dfadler/zombie-mermaid/issues/2966).
- **Line routes.** Lines are straight runs with right-angle bends where ELK routes
  them; Mermaid curves its corners ([#2967](https://github.com/dfadler/zombie-mermaid/issues/2967)). The arrow and the circle-plus sit at the same
  ends.
- **Font and kerning.** Text is drawn in the render's font (mermaid's own stack by default) inside
  boxes sized for Trebuchet MS, as Mermaid sizes them. The kerning table was
  measured in Chromium on macOS; a machine without Trebuchet MS sizes boxes from
  another face in Mermaid, which this library cannot follow. Characters outside
  printable ASCII are estimated (a full em for CJK).
- **Palette.** Box fills are the theme's node colours; Mermaid's default look has a
  purple border and `#ECECFF` fill, and its `neo` look a drop shadow.
- **Styling order.** `classDef`, `class` and `style` resolve in the library's usual
  cascade (class definition, assigned class, then `style`); Mermaid appends them in
  source order, so a `style` line written before a `class` line for the same box
  loses to it there and wins here.
- **No wrapping.** A long `text:` stays on one line, as in Mermaid.

## Packet Diagrams

Checked against mermaid 12.3.0 (`__tests__/fixtures/packet-official-12.3.0.json`, 18
renders): viewBox, every box, label and bit number match to the pixel. mermaid 12.2.0
(the pin) has no `bitOrder` key; every other key and the geometry are the same.

- **Colours.** Mermaid draws `#efefef` boxes with black text and strokes; this library
  uses the theme's node fill, stroke and text colours.
- **Empty title element.** Mermaid always emits an empty `packetTitle` `<text>`; this
  library emits it only when there is a title.
- **Title markup.** Matches: a title with a `<` is HTML-sanitized as mermaid's DOMPurify
  does (`&` shows as `&amp;`, kept tags show as text, scripts, event handlers and unknown
  tags are dropped), and mermaid's `#65;` form is decoded. The sanitizer here is a
  DOM-free stand-in: it knows the common DOMPurify tag and attribute lists, the common
  named entities (`&amp; &lt; &gt; &quot; &apos; &nbsp; &copy; &reg; &hellip; &mdash;
  &ndash; &trade;`) and a few HTML parser rules (void tags, unclosed tags, `<p>`, `<tr>`),
  so unusual markup can still differ.
- **Init config values.** Numeric strings (`"bitWidth": "20"`) and `true` are read as the
  number they coerce to, `showBits` by truthiness (`"no"` is on, `0` and `""` off), and
  any `bitOrder` but `descending` draws ascending, as in mermaid. Mermaid draws garbage
  for a negative size, a zero or fractional `bitsPerRow` (NaN coordinates, an endless row
  count), and for a string `rowHeight` or `paddingY` it concatenates (`"40" + 5` is
  `"405"`). Here a number outside 0..1e5 (`bitsPerRow`: an integer 1..10000) or a
  wrong-typed value is ignored and the default stays, and a numeric string `rowHeight` or
  `paddingY` counts as the number.
- **ASCII.** Mermaid has no text mode for packets, so there is nothing to match; the
  drawing is described in [Diagrams](diagrams.md#ascii-packet-diagrams).
- **GitHub and mermaid.live.** Not checked (no browser session with GitHub or
  mermaid.live available; the renders compared are the real `mermaid@12.3.0` npm
  build in headless Chromium).

## Requirement diagrams

Checked against mermaid 12.3.0 with `pnpm run requirement:oracle` (12.2.0, the pin,
reads the same sources the same way): box sizes and text, relationship order,
labels and dashes, box positions and the drawing size agree on every gallery sample.

- **Layout.** Mermaid places boxes with dagre, this library with ELK, so boxes agree
  only where both put them in the same ranks. Checked against mermaid 12.3.0, they
  agree on chains, trees, `direction BT | LR | RL`, disconnected boxes and a
  self-relationship; they can differ by tens of pixels where two relationships join
  the same pair of boxes or a box is shared by two parents (a diamond shape), and
  on cycles. Box sizes and text always agree. Tracked in
  [#2966](https://github.com/dfadler/zombie-mermaid/issues/2966).
- **Line routes.** Lines are straight runs with right-angle bends where ELK routes
  them; Mermaid curves its corners ([#2967](https://github.com/dfadler/zombie-mermaid/issues/2967)). The arrow and the circle-plus sit at the same
  ends.
- **Font and kerning.** Text is drawn in the render's font (mermaid's own stack by default) inside
  boxes sized for Trebuchet MS, as Mermaid sizes them. The kerning table was
  measured in Chromium on macOS; a machine without Trebuchet MS sizes boxes from
  another face in Mermaid, which this library cannot follow. Characters outside
  printable ASCII are estimated (a full em for CJK).
- **Palette.** Box fills are the theme's node colours; Mermaid's default look has a
  purple border and `#ECECFF` fill, and its `neo` look a drop shadow.
- **Styling order.** `classDef`, `class` and `style` resolve in the library's usual
  cascade (class definition, assigned class, then `style`); Mermaid appends them in
  source order, so a `style` line written before a `class` line for the same box
  loses to it there and wins here.
- **No wrapping.** A long `text:` stays on one line, as in Mermaid.

## Git graphs

Checked against mermaid 12.3.0 with `pnpm run gitgraph:oracle` (12.2.0, the pin, scores the
same): branch lines and label boxes, arrow routes, commit symbols,
labels, tags and the drawing size agree on every gallery sample and on a sweep of other
graphs in all three orientations, with and without `parallelCommits` and
`rotateCommitLabel`.

- **Generated ids.** A commit with no `id:` is `<seq>-<7 hex>`; Mermaid picks the hex at
  random on every render, so no two renders of it agree. Here it is a hash of the commit,
  so output is stable. The oracle samples give every commit an id.
- **Text widths.** Labels, tags and branch names are measured by summing Trebuchet MS
  advances (macOS) and a line is `round(0.939 em) + round(0.222 em)` tall; Mermaid measures in
  the browser with whatever `trebuchet ms`, `verdana`, `arial` resolves to, so a label's
  box or the drawing size can differ by a pixel or two on a machine without Trebuchet.
  Characters outside printable ASCII are estimated.
- **Font.** Text is drawn in the render's font (mermaid's own stack by default) inside Trebuchet-sized boxes, so a long tag or label can overhang its box and the viewBox by a few pixels.
- **Palette.** Branch colours are the theme accent and its series shades, eight to a
  cycle; mermaid uses its `git0`..`git7` hues. A cherry-pick's bullet is the text colour
  (Mermaid leaves it unstyled, so it is black). The highlight outline uses the text colour.
- **Looks and themes.** `theme: neo | neo-dark | redux | redux-dark | redux-color | redux-dark-color`
  and `look: neo` are read from `%%{init}%%` or front matter and move the geometry as in 12.3.0
  (measured per theme and direction, `scripts/gitgraph-oracle.ts` style: 100% agreement on
  branch lines, arrows, commits, labels and the viewBox): redux draws 7px commits, square 32px
  label boxes, 2px arrows and 12 branch colours (`redux-color` skips colour 0 after the
  first branch); neo and redux size text in Arial at 14px (`textWidth` from a canvas
  measurement of macOS Arial, so a machine with another Arial can differ by a pixel).
  Colours stay the caller's palette (the theme name picks no hue), so a redux graph is
  drawn in the text colour and `redux-color` in the accent shades. `look: neo` adds
  mermaid's `data-look="neo"` and drop shadow to the branch label boxes.
- **Names.** Mermaid sanitises ids, tags and names with DOMPurify; here they are escaped
  when written, so markup in them shows as text.
- **Config keys.** `titleTopMargin` and `diagramPadding` are read (numbers, numeric strings
  and negatives as Mermaid takes them; anything else keeps 25 and 8) and move the title and
  the viewBox as in 12.3.0. `useMaxWidth` is read (boolean): `true`, Mermaid's default and what
  GitHub and mermaid.live render, gives `width="100%"` plus a `max-width` style; `false` gives the fixed `width`
  and `height`. gitGraph is the only diagram type that does this; the others always emit fixed sizes.
- **ASCII.** Mermaid has no ASCII output; the `git log --graph` layout above is this
  library's own. `look` and `theme` change nothing in it. `parallelCommits: true` puts
  commits of the same depth (a root is 0, else one below the deepest parent) on one row, ids
  separated by commas, when their lane spans do not overlap or they are forks off the same
  commit; otherwise each keeps its row.
- **Other renderers.** mermaid.live (mermaid 12.2.0) and GitHub: not checked in this
  session (no browser with those pages was available).

## Ishikawa (fishbone) diagrams

Checked against `mermaid@12.3.0` (`pnpm run ishikawa:oracle`; the pin, 12.2.0, is not
the reference here because it is behind npm `latest`).

- **Text widths.** Mermaid measures text in the browser; here the library's font
  metrics are used, so every x that depends on a label (where the next pair of bones
  starts, the left edge, the label boxes) and the frame width differ by a few percent.
  Bone vectors, y positions, element order and all text agree exactly.
- **Grammar quirks.** Mermaid's jison grammar rejects `ishikawa   ` (trailing whitespace
  after the header), a bare header with no newline after it, and a whitespace-only line
  directly before the effect (`ishikawa`, blank, `  Effect`, or a comment, blank,
  `  Effect`; a blank followed by a comment is fine). This parser rejects the same
  sources, measured on 12.3.0.
- **Accessibility statements (kept on purpose).** The front door strips `accTitle` / `accDescr` lines
  before parsing; Mermaid's ishikawa grammar has no such statement and draws them as
  causes.
- **Config keys.** `ishikawa.diagramPadding` is read (number or numeric string, negative
  allowed, default 20) and moves the frame as in 12.3.0. `useMaxWidth` only changes the
  root `width` / `max-width`, which this renderer sizes by its viewBox, as for the other
  types. A top-level or `ishikawa.fontSize` changes nothing in 12.3.0 either (measured);
  `themeVariables.fontSize` does, and is not read (16px).
- **`look: handDrawn`, partly drawn (SVG only).** The spine, bones, arrowheads (solid
  rough triangles in place of markers), label-box outlines and head outline use a
  dependency-free port of the rough.js 4.6.6 generator (`packages/svg-renderer/src/rough.ts`).
  The jitter is byte-for-byte rough.js's for the same `handDrawnSeed`, checked against
  mermaid 12.3.0 path by path (lines and arrowheads agree exactly; the head and box
  outlines carry the text-measurement offset every classic ishikawa already has). Not
  drawn: the hachure fill of the head and the label boxes, which needs rough.js's
  path sampling and hachure-fill code (the `roughjs` dependency or a larger port),
  tracked on #3122. A seed of 0 (the default) is `Math.random()` in rough.js, so
  mermaid's own output changes every render; here it is a fixed seed. The frame
  is the classic one: mermaid's bounding box includes the jitter. ASCII ignores
  `look`, as for radar.
- **Labels.** Mermaid runs a label through DOMPurify and draws the resulting HTML as
  text: `<x>` vanishes and `&` shows as `&amp;`. The same sanitizer stand-in as for
  packet titles is used (`sanitize-title.ts`).
- **ASCII.** Mermaid has no ASCII output; the fishbone layout is this library's own (see
  [Supported diagrams](diagrams.md#ascii-ishikawa-diagrams)).
- **Other renderers.** mermaid.live (mermaid 12.2.0) and GitHub: not checked in this
  session (no browser with those pages was available).
