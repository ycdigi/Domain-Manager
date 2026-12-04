-- Operational control plane only; business rows and existing retention guards remain intact.
CREATE TABLE IF NOT EXISTS service_state (
 name TEXT PRIMARY KEY,
 last_started_at TEXT,
 last_completed_at TEXT,
 last_activity_at TEXT,
 last_error TEXT,
 next_run_at TEXT,
 lease_token TEXT,
 lease_until TEXT
);
CREATE TABLE IF NOT EXISTS jobs (
 id TEXT PRIMARY KEY,
 type TEXT NOT NULL CHECK(type IN ('monitor_check','favicon_refresh','domain_check','archive','export_backup','keyword_backfill','notification')),
 owner TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','retry','succeeded','dead')),
 priority INTEGER NOT NULL DEFAULT 2 CHECK(priority BETWEEN 0 AND 6),
 dedupe_key TEXT NOT NULL UNIQUE,
 resource_key TEXT NOT NULL,
 retry_of TEXT REFERENCES jobs(id) ON DELETE SET NULL,
 payload_json TEXT NOT NULL CHECK(json_valid(payload_json)),
 result_json TEXT CHECK(result_json IS NULL OR json_valid(result_json)),
 available_at TEXT NOT NULL,
 next_dispatch_at TEXT NOT NULL,
 lease_token TEXT,
 lease_until TEXT,
 attempt_count INTEGER NOT NULL DEFAULT 0,
 max_attempts INTEGER NOT NULL DEFAULT 5 CHECK(max_attempts BETWEEN 1 AND 5),
 trace_id TEXT NOT NULL,
 last_error TEXT,
 created_at TEXT NOT NULL,
 started_at TEXT,
 finished_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_jobs_live_resource ON jobs(resource_key) WHERE status IN ('queued','running','retry');
CREATE INDEX IF NOT EXISTS idx_jobs_dispatch ON jobs(next_dispatch_at,priority,created_at) WHERE status IN ('queued','running','retry');
CREATE INDEX IF NOT EXISTS idx_jobs_retry ON jobs(retry_of) WHERE retry_of IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_jobs_retention ON jobs(finished_at) WHERE status IN ('succeeded','dead');
CREATE TABLE IF NOT EXISTS job_attempts (
 job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
 attempt INTEGER NOT NULL,
 lease_token TEXT NOT NULL,
 started_at TEXT NOT NULL,
 finished_at TEXT,
 outcome TEXT CHECK(outcome IN ('succeeded','retry','dead','expired')),
 error_code TEXT,
 duration_ms INTEGER,
 PRIMARY KEY(job_id,attempt)
);
CREATE INDEX IF NOT EXISTS idx_job_attempts_retention ON job_attempts(finished_at);
CREATE TABLE IF NOT EXISTS job_locks (
 resource TEXT PRIMARY KEY,
 lease_token TEXT NOT NULL,
 lease_until TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ops_incidents (
 id TEXT PRIMARY KEY,
 dedupe_key TEXT NOT NULL,
 severity TEXT NOT NULL CHECK(severity IN ('info','warning','critical')),
 opened_at TEXT NOT NULL,
 last_seen_at TEXT NOT NULL,
 resolved_at TEXT,
 read_at TEXT,
 notified_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ops_open ON ops_incidents(dedupe_key) WHERE resolved_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_ops_history ON ops_incidents(opened_at DESC,id);
CREATE TABLE IF NOT EXISTS archive_objects (
 object_key TEXT PRIMARY KEY,
 source TEXT NOT NULL,
 checksum TEXT NOT NULL,
 row_count INTEGER NOT NULL,
 bytes INTEGER NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('pending','verified')),
 created_at TEXT NOT NULL,
 expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_archive_expiry ON archive_objects(expires_at);
CREATE INDEX IF NOT EXISTS idx_monitor_incidents_site ON website_monitor_incidents(website_id,opened_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS idx_tasks_followup ON website_tasks(due_at,id) WHERE status='待跟进';
CREATE INDEX IF NOT EXISTS idx_tasks_review_due ON website_tasks(due_at,id) WHERE task_type='SEO复查' AND status<>'已完成' AND due_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_site_search_receipt ON website_search_snapshots(website_id,saved_at);
CREATE INDEX IF NOT EXISTS idx_keyword_reports_retention ON website_keyword_reports(report_date);
