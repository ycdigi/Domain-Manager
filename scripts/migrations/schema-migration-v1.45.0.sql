-- GSC query samples retain their exact report scope, independently of daily summaries.
CREATE TABLE IF NOT EXISTS website_gsc_query_reports (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 website_id INTEGER NOT NULL REFERENCES websites(id) ON DELETE CASCADE,
 scope TEXT NOT NULL,
 property TEXT NOT NULL,
 period_start TEXT NOT NULL,
 period_end TEXT NOT NULL,
 search_type TEXT NOT NULL CHECK(search_type='web'),
 country TEXT NOT NULL DEFAULT '',
 device TEXT NOT NULL DEFAULT '',
 page TEXT,
 page_filter TEXT,
 coverage TEXT NOT NULL CHECK(coverage='partial'),
 captured_at TEXT NOT NULL,
 UNIQUE(website_id,scope)
);
CREATE TABLE IF NOT EXISTS website_gsc_query_entries (
 report_id INTEGER NOT NULL REFERENCES website_gsc_query_reports(id) ON DELETE CASCADE,
 query TEXT NOT NULL,
 clicks INTEGER NOT NULL CHECK(clicks>=0),
 impressions INTEGER NOT NULL CHECK(impressions>=clicks),
 position REAL CHECK(position>0),
 captured_at TEXT NOT NULL,
 PRIMARY KEY(report_id,query)
);
CREATE INDEX IF NOT EXISTS idx_gsc_queries_site ON website_gsc_query_reports(website_id,period_end DESC,id DESC);
CREATE INDEX IF NOT EXISTS idx_gsc_queries_retention ON website_gsc_query_reports(period_end);
CREATE TRIGGER IF NOT EXISTS clear_inactive_gsc_queries AFTER UPDATE OF stage,lifecycle ON websites
WHEN NEW.stage='暂停' OR NEW.lifecycle='stopped'
BEGIN DELETE FROM website_gsc_query_reports WHERE website_id=NEW.id; END;
CREATE TRIGGER IF NOT EXISTS guard_gsc_queries_insert BEFORE INSERT ON website_gsc_query_reports
WHEN EXISTS(SELECT 1 FROM websites WHERE id=NEW.website_id AND (stage='暂停' OR lifecycle='stopped'))
BEGIN SELECT RAISE(ABORT,'collection_disabled'); END;
CREATE TRIGGER IF NOT EXISTS guard_gsc_queries_update BEFORE UPDATE ON website_gsc_query_reports
WHEN EXISTS(SELECT 1 FROM websites WHERE id=NEW.website_id AND (stage='暂停' OR lifecycle='stopped'))
BEGIN SELECT RAISE(ABORT,'collection_disabled'); END;
