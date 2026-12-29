import { describe, expect, it } from 'vitest'
import {
  drawVersion,
  githubBundlePath,
  liveChunkPaths,
  liveRoutePaths,
  liveVersions,
} from '../scripts/lib/renderer-versions.ts'

describe('renderer-versions parsers (#2830)', () => {
  it('reads the renderer.draw version literal in both quoting styles', () => {
    expect(drawVersion('x;renderer.draw(e,t,"12.2.0",C)')).toBe('12.2.0')
    expect(drawVersion('renderer.draw(n,e,`12.3.0`,y)')).toBe('12.3.0')
  })

  it('returns undefined, not a guess, when the literal is gone', () => {
    expect(drawVersion('renderer.draw(e,t,version,C)')).toBeUndefined()
    expect(drawVersion('version:"0.0.0"')).toBeUndefined()
  })

  it('reads the mermaid.live mermaidVersion literals and route imports', () => {
    expect(liveVersions('pi(`version`,{mermaidVersion:`13.0.0`});')).toEqual([
      '13.0.0',
    ])
    expect(liveVersions('{mermaidVersion:v}; version:`4.1.3`')).toEqual([])
    expect(
      liveRoutePaths(
        '()=>import(`../nodes/4.D-x_1.js`),["../nodes/4.D-x_1.js"],"../chunks/c.js"',
      ),
    ).toEqual(['../nodes/4.D-x_1.js'])
  })

  it('finds the GitHub bundle path and the mermaid.live chunks', () => {
    expect(
      githubBundlePath('<script src="/static/assets/mermaidMarkdown-5b99.js">'),
    ).toBe('/static/assets/mermaidMarkdown-5b99.js')
    expect(githubBundlePath('<html>')).toBeUndefined()
    expect(
      liveChunkPaths(
        '<a href="/_app/immutable/a.js"><b src="/_app/immutable/a.js">',
      ),
    ).toEqual(['/_app/immutable/a.js'])
  })
})

import {
  githubVersion,
  liveVersion,
  run,
} from '../scripts/lib/renderer-versions.ts'

const fake =
  (ghVer: string | null, liveVer: string | null, status = 200) =>
  async (url: string): Promise<Response> => {
    const body = (b: string) => new Response(b, { status })
    if (url.includes('viewscreen') && url.includes('/markdown/'))
      return body('<script src="/static/assets/mermaidMarkdown-ab12.js">')
    if (url.endsWith('mermaidMarkdown-ab12.js'))
      return body(ghVer ? `renderer.draw(e,t,"${ghVer}",C)` : 'nothing')
    if (url === 'https://mermaid.live/')
      return body('<link href="./_app/immutable/entry/app.a1.js">')
    if (url.endsWith('/entry/app.a1.js'))
      return body('import(`../nodes/0.b2.js`),import(`../nodes/4.c3.js`)')
    if (url.endsWith('/nodes/0.b2.js')) return body('nothing')
    if (url.endsWith('/nodes/4.c3.js'))
      return body(liveVer ? `{mermaidVersion:\`${liveVer}\`}` : 'nothing')
    throw new Error(`unexpected fetch ${url}`)
  }
const rec = { GitHub: '12.2.0', 'mermaid.live': '12.3.0' }

describe('run (#2830)', () => {
  it('reads both surfaces', async () => {
    expect(await githubVersion(fake('12.2.0', null))).toEqual({
      version: '12.2.0',
      bundle: '/static/assets/mermaidMarkdown-ab12.js',
    })
    expect(await liveVersion(fake(null, '12.3.0'))).toBe('12.3.0')
  })

  it('fails when the GitHub iframe has no bundle', async () => {
    const get = async () => new Response('<html>')
    await expect(githubVersion(get)).rejects.toThrow(/no mermaidMarkdown/)
  })

  it('fails when the mermaid.live shape changes', async () => {
    const site =
      (html: string, app: string, node = '') =>
      async (url: string) =>
        new Response(
          url === 'https://mermaid.live/'
            ? html
            : url.includes('/entry/')
              ? app
              : node,
        )
    const html = '<link href="./_app/immutable/entry/app.a1.js">'
    await expect(liveVersion(site('<html>', ''))).rejects.toThrow(/no entry/)
    await expect(liveVersion(site(html, ''))).rejects.toThrow(/no nodes/)
    await expect(
      liveVersion(site(html, '../nodes/4.js', 'nothing')),
    ).rejects.toThrow(/found none/)
    await expect(
      liveVersion(
        site(
          html,
          '../nodes/4.js',
          'mermaidVersion:"13.0.0",mermaidVersion:"12.4.1"',
        ),
      ),
    ).rejects.toThrow(/found 13.0.0, 12.4.1/)
  })

  it('exits 0 when nothing moved', async () => {
    const r = await run(fake('12.2.0', '12.3.0'), rec, '12.3.0')
    expect(r.code).toBe(0)
    expect(r.lines[0]).toMatch(/^ok +GitHub 12.2.0/)
  })

  it('exits 1 and names the move', async () => {
    const r = await run(fake('12.3.0', '12.3.0'), rec, '12.3.0')
    expect(r.code).toBe(1)
    expect(r.lines.join('\n')).toMatch(
      /MOVED GitHub 12.3.0 \(recorded 12.2.0\)/,
    )
  })

  it('fails loudly when the literal is gone or HTTP fails', async () => {
    expect((await run(fake(null, '12.3.0'), rec, 'x')).code).toBe(1)
    expect((await run(fake('12.2.0', null), rec, 'x')).code).toBe(1)
    expect(
      (await run(fake('12.2.0', '12.3.0', 503), rec, 'x')).lines[0],
    ).toMatch(/HTTP 503/)
  })

  it.each(['mermaidMarkdown-ab12.js', 'nodes/0.b2.js'])(
    'does not call a failed %s fetch offline',
    async (file) => {
      const ok = fake('12.2.0', '12.3.0')
      const get = async (url: string) => {
        if (url.endsWith(file)) throw new TypeError('fetch failed')
        return ok(url)
      }
      const r = await run(get, rec, 'x')
      expect(r.code).toBe(1)
      expect(r.lines[0]).toContain(`${file}: fetch failed`)
    },
  )

  it('is silent-ok offline', async () => {
    const off = async () => {
      throw new TypeError('fetch failed')
    }
    const r = await run(off, rec, 'x')
    expect(r.code).toBe(0)
    expect(r.lines[0]).toMatch(/offline/)
  })

  it('defaults compare against the recorded table', async () => {
    const r = await run(fake('12.3.0', '12.4.1'))
    expect(r.code).toBe(0)
  })
})
