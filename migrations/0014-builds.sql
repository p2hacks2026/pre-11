-- 決まり「Web のアプリの組み立て」。この道具の GitHub Actions に頼んだ組み立て。場にはぶら下がらず、7日で消す。
CREATE TABLE builds (
  id TEXT PRIMARY KEY,
  repo TEXT NOT NULL,
  branch TEXT NOT NULL,
  commit_sha TEXT NOT NULL,
  path TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'done', 'failed', 'timeout')),
  run_id INTEGER,
  -- できた HTML の置き場所（R2）と、中身の印（git の形の SHA-256）と、大きさ
  html_key TEXT,
  html_sha TEXT,
  html_size INTEGER,
  error TEXT,
  -- 頼んだ端末の印（IP の印）。前の結果を使い回した行は、空（回数に数えない）
  requester TEXT NOT NULL,
  created_at TEXT NOT NULL,
  -- GitHub に様子を聞いた時刻（続けて聞かれても、鍵の回数を使い切らないように）
  checked_at TEXT,
  -- 結果を取りに行っている印（同時に聞かれた時に、2つ取りに行かないように）
  claimed_at TEXT
);

CREATE INDEX builds_source ON builds (repo, commit_sha, path);
CREATE INDEX builds_created ON builds (created_at);

-- Web のアプリの版だけに入る、組み立てたコミット（「最新を取り込む」の比べのため）
ALTER TABLE versions ADD COLUMN github_commit TEXT;
