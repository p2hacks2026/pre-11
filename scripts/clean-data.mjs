// 試しのデータを消す道具。使い方と、何が消えるかは docs/clean-data.md。
// 何も付けない時は、数えて見せるだけ。消すのは、何を消すか（--all か --place）と --yes を付けた時だけ。
// 置き場所に向けるのは、--remote を付けた時だけ（付けない時は、手元だけ）。
// この道具（製品）には、場を消す機能が無いので、wrangler で表（D1）とファイル（R2）を直に消す。
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const root = fileURLToPath(new URL('..', import.meta.url))
const DB = 'pre-11-db'
const BUCKET = 'pre-11-files'
/** 場にぶら下がる表。この順で消すと、表のつながりの決まりに引っかからない（最後に places）。github_logins は消さない */
const CHILD_TABLES = ['history', 'bangs', 'answers', 'notice_versions', 'notices', 'versions', 'suggestion_requests']
/** 組み立ての結果（builds）は、場にぶら下がらない。全部を消す時は全部、場1つを消す時は、残す間（7日）を過ぎた物だけ */
const OLD_BUILD = "created_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-7 days')"

const USAGE = `使い方:
  node scripts/clean-data.mjs                          手元のデータを数える（消さない）
  node scripts/clean-data.mjs --all --yes              手元のデータを全部消す
  node scripts/clean-data.mjs --place <場の番号> --yes   手元の場1つ（タブでつながった場も）を消す
  --remote を足すと、置き場所のデータが相手になる（消した物は戻せない）`

function stop(message) {
  console.error(message)
  process.exit(1)
}

function readOptions() {
  try {
    return parseArgs({
      options: {
        all: { type: 'boolean' },
        place: { type: 'string', multiple: true },
        yes: { type: 'boolean' },
        remote: { type: 'boolean' },
        // 手元のデータの置き場所を変える（確かめる時に使う。ふだんは付けない）
        'persist-to': { type: 'string' },
        help: { type: 'boolean' },
      },
    }).values
  } catch (error) {
    return stop(`分からない指定があります: ${error.message}\n\n${USAGE}`)
  }
}

const options = readOptions()
if (options.help) {
  console.log(USAGE)
  process.exit(0)
}
const { all = false, yes = false, remote = false } = options
const places = options.place ?? []
if (places.length > 1) stop('--place は、1つだけ付けてください')
const [place] = places
if (place !== undefined && !/^[a-z0-9]{16}$/.test(place)) stop('--place には、場の番号（場の URL の /review/ の後ろの、小文字と数字16字）を入れてください')
if (all && place !== undefined) stop('--all と --place は、どちらか1つです')
if (yes && !all && place === undefined) stop(`何を消すか（--all か --place）を付けてください\n\n${USAGE}`)
if (remote && options['persist-to'] !== undefined) stop('--persist-to は、手元の時だけ使えます')

const ownState = options['persist-to'] === undefined
const state = resolve(options['persist-to'] ?? join(root, '.wrangler', 'state'))
/** 手元のデータは、この中だけ（wrangler と npm run dev が作る所） */
const localData = join(state, 'v3')
const target = remote ? '置き場所' : '手元'

function wrangler(args) {
  const where = remote ? ['--remote'] : ['--local', '--persist-to', state]
  const run = spawnSync(process.execPath, [join(root, 'node_modules/wrangler/bin/wrangler.js'), ...args, ...where], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  if (run.status !== 0) throw new Error(`wrangler ${args.slice(0, 3).join(' ')} が失敗しました\n${run.stderr || run.stdout || run.error}`)
  return run.stdout
}

/** SQL を動かして、1つ目の文の行を返す */
function query(sql) {
  const out = wrangler(['d1', 'execute', DB, '--json', '--yes', '--command', sql])
  return JSON.parse(out.slice(out.search(/^\[/m)))[0].results
}

/** 消す相手を選ぶ条件。group は、つながりの最初の場の番号（全部の時は null）。places の表と、ぶら下がる表で、列が違う */
function conditions(group) {
  const places = group ? ` WHERE id = '${group}' OR group_id = '${group}'` : ''
  return { places, children: group ? ` WHERE place_id IN (SELECT id FROM places${places})` : '' }
}

/** 消す組み立ての結果の条件と、そのファイル（新しい行が同じ物を指している時は、消さない） */
function builds(group) {
  const where = group ? ` WHERE ${OLD_BUILD}` : ''
  const kept = group ? ` AND html_key NOT IN (SELECT html_key FROM builds WHERE NOT (${OLD_BUILD}) AND html_key IS NOT NULL)` : ''
  const keys = `SELECT DISTINCT html_key AS file_key FROM builds WHERE html_key IS NOT NULL${group ? ` AND ${OLD_BUILD}` : ''}${kept}`
  return { where, keys }
}

/**
 * この手元のデータを使っている、手元のサーバー（npm run dev）の番号。消す相手の場 id を返すサーバーを探すので、
 * ほかの作業フォルダのサーバー（データが別）は、数えない
 */
async function serverUsing(id) {
  for (let port = 5173; port <= 5180; port++) {
    try {
      const response = await fetch(`http://localhost:${port}/api/places/${id}`, { signal: AbortSignal.timeout(2000) })
      if (response.ok) return port
    } catch {
      // その番号では動いていない
    }
  }
  return null
}

const STOP_SERVER = '手元のサーバー（npm run dev）を止めてから、もう一度動かしてください。何も消していません'

/** 手元のデータを、フォルダごと消す。使っているサーバーがある時（Windows）は、名前を変えられないので、何も消さずに止まる */
function removeLocalData() {
  const leaving = join(state, `v3-deleting-${Date.now()}`)
  try {
    renameSync(localData, leaving)
  } catch (error) {
    if (['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) stop(STOP_SERVER)
    throw error
  }
  removeFolder(leaving)
}

function removeFolder(folder) {
  rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}

/** 前に、手元を全部消している途中で止まった時の残り */
function leftovers() {
  if (!existsSync(state)) return []
  return readdirSync(state)
    .filter((name) => /^v3-deleting-\d+$/.test(name))
    .map((name) => join(state, name))
}

async function main() {
  const left = remote ? [] : leftovers()
  if (left.length > 0) {
    if (yes && all) left.forEach(removeFolder)
    console.log(yes && all ? '前に消し残したフォルダも消しました' : `前に消し残したフォルダがあります（--all --yes で消えます）: ${left.join('、')}`)
  }
  if (!remote && !existsSync(join(localData, 'd1'))) {
    // ふだんの置き場所は、この道具の物と分かるので、残り（キャッシュなど）も消す。指定した置き場所は、D1 が無ければ触らない
    if (yes && all && ownState && existsSync(localData)) removeLocalData()
    console.log('手元のデータは、ありません')
    return
  }

  // 消す相手の場。--place の時は、その場とタブでつながった場の全部（つながりの最初の場の番号で選ぶ）
  let group = null
  let counts
  let files
  try {
    if (place !== undefined) {
      group = query(`SELECT COALESCE(group_id, id) AS root FROM places WHERE id = '${place}'`)[0]?.root
      if (!group) stop(`${target}には、その番号の場はありません: ${place}`)
      if (!/^[a-z0-9]+$/.test(group)) stop('場のつながりの番号の形が違います')
    }
    const where = conditions(group)
    const count = (table, where) => `(SELECT COUNT(*) FROM ${table}${where}) AS ${table}`
    const built = builds(group)
    counts = query(`SELECT ${[count('places', where.places), ...CHILD_TABLES.map((table) => count(table, where.children)), count('builds', built.where)].join(', ')}`)[0]
    files = [...query(`SELECT DISTINCT file_key FROM versions${where.children}`), ...query(built.keys)].map((row) => row.file_key)

    console.log(`${target}のデータ${group ? `（場 ${place} と、タブでつながった場）` : '（全部）'}`)
    console.log(`  場 ${counts.places} / 版 ${counts.versions} / 気づき ${counts.notices} / 返信 ${counts.answers}`)
    console.log(`  「たしかに」 ${counts.bangs} / 変更の履歴 ${counts.history}`)
    console.log(`  組み立ての結果 ${counts.builds}${group ? '（7日より古い物）' : ''} / 画面のファイル ${files.length}`)
    if (group) {
      for (const row of query(
        `SELECT p.id, p.created_at, v.file_name FROM (SELECT * FROM places${where.places}) p LEFT JOIN versions v ON v.place_id = p.id AND v.number = 1 ORDER BY p.created_at`,
      ))
        console.log(`  - ${row.id}  ${row.created_at}  ${row.file_name ?? ''}`)
    }
  } catch (error) {
    // ふだんの手元を全部消す時は、数えられなくても（古い形のデータなど）、フォルダを消せる。
    // 指定した置き場所は、この道具のデータと確かめられない時は、消さない
    if (remote || !all || !ownState) throw error
    console.log('手元のデータの中身は、数えられません')
  }

  if (!yes) {
    // 命令は組み立て直さない（--persist-to などを落とすと、別のデータが消えるため）
    const add = all || place !== undefined ? '--yes' : '--all --yes（場1つなら --place <場の番号> --yes）'
    console.log(`まだ何も消していません。消すには（戻せません）、同じ命令の後ろに ${add} を足してください`)
    return
  }

  if (!remote) {
    const id = group ?? (counts ? query('SELECT id FROM places LIMIT 1')[0]?.id : undefined)
    const port = id ? await serverUsing(id) : null
    if (port) stop(`${STOP_SERVER}（${port} 番のサーバーが、このデータを使っています）`)
  }

  if (!remote && all) {
    removeLocalData()
    console.log('手元のデータを、全部消しました')
    return
  }

  // ファイルは、表より先に消す（表を先に消すと、ファイルの名前が分からなくなる）。
  // 途中で失敗した時は、表が残っているので、同じ命令をもう一度動かせばよい
  for (const [index, key] of files.entries()) {
    wrangler(['r2', 'object', 'delete', `${BUCKET}/${key}`])
    console.log(`  ファイルを消した ${index + 1}/${files.length}`)
  }
  const where = conditions(group)
  query([...CHILD_TABLES.map((table) => `DELETE FROM ${table}${where.children}`), `DELETE FROM places${where.places}`, `DELETE FROM builds${builds(group).where}`].join('; '))
  console.log(`${target}のデータを消しました（場 ${counts.places}、ファイル ${files.length}）`)
}

try {
  await main()
} catch (error) {
  stop(error.message)
}
