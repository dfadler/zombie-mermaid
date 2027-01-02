# @zombie-mermaid/mermaid-parser

## 5.19.0

### Patch Changes

- Updated dependencies [[`9363a1c`](https://github.com/dfadler/zombie-mermaid/commit/9363a1ca2c1f6f8c103422d1b1b0e2058792aeb3)]:
  - @zombie-mermaid/core@5.19.0

## 5.18.0

### Minor Changes

- [#3196](https://github.com/dfadler/zombie-mermaid/pull/3196) [`b226ab9`](https://github.com/dfadler/zombie-mermaid/commit/b226ab91fab05803d351d0269cfd921aec3a7b7f) Thanks [@dfadler](https://github.com/dfadler)! - Block diagram links ([#3105](https://github.com/dfadler/zombie-mermaid/issues/3105)). `a --> b`, `a --- b`, `a ==> b`, `a -.- b`, the `x` / `o` / `<` markers and `a -- "text" --> b` now parse and draw. `parseBlock` returns the links as `BlockDiagram.edges` (`BlockEdge`), and `layoutBlock` returns them as `PositionedBlockDiagram.edges` with Mermaid 12.3.0's path points, basis-curve path and label place. `pnpm run block:oracle` now also compares every link's path and label place with real mermaid.js. The ASCII output leaves room between cells for links and draws each as a line with an arrow head.

- [#3206](https://github.com/dfadler/zombie-mermaid/pull/3206) [`fd836f6`](https://github.com/dfadler/zombie-mermaid/commit/fd836f6d3a40a8104d00f920a820372b0fd43dc3) Thanks [@dfadler](https://github.com/dfadler)! - Block diagram node shapes and block arrows ([#3106](https://github.com/dfadler/zombie-mermaid/issues/3106)). `a(("x"))` circle, `a((("x")))` double circle, `a{"x"}` diamond, `a{{"x"}}` hexagon, `a(["x"])` stadium, `a[["x"]]` subroutine, `a[("x")]` cylinder, `a>"x"]` asymmetric, `a[/"x"/]` `a[\"x"\]` leaning boxes, `a[/"x"\]` `a[\"x"/]` trapezoids and `a<["x"]>(right, down)` block arrows now parse and draw as Mermaid 12.3.0 does: each shape's natural size, its second-pass geometry in a wider cell, and its own outline for link clipping. `BlockShape` grows the shape names, `BlockNode` gains `directions` and `PositionedBlockNode` gains `geometry`. The ASCII renderer gives each shape the delimiters the flowchart renderer uses. `pnpm run block:oracle` compares each shape's centre and circle radii, polygon points or cylinder path, and now scores a case per shape.

- [#3199](https://github.com/dfadler/zombie-mermaid/pull/3199) [`16ec2be`](https://github.com/dfadler/zombie-mermaid/commit/16ec2be9f38245174166314273c31fac965967ef) Thanks [@dfadler](https://github.com/dfadler)! - Block diagram styling and `block.padding` ([#3107](https://github.com/dfadler/zombie-mermaid/issues/3107)). `classDef`, `class` and `style` now parse and apply as Mermaid 12.3.0 does: `fill`, `stroke`, `stroke-width` and the other properties go inline on the block's rectangle, `color` on its label, and a `style` item replaces the same property from a class. `block.padding` from front matter or `%%{init}%%` sets the space between cells and inside each block (default 8). `parseBlock` returns `classDefs` and `padding` on `BlockDiagram` and `classes` and `styles` on `BlockNode`; `PositionedBlockNode` gains `classes` and `css`; `InitConfig` gains `block.padding`. `pnpm run block:oracle` now also compares each block's inline styles. A markdown label is a parse error in Mermaid 12.3.0 (`Expecting 'STR', got 'MD_STR'`), so it stays an error here, with that message.

- [#3128](https://github.com/dfadler/zombie-mermaid/pull/3128) [`2f0f7c3`](https://github.com/dfadler/zombie-mermaid/commit/2f0f7c3759b8293da359a4d3fb4a00f295746aa3) Thanks [@dfadler](https://github.com/dfadler)! - Block diagrams. `block` and `block-beta` diagrams now parse and render to SVG and ASCII/Unicode text, under the upstream-types umbrella ([#2085](https://github.com/dfadler/zombie-mermaid/issues/2085), [#2805](https://github.com/dfadler/zombie-mermaid/issues/2805)). `DiagramType` gains `'block'` and `detectDiagramType` routes a `block` / `block-beta` header to it (case-sensitively, as Mermaid's detector does). `@zombie-mermaid/mermaid-parser` adds `parseBlock` with the `BlockDiagram`, `BlockNode` and `PositionedBlockDiagram` types, a port of Mermaid 12.3.0's lexer and database for `columns`, blocks (`id`, `id["text"]`, `id("text")`), `id:N` spans, `space`, and `block:id ... end` groups. `@zombie-mermaid/svg-renderer` adds `layoutBlock` and `renderBlockSvg`: Mermaid's grid layout, with label widths found by summing Trebuchet MS advances. `pnpm run block:oracle` compares every block, corner radius and the drawing size with real mermaid.js and agrees on all gallery samples with mermaid 12.3.0. The ASCII output is this library's own design (Mermaid has none): a grid of boxed cells with groups as larger boxes. Links, the other shapes and styling are rejected with an error naming a tracking issue ([#3105](https://github.com/dfadler/zombie-mermaid/issues/3105), [#3106](https://github.com/dfadler/zombie-mermaid/issues/3106), [#3107](https://github.com/dfadler/zombie-mermaid/issues/3107)). Colours follow the theme (see `docs/known-differences.md`).

- [#3125](https://github.com/dfadler/zombie-mermaid/pull/3125) [`053891a`](https://github.com/dfadler/zombie-mermaid/commit/053891a18f35ac05e8296c06b57bef24ee0b23fb) Thanks [@dfadler](https://github.com/dfadler)! - Event modeling diagrams. `eventmodeling` is parsed, drawn to SVG and rendered to ASCII/Unicode text instead of being rejected with "Invalid mermaid header", under the upstream-types umbrella ([#2085](https://github.com/dfadler/zombie-mermaid/issues/2085), [#2806](https://github.com/dfadler/zombie-mermaid/issues/2806)). `DiagramType` gains `'eventmodeling'` and `detectDiagramType` routes an `eventmodeling` header to it (case-sensitively, as Mermaid's detector does). `@zombie-mermaid/mermaid-parser` adds `parseEventModeling` with the `EventModeling` and `Positioned*` types, a port of the grammar in `@mermaid-js/parser` 2.0.1 and the database in Mermaid 12.3.0: `tf`/`rf` frames and their long forms, the five entity types, `Namespace.Name` identifiers, `->>` source frames, inline data and `data` blocks, `entity`/`note`/`gwt` (parsed, not drawn) and Mermaid's errors (duplicate frame ID; `title` and `accTitle` are syntax errors). `@zombie-mermaid/svg-renderer` adds `layoutEventModeling` and `renderEventModelingSvg`: Mermaid's swimlane, box and arrow geometry, with text widths from Trebuchet MS bold advances. `pnpm run eventmodeling:oracle` compares every swimlane, box, arrow and the drawing size with real mermaid.js and agrees on all gallery samples with mermaid 12.3.0. The ASCII output is this library's own design (Mermaid has none): horizontal swimlane bands with time running left to right. Colours follow the theme except the entity fills (see `docs/known-differences.md`).

- [#3124](https://github.com/dfadler/zombie-mermaid/pull/3124) [`6ab388d`](https://github.com/dfadler/zombie-mermaid/commit/6ab388da8dc1f126719eb9aad773c35b6721b3f9) Thanks [@dfadler](https://github.com/dfadler)! - Add the Ishikawa (fishbone) diagram: `ishikawa` and `ishikawa-beta` are parsed, drawn to SVG and rendered to ASCII instead of being rejected with "Invalid mermaid header". The parser follows mermaid@12.3.0's grammar (the effect, then categories and causes by indentation, `%%` comments, `<br>` in labels, Mermaid's label sanitizing). The SVG uses Mermaid's geometry: bones slanted 82° and alternating above and below the spine, causes spaced evenly along their bone, nested causes hung from their parent (`pnpm run ishikawa:oracle` agrees on every sample and edge case: element order, text, bone vectors and y positions exactly, x positions and the frame within text-width tolerance); the ASCII output is this library's own, a fishbone on a character grid, as Mermaid has no text mode. Not drawn: the `handDrawn` look. New exports: `parseIshikawa` and the `Ishikawa*` types from the parser, `layoutIshikawa`, `renderIshikawaSvg`, `wrapIshikawaText` and `ISHIKAWA` from the SVG renderer, and `'ishikawa'` in `DIAGRAM_TYPES`. Output change for sources that began `ishikawa` (previously an error). Checked against mermaid@12.3.0.

- [#3186](https://github.com/dfadler/zombie-mermaid/pull/3186) [`9fffd14`](https://github.com/dfadler/zombie-mermaid/commit/9fffd14be999f996642a60baa82fc33c3aefefea) Thanks [@dfadler](https://github.com/dfadler)! - Treemap: read the `treemap` config keys mermaid@12.3.0 reads (`padding`, `nodeWidth`, `nodeHeight`, `showValues`, `valueFormat` as a d3-format specifier, `diagramPadding`) and apply every `classDef` property mermaid does: label properties to the text (a `font-size` sets the header size and where a leaf's fit starts), the rest to the box.

- [#3120](https://github.com/dfadler/zombie-mermaid/pull/3120) [`bfcfef1`](https://github.com/dfadler/zombie-mermaid/commit/bfcfef188dc4252b2e37ae8917c473bcc72d3319) Thanks [@dfadler](https://github.com/dfadler)! - Add Mermaid `treemap-beta` / `treemap` diagrams: parser, an SVG renderer that ports d3-hierarchy's squarified layout (cell positions and the viewBox agree with mermaid@12.3.0 to 0.01px) and an ASCII tree list with share bars. Rows nest by indentation, `title` and `classDef` / `:::class` (fill, stroke, stroke-width, color) are read; the `treemap` init keys are not yet.

- [#3133](https://github.com/dfadler/zombie-mermaid/pull/3133) [`9d0e5ee`](https://github.com/dfadler/zombie-mermaid/commit/9d0e5ee94f195949230e03643cd562620405a435) Thanks [@dfadler](https://github.com/dfadler)! - Use case diagrams: `usecase-beta` (the only header mermaid@12.3.0 detects) now renders to SVG and ASCII. Actors, use cases (`Name`, `Name(label)`, `Name[label]`), `systemBoundary`, `direction`, associations with labels, `include`/`extend`/generalization and `note for` are supported; metadata, stereotypes, classes, `json` nodes, circle/cross markers and edge ids are rejected with a "not supported yet" error. `parseUsecase` and `usecaseToGraph` join `@zombie-mermaid/mermaid-parser`; `DiagramType` gains `'usecase'`, `NodeShape` gains the `usecase-*` shapes and an edge `triangle` terminator.

- [#3212](https://github.com/dfadler/zombie-mermaid/pull/3212) [`c232043`](https://github.com/dfadler/zombie-mermaid/commit/c232043958de4407ba27c8e054f4ce0b70a407e8) Thanks [@dfadler](https://github.com/dfadler)! - Use case diagrams read `@{ ... }` node metadata and `json` nodes, as mermaid@12.3.0 does. An actor takes `type: hollow|awesome` or `icon`, an actor or ellipse `business: true`, a `systemBoundary` `type: package`; `Name@{ ... }` on its own line sets them for a name declared elsewhere, and a body may span lines. `json Name @ { ... }` draws a key/value table that only `--`, `-->` and `<--` lines may join. `parseUsecase` returns `type`, `icon`, `business`, a boundary `type` and `jsonNodes`. ASCII draws the actor variants and the json table; it draws a package boundary and a business ellipse as plain frames and ellipses.

- [#3130](https://github.com/dfadler/zombie-mermaid/pull/3130) [`6998b40`](https://github.com/dfadler/zombie-mermaid/commit/6998b400248c360a684f122ce0559ac6234d4e72) Thanks [@dfadler](https://github.com/dfadler)! - Wardley maps (`wardley-beta`) render as SVG and as ASCII ([#2820](https://github.com/dfadler/zombie-mermaid/issues/2820)). The parser covers the whole mermaid@12.3.0 grammar (size, evolution stages, anchors, components with label offsets, build/buy/outsource/market, inertia, links with flow arrows and labels, evolve, pipelines, notes, annotations, accelerators and deaccelerators), and the SVG agrees with 12.3.0 to 0.01px on every gallery sample and 28 edge cases (`pnpm run wardley:oracle`). The ASCII output is this library's own: components on a visibility/evolution grid. `detectDiagramType` returns `'wardley'`, so `DIAGRAM_TYPES` and `DiagramType` gain a member and `Record<DiagramType, …>` maps need an entry. Output change: `wardley-beta` was rejected with "Invalid mermaid header".

- [#3195](https://github.com/dfadler/zombie-mermaid/pull/3195) [`f89cbf1`](https://github.com/dfadler/zombie-mermaid/commit/f89cbf167427ab98c99a9ce97d9e0b7edbf3ddbc) Thanks [@dfadler](https://github.com/dfadler)! - Wardley maps read `themeVariables.wardley` (eleven colours) from a `%%{init}%%` directive or front matter, as mermaid 12.3.0 does ([#3126](https://github.com/dfadler/zombie-mermaid/issues/3126)). The ASCII renderer sizes its grid from `size [w, h]` and moves a label by its `[dx, dy]` offset. `InitConfig` gains `wardleyTheme`, `WardleyMap` gains `theme`, and `WARDLEY_THEME_KEYS` is exported. The `wardley-beta` config keys are not read: mermaid 12.3.0 drops them from a directive too.

### Patch Changes

- [#3192](https://github.com/dfadler/zombie-mermaid/pull/3192) [`470639b`](https://github.com/dfadler/zombie-mermaid/commit/470639bdd17d084c882693a9d1e363a859c93aa5) Thanks [@dfadler](https://github.com/dfadler)! - Output change, SVG: `gitGraph` reads `useMaxWidth` from `%%{init}%%` and front matter. Its default, `true`, is mermaid's own and what GitHub and mermaid.live render: the `<svg>` gets `width="100%"` and a `max-width` style instead of fixed `width` and `height`; `useMaxWidth: false` keeps the fixed size. Other diagram types are unchanged. Refs [#2959](https://github.com/dfadler/zombie-mermaid/issues/2959) and [#3015](https://github.com/dfadler/zombie-mermaid/issues/3015).

- [#3188](https://github.com/dfadler/zombie-mermaid/pull/3188) [`0984483`](https://github.com/dfadler/zombie-mermaid/commit/09844835a9156fa7da4b0b1a56b359059e303b13) Thanks [@dfadler](https://github.com/dfadler)! - Ishikawa: the parser now rejects what mermaid@12.3.0's grammar rejects (a header followed only by whitespace, a bare header with no newline, a blank line directly before the effect), and `ishikawa.diagramPadding` from `%%{init}%%` or front matter moves the frame as in mermaid. `accTitle` / `accDescr` stay stripped on purpose and `look: handDrawn` is still not drawn; both are in `docs/known-differences.md`. New: `Ishikawa.diagramPadding` and `InitConfig.ishikawaPadding`.

- [#3220](https://github.com/dfadler/zombie-mermaid/pull/3220) [`c2b5ce7`](https://github.com/dfadler/zombie-mermaid/commit/c2b5ce71dfe4660a8418bd3d23c666bde7e456f3) Thanks [@dfadler](https://github.com/dfadler)! - Ishikawa SVG: `look: handDrawn` (from `%%{init}%%` or front matter) now draws the spine, bones, solid arrowheads, label-box outlines and head outline with a dependency-free port of the rough.js generator, seeded by `handDrawnSeed`, matching mermaid@12.3.0's jitter. The hachure fill of the head and boxes is not drawn yet (`docs/known-differences.md`). New: `Ishikawa.handDrawn` and `InitConfig.handDrawnSeed`.

- [#3194](https://github.com/dfadler/zombie-mermaid/pull/3194) [`51a9461`](https://github.com/dfadler/zombie-mermaid/commit/51a946177fa78cd179e8522175afc20e670e6f39) Thanks [@dfadler](https://github.com/dfadler)! - Use case diagrams: `parseUsecase` reads `<<stereotype>>` and `:::class` suffixes, `classDef` / `class` / `style`, circle and cross markers (`--o`, `--x`, `o--`, `x--`), `id@` edge ids with `id@{ animate: true }`, and markdown strings, as mermaid@12.3.0 does ([#3131](https://github.com/dfadler/zombie-mermaid/issues/3131)). ASCII: a dotted connector that meets a solid edge's tee now draws a crossing instead of an arm with no arm back, and a dotted edge into a node's side face no longer runs up and overwrites the node's wall ([#3132](https://github.com/dfadler/zombie-mermaid/issues/3132)).

- [#3119](https://github.com/dfadler/zombie-mermaid/pull/3119) [`3cad98a`](https://github.com/dfadler/zombie-mermaid/commit/3cad98ac0b99ab7af44d2806ac23f2d2c11e33d3) Thanks [@dfadler](https://github.com/dfadler)! - xyChart (SVG): read the font, padding, tick, line-width, rotation and data-label config keys of mermaid 12.3.0: `titleFontSize`, `titlePadding`, `plotReservedSpacePercent`, `showDataLabel`, `showDataLabelOutsideBar`, and per axis `labelFontSize`, `labelPadding`, `titleFontSize`, `titlePadding`, `tickLength`, `tickWidth`, `axisLineWidth`, `labelRotation`. The canvas stays `width` x `height`, and the plot moves by the same amount as in mermaid (within about 1px, checked for each key in both orientations). Charts that set none of them render as before.
- Updated dependencies [[`16ec2be`](https://github.com/dfadler/zombie-mermaid/commit/16ec2be9f38245174166314273c31fac965967ef), [`2f0f7c3`](https://github.com/dfadler/zombie-mermaid/commit/2f0f7c3759b8293da359a4d3fb4a00f295746aa3), [`053891a`](https://github.com/dfadler/zombie-mermaid/commit/053891a18f35ac05e8296c06b57bef24ee0b23fb), [`470639b`](https://github.com/dfadler/zombie-mermaid/commit/470639bdd17d084c882693a9d1e363a859c93aa5), [`6ab388d`](https://github.com/dfadler/zombie-mermaid/commit/6ab388da8dc1f126719eb9aad773c35b6721b3f9), [`0984483`](https://github.com/dfadler/zombie-mermaid/commit/09844835a9156fa7da4b0b1a56b359059e303b13), [`c2b5ce7`](https://github.com/dfadler/zombie-mermaid/commit/c2b5ce71dfe4660a8418bd3d23c666bde7e456f3), [`cd514d9`](https://github.com/dfadler/zombie-mermaid/commit/cd514d94830ca97d576d8bbff85128dfb8a1fcc9), [`76cd931`](https://github.com/dfadler/zombie-mermaid/commit/76cd9315d9e6ba2923da097aeef39b0ad3be9610), [`a8c3c73`](https://github.com/dfadler/zombie-mermaid/commit/a8c3c73228435e449baccdd94ada77af5c40344a), [`4a73b08`](https://github.com/dfadler/zombie-mermaid/commit/4a73b0871dd3d9959a6a4849bbc00b17f13df0c7), [`2e768f7`](https://github.com/dfadler/zombie-mermaid/commit/2e768f7882f9834df6b766543f3c730d4bc43716), [`9592690`](https://github.com/dfadler/zombie-mermaid/commit/959269058a6265e4ad129ce25110eeb0b3ea1950), [`9fffd14`](https://github.com/dfadler/zombie-mermaid/commit/9fffd14be999f996642a60baa82fc33c3aefefea), [`bfcfef1`](https://github.com/dfadler/zombie-mermaid/commit/bfcfef188dc4252b2e37ae8917c473bcc72d3319), [`9d0e5ee`](https://github.com/dfadler/zombie-mermaid/commit/9d0e5ee94f195949230e03643cd562620405a435), [`c232043`](https://github.com/dfadler/zombie-mermaid/commit/c232043958de4407ba27c8e054f4ce0b70a407e8), [`6998b40`](https://github.com/dfadler/zombie-mermaid/commit/6998b400248c360a684f122ce0559ac6234d4e72), [`f89cbf1`](https://github.com/dfadler/zombie-mermaid/commit/f89cbf167427ab98c99a9ce97d9e0b7edbf3ddbc), [`3cad98a`](https://github.com/dfadler/zombie-mermaid/commit/3cad98ac0b99ab7af44d2806ac23f2d2c11e33d3)]:
  - @zombie-mermaid/core@5.18.0

## 5.17.0

### Minor Changes

- [#3063](https://github.com/dfadler/zombie-mermaid/pull/3063) [`2afa86d`](https://github.com/dfadler/zombie-mermaid/commit/2afa86ddb4ca0f5a99e180fecdcd9ca9a008bbac) Thanks [@dfadler](https://github.com/dfadler)! - Gantt: the `gantt` size keys of `%%{init}%%` (`barHeight`, `barGap`, `topPadding`, `leftPadding`, `rightPadding`, `gridLineStartPadding`, `titleTopMargin`, `fontSize`, `sectionFontSize`, `numberSectionStyles`) are read and match mermaid@12.3.0. The site hub gets a Gantt page.

- [#3094](https://github.com/dfadler/zombie-mermaid/pull/3094) [`acc6c90`](https://github.com/dfadler/zombie-mermaid/commit/acc6c90dfb956209a77ffe7a120054dc9a451940) Thanks [@dfadler](https://github.com/dfadler)! - `honorThemeVariables` now defaults to **on**, as in mermaid@12.3.0: a diagram's `%%{init: {"themeVariables": {...}}}%%` colours (`primaryColor`, `primaryBorderColor` and `primaryTextColor` under `theme: base`, `lineColor`, `pie1`..`pie12`, the `quadrant*` colours) now apply without the option. A `bg`, `fg`, `line`, `surface` or `border` you pass still wins. **Behaviour change:** diagrams that carry `themeVariables` render differently than before. To keep the old output, pass `honorThemeVariables: false` to `renderMermaidSVG` / `renderMermaidASCII`.

### Patch Changes

- [#3040](https://github.com/dfadler/zombie-mermaid/pull/3040) [`3126f3e`](https://github.com/dfadler/zombie-mermaid/commit/3126f3e5807124a865292a4df04c0bf5473e5457) Thanks [@dfadler](https://github.com/dfadler)! - SVG: class and ER boxes are sized as mermaid@12.3.0 draws them: 24px member rows, a 48px class header (72 with an annotation), 24px compartment padding, 42.75px ER header and rows, a row with a `<br>` comment one line taller, and widths from mermaid's kerned 16px text measurement. `PositionedErEntity` gains `rowHeights`. Refs [#2678](https://github.com/dfadler/zombie-mermaid/issues/2678).

- [#3086](https://github.com/dfadler/zombie-mermaid/pull/3086) [`5b61a20`](https://github.com/dfadler/zombie-mermaid/commit/5b61a201cf86b4a8950471dcb84ec270aed04bba) Thanks [@dfadler](https://github.com/dfadler)! - gitGraph: the `redux`, `redux-dark`, `redux-color`, `redux-dark-color`, `neo` and `neo-dark` themes and `look: neo` now size and draw the graph as mermaid@12.3.0 does (smaller commits, square 32px label boxes, 12 branch colours, Arial text widths, the neo drop shadow); `look` is read from `%%{init}%%` and front matter. In ASCII, `parallelCommits: true` puts commits of the same depth on one row when their lanes do not overlap.

- [#3065](https://github.com/dfadler/zombie-mermaid/pull/3065) [`9730760`](https://github.com/dfadler/zombie-mermaid/commit/97307606dca07eeeb739e1c1a7720f5532a088af) Thanks [@dfadler](https://github.com/dfadler)! - Requirement diagrams: relationship lines have rounded corners as in mermaid@12.3.0, `style`, `class` and `classDef` apply in source order (a later one wins), and every `:::` class on a box is kept.

- [#3084](https://github.com/dfadler/zombie-mermaid/pull/3084) [`a40f41b`](https://github.com/dfadler/zombie-mermaid/commit/a40f41b176094ba3c22d1036fdc3065c0130808e) Thanks [@dfadler](https://github.com/dfadler)! - Sankey: node names go through the same DOMPurify round trip as in mermaid@12.3.0 (`<script>` is dropped, `<img onerror>` loses the handler, other tags show as text, names that sanitise alike are one node), and a label that reaches past the bars is sized with the Inter font metrics it is drawn in, so the viewBox no longer clips it. New `pnpm run sankey:oracle` compares bars, labels, ribbons and the viewBox with real mermaid.

- [#3088](https://github.com/dfadler/zombie-mermaid/pull/3088) [`6ffa2aa`](https://github.com/dfadler/zombie-mermaid/commit/6ffa2aaa849f3087f5112929c37c851c372ae488) Thanks [@dfadler](https://github.com/dfadler)! - Sequence SVG: with `wrap` on, a word wider than the wrap width in a message, note or participant name splits mid-word with a trailing `-` as mermaid@12.3.0's `breakString` does, and a `wrap:` prefix or init `wrap` now wraps a participant name (its box grows taller) instead of leaving it on one line.

- [#3092](https://github.com/dfadler/zombie-mermaid/pull/3092) [`f15a155`](https://github.com/dfadler/zombie-mermaid/commit/f15a1559cb7c720cbde4314aec255b3112a9db44) Thanks [@dfadler](https://github.com/dfadler)! - State: diagrams are laid out from the ELK inputs mermaid@12.3.0 uses: composites and edge-less-composite diagrams go through the same pipeline as flowcharts, a note sits in its own padded group at mermaid's size, edge labels are 24px per line (empty edges carry a zero-size label), the layer snapping that moved nodes off ELK's placement is skipped, and a `[*]` dot sits on its neighbour's centre line. Notes are numbered by edge count (`A----note-1`), as mermaid does. Against 12.3.0 the Notes (was 232 px off), Connection Lifecycle (51 px) and composite-with-two-`[*]-pairs (96 px) layouts now agree to within a few px. Closes [#3004](https://github.com/dfadler/zombie-mermaid/issues/3004), [#3005](https://github.com/dfadler/zombie-mermaid/issues/3005), [#3007](https://github.com/dfadler/zombie-mermaid/issues/3007).

- [#3091](https://github.com/dfadler/zombie-mermaid/pull/3091) [`cf94f85`](https://github.com/dfadler/zombie-mermaid/commit/cf94f85a72a3a363955a76b465f823f97001aed3) Thanks [@dfadler](https://github.com/dfadler)! - Pie, gantt, timeline, quadrant, xychart and radar titles are sanitized like mermaid@12.3.0 (a literal `&amp;`, kept tags as text, `[#65](https://github.com/dfadler/zombie-mermaid/issues/65);` decoded), and numeric-string init values ("80") work as numbers in the timeline, kanban, sankey, class, er, quadrant, xychart and architecture blocks; timeline `disableMulticolor` follows truthiness.
- Updated dependencies [[`5b61a20`](https://github.com/dfadler/zombie-mermaid/commit/5b61a201cf86b4a8950471dcb84ec270aed04bba), [`3b4e15e`](https://github.com/dfadler/zombie-mermaid/commit/3b4e15e78cad94193eac23235e08c2233648adf6), [`acc6c90`](https://github.com/dfadler/zombie-mermaid/commit/acc6c90dfb956209a77ffe7a120054dc9a451940), [`cf94f85`](https://github.com/dfadler/zombie-mermaid/commit/cf94f85a72a3a363955a76b465f823f97001aed3)]:
  - @zombie-mermaid/core@5.17.0

## 5.16.0

### Minor Changes

- [#2989](https://github.com/dfadler/zombie-mermaid/pull/2989) [`5a698d9`](https://github.com/dfadler/zombie-mermaid/commit/5a698d91b9ffa3f2bbb1078a4e8533d896847a18) Thanks [@dfadler](https://github.com/dfadler)! - Read the `architecture` block of `%%{init}%%` and front-matter `config:` (`padding`, `iconSize`, `fontSize`, `idealEdgeLengthMultiplier`), as mermaid 12.3.0 does. The keys that do not move mermaid's output (`nodeSeparation`, `seed`, `randomize`, `useMaxWidth`) are not read; `edgeElasticity` and `numIter` are documented in docs/known-differences.md.

- [#2985](https://github.com/dfadler/zombie-mermaid/pull/2985) [`1fb07de`](https://github.com/dfadler/zombie-mermaid/commit/1fb07de5a3f40d41f969d187047d77f5e8878dcc) Thanks [@dfadler](https://github.com/dfadler)! - Output change: the `c4` block of `%%{init}%%` and front-matter `config:` is read. `diagramMarginX`, `diagramMarginY`, `c4ShapeMargin`, `c4ShapePadding`, `width`, `nextLinePaddingX` and `wrap` change the layout as in mermaid 12.3.0 (SVG, and where rows break in ASCII); keys that change nothing in mermaid stay ignored. `@zombie-mermaid/core` exports `InitConfig.c4Layout`, `C4InitLayout` and `c4Config`; `C4Diagram` gains `layout`.

- [#2960](https://github.com/dfadler/zombie-mermaid/pull/2960) [`e7d7d2c`](https://github.com/dfadler/zombie-mermaid/commit/e7d7d2cccb5329adabe73dd3adae735f8ade01fd) Thanks [@dfadler](https://github.com/dfadler)! - Git graphs. `gitGraph` diagrams (`gitGraph`, `gitGraph LR:`, `TB:` and `BT:`) now parse and render to SVG and ASCII/Unicode text, under the upstream-types umbrella ([#2085](https://github.com/dfadler/zombie-mermaid/issues/2085), [#2808](https://github.com/dfadler/zombie-mermaid/issues/2808)). `DiagramType` gains `'gitgraph'` and `detectDiagramType` routes a `gitGraph` header to it (case-sensitively, as Mermaid's detector does); `extractInitConfig` reads the `gitGraph` block (`mainBranchName`, `mainBranchOrder`, `showCommitLabel`, `showBranches`, `rotateCommitLabel`, `parallelCommits`). `@zombie-mermaid/mermaid-parser` adds `parseGitGraph` with the `GitGraph` and `Positioned*` types, a port of Mermaid's grammar and database: `commit` (`id:`, `msg:`, `tag:`, `type:`), `branch` (`order:`), `checkout`/`switch`, `merge` and `cherry-pick`, with Mermaid's error messages. `@zombie-mermaid/svg-renderer` adds `layoutGitGraph` and `renderGitGraphSvg`: Mermaid's geometry, arrow routing and symbols for all three orientations. `pnpm run gitgraph:oracle` compares every branch line, arrow, commit symbol, label, tag and the drawing size with real mermaid.js and agrees on all gallery samples and a sweep of other graphs with mermaid 12.3.0 (12.2.0 scores the same). The ASCII output is this library's own design (Mermaid has none): the layout of `git log --graph`, one row per commit and one column per branch. Not read yet: the `neo`/`redux` looks and themes (see `docs/known-differences.md`).

- [#2956](https://github.com/dfadler/zombie-mermaid/pull/2956) [`e42a5a9`](https://github.com/dfadler/zombie-mermaid/commit/e42a5a9b8505ddde902111134d3d4101eeb3d9e3) Thanks [@dfadler](https://github.com/dfadler)! - User journeys. `journey` diagrams now parse and render to SVG and ASCII/Unicode text, under the upstream-types umbrella ([#2085](https://github.com/dfadler/zombie-mermaid/issues/2085), [#2810](https://github.com/dfadler/zombie-mermaid/issues/2810)). `DiagramType` gains `'journey'` and `detectDiagramType` routes a `journey` header to it (case-sensitively, as Mermaid's detector does). `@zombie-mermaid/mermaid-parser` adds `parseJourney` with the `Journey` and `Positioned*` types, a port of Mermaid's lexer and database: `title`, `section`, tasks written `Name: score: Actor, Actor`, `%%` and `#` comments, `;` and a task without a score as parse errors. `@zombie-mermaid/svg-renderer` adds `layoutJourney` and `renderJourneySvg`: Mermaid 12.3.0's geometry (task columns, section bars, score faces, actor dots and legend, the arrowed axis). The ASCII output is this library's own design (Mermaid has none): sections, tasks with a face, score and actors. Not read yet: `journey` config in `%%{init}%%` (see `docs/known-differences.md`).

- [#2950](https://github.com/dfadler/zombie-mermaid/pull/2950) [`321b62c`](https://github.com/dfadler/zombie-mermaid/commit/321b62c39a27c9abe45f21b45c36c8e7c115a7d4) Thanks [@dfadler](https://github.com/dfadler)! - Kanban boards. `kanban` diagrams now parse and render to SVG and ASCII/Unicode text, under the upstream-types umbrella ([#2085](https://github.com/dfadler/zombie-mermaid/issues/2085), [#2811](https://github.com/dfadler/zombie-mermaid/issues/2811)). `DiagramType` gains `'kanban'`, `detectDiagramType` routes a `kanban` header to it (case-sensitively, as Mermaid's detector does) and `kanban.sectionWidth` / `kanban.ticketBaseUrl` are read from front matter and `%%{init}%%`. `@zombie-mermaid/mermaid-parser` adds `parseKanban` with the `Kanban` and `Positioned*` types, a port of Mermaid 12.3.0's jison lexer, grammar and database: columns and cards by indentation, `id[text]`, `@{ ticket, assigned, priority, label, icon }` metadata in flow or block style, `::icon()` / `:::class` lines and Mermaid's errors ("Items without section detected", lowercase `shape`). `@zombie-mermaid/svg-renderer` adds `layoutKanban` and `renderKanbanSvg`: Mermaid's geometry (205px column pitch, 185px cards, 175px text, priority bars, ticket links), with line breaks found by summing Trebuchet MS advances and modelling Chrome's `break-spaces`, hyphen and CJK breaks. `pnpm run kanban:oracle` compares every column, card, priority bar and the drawing size with real mermaid.js and agrees on all gallery samples with mermaid 12.3.0. The ASCII output is this library's own design (Mermaid has none): stacked column blocks of boxed cards. Colours follow the theme (see `docs/known-differences.md`).

- [#2955](https://github.com/dfadler/zombie-mermaid/pull/2955) [`85ef8be`](https://github.com/dfadler/zombie-mermaid/commit/85ef8beac209acfdbd19baaee6b7fdf59751579b) Thanks [@dfadler](https://github.com/dfadler)! - Packet diagrams. `packet` and `packet-beta` diagrams now parse and render to SVG and ASCII/Unicode text, under the upstream-types umbrella ([#2085](https://github.com/dfadler/zombie-mermaid/issues/2085), [#2813](https://github.com/dfadler/zombie-mermaid/issues/2813)). The SVG matches `mermaid@12.3.0` element by element (bit ranges, `+N` counts, fields cut across rows, `title`, and the `rowHeight`, `bitWidth`, `bitsPerRow`, `paddingX`, `paddingY`, `showBits` and `bitOrder` config keys); the ASCII drawing is this library's own, since Mermaid has no text mode for packets. `DiagramType` gains `'packet'`.

- [#2947](https://github.com/dfadler/zombie-mermaid/pull/2947) [`7f6b099`](https://github.com/dfadler/zombie-mermaid/commit/7f6b0993ff66237a43655f8d5018c5b5762eff99) Thanks [@dfadler](https://github.com/dfadler)! - Radar charts. `radar-beta` diagrams now parse and render to SVG and ASCII/Unicode text, under the upstream-types umbrella ([#2085](https://github.com/dfadler/zombie-mermaid/issues/2085), [#2814](https://github.com/dfadler/zombie-mermaid/issues/2814)). `DiagramType` gains `'radar'` and `detectDiagramType` routes a `radar-beta` header to it (case-sensitively, as Mermaid's detector does). `@zombie-mermaid/mermaid-parser` adds `parseRadar` with the `Radar` and `PositionedRadar` types, a port of Mermaid's grammar and database: `axis` and `curve` lists with `["label"]`s, values written plain or as `axis: value` entries, the `showLegend`, `ticks`, `max`, `min` and `graticule` options, and Mermaid's errors (a missing entry for an axis, a newline inside an axis list, a keyword as an axis name). `@zombie-mermaid/svg-renderer` adds `layoutRadar` and `renderRadarSvg`: Mermaid's geometry (700 x 700 frame, circle and polygon graticules, bezier curves, the legend and the title). `pnpm run radar:oracle` compares the frame, rings, spokes, labels, curves, legend and title with real mermaid.js and agrees on every gallery sample and eight edge cases with mermaid 12.3.0, and the parser agrees with Mermaid's own on 87 sources. The ASCII output is this library's own design (Mermaid has none): a group of bars per axis on a ruler. Not read yet: `radar` config in `%%{init}%%` and the `radar` theme variables (see `docs/known-differences.md`).

- [#2951](https://github.com/dfadler/zombie-mermaid/pull/2951) [`85f5358`](https://github.com/dfadler/zombie-mermaid/commit/85f5358545b0b48839f5807bf3fc28d08a1f0b00) Thanks [@dfadler](https://github.com/dfadler)! - Add the requirement diagram: `requirementDiagram` is parsed, drawn to SVG and rendered to ASCII instead of being rejected with "Invalid mermaid header". The parser follows mermaid@12.3.0's grammar (six requirement kinds, elements, seven relationship types, `direction`, `classDef` / `class` / `style` / `:::`), including what it rejects (`text: a-b`, a name that starts with a keyword, a relationship to an undeclared name). The SVG sizes boxes and the drawing as Mermaid does (`pnpm run requirement:oracle` agrees on every gallery sample) and lays them out with ELK; the ASCII output is this library's own, as Mermaid has no text mode. New exports: `parseRequirementDiagram`, `requirementBodyRows` and the `Requirement*` types from the parser, `layoutRequirementDiagramSync`, `renderRequirementSvg` and `REQUIREMENT` from the SVG renderer. Output change for sources that began `requirementDiagram` (previously an error). Checked against mermaid@12.3.0.

- [#2954](https://github.com/dfadler/zombie-mermaid/pull/2954) [`401c162`](https://github.com/dfadler/zombie-mermaid/commit/401c1625f0b1bdebb9edec520fdce9469e224bee) Thanks [@dfadler](https://github.com/dfadler)! - Sankey diagrams. `sankey-beta` (and `sankey`) diagrams now parse and render to SVG and ASCII/Unicode text, under the upstream-types umbrella ([#2085](https://github.com/dfadler/zombie-mermaid/issues/2085), [#2816](https://github.com/dfadler/zombie-mermaid/issues/2816)). `DiagramType` gains `'sankey'`, `detectDiagramType` routes the header to it, and `%%{init: {"sankey": {...}}}%%` is read for `linkColor`, `nodeAlignment`, `showValues`, `prefix`, `suffix`, `labelStyle`, `width`, `height`, `nodeWidth`, `nodePadding` and `nodeColors` (`SankeyInitConfig`). `@zombie-mermaid/mermaid-parser` adds `parseSankey` with the `Sankey` and `Positioned*` types, a port of Mermaid's CSV grammar (quoted fields, printable-ASCII names, a cycle is "circular link"). `@zombie-mermaid/svg-renderer` adds `layoutSankey` and `renderSankeySvg`: d3-sankey's layout ported to TypeScript and Mermaid's drawing, which agree with mermaid 12.3.0 to 0.01px on the sample set. The ASCII output is this library's own design (Mermaid has none): each source with a bar per outgoing flow. Not done yet: a checked-in `sankey:oracle` script and Mermaid's HTML sanitising of node names (see `docs/known-differences.md`).

- [#2983](https://github.com/dfadler/zombie-mermaid/pull/2983) [`d5c3625`](https://github.com/dfadler/zombie-mermaid/commit/d5c362501a704a89249a3da26eb4da657fc90353) Thanks [@dfadler](https://github.com/dfadler)! - Read the `xyChart` block of `%%{init}%%` and front-matter `config:`: `chartOrientation`, `showTitle`, per-axis `showTitle` (SVG and ASCII), and `width`, `height` and per-axis `showLabel`, `showTick`, `showAxisLine` (SVG). Checked against mermaid@12.3.0; the other keys are listed in docs/known-differences.md.

### Patch Changes

- [#3016](https://github.com/dfadler/zombie-mermaid/pull/3016) [`c488abb`](https://github.com/dfadler/zombie-mermaid/commit/c488abbd4e228b0ec3fba06578b6836405faf3ba) Thanks [@dfadler](https://github.com/dfadler)! - `gitGraph` reads the `titleTopMargin` (default 25) and `diagramPadding` (default 8) config keys from `%%{init}%%` and front matter, moving the title and the viewBox as mermaid 12.3.0 does (numeric strings and negative numbers included). Part of [#2959](https://github.com/dfadler/zombie-mermaid/issues/2959).

- [#2999](https://github.com/dfadler/zombie-mermaid/pull/2999) [`e28a4ab`](https://github.com/dfadler/zombie-mermaid/commit/e28a4ab0477d230f4090ce7d6e1fdbf25679007e) Thanks [@dfadler](https://github.com/dfadler)! - Journey diagrams read `width`, `height`, `taskMargin`, `diagramMarginX`, `diagramMarginY`, `leftMargin` and `maxLabelWidth` from `%%{init}%%`, matching mermaid 12.3.0.

- [#3000](https://github.com/dfadler/zombie-mermaid/pull/3000) [`f89c807`](https://github.com/dfadler/zombie-mermaid/commit/f89c807f4ed05d985740039a12be7ac89aece6e4) Thanks [@dfadler](https://github.com/dfadler)! - Packet diagrams: sanitize the `title` the way mermaid 12.3.0 does (`&` shows as `&amp;`, kept tags show as text, scripts and unknown tags are dropped), and read numeric-string init values, truthy `showBits` and any non-`descending` `bitOrder` as mermaid does.

- [#3017](https://github.com/dfadler/zombie-mermaid/pull/3017) [`ebf92ba`](https://github.com/dfadler/zombie-mermaid/commit/ebf92ba78774acbbe897a1b9b3f844fbd268e301) Thanks [@dfadler](https://github.com/dfadler)! - Radar diagrams read `width`, `height`, the four margins, `axisScaleFactor`, `axisLabelFactor` and `curveTension` from `%%{init}%%` and front matter `config.radar`, and the `themeVariables.radar` sizes and opacities, matching mermaid 12.3.0.

- [#2945](https://github.com/dfadler/zombie-mermaid/pull/2945) [`e8e3670`](https://github.com/dfadler/zombie-mermaid/commit/e8e3670dac298876937f1df1440129bc65e9a7f8) Thanks [@dfadler](https://github.com/dfadler)! - Sequence diagrams: a `wrap:` / `nowrap:` prefix on a message or note now wraps (or keeps whole) that label and is no longer drawn, overriding `sequence.wrap`, as in mermaid 12.3.0. A block tab or divider label word wider than the frame is split mid-word with a trailing `-` in SVG and ASCII, as mermaid's `breakString` does.

- [#2995](https://github.com/dfadler/zombie-mermaid/pull/2995) [`8e59552`](https://github.com/dfadler/zombie-mermaid/commit/8e595527ed8bbfb9d1d6a3bfea95380a1e301511) Thanks [@dfadler](https://github.com/dfadler)! - State diagrams (SVG and ASCII): concurrent regions of unequal size now pack smallest first (ties in written order), and a bare state id inside a region declares that state instead of being dropped. In ASCII, the edges into and out of a composite with regions now attach to its frame instead of a member inside a region. Checked against mermaid@12.3.0.

- [#2948](https://github.com/dfadler/zombie-mermaid/pull/2948) [`00c9985`](https://github.com/dfadler/zombie-mermaid/commit/00c99856be807ef09dc2d8e1597c131b319e5543) Thanks [@dfadler](https://github.com/dfadler)! - State diagrams (SVG and ASCII): every `[*]` in a scope (the top level, a composite, or a concurrent region) now shares one start node and one end node, like mermaid's `root_start` / `root_end`, instead of one node per `[*]`. Three or more concurrent regions in SVG now lay out two across in written order, wrapping the third under the first. Checked against mermaid@12.3.0.
- Updated dependencies [[`5a698d9`](https://github.com/dfadler/zombie-mermaid/commit/5a698d91b9ffa3f2bbb1078a4e8533d896847a18), [`f492dba`](https://github.com/dfadler/zombie-mermaid/commit/f492dba9e381c987eb5a1d3cef4ed791c65e51c6), [`1fb07de`](https://github.com/dfadler/zombie-mermaid/commit/1fb07de5a3f40d41f969d187047d77f5e8878dcc), [`e7d7d2c`](https://github.com/dfadler/zombie-mermaid/commit/e7d7d2cccb5329adabe73dd3adae735f8ade01fd), [`c488abb`](https://github.com/dfadler/zombie-mermaid/commit/c488abbd4e228b0ec3fba06578b6836405faf3ba), [`e42a5a9`](https://github.com/dfadler/zombie-mermaid/commit/e42a5a9b8505ddde902111134d3d4101eeb3d9e3), [`e28a4ab`](https://github.com/dfadler/zombie-mermaid/commit/e28a4ab0477d230f4090ce7d6e1fdbf25679007e), [`321b62c`](https://github.com/dfadler/zombie-mermaid/commit/321b62c39a27c9abe45f21b45c36c8e7c115a7d4), [`85ef8be`](https://github.com/dfadler/zombie-mermaid/commit/85ef8beac209acfdbd19baaee6b7fdf59751579b), [`f89c807`](https://github.com/dfadler/zombie-mermaid/commit/f89c807f4ed05d985740039a12be7ac89aece6e4), [`7f6b099`](https://github.com/dfadler/zombie-mermaid/commit/7f6b0993ff66237a43655f8d5018c5b5762eff99), [`ebf92ba`](https://github.com/dfadler/zombie-mermaid/commit/ebf92ba78774acbbe897a1b9b3f844fbd268e301), [`85f5358`](https://github.com/dfadler/zombie-mermaid/commit/85f5358545b0b48839f5807bf3fc28d08a1f0b00), [`401c162`](https://github.com/dfadler/zombie-mermaid/commit/401c1625f0b1bdebb9edec520fdce9469e224bee), [`d5c3625`](https://github.com/dfadler/zombie-mermaid/commit/d5c362501a704a89249a3da26eb4da657fc90353)]:
  - @zombie-mermaid/core@5.16.0

## 5.15.1

### Patch Changes

- Updated dependencies [[`168bded`](https://github.com/dfadler/zombie-mermaid/commit/168bded9b0cac7127166ca7723e8d4f89f1fc599)]:
  - @zombie-mermaid/core@5.15.1

## 5.15.0

### Minor Changes

- [#2908](https://github.com/dfadler/zombie-mermaid/pull/2908) [`d596505`](https://github.com/dfadler/zombie-mermaid/commit/d59650524fb0e63f0049e173172f6d581d143d01) Thanks [@dfadler](https://github.com/dfadler)! - Read the `class` (`padding`, `hideEmptyMembersBox`) and `er` (`diagramPadding`, `entityPadding`, `minEntityWidth`) blocks of `%%{init}%%` and front-matter `config:`, as mermaid 12.3.0 does. The `state` block is reported as ignored (no key changes mermaid's output).

- [#2873](https://github.com/dfadler/zombie-mermaid/pull/2873) [`6fdbf16`](https://github.com/dfadler/zombie-mermaid/commit/6fdbf16284b19b7250f2adfd0f37a7a5179cdb39) Thanks [@dfadler](https://github.com/dfadler)! - Gantt charts. `gantt` diagrams now parse and render to SVG and ASCII/Unicode text ([#2835](https://github.com/dfadler/zombie-mermaid/issues/2835), under [#2085](https://github.com/dfadler/zombie-mermaid/issues/2085)). `DiagramType` gains `'gantt'` and `detectDiagramType` routes a `gantt` header to it (case-sensitively, as Mermaid's detector does). `@zombie-mermaid/mermaid-parser` adds `parseGantt` with the `GanttChart` and `Positioned*` types and the date helpers it is built on (`parseDayjs`, `formatDayjs`, `formatD3Time`, `timeTicks`): `dateFormat`, `axisFormat`, `tickInterval`, `excludes` / `includes`, `weekday` / `weekend`, `inclusiveEndDates`, `todayMarker`, `topAxis`, sections, the `active` / `done` / `crit` / `milestone` / `vert` tags, `after` / `until` references and durations, `click`, and the `gantt` keys of `%%{init}%%` and front matter that change what is drawn. The SVG uses Mermaid's geometry and d3 time axis, checked against mermaid 12.3.0 by the new `pnpm run gantt:oracle` (rows, bars, shaded days, ticks and labels match exactly), and the theme's colour variables. The ASCII output is this library's own design: a 60-column timeline with distinct glyphs per task state. Dates are UTC and the frame is a fixed 1200px wide; `topAxis` works here although mermaid 12.3.0 fails on that statement; see `docs/known-differences.md`.

- [#2872](https://github.com/dfadler/zombie-mermaid/pull/2872) [`bfed790`](https://github.com/dfadler/zombie-mermaid/commit/bfed79057d20e563635fc9a64cae5aba34d8172d) Thanks [@dfadler](https://github.com/dfadler)! - Mindmaps. `mindmap` diagrams now parse and render to SVG and ASCII/Unicode text ([#2840](https://github.com/dfadler/zombie-mermaid/issues/2840), under [#2085](https://github.com/dfadler/zombie-mermaid/issues/2085)). `DiagramType` gains `'mindmap'` and `detectDiagramType` routes a `mindmap` header to it. `@zombie-mermaid/mermaid-parser` adds `parseMindmap` with the `Mindmap`, `MindmapNode` and `Positioned*` types, a port of Mermaid's jison grammar (all seven shapes, `::icon()`, `:::class`, quoted and Markdown labels, Mermaid's indentation rules and its "only one root" error). The SVG renderer draws Mermaid 12.3.0's mindmap: its node shapes and sizes, its colour sections and edge widths, and its layout, a dependency-free port of the CoSE-Bilkent force layout Mermaid runs through cytoscape (bit-identical to it for a tree). `pnpm run mindmap:oracle` checks every sample against real mermaid (12.1.0, GitHub's version, 12.2.0 and 12.3.0 render mindmaps identically): structure exactly, shapes and layout from Mermaid's own measured node sizes. Colours follow the theme and label widths use this library's font, so positions drift from Mermaid's by the text-width difference; the ASCII output is an indented tree (Mermaid has none). See `docs/known-differences.md`.

- [#2876](https://github.com/dfadler/zombie-mermaid/pull/2876) [`4b32ef5`](https://github.com/dfadler/zombie-mermaid/commit/4b32ef5899910e064be2bc17e447532e52643ace) Thanks [@dfadler](https://github.com/dfadler)! - Timelines. `timeline` and `timeline TD` diagrams now parse and render to SVG and ASCII/Unicode text, under the upstream-types umbrella ([#2085](https://github.com/dfadler/zombie-mermaid/issues/2085), [#2845](https://github.com/dfadler/zombie-mermaid/issues/2845)). `DiagramType` gains `'timeline'` and `detectDiagramType` routes a `timeline` header to it (case-sensitively, as Mermaid's detector does). `@zombie-mermaid/mermaid-parser` adds `parseTimeline` with the `Timeline` and `Positioned*` types, a port of Mermaid's lexer and database: `title`, `section`, periods with `: event` parts and continuation lines, `%%` comments, a `#` comment even inside a period, and an event before any period as a parse error. `@zombie-mermaid/svg-renderer` adds `layoutTimeline` and `renderTimelineSvg`: Mermaid's geometry for both directions, with line breaks found by summing Trebuchet MS advances. `pnpm run timeline:oracle` compares every box, wrapped line, dashed line and the drawing size with real mermaid.js and agrees on all gallery samples with mermaid 12.3.0 (12.2.0 renders them identically). The ASCII output is this library's own design (Mermaid has none): a vertical spine of periods and events. Not read yet: `timeline` config in `%%{init}%%` and the `neo`/`redux` looks (see `docs/known-differences.md`).

### Patch Changes

- [#2904](https://github.com/dfadler/zombie-mermaid/pull/2904) [`0b4ae8e`](https://github.com/dfadler/zombie-mermaid/commit/0b4ae8ef95cbb555a58fbc17b19c8b3e87112793) Thanks [@dfadler](https://github.com/dfadler)! - Output change: architecture ASCII honours the edge side hints (`T`, `B`, `L`, `R`) as Mermaid 12.3.0 does: `server:B -- T:disk` puts Disk below Server, `cloud:T <-- B:web` puts Web above Cloud, and each edge leaves and enters by the face its port names, instead of laying the lowered edges out as a flowchart.

- [#2868](https://github.com/dfadler/zombie-mermaid/pull/2868) [`51d8994`](https://github.com/dfadler/zombie-mermaid/commit/51d8994a2293469f65d185880d284a03be52f491) Thanks [@dfadler](https://github.com/dfadler)! - Class diagrams accept the dotted lollipops `()..`, `..()` and `()..()`, which were a parse error: they draw the same circle as `()--` on a dashed stem, in SVG and ASCII, as Mermaid 12.3.0 does.

- [#2867](https://github.com/dfadler/zombie-mermaid/pull/2867) [`947dc5f`](https://github.com/dfadler/zombie-mermaid/commit/947dc5fad8b6898dd3441f12badb1e7c5ca27245) Thanks [@dfadler](https://github.com/dfadler)! - Output change: class diagram SVG edges round their bends as in Mermaid 12.3.0 (radius 5, drawn as `<path>` instead of `<polyline>`), and a plain `--` or `..` link now draws no arrowhead, in SVG and ASCII. `..` is now accepted, as a dashed link without a marker. The parser reports these as relationship types `link` and `dashed-link`.

- [#2877](https://github.com/dfadler/zombie-mermaid/pull/2877) [`b9286ca`](https://github.com/dfadler/zombie-mermaid/commit/b9286ca4acec7ade88b5552be379cc85faf0c961) Thanks [@dfadler](https://github.com/dfadler)! - ER relationship labels follow Mermaid 12.3.0's lexer: an unquoted label that has a word starting with `one`, `many`, `to` (or `only one`, `zero or more` and the other word-form cardinalities), a number, or a character such as `,` `(` `<` now throws a parse error, as Mermaid does. Quote the label (`: "one-to-one"`) to keep it. `opt-to-many`, `a-to-b` and `has owns` still parse.

- [#2863](https://github.com/dfadler/zombie-mermaid/pull/2863) [`2c77b71`](https://github.com/dfadler/zombie-mermaid/commit/2c77b71a240bfd6e83e8bb7b1f4d522d713ea599) Thanks [@dfadler](https://github.com/dfadler)! - Restore `Lifeline.destroyed` as a `@deprecated` field. The previous release dropped it from the public `Lifeline` type, so TypeScript code reading `lifeline.destroyed` stopped compiling. The layout sets it again for a destroyed participant (nothing renders from it any more); read `Actor.destroyedAt` instead.

- [#2759](https://github.com/dfadler/zombie-mermaid/pull/2759) [`89f48a2`](https://github.com/dfadler/zombie-mermaid/commit/89f48a22e7acd99dfcb6c14305a62a90f27b1020) Thanks [@dfadler](https://github.com/dfadler)! - Output change: sequence diagrams match Mermaid 12.3.0 for `actor` and `destroy`. An `actor` is drawn as a stick figure (head circle, torso, arms, two legs, 2px strokes) instead of a person-in-a-circle icon. A destroyed participant gets a footer box centred on its destroying message, with the lifeline ending at its top and no cross (SVG and ASCII); an arrow to or from it stops at the box edge.

- [#2702](https://github.com/dfadler/zombie-mermaid/pull/2702) [`469eb95`](https://github.com/dfadler/zombie-mermaid/commit/469eb95712ad2eb9f627f2b8388cf356e3e5d3e7) Thanks [@dfadler](https://github.com/dfadler)! - Sequence diagrams honour `%%{init: {"sequence": {"hideUnusedParticipants": true}}}%%` like mermaid 12.3.0: participants that no message, `activate` or note names are dropped ([#2589](https://github.com/dfadler/zombie-mermaid/issues/2589)).

- [#2761](https://github.com/dfadler/zombie-mermaid/pull/2761) [`ab3796c`](https://github.com/dfadler/zombie-mermaid/commit/ab3796c4528300addaf278df35cd1fb8b6dbd9d1) Thanks [@dfadler](https://github.com/dfadler)! - Sequence `%%{init}%%` now honours `wrap`, `noteAlign`, `messageAlign` and, in SVG, `actorMargin`, `width`, `height`, `boxMargin`, `noteMargin`, `diagramMarginX/Y`, `bottomMarginAdj`, `rightAngles` and `activationWidth`, as mermaid 12.3.0 does. Font-size keys and `messageMargin` stay ignored because mermaid 12.3.0 ignores them too.

- [#2900](https://github.com/dfadler/zombie-mermaid/pull/2900) [`8f3e729`](https://github.com/dfadler/zombie-mermaid/commit/8f3e7296d5146567bfb3b6997500195038810222) Thanks [@dfadler](https://github.com/dfadler)! - Output change: a state diagram `note left of X` now sits above X, as in Mermaid 12.3.0 (the link runs note to state), instead of hanging below it like a `note right of X`.

- [#2895](https://github.com/dfadler/zombie-mermaid/pull/2895) [`14c826d`](https://github.com/dfadler/zombie-mermaid/commit/14c826debef1ab01d77343a57be7e880e50f6bee) Thanks [@dfadler](https://github.com/dfadler)! - Timeline diagrams read `leftMargin`, `padding` and `disableMulticolor` from `%%{init}%%`, matching mermaid 12.3.0.

- [#2763](https://github.com/dfadler/zombie-mermaid/pull/2763) [`14ac54e`](https://github.com/dfadler/zombie-mermaid/commit/14ac54e233749c5bfd5a9909eb7b607f7044fba1) Thanks [@dfadler](https://github.com/dfadler)! - Output change: xychart unquoted category labels follow Mermaid 12.3.0. Words are joined (`New Users` renders `NewUsers`; quote the label to keep the space), and a label with a character Mermaid cannot lex (`/users`, `:`, `;`, an accent) or an empty item is now a parse error. Quoted labels are unchanged.

- [#2794](https://github.com/dfadler/zombie-mermaid/pull/2794) [`e1504ed`](https://github.com/dfadler/zombie-mermaid/commit/e1504edad87ea4a95e110abae82b9716579fe860) Thanks [@dfadler](https://github.com/dfadler)! - Unquoted xychart titles are accepted as in Mermaid 12.3.0: `title Week 1 sales`, `y-axis Y Z 0 --> 5` and a one-word `x-axis Foo [a, b]` title read letters, digits and spaces, and drop the spaces (`Week1sales`, `YZ`). Output change: these sources used to be rejected (title) or ignored (axis titles).
- Updated dependencies [[`60d6fbb`](https://github.com/dfadler/zombie-mermaid/commit/60d6fbb12071720d400a770bac12a903b64cf0b5), [`d596505`](https://github.com/dfadler/zombie-mermaid/commit/d59650524fb0e63f0049e173172f6d581d143d01), [`23f680d`](https://github.com/dfadler/zombie-mermaid/commit/23f680d5cc57a4661021229f46ec7e00b9caf7d0), [`a08c1ac`](https://github.com/dfadler/zombie-mermaid/commit/a08c1ac88b3fea1b9d06bd6849a7543dd8862142), [`6fdbf16`](https://github.com/dfadler/zombie-mermaid/commit/6fdbf16284b19b7250f2adfd0f37a7a5179cdb39), [`bfed790`](https://github.com/dfadler/zombie-mermaid/commit/bfed79057d20e563635fc9a64cae5aba34d8172d), [`de9196a`](https://github.com/dfadler/zombie-mermaid/commit/de9196a64ba520295f6185bd0457c2a322c71de1), [`469eb95`](https://github.com/dfadler/zombie-mermaid/commit/469eb95712ad2eb9f627f2b8388cf356e3e5d3e7), [`ab3796c`](https://github.com/dfadler/zombie-mermaid/commit/ab3796c4528300addaf278df35cd1fb8b6dbd9d1), [`e4140ee`](https://github.com/dfadler/zombie-mermaid/commit/e4140ee6cca35c408581051be81532c2501a6c7f), [`4b32ef5`](https://github.com/dfadler/zombie-mermaid/commit/4b32ef5899910e064be2bc17e447532e52643ace), [`14c826d`](https://github.com/dfadler/zombie-mermaid/commit/14c826debef1ab01d77343a57be7e880e50f6bee)]:
  - @zombie-mermaid/core@5.15.0

## 5.14.4

### Patch Changes

- [#2626](https://github.com/dfadler/zombie-mermaid/pull/2626) [`bd2e21a`](https://github.com/dfadler/zombie-mermaid/commit/bd2e21a703aa70ba4138a6cfb88588d51fab6b1f) Thanks [@dfadler](https://github.com/dfadler)! - Output change: `architecture-beta` SVG now lays services out on Mermaid's grid instead of through ELK, so a service named by a `B`/`T`/`L`/`R` port sits exactly one cell beyond its neighbour (a replica under a junction no longer slides into the next column) and every link on the grid is one straight run. Groups are drawn as Mermaid draws them: a dashed unfilled box with the icon tile in the top-left corner and the title beside it, no header band, with Mermaid's padding. Architecture diagrams no longer need `elkjs`.

- [#2655](https://github.com/dfadler/zombie-mermaid/pull/2655) [`1f2cdeb`](https://github.com/dfadler/zombie-mermaid/commit/1f2cdeb0900be425ef5b31b6c39efd5fbb1540c8) Thanks [@dfadler](https://github.com/dfadler)! - Output change: `architecture-beta` SVG now draws edges 3px wide as Mermaid does, wraps a service label longer than 1.5 tiles onto further lines instead of overflowing, widens a group around a label that cannot wrap, takes the group border colour from the theme (`--_node-stroke`) so it follows dark mode, and ignores `curve` as Mermaid does. `MermaidSubgraph` and `PositionedGroup` gain `architecture?: boolean` (an architecture group's `icon` is now absent rather than `''`), and `MermaidEdge.acrossFlow` is marked `@deprecated`. The ELK-error message and the docs no longer list architecture among the diagrams that need `elkjs`.

- [#2675](https://github.com/dfadler/zombie-mermaid/pull/2675) [`615937d`](https://github.com/dfadler/zombie-mermaid/commit/615937d2218e1ea13f6283564c70c5e2bd8990c1) Thanks [@dfadler](https://github.com/dfadler)! - Output change: SVG state diagrams draw mermaid@12.3.0's barbed `stateDiagram-barbEnd-margin` arrowheads (the edge stops 5.5px short of the box so the tip sits 3.5px clear of it) and state boxes with a 5px corner radius instead of 6. `MermaidGraph` and `PositionedGraph` gain an optional `stateDiagram` flag. Drop shadows are not matched (visual effect, out of scope per [#2617](https://github.com/dfadler/zombie-mermaid/issues/2617)).

- [#2653](https://github.com/dfadler/zombie-mermaid/pull/2653) [`a8a524e`](https://github.com/dfadler/zombie-mermaid/commit/a8a524e15ed347eb551a302c8c0e5daf2c9527f3) Thanks [@dfadler](https://github.com/dfadler)! - Output change: flowchart and state SVG edges are now `<path>` elements with rounded orthogonal corners (radius 5·√2 px, as mermaid 12.3.0 draws them) instead of `<polyline>`; an explicit `curve` other than `linear` is unchanged. A flowchart subgraph is drawn as mermaid 12.3.0 draws it: a centred regular-weight title along the top edge with no header band (state composites keep the band).
- Updated dependencies [[`bd2e21a`](https://github.com/dfadler/zombie-mermaid/commit/bd2e21a703aa70ba4138a6cfb88588d51fab6b1f), [`1f2cdeb`](https://github.com/dfadler/zombie-mermaid/commit/1f2cdeb0900be425ef5b31b6c39efd5fbb1540c8), [`615937d`](https://github.com/dfadler/zombie-mermaid/commit/615937d2218e1ea13f6283564c70c5e2bd8990c1), [`3a3c7ac`](https://github.com/dfadler/zombie-mermaid/commit/3a3c7ac0f82cd0955e2d6b736b197897da18ade9), [`a8a524e`](https://github.com/dfadler/zombie-mermaid/commit/a8a524e15ed347eb551a302c8c0e5daf2c9527f3), [`bcbe70c`](https://github.com/dfadler/zombie-mermaid/commit/bcbe70ce628cd1034b14623da6460744815e567b)]:
  - @zombie-mermaid/core@5.14.4

## 5.14.3

### Patch Changes

- [#2573](https://github.com/dfadler/zombie-mermaid/pull/2573) [`427597e`](https://github.com/dfadler/zombie-mermaid/commit/427597e23b42b10d8830c7fa52cded72c825ab3a) Thanks [@dfadler](https://github.com/dfadler)! - Architecture SVG: a `junction` is now a join with no gray disc and no gap in the edge, and a group's icon (`group api(server)[API]`) is drawn in its header, as in mermaid 12.2.0 and 12.3.0 ([#2563](https://github.com/dfadler/zombie-mermaid/issues/2563), [#2564](https://github.com/dfadler/zombie-mermaid/issues/2564)). ASCII output is unchanged.

- [#2581](https://github.com/dfadler/zombie-mermaid/pull/2581) [`47ea03c`](https://github.com/dfadler/zombie-mermaid/commit/47ea03c0b092eaac588810931aee417942f74917) Thanks [@dfadler](https://github.com/dfadler)! - Flowchart SVG: `@{ shape: }` now draws `cloud`, `h-cyl`, `tag-rect`, `sm-circ` and `fork`/`join` as Mermaid 12.3.0 does: a cloud outline, a horizontal cylinder, a dog-eared rectangle, a small unlabelled circle, and an unlabelled bar across the flow ([#2552](https://github.com/dfadler/zombie-mermaid/issues/2552)).

- [#2600](https://github.com/dfadler/zombie-mermaid/pull/2600) [`c387226`](https://github.com/dfadler/zombie-mermaid/commit/c38722658c4347f4ea56e8d5694373c6bd0f28ea) Thanks [@dfadler](https://github.com/dfadler)! - Sequence diagrams now honour `%%{init: {"sequence": {"mirrorActors": false}}}%%` (no participant row under the lifelines) and `showSequenceNumbers: true` (numbers messages like `autonumber`), as mermaid does. The other sequence init options and `link`/`links` are still ignored and are listed in docs/known-differences.md ([#2589](https://github.com/dfadler/zombie-mermaid/issues/2589)).
- Updated dependencies [[`427597e`](https://github.com/dfadler/zombie-mermaid/commit/427597e23b42b10d8830c7fa52cded72c825ab3a), [`47ea03c`](https://github.com/dfadler/zombie-mermaid/commit/47ea03c0b092eaac588810931aee417942f74917), [`c75bab5`](https://github.com/dfadler/zombie-mermaid/commit/c75bab509c1d384cf0ee045e26ad5bcc9137a9df), [`8757f5d`](https://github.com/dfadler/zombie-mermaid/commit/8757f5d24cace494346cb15b40f3047114f1d2d1), [`c387226`](https://github.com/dfadler/zombie-mermaid/commit/c38722658c4347f4ea56e8d5694373c6bd0f28ea)]:
  - @zombie-mermaid/core@5.14.3

## 5.14.2

### Patch Changes

- [#2520](https://github.com/dfadler/zombie-mermaid/pull/2520) [`3671791`](https://github.com/dfadler/zombie-mermaid/commit/3671791ca95b26bc509888baa900daf1f94a7309) Thanks [@dfadler](https://github.com/dfadler)! - SVG architecture diagrams now draw each service as Mermaid does: an 80px blue icon tile with a white glyph for the built-in `database`, `disk`, `server`, `cloud`, `internet` and `blank` icons, a `?` tile for an icon name Mermaid does not know, and a dashed empty box for a service with no icon, with the label under the tile. Custom icon packs such as `logos:aws` still show the `?` tile. ASCII output is unchanged ([#2518](https://github.com/dfadler/zombie-mermaid/issues/2518)).

- [#2511](https://github.com/dfadler/zombie-mermaid/pull/2511) [`bb958a3`](https://github.com/dfadler/zombie-mermaid/commit/bb958a3ed81de0abefd4e3fcc8b1e64bd9af27d8) Thanks [@dfadler](https://github.com/dfadler)! - SVG architecture diagrams now keep services that are not in a group where their ports put them, as Mermaid does: `a:R -- L:b` neighbours share a row, and `a:B -- T:b` puts `b` straight under `a`. Previously the layered layout staggered side-linked services and laid top/bottom links out along the flow. Against mermaid 12.2.0, the Services And Edge Sides sample goes from 81% to 100% vertical and horizontal placement agreement. Services inside groups are unchanged ([#2473](https://github.com/dfadler/zombie-mermaid/issues/2473)).

- [#2522](https://github.com/dfadler/zombie-mermaid/pull/2522) [`df677f5`](https://github.com/dfadler/zombie-mermaid/commit/df677f5e0a63f4885562ca7dad8b5b743881e2ea) Thanks [@dfadler](https://github.com/dfadler)! - SVG xychart bars now follow mermaid 12.2.0's band formula, so their width and gap match mermaid with few and many categories instead of a fixed 40 px cap; `pnpm run xychart:oracle` scores bar width too.
- Updated dependencies [[`3671791`](https://github.com/dfadler/zombie-mermaid/commit/3671791ca95b26bc509888baa900daf1f94a7309), [`bb958a3`](https://github.com/dfadler/zombie-mermaid/commit/bb958a3ed81de0abefd4e3fcc8b1e64bd9af27d8), [`df677f5`](https://github.com/dfadler/zombie-mermaid/commit/df677f5e0a63f4885562ca7dad8b5b743881e2ea)]:
  - @zombie-mermaid/core@5.14.2

## 5.14.1

### Patch Changes

- [#2495](https://github.com/dfadler/zombie-mermaid/pull/2495) [`bad44f4`](https://github.com/dfadler/zombie-mermaid/commit/bad44f4e106be390a78a91080c540f289b960d15) Thanks [@dfadler](https://github.com/dfadler)! - Sequence SVG: blocks, notes, dividers and nested blocks are fitted to their labels. Gaps between actors widen for notes, block header tabs and divider labels; blocks grow to hold their notes and nested blocks; nested headers stack; multi-line notes are as tall as their text ([#2452](https://github.com/dfadler/zombie-mermaid/issues/2452)).
- Updated dependencies []:
  - @zombie-mermaid/core@5.14.1

## 5.14.0

### Minor Changes

- [#2463](https://github.com/dfadler/zombie-mermaid/pull/2463) [`91bc6cf`](https://github.com/dfadler/zombie-mermaid/commit/91bc6cf917e65fd9b38e89c0ad3a01ceccbd4d51) Thanks [@dfadler](https://github.com/dfadler)! - `quadrantChart` now reads its `%%{init}%%` config and theme variables ([#2438](https://github.com/dfadler/zombie-mermaid/issues/2438)). The `quadrantChart` block (`chartWidth`, `chartHeight`, `titleFontSize`, the paddings and label font sizes, `pointRadius`, `xAxisPosition`, `yAxisPosition`, the border stroke widths) sizes and lays out the SVG as in Mermaid 12.2.0; a bad or negative number or an unknown position is ignored. The `quadrant*Fill`, `quadrant*TextFill`, `quadrantPoint*`, axis-text, title and border stroke variables colour the SVG under any theme when `honorThemeVariables` is set. ASCII output is unchanged. `InitConfig` gains `quadrant`, `ThemeVariables` gains `quadrant`, and `QuadrantChart` gains `config` and `themeColors`. The demo pages for the type are not part of this change.

### Patch Changes

- Updated dependencies [[`91bc6cf`](https://github.com/dfadler/zombie-mermaid/commit/91bc6cf917e65fd9b38e89c0ad3a01ceccbd4d51)]:
  - @zombie-mermaid/core@5.14.0

## 5.13.0

### Minor Changes

- [#2436](https://github.com/dfadler/zombie-mermaid/pull/2436) [`5eaccb9`](https://github.com/dfadler/zombie-mermaid/commit/5eaccb94bc869e7ec6715bc50f805b5d0dac6862) Thanks [@dfadler](https://github.com/dfadler)! - Quadrant charts. `quadrantChart` diagrams now parse and render to SVG and ASCII/Unicode text, the first type added under the upstream-types umbrella ([#2085](https://github.com/dfadler/zombie-mermaid/issues/2085)). `DiagramType` gains `'quadrant'` and `detectDiagramType` routes a `quadrantChart` header to it (case-sensitively, as Mermaid's detector does). `@zombie-mermaid/mermaid-parser` adds `parseQuadrantChart` with the `QuadrantChart` and `Positioned*` types: `title`, one- or two-sided `x-axis` / `y-axis`, `quadrant-1` to `quadrant-4`, `label: [x, y]` points (coordinates `0`, `1` or `0.<digits>`, as in Mermaid's grammar), `classDef` and `:::class`, the four point styles with Mermaid's validation messages, and `accTitle` / `accDescr`. The SVG uses Mermaid's 500 x 500 geometry, checked against mermaid 12.2.0, and the theme's colour variables; points without a colour are drawn in the foreground colour because Mermaid 12.2.0's default theme emits an invalid `hsl(240, 100%, NaN%)` fill there. The ASCII output is this library's own design (Mermaid has none): a four-cell grid with numbered point markers and a legend. Not read yet: `quadrantChart` config in `%%{init}%%` and the quadrant theme variables; there is no layout oracle for this type yet, so support is partial in that respect (see `docs/known-differences.md`).

### Patch Changes

- Updated dependencies [[`5eaccb9`](https://github.com/dfadler/zombie-mermaid/commit/5eaccb94bc869e7ec6715bc50f805b5d0dac6862)]:
  - @zombie-mermaid/core@5.13.0

## 5.12.0

### Patch Changes

- [#2420](https://github.com/dfadler/zombie-mermaid/pull/2420) [`e400a43`](https://github.com/dfadler/zombie-mermaid/commit/e400a436831e2ce3362b6513d21228a3e7949b8d) Thanks [@dfadler](https://github.com/dfadler)! - Trim trailing whitespace with `trimEnd()` instead of a `/\s+$/` regex when `fixSequenceActivations` appends `deactivate` lines, so a diagram ending in a very long run of whitespace no longer takes quadratic time (closes the last open CodeQL polynomial-ReDoS alert).
- Updated dependencies []:
  - @zombie-mermaid/core@5.12.0

## 5.11.3

### Patch Changes

- Updated dependencies [[`5ca6d42`](https://github.com/dfadler/zombie-mermaid/commit/5ca6d42abc5fbeb90bd42d19cdf025798b53f40f)]:
  - @zombie-mermaid/core@5.11.3

## 5.11.2

### Patch Changes

- Updated dependencies []:
  - @zombie-mermaid/core@5.11.2

## 5.11.1

### Patch Changes

- Updated dependencies []:
  - @zombie-mermaid/core@5.11.1

## 5.11.0

### Patch Changes

- Updated dependencies []:
  - @zombie-mermaid/core@5.11.0

## 5.10.2

### Patch Changes

- Updated dependencies []:
  - @zombie-mermaid/core@5.10.2

## 5.10.1

### Patch Changes

- Updated dependencies []:
  - @zombie-mermaid/core@5.10.1

## 5.10.0

### Patch Changes

- Updated dependencies []:
  - @zombie-mermaid/core@5.10.0

## 5.9.1

### Patch Changes

- Updated dependencies []:
  - @zombie-mermaid/core@5.9.1

## 5.9.0

### Patch Changes

- [#2290](https://github.com/dfadler/zombie-mermaid/pull/2290) [`d4a608d`](https://github.com/dfadler/zombie-mermaid/commit/d4a608d0587d9336e4de1efe70173821ca193e23) Thanks [@dfadler](https://github.com/dfadler)! - Class diagrams: `class Id["Label"]` now shows the label in the box (relationships still use `Id`), and the `*` / `$` classifier after a method's `)` styles the member instead of leaking into its text.

- [#2292](https://github.com/dfadler/zombie-mermaid/pull/2292) [`0bcc115`](https://github.com/dfadler/zombie-mermaid/commit/0bcc115dd5a943627f795a111442ae08d3c62af1) Thanks [@dfadler](https://github.com/dfadler)! - Draw an ER self-relationship (`A ||--o{ A : label`) as a loop left of the entity with its markers and label clear of the box, in SVG and ASCII ([#2284](https://github.com/dfadler/zombie-mermaid/issues/2284)).
- Updated dependencies [[`382449d`](https://github.com/dfadler/zombie-mermaid/commit/382449d62597fbfcf99640d0d066d6833f2897f3)]:
  - @zombie-mermaid/core@5.9.0

## 5.8.4

### Patch Changes

- Updated dependencies []:
  - @zombie-mermaid/core@5.8.4

## 5.8.3

### Patch Changes

- Updated dependencies []:
  - @zombie-mermaid/core@5.8.3

## 5.8.2

### Patch Changes

- [#2241](https://github.com/dfadler/zombie-mermaid/pull/2241) [`eae88b9`](https://github.com/dfadler/zombie-mermaid/commit/eae88b98a22dd9c710540970d1447d51602b2cc9) Thanks [@dfadler](https://github.com/dfadler)! - Sequence diagrams: `rect <color>` is now a background highlight, as in Mermaid. The SVG paints the block region with the colour and draws no frame or tab; a text that isn't a recognised colour is ignored. Previously the colour was treated as a block label, so the SVG and ASCII output printed `rect [rgb(255,0,0)]` and applied no colour. ([#2239](https://github.com/dfadler/zombie-mermaid/issues/2239))

- [#2244](https://github.com/dfadler/zombie-mermaid/pull/2244) [`629429c`](https://github.com/dfadler/zombie-mermaid/commit/629429ccf35213bf58df4826a9da7b8aa26414ec) Thanks [@dfadler](https://github.com/dfadler)! - Ship each package's type declarations once instead of twice. The rolled-up declaration now lives in `dist/shared/`, and `dist/*.d.ts` and `dist/*.d.cts` are one-line re-exports of it, so install size drops by about 62 KB packed. The `exports` map and the types your editor sees are unchanged, and `node16`, `nodenext` and `bundler` consumers still resolve them with `skipLibCheck` off. ([#2196](https://github.com/dfadler/zombie-mermaid/issues/2196))
- Updated dependencies [[`629429c`](https://github.com/dfadler/zombie-mermaid/commit/629429ccf35213bf58df4826a9da7b8aa26414ec), [`35adab7`](https://github.com/dfadler/zombie-mermaid/commit/35adab7b60034b639db9f207a1f7139b026a1b7c)]:
  - @zombie-mermaid/core@5.8.2

## 5.8.1

### Patch Changes

- [#2227](https://github.com/dfadler/zombie-mermaid/pull/2227) [`611736e`](https://github.com/dfadler/zombie-mermaid/commit/611736e43dc3371525f7d0a6573e74495f5b30d2) Thanks [@dfadler](https://github.com/dfadler)! - Add npm keywords and a "maintained continuation of beautiful-mermaid" line to each published sub-package's description so they are findable on npm.
- Updated dependencies [[`611736e`](https://github.com/dfadler/zombie-mermaid/commit/611736e43dc3371525f7d0a6573e74495f5b30d2)]:
  - @zombie-mermaid/core@5.8.1

## 5.8.0

### Minor Changes

- [#2172](https://github.com/dfadler/zombie-mermaid/pull/2172) [`423ce40`](https://github.com/dfadler/zombie-mermaid/commit/423ce401a2f9ffaad3ecfdb3241e0615d2c9bc1c) Thanks [@dfadler](https://github.com/dfadler)! - New opt-in render option `honorThemeVariables` (`RenderOptions` and `AsciiRenderOptions`, default `false`) that applies a small subset of a diagram's own `%%{init: {"themeVariables": {...}}}%%`: `primaryColor` (node fill, `surface`), `primaryBorderColor` (`border`) and `primaryTextColor` (`fg`) under `theme: "base"`, `lineColor` (`line`; flowchart under any theme, state diagram under `base`), and `pie1`..`pie12` (pie slices and legend, any theme). A colour you pass yourself always wins over the diagram's, invalid or unsafe values are ignored rather than thrown, and every other `themeVariables` key is reported in `InitConfig.ignored` as `themeVariables.<name>` instead of vanishing silently. Mermaid's derived colours (secondary/tertiary, the `base` border gradient, the other pie slices) are not computed. ASCII maps `lineColor`, `primaryBorderColor`, `primaryTextColor` and the pie colours, hex values only; `primaryColor` has no ASCII meaning. Checked against mermaid 12.1.0 and 12.2.0. With the option off, output is byte-identical (checked by hashing every gallery sample and ASCII testdata input, SVG and ASCII, before and after). New exports: `applyThemeVariables()` and the `ThemeVariables` type in `@zombie-mermaid/core`, `PieChart.sliceColors` in `@zombie-mermaid/mermaid-parser`. Closes [#2108](https://github.com/dfadler/zombie-mermaid/issues/2108).

  Level: minor. Per [the versioning policy](https://github.com/dfadler/zombie-mermaid/blob/main/docs/decisions/versioning-and-deprecation-policy-1568.md) section 1, a new opt-in option is a minor change; nothing existing changes behaviour.

### Patch Changes

- [#2153](https://github.com/dfadler/zombie-mermaid/pull/2153) [`2ec3f0b`](https://github.com/dfadler/zombie-mermaid/commit/2ec3f0b91990ca6fb4d8fcf6565889bd5683f9ce) Thanks [@dfadler](https://github.com/dfadler)! - Class diagrams now honour `direction TB|TD|LR|RL|BT`, which the parser accepted and ignored (every class diagram was laid out top-down). SVG: all four directions, as mermaid.js lays them out (12.1.0 and 12.2.0 agree): `LR` puts each level in a column, `RL` mirrors it, `BT` flips the stack; markers, cardinalities, namespace frames, notes and lollipop names follow the new axis. ASCII: `BT` is drawn (the top-down drawing flipped, boxes kept upright, a namespace title kept on the top border, a note one rank below its class); `LR` and `RL` stay top-down, because the ASCII class layout is built from stacked level rows end to end, and this is documented in `docs/diagrams.md` and `docs/known-differences.md`. `ClassDiagram` gains an optional `direction` field. `RenderOptions.direction` still does not apply to class diagrams. Output change: SVG for class diagrams that declare `direction LR`, `RL` or `BT`, and ASCII for those that declare `BT`; every other diagram, and class diagrams with no direction line or `TB`/`TD`, are byte-identical (checked by hashing every gallery sample and ASCII testdata input, SVG and both ASCII charsets, before and after). Layout oracle for class samples unchanged, and the three new direction samples score 100% against mermaid 12.1.0. Refs [#2116](https://github.com/dfadler/zombie-mermaid/issues/2116); ASCII `LR`/`RL` are tracked in [#2158](https://github.com/dfadler/zombie-mermaid/issues/2158).

  Level: patch. Per [the versioning policy](https://github.com/dfadler/zombie-mermaid/blob/main/docs/decisions/versioning-and-deprecation-policy-1568.md) section 1, layout and glyph changes are not documented output contracts, no option semantics change (the render-time `direction` option is deliberately left ignored for class diagrams) and the new type field is optional; it fixes a parity gap, like [#2135](https://github.com/dfadler/zombie-mermaid/issues/2135).

- [#2205](https://github.com/dfadler/zombie-mermaid/pull/2205) [`9d4c816`](https://github.com/dfadler/zombie-mermaid/commit/9d4c8165af383219b4ff76493f3b47193b986e53) Thanks [@dfadler](https://github.com/dfadler)! - Package ESM output (`dist/index.js`) is now minified: tabs, newlines and comments are removed, and `@zombie-mermaid/mcp` gets identifier mangling too. About 20.7 KB less gzip across the five packages. Behavior and exports are unchanged; stack traces from the ESM build are harder to read, and the `/* @__PURE__ */` annotations are no longer in the shipped ESM (a one-export consumer bundle was the same size). Refs [#2198](https://github.com/dfadler/zombie-mermaid/issues/2198).

- [#2200](https://github.com/dfadler/zombie-mermaid/pull/2200) [`2ef78c5`](https://github.com/dfadler/zombie-mermaid/commit/2ef78c5d4fd07e3aa486929a5037a1bbf77b0cfb) Thanks [@dfadler](https://github.com/dfadler)! - The published tarballs no longer contain `*.map` files, and the built `.js`/`.cjs` no longer end with a `//# sourceMappingURL=` comment (so a bundler does not warn about a missing map). The maps had no `sourcesContent` and pointed at `../src/*.ts` files that are not in the tarball, so no debugger could use them; they were 46% of the unpacked bytes (1,261,680 of 2,761,290 B across the six packages), and the packed size across the six drops from 751,731 B to 464,791 B. Runtime JS (apart from that comment), types, SVG and ASCII output are unchanged. Refs [#2195](https://github.com/dfadler/zombie-mermaid/issues/2195).

  Level: patch. Per [the versioning policy](https://github.com/dfadler/zombie-mermaid/blob/main/docs/decisions/versioning-and-deprecation-policy-1568.md) section 1, source maps are tarball contents nobody can import through `exports`, so removing them is not breaking; no API, option or output changes.

- Updated dependencies [[`9d4c816`](https://github.com/dfadler/zombie-mermaid/commit/9d4c8165af383219b4ff76493f3b47193b986e53), [`2ef78c5`](https://github.com/dfadler/zombie-mermaid/commit/2ef78c5d4fd07e3aa486929a5037a1bbf77b0cfb), [`423ce40`](https://github.com/dfadler/zombie-mermaid/commit/423ce401a2f9ffaad3ecfdb3241e0615d2c9bc1c)]:
  - @zombie-mermaid/core@5.8.0

## 5.7.1

### Patch Changes

- [#2145](https://github.com/dfadler/zombie-mermaid/pull/2145) [`f5e5454`](https://github.com/dfadler/zombie-mermaid/commit/f5e5454136070993bb1552dec3616c2750a6f15f) Thanks [@dfadler](https://github.com/dfadler)! - Class diagrams (SVG): `A ()-- B` and `B --() A` now draw the interface the way mermaid.js does (12.1.0 and 12.2.0 agree): the name sits above or below its host with a small circle and a stem between them, instead of a class box with a circle marker on it. A class used only as an interface end gets no box; one with members, an annotation, another relationship, a note or a namespace keeps it. `()--()` is unchanged. Output change: SVG for any diagram with a one-ended lollipop moves; no other diagram changes. `PositionedClassRelationship` gains an optional `interfaceLabel` (the name's box) for these lines. Closes [#2135](https://github.com/dfadler/zombie-mermaid/issues/2135).

  Level: patch. Per [the versioning policy](https://github.com/dfadler/zombie-mermaid/blob/main/docs/decisions/versioning-and-deprecation-policy-1568.md) section 1, SVG layout and glyph changes are not output contracts (the accessibility guarantees, theme keys and documented options are unchanged), and this one brings the output in line with mermaid.js; the new type field is optional.

- Updated dependencies [[`b55b7fa`](https://github.com/dfadler/zombie-mermaid/commit/b55b7fae2b576173e6b438094d21238119947ace)]:
  - @zombie-mermaid/core@5.7.1

## 5.7.0

### Minor Changes

- [#2126](https://github.com/dfadler/zombie-mermaid/pull/2126) [`b33cbc4`](https://github.com/dfadler/zombie-mermaid/commit/b33cbc41334219850ffea7d5a9b04702426c8903) Thanks [@dfadler](https://github.com/dfadler)! - Class diagrams: the parser now accepts syntax mermaid.js accepts and it used to reject with an error: the `classDiagram-v2` header (an alias of `classDiagram`), `<|--|>` / `<|..|>` / `<-->` / `<..>` / `*--*` / `o--o` (the marker is drawn at both ends, in SVG and ASCII), lollipop interfaces `()--`, `--()` and `()--()` (a hollow circle at the end of the line: `○`, or `O` with `useAscii`), and backtick-quoted class names such as `` class `Animal Class!` `` (the backticks are not drawn). Nothing that parsed before is rejected, and no existing input renders differently except the output change below; the arrow regex is built from one table, so the error for a malformed relationship now lists the longer arrow set. `ClassRelationship.markerAt` gains `'both'` and `RelationshipType` gains `'lollipop'`. Parity checked against mermaid 12.1.0 (the pin) and 12.2.0.

  Output change: in ASCII, a directional arrowhead at the `from` end of a relationship (`A <-- B`, `A <.. B`) now points into the `from` box (`▲` under it) instead of away from it (`▼`). Fixes [#2117](https://github.com/dfadler/zombie-mermaid/issues/2117).

### Patch Changes

- Updated dependencies [[`b33cbc4`](https://github.com/dfadler/zombie-mermaid/commit/b33cbc41334219850ffea7d5a9b04702426c8903)]:
  - @zombie-mermaid/core@5.7.0

## 5.6.1

### Patch Changes

- Updated dependencies []:
  - @zombie-mermaid/core@5.6.1

## 5.6.0

### Patch Changes

- Updated dependencies []:
  - @zombie-mermaid/core@5.6.0

## 5.5.0

### Patch Changes

- Updated dependencies []:
  - @zombie-mermaid/core@5.5.0

## 5.4.0

### Minor Changes

- [#2055](https://github.com/dfadler/zombie-mermaid/pull/2055) [`adf9f32`](https://github.com/dfadler/zombie-mermaid/commit/adf9f32494a78701c37894dfcb6c4a96344b7447) Thanks [@dfadler](https://github.com/dfadler)! - Sequence: `participant X@{ "type": "database" }` and `actor X@{ ... }` (Mermaid 12 participant config) now parse instead of failing with a misleading `unclosed "par" block` error. The type is kept on `Actor.participantType`; the icon is not drawn yet, so both renderers draw the plain participant. A malformed `@{ ... }` reports a precise parse error.

### Patch Changes

- [#2013](https://github.com/dfadler/zombie-mermaid/pull/2013) [`c4c8d4f`](https://github.com/dfadler/zombie-mermaid/commit/c4c8d4fd0440e41eba62f43bc26f887d6160eba8) Thanks [@dfadler](https://github.com/dfadler)! - Republish with `dist/` included. 5.1.0 and 5.2.0 of every package shipped without build output because the release job (split from the test job in [#1596](https://github.com/dfadler/zombie-mermaid/issues/1596)) never ran the build before `changeset publish`; imports of `zombie-mermaid` and the `@zombie-mermaid/*` packages failed to resolve. The release job now builds first and fails before publishing if any tarball lacks its entry files. Closes [#1991](https://github.com/dfadler/zombie-mermaid/issues/1991).
- Updated dependencies [[`d1b2d9a`](https://github.com/dfadler/zombie-mermaid/commit/d1b2d9a524e9e46fa1b4252cdb2952f48166742d), [`c4c8d4f`](https://github.com/dfadler/zombie-mermaid/commit/c4c8d4fd0440e41eba62f43bc26f887d6160eba8), [`38e2b3c`](https://github.com/dfadler/zombie-mermaid/commit/38e2b3c00efe238bb9afe8683f6758a6f23a0996)]:
  - @zombie-mermaid/core@5.4.0

## 5.3.0

### Minor Changes

- [#2005](https://github.com/dfadler/zombie-mermaid/pull/2005) [`8360227`](https://github.com/dfadler/zombie-mermaid/commit/8360227eb337146a923e14781a87bc63ce74f44d) Thanks [@dfadler](https://github.com/dfadler)! - Every parser failure is now a `MermaidParseError` with `diagramType` set (and `line` where the parser knows it, now including C4 and architecture statement errors); the pie parser also sets `column`. Messages are unchanged. The MCP diagnostics read the typed `line` instead of parsing the message, so C4 and architecture errors now get a source-line diagnostic. `ElkNotRegisteredError` stays a plain `Error`: it is a missing-peer-dependency error, not a problem in the diagram. Closes [#1979](https://github.com/dfadler/zombie-mermaid/issues/1979).

### Patch Changes

- [#1968](https://github.com/dfadler/zombie-mermaid/pull/1968) [`315dcb8`](https://github.com/dfadler/zombie-mermaid/commit/315dcb86ecb4688248c8c1ef35df90e50da303ce) Thanks [@dfadler](https://github.com/dfadler)! - Source maps no longer embed `sourcesContent`, cutting the shipped `.map` files by about 70% (svg-renderer 1532K to 404K, ascii-renderer 2384K to 556K on disk). Stack traces keep their line numbers. Refs [#1871](https://github.com/dfadler/zombie-mermaid/issues/1871).

- [#1967](https://github.com/dfadler/zombie-mermaid/pull/1967) [`88bf8a5`](https://github.com/dfadler/zombie-mermaid/commit/88bf8a5abed27d76a775ca5269605090311c34d5) Thanks [@dfadler](https://github.com/dfadler)! - Add `MermaidParseError` (`line`, `column`, `diagramType`, `code`, all optional) to `@zombie-mermaid/core`. Line-prefixed parser errors now throw it with the message unchanged, and the MCP parse diagnostics read `line` from it before falling back to the `Line N:` message prefix. Closes [#1855](https://github.com/dfadler/zombie-mermaid/issues/1855).
- Updated dependencies [[`2fe4e00`](https://github.com/dfadler/zombie-mermaid/commit/2fe4e0006481a32fdd37faf45f9ee584d4d1696a), [`315dcb8`](https://github.com/dfadler/zombie-mermaid/commit/315dcb86ecb4688248c8c1ef35df90e50da303ce), [`5e4a9a7`](https://github.com/dfadler/zombie-mermaid/commit/5e4a9a71b2f07c8eceaed50dc764504525065675), [`88bf8a5`](https://github.com/dfadler/zombie-mermaid/commit/88bf8a5abed27d76a775ca5269605090311c34d5)]:
  - @zombie-mermaid/core@5.3.0

## 5.2.0

### Minor Changes

- [#1930](https://github.com/dfadler/zombie-mermaid/pull/1930) [`a278cf9`](https://github.com/dfadler/zombie-mermaid/commit/a278cf967874ab86cf74f7744e0756f340d83ae9) Thanks [@dfadler](https://github.com/dfadler)! - Output change: pie charts now honour `%%{init: {"pie": {"legendPosition": ...}}}%%` and `highlightSlice` in SVG, as Mermaid 12.1.0 does. `legendPosition` takes `right` (the default, unchanged), `left`, `top`, `bottom` or `center`: left and top shift the pie to make room, top and bottom make the frame taller, and center draws the legend over the pie. An unknown value draws the default. `highlightSlice: "<label>"` draws the slice with that exact label 5% larger and fully opaque; `hover` has no meaning in a static image and is ignored. Charts that set neither option are byte-identical, and the ASCII output ignores both. Closes [#1725](https://github.com/dfadler/zombie-mermaid/issues/1725) and [#1726](https://github.com/dfadler/zombie-mermaid/issues/1726).

### Patch Changes

- [#1910](https://github.com/dfadler/zombie-mermaid/pull/1910) [`fda110d`](https://github.com/dfadler/zombie-mermaid/commit/fda110dd94834fc268a8b49e3b2b0df56bd873ba) Thanks [@dfadler](https://github.com/dfadler)! - Output change: C4 SVG relationship labels no longer sit on shapes, boundary frames, boundary headings, other labels or other lines. A label is now slid along its line, set up to 28px to either side of it, or wrapped narrower (`PositionedC4Relationship` gains an optional `labelLines`) to find a clear spot, and is drawn on a background plate as flowchart edge labels are. A C4 person is now one outline, so the head no longer draws a second outline across the body (`<path class="c4-person-shape">` replaces the `<rect>` and `<circle>` pair). ASCII output is unchanged. Fixes [#1908](https://github.com/dfadler/zombie-mermaid/issues/1908).
- Updated dependencies [[`3861e50`](https://github.com/dfadler/zombie-mermaid/commit/3861e50dfc8bd7de17a00b8b9939c257482aead1), [`a278cf9`](https://github.com/dfadler/zombie-mermaid/commit/a278cf967874ab86cf74f7744e0756f340d83ae9), [`bffcc09`](https://github.com/dfadler/zombie-mermaid/commit/bffcc096592ae7de0565cc67511fc0bbd0060bef), [`ebdd12f`](https://github.com/dfadler/zombie-mermaid/commit/ebdd12f58f7379dddfa9c93541543349bba5612a)]:
  - @zombie-mermaid/core@5.2.0

## 5.1.0

### Patch Changes

- [#1719](https://github.com/dfadler/zombie-mermaid/pull/1719) [`3ec564e`](https://github.com/dfadler/zombie-mermaid/commit/3ec564ea51616fceb6facb37709313e15fb8b7d6) Thanks [@dfadler](https://github.com/dfadler)! - Decode Mermaid entity codes (`#quot;`, `[#35](https://github.com/dfadler/zombie-mermaid/issues/35);`) in pie and xychart titles, slice labels, axis titles and categories.

- [#1620](https://github.com/dfadler/zombie-mermaid/pull/1620) [`ab0b6c9`](https://github.com/dfadler/zombie-mermaid/commit/ab0b6c9278bbef10949cd353a1088e2b02596931) Thanks [@dfadler](https://github.com/dfadler)! - Fix package README inaccuracies and add missing `package.json` metadata ([#1545](https://github.com/dfadler/zombie-mermaid/issues/1545)).
- Updated dependencies [[`ab0b6c9`](https://github.com/dfadler/zombie-mermaid/commit/ab0b6c9278bbef10949cd353a1088e2b02596931)]:
  - @zombie-mermaid/core@5.1.0

## 5.0.1

### Patch Changes

- Updated dependencies []:
  - @zombie-mermaid/core@5.0.1

## 5.0.0

### Major Changes

- [#1444](https://github.com/dfadler/zombie-mermaid/pull/1444) [`2b55b7d`](https://github.com/dfadler/zombie-mermaid/commit/2b55b7d066b0b1d06f57e293bcc30ae446a384f1) Thanks [@dfadler](https://github.com/dfadler)! - **BREAKING:** `elkjs` is now an optional peer dependency of `@zombie-mermaid/svg-renderer` (and no longer a dependency of `@zombie-mermaid/core`), and the library no longer imports it. Browser and bundler apps that render flowchart, state, class, ER or architecture diagrams must `npm install elkjs` and call the new `registerElk(ELK)` once (`import ELK from 'elkjs/lib/elk.bundled.js'`); otherwise rendering those diagrams throws `ElkNotRegisteredError`. Under Node and Bun, `elkjs` is auto-loaded when installed, and `zombie-mermaid` and `@zombie-mermaid/mcp` still depend on it, so the CLI and MCP server need no change. Sequence, pie, xychart, C4 and ASCII output never needed it. In exchange, the SVG renderer's browser bundle drops from about 518 KB to 74 KB gzipped (umbrella 576 KB to 130 KB) when elk is not registered, and the published `.d.ts` files no longer import from `elkjs` (the `Elk*` graph types are now exported by `@zombie-mermaid/core`). See `docs/guides/elkjs-optional-peer.md`.

### Patch Changes

- [#1446](https://github.com/dfadler/zombie-mermaid/pull/1446) [`dbedcfc`](https://github.com/dfadler/zombie-mermaid/commit/dbedcfc42dbf08a8d5963ceba3dd6e7f42bb62e3) Thanks [@dfadler](https://github.com/dfadler)! - Smaller tarballs: stop publishing `src/` (source maps already embed it via `sourcesContent`), and drop the unused `entities` dependency declaration from mcp (refs [#1426](https://github.com/dfadler/zombie-mermaid/issues/1426)).
- Updated dependencies [[`2b55b7d`](https://github.com/dfadler/zombie-mermaid/commit/2b55b7d066b0b1d06f57e293bcc30ae446a384f1), [`dbedcfc`](https://github.com/dfadler/zombie-mermaid/commit/dbedcfc42dbf08a8d5963ceba3dd6e7f42bb62e3)]:
  - @zombie-mermaid/core@5.0.0

## 4.2.3

### Patch Changes

- Updated dependencies []:
  - @zombie-mermaid/core@4.2.3

## 4.2.2

### Patch Changes

- Updated dependencies []:
  - @zombie-mermaid/core@4.2.2

## 4.2.1

### Patch Changes

- Updated dependencies []:
  - @zombie-mermaid/core@4.2.1

## 4.2.0

### Minor Changes

- [#1371](https://github.com/dfadler/zombie-mermaid/pull/1371) [`0dbcd78`](https://github.com/dfadler/zombie-mermaid/commit/0dbcd78d533411da8605910ff13e03ca169bd7b7) Thanks [@dfadler](https://github.com/dfadler)! - Pie charts, part 1: parsing and detection. `DiagramType` gains `'pie'`, and `detectDiagramType` routes a `pie` header to it (case-sensitively, as Mermaid does). `@zombie-mermaid/mermaid-parser` adds `parsePieChart` with the `PieChart`/`PieSlice` types (title, accTitle, accDescr, showData, slices in source order). The parser accepts and rejects the same input as Mermaid's own pie grammar: labels must be quoted, negative values are errors, zero is allowed, a repeated label keeps its first value, `showData` is only valid on the header line, and a bare `pie` with no slices is valid. `renderMermaidSVG` and `renderMermaidASCII` route a pie chart to the pie parser (so syntax errors are reported with their line) instead of misrouting it to the flowchart parser; the rendering itself is covered by the separate pie SVG and ASCII renderer changesets. Based on [lukilabs/beautiful-mermaid#151](https://github.com/lukilabs/beautiful-mermaid/pull/151) by @birenroy, with strictness ideas from [lukilabs/beautiful-mermaid#150](https://github.com/lukilabs/beautiful-mermaid/pull/150) by @Daniele-rolli.

- [#1376](https://github.com/dfadler/zombie-mermaid/pull/1376) [`70f3c78`](https://github.com/dfadler/zombie-mermaid/commit/70f3c78039c70455c0833bc1f8d12965db41dd64) Thanks [@dfadler](https://github.com/dfadler)! - Pie charts, part 2: SVG rendering. `renderMermaidSVG` now draws `pie` charts with Mermaid's own layout: slices in source order, clockwise from 12 o'clock, each labelled inside with its whole-number percentage; slices under 1% of the total left out of the pie but kept in the legend; a legend on the right listing every slice (`label [value]` with `showData`); the title above the pie; and an empty circle for a chart with no slices. Colours follow the theme: the accent, then the XY chart series shades, repeating after 12, at Mermaid's 0.7 slice opacity with a 2px outline. Mermaid's `accTitle` becomes the SVG's accessible name (unless the `title` option is given) and `accDescr` its description. `@zombie-mermaid/mermaid-parser` adds the `PositionedPieChart`/`PositionedPieSlice`/`PositionedPieLegendItem` types, `@zombie-mermaid/svg-renderer` exports `layoutPieChart` and `renderPieSvg`, and `@zombie-mermaid/core`'s `svgOpenTag` takes an optional `description` that emits a `<desc>` referenced by `aria-describedby`. The flowchart parser's unknown-header error now lists `pie`. Based on [lukilabs/beautiful-mermaid#151](https://github.com/lukilabs/beautiful-mermaid/pull/151) by @birenroy and [lukilabs/beautiful-mermaid#150](https://github.com/lukilabs/beautiful-mermaid/pull/150) by @Daniele-rolli.

### Patch Changes

- [#1367](https://github.com/dfadler/zombie-mermaid/pull/1367) [`700b97b`](https://github.com/dfadler/zombie-mermaid/commit/700b97bcbf5adeec39a438e7257fff71deff6fb6) Thanks [@dfadler](https://github.com/dfadler)! - Flowchart parser: allow a space before the edge label pipe, so `A --> |deploy| B` keeps its target and label instead of dropping them. Rescued from upstream lukilabs/beautiful-mermaid#156 by NahumLitvin.
- Updated dependencies [[`1d80500`](https://github.com/dfadler/zombie-mermaid/commit/1d80500be04273e2abe078e9c1e2c588049adbe2), [`0dbcd78`](https://github.com/dfadler/zombie-mermaid/commit/0dbcd78d533411da8605910ff13e03ca169bd7b7), [`70f3c78`](https://github.com/dfadler/zombie-mermaid/commit/70f3c78039c70455c0833bc1f8d12965db41dd64)]:
  - @zombie-mermaid/core@4.2.0

## 4.1.0

### Patch Changes

- Updated dependencies [[`68b8a6a`](https://github.com/dfadler/zombie-mermaid/commit/68b8a6a621ea9b3fb7e83aaff8bf29534ae10277), [`2e017dd`](https://github.com/dfadler/zombie-mermaid/commit/2e017dd399688f60689aad1003e4582e2cc21e36)]:
  - @zombie-mermaid/core@4.1.0

## 4.0.0

### Patch Changes

- [#1274](https://github.com/dfadler/zombie-mermaid/pull/1274) [`20db743`](https://github.com/dfadler/zombie-mermaid/commit/20db743be4508a59d57bfe81a97fb916910b2a54) Thanks [@dfadler](https://github.com/dfadler)! - Class diagram attributes now render as written, matching Mermaid. `-data Map` used to be flipped to `- Map: data`; `-data Map`, `+String name` and `+name: Type` now all keep their source order (methods still render as `name(): type`).

- [#1299](https://github.com/dfadler/zombie-mermaid/pull/1299) [`c7d9704`](https://github.com/dfadler/zombie-mermaid/commit/c7d9704c9cbc9f39d3408a0d4cac124e2e1852dc) Thanks [@dfadler](https://github.com/dfadler)! - Class diagram SVG now draws `namespace Name { ... }` blocks as a titled frame around their member classes, as Mermaid does. Previously the blocks were parsed but never drawn. `PositionedClassDiagram` gains a `namespaces` array carrying each frame's geometry.

- [#1276](https://github.com/dfadler/zombie-mermaid/pull/1276) [`89e915f`](https://github.com/dfadler/zombie-mermaid/commit/89e915ff838a140dbac4bc6452e4460cf766693c) Thanks [@dfadler](https://github.com/dfadler)! - ER relationship labels are now dark enough to pass WCAG AA (4.5:1) on the default theme, and the third series in an XY chart is a distinct sky blue instead of a second light blue close to the first series.

- [#1258](https://github.com/dfadler/zombie-mermaid/pull/1258) [`7e4db32`](https://github.com/dfadler/zombie-mermaid/commit/7e4db3206ab61740b54f427003ab3fb248001d66) Thanks [@dfadler](https://github.com/dfadler)! - Sequence diagrams: a nested activation (for example `S->>+S` while `S` is already active) now draws an outer bar and a nested bar offset half a bar to the right, as official Mermaid does. Before, the nested bar was offset only 4px and painted underneath its parent, so it showed as a sliver and read as a single bar. The positioned `Activation` gains a `depth` field. Closes [#1241](https://github.com/dfadler/zombie-mermaid/issues/1241).
- Updated dependencies []:
  - @zombie-mermaid/core@4.0.0

## 3.2.0

### Minor Changes

- [#1195](https://github.com/dfadler/zombie-mermaid/pull/1195) [`bd266cb`](https://github.com/dfadler/zombie-mermaid/commit/bd266cb6faeb154a9ac70bd0222f57918736dee9) Thanks [@dfadler](https://github.com/dfadler)! - Add `architecture-beta` diagrams (Mermaid's native syntax: `group`, `service`, `junction`, port-sided edges, `{group}` edges). They are lowered to the flowchart model and render in SVG and ASCII; ports steer flow direction rather than an exact grid, and icons are not drawn. `DIAGRAM_TYPES` gains `'architecture'`.

- [#1192](https://github.com/dfadler/zombie-mermaid/pull/1192) [`70196e8`](https://github.com/dfadler/zombie-mermaid/commit/70196e80522558ab9b0cfdab503a0d064f7b4ca1) Thanks [@dfadler](https://github.com/dfadler)! - Add C4 diagram support (`C4Context`, `C4Container`, `C4Component`, `C4Dynamic`, `C4Deployment`) in SVG and ASCII with dedicated renderers. `DiagramType` gains `'c4'`, and `detectDiagramType` routes the C4 headers to it. C4 sources are parsed by a new `parseC4Diagram` in `@zombie-mermaid/mermaid-parser`, which records `Rel_U/D/L/R` placement hints. The SVG renderer lays out with ELK (nested boundaries, relationships to boundaries) and draws a person glyph, cylinders, queues, the C4 palette, boundary frames, a title, and relationship labels with a separate `[technology]` line. The ASCII renderer has its own row layout, boxes, boundary frames, and grid router. `Rel_D`/`Rel_U` steer layering; `Rel_R`/`Rel_L` place elements side by side (exact in ASCII, a best-effort nudge in SVG). Prior art: lukilabs/beautiful-mermaid#34 (kristjanakkermann) and [#71](https://github.com/dfadler/zombie-mermaid/issues/71) (devx), both unmerged upstream; nothing was copied from either renderer; the parser and integration fixtures in `c4-upstream-parser.test.ts` and `c4-upstream-integration.test.ts` are ported from [#71](https://github.com/dfadler/zombie-mermaid/issues/71) (adapted, with known gaps marked as skipped). ArchiMate remains open under [#1167](https://github.com/dfadler/zombie-mermaid/issues/1167). Part of [#1167](https://github.com/dfadler/zombie-mermaid/issues/1167).

### Patch Changes

- [#1204](https://github.com/dfadler/zombie-mermaid/pull/1204) [`54432b6`](https://github.com/dfadler/zombie-mermaid/commit/54432b6206c1af5d2e2d4fdd447256d9bbbcc85b) Thanks [@dfadler](https://github.com/dfadler)! - C4 SVG output now follows Mermaid's own C4 renderer instead of a layered graph layout. Shapes are placed in rows in declaration order (four to a row, boundaries two to a row), sized as Mermaid sizes them (216px wide, wider when the text is), and drawn the way Mermaid draws them: rounded boxes, a pill with a round head for a person, cylinders and pipes, dashed boundary frames with a centred title and type, a straight first relationship with curved ones after it, and plain-text labels. As in Mermaid, `Rel_U/D/L/R` and `RenderOptions.direction` do not move anything in the SVG. ASCII output is unchanged.
- Updated dependencies [[`bd266cb`](https://github.com/dfadler/zombie-mermaid/commit/bd266cb6faeb154a9ac70bd0222f57918736dee9), [`70196e8`](https://github.com/dfadler/zombie-mermaid/commit/70196e80522558ab9b0cfdab503a0d064f7b4ca1), [`f01ed87`](https://github.com/dfadler/zombie-mermaid/commit/f01ed8761b156c33d88a3b9fb9bc21c805675085)]:
  - @zombie-mermaid/core@3.2.0

## 3.1.0

### Patch Changes

- Updated dependencies [[`1357207`](https://github.com/dfadler/zombie-mermaid/commit/1357207528b0cfee8fa7fb43513813a5f714a36e), [`14c5945`](https://github.com/dfadler/zombie-mermaid/commit/14c59452176f73e171aa459f69d2cee2ad7e7b34)]:
  - @zombie-mermaid/core@3.1.0

## 3.0.0

### Major Changes

- [#1125](https://github.com/dfadler/zombie-mermaid/pull/1125) [`c2a190d`](https://github.com/dfadler/zombie-mermaid/commit/c2a190df3c86e7b3394e853d437fc3d11b7634e4) Thanks [@dfadler](https://github.com/dfadler)! - Removed `mixHexColors` from `@zombie-mermaid/mermaid-parser`'s public exports. It was a dead duplicate of `@zombie-mermaid/core`'s `mixHexColors` (different argument order/scale, same job) with zero callers anywhere in this repo, including its own module. If you were importing `mixHexColors` from `@zombie-mermaid/mermaid-parser`, use `@zombie-mermaid/core`'s `mixHexColors(fg, bg, pct)` instead (note: percentage 0-100, not ratio 0-1, and argument order is reversed).

### Patch Changes

- Updated dependencies [[`d7777fe`](https://github.com/dfadler/zombie-mermaid/commit/d7777fe87a500c6b402c48b298d096f26ef6e130)]:
  - @zombie-mermaid/core@3.0.0

## 2.2.6

### Patch Changes

- Updated dependencies []:
  - @zombie-mermaid/core@2.2.6

## 2.2.5

### Patch Changes

- Updated dependencies []:
  - @zombie-mermaid/core@2.2.5

## 2.2.1

### Patch Changes

- [#1088](https://github.com/dfadler/zombie-mermaid/pull/1088) [`7500604`](https://github.com/dfadler/zombie-mermaid/commit/750060424601ebe99e72a3d3c65384f96bc1d043) Thanks [@dfadler](https://github.com/dfadler)! - Fix `xychart-beta` categorical `x-axis [...]` items keeping their
  literal quote characters in the rendered label (e.g. `x-axis ["Total
  used", "CLI output / logs"]` rendered as `"Total used"` instead of
  `Total used`) ([#1087](https://github.com/dfadler/zombie-mermaid/issues/1087)). The axis-title capture group already stripped its
  surrounding quotes via the regex; each category item inside `[...]` was
  only split and trimmed with no equivalent unquoting. Both the ASCII and
  SVG renderers read `xAxis.categories` from this parser, so both were
  affected. (`y-axis` has no categorical form in this parser, so there's
  no equivalent branch there.)
- Updated dependencies [[`dc6d5e9`](https://github.com/dfadler/zombie-mermaid/commit/dc6d5e9e4c9a90f06aebb56ff3a41fc47439ae66)]:
  - @zombie-mermaid/core@2.2.1
