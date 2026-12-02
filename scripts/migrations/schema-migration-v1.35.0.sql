-- Google site: estimates are distinct from verified indexing and content page counts.
CREATE TABLE IF NOT EXISTS website_search_snapshots (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 website_id INTEGER NOT NULL REFERENCES websites(id) ON DELETE CASCADE,
 domain TEXT NOT NULL,
 query TEXT NOT NULL,
 scope TEXT NOT NULL,
 estimated_count INTEGER NOT NULL CHECK(estimated_count>=0),
 source_url TEXT NOT NULL,
 captured_at TEXT NOT NULL,
 saved_at TEXT NOT NULL,
 UNIQUE(website_id,domain,scope,captured_at)
);
CREATE INDEX IF NOT EXISTS idx_website_search_latest ON website_search_snapshots(website_id,domain,scope,captured_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS idx_website_search_history ON website_search_snapshots(website_id,captured_at DESC,id DESC);
