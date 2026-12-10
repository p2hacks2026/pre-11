-- 「取り組み中」の札（決まり「取り組む」）。カードの「取り組む」を押した人が入れた名前。札が無い時は NULL。
-- その場を開ける人なら、誰でも外せる（外すと NULL に戻る）。この列を足す前に置いた気づきは、札が無い。
ALTER TABLE notices ADD COLUMN working_by TEXT;
