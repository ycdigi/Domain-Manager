-- v1.32.0 must be applied first. Receipt time enforces the per-website GSC interval.
ALTER TABLE website_top_page_snapshots ADD COLUMN gsc_json TEXT CHECK(gsc_json IS NULL OR json_valid(gsc_json));
ALTER TABLE website_top_page_snapshots ADD COLUMN gsc_saved_at TEXT;
CREATE INDEX idx_top_pages_gsc_saved ON website_top_page_snapshots(website_id,gsc_saved_at);
