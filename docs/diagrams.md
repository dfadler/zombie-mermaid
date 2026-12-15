# Supported Diagrams

## Statement separators

Newlines and semicolons both separate statements, for every diagram type except `journey` and `timeline`, whose Mermaid lexers have no `;` separator (in a journey it is a syntax error):

```
flowchart TD;A-->B;B-->C
```

renders identically to

```
flowchart TD
  A-->B
  B-->C
```

A semicolon inside a quoted label (`A["a; b"]`) or ending a character
reference (`A[&amp;]`) is part of the text, not a separator.

Lines beginning with `%%` are comments and are ignored.

## Flowcharts

```
graph TD
  A[Start] --> B{Decision}
  B -->|Yes| C[Process]
  B -->|No| D[End]
  C --> D
```

All directions supported: `TD` (top-down), `LR` (left-right), `BT` (bottom-top), `RL` (right-left).

### Node shapes

| Syntax        | Shape                                |
| ------------- | ------------------------------------ |
| `A[text]`     | rectangle                            |
| `A(text)`     | rounded                              |
| `A([text])`   | stadium                              |
| `A[[text]]`   | subroutine                           |
| `A[(text)]`   | cylinder                             |
| `A((text))`   | circle                               |
| `A(((text)))` | double circle                        |
| `A>text]`     | asymmetric                           |
| `A{text}`     | diamond                              |
| `A{{text}}`   | hexagon                              |
| `A[/text/]`   | parallelogram                        |
| `A[\text\]`   | parallelogram, leaning the other way |
| `A[/text\]`   | trapezoid                            |
| `A[\text/]`   | trapezoid, inverted                  |

Note the difference between the parallelograms and the trapezoids: a
parallelogram's delimiters mirror (`[/…/]`), a trapezoid's oppose (`[/…\]`).

### Edge types

| Syntax                | Meaning                     |
| --------------------- | --------------------------- |
| `A --> B`             | arrow                       |
| `A --- B`             | open link, no arrowhead     |
| `A -.-> B`            | dotted arrow                |
| `A ==> B`             | thick arrow                 |
| `A ~~~ B`             | invisible link              |
| `A <--> B`            | bidirectional               |
| `A --o B` / `A --x B` | circle / cross terminator   |
| `A -->\|text\| B`     | labelled arrow              |
| `A -- text --> B`     | labelled arrow, inline form |

Runs may be lengthened (`A ----> B`, `A ==== B`, `A -..-> B`, `A ~~~~ B`). In
Mermaid the extra characters are a layout-rank hint; they are parsed here but
the rank hint itself is not yet applied, so a longer edge currently renders the
same as its shortest form.

An invisible link (`A ~~~ B`) is laid out like any other edge but draws
nothing — useful for forcing rank or alignment without a visible connector.

### Expanded node syntax

Mermaid v11.3.0's metadata form is supported, which reaches shapes the bracket
syntax cannot spell:

```
flowchart TD
  A@{ shape: doc, label: "Report" }
  B@{ shape: cyl, label: "Database" }
  A --> B
```

Recognized keys: `shape`, `label`, `icon`, `img`, `form`, `w`, `h`,
`constraint`. A bare value is shorthand for the shape (`A@{ rounded }`).
Quoted values may contain commas, colons, and braces.

An unrecognized `shape:` name renders as a rectangle rather than failing the
diagram — Mermaid adds names regularly.

#### Shapes reached only through this syntax

| Names                                     | Rendered as                      |
| ----------------------------------------- | -------------------------------- |
| `doc`, `document`, `lin-doc`, `tag-doc`   | page with a wavy bottom edge     |
| `docs`, `documents`, `st-doc`             | stacked documents                |
| `procs`, `processes`, `st-rect`           | stacked rectangles               |
| `notch-rect`, `card`                      | rectangle, notched top-left      |
| `lin-rect`, `lin-proc`, `shaded-process`  | rectangle with a left rule       |
| `div-rect`, `div-proc`                    | rectangle split by a rule        |
| `win-pane`, `internal-storage`            | rectangle quartered by a cross   |
| `tri`, `triangle`, `extract`              | triangle, apex up                |
| `flip-tri`, `manual-file`                 | triangle, apex down              |
| `f-circ`, `junction`                      | filled circle                    |
| `cross-circ`, `summary`                   | circle with an X                 |
| `fork`, `join`                            | unlabelled bar across the flow   |
| `cloud`                                   | cloud outline                    |
| `h-cyl`, `das`                            | cylinder on its side             |
| `tag-rect`, `tag-proc`                    | rectangle with a dog-ear corner  |
| `sm-circ`, `start`                        | small unlabelled circle          |
| `notch-pent`, `loop-limit`                | pentagon, clipped top corners    |
| `sl-rect`, `manual-input`                 | sloped top edge                  |
| `flag`, `paper-tape`                      | wavy top and bottom              |
| `bow-rect`, `stored-data`                 | concave left and right edges     |
| `delay`, `half-rounded-rectangle`         | one rounded end                  |
| `brace`, `comment` / `brace-r` / `braces` | left / right / both curly braces |
| `bolt`, `com-link`, `lightning-bolt`      | lightning bolt                   |
| `text`                                    | label with no outline            |
| `anchor`                                  | invisible point                  |

Mermaid's remaining names are aliases onto shapes the bracket syntax already
draws — `rect`/`process`, `cyl`/`database`, `diam`/`decision`, `hex`/`prepare`,
`lean-r`/`in-out`, `trap-b`/`priority`, and so on.

Because Mermaid's list is semantic while a renderer has a finite set of
outlines, some distinct names share one outline here — for example
`lin-doc` and `tag-doc` both draw a plain document. That is a rendering
choice, not a parse failure.

`fork`, `join` and `sm-circ` draw no label, as in Mermaid, and the fork bar
lies across the flow (upright in `LR`/`RL`). ASCII draws `cloud` and `tag-rect`
as a plain box, `h-cyl` as a cylinder and `sm-circ` as the state-start dot.

#### Icons and images

`icon:` and `img:` are parsed, and `form:` (`square`, `circle`, `rounded`)
selects the node's outline. This renderer draws neither FontAwesome glyphs
nor remote images, so a node with no `label:` shows its icon or image
reference as text instead of rendering blank.

#### ASCII rendering of these shapes

The ASCII grid has no diagonals and one glyph per corner, so these shapes are
distinguished by corner character alone. Shapes whose defining feature is
interior — a rule, a cross, a notch — keep plain box corners and rely on their
label; drawing a misleading outline would be worse.

### Configuration directives

A diagram can configure itself inline:

```
%%{init: {"pie": {"textPosition": 0.6}}}%%
pie
  "A" : 2
  "B" : 1
```

Mermaid's relaxed JSON is accepted — unquoted keys and single quotes both
parse. A malformed directive is ignored rather than fatal.

**A directive supplies a default; it never overrides an explicit render
option.** The caller is closer to the user's intent than text embedded in a
diagram, and a diagram from an untrusted source should not be able to
override a host application's rendering choices.

### `themeVariables`

Mermaid applies `%%{init: {"themeVariables": {...}}}%%` colours, and so does
zombie-mermaid (default since #2856, checked on mermaid 12.3.0): a small subset
is mapped onto the theme tokens. Pass `honorThemeVariables: false`
(`renderMermaidSVG` and `renderMermaidASCII`) to ignore them, so a diagram
cannot recolour itself against the host page's `bg`/`fg` (or CSS-variable)
theme:

| Variable                                                                                                                                                                                                 | Needs                     | Becomes                              | Diagrams            |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | ------------------------------------ | ------------------- |
| `primaryColor`                                                                                                                                                                                           | `theme: "base"`           | `surface` (node fill)                | flowchart, state    |
| `primaryBorderColor`                                                                                                                                                                                     | `theme: "base"`           | `border` (node/group stroke)         | flowchart, state    |
| `primaryTextColor`                                                                                                                                                                                       | `theme: "base"`           | `fg`                                 | flowchart, state    |
| `lineColor`                                                                                                                                                                                              | any theme (state: `base`) | `line` (edges)                       | flowchart, state    |
| `pie1`..`pie12`                                                                                                                                                                                          | any theme                 | slice and legend colour              | pie                 |
| `quadrant*Fill`, `quadrant*TextFill`, `quadrantPointFill`, `quadrantPointTextFill`, `quadrantXAxisTextFill`, `quadrantYAxisTextFill`, `quadrantTitleFill`, `quadrant{Internal,External}BorderStrokeFill` | any theme                 | cell, text, point and border colours | quadrant (SVG only) |

```
%%{init: {"theme": "base", "themeVariables": {"primaryColor": "#ffd9d9", "lineColor": "#c00"}}}%%
flowchart LR
  A --> B
```

```ts
renderMermaidSVG(source, { honorThemeVariables: false }) // opt out
```

- **The caller wins.** A `bg`, `fg`, `line`, `surface` or `border` you pass is
  never replaced (for ASCII, a key in `theme`).
- **A colour mermaid cannot parse throws, as it does.** A `primaryColor` (any
  theme), `lineColor` or `primaryTextColor` (`theme: base`) that is not a hex,
  `rgb()`, `hsl()`, CSS name or `transparent` throws a `MermaidParseError`,
  `Unsupported color format: "<value>"` (#3163); `honorThemeVariables: false`
  never throws. Every other invalid value (`primaryBorderColor`, `pie1`, ...)
  is ignored: the same colour check as `style`/`classDef` colours, plus no
  `url()`/`var()`/`env()`/`calc()`, since the value comes from diagram text.
  Mermaid paints a bad `pie1` `#333`.
- **Not derived.** Mermaid computes secondary/tertiary colours and the other
  pie slices from `primaryColor`; zombie-mermaid does not. Under
  `theme: "base"` a lone `primaryColor` fills the nodes and derives the border
  (#3165), nothing else.
- **Border gradient (#3164).** Under `theme: "base"`, flowchart and state draw
  the node and subgraph border as mermaid 12.3.0 does: a left-to-right
  gradient from the border colour (`primaryBorderColor`, or the one derived
  from `primaryColor`) to `primaryColor` with its hue shifted -120°,
  saturation -40 and lightness -10 (`#fff4dd` when unset). A named
  `primaryColor` leaves the border solid. Mermaid's `gradientStart` and
  `gradientStop` variables are not read, and class and ER, which do not read
  `themeVariables`, keep a solid border. ASCII has no gradient.
- **`primaryTextColor` becomes `fg`**, so it also moves the colours derived
  from `fg` when `line`/`border` are not given.
- **ASCII** maps `lineColor`, `primaryBorderColor`, `primaryTextColor` and
  `pie1`..`pie12`, hex values only (the ANSI and HTML colour modes need a hex
  literal). `primaryColor` has no ASCII meaning: a node has no fill.
- **Every other variable is not supported** (`secondaryColor`,
  `tertiaryColor`, `background`, `fontFamily`, `fontSize`, `nodeBorder`,
  `clusterBkg`, `pie*TextColor`, `pieStrokeColor`, `pieOpacity`, the
  sequence/class/state/journey variables, ...). `extractInitConfig()`
  lists them in `ignored` as `themeVariables.<name>`, and `describeIgnored()`
  explains why. Only flowchart, state and pie diagrams read the directive, so
  the other types ignore `themeVariables` even when opted in.
- `themeCssVariables(options)` sees only your options, not the diagram, so
  with `styleAttribute: false` the directive colours are not in that string.

Checked against mermaid 12.1.0 and 12.2.0 (`scripts/lib/real-mermaid.ts`;
12.1.0 via jsDelivr), headless Chromium, computed paint; both gave the same results.
See [known differences](known-differences.md#themevariables-are-honoured-by-default-and-only-a-subset).

Keys parsed but deliberately not acted on, and why:

| Key               | Why                                                                          |
| ----------------- | ---------------------------------------------------------------------------- |
| `securityLevel`   | nothing from a diagram is ever executed, so there is no sandbox to configure |
| `defaultRenderer` | ELK is the only layout engine                                                |
| `fontFamily`      | use the `font` render option                                                 |
| `htmlLabels`      | labels are always SVG text                                                   |
| `maxTextSize`     | no text-size limit is enforced                                               |
| `flowchart.curve` | mermaid 12.3.0 ignores it too; use the `curve` render option to opt in       |

### Edge curves

The `curve` render option selects how a routed edge is drawn. It changes only
the drawn line — never where the edge goes. A `%%{init: {"flowchart": {"curve":
...}}}%%` directive is **ignored**: mermaid 12.3.0 draws the same rounded
orthogonal edges for every `curve` value (#2729).

| Value                             | Result                             |
| --------------------------------- | ---------------------------------- |
| `linear` (default)                | straight segments                  |
| `basis`                           | B-spline; cuts corners smoothly    |
| `natural`                         | straight runs with rounded corners |
| `step`, `stepBefore`, `stepAfter` | right-angle staircase              |

Two deliberate deviations, both visible in output:

- **`natural` rounds corners rather than interpolating through them.** ELK
  routes orthogonally, so every bend is a right angle, and at a right angle
  any C1-smooth _interpolating_ spline (d3's `curveNatural` included) must
  overshoot the corner — which rendered as a visible loop below a decision
  node. Rounding is smooth, never overshoots, and stays distinct from `basis`.
- **The step family leaves its final segment straight**, along the original
  approach direction. An SVG arrow marker takes its angle from the last path
  segment, so a staircase ending on a horizontal leg would point the arrowhead
  sideways into the node.

Every edge is a `<path class="edge">`. The default (`linear`) is the routed
orthogonal line with each bend rounded by a 5·√2 px quadratic fillet, as
mermaid 12.3.0 draws it; a non-linear curve interpolates the same points.
Selectors written for the old `<polyline class="edge">` need updating.

### Interactions

```
flowchart TD
  A --> B
  click A "https://example.com" "Tooltip" _blank
  click B call myHandler()
```

An `href` becomes a real SVG `<a>` link, which works in any browser with no
script. A tooltip becomes a `<title>` child.

**Only `http`, `https`, and `mailto` links, plus relative and fragment
references, are emitted.** A `javascript:` or `data:` href is dropped —
diagram text may be untrusted, and an executable href would make any page
that inlines the SVG vulnerable.

**A `call`/callback binding is parsed, never invoked — and never written
into the SVG.** This renderer emits a static SVG string and executes nothing
a diagram supplies. The binding surfaces as data instead: the `interactions`
map (`Map<string, NodeInteraction>`, keyed by node id) on the graph that
`parseMermaid()` returns. A host application that trusts its diagram source
binds the behaviour itself, using the `data-id` attribute every node's `<g>`
already carries as the hook. Map the expression text to your own functions
rather than evaluating it:

```typescript
import { parseMermaid, renderMermaidSVG } from 'zombie-mermaid'

const source = 'flowchart TD\n  A --> B\n  click B call showDetail()'
container.innerHTML = renderMermaidSVG(source)

const handlers: Record<string, (nodeId: string) => void> = {
  'showDetail()': (nodeId) => openDetailPanel(nodeId),
}

for (const [nodeId, { callback }] of parseMermaid(source).interactions) {
  const handler = callback === undefined ? undefined : handlers[callback]
  if (!handler) continue // an href/tooltip-only click, or an unknown callback
  container
    .querySelector(`[data-id="${nodeId}"]`)
    ?.addEventListener('click', () => handler(nodeId))
}
```

Earlier releases also wrote the expression into an inert
`data-click-callback` attribute on the node group. That attribute was
removed in [#216](https://github.com/dfadler/zombie-mermaid/issues/216) —
reading the typed map is the supported path.

### Edge IDs and animation

```
flowchart TD
  A e1@--> B
  e1@{ animate: true }
```

The id is emitted as `data-id` for CSS targeting. An animated edge gets a
marching-ants dash driven by CSS `@keyframes` — not SMIL, which browsers have
deprecated — and is guarded by `prefers-reduced-motion`, so a viewer who asked
the system for less movement gets a still edge. The keyframes are emitted only
when a diagram actually animates an edge.

Animation only renders under `interactivity: 'full'` (see
[api-reference.md](api-reference.md)) — the default (`'static'`) and `'none'`
both render an animated edge as a still line, since CSS animation is tier-2
_motion_. This is useful for print/rasterized output, where a CSS animation
would otherwise silently render as one static frame with no indication that
motion was intended.

### Styling

`classDef default` sets the base style for every node, as in Mermaid. A node's
own class (`class A foo` or `A:::foo`) overrides it property by property, and
an explicit `style A ...` directive overrides both.

<!-- mermaid-audited-version: 12.3.0 (read by .github/workflows/upstream-watch.yml; bump when the coverage audit is redone) -->

### Known limitations

Three pieces of Mermaid's flowchart syntax are recognized as intentionally
out of scope rather than missing by accident. Each was audited against
upstream Mermaid in [#198](https://github.com/dfadler/zombie-mermaid/issues/198);
this section is that audit's record.

**Icons and images (`A@{ icon: ... }`, `A@{ img: ... }`, inline `fa:name`
text).** Rendering an icon means bundling or fetching an icon pack;
rendering an image means fetching a remote URL. Both break the invariant
that a diagram renders to a self-contained SVG with no network access —
this renderer draws neither. The `A@{ icon: ... }` / `A@{ img: ... }` forms
still parse (see [Icons and images](#icons-and-images) above): the
reference string is shown as the node's label when no explicit `label:` is
given, rather than the node going blank. Writing `fa:name` directly inside
an ordinary bracket label (`A["fa:fa-camera Camera"]`, Mermaid's older
syntax) isn't recognized as an icon reference at all — it's just the node's
literal text, identical to any other label content.

**Subgraph collapse (Mermaid v11.17.0+).** Mermaid added an interactive
expand/collapse affordance for subgraphs. This renderer's output is a
static SVG or ASCII string with no embedded script, so there is nowhere for
an expand/collapse _interaction_ to live — collapsing a subgraph would have
to mean picking one fixed rendered state (expanded or collapsed) at render
time, which is a different feature. The real collapse syntax also could not
be verified, since Mermaid itself isn't a dependency here; shipping a guess
at the grammar seemed worse than not shipping it. **A `collapse <id>`
statement is not recognized as collapse syntax — treat it as unsupported
rather than a no-op.** Re-verified on 5.0: it is absorbed by the ordinary
node parser, which adds a stray, disconnected node with id `collapse`. A
`S@{ collapse: true }` line on a subgraph id no longer adds a node, but it
does not collapse anything either. Omit this syntax.

## State Diagrams

```
stateDiagram-v2
  [*] --> Idle
  Idle --> Processing: start
  Processing --> Complete: done
  Complete --> [*]
```

### Choice, fork and join

`state c <<choice>>` draws an unlabeled diamond; `state f <<fork>>` and
`state j <<join>>` draw an unlabeled bar (`[[choice]]`, `[[fork]]` and
`[[join]]` are accepted spellings). The id is only a handle for transitions.
The bar is always horizontal: Mermaid turns it vertical in `direction LR`,
which is not done here. In ASCII the bar is a solid row of `█` (`#` in
pure-ASCII mode).

### Concurrency

A bare `--` line inside a composite state starts a new concurrent region.
Each region is drawn as its own dashed, untitled box, side by side inside the
composite, as Mermaid draws them (`┄`/`┆` in ASCII, `.`/`:` in pure-ASCII
mode).

```
stateDiagram-v2
  state Work {
    [*] --> A1
    A1 --> A2
    --
    [*] --> B1
    B1 --> B2
  }
```

### Notes

`note right of S : text` and `note left of S : text` attach a note to a
state; a block form (`note right of S`, the text on following lines, then
`end note`) holds several lines. The note is a dog-eared box (square-cornered
in ASCII, where states are rounded) joined to its state by a dotted,
arrowless link. Mermaid places the note beside its state; here the dotted link
decides where it lands, so `left`/`right` is accepted but not honored as a
side. The note's text is the only thing it carries: `note over` and
free-floating notes are not recognized.

### Styling

State diagrams accept the same `classDef` / `class` / `:::name` styling as
flowcharts (see [Styling](#styling)), including `classDef default`:

```
stateDiagram-v2
  [*] --> Idle
  Idle --> Busy:::hot
  classDef hot fill:#f96,stroke:#333
  class Idle hot
```

## Sequence Diagrams

```
sequenceDiagram
  Alice->>Bob: Hello Bob!
  Bob-->>Alice: Hi Alice!
  Alice->>Bob: How are you?
  Bob-->>Alice: Great, thanks!
```

### Activations

Both of Mermaid's spellings are accepted and render identically:

```
sequenceDiagram
  Alice->>John: Hello John, how are you?
  activate John
  John-->>Alice: Great!
  deactivate John
```

is the same diagram as

```
sequenceDiagram
  Alice->>+John: Hello John, how are you?
  John-->>-Alice: Great!
```

A standalone `activate X` opens an activation bar on `X` at the row of the
message it follows; `deactivate X` closes the innermost open bar on `X` at
the row of the message it follows. That is exactly what the arrow shorthand
does — `+` activates the _recipient_ after the message, `-` deactivates the
_sender_ after it — so the two forms can be mixed freely, and activations
stack for the same actor in either spelling (a nested bar is offset slightly
to the right). An `activate` before the first message opens at the first
message row; a `deactivate` with nothing open is ignored rather than fatal
(Mermaid itself reports an error there).

The ASCII renderer does not currently draw activation bars for _either_
form; the standalone statements parse and are simply not drawn, the same as
the shorthand.

### Participant creation and destruction

Mermaid's `create` / `destroy` directives go on the line before the message
that creates or destroys the participant:

```
sequenceDiagram
  Alice->>Bob: Hello Bob, how are you ?
  Bob->>Alice: Fine, thank you. And you?
  create participant Carl
  Alice->>Carl: Hi Carl!
  create actor D as Donald
  Carl->>D: Hi!
  destroy Carl
  Alice-xCarl: We are too many
  destroy Bob
  Bob->>Alice: I agree
```

`create participant X` / `create actor X [as Label]` takes the same shape as
a plain declaration, so the alias and the participant/actor kind are kept.
The created participant's box is drawn centred on the row of the message
that creates it, instead of in the header, and its lifeline starts there;
the creating arrow stops at the box's edge, and the message label sits on the
row directly above that arrow (as in Mermaid 12.1.0 and 12.2.0). A created
actor figure's height does not pad the other participants' header boxes (the
footer row, which holds every surviving participant, is still uniform).
`destroy X` ends `X`'s lifeline
at the next message and draws `X`'s footer box there, centred on that message's
arrow (as in Mermaid 12.3.0), instead of at the bottom of the diagram. There is
no cross; the only cross is the `-x` message end.

Mermaid's binding rules apply, with Mermaid's own error text: the message
right after `create` must have the created participant as its _recipient_
("only the recipient can be created"), the message right after `destroy`
must have the destroyed participant as its sender _or_ recipient, and a
`create` for an id that already exists is an error ("use `as` aliases to
simulate the behavior"). A directive with no message after it at all is
treated as a plain declaration rather than an error.

In ASCII output a destroyed participant's footer box is drawn the same way as a
created one, centred on the destroying arrow's row; the arrow stops at (or
starts from) the box's edge. A self-message cannot create its own recipient
(the loop glyphs occupy the box's cells), so that degenerate case keeps the
header box; a destroying self-message puts the footer box just under the loop.

In ASCII output the group is a labelled bracket around the header boxes and
an unlabelled one around the footer boxes — not a full-height background,
which would otherwise cut through every message crossing the group's
boundary. Colour is not representable in ASCII and is ignored; only the
label, if any, is drawn. A participant created or destroyed inside an open
box is included in the box's span, but its header or footer bracket segment
reflects only the members actually present in that row (a created
participant has no header box to bracket; a destroyed one's footer box is
not in the bottom row).

`rect <color> … end` is a background highlight (named colour, hex, `rgb()`/`rgba()`,
`hsl()`/`hsla()`). SVG paints the region behind the lifelines with the colour as
written and draws no frame or header tab, as Mermaid 12.1.0 and 12.2.0 do. Text
that isn't a recognised colour is ignored (Mermaid paints a dark default
there). `rect` takes no label. ASCII has no fill, so it keeps a plain `rect`
frame (#2239).

### Known limitations

- `participant X@{ "type": "database" }` / `actor X@{ ... }` (Mermaid 12: `boundary`, `control`, `entity`, `database`, `collections`, `queue`; [Mermaid sequence docs](https://mermaid.js.org/syntax/sequenceDiagram.html#participants)) is parsed, including the `alias` key, `as` labels, `create participant`, hyphenated ids and a space before `@{`. The type is drawn, matching Mermaid 12.1.0 and 12.2.0 (same shapes in both): `boundary` (circle with a wall), `control` (circle with an arrow), `entity` (circle on a line) and `database` (cylinder) are free-standing icons with the label below, like the stick figure; `collections` is two stacked boxes and `queue` a horizontal cylinder, each with the label inside. SVG uses the theme's node tokens. ASCII has no circles or cylinders, so each type gets a one-line pictogram above the label inside the usual box, identical in the unicode and `--ascii` charsets: `|-O` boundary, `(@)` control, `_O_` entity, `(_)` database, `[[]]` collections, `>>>` queue. An unknown type, or a type on `actor`, renders as before (plain box / stick figure), as in Mermaid 12.1.0. A malformed `@{ ... }` is a parse error naming the line (#1973).

## Class Diagrams

```
classDiagram
  Animal <|-- Duck
  Animal <|-- Fish
  Animal: +int age
  Animal: +String gender
  Animal: +isMammal() bool
  Duck: +String beakColor
  Duck: +swim()
  Duck: +quack()
```

### Namespaces

`namespace Name { ... }` blocks are drawn as a labeled frame around their
member classes in both SVG and ASCII.

```
classDiagram
  namespace Core {
    class A
    class B
  }
  A --> B
```

### Interactions

```
classDiagram
  class Animal
  click Animal "https://example.com" "Tooltip" _blank
  click Duck call myHandler()
```

Same grammar, same href-safety rules, and same `interactivity` gating as the
flowchart/state [Interactions](#interactions) above — a `click` on a class
wraps its box in a real `<a>` link, a tooltip becomes a `<title>`, and a
`call`/`callback` binding is parsed but never invoked and never written into
the SVG (a class box's `<g class="class-node">` carries the same `data-id`
hook). Both parsers share the implementation (`packages/core/src/click-directive.ts`), so
see that section for the full details. One gap: `parseMermaid()` handles
flowchart and state sources only, and the class-diagram parser isn't part of
the public API yet, so a class diagram's parsed `interactions` map isn't
currently reachable from outside the library.

### Styling

```mermaid
classDiagram
  class Animal:::highlight {
    +int age
  }
  class Mineral
  class Dog:::highlight
  Animal <|-- Dog
  classDef default fill:#eef,stroke:#669
  classDef highlight fill:#f96,stroke:#333,stroke-width:2px
  style Mineral fill:#bbf,stroke:#f66,color:#fff
  cssClass "Mineral" highlight
```

The same grammar as flowchart [Styling](#styling) above, sharing one
implementation (`packages/core/src/style-directives.ts`) and one cascade: `classDef
default` is the base for every class, a class's own style class (attached
with `cssClass "A,B" name`, `class A,B name`, or the `:::name` shorthand on a
declaration, or on either end of a relationship, which Mermaid 12.3.0 rejects but
we accept) overrides it property by
property, and an explicit `style ClassName ...` overrides both. `classDef
a,b props` defines several classes at once. Mermaid's own class grammar only
spells the attachment as `cssClass` or `:::`; the flowchart-style `class A,B
name` is accepted too for parity.

The SVG applies `fill`, `stroke`, and `stroke-width` to the class box (the
header band takes the same fill — Mermaid paints the whole box one color),
and `color` to its text. With a custom `fill` but no `color`, the text is
set to black or white by the fill's luminance, the same rule the flowchart
renderer uses, so a light fill stays readable in a dark theme. Any other
property is parsed and kept on the resolved style but not drawn. The style
class name is also emitted on the box's `<g class="class-node name">` so
external CSS can target it.

**ASCII output is unaffected by styling** — it has no fills or strokes to
apply, matching how flowchart ASCII treats `classDef`/`style`. The
statements are parsed (so they never leak into the output as stray boxes)
and the `:::` shorthand is stripped from the class name.

### Notes

```mermaid
classDiagram
  note "This is a general note"
  note for Dog "Best friend\nof humans"
  Animal <|-- Dog
```

`note "text"` is a free-floating note; `note for ClassName "text"` attaches
one to a class. A literal `\n` in the text is a line break, as in Mermaid
(whose renderer JSON-parses the string before splitting it); `<br/>` works
too, as it does in every other label here. The text must be double-quoted.

The SVG follows Mermaid's own construction: a note is a node of its own
(drawn as a plain rectangle, like the sequence renderer's notes), and an
attached note is joined to its class by a dotted, arrowless link, which is
what keeps the two adjacent in the layout — with the top-to-bottom layout
that puts the note above its class. A note whose class is never declared
renders as a free note rather than conjuring the class. Notes take the
theme's note colors and are not affected by `style`/`classDef` — Mermaid
doesn't allow styling them individually either.

In ASCII, an attached note sits directly to the right of its class on the
same row, drawn with rounded corners (`╭ ╮ ╰ ╯`, or `. . ' '` in pure-ASCII
mode) so it can't be mistaken for a class box, and joined by a short dashed
connector; a free note goes on the top row after the classes.

```text
┌─────┐    ╭─────────────╮
│ Dog │╌╌╌╌│ Best friend │
└─────┘    │ of humans   │
           ╰─────────────╯
```

### Header alias, both-ends arrows, lollipops, backtick names

```mermaid
classDiagram-v2
  `Base Shape` <|--|> Circle
  Circle <--> Canvas : draws
  Canvas ()-- Renderer
  Plugin --() Renderer
```

- `classDiagram-v2` is the same diagram type as `classDiagram`, as in Mermaid.
- `<|--|>`, `<|..|>`, `<-->`, `<..>`, `*--*` and `o--o` draw the relationship's
  marker at both ends of the line (a mixed pair such as `<|--*` is still an error).
- `()--`, `--()` and `()--()` (and the dotted `()..`, `..()`, `()..()`, with a dashed stem) end the line in a hollow circle (lollipop interface):
  `○`, or `O` in the `--ascii` charset. A one-ended lollipop draws the interface name with
  the circle above or below its host and no box, in SVG and ASCII, as Mermaid does; a
  class that has members, an annotation, another relationship, a note or a namespace
  keeps its box. `()--()` is an ordinary line with a circle at both ends. See
  [known differences](known-differences.md#class-lollipop-interfaces).
- A backtick-quoted class name may hold spaces and punctuation
  (`` class `Animal Class!` ``, `` `Animal Class!` <|-- Duck ``,
  `` `Animal Class!` : +int age ``); the backticks are not drawn.

- A cardinality (`A "1" --> "*" B`) is drawn beside its own end of the line, on the
  row next to its box, to the right of the line when there is room and to the left
  otherwise. The gap between two levels grows to at least three rows (five for a
  two-line label) so each end keeps its own row; a cardinality is never drawn over a
  marker, label, border or another line, and in an extremely crowded fan one that fits
  nowhere is left out. The unicode and `--ascii` charsets place them identically.

Checked against mermaid 12.1.0 and 12.2.0 (repo pin).

### Direction

`direction TB|TD|LR|RL|BT` on its own line sets the layout direction
([#2116](https://github.com/dfadler/zombie-mermaid/issues/2116)); the last one wins.
`RenderOptions.direction` does not apply to class diagrams. Checked against
mermaid 12.1.0 and 12.2.0 (repo pin), which agree.

```mermaid
classDiagram
  direction LR
  Animal <|-- Dog
  Animal <|-- Cat
```

- **SVG:** all four directions. `LR` puts each level in a column, `RL` mirrors it, `BT`
  flips the stack; markers, cardinalities, namespace frames, notes (beside their class on
  the flow axis, as in mermaid) and lollipop names follow the new axis.
- **ASCII:** all four directions
  ([#2158](https://github.com/dfadler/zombie-mermaid/issues/2158)). `BT` is the top-down
  drawing flipped, with every class box kept upright and a namespace title on the top
  border. `LR` is drawn on the flowchart grid (each level a column, siblings stacked) and
  `RL` is its mirror, with the boxes' text still reading left to right. End markers,
  labels, cardinalities, notes (left of their class in `LR`, right in `RL`), lollipop names
  and namespace frames follow the axis, in the unicode and `--ascii` charsets. Because the
  grid is shared with flowcharts, boxes in one column share a width and boxes on one row
  share a height, and a parent with several children branches off one trunk; see
  [known differences](known-differences.md#class-lr-and-rl-in-ascii).

### Known limitations

- `class A["Label"]` aliases are not honoured yet.
- The `$` / `*` classifier after a method's `)` is styled but also left in the
  member text.
- `note`/`note for` and `classDef`/`style`/`class`/`:::` styling are
  recognized (see above).

## ER Diagrams

```
erDiagram
  CUSTOMER ||--o{ ORDER : places
  ORDER ||--|{ LINE_ITEM : contains
  PRODUCT ||--o{ LINE_ITEM : "is in"
```

**No `click` interaction support.** Unlike flowcharts and class diagrams,
Mermaid's own erDiagram grammar has no `click` directive to parse — as of
this writing it's an open, unmerged upstream feature request
([mermaid-js/mermaid#2880](https://github.com/mermaid-js/mermaid/issues/2880),
[PR #6985](https://github.com/mermaid-js/mermaid/pull/6985)), not a shipped
part of the language. A `click ENTITY ...` line inside an `erDiagram` is
silently ignored — not recognized as an entity, attribute, or relationship —
rather than guessed at ahead of whatever syntax upstream eventually settles
on. See [#292](https://github.com/dfadler/zombie-mermaid/issues/292).

## Inline Edge Styling

Use `linkStyle` to override edge colors and stroke widths — just like [Mermaid's linkStyle](https://mermaid.js.org/syntax/flowchart.html#styling-links):

```
graph TD
  A --> B --> C
  linkStyle 0 stroke:#ff0000,stroke-width:2px
  linkStyle default stroke:#888888
```

| Syntax                          | Effect                                 |
| ------------------------------- | -------------------------------------- |
| `linkStyle 0 stroke:#f00`       | Style a single edge by index (0-based) |
| `linkStyle 0,2 stroke:#f00`     | Style multiple edges at once           |
| `linkStyle default stroke:#888` | Default style applied to all edges     |

Index-specific styles override the default. Supported properties: `stroke`, `stroke-width`.

Works in both flowcharts and state diagrams.

## XY Charts

Bar charts, line charts, and combinations — using Mermaid's `xychart-beta` syntax.

**Bar chart:**

```
xychart-beta
    title "Monthly Revenue"
    x-axis [Jan, Feb, Mar, Apr, May, Jun]
    y-axis "Revenue ($K)" 0 --> 500
    bar [180, 250, 310, 280, 350, 420]
```

**Line chart:**

```
xychart-beta
    title "User Growth"
    x-axis [Jan, Feb, Mar, Apr, May, Jun]
    line [1200, 1800, 2500, 3100, 3800, 4500]
```

**Combined bar + line:**

```
xychart-beta
    title "Sales with Trend"
    x-axis [Jan, Feb, Mar, Apr, May, Jun]
    bar [300, 380, 280, 450, 350, 520]
    line [300, 330, 320, 353, 352, 395]
```

**Horizontal orientation:**

```
xychart-beta horizontal
    title "Language Popularity"
    x-axis [Python, JavaScript, Java, Go, Rust]
    bar [30, 25, 20, 12, 8]
```

**Axis configuration:**

- Categorical x-axis: `x-axis [A, B, C]`
- Numeric x-axis range: `x-axis 0 --> 100`
- Axis titles: `x-axis "Category" [A, B, C]`
- Y-axis range: `y-axis "Score" 0 --> 100`

**Multi-series:** Add multiple `bar` and/or `line` declarations. Each series gets a distinct color from a monochromatic palette derived from the theme's accent color.

For the original design proposal behind this feature, see [xychart-design.md](xychart-design.md) (historical).

### XY Chart Styling

The chart renderer follows a clean, minimal design philosophy, originally inspired by Apple's design language and Craft's interface for `beautiful-mermaid`:

- **Square bars** — Flat, unstroked bars with square corners and no legend, as mermaid draws them; a second bar series is drawn over the first, not beside it
- **Straight lines** — Line series join their points with straight segments, as mermaid does (mermaid has no option for curved lines). Points carry no markers unless the chart is interactive
- **Axis lines and ticks** — Each axis has a line and tick marks, as in mermaid; there is no grid
- **Drop-shadow lines** — Each line series has a subtle shadow beneath it for depth
- **Monochromatic palette** — Series 0 uses the theme's accent color; additional series get darker/lighter shades of the same hue with subtle hue drift, adapting automatically to light or dark backgrounds
- **Interactive tooltips** — When rendered with `interactivity: 'full'` (or the deprecated `interactive: true`), hovering over bars or data points shows value tooltips. Multi-line tooltips appear when multiple series share an x-position
- **Sparse line hover targets** — When interactive, lines with 12 or fewer data points get a larger hover target on each dot; dots are shown only on hover
- **Full theme support** — All 15 built-in themes (and custom themes) apply to charts. The accent color drives the entire series color palette
- **Live theme switching** — Chart series colors are CSS custom properties (`--xychart-color-N`), so theme changes apply instantly without re-rendering

## Architecture Diagrams

`architecture-beta` (and the bare `architecture` header) follows
[Mermaid's syntax](https://mermaid.ai/open-source/syntax/architecture.html):

```mermaid
architecture-beta
  group api(cloud)[API]
  service db(database)[Database] in api
  service server(server)[Server] in api
  service client(internet)[Client]
  db:L -- R:server
  server:T <--> B:client
```

Supported: `group`, `service` and `junction` (with `in <group>` nesting and
optional `(icon)` / `[Title]`), edges with port sides and `--`, `-->`, `<--`,
`<-->`, and the `{group}` modifier (the edge attaches to the service's
enclosing group). A statement the parser does not understand is an error with
its line number, not silently dropped.

The diagram is lowered to the flowchart model and drawn by the flowchart
layout, so it is not positioned on Mermaid's port grid:

- Ports place services on Mermaid's grid, in SVG and ASCII: `a:R -- L:b` puts
  `b` right of `a` and `a:B -- T:b` puts `b` below it, and ASCII leaves and
  enters each node by the face the port names. The flow direction (left to
  right unless more edges use top/bottom ports) only sets which axis is the
  layer axis. `RenderOptions.direction` is ignored, in SVG and ASCII:
  mermaid@12.3.0 has no direction for `architecture-beta` (#2912).
- Icons are not drawn. `database` and `disk` give a cylinder, `cloud` a
  stadium, `internet` a circle; any other icon (including custom `"pack:name"`
  icons) gives a rectangle.
- `align row` / `align column` are accepted and ignored.
- ASCII draws a junction as an empty box and, like any flowchart, can mis-place
  nodes when sibling groups are joined by cross-group edges.

## C4 Diagrams

`C4Context`, `C4Container`, `C4Component`, `C4Dynamic` and `C4Deployment` diagrams render in both SVG and ASCII.

```
C4Container
  Person(user, "User")
  System_Boundary(shop, "Shop") {
    Container(web, "Web App", "React", "Storefront")
    ContainerDb(db, "Database", "PostgreSQL")
  }
  Rel(user, web, "Browses")
  Rel(web, db, "Reads/writes", "SQL")
```

Supported: `Person`, `System`, `Container`, `Component` (plus `Db`, `Queue` and `_Ext` variants), `Boundary`/`Enterprise_Boundary`/`System_Boundary`/`Container_Boundary`, `Deployment_Node`/`Node`/`Node_L`/`Node_R`, `Rel`, `BiRel`, directional `Rel_*` aliases, `RelIndex`, and `title`.

C4 diagrams have their own renderers (they are not lowered to the flowchart model): persons get a head-and-shoulders glyph, databases a cylinder, queues a pipe, external elements the muted C4 palette, and boundaries and deployment nodes a dashed frame with a title. Relationship labels show the label and, on its own line, the `[technology]`. A `title` is drawn at the top. `Rel` endpoints may be populated boundaries. `RenderOptions.direction` re-orients the SVG layout (default top-to-bottom).

Layout hints: `Rel_D`/`Rel_U`/`Rel_L`/`Rel_R` have no effect on placement, in SVG or ASCII, as in Mermaid: shapes are laid out in declaration order, in rows (four to a row, boundaries two to a row), and relationships are drawn afterwards without moving anything. C4 SVG uses its own row layout, not ELK, so it does not need `elkjs`.

Known limitations:

- The render direction has no effect on C4 layout, as in Mermaid (`BT`, `LR` and `RL` render like `TB`).
- `UpdateElementStyle`, `UpdateRelStyle`, `UpdateLayoutConfig`, legends and tags are accepted and ignored. Elements use the standard C4 palette.
- A relationship from an element to itself is not drawn in ASCII.
- Two relationships with the same `from` and `to` (for example `Rel(a, b, ...)` and `Rel_Back(a, b, ...)`) are both drawn. Mermaid merges them and draws only the later one; we keep both so nothing the author wrote is dropped (#1209).

## Pie Charts

`pie` follows [Mermaid's syntax](https://mermaid.ai/open-source/syntax/pie.html)
and its renderer's layout:

```mermaid
pie showData title Key elements in Product X
  "Calcium" : 42.96
  "Potassium" : 50.05
  "Magnesium" : 10.01
  "Iron" : 5
```

Supported: `title` (on the `pie` line or its own line), `showData` (right
after `pie`), quoted `"label" : value` slices, `accTitle` and `accDescr`.
Values must be zero or more; a repeated label keeps its first value. A line
the parser does not understand is an error with its line number.

The SVG uses Mermaid's geometry: slices in source order, clockwise from 12
o'clock; each slice labelled with its whole-number percentage of the total,
inside the slice; a legend on the right listing every slice (with `showData`,
as `label [value]`, the value printed as written). Slices under 1% of the
total are left out of the pie but stay in the legend, so the drawn slices
fill the circle and the labels may not add up to 100%. A `pie` with no
slices draws an empty circle.

Colours follow the theme instead of Mermaid's `pie1`..`pie12` (unless `honorThemeVariables: false`, see [`themeVariables`](#themevariables)):
the first slice uses the accent colour, the next eleven use the XY chart series
shades, and the twelve repeat after that. Slices are drawn at Mermaid's 0.7
opacity with a 2px outline in the theme's foreground colour.

Known differences from Mermaid:

- `%%{init: {"pie": {"textPosition": 0.5}}}%%` moves the SVG slice labels
  (0 is the centre, 1 the outer edge; default 0.75). The ASCII output has no
  positioned labels, so it ignores it.
- `%%{init: {"pie": {"donutHole": 0.5}}}%%` cuts a hole in the SVG pie, as a
  fraction of the radius. Like Mermaid, it only applies for values above 0
  and up to 0.9 (anything else draws a plain pie), and the slice labels stay
  at `textPosition`. The ASCII output has no centre to cut, so it ignores it.
- `%%{init: {"pie": {"legendPosition": "left"}}}%%` moves the SVG legend
  (`right` is the default, then `left`, `top`, `bottom` or `center`; anything
  else draws the default). `left` and `top` shift the pie to make room, `top`
  and `bottom` make the frame taller, and `center` draws the legend over the
  pie. As in Mermaid, the title stays centred on the frame, not on a shifted
  pie. The ASCII output prints the table above the bar for `top` and below it
  for every other value.
- `%%{init: {"pie": {"highlightSlice": "Cats"}}}%%` draws the slice with that
  exact label 5% larger and fully opaque, as Mermaid 12.1.0 does (it scales the
  slice about the pie centre; it does not pull it out). `"hover"` only
  applies under a pointer, so a static image ignores it, and so does the ASCII
  output. See
  [the decision](decisions/pie-highlight-slice-static-1726.md).
- A legend taller than the 450px frame (more than about 20 slices), or a
  `top`/`bottom`/`center` legend wider than it, makes the SVG larger instead of
  being cut off, and an empty chart keeps its full
  width (Mermaid crops it).
- Mermaid's `#quot;`-style character codes in pie labels and legends are shown as written. Flowchart labels decode them (via `decodeMermaidEntities` in `packages/core/src/multiline-utils.ts`).

Mermaid has no text output for pie charts; see
[ASCII Pie Charts](#ascii-pie-charts) for this library's.

## Quadrant Charts

`quadrantChart` follows [Mermaid's syntax](https://mermaid.ai/open-source/syntax/quadrantChart.html)
and its renderer's layout, checked against `mermaid@12.2.0` (the pin, which is
also npm `latest`):

```mermaid
quadrantChart
    title Reach and engagement of campaigns
    x-axis Low Reach --> High Reach
    y-axis Low Engagement --> High Engagement
    quadrant-1 We should expand
    quadrant-2 Need to promote
    quadrant-3 Re-evaluate
    quadrant-4 May be improved
    Campaign A: [0.3, 0.6]
    Campaign B: [0.45, 0.23]
```

Supported: `title`, `x-axis` and `y-axis` (one label or `left --> right`),
`quadrant-1` to `quadrant-4` (1 is top right, then counter-clockwise), points as
`label: [x, y]` with `x` and `y` between 0 and 1, `classDef` with
`:::class` on a point, the four point styles (`radius`, `color`,
`stroke-color`, `stroke-width`, validated with Mermaid's messages), `accTitle`
and `accDescr`. As in Mermaid, coordinates must be `0`, `1` or `0.<digits>`
(`1.5`, `-0.2` and `.5` are errors), a trailing `-->` keeps its arrow in the
label (`Effort ⟶`), and a bare `quadrantChart` is valid.

The SVG uses Mermaid's geometry: a 500 x 500 frame, four equal cells, the x
axis above the plot until the chart has a point and below it after, quadrant
labels centred while there are no points and on the cells' top row once there
are, and the last point in the source drawn first. Colours come from the theme
(the accent mixed into `--bg` at four falling strengths for the cells), so
every theme and live theme switching apply. Text is not measured; a label wider
than its cell overflows, as in Mermaid. Not read yet: `quadrantChart` config in
`%%{init}%%` (`chartWidth`, `pointRadius`, ...), the quadrant `themeVariables`,
and `%%{init}%%` / front matter themes for this type. See
[Known differences](known-differences.md#quadrant-charts).

### ASCII Quadrant Charts

Mermaid has no text mode for quadrant charts, so the ASCII output is this
library's own design: the same four cells on a character grid.

```text
                 Reach and engagement of campaigns

                ┌────────────────────────┬────────────────────────┐
                │    Need to promote     │    We should expand    │
                │                        │                        │
                │                        │                        │
High Engagement │                 6      │                        │
                │                        │  3                     │
                │                        │                        │
                │              1         │                        │
                ├────────────────────────┼────────────────────────┤
                │      Re-evaluate       │    May be improved     │
                │                   5    │            4           │
                │                        │                        │
 Low Engagement │                      2 │                        │
                │                        │                        │
                │                        │                        │
                │                        │                        │
                └────────────────────────┴────────────────────────┘
                        Low Reach                High Reach

  1 Campaign A  (0.3, 0.6)
  2 Campaign B  (0.45, 0.23)
```

- **Cells** are at least 24 columns wide (wider for a longer quadrant label,
  measured in terminal columns) and 7 rows tall.
- **Points** are one marker character (`1`-`9`, `A`-`Z`, `a`-`z`, then `*`)
  at the cell their coordinates fall on; labels would collide, so a legend
  below lists marker, label and the coordinates as written. A marker that
  would land on a quadrant label or another marker moves to the nearest free
  cell, preferring downwards. A point's own `color` paints its marker; the
  others use the theme accent.
- **Axes:** a trailing arrow (`Effort ⟶` in the SVG) is `→`, or `->` in ASCII mode; the y labels sit in a left gutter on the middle row of each half
  (the bottom row for a one-sided axis); the x labels sit under the halves,
  always below the grid, unlike the SVG's x axis on top of a point-free chart.
- `accTitle` and `accDescr` are not printed.

## Mindmaps

`mindmap` follows [Mermaid's syntax](https://mermaid.ai/open-source/syntax/mindmap.html)
and is checked against mermaid 12.3.0 (12.1.0, 12.2.0 and 12.3.0 render it identically).
Indentation sets the level, only relative to the line above; the first node is the root.

```
mindmap
  root((mindmap))
    Origins
      Long history
      Popularisation
        British popular psychology author Tony Buzan
    Research
      On effectiveness<br/>and features
    Tools
      Pen and paper
      Mermaid
```

| Syntax       | Shape                             |
| ------------ | --------------------------------- |
| `text`       | default (rounded top, underlined) |
| `id[text]`   | rectangle                         |
| `id(text)`   | rounded rectangle                 |
| `id((text))` | circle                            |
| `id)text(`   | cloud                             |
| `id))text((` | bang                              |
| `id{{text}}` | hexagon                           |

- Text inside a delimiter runs to the next `)`, `]`, `(` or `}`; quote it (`"..."`
  or ``"`...`"``) to include those. A newline or `<br/>` is a line break, and labels
  are Markdown (`**bold**`, `*italic*`); a label wider than 200px wraps.
- The id in front of a delimiter is never drawn. `B:::urgent` is a node labelled
  `B:::urgent`; `:::urgent large` goes on its own line under the node, as does
  `::icon(fa fa-book)` (Mermaid draws no icon without an icon font, and neither do we).
- A node needs a parent: a line at or above the root's indentation fails with
  "There can be only one root", as in Mermaid. `%%` comments are skipped.
- Each first-level branch takes a colour section (eleven, then they repeat) that its
  descendants inherit; connector thickness follows the indentation, as in Mermaid (`17 - 3 * (n + 1)` px, 3px once
  that reaches zero), so deeper indentation draws thinner connectors.
- Layout is Mermaid's CoSE-Bilkent force layout, ported without dependencies; see
  [Known differences](known-differences.md#mindmaps) for what differs (colours, font
  metrics, init config).

### ASCII Mindmaps

Mermaid has no text mode for mindmaps, so the ASCII output is this library's own:
an indented tree, each label wrapped in its shape's delimiters, `+--` and `` `-- ``
instead of box-drawing characters in ASCII mode.

```
((mindmap))
├── Origins
│   ├── Long history
│   └── Popularisation
│       └── British popular psychology author Tony Buzan
├── Research
│   └── On effectiveness
│       and features
└── Tools
    ├── Pen and paper
    └── Mermaid
```

## Gantt Charts

`gantt` follows [Mermaid's syntax](https://mermaid.ai/open-source/syntax/gantt.html)
and its renderer's layout, checked against `mermaid@12.3.0` (npm `latest`;
mermaid.live ran 12.2.0 when checked, which rendered the same figures):

```mermaid
gantt
    title A Gantt Diagram
    dateFormat YYYY-MM-DD
    section Section
        A task          :a1, 2014-01-01, 30d
        Another task    :after a1, 20d
    section Another
        Task in Another :2014-01-12, 12d
        another task    :24d
```

Supported: `title`, `dateFormat` (the dayjs tokens `YYYY YY MMMM MMM MM M DD D Do HH H hh h mm m ss s SSS A a Z ZZ X x`),
`axisFormat` (d3 time-format directives), `tickInterval` (`1millisecond` to
`1month`, `week` on the `weekday`), `weekday`, `weekend`, `excludes` /
`includes` (`weekends`, weekday names, dates), `inclusiveEndDates`,
`todayMarker` (`off` or a stroke style), `topAxis`, `section`, the task tags
`active`, `done`, `crit`, `milestone` and `vert`, the one-, two- and
three-part task forms with `after a b`, `until a` and durations
(`y M w d h m s ms`), `click ... href` (marks the task as a link; it is not
clickable in static output, as in Mermaid), `accTitle` and `accDescr`. The
`gantt` block of `%%{init}%%` and front matter `config:` is read for
`displayMode` (`compact`), `topAxis`, `axisFormat`, `tickInterval` and
`weekday`, and front matter `displayMode: compact` works as documented. The
size keys `barHeight`, `barGap`, `topPadding`, `leftPadding`, `rightPadding`,
`gridLineStartPadding`, `titleTopMargin`, `fontSize`, `sectionFontSize` and
`numberSectionStyles` are read too (checked against mermaid 12.3.0); `useWidth`
is not.

The SVG uses Mermaid's geometry: a frame 1200px wide (Mermaid uses its
container's width), 24px rows with 20px bars, 75px side padding, the d3 time
scale and ticks, shaded `excludes` days, section stripes cycling through four
styles and a vertical marker through every row for `vert`. Colours come from
the theme (the accent for bars, the foreground mixed into the background for
done tasks and the grid), so every theme and live theme switching apply. Dates
are read and drawn in UTC. See [Known differences](known-differences.md#gantt-charts).

### ASCII Gantt Charts

Mermaid has no text mode for gantt charts, so the ASCII output is this
library's own design: section headings and task labels on the left, a
60-column timeline on the right.

```text
                               A Gantt Diagram

Section
  A task          ████████████████████████████████████
  Another task                                        ████████████████████████
Another
  Task in Another              ███████████████
  another task                               ██████████████████████████████
                  ─────┬───────┬───────┬────────┬───────┬───────┬───────┬─────
                  2014-01-05      2014-01-19       2014-02-02      2014-02-16

  █ task
```

- **Bars** use `█` for a task, `▒` active, `░` done and `▓` critical (ASCII
  mode: `#`, `=`, `.`, `%`); a critical task that is also done or active keeps
  that glyph and gets ` !` after its label. A milestone is `◆` (`*`) centred on
  its date and a `vert` marker is a `┆` (`:`) line through every row.
- **The axis** repeats the SVG's ticks and `axisFormat`, dropping a label that
  would run into the one before it. A legend below names the glyphs in use.
- **`excludes`** days show `·` (ASCII mode: `,`) on the cells no bar covers, as
  the SVG shades them; a run is shaded only when a non-excluded day follows it.
- **`todayMarker`** draws a `│` (`|`) column when the current date is inside the
  chart's range, as the SVG does; for any other period the output does not
  depend on the clock. `todayMarker off` removes it. The legend names both.
- `accTitle` and `accDescr` are not printed.

## Timelines

`timeline` follows [Mermaid's syntax](https://mermaid.ai/open-source/syntax/timeline.html)
and its renderer's layout. `pnpm run timeline:oracle` compares the gallery samples
box by box with `mermaid@12.3.0`; mermaid 12.2.0 (what the pin and mermaid.live ran when checked)
renders the same sources identically.

```mermaid
timeline
    title England's History Timeline
    section 17th Century
        1603 : Be merged crowns
        1611 : King James Bible
    section 18th Century
        1707 : Act of Union : Great Britain
        1776 : Loses American colonies
             : Industrial revolution begins
```

Supported: `timeline` and `timeline TD` (the axis runs down the page, as in
Mermaid), `title`, `section`, periods with any number of `: event` parts, extra
events on continuation lines, `%%` comments, `accTitle` and `accDescr`. As in
Mermaid, a `#` starts a comment even inside a period (`C# Language` is the
period `C`), a `:` is a separator only when a space follows it, an event needs a
period before it, the events after a `section` line join the last period of the
previous section, and a period written before the first `section` is not drawn
once sections exist. A bare `timeline` is valid: just the axis.

The SVG uses Mermaid's geometry: periods in columns 200px apart, boxes 190px
wide with text wrapped at 150px, a running-maximum row height within a section,
dashed lines running past the tallest event column, an arrowed axis, and a
12-colour cycle (per period without sections, per section with them). Line
breaks are found by summing Trebuchet MS advances (Mermaid's first font), not
by measuring in a browser. Colours come from the theme (the accent and its
series shades, mixed into `--bg` for the boxes). See
[Known differences](known-differences.md#timelines).

### ASCII Timelines

Mermaid has no text mode for timelines, and its columns would run off a terminal
after a few periods, so the ASCII output is this library's own design: a vertical
spine for both `timeline` and `timeline TD`.

```text
 History of Social Media Platform

  2002 ──●── LinkedIn
         │
  2004 ──●── Facebook
         │   Google
         │
  2005 ──●── YouTube
         ▼
```

- Periods are right-aligned beside their `●` (`o` in ASCII mode), in source order,
  with their events to the right, one per row. Long period labels wrap at 24 columns.
- A `section` is a `[name]` row; markers and headings use the theme accent.
- `accTitle` and `accDescr` are not printed.

## Kanban Boards

`kanban` follows [Mermaid's syntax](https://mermaid.ai/open-source/syntax/kanban.html)
and its renderer's layout. `pnpm run kanban:oracle` compares the gallery samples card by
card with `mermaid@12.3.0`.

```mermaid
kanban
  Todo
    [Create Documentation]
    docs[Create Blog about the new diagram]
  id10[Ready for test]
    id4[Create parsing tests]@{ ticket: MC-2038, assigned: 'K.Sveidqvist', priority: 'High' }
    id66[last item]@{ priority: 'Very Low', assigned: 'knsv' }
  id11[Done]
    id5[define getData]
```

Supported: a column is a line at the first line's indentation, a card is any more
indented line under it; text is bare or `id[text]` (the other bracket shapes parse but, as
in Mermaid, are not drawn differently). `@{ ... }` after a card sets `ticket`, `assigned`,
`priority` (`Very High` red, `High` orange, `Low` blue, `Very Low` light blue; `Medium` and
other names draw no colour), `label` and `icon`, in flow style on one line or as `key: value`
lines. `kanban.sectionWidth` and `kanban.ticketBaseUrl` (`#TICKET#` is replaced; the ticket
becomes a link) come from front matter or `%%{init}%%`. As in Mermaid, a line indented less
than the first column is "Items without section detected", a `shape` key must be lowercase,
and `::icon(...)` and `:::class` are recorded but not drawn.

The SVG uses Mermaid's geometry: columns 205px apart (200px wide), cards 185px wide with
text wrapped at 175px, 24px per text line, 5px between cards. Line breaks are found by
summing Trebuchet MS advances (Mermaid's first font), including `white-space: break-spaces`
behaviour, not by measuring in a browser. Colours come from the theme. See
[Known differences](known-differences.md#kanban-boards).

### ASCII Kanban Boards

Mermaid has no text mode for kanban boards, and its columns would run off a terminal after
three or four, so the ASCII output is this library's own design: one framed block per
column, stacked, with boxed cards.

```text
┌──────────────────────────────┐
│        Ready for test        │
├──────────────────────────────┤
│ ┌─ High ───────────────────┐ │
│ │ Create parsing tests     │ │
│ │ MC-2038     K.Sveidqvist │ │
│ └──────────────────────────┘ │
└──────────────────────────────┘
```

- Cards share one width (the widest content, up to 40 columns; longer text wraps).
- `priority` is named in the card's top border; `ticket` and `assigned` share a row.

## User journeys

`journey` follows [Mermaid's syntax](https://mermaid.ai/open-source/syntax/userJourney.html)
and its renderer's geometry, read from `mermaid@12.3.0`.

```mermaid
journey
    title My working day
    section Go to work
      Make tea: 5: Me
      Go upstairs: 3: Me
      Do work: 1: Me, Cat
    section Go home
      Go downstairs: 5: Me
      Sit down: 5: Me
```

Supported: `title`, `section`, tasks written `Name: score: Actor, Actor` (the
actors are optional), `%%` comments, `accTitle` and `accDescr`. As in Mermaid, a
`#` starts a comment, `;` is not a separator (it is a syntax error), a task
needs its `: score` on the same line, the score is `Number()` of the text
(so `0`, `6` and `7.5` are drawn off the 1-5 scale, and a non-numeric score
draws a straight mouth), actors are listed sorted, and tasks written before the
first `section` get no section bar. A bare `journey` is valid: just the axis.

The SVG uses Mermaid's geometry: tasks 200px apart in 150x50 boxes, section bars
spanning their tasks, a dashed line per task down to y=450 with a face at
`300 + (5 - score) * 30` (smile above 3, straight at 3, sad below), a dot per
actor on the box, an actor legend whose labels wrap at 360px, and seven
section colours that cycle. Colours come from the theme, not Mermaid's fixed
palette. See [Known differences](known-differences.md#user-journeys).

### ASCII User journeys

Mermaid has no text mode for journeys, and its score-height columns would run
off a terminal, so the ASCII output is this library's own: the same content
listed row by row.

```text
         My working day

  Actors: Cat, Me

  [Go to work]
    :)  5  Make tea       Me
    :|  3  Go upstairs    Me
    :(  1  Do work        Me, Cat

  [Go home]
    :)  5  Go downstairs  Me
    :)  5  Sit down       Me
```

- Each task shows a face (`:)` above 3, `:|` at 3, `:(` below 3), its score, its
  name and its actors. A `section` is a `[name]` row; headings and faces use the
  theme accent.
- `accTitle` and `accDescr` are not printed.

## Requirement Diagrams

`requirementDiagram` follows [Mermaid's syntax](https://mermaid.ai/open-source/syntax/requirementDiagram.html)
and its renderer's layout. `pnpm run requirement:oracle` compares the gallery samples
box by box with `mermaid@12.3.0`; mermaid 12.2.0 (what the pin and mermaid.live ran when checked)
reads the same sources the same way.

```mermaid
requirementDiagram

    requirement test_req {
    id: 1
    text: the test text.
    risk: high
    verifymethod: test
    }

    element test_entity {
    type: simulation
    }

    test_entity - satisfies -> test_req
```

Supported: the six requirement kinds (`requirement`, `functionalRequirement`,
`interfaceRequirement`, `performanceRequirement`, `physicalRequirement`,
`designConstraint`) with `id`, `text`, `risk` (`low`, `medium`, `high`) and
`verifymethod` (`analysis`, `demonstration`, `inspection`, `test`); `element`
with `type` and `docref`; the seven relationships (`contains`, `copies`,
`derives`, `satisfies`, `verifies`, `refines`, `traces`) written `a - r -> b` or
`b <- r - a`; `direction TB | BT | LR | RL`; `classDef`, `class`, `style` and
`:::`; `%%` comments, `accTitle`, `accDescr` and a front matter `title`.

The grammar is stricter than it looks, and this parser is as strict as
`mermaid@12.3.0`: a `{` ends its line and every property sits on its own line, an
unquoted name or value stops at `: , { < > - =` (so `text: a-b` and `text: a, b`
are errors; quote them), an unquoted name or value that starts with a keyword
(`text: test suite`, `requirement element`) is an error, and a relationship to a
name that was never declared is an error. A name written twice keeps its first
definition.

The SVG uses Mermaid's box geometry: a `<<Type>>` row, the bold name, a divider
20px lower and then the `ID:`, `Text:`, `Risk:` and `Verification:` rows (an
element's `Type:` and `Doc Ref:`), 24px per row with 10px of padding, boxes sized
from the text with Trebuchet MS advances and kerning, `contains` as a solid line
with a circle-plus at the container and every other relationship as a dashed
arrow with its `<<label>>`. Layout is ELK (`registerElk`, as for ER and class
diagrams); with the default look it agrees with Mermaid's box positions and
drawing size on the gallery samples. Colours come from the theme. See
[Known differences](known-differences.md#requirement-diagrams).

### ASCII Requirement Diagrams

Mermaid has no text mode for requirement diagrams, so the ASCII output is this
library's own: the same boxes and labelled lines on the flowchart grid, with a
blank row where the SVG has a divider, relationships dotted with an arrowhead and
`contains` solid with a `●` (`o` in ASCII mode) at the container.

```text
┌──────────────────────┐
│                      │
│                      │
│     <<Element>>      │
│     test_entity      │
│                      │
│   Type: simulation   │
│                      │
└───────────┬──────────┘
            ┆
            ┆
      <<satisfies>>
            ┆
            ▼
┌──────────────────────┐
│                      │
│   <<Requirement>>    │
│       test_req       │
│                      │
│ ID: 1                │
│ Text: the test text. │
│ Risk: High           │
│ Verification: Test   │
│                      │
└──────────────────────┘
```

## Git graphs

`gitGraph` follows [Mermaid's syntax](https://mermaid.ai/open-source/syntax/gitgraph.html)
and its renderer's geometry. `pnpm run gitgraph:oracle` compares the gallery samples
with `mermaid@12.3.0` (branch lines and label boxes, arrow routes, commit symbols,
commit labels, tags and the drawing size); 12.2.0 (what the pin and mermaid.live ran when checked)
scores the same on every sample.

```mermaid
gitGraph
   commit id: "init"
   commit id: "docs"
   branch develop
   checkout develop
   commit id: "feature-a"
   commit id: "feature-b"
   checkout main
   merge develop id: "release-1"
   commit id: "hotfix"
```

Supported: `gitGraph`, `gitGraph LR:` (the default), `gitGraph TB:` and `gitGraph BT:`;
`commit` with `id:`, `msg:` (or a bare string), any number of `tag:` and
`type: NORMAL | REVERSE | HIGHLIGHT` in any order; `branch <name> [order: N]` (a name may
contain `/`, `.` and `-`, or be a quoted string); `checkout` / `switch`; `merge` with
`id:`, `tag:` and `type:`; `cherry-pick id: "…" [tag: "…"] [parent: "…"]`; `title`,
`accTitle`, `accDescr` and `%%` comments. The `gitGraph` config block of `%%{init}%%`
and front matter is read for `mainBranchName`, `mainBranchOrder`, `showCommitLabel`,
`showBranches`, `rotateCommitLabel`, `parallelCommits`, `titleTopMargin` and
`diagramPadding`. The errors are Mermaid's:
a branch that exists, a `checkout` of one that does not, a `merge` of a branch into
itself, with no commits, with the same head or reusing an id, and a `cherry-pick` of a
commit on the current branch or of a merge without `parent:`.

The SVG ports Mermaid's renderer: commits 50px apart (40 plus 10), branches 90px apart
with rotated labels (50 without), the same arrow routes and rerouting lanes, the same
symbols (a ring for a merge, a cross for `REVERSE`, a square for `HIGHLIGHT`, the
cherry for a pick) and the same tag boxes. Text widths are summed Trebuchet MS
advances, not measured in a browser. Colours come from the theme (the accent and its
series shades), eight to a cycle as in Mermaid. See
[Known differences](known-differences.md#git-graphs).

### ASCII Git graphs

Mermaid has no text mode for git graphs, and its commit labels would run off a terminal
after a dozen commits, so the ASCII output is this library's own design: the layout of
`git log --graph`, one row per commit and one column per branch, for all three
orientations.

```text
main  develop
●     ┆   init
●     ┆   docs
├─────●   feature-a
│     ●   feature-b
◎─────╯   release-1
●     ┆   hotfix
```

- Columns follow Mermaid's branch order (`order:`, then creation); the name is written
  over its column (under it in `BT`). A branch is dotted (`┆`) before its first
  commit and `showBranches: false` removes the names and the dotted lines.
- A commit is `●` (`*` in ASCII mode), `✕` reverse, `◆` highlight, `◎` merge or
  `○` cherry-pick. A branch's first commit joins the commit it forked from with
  `├──`; a merge or pick joins the commit it took from with `──╯`.
- The row's text is the commit id (none with `showCommitLabel: false`; a merge has one
  only when it was given an `id:`, a pick never) then the tags in brackets.
- `LR` and `TB` read downward, oldest first. `BT` reads upward, newest first as `git log`
  prints it. `parallelCommits` is not drawn: every commit has its own row.
- Lanes are painted in the SVG palette; the title is centred over the graph.

## Radar charts

`radar-beta` follows [Mermaid's syntax](https://mermaid.ai/open-source/syntax/radar.html)
and its renderer's geometry. `pnpm run radar:oracle` compares the gallery samples and
some edge cases with `mermaid@12.3.0`: the frame, every ring, spoke, label, curve, legend
row and the title agree to 0.01px. The parser is checked against Mermaid's own on 87
sources (`pnpm run radar:parser-fixture` rebuilds the record).

```mermaid
radar-beta
  title Grades
  axis m["Math"], s["Science"], e["English"], h["History"], g["Geography"], a["Art"]
  curve a["Alice"]{85, 90, 80, 70, 75, 90}
  curve b["Bob"]{70, 75, 85, 80, 90, 85}
  max 100
  min 0
```

Supported: `radar-beta` and `radar-beta:`, `title`, `axis` lists with optional `["label"]`s,
`curve` lists written as plain values or as `axis: value` entries (in any order, one per
axis), the options `showLegend`, `ticks` (at most 32), `max`, `min` and `graticule`
(`circle` or `polygon`), `%%` comments, `accTitle` and `accDescr`. As in Mermaid,
`axis a,` followed by a newline is an error, a value is `12` or `1.5` (no sign,
exponent or leading zero), an identifier cannot be a keyword or start with `true`,
`false`, `circle`, `polygon` or `title`, a curve with the wrong number of values is
not drawn (but is listed in the legend), `max` defaults to the largest value of any
curve, and values outside `min` and `max` are clipped to the ring or the centre.

The SVG uses Mermaid's geometry: a 600px chart in 50px margins (a 700 x 700 viewBox),
axis 0 pointing up and the rest clockwise, labels 1.05 radii out, circular curves drawn as
closed bezier curves with tension 0.17 and polygonal ones with straight edges, and a
legend of 12px swatches in the top right. Colours come from the theme (the accent and its
series shades). See [Known differences](known-differences.md#radar-charts).

### ASCII Radar charts

Mermaid has no text mode for radar charts and a polar grid cannot be drawn legibly in a
character grid, so the ASCII output is this library's own design: a group of bars per axis,
one bar for each curve, under a ruler with a mark for every ring.

```text
                           Grades

                0                                    100
                ├───────┬───────┬───────┬───────┬───────┤
  Math      Alice ██████████████████████████████████······  85
            Bob   ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓············  70
```

- Bars use the same mapping as the SVG radius (clipped to `min` .. `max`), and the value
  written is printed after the bar. A curve keeps its fill and colour by position in the
  source, as `radarCurve-N` does.
- Curve names are shown unless `showLegend false`; both graticules look the same.
- `accTitle` and `accDescr` are not printed.

## Packet Diagrams

`packet` (and its older header `packet-beta`) follows [Mermaid's syntax](https://mermaid.ai/open-source/syntax/packet.html)
and its renderer's geometry. The SVG output agrees element by element with
`mermaid@12.3.0` (`__tests__/packet-agreement.test.ts` replays 18 renders of it).

```mermaid
packet
title TCP Packet
0-15: "Source Port"
16-31: "Destination Port"
32-63: "Sequence Number"
```

Supported: `0-15: "label"` ranges, `106: "label"` single bits, `+8: "label"` bit
counts, `title`, `%%` comments, `accTitle` and `accDescr`, and the `packet`
config keys `rowHeight`, `bitWidth`, `bitsPerRow`, `paddingX`, `paddingY`,
`showBits` and `bitOrder` (`descending` mirrors each row so the highest bit is
on the left, new in Mermaid 12.3.0), set through `%%{init}%%` or front matter.
As in Mermaid, fields must be contiguous from bit 0 and each one ends its line,
labels are quoted (single or double quotes, backslash escapes), a field may
follow the header on its line, a zero-width `+0` or `end < start` is an error,
a field crossing a row is cut at the boundary and repeated (label included) on
each row, and at most 10000 rows are kept. A bare `packet` is valid.

The SVG uses Mermaid's geometry (rows `rowHeight + paddingY` apart, boxes
`bits * bitWidth - paddingX` wide, 10px bit numbers above the boxes, the title
under the last row) and the theme's colours. See
[Known differences](known-differences.md#packet-diagrams).

### ASCII Packet Diagrams

Mermaid has no text output for packets, so this is this library's own drawing:
each field is a box with shared borders, its first and last bit on the top line
and its label centred under them. A box is 2 columns per bit (3 for a long
label if the row still fits in 120 columns); a label wider than its box ends in
`…` (`~` in ASCII mode), and a number that does not fit is dropped.

````text
                                           TCP Packet
┌───────────────────────────────────────────────┬───────────────────────────────────────────────┐
│0                                            15│16                                           31│
│                  Source Port                  │               Destination Port                │
├───────────────────────────────────────────────┴───────────────────────────────────────────────┤
│32                                                                                           63│
│                                        Sequence Number                                        │
└───────────────────────────────────────────────────────────────────────────────────────────────┘

## Requirement Diagrams

`requirementDiagram` follows [Mermaid's syntax](https://mermaid.ai/open-source/syntax/requirementDiagram.html)
and its renderer's layout. `pnpm run requirement:oracle` compares the gallery samples
box by box with `mermaid@12.3.0`; mermaid 12.2.0 (what the pin and mermaid.live ran when checked)
reads the same sources the same way.

```mermaid
requirementDiagram

    requirement test_req {
    id: 1
    text: the test text.
    risk: high
    verifymethod: test
    }

    element test_entity {
    type: simulation
    }

    test_entity - satisfies -> test_req
````

Supported: the six requirement kinds (`requirement`, `functionalRequirement`,
`interfaceRequirement`, `performanceRequirement`, `physicalRequirement`,
`designConstraint`) with `id`, `text`, `risk` (`low`, `medium`, `high`) and
`verifymethod` (`analysis`, `demonstration`, `inspection`, `test`); `element`
with `type` and `docref`; the seven relationships (`contains`, `copies`,
`derives`, `satisfies`, `verifies`, `refines`, `traces`) written `a - r -> b` or
`b <- r - a`; `direction TB | BT | LR | RL`; `classDef`, `class`, `style` and
`:::`; `%%` comments, `accTitle`, `accDescr` and a front matter `title`.

The grammar is stricter than it looks, and this parser is as strict as
`mermaid@12.3.0`: a `{` ends its line and every property sits on its own line, an
unquoted name or value stops at `: , { < > - =` (so `text: a-b` and `text: a, b`
are errors; quote them), an unquoted name or value that starts with a keyword
(`text: test suite`, `requirement element`) is an error, and a relationship to a
name that was never declared is an error. A name written twice keeps its first
definition.

The SVG uses Mermaid's box geometry: a `<<Type>>` row, the bold name, a divider
20px lower and then the `ID:`, `Text:`, `Risk:` and `Verification:` rows (an
element's `Type:` and `Doc Ref:`), 24px per row with 10px of padding, boxes sized
from the text with Trebuchet MS advances and kerning, `contains` as a solid line
with a circle-plus at the container and every other relationship as a dashed
arrow with its `<<label>>`. Layout is ELK (`registerElk`, as for ER and class
diagrams); with the default look it agrees with Mermaid's box positions and
drawing size on the gallery samples. Colours come from the theme. See
[Known differences](known-differences.md#requirement-diagrams).

### ASCII Requirement Diagrams

Mermaid has no text mode for requirement diagrams, so the ASCII output is this
library's own: the same boxes and labelled lines on the flowchart grid, with a
blank row where the SVG has a divider, relationships dotted with an arrowhead and
`contains` solid with a `●` (`o` in ASCII mode) at the container.

```text
┌──────────────────────┐
│                      │
│                      │
│     <<Element>>      │
│     test_entity      │
│                      │
│   Type: simulation   │
│                      │
└───────────┬──────────┘
            ┆
            ┆
      <<satisfies>>
            ┆
            ▼
┌──────────────────────┐
│                      │
│   <<Requirement>>    │
│       test_req       │
│                      │
│ ID: 1                │
│ Text: the test text. │
│ Risk: High           │
│ Verification: Test   │
│                      │
└──────────────────────┘
```

## Sankey diagrams

`sankey-beta` (or `sankey`) follows [Mermaid's syntax](https://mermaid.ai/open-source/syntax/sankey.html)
and its renderer's layout, which is [d3-sankey](https://github.com/d3/d3-sankey)'s. Checked
against `mermaid@12.3.0` (the pin, 12.2.0, lays the same sources out identically).

```mermaid
sankey-beta

Agricultural 'waste',Bio-conversion,124.729
Bio-conversion,Liquid,0.597
Bio-conversion,Solid,26.862
Bio-conversion,Gas,280.322
Bio-conversion,Losses,3
```

Supported: `source,target,value` rows (a field may be quoted to hold commas, with
`""` for a quote), `%%` comments, and the `sankey` init keys `linkColor`
(`gradient`, `source`, `target` or a CSS colour), `nodeAlignment` (`justify`,
`left`, `right`, `center`), `showValues`, `prefix`, `suffix`, `labelStyle`
(`legacy`, `outlined`), `width`, `height`, `nodeWidth`, `nodePadding` and
`nodeColors`. As in Mermaid, names are printable ASCII only (even inside
quotes), the header must be alone on its line, a row has exactly three
non-empty fields, a node linked back to itself (directly or through others) is
a "circular link" error, and a repeated pair stays two links. `accTitle` and
`accDescr` lines are accepted (as the SVG's name and description) and not printed;
Mermaid's sankey grammar rejects them. See Known differences for colours and values
that cannot be drawn.

The SVG uses d3-sankey's layout ported to TypeScript (same iteration, same
numbers) and Mermaid's drawing: bars, labels beside them with the value on the
same line, then the ribbons, each a stroked cubic path as wide as its flow
(never under 1px). The viewBox is the bounding box of the drawing, so long
labels widen it, as there. Colours come from the theme (the accent and its
series shades, one per node) instead of Mermaid's Tableau palette. See
[Known differences](known-differences.md#sankey-diagrams).

### ASCII sankey diagrams

Mermaid has no text mode for sankey diagrams and ribbons do not survive a
character grid, so the ASCII output is this library's own design: each source
node once, with a row per outgoing flow whose bar is that flow's share of the
largest one.

```text
Agricultural 'waste'  124.73
  └─▶ Bio-conversion  ████████▏              124.73
Bio-conversion  310.78
  ├─▶ Liquid          ▏                         0.6
  ├─▶ Solid           █▏                      26.86
  ├─▶ Gas             ████████████████████   280.32
  └─▶ Losses          ▏                           3
```

- Node values are the larger of the incoming and outgoing totals, as in the
  SVG, written with `prefix` and `suffix`; `showValues: false` leaves all
  numbers out. A positive flow always gets at least a thin bar (`▏`, `|` in
  ASCII mode).
- Bars use the theme accent. A cycle throws "circular link", as the SVG does.

## Treemap diagrams

`treemap-beta` (or `treemap`) follows [Mermaid's syntax](https://mermaid.ai/open-source/syntax/treemap.html)
and its renderer's layout, which is [d3-hierarchy](https://d3js.org/d3-hierarchy/treemap)'s
squarified treemap. Checked against `mermaid@12.3.0` (read from its source and rendered headless).

```mermaid
treemap-beta
"Products"
    "Electronics"
        "Phones": 800
        "Laptops": 600
    "Clothing"
        "Men": 300
        "Women": 400
"Services": 200
```

Supported: indented rows (a quoted name alone is a section, `"Name": value` a leaf; `,` also
separates and a value may hold commas, `1,500.5`), single or double quotes, `title`,
`classDef name styles;` with `:::name` after a section's name or a leaf's value, and `%%`
comments. As in Mermaid, a depth is the length of the blank run before a name, a leaf never
holds children, siblings sort by value (largest first), a section's value is the sum of its
leaves, a section with no children is a leaf of value 0, and a bare word, `;`, a negative value
or an indented trailing comment is a parse error. A `classDef` applies `fill`, `stroke` and
`stroke-width` to the cell and `color` to its text; other properties and the `treemap` init
keys (`padding`, `nodeWidth`, `nodeHeight`, `showValues`, `valueFormat`, `diagramPadding`) are
not read yet, so the canvas is always Mermaid's default 1000 x 400. See
[Known differences](known-differences.md#treemap-diagrams).

The SVG ports d3's layout (same squarify, padding and rounding, so cells land on the same
pixels) and Mermaid's drawing: a header and body per section, then the leaf cells, with labels
fitted by shrinking the font and dropping what does not fit. `pnpm run treemap:oracle` compares
cell positions, shown labels and the viewBox with real mermaid.js.

### ASCII treemap diagrams

Mermaid has no text mode for treemaps and nested rectangles sized by area do not survive a
character grid, so the ASCII output is this library's own design: the tree as an indented
list, largest first, each row with its total and a bar for its share of the whole treemap.

```text
Products        2,100  ██████████████████
├─ Electronics  1,400  ████████████
│  ├─ Phones      800  ██████▏
│  └─ Laptops     600  █████
└─ Clothing       700  ██████
   ├─ Women       400  ███
   └─ Men         300  ██▏
Services          200  █▏
```

- A bar is the node's share of the grand total across 20 cells, and a positive value always
  gets at least a thin bar (`▏`, `|` in ASCII mode); a zero value gets none.
- A `title` is centred above the list; `accTitle` and `accDescr` are not printed.

## Ishikawa diagrams

`ishikawa` (or `ishikawa-beta`) follows [Mermaid's syntax](https://mermaid.ai/open-source/syntax/ishikawa.html)
and its renderer's layout. `pnpm run ishikawa:oracle` compares the gallery samples and
a set of edge cases with `mermaid@12.3.0`: element order and count, all text, every
bone's vector and every y relative to the spine agree exactly; x positions and the
frame follow text widths, so they agree within a few percent (see
[Known differences](known-differences.md#ishikawa-fishbone-diagrams)).

```mermaid
ishikawa-beta
    Blurry Photo
    Process
        Out-of-focus
        Shutter speed too slow
    User
        Shaky hands
        Wrong settings
    Equipment
        Dirty lens
        Low-end sensor
```

Supported: the first line under the header is the effect (the head); each line
indented by the same amount under it is a category, and anything indented deeper
is a cause of the line above it, to any depth. Categories alternate above and
below the spine, the first pair nearest the head; a cause one level down hangs
from its parent bone as a slanted bone, the next as a stub again. `<br>` breaks a
label, a long cause wraps at 15 characters and a long effect in the head, `%%`
comment lines and blank lines are skipped, except that a blank line directly before the effect
is an error, as in Mermaid. `ishikawa.diagramPadding` is read.
`look: handDrawn` draws rough strokes with `handDrawnSeed` (SVG); the hachure fill of the head and label boxes is not drawn.

### ASCII Ishikawa diagrams

Mermaid has no text mode for ishikawa diagrams, so the ASCII output is this
library's own: a fishbone on a character grid, the effect boxed at the right end
of the spine, categories (`[ Name ]`) alternating above (`╲`, `\` in ASCII mode)
and below (`╱`, `/`) it, and each cause on its own row joined to its bone by a
leader line. A cause one level down is marked with `└` and indented.

```text
        [ Equipment ]                   [ Process ]
Dirty lens ────╲       Out-of-focus ──────────╲
Low-end sensor ─╲      Shutter speed too slow ─╲      ┌──────────────┐
─────────────────┴───────────────────────┬──────┴────►│ Blurry Photo │
                       Shaky hands ─────╱             └──────────────┘
                       Wrong settings ─╱
                                  [ User ]
```

## Event Modeling

`eventmodeling` follows [Mermaid's syntax](https://mermaid.ai/open-source/syntax/eventmodeling.html)
and its renderer's layout, read from `mermaid@12.3.0` and `@mermaid-js/parser@2.0.1`.
`pnpm run eventmodeling:oracle` compares the gallery samples lane by lane, box by box and
arrow by arrow with `mermaid@12.3.0`.

```mermaid
eventmodeling
tf 01 ui CartScreen
tf 02 cmd AddItem { description: string }
tf 03 evt ItemAdded
tf 04 rmo CartItems
tf 05 ui CartPage
```

Supported: `tf` / `timeframe` and `rf` / `resetframe` (a reset frame draws no arrow from the
frame before it), a frame number of one to three digits, the entity types `ui`,
`pcr` / `processor`, `cmd` / `command`, `rmo` / `readmodel` and `evt` / `event`, and a
`Namespace.Name` identifier. `->> NN` points a frame at the named earlier frames instead of
the nearest earlier frame of another swimlane. Data follows a frame as inline `{ ... }`,
`"..."` or `'...'` (with an optional `` `json` `` type prefix) or as `[[Name]]` pointing at a
`data Name { ... }` block. `entity`, `note` and `gwt` statements parse and, as in Mermaid
12.3.0, draw nothing. As in Mermaid, `title`, `accTitle` and `accDescr` are syntax errors,
keywords are lowercase, a repeated frame number is "Duplicate event modeling frame ID", and
an unknown `->>` target, a source of the wrong kind or a missing `data` block is ignored
without an error.

The SVG uses Mermaid's geometry: boxes at least 80px (at most 450px wide), lanes 10px
apart, boxes overlapping their predecessor's right edge, 19px per text line. Text widths are
Trebuchet MS bold advances plus kerning, not a browser measurement. See
[Known differences](known-differences.md#event-modeling).

### ASCII Event Modeling

Mermaid has no text mode for event models, so the ASCII output is this library's own, but it
keeps the form of Mermaid's drawing: swimlanes are horizontal bands named in the left margin,
time runs left to right, and each frame is a box in its lane with its entity type in the top
border. Mermaid overlaps neighbouring boxes; a character grid cannot, so each frame takes the
next column.

```text
UI/Automation        ┌─ ui ──┐
                     │ Cart  ├───────────┐
                     └───────┘           │
                                         │
─────────────────────────────────────────│───────
                                         ▼
Command/Read Model                ┌─ command ──┐
                                  │ Add        │
                                  └────────────┘
```

- An arrow leaves the right side of its source and turns down (or up) into the top (or
  bottom) of its target; in one lane it runs into the target's left side. It runs behind any
  box it passes.
- Text wraps at 24 columns; data is listed under the name.
- Frames that share a namespace share one lane.

## Wardley maps

`wardley-beta` follows [Mermaid's syntax](https://mermaid.ai/open-source/syntax/wardley.html)
and its renderer's geometry. `pnpm run wardley:oracle` compares the gallery samples and some
edge cases with `mermaid@12.3.0`: the viewBox and every line, circle, rectangle, path and text
agree to 0.01px (the width of the annotations box, which Mermaid measures in the browser,
within 10%). The parser accepts and rejects the same 46 probe sources as Mermaid's own
(`packages/mermaid-parser/src/__tests__/wardley-parser.test.ts`).

```mermaid
wardley-beta
  title Tea Shop
  anchor Business [0.95, 0.63]
  anchor Public [0.95, 0.78]
  component Cup of Tea [0.79, 0.61] label [-85, 7]
  component Cup [0.73, 0.78]
  component Tea [0.63, 0.81]
  component Hot Water [0.52, 0.80]
  component Water [0.38, 0.82]
  component Kettle [0.43, 0.35] label [-57, 4]
  evolve Kettle 0.62
  component Power [0.10, 0.71] label [-27, 20]
  Business -> Cup of Tea
  Public -> Cup of Tea
  Cup of Tea -> Cup
  Cup of Tea -> Tea
  Cup of Tea -> Hot Water
  Hot Water -> Water
  Hot Water -> Kettle
  Kettle -> Power
```

Supported, one statement per line: `title`, `size [w, h]`, `evolution A@0.2 -> B@0.5 / C -> ...`,
`anchor`, `component` (with `label [dx, dy]`, `(build)`, `(buy)`, `(outsource)`, `(market)` and
`inertia`), links (`->`, `-->`, `-.->`, `>`, the flow ports `+>` `+<` `+<>` and `+'text'>` arrows,
and a `; label`), `evolve`, `pipeline ... { component ... [evolution] }`, `note`, `annotations`,
`annotation`, `accelerator`, `deaccelerator`, `%%` comments, `accTitle` and `accDescr`. As in
Mermaid, a coordinate is a decimal (`0.5`, not `.5` or `50`), read as a fraction of the chart up
to 1 and as a percentage above it, a bare keyword is not a name, a name starts with a letter
or `_` (or is quoted), and `[visibility, evolution]` is the order of the two numbers.

The SVG uses Mermaid's geometry: a 900 x 600 canvas (or `size`) with 48px padding, the stage
labels under the evolution axis (the four default stages, or the `evolution` stages and their
`@` boundaries), and every element projected from its percentages. Colours come from the theme.
See [Known differences](known-differences.md#wardley-maps).

### ASCII Wardley maps

Mermaid has no text mode for Wardley maps, so the ASCII output is this library's own design:
the same axes on a 72 x 22 character grid.

```text
                                Tea Shop

Visibility
│                  ┊                 ┊                ┊
│                  ┊                 ┊    Business   Public
│                  ┊                 ┊      ●╲Cup of Tea
│                  ┊      ●╲Kettle┄┄┄┄┄┄┄┄┄┄┄▸        ┊    ● Water
└──────────────────┴─────────────────┴────────────────┴──────────────────
       Genesis         Custom Built        Product         Commodity  Evolution
```

- A component is `●` with its name, an anchor is its name alone, and `(buy)` and the other
  strategies follow the name; `inertia` adds `┃`. A pipeline is a box round its components with
  the parent `□` above it. Links are straight lines, dotted for `-.->`, with an arrowhead for a
  flow; `evolve` is a dotted arrow towards the target.
- Annotations are `(n)` marks, listed under the map when the diagram has an `annotations [x, y]`
  line; accelerators and deaccelerators are `>>` and `<<` before their name.
- `size` sets the grid's height (72 columns wide, 22 rows for the default 900 x 600 chart) and a
  `label [dx, dy]` offset moves the label by that many pixels, in grid cells; the pipeline's dotted join is SVG only.
- `accTitle` and `accDescr` are not printed.

## Use case diagrams

`usecase-beta` follows [Mermaid's syntax](https://mermaid.ai/open-source/syntax/useCaseDiagram.html).
Mermaid 12.3.0 detects only the `usecase-beta` header (`usecase` and `useCaseDiagram` are not
diagrams there either). `pnpm run usecase:oracle` renders the gallery samples in
`mermaid@12.3.0`: node sizes and text and every relationship (order, label, dotted or solid,
which boxes it joins) agree. Box positions and the drawing size are reported, not gated:
Mermaid lays the diagram out with dagre and this library with ELK. The parser is checked
against Mermaid's own on 117 sources (`pnpm run usecase:parser-fixture` rebuilds the record).

```mermaid
usecase-beta
    actor Admin
    actor Customer
    systemBoundary Shop
        Browse
        Checkout
        Pay[Pay by card]
    end
    Customer --> Browse
    Customer --> Checkout
    Checkout ..> : include Pay
    Admin --"manages"--> Browse
    note for Checkout "needs login"
```

Supported: `actor` lists (`actor A, B(Label), "Quoted name"`), use cases (`Name`, `Name(label)`
as an ellipse, `Name[label]` as a rectangle, a quoted name), `systemBoundary Name(title) … end`
holding actors and use cases, `direction`, associations (`-->`, `<--`, `--`, with a label as
`-- text -->` or `--"text"-->`), `..> : include` and `..> : extend` between use cases, `--|>`
generalization between two actors or two use cases, `note for Id "text"`, `%%` comment lines and
`accTitle`/`accDescr` (the accessible name is not drawn). As in Mermaid a statement is one
line, a name that is both an actor and a use case is an error, and a boundary cannot nest.

Not supported yet, each an error saying so: `@{ ... }` metadata (actor `type`/`icon`/`business`,
use case `business`), `<<stereotype>>`, `:::class`, `classDef`/`class`/`style`, `json` nodes,
`--o`/`--x` markers, `id@` edge ids and markdown strings (tracked in
[#3131](https://github.com/dfadler/zombie-mermaid/issues/3131)). The SVG
uses this library's theme colours, not Mermaid's purple and yellow.

ASCII draws an actor as a box holding a three-line stick figure over its name, a use case as
a rounded box, a boundary as a titled frame and a generalization head as `▷`.

## Block diagrams

`block` and `block-beta` follow [Mermaid's syntax](https://mermaid.ai/open-source/syntax/block.html)
and its grid layout. `pnpm run block:oracle` compares every block's rectangle, its corner radius,
each link's path and label place, and the drawing size with `mermaid@12.3.0` on the gallery samples (all agree).

```mermaid
block-beta
  columns 3
  a["Alpha long label here"] b:2 c
  d e f
  block:grp:2
    columns 2
    x y z
  end
  space g
```

Supported in this first version: `columns N` / `columns auto`, blocks (`id`, `id["text"]`,
`id("text")` for rounded corners), `id:2` column spans, `space` and `space:N`, `block:id:N ... end`
groups with their own `columns` and the anonymous `block ... end`, `<br>` line breaks, `%%`
comments, `accTitle` / `accDescr` and front matter. As in Mermaid, every cell in a group takes the
size of the widest block (a block spanning N columns counts as 1/N of its width), a group grows
its children to fill it, and a repeated id changes the first block instead of adding one. A label
in `[ ]` or `( )` must be quoted.

Links join two blocks and declare them: `a --> b`, `a --- b`, `a ==> b` (thick), `a -.- b`
(dotted), `a --x b`, `a --o b`, `a <--> b` and `a -- "text" --> b`. As in Mermaid, a link is drawn
from the first block's centre through the midpoint to the second's, clipped to each block's edge,
so a link between two neighbours in a row folds back over itself. A link label must be quoted.

```mermaid
block-beta
  columns 3
  a space b
  c space d
  a --> b
  a -- "label" --> d
  c ==> d
  b -.- d
```

Styling: `classDef name fill:#f9f,stroke:#333,color:#fff` defines a class, `class a,b name` applies
it and `style a fill:#969,stroke-width:4px` styles one block (declare the block above its `style`).
`fill`, `stroke`, `stroke-width` and the other properties go on the block's rectangle, `color` on
its label; a `style` item replaces the same property from a class. `block.padding` (front matter
`config: block: padding: 20` or `%%{init: {"block": {"padding": 20}}}%%`, default 8) sets the space
between cells and inside each block. A markdown label (`["`**x**`"]`) is a parse error in
Mermaid 12.3.0, so it is one here.

Node shapes follow Mermaid's delimiters: `a("x")` round, `a(("x"))` circle, `a((("x")))` double
circle, `a{"x"}` diamond, `a{{"x"}}` hexagon, `a(["x"])` stadium, `a[["x"]]` subroutine,
`a[("x")]` cylinder, `a>"x"]` asymmetric, `a[/"x"/]` and `a[\"x"\]` leaning boxes, `a[/"x"\]` and
`a[\"x"/]` trapezoids. A pair of delimiters Mermaid has no shape for (`a("x"]`) is a square block,
as there. A block arrow is `a<["x"]>(right, down)`; the directions are `right`, `left`, `up`,
`down`, `x` (right and left) and `y` (up and down), and a block spanning columns stretches a
`right`-only or `left`-only arrow across them. As in Mermaid a direction is matched by its exact
text, so a space inside `(right down)` leaves `right ` meaning nothing and only `down` counts. The
polygons, the cylinder and the double circle grow to fill a cell wider than their label, the
circle, diamond, stadium and block arrow keep their own size in the middle of it, and a leaning
box or a double circle reaches past its cell the way Mermaid's does. A link is clipped to the
shape's own outline (a circle's rim, a polygon's edge, a cylinder's ellipse). Mermaid 12.3.0
crashes on a link to or from a diamond (`this.calcIntersect is not a function`); here it draws.

```mermaid
block-beta
  columns 4
  a["square"] b("round") c(["stadium"]) d[["subroutine"]]
  e[("cylinder")] f(("circle")) g{"diamond"} h{{"hexagon"}}
  i>"asymmetric"]
```

Colours follow the theme, see [Known differences](known-differences.md#block-diagrams).

### ASCII block diagrams

Mermaid has no text mode for block diagrams. A grid has a direct text form, so the output is
this library's own: every block is a box, all boxes in a group share one cell size as in the SVG,
and a `block ... end` group is a larger box around its cells.

```text
┌─────────┐ ┌─────────────────┐
│  Alpha  │ │        b        │
└─────────┘ └─────────────────┘
╭─────────╮ ┌─────────┐
│    c    │ │    d    │
╰─────────╯ └─────────┘
```

- Round blocks use `╭╮╰╯` corners (`+` in ASCII mode); `space` leaves its cell empty.
- Every other shape is the same box with the delimiters the flowchart renderer gives it: `◯` circle,
  `◎` double circle, `◇` diamond, `⌜⌝⌞⌟` hexagon, `(` `)` stadium, a second bar inside each side
  for a subroutine, a rim line under the top of a cylinder, `>` in the left side of an asymmetric
  block, `/` and `\` corners for the leaning boxes and trapezoids. A block arrow is a plain box
  with `▶` `◀` `▲` `▼` (`>` `<` `^` `v`) in the middle of each side it points to.
- Colours and `block.padding` are ignored (the box grid has fixed spacing).
- Cells are one column apart and touch vertically (a diagram with links leaves 4 columns and 2 rows
  between cells, more for a long link label); labels are centred in both directions.
- A link is a straight line in that room between blocks that share a row or a column, else one
  elbow (or, when a block is in the way of both elbows, a route down the gap beside the first
  block), and never overwrites a box; a link inside a group may cross the group's frame area. The end gets `▶` (`>`), `x` or `o`; `==` draws `═` / `║` and
  `-.-` `┄` / `┆`. Where two links would run over each other the first one drawn wins.
- Frames use the line colour, labels the foreground.

## Unsupported upstream diagram types

These Mermaid diagram types are not rendered; `renderMermaidSVG` and the CLI reject them with "Invalid mermaid header". Checked against `mermaid@12.2.0` (npm `latest`, 2026-10-13) by parsing each header with `mermaid.parse`. Support for these is tracked in [#2085](https://github.com/dfadler/zombie-mermaid/issues/2085).

| Type                               | Header                                                        |
| ---------------------------------- | ------------------------------------------------------------- |
| Tree view, Venn, Cynefin, Railroad | `treeView-beta`, `venn-beta`, `cynefin-beta`, `railroad-beta` |

## Accessibility

Every SVG diagram type gets `role="img"` on the root `<svg>`, so assistive
tech treats it as one image instead of a group whose node/edge labels get
announced individually and out of reading order.

```ts
renderMermaidSVG('graph TD\n  A --> B', {
  title: 'Flowchart: Build → Test → Ship',
})
```

`title` supplies the accessible name: `aria-labelledby` on the root points
at a `<title id="zm-title-N">` child holding the text — the standard
SVG/WAI-ARIA technique for naming inline SVG. The `zm-title-N` id is unique
per render call, so multiple diagrams inlined into one page never collide.
This library never invents a name on your behalf (a generated "flowchart
with 3 nodes" summary would be a confidently useless accessible name) — when
`title` is omitted the SVG still gets `role="img"`, but claims no name, the
same as an `<img>` with no `alt`.

Every diagram type reads Mermaid's `accTitle:` and `accDescr:` statements
([Mermaid docs](https://mermaid.js.org/config/accessibility.html)): put
`accTitle: text` and `accDescr: text` on one line, or `accDescr { ... }` over
several lines, anywhere after the header. `accTitle` becomes the accessible
name when the `title` option is not given (the option wins; for C4 the order is
option, `accTitle`, then the C4 `title`), and `accDescr` becomes a
`<desc id="zm-desc-N">` referenced by `aria-describedby`. The statements are
never drawn (except C4, where Mermaid 12.3.0 draws `accTitle` in the title slot,
replacing any `title`, in SVG and ASCII), and both are dropped when the diagram is
`decorative` (a decorative C4 still draws the `accTitle` text; only the accessible
name and description are omitted). ASCII output otherwise ignores them. The visible chart `title` of a pie chart is not used as its
accessible name.

For a diagram that's already described in surrounding prose, mark it
decorative instead of naming it:

```ts
renderMermaidSVG('graph TD\n  A --> B', { decorative: true })
```

This emits `aria-hidden="true"` in place of `role`/`aria-labelledby`/`<title>`,
and `title`, if also given, is ignored.

This is independent of the per-node/per-point `<title>` tooltips from
[Interactions](#interactions) (`click A "url" "Tooltip"`) and the XY chart's
`interactive` hover tips — those are unid'd `<title>` elements nested inside
each node/point's `<g>`, so they never collide with the root's generated id.

**A `click A "url"` link overrides both `role="img"` and `decorative`.** A
link renders as a real, focusable `<a href>` nested inside the SVG. Both
`role="img"` (which tells assistive tech to stop descending into children)
and `aria-hidden="true"` (which must never contain a focusable descendant,
per the WAI-ARIA spec) would make that link Tab-reachable but invisible to a
screen reader — so when any node has a link, the root gets no `role` at all,
regardless of what `title`/`decorative` asked for. `title` still applies if
given. See [issue #239](https://github.com/dfadler/zombie-mermaid/issues/239).

## ASCII Rendering

For terminal environments, CLI tools, or anywhere you need plain text, render to ASCII or Unicode box-drawing characters:

```typescript
import { renderMermaidASCII } from 'zombie-mermaid'

// Unicode mode (default) — prettier box drawing
const unicode = renderMermaidASCII(`graph LR; A --> B`)

// Pure ASCII mode — maximum compatibility
const ascii = renderMermaidASCII(`graph LR; A --> B`, { useAscii: true })
```

If you only need ASCII output, import from `zombie-mermaid/ascii` instead —
it never loads the SVG renderer or `elkjs`, the SVG layout engine (an optional
peer you register with `registerElk()`):

```typescript
import { renderMermaidASCII } from 'zombie-mermaid/ascii'
```

**Unicode output:**

```
┌───┐     ┌───┐
│   │     │   │
│ A │────►│ B │
│   │     │   │
└───┘     └───┘
```

**ASCII output:**

```
+---+     +---+
|   |     |   |
| A |---->| B |
|   |     |   |
+---+     +---+
```

### ASCII Options

```typescript
renderMermaidASCII(diagram, {
  useAscii: false,      // true = ASCII, false = Unicode (default)
  paddingX: 5,          // Horizontal spacing between nodes
  paddingY: 5,          // Vertical spacing (default 5; in LR and RL the gap between sibling nodes is paddingY - 1, minimum 1)
  boxBorderPadding: 1,  // Padding inside node boxes
  colorMode: 'auto',    // 'none' | 'auto' | 'ansi16' | 'ansi256' | 'truecolor' | 'html'
  theme: { ... },       // Partial<AsciiTheme> — override default colors
  hyperlinks: false,    // true = OSC 8 terminal hyperlinks for `click` hrefs
})
```

### ASCII terminal hyperlinks

A `click A "https://..."` directive normally has nowhere to go in text
output. With `hyperlinks: true`, each node whose `click` declared an
http/https/mailto/relative href gets its label wrapped in an
[OSC 8](https://gist.github.com/egmontkob/eb114294efbcd5adb1944c9f3cb5feda)
escape pair (`ESC ] 8 ; ; <url> ESC \` … `ESC ] 8 ; ; ESC \`), which
terminals that support it — iTerm2, WezTerm, kitty, Windows Terminal,
VTE-based terminals such as GNOME Terminal — render as a clickable link. The
sequences are zero-width: they never change layout, box drawing, or column
widths, and stripping them yields exactly the non-hyperlinked output.
Flowchart nodes and class-diagram class names are linked; `click ... call
fn()` bindings emit nothing, and unsafe schemes (`javascript:`, `data:`) are
dropped by the same filter the SVG renderer uses.

It is off by default, and the library does no terminal capability
detection: not every terminal or pager handles OSC 8 gracefully (`less`
needs `-R` and a recent version), so the caller decides. The option is
ignored in `colorMode: 'html'`, which is rendered by a browser rather than a
terminal. From the CLI, pass `--hyperlinks` alongside `--ascii`.

**Known limitations.** macOS's built-in Terminal.app has never implemented
OSC 8 — it silently swallows the escape sequences rather than rendering a
link, so a hyperlinked label looks identical to a plain one and clicking it
does nothing (verified against Terminal.app on macOS 26). It is not on the
list above; if links aren't clickable, check which terminal is actually in
use before assuming the renderer is broken. IDE-integrated terminals (VS
Code, and others built on the same terminal component) do support OSC 8, but
only for `http`/`https` hrefs — a `mailto:` or relative link may render with
link styling there without actually being clickable. See
[egmontkob's terminal-hyperlink support matrix](https://gist.github.com/egmontkob/eb114294efbcd5adb1944c9f3cb5feda)
for the current state across emulators.

### ASCII XY Charts

XY charts render to ASCII with dedicated chart-drawing characters:

- **Bar charts** — `█` blocks (Unicode) or `#` (ASCII mode)
- **Line charts** — Staircase routing with rounded corners: `╭╮╰╯│─` (Unicode) or `+|-` (ASCII)
- **Multi-series** — Each series gets a distinct ANSI color from the theme's accent palette
- **Legends** — Automatically shown when multiple series are present
- **Horizontal charts** — Fully supported with categories on the y-axis
- **Y-axis ticks** — The same ticks as the SVG, and as Mermaid.js: about 10 intervals at a step of 1, 2 or 5 times a power of ten. Without a `y-axis` range the axis spans the data's own minimum and maximum, so bars start at the data minimum; see [xychart-design.md](xychart-design.md#shipped-behavior-y-axis-ticks-and-the-y-axis-title)
- **Y-axis title** — Written one letter per row down the left edge in vertical charts (no rotation in a terminal), and as a centered line under the axis in horizontal charts

### ASCII Pie Charts

Mermaid has no text mode for pie charts, so the ASCII output is this
library's own design: one stacked bar, 50 cells wide, and a table beside it. `pie.legendPosition` puts the table
where mermaid 12.3.0 puts the legend (`right` by default, `left`, `top`,
`bottom`, or `center` on the bar's columns).
The numbers are the SVG renderer's.

```text
             Pets adopted by volunteers

                                                         █ Dogs    79%
[████████████████████████████████████████▓▓▓▓▓▓▓▓▓▒]     ▓ Cats    17%
                                                         ▒ Rats     3%
```

- **The bar** holds the slices at or above 1% of the total, in source order,
  sharing all 50 cells between them, as the SVG's drawn slices share the
  circle. Cells are rounded by largest remainder, so the segments always add
  up to 50, and every drawn slice gets at least one cell (with more than 50
  slices at 1% or more, the ones that lose out on the rounding get none).
- **The table** is the SVG legend: one row per slice, in source order, with
  `label [value]` under `showData` (the value printed as written). The
  percentage is the SVG's slice label, a whole number of the full total.
  A slice with no segment (under 1%, or left without a cell) has no
  percentage, and a `·` (`.` in ASCII mode) as its swatch.
- **Fills** tell segments apart: `█▓▒░` (Unicode) or `#=*+` (ASCII),
  cycling so that neighbouring segments always differ; each table swatch
  repeats its segment's fill. This holds in every colour mode, because two
  neighbouring palette shades can land on the same terminal colour
  (especially in `ansi16`).
- **Colour** uses the SVG palette, painted over the fills: the accent, then
  the XY chart series shades, repeating after 12.
- The title is centred over the bar. `accTitle` and `accDescr` are not
  printed (in the SVG they are the accessible name and description, not
  visible text).
- Long labels are never truncated or wrapped; the table widens to fit them,
  measured in terminal columns so CJK and emoji labels line up.
- A chart with no slices prints an empty bar.
