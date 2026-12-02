-- Restore the pre-v1.37 predicate together with its matching application version.
-- Run both statements in one atomic execution batch. No business data is changed.
DROP INDEX IF EXISTS idx_monitor_attention;
CREATE INDEX idx_monitor_attention ON website_monitors(status,website_id) WHERE status IN ('failure','review','incomplete');
