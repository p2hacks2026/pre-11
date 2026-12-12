// 動く HTML（scripts/live/）の中の、/api/ の代わり。閉じた枠の中の HTML は、通信ができないので、HTML の中の見本のデータで答える。
// 置く・「たしかに」・返信・取り組む・ミニメモは、ここで覚える（開き直すと、最初に戻る）。返事の形は、worker/ の受け口に合わせる。
// まだ動かせない受け口（場を作る・解決・GitHub の取り込み）は、unavailable を呼んで、失敗の返事を返す。
import { MAX_NOTICE_BYTES, MEMO_MAX_BYTES, MEMO_MAX_LINES, checkAnswer, checkMemo, checkNotice } from '../../shared/notices.ts'
import { nameMaxLength } from '../../src/name.ts'

const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
const refuse = (status, error) => json({ error }, status)

const nameOf = (headers) => {
  try {
    return decodeURIComponent(headers.get('X-Name') ?? '').trim()
  } catch {
    return ''
  }
}
const bodyOf = (body) => {
  try {
    return JSON.parse(String(body ?? ''))
  } catch {
    return null
  }
}

/** sample は { place, history }。返す関数は、fetch と同じ形で呼ぶ（url は /api/ で始まる） */
export function createFakeApi(sample, { now = () => new Date().toISOString(), unavailable = () => {} } = {}) {
  const place = structuredClone(sample.place)
  const rows = structuredClone(sample.history)
  // 取り下げた気づきの番号（次に置く気づきの番号に、使い回さない）
  const gone = []
  const latest = () => place.versions.at(-1).number

  const record = (kind, by, noticeNumber = null) =>
    rows.unshift({ id: Math.max(0, ...rows.map((row) => row.id)) + 1, kind, noticeNumber, versionNumber: null, createdAt: now(), createdBy: by })

  /** 今の場。タブの数（解決していない気づきの数）は、置いた分も入れる */
  const current = () => ({
    ...place,
    tabs: (place.tabs ?? []).map((tab) => (tab.placeId === place.id ? { ...tab, open: place.notices.filter((one) => !one.fixed).length } : tab)),
  })

  function placeNotice(headers, body) {
    const value = bodyOf(body)
    const checked = checkNotice(value)
    if (!checked.ok) return refuse(400, checked.error)
    if (value.versionNumber !== undefined && value.versionNumber !== latest()) return refuse(409, 'stale_version')
    const by = nameOf(headers)
    const notice = {
      number: Math.max(0, ...place.notices.map((one) => one.number), ...gone) + 1,
      versionNumber: latest(),
      ...checked.notice,
      createdAt: now(),
      createdBy: by,
      lit: false,
      fixed: false,
      bangs: 1,
      bangNames: [],
      solvedVersion: null,
      solvedBy: null,
      answers: [],
      workingBy: null,
      appearances: [{ versionNumber: latest(), move: { sx: 1, sy: 1, tx: 0, ty: 0 } }],
    }
    place.notices.push(notice)
    record('notice_placed', by, notice.number)
    return json(notice, 201)
  }

  /** 気づき1つへの操作（「たしかに」・返信・ミニメモ・取り組む）。解決した気づきは、変えられない */
  function change(notice, action, headers, body, method) {
    const by = nameOf(headers)
    if (action === 'bangs' || action === 'answers') {
      if (!by) return refuse(400, 'no_name')
      if ([...by].length > nameMaxLength) return refuse(400, 'name_too_long')
    }
    if (notice.fixed) return refuse(409, 'solved')
    // 取り下げ（決まり「取り下げる」）。場から外す。番号は、使い回さない（次の番号は、取り下げた物も数えて決める）
    if (action === 'withdraw') {
      place.notices.splice(place.notices.indexOf(notice), 1)
      gone.push(notice.number)
      record('notice_withdrawn', by, notice.number)
      return json({ number: notice.number })
    }
    if (action === 'bangs') {
      const remove = method === 'DELETE'
      const names = notice.bangNames ?? []
      const again = remove ? !names.includes(by) : names.includes(by)
      if (!again) {
        notice.bangNames = remove ? names.filter((name) => name !== by) : [...names, by]
        notice.bangs = 1 + notice.bangNames.length
        notice.lit = notice.bangs >= 2
        record(remove ? 'bang_removed' : 'bang_added', by, notice.number)
      }
      return json({ ...notice, again })
    }
    if (action === 'answers') {
      const checked = checkAnswer(bodyOf(body))
      if (!checked.ok) return refuse(400, checked.error)
      notice.answers = [...notice.answers, { number: notice.answers.length + 1, versionNumber: latest(), lines: [], word: checked.answer.word, createdAt: now(), createdBy: by }]
      record('answer_placed', by, notice.number)
      return json(notice, 201)
    }
    if (action === 'memo') {
      const checked = checkMemo(bodyOf(body))
      if (!checked.ok) return refuse(400, checked.error)
      // 本数と大きさの上限は、worker/notices.ts と同じ
      const sketch = [...(notice.sketch ?? []), ...checked.lines]
      const size = JSON.stringify(notice.lines).length + notice.word.length + JSON.stringify(sketch).length
      if (sketch.length > MEMO_MAX_LINES || size > MEMO_MAX_BYTES) return refuse(409, 'memo_full')
      notice.sketch = sketch
      record('memo_drawn', by, notice.number)
      return json(notice)
    }
    const working = bodyOf(body)?.working
    if (typeof working !== 'boolean') return refuse(400, 'bad_work')
    // 札が無い時だけ付け、札がある時だけ外す
    if (working !== Boolean(notice.workingBy)) {
      notice.workingBy = working ? by : null
      record(working ? 'work_started' : 'work_stopped', by, notice.number)
    }
    return json(notice)
  }

  return async function fakeFetch(url, init = {}) {
    const path = String(url).split('?')[0]
    const method = (init.method ?? 'GET').toUpperCase()
    const headers = new Headers(init.headers)
    if (path === '/api/github/session') return json({ configured: true, loggedIn: false })
    if (path === '/api/places/open' && method === 'POST') {
      const password = String(bodyOf(init.body)?.password ?? '').trim().toLowerCase()
      return password === place.password ? json({ placeId: place.id }) : refuse(404, 'not_found')
    }
    const base = `/api/places/${place.id}`
    // はじめの画面の「前に入った場」の数（見本の場は1つだけ）
    if (path === '/api/places/counts' && method === 'POST') {
      const asked = bodyOf(init.body)?.placeIds ?? []
      const lit = place.notices.filter((one) => one.fixed).length
      return json({ places: asked.includes(place.id) ? [{ placeId: place.id, open: place.notices.length - lit, lit }] : [] })
    }
    // 気づきへ送る物の大きさの上限も、worker/notices.ts と同じ
    if (path.startsWith(`${base}/notices`) && new TextEncoder().encode(init.body ?? '').length > MAX_NOTICE_BYTES) return refuse(413, 'too_large')
    if (method === 'GET' && path === base) return json(current())
    if (method === 'GET' && path === `${base}/history`) return json({ rows })
    // 見本の版は画像なので、結び付いた部品は無い（決まり「AI に渡す」）
    if (method === 'GET' && path === `${base}/parts`) return json({ versionNumber: latest(), parts: [] })
    // くらめちゃんの提案は、AI を呼べないので、鍵の無い置き場所と同じ返事（決まり「くらめちゃんの提案」）
    if (method === 'POST' && path === `${base}/suggestions`) return refuse(503, 'suggest_not_configured')
    // カードの「相談」も、同じ（決まり「くらめちゃんに相談」）
    if (method === 'POST' && new RegExp(`^${base}/notices/\\d+/consult$`).test(path)) return refuse(503, 'suggest_not_configured')
    if (method === 'GET' && path.startsWith('/api/places/')) return refuse(404, 'not_found')
    if (method === 'POST' && path === `${base}/notices`) return placeNotice(headers, init.body)
    const action = new RegExp(`^${base}/notices/([1-9][0-9]{0,8})/(bangs|answers|memo|work|withdraw)$`).exec(path)
    if (action) {
      const remove = action[2] === 'bangs' && method === 'DELETE'
      if (!remove && method !== (action[2] === 'work' ? 'PUT' : 'POST')) return refuse(404, 'not_found')
      const notice = place.notices.find((one) => one.number === Number(action[1]))
      // 返事を受けた側が中身を書き換えても、覚えている物が変わらないように、json() で写して返している
      return notice ? change(notice, action[2], headers, init.body, method) : refuse(404, 'not_found')
    }
    unavailable()
    return refuse(501, 'failed')
  }
}
