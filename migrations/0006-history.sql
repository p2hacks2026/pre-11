-- 変更の履歴（決まり「変更の履歴」）。場でやった事を、いつ、誰がやったかと一緒に、1行ずつ残す。
-- kind（何をしたか）: place_created（場を作った）、notice_placed（気づきを置いた）、answer_placed（答えを置いた）、
--   bang_added（「!」を足した）、light_on（明かりを点けた）、light_off（明かりを消した）、version_added（直した画面を足した）
-- 気づきに関わる行は notice_number、版に関わる行は version_number を持つ（関わらない時は NULL）。
CREATE TABLE history (
  id INTEGER PRIMARY KEY AUTOINCREMENT, -- 残した順の番号（新しい順に並べる時に使う）
  place_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  notice_number INTEGER,
  version_number INTEGER,
  created_at TEXT NOT NULL,             -- やった時刻（ISO 8601、UTC）
  created_by TEXT NOT NULL,             -- やった人が入れた名前
  FOREIGN KEY (place_id) REFERENCES places (id)
);
CREATE INDEX history_by_place ON history (place_id, id);
