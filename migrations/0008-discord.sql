-- Discord の知らせ先（決まり「Discord への知らせ」）。場を作る時に入れた、Discord の Webhook の URL。
-- 入れずに作った場は NULL（知らせは出ない）。場を作った後には変えない。
-- 知らせ先は秘密なので、場を読む受け口では返さない。
ALTER TABLE places ADD COLUMN discord_webhook TEXT;
