import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'

// テスト用の、D1 と R2 のまね。
// D1 のまねは、Node に入っている SQLite に、migrations/ の SQL を本当に流して作る（表の形のずれを、テストで見つけるため）。

type Statement = {
  bind: (...values: SQLInputValue[]) => Statement
  first: () => Promise<unknown>
  all: () => Promise<{ results: unknown[]; success: true }>
  run: () => Promise<{ success: true; meta: { changes: number } }>
  runNow: () => number
}

export function fakeD1() {
  const db = new DatabaseSync(':memory:')
  db.exec('PRAGMA foreign_keys = ON')
  for (const file of readdirSync('migrations').filter((name) => name.endsWith('.sql')).sort()) {
    db.exec(readFileSync(`migrations/${file}`, 'utf8'))
  }
  const statement = (sql: string, params: SQLInputValue[] = []): Statement => ({
    bind: (...values) => statement(sql, values),
    first: async () => db.prepare(sql).get(...params) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...params), success: true }),
    run: async () => ({ success: true, meta: { changes: Number(db.prepare(sql).run(...params).changes) } }),
    // 変えた行の数（D1 と同じに、返事の meta.changes で返す）
    runNow: () => Number(db.prepare(sql).run(...params).changes),
  })
  return {
    prepare: (sql: string) => statement(sql),
    // D1 の batch は、全部が入るか、全部が入らないか
    batch: async (statements: Statement[]) => {
      db.exec('BEGIN')
      const changes: number[] = []
      try {
        for (const one of statements) changes.push(one.runNow())
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
      return changes.map((count) => ({ success: true, meta: { changes: count } }))
    },
    /** テストから、表の中身を見る */
    rows: (sql: string) => db.prepare(sql).all(),
  }
}

export function fakeR2() {
  const files = new Map<string, { bytes: Uint8Array; contentType?: string }>()
  return {
    files,
    put: async (key: string, value: BodyInit, options?: { httpMetadata?: { contentType?: string } }) => {
      files.set(key, {
        bytes: new Uint8Array(await new Response(value).arrayBuffer()),
        contentType: options?.httpMetadata?.contentType,
      })
    },
    get: async (key: string, options?: { range?: { offset: number; length: number } }) => {
      const file = files.get(key)
      if (!file) return null
      const range = options?.range
      const bytes = range ? file.bytes.slice(range.offset, range.offset + range.length) : file.bytes
      return {
        body: new Response(bytes).body,
        arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
        size: file.bytes.byteLength,
        httpMetadata: { contentType: file.contentType },
      }
    },
    delete: async (key: string) => {
      files.delete(key)
    },
  }
}

/** テスト用の env。DB と FILES が、上のまね */
export function fakeEnv() {
  const DB = fakeD1()
  const FILES = fakeR2()
  return { DB, FILES, env: { DB, FILES } as unknown as Env }
}
