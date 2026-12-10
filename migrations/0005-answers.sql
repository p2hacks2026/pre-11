-- 答え（決まり「答え」）。気づきの詳細で描いた線と一言が、答え1つになる。気づき1つに、いくつでも置ける。
-- 答えは、線か一言のどちらかがあれば置ける。置いた答えは、消せない。
CREATE TABLE answers (
  place_id TEXT NOT NULL,
  notice_number INTEGER NOT NULL,  -- 答えた気づきの番号
  number INTEGER NOT NULL,         -- 答えの番号（その気づきで、置いた順に 1 から）
  version_number INTEGER NOT NULL, -- 線を描いた版の番号（その気づきが出ている、いちばん新しい版）
  lines TEXT NOT NULL,             -- 線の全部（JSON。気づきの線と同じ形。線が無い時は []）
  word TEXT NOT NULL,              -- 一言（無い時は、空の文字）
  created_at TEXT NOT NULL,        -- 置いた時刻（ISO 8601、UTC）
  created_by TEXT NOT NULL,        -- 置いた人が入れた名前
  PRIMARY KEY (place_id, notice_number, number),
  FOREIGN KEY (place_id, notice_number) REFERENCES notices (place_id, number)
);
