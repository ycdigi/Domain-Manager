CREATE TABLE IF NOT EXISTS website_top_page_snapshots (
 website_id INTEGER NOT NULL REFERENCES websites(id) ON DELETE CASCADE,
 recorded_date TEXT NOT NULL,
 pages_json TEXT NOT NULL CHECK(json_valid(pages_json)),
 PRIMARY KEY(website_id,recorded_date)
);
