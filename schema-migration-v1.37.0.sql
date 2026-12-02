-- After v1.36. Run both statements in one atomic execution batch.
-- Index-only: preserve every business row and all historical migration files.
DROP INDEX IF EXISTS idx_monitor_attention;
CREATE INDEX idx_monitor_attention ON website_monitors(status,website_id) WHERE status='failure';
