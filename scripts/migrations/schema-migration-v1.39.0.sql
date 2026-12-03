CREATE TABLE IF NOT EXISTS website_articles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    website_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    markdown TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (website_id, content_hash),
    FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_website_articles_history ON website_articles(website_id, id DESC, title, created_at);
CREATE INDEX IF NOT EXISTS idx_website_articles_all ON website_articles(id DESC, website_id, title, created_at);
