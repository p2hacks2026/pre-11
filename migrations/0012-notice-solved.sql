-- 解決（決まり「解決」「解決した気づきを見る」）。解決した気づきは、列 lit（6版の「直す!」の列を、そのまま使う）が 1。
-- solved_version は、解決した時にできた版の番号（気づきの詳細の「後」の画面）。solved_by は、解決した人が入れた名前。
-- 7版より前に「直す!」を付けた気づきは、solved_version が無い（詳細の「後」は、最後に出ていた版の次の版）
ALTER TABLE notices ADD COLUMN solved_version INTEGER;
ALTER TABLE notices ADD COLUMN solved_by TEXT;
