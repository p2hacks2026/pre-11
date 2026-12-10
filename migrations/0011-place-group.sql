-- 場のつながり（決まり「タブ」）。レビューの場の「＋」から作った場は、元の場とつながり、タブで並ぶ。
-- 値は、つながりの最初の場（「＋」を使わずに作った場）の番号。「＋」を使わずに作った場と、この列を足す前に作った場は NULL（その場が、つながりの最初）。
-- つながりは、足すだけ（外さない、後からつながない）。タブの並びは、作った順（created_at）。
ALTER TABLE places ADD COLUMN group_id TEXT REFERENCES places (id);
CREATE INDEX places_by_group ON places (group_id);
