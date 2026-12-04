-- Collection retention: database guards cover single, bulk and concurrent writes.

CREATE TRIGGER IF NOT EXISTS clear_inactive_collections
AFTER UPDATE OF stage,lifecycle ON websites
WHEN (NEW.stage='暂停' OR NEW.lifecycle='stopped')
BEGIN
 DELETE FROM website_keyword_snapshots WHERE website_id=NEW.id;
 DELETE FROM website_keyword_reports WHERE website_id=NEW.id;
 DELETE FROM website_top_page_snapshots WHERE website_id=NEW.id;
 DELETE FROM website_search_snapshots WHERE website_id=NEW.id;
 DELETE FROM domain_seo_snapshots WHERE domain_id IN (SELECT id FROM domains WHERE website_id=NEW.id);
END;

CREATE TRIGGER IF NOT EXISTS guard_website_keyword_snapshots_insert
BEFORE INSERT ON website_keyword_snapshots
WHEN EXISTS(SELECT 1 FROM websites WHERE id=NEW.website_id AND (stage='暂停' OR lifecycle='stopped'))
BEGIN SELECT RAISE(ABORT,'collection_disabled'); END;

CREATE TRIGGER IF NOT EXISTS guard_website_keyword_snapshots_update
BEFORE UPDATE ON website_keyword_snapshots
WHEN EXISTS(SELECT 1 FROM websites WHERE id=NEW.website_id AND (stage='暂停' OR lifecycle='stopped'))
BEGIN SELECT RAISE(ABORT,'collection_disabled'); END;

CREATE TRIGGER IF NOT EXISTS guard_website_keyword_reports_insert
BEFORE INSERT ON website_keyword_reports
WHEN EXISTS(SELECT 1 FROM websites WHERE id=NEW.website_id AND (stage='暂停' OR lifecycle='stopped'))
BEGIN SELECT RAISE(ABORT,'collection_disabled'); END;

CREATE TRIGGER IF NOT EXISTS guard_website_keyword_reports_update
BEFORE UPDATE ON website_keyword_reports
WHEN EXISTS(SELECT 1 FROM websites WHERE id=NEW.website_id AND (stage='暂停' OR lifecycle='stopped'))
BEGIN SELECT RAISE(ABORT,'collection_disabled'); END;

CREATE TRIGGER IF NOT EXISTS guard_website_top_page_snapshots_insert
BEFORE INSERT ON website_top_page_snapshots
WHEN EXISTS(SELECT 1 FROM websites WHERE id=NEW.website_id AND (stage='暂停' OR lifecycle='stopped'))
BEGIN SELECT RAISE(ABORT,'collection_disabled'); END;

CREATE TRIGGER IF NOT EXISTS guard_website_top_page_snapshots_update
BEFORE UPDATE ON website_top_page_snapshots
WHEN EXISTS(SELECT 1 FROM websites WHERE id=NEW.website_id AND (stage='暂停' OR lifecycle='stopped'))
BEGIN SELECT RAISE(ABORT,'collection_disabled'); END;

CREATE TRIGGER IF NOT EXISTS guard_website_search_snapshots_insert
BEFORE INSERT ON website_search_snapshots
WHEN EXISTS(SELECT 1 FROM websites WHERE id=NEW.website_id AND (stage='暂停' OR lifecycle='stopped'))
BEGIN SELECT RAISE(ABORT,'collection_disabled'); END;

CREATE TRIGGER IF NOT EXISTS guard_website_search_snapshots_update
BEFORE UPDATE ON website_search_snapshots
WHEN EXISTS(SELECT 1 FROM websites WHERE id=NEW.website_id AND (stage='暂停' OR lifecycle='stopped'))
BEGIN SELECT RAISE(ABORT,'collection_disabled'); END;

CREATE TRIGGER IF NOT EXISTS guard_domain_seo_snapshots_insert
BEFORE INSERT ON domain_seo_snapshots
WHEN EXISTS(SELECT 1 FROM websites WHERE id=(SELECT website_id FROM domains WHERE id=NEW.domain_id) AND (stage='暂停' OR lifecycle='stopped'))
BEGIN SELECT RAISE(ABORT,'collection_disabled'); END;

CREATE TRIGGER IF NOT EXISTS guard_domain_seo_snapshots_update
BEFORE UPDATE ON domain_seo_snapshots
WHEN EXISTS(SELECT 1 FROM websites WHERE id=(SELECT website_id FROM domains WHERE id=NEW.domain_id) AND (stage='暂停' OR lifecycle='stopped'))
BEGIN SELECT RAISE(ABORT,'collection_disabled'); END;

CREATE TRIGGER IF NOT EXISTS guard_website_keyword_entries_insert
BEFORE INSERT ON website_keyword_entries
WHEN EXISTS(SELECT 1 FROM websites WHERE id=(SELECT website_id FROM website_keyword_reports WHERE id=NEW.report_id) AND (stage='暂停' OR lifecycle='stopped'))
BEGIN SELECT RAISE(ABORT,'collection_disabled'); END;

CREATE TRIGGER IF NOT EXISTS guard_website_keyword_entries_update
BEFORE UPDATE ON website_keyword_entries
WHEN EXISTS(SELECT 1 FROM websites WHERE id=(SELECT website_id FROM website_keyword_reports WHERE id=NEW.report_id) AND (stage='暂停' OR lifecycle='stopped'))
BEGIN SELECT RAISE(ABORT,'collection_disabled'); END;

CREATE TRIGGER IF NOT EXISTS deduplicate_gsc_days_insert
AFTER INSERT ON website_top_page_snapshots
WHEN NEW.gsc_json IS NOT NULL
BEGIN
 UPDATE website_top_page_snapshots
 SET gsc_json=json_set(gsc_json,'$.daily',json(COALESCE((
  SELECT json_group_array(json(day.value)) FROM json_each(website_top_page_snapshots.gsc_json,'$.daily') day
  WHERE NOT EXISTS(SELECT 1 FROM website_top_page_snapshots newer, json_each(newer.gsc_json,'$.daily') recent
   WHERE newer.website_id=website_top_page_snapshots.website_id
    AND json_extract(newer.gsc_json,'$.property')=json_extract(website_top_page_snapshots.gsc_json,'$.property')
    AND (newer.gsc_saved_at>website_top_page_snapshots.gsc_saved_at OR newer.gsc_saved_at=website_top_page_snapshots.gsc_saved_at AND newer.recorded_date>website_top_page_snapshots.recorded_date)
    AND json_extract(recent.value,'$.date')=json_extract(day.value,'$.date'))),'[]')))
 WHERE website_id=NEW.website_id AND gsc_json IS NOT NULL AND EXISTS(
  SELECT 1 FROM json_each(website_top_page_snapshots.gsc_json,'$.daily') day,website_top_page_snapshots newer,json_each(newer.gsc_json,'$.daily') recent
  WHERE newer.website_id=website_top_page_snapshots.website_id
   AND json_extract(newer.gsc_json,'$.property')=json_extract(website_top_page_snapshots.gsc_json,'$.property')
   AND (newer.gsc_saved_at>website_top_page_snapshots.gsc_saved_at OR newer.gsc_saved_at=website_top_page_snapshots.gsc_saved_at AND newer.recorded_date>website_top_page_snapshots.recorded_date)
   AND json_extract(day.value,'$.date')=json_extract(recent.value,'$.date'));
END;

CREATE TRIGGER IF NOT EXISTS deduplicate_gsc_days_update
AFTER UPDATE OF gsc_json ON website_top_page_snapshots
WHEN NEW.gsc_json IS NOT NULL
BEGIN
 UPDATE website_top_page_snapshots
 SET gsc_json=json_set(gsc_json,'$.daily',json(COALESCE((
  SELECT json_group_array(json(day.value)) FROM json_each(website_top_page_snapshots.gsc_json,'$.daily') day
  WHERE NOT EXISTS(SELECT 1 FROM website_top_page_snapshots newer, json_each(newer.gsc_json,'$.daily') recent
   WHERE newer.website_id=website_top_page_snapshots.website_id
    AND json_extract(newer.gsc_json,'$.property')=json_extract(website_top_page_snapshots.gsc_json,'$.property')
    AND (newer.gsc_saved_at>website_top_page_snapshots.gsc_saved_at OR newer.gsc_saved_at=website_top_page_snapshots.gsc_saved_at AND newer.recorded_date>website_top_page_snapshots.recorded_date)
    AND json_extract(recent.value,'$.date')=json_extract(day.value,'$.date'))),'[]')))
 WHERE website_id=NEW.website_id AND gsc_json IS NOT NULL AND EXISTS(
  SELECT 1 FROM json_each(website_top_page_snapshots.gsc_json,'$.daily') day,website_top_page_snapshots newer,json_each(newer.gsc_json,'$.daily') recent
  WHERE newer.website_id=website_top_page_snapshots.website_id
   AND json_extract(newer.gsc_json,'$.property')=json_extract(website_top_page_snapshots.gsc_json,'$.property')
   AND (newer.gsc_saved_at>website_top_page_snapshots.gsc_saved_at OR newer.gsc_saved_at=website_top_page_snapshots.gsc_saved_at AND newer.recorded_date>website_top_page_snapshots.recorded_date)
   AND json_extract(day.value,'$.date')=json_extract(recent.value,'$.date'));
END;

CREATE TABLE IF NOT EXISTS collection_retention (
 id INTEGER PRIMARY KEY CHECK(id=1), next_run_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_top_pages_retention ON website_top_page_snapshots(recorded_date);
CREATE INDEX IF NOT EXISTS idx_keyword_snapshots_retention ON website_keyword_snapshots(report_date);
CREATE INDEX IF NOT EXISTS idx_site_search_retention ON website_search_snapshots(saved_at);
CREATE INDEX IF NOT EXISTS idx_domain_seo_retention ON domain_seo_snapshots(saved_at);

-- Apply current lifecycle policy to existing records. No remote execution is implicit.
UPDATE websites SET lifecycle=lifecycle WHERE lifecycle='stopped' OR stage='暂停';
UPDATE website_top_page_snapshots SET gsc_json=gsc_json WHERE gsc_json IS NOT NULL;
