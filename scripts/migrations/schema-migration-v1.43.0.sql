ALTER TABLE website_tasks ADD COLUMN article_request_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_website_article_task ON website_tasks(website_id,article_request_id) WHERE article_request_id IS NOT NULL;
