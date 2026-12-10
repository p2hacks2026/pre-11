-- GitHub でログインした印（決まり「GitHub でログイン」）。
-- ブラウザには、id だけを、画面の JavaScript から読めないクッキーで渡す。GitHub のトークンは、ここだけに置く。
CREATE TABLE github_logins (
  id TEXT PRIMARY KEY,        -- ログインの印（推測しにくい英数字）
  access_token TEXT NOT NULL, -- GitHub から受け取った、ログインした人として読むためのトークン
  expires_at TEXT NOT NULL,   -- この印を使える期限（ISO 8601、UTC）
  created_at TEXT NOT NULL    -- ログインした時刻（ISO 8601、UTC）
);
