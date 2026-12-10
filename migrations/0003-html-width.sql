-- HTML の版（決まり「HTML の置き方」）。
-- versions.kind は 'image' か 'html'。content_type は、HTML の時は 'text/html'。
-- html_width は、HTML の出る幅（'phone' か 'pc'）。画像の版では NULL。
ALTER TABLE versions ADD COLUMN html_width TEXT;
