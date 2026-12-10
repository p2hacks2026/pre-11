-- 足した「!」（決まり「「!」を足す」）。同じ名前の人が、1つの気づきに足せるのは、1つ。
-- 置いた時に付く「!」は、ここには入れない（気づきの「!」の数は、ここの行の数 ＋ 1）。
-- 気づきを置いた人も、その気づきに、1つ足せる。
CREATE TABLE bangs (
  place_id TEXT NOT NULL,
  notice_number INTEGER NOT NULL, -- 足した気づきの番号
  name TEXT NOT NULL,             -- 足した人が入れた名前
  created_at TEXT NOT NULL,       -- 足した時刻（ISO 8601、UTC）
  PRIMARY KEY (place_id, notice_number, name),
  FOREIGN KEY (place_id, notice_number) REFERENCES notices (place_id, number)
);
