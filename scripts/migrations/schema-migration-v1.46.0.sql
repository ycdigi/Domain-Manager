-- Human optimization evidence survives collection retention.
ALTER TABLE website_tasks ADD COLUMN seo_evidence_json TEXT;
ALTER TABLE website_tasks ADD COLUMN target_url TEXT;
