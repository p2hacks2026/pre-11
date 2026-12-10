-- 気づき（決まり「気づきの置き方」）。置く前の線の全部と一言が、気づき1つになる。
CREATE TABLE notices (
  place_id TEXT NOT NULL REFERENCES places (id),
  number INTEGER NOT NULL,         -- 気づきの番号（その場で、置いた順に 1 から）
  version_number INTEGER NOT NULL, -- 置いた版の番号
  lines TEXT NOT NULL,             -- 線の全部（JSON。[{ color, width, points: [[x, y], ...] }, ...]。x と y は、版の画面の左上からの割合）
  word TEXT NOT NULL,              -- 一言（無い時は、空の文字）
  created_at TEXT NOT NULL,        -- 置いた時刻（ISO 8601、UTC）
  created_by TEXT NOT NULL,        -- 置いた人が入れた名前
  PRIMARY KEY (place_id, number),
  FOREIGN KEY (place_id, version_number) REFERENCES versions (place_id, number)
);
