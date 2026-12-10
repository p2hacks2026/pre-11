-- GitHub から取り込んだ版の出どころ（決まり「ファイルを選ぶ」「版の出どころ」「最新を取り込む」）。
-- 端末のファイルで作った版は、どれも NULL。
-- github_sha は、取り込んだ時の、GitHub の側のファイルの中身の印（中身が変わったかを見るため）。取り込んだ時刻は、版の created_at。
ALTER TABLE versions ADD COLUMN github_repo TEXT;   -- リポジトリの名前（持ち主/名前）
ALTER TABLE versions ADD COLUMN github_branch TEXT; -- ブランチ
ALTER TABLE versions ADD COLUMN github_path TEXT;   -- ファイルの場所
ALTER TABLE versions ADD COLUMN github_sha TEXT;    -- 中身の印
