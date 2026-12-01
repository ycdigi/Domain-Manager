-- Ahrefs history uses server receipt times; no daily rows or polling.
CREATE TABLE IF NOT EXISTS domain_seo_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    domain_id INTEGER NOT NULL REFERENCES domains(id) ON DELETE CASCADE,
    domain TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'ahrefs' CHECK(source='ahrefs'),
    organic_keywords INTEGER NOT NULL CHECK(organic_keywords>=0),
    metrics_json TEXT NOT NULL,
    captured_at TEXT NOT NULL,
    saved_at TEXT NOT NULL,
    UNIQUE(domain_id,domain,saved_at)
);
CREATE INDEX IF NOT EXISTS idx_domain_seo_latest ON domain_seo_snapshots(domain_id,domain,saved_at DESC);
