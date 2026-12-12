-- Web のアプリの、移った先の画面のタブ（決まり「移った先の画面」）の版にだけ入る、画面の path（`/cart` など。`?` と `#` から後ろは入れない）。
-- 元のタブの版（と、ほかの版）は、NULL（最初の画面 `/`）。
ALTER TABLE versions ADD COLUMN github_screen TEXT;
