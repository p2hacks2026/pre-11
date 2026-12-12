import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Place, Version } from '../api/places.ts'
import { ReviewView } from './ReviewPage.tsx'
import { versionSource } from './version-source.ts'

// 決まり「版の出どころ」の、画面の側。

const version = (number: number, extra: Partial<Version> = {}): Version => ({
  number,
  kind: 'image',
  fileName: `画面${number}.png`,
  fileUrl: `/api/places/abc123/versions/${number}/file`,
  createdAt: '2026-12-10T06:20:00.000Z',
  createdBy: '作る人',
  ...extra,
})

const github = { repo: 'me/secret-app', branch: 'feature/top', path: 'pages/index.html' }

describe('版の出どころの文', () => {
  it('移った先の画面のタブの版には、画面の path も出る（決まり「移った先の画面」）', () => {
    expect(versionSource(version(1, { github: { ...github, path: '/', webApp: true, screen: '/cart' } }))).toMatchObject({ screen: '画面 /cart' })
    expect(versionSource(version(1, { github }))).not.toHaveProperty('screen')
  })

  it('GitHub から取り込んだ版は、リポジトリの名前、ブランチ、ファイルの場所、取り込んだ時刻（日本の時刻）', () => {
    expect(versionSource(version(1, { github }))).toEqual({
      repo: 'me/secret-app',
      branch: 'ブランチ feature/top',
      path: 'pages/index.html',
      when: '12月10日 15:20 に取り込み',
    })
  })

  it('端末のファイルの版と、版が無い時は、出さない', () => {
    expect(versionSource(version(1))).toBeNull()
    expect(versionSource(undefined)).toBeNull()
  })
})

describe('レビューの場の、版の出どころ', () => {
  const place: Place = {
    id: 'abc123',
    createdAt: '2026-12-10T00:00:00.000Z',
    createdBy: '作る人',
    versions: [version(1), version(2, { kind: 'html', htmlWidth: 'pc', fileName: 'index.html', github })],
    notices: [],
  }
  const shown = renderToString(
    <StaticRouter location="/review/abc123">
      <ReviewView placeId="abc123" place={place} loading={false} />
    </StaticRouter>,
  )

  it('いちばん新しい版が GitHub から取り込んだ版の時は、画面の下に、リポジトリの名前、ブランチ、ファイルの場所、取り込んだ時刻が出る（AT-1）', () => {
    expect(shown).toContain('data-part="version-source"')
    expect(/data-part="version-source-repo"[^>]*>([^<]*)</.exec(shown)?.[1]).toBe('me/secret-app')
    expect(/data-part="version-source-branch"[^>]*>([^<]*)</.exec(shown)?.[1]).toBe('ブランチ feature/top')
    expect(/data-part="version-source-path"[^>]*>([^<]*)</.exec(shown)?.[1]).toBe('pages/index.html')
    expect(/data-part="version-source-when"[^>]*>([^<]*)</.exec(shown)?.[1]).toBe('12月10日 15:20 に取り込み')
  })

  it('いちばん新しい版が端末のファイルの版の時は、出どころが出ない（AT-2）', () => {
    const local = renderToString(
      <StaticRouter location="/review/abc123">
        <ReviewView placeId="abc123" place={{ ...place, versions: [version(1, { github }), version(2)] }} loading={false} />
      </StaticRouter>,
    )
    expect(local).not.toContain('version-source')
  })
})
