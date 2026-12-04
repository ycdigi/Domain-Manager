-- Per-business-table revisions. No credentials or operational logs enter the replica.
CREATE TABLE IF NOT EXISTS business_versions(name TEXT PRIMARY KEY,version INTEGER NOT NULL DEFAULT 0);
INSERT OR IGNORE INTO business_versions(name) VALUES('prompt_categories');
CREATE TRIGGER IF NOT EXISTS sync_prompt_categories_insert AFTER INSERT ON prompt_categories
BEGIN UPDATE business_versions SET version=version+1 WHERE name='prompt_categories'; END;
CREATE TRIGGER IF NOT EXISTS sync_prompt_categories_update AFTER UPDATE ON prompt_categories
WHEN OLD."id" IS NOT NEW."id" OR OLD."name" IS NOT NEW."name" OR OLD."created_at" IS NOT NEW."created_at" OR OLD."updated_at" IS NOT NEW."updated_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='prompt_categories'; END;
CREATE TRIGGER IF NOT EXISTS sync_prompt_categories_delete AFTER DELETE ON prompt_categories
BEGIN UPDATE business_versions SET version=version+1 WHERE name='prompt_categories'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('prompts');
CREATE TRIGGER IF NOT EXISTS sync_prompts_insert AFTER INSERT ON prompts
BEGIN UPDATE business_versions SET version=version+1 WHERE name='prompts'; END;
CREATE TRIGGER IF NOT EXISTS sync_prompts_update AFTER UPDATE ON prompts
WHEN OLD."id" IS NOT NEW."id" OR OLD."category_id" IS NOT NEW."category_id" OR OLD."title" IS NOT NEW."title" OR OLD."content" IS NOT NEW."content" OR OLD."is_favorite" IS NOT NEW."is_favorite" OR OLD."created_at" IS NOT NEW."created_at" OR OLD."updated_at" IS NOT NEW."updated_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='prompts'; END;
CREATE TRIGGER IF NOT EXISTS sync_prompts_delete AFTER DELETE ON prompts
BEGIN UPDATE business_versions SET version=version+1 WHERE name='prompts'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('websites');
CREATE TRIGGER IF NOT EXISTS sync_websites_insert AFTER INSERT ON websites
BEGIN UPDATE business_versions SET version=version+1 WHERE name='websites'; END;
CREATE TRIGGER IF NOT EXISTS sync_websites_update AFTER UPDATE ON websites
WHEN OLD."id" IS NOT NEW."id" OR OLD."name" IS NOT NEW."name" OR OLD."stage" IS NOT NEW."stage" OR OLD."lifecycle" IS NOT NEW."lifecycle" OR OLD."ownership" IS NOT NEW."ownership" OR OLD."industry" IS NOT NEW."industry" OR OLD."platform" IS NOT NEW."platform" OR OLD."platform_other" IS NOT NEW."platform_other" OR OLD."github_push_url" IS NOT NEW."github_push_url" OR OLD."wp_login_url" IS NOT NEW."wp_login_url" OR OLD."adsense_account_id" IS NOT NEW."adsense_account_id" OR OLD."adsense_connected" IS NOT NEW."adsense_connected" OR OLD."adsense_opened_date" IS NOT NEW."adsense_opened_date" OR OLD."gsc_connected" IS NOT NEW."gsc_connected" OR OLD."seo_last_date" IS NOT NEW."seo_last_date" OR OLD."daily_clicks" IS NOT NEW."daily_clicks" OR OLD."daily_clicks_range" IS NOT NEW."daily_clicks_range" OR OLD."clicks_updated_date" IS NOT NEW."clicks_updated_date" OR OLD."calculator_count" IS NOT NEW."calculator_count" OR OLD."article_count" IS NOT NEW."article_count" OR OLD."computer_name" IS NOT NEW."computer_name" OR OLD."content_stats_updated_date" IS NOT NEW."content_stats_updated_date" OR OLD."potential" IS NOT NEW."potential" OR OLD."priority_order" IS NOT NEW."priority_order" OR OLD."next_action" IS NOT NEW."next_action" OR OLD."next_action_due_date" IS NOT NEW."next_action_due_date" OR OLD."next_action_status" IS NOT NEW."next_action_status" OR OLD."new_site_override" IS NOT NEW."new_site_override" OR OLD."page_count" IS NOT NEW."page_count" OR OLD."created_at" IS NOT NEW."created_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='websites'; END;
CREATE TRIGGER IF NOT EXISTS sync_websites_delete AFTER DELETE ON websites
BEGIN UPDATE business_versions SET version=version+1 WHERE name='websites'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('domains');
CREATE TRIGGER IF NOT EXISTS sync_domains_insert AFTER INSERT ON domains
BEGIN UPDATE business_versions SET version=version+1 WHERE name='domains'; END;
CREATE TRIGGER IF NOT EXISTS sync_domains_update AFTER UPDATE ON domains
WHEN OLD."id" IS NOT NEW."id" OR OLD."website_id" IS NOT NEW."website_id" OR OLD."domain" IS NOT NEW."domain" OR OLD."registrar" IS NOT NEW."registrar" OR OLD."registrar_link" IS NOT NEW."registrar_link" OR OLD."registrar_date" IS NOT NEW."registrar_date" OR OLD."expiry_date" IS NOT NEW."expiry_date" OR OLD."dns_config" IS NOT NEW."dns_config" OR OLD."renewal_price" IS NOT NEW."renewal_price" OR OLD."renewal_currency" IS NOT NEW."renewal_currency" OR OLD."renewal_period_months" IS NOT NEW."renewal_period_months" OR OLD."renewal_price_checked_date" IS NOT NEW."renewal_price_checked_date" OR OLD."service_type" IS NOT NEW."service_type" OR OLD."domain_role" IS NOT NEW."domain_role" OR OLD."is_primary" IS NOT NEW."is_primary" OR OLD."status" IS NOT NEW."status" OR OLD."memo" IS NOT NEW."memo" OR OLD."last_status_check_at" IS NOT NEW."last_status_check_at" OR OLD."created_at" IS NOT NEW."created_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='domains'; END;
CREATE TRIGGER IF NOT EXISTS sync_domains_delete AFTER DELETE ON domains
BEGIN UPDATE business_versions SET version=version+1 WHERE name='domains'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('website_search_snapshots');
CREATE TRIGGER IF NOT EXISTS sync_website_search_snapshots_insert AFTER INSERT ON website_search_snapshots
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_search_snapshots'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_search_snapshots_update AFTER UPDATE ON website_search_snapshots
WHEN OLD."id" IS NOT NEW."id" OR OLD."website_id" IS NOT NEW."website_id" OR OLD."domain" IS NOT NEW."domain" OR OLD."query" IS NOT NEW."query" OR OLD."scope" IS NOT NEW."scope" OR OLD."estimated_count" IS NOT NEW."estimated_count" OR OLD."source_url" IS NOT NEW."source_url" OR OLD."captured_at" IS NOT NEW."captured_at" OR OLD."saved_at" IS NOT NEW."saved_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_search_snapshots'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_search_snapshots_delete AFTER DELETE ON website_search_snapshots
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_search_snapshots'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('domain_seo_snapshots');
CREATE TRIGGER IF NOT EXISTS sync_domain_seo_snapshots_insert AFTER INSERT ON domain_seo_snapshots
BEGIN UPDATE business_versions SET version=version+1 WHERE name='domain_seo_snapshots'; END;
CREATE TRIGGER IF NOT EXISTS sync_domain_seo_snapshots_update AFTER UPDATE ON domain_seo_snapshots
WHEN OLD."id" IS NOT NEW."id" OR OLD."domain_id" IS NOT NEW."domain_id" OR OLD."domain" IS NOT NEW."domain" OR OLD."source" IS NOT NEW."source" OR OLD."organic_keywords" IS NOT NEW."organic_keywords" OR OLD."metrics_json" IS NOT NEW."metrics_json" OR OLD."captured_at" IS NOT NEW."captured_at" OR OLD."saved_at" IS NOT NEW."saved_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='domain_seo_snapshots'; END;
CREATE TRIGGER IF NOT EXISTS sync_domain_seo_snapshots_delete AFTER DELETE ON domain_seo_snapshots
BEGIN UPDATE business_versions SET version=version+1 WHERE name='domain_seo_snapshots'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('website_income');
CREATE TRIGGER IF NOT EXISTS sync_website_income_insert AFTER INSERT ON website_income
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_income'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_income_update AFTER UPDATE ON website_income
WHEN OLD."id" IS NOT NEW."id" OR OLD."website_id" IS NOT NEW."website_id" OR OLD."income_month" IS NOT NEW."income_month" OR OLD."source" IS NOT NEW."source" OR OLD."currency" IS NOT NEW."currency" OR OLD."amount" IS NOT NEW."amount" OR OLD."memo" IS NOT NEW."memo" OR OLD."created_at" IS NOT NEW."created_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_income'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_income_delete AFTER DELETE ON website_income
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_income'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('website_effort');
CREATE TRIGGER IF NOT EXISTS sync_website_effort_insert AFTER INSERT ON website_effort
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_effort'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_effort_update AFTER UPDATE ON website_effort
WHEN OLD."id" IS NOT NEW."id" OR OLD."website_id" IS NOT NEW."website_id" OR OLD."week_start" IS NOT NEW."week_start" OR OLD."hours" IS NOT NEW."hours" OR OLD."memo" IS NOT NEW."memo" OR OLD."created_at" IS NOT NEW."created_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_effort'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_effort_delete AFTER DELETE ON website_effort
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_effort'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('website_tasks');
CREATE TRIGGER IF NOT EXISTS sync_website_tasks_insert AFTER INSERT ON website_tasks
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_tasks'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_tasks_update AFTER UPDATE ON website_tasks
WHEN OLD."article_request_id" IS NOT NEW."article_request_id" OR OLD."seo_evidence_json" IS NOT NEW."seo_evidence_json" OR OLD."target_url" IS NOT NEW."target_url" OR OLD."id" IS NOT NEW."id" OR OLD."website_id" IS NOT NEW."website_id" OR OLD."task_type" IS NOT NEW."task_type" OR OLD."title" IS NOT NEW."title" OR OLD."description" IS NOT NEW."description" OR OLD."status" IS NOT NEW."status" OR OLD."completion_summary" IS NOT NEW."completion_summary" OR OLD."result_url" IS NOT NEW."result_url" OR OLD."due_at" IS NOT NEW."due_at" OR OLD."completed_at" IS NOT NEW."completed_at" OR OLD."review_of_task_id" IS NOT NEW."review_of_task_id" OR OLD."review_delay_days" IS NOT NEW."review_delay_days" OR OLD."review_window_days" IS NOT NEW."review_window_days" OR OLD."review_conclusion" IS NOT NEW."review_conclusion" OR OLD."review_basis" IS NOT NEW."review_basis" OR OLD."baseline_missing" IS NOT NEW."baseline_missing" OR OLD."created_at" IS NOT NEW."created_at" OR OLD."updated_at" IS NOT NEW."updated_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_tasks'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_tasks_delete AFTER DELETE ON website_tasks
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_tasks'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('website_click_snapshots');
CREATE TRIGGER IF NOT EXISTS sync_website_click_snapshots_insert AFTER INSERT ON website_click_snapshots
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_click_snapshots'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_click_snapshots_update AFTER UPDATE ON website_click_snapshots
WHEN OLD."id" IS NOT NEW."id" OR OLD."task_id" IS NOT NEW."task_id" OR OLD."period_kind" IS NOT NEW."period_kind" OR OLD."period_start" IS NOT NEW."period_start" OR OLD."period_end" IS NOT NEW."period_end" OR OLD."clicks" IS NOT NEW."clicks" OR OLD."created_at" IS NOT NEW."created_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_click_snapshots'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_click_snapshots_delete AFTER DELETE ON website_click_snapshots
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_click_snapshots'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('website_top_page_snapshots');
CREATE TRIGGER IF NOT EXISTS sync_website_top_page_snapshots_insert AFTER INSERT ON website_top_page_snapshots
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_top_page_snapshots'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_top_page_snapshots_update AFTER UPDATE ON website_top_page_snapshots
WHEN OLD."website_id" IS NOT NEW."website_id" OR OLD."recorded_date" IS NOT NEW."recorded_date" OR OLD."pages_json" IS NOT NEW."pages_json" OR OLD."gsc_json" IS NOT NEW."gsc_json" OR OLD."gsc_saved_at" IS NOT NEW."gsc_saved_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_top_page_snapshots'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_top_page_snapshots_delete AFTER DELETE ON website_top_page_snapshots
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_top_page_snapshots'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('gsc_accounts');
CREATE TRIGGER IF NOT EXISTS sync_gsc_accounts_insert AFTER INSERT ON gsc_accounts
BEGIN UPDATE business_versions SET version=version+1 WHERE name='gsc_accounts'; END;
CREATE TRIGGER IF NOT EXISTS sync_gsc_accounts_update AFTER UPDATE ON gsc_accounts
WHEN OLD."id" IS NOT NEW."id" OR OLD."name" IS NOT NEW."name" OR OLD."email" IS NOT NEW."email" OR OLD."created_at" IS NOT NEW."created_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='gsc_accounts'; END;
CREATE TRIGGER IF NOT EXISTS sync_gsc_accounts_delete AFTER DELETE ON gsc_accounts
BEGIN UPDATE business_versions SET version=version+1 WHERE name='gsc_accounts'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('website_gsc_accounts');
CREATE TRIGGER IF NOT EXISTS sync_website_gsc_accounts_insert AFTER INSERT ON website_gsc_accounts
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_gsc_accounts'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_gsc_accounts_update AFTER UPDATE ON website_gsc_accounts
WHEN OLD."website_id" IS NOT NEW."website_id" OR OLD."account_id" IS NOT NEW."account_id"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_gsc_accounts'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_gsc_accounts_delete AFTER DELETE ON website_gsc_accounts
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_gsc_accounts'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('website_work_records');
CREATE TRIGGER IF NOT EXISTS sync_website_work_records_insert AFTER INSERT ON website_work_records
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_work_records'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_work_records_update AFTER UPDATE ON website_work_records
WHEN OLD."id" IS NOT NEW."id" OR OLD."website_id" IS NOT NEW."website_id" OR OLD."kind" IS NOT NEW."kind" OR OLD."request_id" IS NOT NEW."request_id" OR OLD."created_at" IS NOT NEW."created_at" OR OLD."voided_at" IS NOT NEW."voided_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_work_records'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_work_records_delete AFTER DELETE ON website_work_records
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_work_records'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('website_articles');
CREATE TRIGGER IF NOT EXISTS sync_website_articles_insert AFTER INSERT ON website_articles
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_articles'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_articles_update AFTER UPDATE ON website_articles
WHEN OLD."id" IS NOT NEW."id" OR OLD."website_id" IS NOT NEW."website_id" OR OLD."title" IS NOT NEW."title" OR OLD."markdown" IS NOT NEW."markdown" OR OLD."content_hash" IS NOT NEW."content_hash" OR OLD."created_at" IS NOT NEW."created_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_articles'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_articles_delete AFTER DELETE ON website_articles
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_articles'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('website_keyword_snapshots');
CREATE TRIGGER IF NOT EXISTS sync_website_keyword_snapshots_insert AFTER INSERT ON website_keyword_snapshots
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_keyword_snapshots'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_keyword_snapshots_update AFTER UPDATE ON website_keyword_snapshots
WHEN OLD."id" IS NOT NEW."id" OR OLD."website_id" IS NOT NEW."website_id" OR OLD."domain" IS NOT NEW."domain" OR OLD."scope" IS NOT NEW."scope" OR OLD."report_date" IS NOT NEW."report_date" OR OLD."country" IS NOT NEW."country" OR OLD."row_count" IS NOT NEW."row_count" OR OLD."page_offset" IS NOT NEW."page_offset" OR OLD."page_limit" IS NOT NEW."page_limit" OR OLD."source_url" IS NOT NEW."source_url" OR OLD."rows_json" IS NOT NEW."rows_json" OR OLD."content_hash" IS NOT NEW."content_hash" OR OLD."captured_at" IS NOT NEW."captured_at" OR OLD."saved_at" IS NOT NEW."saved_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_keyword_snapshots'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_keyword_snapshots_delete AFTER DELETE ON website_keyword_snapshots
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_keyword_snapshots'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('website_gsc_query_reports');
CREATE TRIGGER IF NOT EXISTS sync_website_gsc_query_reports_insert AFTER INSERT ON website_gsc_query_reports
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_gsc_query_reports'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_gsc_query_reports_update AFTER UPDATE ON website_gsc_query_reports
WHEN OLD."id" IS NOT NEW."id" OR OLD."website_id" IS NOT NEW."website_id" OR OLD."scope" IS NOT NEW."scope" OR OLD."property" IS NOT NEW."property" OR OLD."period_start" IS NOT NEW."period_start" OR OLD."period_end" IS NOT NEW."period_end" OR OLD."search_type" IS NOT NEW."search_type" OR OLD."country" IS NOT NEW."country" OR OLD."device" IS NOT NEW."device" OR OLD."page" IS NOT NEW."page" OR OLD."page_filter" IS NOT NEW."page_filter" OR OLD."coverage" IS NOT NEW."coverage" OR OLD."captured_at" IS NOT NEW."captured_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_gsc_query_reports'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_gsc_query_reports_delete AFTER DELETE ON website_gsc_query_reports
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_gsc_query_reports'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('website_gsc_query_entries');
CREATE TRIGGER IF NOT EXISTS sync_website_gsc_query_entries_insert AFTER INSERT ON website_gsc_query_entries
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_gsc_query_entries'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_gsc_query_entries_update AFTER UPDATE ON website_gsc_query_entries
WHEN OLD."report_id" IS NOT NEW."report_id" OR OLD."query" IS NOT NEW."query" OR OLD."clicks" IS NOT NEW."clicks" OR OLD."impressions" IS NOT NEW."impressions" OR OLD."position" IS NOT NEW."position" OR OLD."captured_at" IS NOT NEW."captured_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_gsc_query_entries'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_gsc_query_entries_delete AFTER DELETE ON website_gsc_query_entries
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_gsc_query_entries'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('website_keyword_reports');
CREATE TRIGGER IF NOT EXISTS sync_website_keyword_reports_insert AFTER INSERT ON website_keyword_reports
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_keyword_reports'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_keyword_reports_update AFTER UPDATE ON website_keyword_reports
WHEN OLD."id" IS NOT NEW."id" OR OLD."website_id" IS NOT NEW."website_id" OR OLD."domain" IS NOT NEW."domain" OR OLD."scope" IS NOT NEW."scope" OR OLD."report_date" IS NOT NEW."report_date" OR OLD."country" IS NOT NEW."country" OR OLD."keyword_count" IS NOT NEW."keyword_count" OR OLD."page_count" IS NOT NEW."page_count" OR OLD."created_at" IS NOT NEW."created_at" OR OLD."updated_at" IS NOT NEW."updated_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_keyword_reports'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_keyword_reports_delete AFTER DELETE ON website_keyword_reports
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_keyword_reports'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('website_keyword_entries');
CREATE TRIGGER IF NOT EXISTS sync_website_keyword_entries_insert AFTER INSERT ON website_keyword_entries
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_keyword_entries'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_keyword_entries_update AFTER UPDATE ON website_keyword_entries
WHEN OLD."report_id" IS NOT NEW."report_id" OR OLD."country" IS NOT NEW."country" OR OLD."keyword_key" IS NOT NEW."keyword_key" OR OLD."keyword" IS NOT NEW."keyword" OR OLD."position" IS NOT NEW."position" OR OLD."volume" IS NOT NEW."volume" OR OLD."kd" IS NOT NEW."kd" OR OLD."cpc" IS NOT NEW."cpc" OR OLD."traffic" IS NOT NEW."traffic" OR OLD."url" IS NOT NEW."url" OR OLD."intents" IS NOT NEW."intents" OR OLD."captured_at" IS NOT NEW."captured_at" OR OLD."source_hash" IS NOT NEW."source_hash"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_keyword_entries'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_keyword_entries_delete AFTER DELETE ON website_keyword_entries
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_keyword_entries'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('website_operations');
CREATE TRIGGER IF NOT EXISTS sync_website_operations_insert AFTER INSERT ON website_operations
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_operations'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_operations_update AFTER UPDATE ON website_operations
WHEN OLD."id" IS NOT NEW."id" OR OLD."website_id" IS NOT NEW."website_id" OR OLD."operation_date" IS NOT NEW."operation_date" OR OLD."operation_kind" IS NOT NEW."operation_kind" OR OLD."created_at" IS NOT NEW."created_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_operations'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_operations_delete AFTER DELETE ON website_operations
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_operations'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('website_ai_notes');
CREATE TRIGGER IF NOT EXISTS sync_website_ai_notes_insert AFTER INSERT ON website_ai_notes
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_ai_notes'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_ai_notes_update AFTER UPDATE ON website_ai_notes
WHEN OLD."id" IS NOT NEW."id" OR OLD."website_id" IS NOT NEW."website_id" OR OLD."kind" IS NOT NEW."kind" OR OLD."content" IS NOT NEW."content" OR OLD."created_at" IS NOT NEW."created_at" OR OLD."updated_at" IS NOT NEW."updated_at" OR OLD."archived_at" IS NOT NEW."archived_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_ai_notes'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_ai_notes_delete AFTER DELETE ON website_ai_notes
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_ai_notes'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('website_ai_note_versions');
CREATE TRIGGER IF NOT EXISTS sync_website_ai_note_versions_insert AFTER INSERT ON website_ai_note_versions
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_ai_note_versions'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_ai_note_versions_update AFTER UPDATE ON website_ai_note_versions
WHEN OLD."id" IS NOT NEW."id" OR OLD."note_id" IS NOT NEW."note_id" OR OLD."kind" IS NOT NEW."kind" OR OLD."content" IS NOT NEW."content" OR OLD."version_no" IS NOT NEW."version_no" OR OLD."created_at" IS NOT NEW."created_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_ai_note_versions'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_ai_note_versions_delete AFTER DELETE ON website_ai_note_versions
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_ai_note_versions'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('adsense_accounts');
CREATE TRIGGER IF NOT EXISTS sync_adsense_accounts_insert AFTER INSERT ON adsense_accounts
BEGIN UPDATE business_versions SET version=version+1 WHERE name='adsense_accounts'; END;
CREATE TRIGGER IF NOT EXISTS sync_adsense_accounts_update AFTER UPDATE ON adsense_accounts
WHEN OLD."id" IS NOT NEW."id" OR OLD."name" IS NOT NEW."name" OR OLD."owner" IS NOT NEW."owner" OR OLD."currency" IS NOT NEW."currency" OR OLD."status" IS NOT NEW."status" OR OLD."publisher_id" IS NOT NEW."publisher_id" OR OLD."opened_date" IS NOT NEW."opened_date" OR OLD."memo" IS NOT NEW."memo" OR OLD."created_at" IS NOT NEW."created_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='adsense_accounts'; END;
CREATE TRIGGER IF NOT EXISTS sync_adsense_accounts_delete AFTER DELETE ON adsense_accounts
BEGIN UPDATE business_versions SET version=version+1 WHERE name='adsense_accounts'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('adsense_income');
CREATE TRIGGER IF NOT EXISTS sync_adsense_income_insert AFTER INSERT ON adsense_income
BEGIN UPDATE business_versions SET version=version+1 WHERE name='adsense_income'; END;
CREATE TRIGGER IF NOT EXISTS sync_adsense_income_update AFTER UPDATE ON adsense_income
WHEN OLD."id" IS NOT NEW."id" OR OLD."adsense_account_id" IS NOT NEW."adsense_account_id" OR OLD."income_month" IS NOT NEW."income_month" OR OLD."amount_usd" IS NOT NEW."amount_usd" OR OLD."amount_cny" IS NOT NEW."amount_cny" OR OLD."transfer_date" IS NOT NEW."transfer_date" OR OLD."memo" IS NOT NEW."memo" OR OLD."created_at" IS NOT NEW."created_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='adsense_income'; END;
CREATE TRIGGER IF NOT EXISTS sync_adsense_income_delete AFTER DELETE ON adsense_income
BEGIN UPDATE business_versions SET version=version+1 WHERE name='adsense_income'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('provider_accounts');
CREATE TRIGGER IF NOT EXISTS sync_provider_accounts_insert AFTER INSERT ON provider_accounts
BEGIN UPDATE business_versions SET version=version+1 WHERE name='provider_accounts'; END;
CREATE TRIGGER IF NOT EXISTS sync_provider_accounts_update AFTER UPDATE ON provider_accounts
WHEN OLD."id" IS NOT NEW."id" OR OLD."provider" IS NOT NEW."provider" OR OLD."name" IS NOT NEW."name" OR OLD."provider_name" IS NOT NEW."provider_name" OR OLD."github_username" IS NOT NEW."github_username" OR OLD."login_email" IS NOT NEW."login_email" OR OLD."status" IS NOT NEW."status" OR OLD."memo" IS NOT NEW."memo" OR OLD."created_at" IS NOT NEW."created_at" OR OLD."updated_at" IS NOT NEW."updated_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='provider_accounts'; END;
CREATE TRIGGER IF NOT EXISTS sync_provider_accounts_delete AFTER DELETE ON provider_accounts
BEGIN UPDATE business_versions SET version=version+1 WHERE name='provider_accounts'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('provider_resources');
CREATE TRIGGER IF NOT EXISTS sync_provider_resources_insert AFTER INSERT ON provider_resources
BEGIN UPDATE business_versions SET version=version+1 WHERE name='provider_resources'; END;
CREATE TRIGGER IF NOT EXISTS sync_provider_resources_update AFTER UPDATE ON provider_resources
WHEN OLD."id" IS NOT NEW."id" OR OLD."account_id" IS NOT NEW."account_id" OR OLD."provider" IS NOT NEW."provider" OR OLD."name" IS NOT NEW."name" OR OLD."resource_url" IS NOT NEW."resource_url" OR OLD."identifier" IS NOT NEW."identifier" OR OLD."ip_address" IS NOT NEW."ip_address" OR OLD."port" IS NOT NEW."port" OR OLD."region" IS NOT NEW."region" OR OLD."status" IS NOT NEW."status" OR OLD."expires_at" IS NOT NEW."expires_at" OR OLD."memo" IS NOT NEW."memo" OR OLD."created_at" IS NOT NEW."created_at" OR OLD."updated_at" IS NOT NEW."updated_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='provider_resources'; END;
CREATE TRIGGER IF NOT EXISTS sync_provider_resources_delete AFTER DELETE ON provider_resources
BEGIN UPDATE business_versions SET version=version+1 WHERE name='provider_resources'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('website_resources');
CREATE TRIGGER IF NOT EXISTS sync_website_resources_insert AFTER INSERT ON website_resources
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_resources'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_resources_update AFTER UPDATE ON website_resources
WHEN OLD."id" IS NOT NEW."id" OR OLD."website_id" IS NOT NEW."website_id" OR OLD."resource_id" IS NOT NEW."resource_id" OR OLD."role" IS NOT NEW."role" OR OLD."is_primary" IS NOT NEW."is_primary" OR OLD."memo" IS NOT NEW."memo" OR OLD."created_at" IS NOT NEW."created_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_resources'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_resources_delete AFTER DELETE ON website_resources
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_resources'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('website_accounts');
CREATE TRIGGER IF NOT EXISTS sync_website_accounts_insert AFTER INSERT ON website_accounts
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_accounts'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_accounts_update AFTER UPDATE ON website_accounts
WHEN OLD."id" IS NOT NEW."id" OR OLD."website_id" IS NOT NEW."website_id" OR OLD."account_id" IS NOT NEW."account_id" OR OLD."memo" IS NOT NEW."memo" OR OLD."created_at" IS NOT NEW."created_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_accounts'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_accounts_delete AFTER DELETE ON website_accounts
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_accounts'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('website_monitors');
CREATE TRIGGER IF NOT EXISTS sync_website_monitors_insert AFTER INSERT ON website_monitors
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_monitors'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_monitors_update AFTER UPDATE ON website_monitors
WHEN OLD."website_id" IS NOT NEW."website_id" OR OLD."domain_id" IS NOT NEW."domain_id" OR OLD."domain" IS NOT NEW."domain" OR OLD."enabled" IS NOT NEW."enabled" OR OLD."allowed_redirect_hosts" IS NOT NEW."allowed_redirect_hosts" OR OLD."status" IS NOT NEW."status" OR OLD."reason" IS NOT NEW."reason" OR OLD."http_status" IS NOT NEW."http_status" OR OLD."response_ms" IS NOT NEW."response_ms" OR OLD."final_url" IS NOT NEW."final_url" OR OLD."title" IS NOT NEW."title" OR OLD."checked_at" IS NOT NEW."checked_at" OR OLD."next_check_at" IS NOT NEW."next_check_at" OR OLD."consecutive_failures" IS NOT NEW."consecutive_failures" OR OLD."config_version" IS NOT NEW."config_version"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_monitors'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_monitors_delete AFTER DELETE ON website_monitors
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_monitors'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('website_monitor_checks');
CREATE TRIGGER IF NOT EXISTS sync_website_monitor_checks_insert AFTER INSERT ON website_monitor_checks
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_monitor_checks'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_monitor_checks_update AFTER UPDATE ON website_monitor_checks
WHEN OLD."id" IS NOT NEW."id" OR OLD."website_id" IS NOT NEW."website_id" OR OLD."domain" IS NOT NEW."domain" OR OLD."checked_at" IS NOT NEW."checked_at" OR OLD."outcome" IS NOT NEW."outcome" OR OLD."reason" IS NOT NEW."reason" OR OLD."http_status" IS NOT NEW."http_status" OR OLD."response_ms" IS NOT NEW."response_ms" OR OLD."final_url" IS NOT NEW."final_url" OR OLD."title" IS NOT NEW."title"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_monitor_checks'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_monitor_checks_delete AFTER DELETE ON website_monitor_checks
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_monitor_checks'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('website_monitor_incidents');
CREATE TRIGGER IF NOT EXISTS sync_website_monitor_incidents_insert AFTER INSERT ON website_monitor_incidents
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_monitor_incidents'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_monitor_incidents_update AFTER UPDATE ON website_monitor_incidents
WHEN OLD."id" IS NOT NEW."id" OR OLD."website_id" IS NOT NEW."website_id" OR OLD."domain" IS NOT NEW."domain" OR OLD."reason" IS NOT NEW."reason" OR OLD."opened_at" IS NOT NEW."opened_at" OR OLD."last_seen_at" IS NOT NEW."last_seen_at" OR OLD."resolved_at" IS NOT NEW."resolved_at" OR OLD."read_at" IS NOT NEW."read_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_monitor_incidents'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_monitor_incidents_delete AFTER DELETE ON website_monitor_incidents
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_monitor_incidents'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('website_batches');
CREATE TRIGGER IF NOT EXISTS sync_website_batches_insert AFTER INSERT ON website_batches
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_batches'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_batches_update AFTER UPDATE ON website_batches
WHEN OLD."id" IS NOT NEW."id" OR OLD."name" IS NOT NEW."name" OR OLD."source" IS NOT NEW."source" OR OLD."goal" IS NOT NEW."goal" OR OLD."hypothesis" IS NOT NEW."hypothesis" OR OLD."status" IS NOT NEW."status" OR OLD."review_conclusion" IS NOT NEW."review_conclusion" OR OLD."next_action" IS NOT NEW."next_action" OR OLD."review_requested_at" IS NOT NEW."review_requested_at" OR OLD."reviewed_at" IS NOT NEW."reviewed_at" OR OLD."archived_at" IS NOT NEW."archived_at" OR OLD."created_at" IS NOT NEW."created_at" OR OLD."updated_at" IS NOT NEW."updated_at"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_batches'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_batches_delete AFTER DELETE ON website_batches
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_batches'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('website_batch_members');
CREATE TRIGGER IF NOT EXISTS sync_website_batch_members_insert AFTER INSERT ON website_batch_members
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_batch_members'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_batch_members_update AFTER UPDATE ON website_batch_members
WHEN OLD."id" IS NOT NEW."id" OR OLD."batch_id" IS NOT NEW."batch_id" OR OLD."website_id" IS NOT NEW."website_id" OR OLD."joined_at" IS NOT NEW."joined_at" OR OLD."member_note" IS NOT NEW."member_note" OR OLD."membership_status" IS NOT NEW."membership_status" OR OLD."removed_at" IS NOT NEW."removed_at" OR OLD."removed_reason" IS NOT NEW."removed_reason"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_batch_members'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_batch_members_delete AFTER DELETE ON website_batch_members
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_batch_members'; END;
INSERT OR IGNORE INTO business_versions(name) VALUES('website_batch_reviews');
CREATE TRIGGER IF NOT EXISTS sync_website_batch_reviews_insert AFTER INSERT ON website_batch_reviews
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_batch_reviews'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_batch_reviews_update AFTER UPDATE ON website_batch_reviews
WHEN OLD."id" IS NOT NEW."id" OR OLD."batch_id" IS NOT NEW."batch_id" OR OLD."reviewed_at" IS NOT NEW."reviewed_at" OR OLD."member_count" IS NOT NEW."member_count" OR OLD."stage_counts" IS NOT NEW."stage_counts" OR OLD."content_totals" IS NOT NEW."content_totals" OR OLD."conclusion" IS NOT NEW."conclusion" OR OLD."next_action" IS NOT NEW."next_action"
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_batch_reviews'; END;
CREATE TRIGGER IF NOT EXISTS sync_website_batch_reviews_delete AFTER DELETE ON website_batch_reviews
BEGIN UPDATE business_versions SET version=version+1 WHERE name='website_batch_reviews'; END;
