-- 場と、その中の版。
-- 場の番号（id）は、場の URL に入る。道具が決める、推測しにくい英数字。
CREATE TABLE places (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL, -- 作った時刻（ISO 8601、UTC）
  created_by TEXT NOT NULL  -- 作った人が入れた名前
);

-- 版。画面のファイルそのものは R2 に置き、ここには、その場所（file_key）を持つ。
CREATE TABLE versions (
  place_id TEXT NOT NULL REFERENCES places (id),
  number INTEGER NOT NULL,    -- 版の番号（その場で、足した順に 1 から）
  kind TEXT NOT NULL,         -- 'image'（PNG、JPEG）
  content_type TEXT NOT NULL, -- 'image/png' か 'image/jpeg'
  file_key TEXT NOT NULL,     -- R2 の中の場所
  file_name TEXT NOT NULL,    -- 選んだ物の名前
  size INTEGER NOT NULL,      -- ファイルの大きさ（バイト）
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  PRIMARY KEY (place_id, number)
);
