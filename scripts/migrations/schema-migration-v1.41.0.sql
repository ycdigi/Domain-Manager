CREATE TABLE IF NOT EXISTS website_keyword_reports (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 website_id INTEGER NOT NULL REFERENCES websites(id) ON DELETE CASCADE,
 domain TEXT NOT NULL,
 scope TEXT NOT NULL,
 report_date TEXT NOT NULL,
 country TEXT NOT NULL,
 keyword_count INTEGER NOT NULL DEFAULT 0,
 page_count INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(website_id,domain,scope,report_date)
);
CREATE INDEX IF NOT EXISTS idx_keyword_reports_site ON website_keyword_reports(website_id,report_date DESC,id DESC,domain,country,keyword_count,page_count,created_at,updated_at,scope);
CREATE INDEX IF NOT EXISTS idx_keyword_reports_all ON website_keyword_reports(report_date DESC,id DESC);
CREATE TABLE IF NOT EXISTS website_keyword_entries (
 report_id INTEGER NOT NULL REFERENCES website_keyword_reports(id) ON DELETE CASCADE,
 country TEXT NOT NULL,
 keyword_key TEXT NOT NULL,
 keyword TEXT NOT NULL,
 position INTEGER NOT NULL CHECK(position BETWEEN 1 AND 100),
 volume INTEGER,
 kd REAL,
 cpc REAL,
 traffic REAL,
 url TEXT NOT NULL,
 intents TEXT NOT NULL,
 captured_at TEXT NOT NULL,
 source_hash TEXT NOT NULL,
 PRIMARY KEY(report_id,country,keyword_key)
);
CREATE TRIGGER IF NOT EXISTS keyword_entry_added AFTER INSERT ON website_keyword_entries BEGIN
 UPDATE website_keyword_reports SET keyword_count=keyword_count+1 WHERE id=NEW.report_id;
END;
CREATE TRIGGER IF NOT EXISTS keyword_entry_removed AFTER DELETE ON website_keyword_entries BEGIN
 UPDATE website_keyword_reports SET keyword_count=keyword_count-1 WHERE id=OLD.report_id;
END;
ALTER TABLE website_keyword_snapshots ADD COLUMN report_id INTEGER REFERENCES website_keyword_reports(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_keyword_snapshot_report ON website_keyword_snapshots(report_id,page_offset,page_limit);
