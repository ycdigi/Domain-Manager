-- Apply once after v1.35; operational metadata only.
ALTER TABLE monitor_runner ADD COLUMN next_favicon_scan_at TEXT;
ALTER TABLE monitor_runner ADD COLUMN next_prune_at TEXT;
CREATE INDEX IF NOT EXISTS idx_monitor_attention ON website_monitors(status,website_id) WHERE status IN ('failure','review','incomplete');
CREATE INDEX IF NOT EXISTS idx_websites_due_action ON websites(next_action_due_date,id) WHERE lifecycle='active' AND next_action_status<>'已完成' AND next_action_due_date IS NOT NULL;
