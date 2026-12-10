-- 気づきが付いてくる（決まり「気づきが付いてくる」）。
-- 版ごとの、部品の地図（JSON。shared/layout.ts の形）。HTML の版で、測れた時だけ入る。画像の版と、測れなかった版は NULL
ALTER TABLE versions ADD COLUMN layout TEXT;

-- 気づきが、置いた版の後の版に付いてきた時の、出る所。置いた版には、ここに行が無くても、いつも出る。
-- 線は、置いた版の上の割合のまま持ち、この版の上では、(x × sx + tx, y × sy + ty) の所に出す（shared/follow.ts の Move）
CREATE TABLE notice_versions (
  place_id TEXT NOT NULL,
  notice_number INTEGER NOT NULL,  -- 付いてきた気づきの番号
  version_number INTEGER NOT NULL, -- 付いてきた先の版の番号
  sx REAL NOT NULL,
  sy REAL NOT NULL,
  tx REAL NOT NULL,
  ty REAL NOT NULL,
  -- この版の上で結び付いた部品（JSON。shared/layout.ts の Part）。'null' は「背景だけ」。NULL は分からない（割合が同じ所に出した時）
  anchor TEXT,
  PRIMARY KEY (place_id, notice_number, version_number),
  FOREIGN KEY (place_id, notice_number) REFERENCES notices (place_id, number),
  FOREIGN KEY (place_id, version_number) REFERENCES versions (place_id, number)
);
