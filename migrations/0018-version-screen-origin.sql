-- GitHub の出どころが無い、移った先の画面のタブ（決まり「移った先の画面」の Kotlin の版と、ふつうの HTML の版）の版にだけ入る、
-- 元のタブ（最初の画面のタブ）の場の番号。画面の path は、github_screen に入れる（Web のアプリの版と同じ列を使い回す）。
-- 元のタブの版と、ほかの版は、NULL。移った先のタブから作ったタブも、いつも最初の画面のタブを指す。
ALTER TABLE versions ADD COLUMN screen_origin TEXT;
