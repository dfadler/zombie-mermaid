/**
 * The DOM half of `oracleLayout`: reads nodes, edge labels and edge routes out of a
 * rendered mermaid SVG string. Self-contained (no closure, no imports) because
 * Playwright serialises it into the page; unit-tested under jsdom (#3249).
 */
export function readOracleDom(svg: string) {
  const host = document.createElement('div')
  host.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden'
  host.innerHTML = svg
  document.body.appendChild(host)
  const nodes = [...host.querySelectorAll('g.node')].map((g) => {
    const m = /translate\(([-\d.]+),\s*([-\d.]+)\)/.exec(
      // A `click` node is wrapped in `<a transform=...>`; the g.node has none.
      (g.closest('[transform]') ?? g).getAttribute('transform') ?? '',
    )!
    const shape = g.querySelector(
      ':scope > rect, :scope > polygon, :scope > path, :scope > circle, :scope > ellipse, :scope > g > path, :scope > g > rect',
    ) as SVGGraphicsElement
    let b = shape?.getBBox() ?? { width: 0, height: 0 }
    if (!b.width)
      b =
        (
          g.querySelector('circle') as SVGGraphicsElement | null
        )?.parentElement?.getBBox() ?? b
    const nid = /flowchart-(.+)-\d+$/.exec(g.id)?.[1] ?? g.id
    return {
      id: nid,
      x: +m[1]!,
      y: +m[2]!,
      w: b.width,
      h: b.height,
      label: g.textContent!.trim(),
    }
  })
  const labels = [...host.querySelectorAll('g.edgeLabel')].map((g) => {
    const fo = g.querySelector('foreignObject')
    return {
      text: g.textContent!.trim(),
      w: fo ? +fo.getAttribute('width')! : 0,
      h: fo ? +fo.getAttribute('height')! : 0,
    }
  })
  const edges = [...host.querySelectorAll('path.flowchart-link')].map((p) => {
    const pts = (
      JSON.parse(atob(p.getAttribute('data-points')!)) as {
        x: number
        y: number
      }[]
    ).map((q) => [q.x, q.y] as [number, number])
    return { id: p.id, pts, di: p.getAttribute('data-id') ?? '' }
  })
  return { nodes, edges, labels }
}
