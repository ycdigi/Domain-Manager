CREATE TABLE IF NOT EXISTS website_keyword_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    website_id INTEGER NOT NULL,
    domain TEXT NOT NULL,
    scope TEXT NOT NULL,
    report_date TEXT NOT NULL,
    country TEXT NOT NULL,
    row_count INTEGER NOT NULL,
    page_offset INTEGER NOT NULL,
    page_limit INTEGER NOT NULL,
    source_url TEXT NOT NULL,
    rows_json TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    captured_at TEXT NOT NULL,
    saved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (website_id, content_hash),
    FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_website_keywords_history ON website_keyword_snapshots(website_id, id DESC, domain, report_date, country, row_count, page_offset, page_limit, captured_at, saved_at);
