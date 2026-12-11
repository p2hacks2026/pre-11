-- 決まり「クラメちゃんの提案」の回数の上限。数えるのは回数だけで、送った物と提案は残さない。1時間より前の行は消す。
CREATE TABLE suggestion_requests (
  place_id TEXT NOT NULL,   -- 聞いた場
  requester TEXT NOT NULL,  -- 聞いた端末の印（IP の印。IP そのものは残さない）
  created_at TEXT NOT NULL  -- 聞いた時刻（ISO 8601、UTC）
);

CREATE INDEX suggestion_requests_created ON suggestion_requests (created_at);
