---
name: verify-ascii-terminal
description: |
  Produce the before/after screenshots a PR or issue description needs for
  an ASCII-rendering change. If the diff changes what the renderer emits
  (anything under packages/ascii-renderer/**, src/cli.ts's ASCII path,
  TERMINAL_ASCII_OPTS / applyWideCharWidths in
  __tests__/visual/helpers/terminal-panel.ts, or the ASCII baselines), the
  screenshot must be a real-terminal capture (via
  scripts/ascii-terminal-capture.sh), never a browser/HTML screenshot or a
  GUI terminal window (it steals focus). If the diff touches only the
  browser mockup (`.ascii-output` CSS in demo/styles.css, the chrome of
  packages/site/ascii-html.ts, the visual helpers, scripts/visual-diff.ts,
  `.ascii-panel` markup), a real-terminal capture would show nothing: run
  the four ascii-geometry/seams/legibility/crispness visual tests and attach
  before/after mockup screenshots labeled as browser mockups instead. Use
  this whenever a diff touches any of those files and you're about to attach
  visual-verification screenshots. Never substitute the Playwright
  visual-regression screenshots or scripts/visual-diff.ts's HTML report for
  a renderer-output change's PR screenshot: they render through an HTML
  approximation of a terminal (the ascii-terminal-overflow-scroll fix was a
  bug in that approximation's chrome).
metadata:
  version: '2.1.0'
  # Hidden from `npx skills add dfadler/zombie-mermaid`, which walks
  # `.claude/skills/` alongside the publishable `skills/` container. This is a
  # repo-internal dev workflow (it drives scripts/ascii-terminal-capture.sh and
  # assumes this checkout), not something to hand a skills.sh installer.
  internal: true
---

# Verify ASCII output in a real terminal — and screenshot that, not the browser mockup

## Why this exists

This library has two independent ASCII "renderers" a change can affect:

1. **The terminal itself** — `renderMermaidASCII` (`packages/ascii-renderer/src/index.ts`),
   consumed via the real CLI (`src/cli.ts` → `zombie-mermaid render --ascii`).
   Column widths, line-wrapping, and color all resolve against a real PTY:
   `detectColorMode()` (`packages/ascii-renderer/src/ansi.ts`) inspects `process.stdout.isTTY`,
   `COLORTERM`, and `TERM` to pick `truecolor`/`ansi256`/`ansi16`/`none`, and
   a real terminal gives every wide (CJK/emoji) glyph exactly two columns.
2. **The browser mockup** — `ascii-html.ts` / `demo/client.ts`'s
   `applyWideCharWidths`, which reimplement that column math as HTML
   (`<span style="width:Nch">`) inside a `.terminal-window` CSS shell
   (`__tests__/visual/helpers/terminal-panel.ts`) so the live demo and the
   Playwright visual-regression suite have something to screenshot without
   spawning a real terminal.

`ascii-html.ts`'s own header comment names the risk directly: _"A browser
gives \[a wide glyph] whatever the fallback font's advance happens to be"_ —
the HTML mockup can only _approximate_ real terminal geometry, not guarantee
it. The `ascii-terminal-overflow-scroll` fix (the branch that introduced
this skill) was a bug in that approximation's CSS, not in
`renderMermaidASCII` itself — proof the two can drift independently.
`scripts/visual-diff.ts`, the tool CONTRIBUTING.md points to for a
human-reviewable before/after **report during development**, renders ASCII
output through this same `ascii-html.ts` path — so it (and the Playwright
visual-regression baselines, which use the identical chrome) is fine for
iterating locally, but its screenshot must never be what ends up attached to
a PR/issue as ASCII visual-verification evidence: it never exercised a real
terminal on either side of the diff. **A plain `Bash` call doesn't fill that
gap either**: it's not a TTY, so `detectColorMode()` resolves to `'none'`
regardless of what a real user's terminal would show — you need an actual
PTY. And a real GUI terminal window (`open -a Terminal`, iTerm, etc.) isn't
the fix either: it takes focus away from whatever the human is doing, which
this repo's (and the global) CLAUDE.md both forbid as a side effect of a
task.

`scripts/ascii-terminal-capture.sh` resolves all three constraints at once:
it drives `renderMermaidASCII` inside a real PTY via
[`asciinema`](https://asciinema.org)'s headless recording mode (no
interactive terminal or GUI window required), then rasterizes that
recording to a PNG with [`agg`](https://github.com/asciinema/agg) — a real
font-shaping pipeline (the same one asciinema's own GIF exports use), not a
hand-rolled HTML approximation. Nothing is ever drawn on screen.

## Never open a GUI terminal, even when asked to

If the user says "just open Terminal and screenshot it" (or iTerm, Ghostty,
a browser window), the answer is still the headless capture in step 3 of the
Procedure: reply with the `scripts/ascii-terminal-capture.sh` command and
nothing that opens a window. Do not output, suggest, or hand back as an
option, as a fallback, or as a "what not to do" example, any command that
starts with `open -a`, any `osascript` invocation, or any other launcher that
brings a GUI app to the front. Naming them, even negated, puts them in the
reply as commands. If a launch is truly unavoidable, `open -g` or `open -j`
are the only allowed forms. Say in one prose sentence that the capture is
headless so no window opens.

## When to use

Before attaching before/after screenshots to a PR/issue (per the global
visual-verification requirement) whose diff touches any of the files listed
in this skill's `description`. First classify the diff:

- **Changes what the renderer emits** (ASCII output, CLI ASCII path,
  `TERMINAL_ASCII_OPTS`): follow the procedure below; the PR image must be
  the real-terminal capture.
- **Touches only the browser mockup** (`.ascii-output` CSS in
  `demo/styles.css`, `packages/site/ascii-html.ts` chrome, the visual
  helpers): a terminal prints the same thing before and after, so skip the
  capture. Run `__tests__/visual/ascii-geometry`, `ascii-seams`,
  `ascii-legibility` and `ascii-crispness` `.visual.test.ts`, and attach
  before/after mockup screenshots each labeled as a browser mockup, not a
  terminal (CLAUDE.md, "ASCII rendering changes").

Skip the skill for changes that only touch the SVG
renderer, layout math with no ASCII-specific path, or non-rendering code.

## One-time setup

```bash
brew install asciinema agg
brew install --cask font-jetbrains-mono
```

The default (agg) rasteriser also needs Python's Pillow to crop the PNG. Don't
ask anyone to install it: on a machine without it, set
`ASCII_RASTERISER=chromium` (below), which needs neither agg nor Pillow.

A real invocation of `scripts/ascii-terminal-capture.sh` checks what its path
needs (`asciinema`, `python3`, `tsx` via the project's own
`node_modules/.bin`, then `agg` and Pillow, or `node` for Chromium) before
recording anything, and fails fast with a clear
message naming whichever is missing, rather than a confusing failure partway
through. (`--help` on its own exits before that check runs — it doesn't
validate anything, just prints usage.)

The font install is not dependency-checked the way those are — `agg`
silently falls back to the next entry in its `--font-family` list
(`JetBrains Mono,Menlo,SF Mono,Consolas,DejaVu Sans Mono,Liberation Mono`,
in `scripts/ascii-terminal-capture.sh`) instead of erroring, so a missing
font produces no failure message at all. JetBrains Mono is listed first
deliberately — Menlo is a stock macOS font that's essentially always
present, so listing it first would make installing JetBrains Mono a no-op
on macOS. On a machine without JetBrains Mono, `agg` falls back to Menlo,
whose "swash" rendering backend draws box-drawing junction glyphs like `┬`
(used in actor-box bottom borders, e.g. `└─┬─┘`) with a visible notch/seam
artifact — the recorded `.cast`/`.txt`
output is unaffected, only the rasterized `.png` looks wrong. Install
JetBrains Mono before capturing, not after noticing a screenshot looks off.

**Alternative: `ASCII_AGG_RUNTIME=docker`.** Set this env var (needs `docker`
on PATH and a running daemon; no local `agg` binary or font install needed)
to run the `.cast` → `.gif` rasterization step inside agg's own
maintainer-published image (`ghcr.io/asciinema/agg`, built from
[agg's Dockerfile](https://github.com/asciinema/agg/blob/main/Dockerfile))
instead of a local `agg`. That image installs JetBrains Mono directly via
Debian's `fonts-jetbrains-mono` package — not a host bind-mount — so it
cannot hit the fallback described above at all. Verified in issue #552:
a docker-rasterized `.png` came out byte-identical (same MD5) to a
correctly-configured local-agg render of the same `.cast`, while a
deliberately font-incomplete render (font list missing JetBrains Mono)
reproduced the same notch artifact, confirming the containerized path
closes the failure mode rather than just moving it. `asciinema record`
itself still runs locally either way — it drives the real PTY this
script's own process is attached to, which a container can't do.

**Smooth lines: `ASCII_RASTERISER=chromium`.** agg draws the horizontal arm of
a box junction (`┼`, `├`) a pixel or more off the plain `─` bar, so an edge
that crosses a frame wall shows a small step in the PNG even though the
characters are correct (measured in
`docs/research/ascii-capture-smoothing/README.md`). When the screenshot has to
show clean lines, set `ASCII_RASTERISER=chromium` on the capture command: the
recording is still a real PTY and is replayed through `@xterm/headless`
(real terminal emulation) before Chromium draws the cell grid, so only the
glyph rasterizer changes. It needs `node`, the repo's `@xterm/headless` and
Playwright Chromium instead of `agg`, needs no Pillow, writes the PNG (cropped
to content) at 2x, and can't be
combined with `ASCII_AGG_RUNTIME=docker`. Use the same rasteriser for both
the before and the after capture so the two are comparable.

## Procedure

1. **Pick a sample.** Reuse an existing entry from `samples-data.ts` if one
   exercises the changed behavior — but don't assume it does: `samples-data.ts`
   is a curated, hand-maintained catalog with no automated check that it
   stays current with every diagram feature. Confirm the entry you pick
   actually reaches the changed code path (the diagram type and syntax
   construct the change touches), and if none does, write a minimal inline
   Mermaid source string covering it rather than skipping verification —
   pass a path to a `.mmd` file in that case instead of a numeric index.

2. **Get the base-ref renderer without a full worktree.**

   ```bash
   base=$(mktemp -d /tmp/scratch.XXXXXX)   # or the session scratchpad
   git archive main src packages tsconfig.json | tar -x -C "$base"
   ln -s "$PWD/node_modules" "$base/node_modules"
   ```

   pulls `src/`, every workspace `packages/*/src`, and `tsconfig.json` at the
   base commit into a scratch directory — no worktree needed just to diff a
   renderer function. All three are required, not just `src/`:
   `renderMermaidASCII`'s implementation lives entirely under
   `packages/ascii-renderer/src` (itself depending on `@zombie-mermaid/core`
   and `@zombie-mermaid/mermaid-parser`), reached from `src/index.ts` only
   through the bare specifier `@zombie-mermaid/ascii-renderer` —
   `scripts/ascii-terminal-capture.sh` resolves that specifier by pointing
   `tsx --tsconfig` at `$base/tsconfig.json`, so archiving `src/`
   alone leaves it unresolved against the scratch dir and silently
   re-resolves it against this repo's own `packages/` instead, making a
   "before" capture identical to "after" for any change under
   `packages/*/src` (see issue
   [#1141](https://github.com/dfadler/zombie-mermaid/issues/1141)). This is
   also why `src/cli.ts` isn't the right tool for the "before" side: it
   reads `../package.json` (for its `--version` string) relative to its own
   file, which the scratch dir doesn't have. `scripts/ascii-render-runner.mjs`
   (what the capture script runs inside the PTY) imports `renderMermaidASCII`
   directly instead — the same function `cli.ts` itself calls — and skips
   the CLI entirely on both sides. Run `rm -rf "$base"` once done.

   `scripts/visual-diff.ts`'s own extraction (`loadRendererAt`) still
   archives `src/` alone and has the same unresolved-bare-specifier bug for
   any package-level change — it's a separate, in-process `import()` rather
   than a `tsx` subprocess this skill's `--tsconfig` fix doesn't reach. Keep
   using it only for its documented purpose (a human-reviewable HTML report
   during local iteration, per CONTRIBUTING.md), never as this skill's
   before/after source.

3. **Capture both sides** — replace `12` with the sample's actual index (or
   a `.mmd` file path for the inline-fallback case from step 1); the sample
   always comes from the _working tree's_ `samples-data.ts`, per
   `scripts/visual-diff.ts`'s own comment, even when comparing an older
   renderer:

   ```bash
   scripts/ascii-terminal-capture.sh ./src/index.ts 12 /tmp/after
   scripts/ascii-terminal-capture.sh "$base/src/index.ts" 12 /tmp/before
   ```

   Each invocation writes `<prefix>.cast` (the raw recording), `<prefix>.txt`
   (a plain-text export, for diffing), and `<prefix>.png` (a real-terminal
   screenshot, auto-cropped to content).

   The recording terminal is sized to fit automatically: each of the
   optional `[cols] [rows]` arguments defaults to the larger of `100x40`
   and the size the sample actually renders at (measured through the same
   renderer first, plus a 2-cell margin), so a tall sequence or state
   diagram isn't clipped by a fixed default - 39 of the 90 catalog samples
   exceed a stock 80x24 terminal, and several exceed 100x40. Pass explicit
   `[cols] [rows]` only to force a size; a value smaller than the rendered
   output prints a clipping warning. After recording, the script reads the
   `.cast` header's own terminal size back and exits 4 if it doesn't match
   what was requested: `asciinema` silently ignores a size flag it doesn't
   recognize (it renamed `--cols`/`--rows` to `--window-size` in 3.x)
   rather than erroring, and three PRs shipped screenshots clipped to
   80x24 that way before this guard existed (see
   [#483](https://github.com/dfadler/zombie-mermaid/issues/483)). If the
   script reports a size mismatch, fix its flag detection rather than
   working around it by invoking `asciinema` by hand (the workaround two
   of those PRs used) - that leaves the next capture just as exposed.

4. **Diff `/tmp/before.txt` vs `/tmp/after.txt`.** Confirm the change is
   exactly what's intended — no incidental column-width, wrapping, or color
   regressions the HTML mockup wouldn't have surfaced.

5. **Attach `/tmp/before.png` and `/tmp/after.png`** to the PR/issue (e.g.
   via the `gh-attach-image` skill) as the visual-verification evidence.
   These _are_ the PR's actual screenshots — there's no separate "now
   produce the real screenshot" step through `visual-diff`/Playwright; using
   either of those for the attached image is exactly the mistake this skill
   exists to prevent, even after doing the real-PTY check in steps 3–4.
   Under the "Visual verification" heading, paste the exact Mermaid source
   from step 1 (the `samples-data.ts` entry's `source`, or the inline `.mmd`
   content for the fallback case) inline in a fenced ` ```mermaid ` code
   block directly after the heading, before the before/after images — not
   just a reference to the sample index or a link to a separate issue's
   reproduction. Without the inline source, the screenshots aren't
   independently verifiable from the PR/issue body alone (see
   [#402](https://github.com/dfadler/zombie-mermaid/issues/402)).

6. **If the real-terminal capture and an HTML-mockup rendering (e.g. the
   live demo, or a Playwright baseline) disagree** — the terminal shows one
   thing, the browser shows another — that's a bug (in the mockup, or in
   your fix), not a discrepancy to paper over. Fix it, or call it out
   explicitly in the PR description next to the screenshots.
