-- 場の合言葉（決まり「場の URL と合言葉」）。場を作った時に、道具が決める、英数字8文字。
-- 合言葉で場を開く（決まり「途中の場を開く」）ので、場ごとに違う物にする。
-- この列を足す前に作った場は、合言葉が無い（NULL）。
ALTER TABLE places ADD COLUMN password TEXT;
CREATE UNIQUE INDEX places_by_password ON places (password);
