-- 明かり（決まり「明かり」）。置いたばかりの気づきは、明かりが消えている（0）。点いている時は 1。
-- その場を開ける人なら、誰でも、点けることも消すこともできる。
ALTER TABLE notices ADD COLUMN lit INTEGER NOT NULL DEFAULT 0;
