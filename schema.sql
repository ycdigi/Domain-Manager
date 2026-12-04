-- Initial schema for new D1 databases. Upgrade existing databases with versioned migrations.

CREATE TABLE IF NOT EXISTS websites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    lifecycle TEXT NOT NULL DEFAULT 'active' CHECK (lifecycle IN ('active', 'stopped')),
    ownership TEXT NOT NULL DEFAULT '自营网站' CHECK (ownership IN ('未分类', '自营网站', '企业客户网站')),
    industry TEXT,
    platform TEXT NOT NULL DEFAULT '其他',
    platform_other TEXT,
    adsense_account_id INTEGER,
    adsense_connected TEXT NOT NULL DEFAULT '未知' CHECK (adsense_connected IN ('未知', '已开通', '未开通')),
    adsense_opened_date TEXT,
    gsc_connected TEXT NOT NULL DEFAULT '未知' CHECK (gsc_connected IN ('未知', '已开通', '未开通')),
    seo_last_date TEXT,
    daily_clicks INTEGER,
    daily_clicks_range TEXT,
    clicks_updated_date TEXT,
    calculator_count INTEGER CHECK (calculator_count IS NULL OR calculator_count >= 0),
    article_count INTEGER CHECK (article_count IS NULL OR article_count >= 0),
    computer_name TEXT,
    content_stats_updated_date TEXT,
    potential TEXT,
    priority_order INTEGER NOT NULL DEFAULT 0,
    next_action TEXT,
    next_action_due_date TEXT,
    next_action_status TEXT NOT NULL DEFAULT '待做' CHECK (next_action_status IN ('待做', '处理中', '已完成')),
    new_site_override INTEGER CHECK (new_site_override IN (0, 1)),
    page_count INTEGER CHECK (page_count IS NULL OR page_count >= 0),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    github_push_url TEXT,
    wp_login_url TEXT,
    stage TEXT NOT NULL DEFAULT '待评估' CHECK (stage IN ('待评估', '验证', '增长', '平稳', '下降', '维护', '暂停')),
    FOREIGN KEY (adsense_account_id) REFERENCES adsense_accounts(id)
);

CREATE TABLE IF NOT EXISTS domains (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    website_id INTEGER,
    domain TEXT NOT NULL,
    registrar TEXT NOT NULL,
    registrar_link TEXT,
    registrar_date TEXT NOT NULL,
    expiry_date TEXT NOT NULL,
    dns_config TEXT,
    renewal_price REAL CHECK (renewal_price IS NULL OR (renewal_price >= 0 AND renewal_price <= 1000000)),
    renewal_currency TEXT,
    renewal_period_months INTEGER CHECK (renewal_period_months IS NULL OR (renewal_period_months BETWEEN 1 AND 120)),
    renewal_price_checked_date TEXT,
    service_type TEXT NOT NULL,
    domain_role TEXT NOT NULL DEFAULT '主域名' CHECK (domain_role IN ('主域名', '跳转域名', '备用域名')),
    is_primary INTEGER NOT NULL DEFAULT 1 CHECK (is_primary IN (0, 1)),
    status TEXT NOT NULL DEFAULT '离线' CHECK (status IN ('在线', '离线')),
    memo TEXT,
    last_status_check_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_domains_normalized_name ON domains(lower(rtrim(domain, '.')));
CREATE INDEX IF NOT EXISTS idx_domains_website ON domains(website_id);
CREATE INDEX IF NOT EXISTS idx_domains_expiry_date ON domains(expiry_date);
CREATE UNIQUE INDEX IF NOT EXISTS idx_domains_one_primary_per_website ON domains(website_id) WHERE is_primary = 1;
CREATE INDEX IF NOT EXISTS idx_websites_stage_priority ON websites(stage, lifecycle, priority_order);
CREATE INDEX IF NOT EXISTS idx_websites_ownership ON websites(ownership);
CREATE INDEX IF NOT EXISTS idx_websites_platform ON websites(platform);
CREATE INDEX IF NOT EXISTS idx_websites_due_action ON websites(next_action_due_date,id) WHERE lifecycle='active' AND next_action_status<>'已完成' AND next_action_due_date IS NOT NULL;

CREATE TRIGGER IF NOT EXISTS trg_domains_keep_last_delete
BEFORE DELETE ON domains
WHEN OLD.website_id IS NOT NULL AND EXISTS (SELECT 1 FROM websites WHERE id=OLD.website_id)
  AND (SELECT COUNT(*) FROM domains WHERE website_id=OLD.website_id) <= 1
BEGIN
    SELECT RAISE(ABORT, 'website_requires_domain');
END;
CREATE TRIGGER IF NOT EXISTS trg_domains_keep_last_move
BEFORE UPDATE OF website_id ON domains
WHEN OLD.website_id IS NOT NULL AND NEW.website_id IS NOT OLD.website_id
  AND EXISTS (SELECT 1 FROM websites WHERE id=OLD.website_id)
  AND (SELECT COUNT(*) FROM domains WHERE website_id=OLD.website_id) <= 1
BEGIN
    SELECT RAISE(ABORT, 'website_requires_domain');
END;

CREATE TABLE IF NOT EXISTS adsense_accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    owner TEXT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    status TEXT NOT NULL DEFAULT '未知',
    publisher_id TEXT,
    opened_date TEXT,
    memo TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_adsense_accounts_publisher_id ON adsense_accounts(publisher_id) WHERE publisher_id IS NOT NULL AND publisher_id <> '';

CREATE TABLE IF NOT EXISTS adsense_income (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    adsense_account_id INTEGER NOT NULL,
    income_month TEXT NOT NULL,
    amount_usd REAL NOT NULL DEFAULT 0,
    amount_cny REAL,
    transfer_date TEXT,
    memo TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (adsense_account_id, income_month),
    FOREIGN KEY (adsense_account_id) REFERENCES adsense_accounts(id)
);

CREATE TABLE IF NOT EXISTS website_income (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    website_id INTEGER NOT NULL,
    income_month TEXT NOT NULL,
    source TEXT NOT NULL,
    currency TEXT NOT NULL,
    amount REAL NOT NULL CHECK (amount >= 0),
    memo TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (website_id, income_month, source, currency),
    FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_website_income_month ON website_income(website_id, income_month DESC);

CREATE TABLE IF NOT EXISTS website_effort (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    website_id INTEGER NOT NULL,
    week_start TEXT NOT NULL,
    hours REAL NOT NULL CHECK (hours >= 0),
    memo TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (website_id, week_start),
    FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS provider_accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    provider TEXT NOT NULL CHECK (provider IN ('github', 'cloudflare', 'vhost', 'vps')),
    name TEXT NOT NULL,
    provider_name TEXT,
    github_username TEXT,
    login_email TEXT,
    status TEXT NOT NULL DEFAULT '正常',
    memo TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (provider, name)
);
CREATE TABLE IF NOT EXISTS provider_resources (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id INTEGER,
    provider TEXT NOT NULL CHECK (provider IN ('github', 'cloudflare', 'vhost', 'vps')),
    name TEXT NOT NULL,
    resource_url TEXT,
    identifier TEXT,
    ip_address TEXT,
    port INTEGER,
    region TEXT,
    status TEXT NOT NULL DEFAULT '正常',
    expires_at TEXT,
    memo TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (account_id, name),
    FOREIGN KEY (account_id) REFERENCES provider_accounts(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS provider_credentials (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id INTEGER NOT NULL,
    label TEXT NOT NULL,
    is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0,1)),
    ciphertext TEXT NOT NULL,
    token_last4 TEXT,
    expires_at TEXT,
    status TEXT NOT NULL DEFAULT '有效',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (account_id) REFERENCES provider_accounts(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_provider_resources_provider ON provider_resources(provider);
CREATE UNIQUE INDEX IF NOT EXISTS idx_credentials_default ON provider_credentials(account_id) WHERE is_default=1;
CREATE INDEX IF NOT EXISTS idx_credentials_account ON provider_credentials(account_id);

CREATE TABLE IF NOT EXISTS website_resources (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    website_id INTEGER NOT NULL,
    resource_id INTEGER NOT NULL,
    role TEXT NOT NULL DEFAULT '其他',
    is_primary INTEGER NOT NULL DEFAULT 0,
    memo TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (website_id, resource_id, role),
    FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
    FOREIGN KEY (resource_id) REFERENCES provider_resources(id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_website_resources_one_primary ON website_resources(website_id, role) WHERE is_primary = 1;
CREATE INDEX IF NOT EXISTS idx_website_resources_resource ON website_resources(resource_id);

CREATE TABLE IF NOT EXISTS website_ai_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    website_id INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('AI提示词', '想法说明')),
    content TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    archived_at DATETIME,
    FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS website_ai_note_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    note_id INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('AI提示词', '想法说明')),
    content TEXT NOT NULL,
    version_no INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (note_id) REFERENCES website_ai_notes(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_website_ai_notes_site ON website_ai_notes(website_id, archived_at, updated_at);
CREATE INDEX IF NOT EXISTS idx_website_ai_note_versions_note ON website_ai_note_versions(note_id, version_no DESC);

CREATE TABLE IF NOT EXISTS website_operations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    website_id INTEGER NOT NULL,
    operation_date TEXT NOT NULL,
    operation_kind TEXT NOT NULL CHECK (operation_kind IN ('SEO', '内容', '技术', '其他')),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (website_id, operation_date, operation_kind),
    FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_website_operations_date ON website_operations(website_id, operation_date DESC);

CREATE TABLE IF NOT EXISTS website_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    website_id INTEGER NOT NULL,
    task_type TEXT NOT NULL DEFAULT '其他' CHECK (task_type IN ('SEO', '内容', '技术', '其他', 'SEO复查')),
    title TEXT NOT NULL,
    description TEXT,
    status TEXT NOT NULL DEFAULT '待做' CHECK (status IN ('待做', '处理中', '已完成', '待跟进')),
    completion_summary TEXT,
    result_url TEXT,
    due_at TEXT,
    completed_at TEXT,
    review_of_task_id INTEGER UNIQUE,
    review_delay_days INTEGER NOT NULL DEFAULT 28 CHECK (review_delay_days >= 28),
    review_window_days INTEGER NOT NULL DEFAULT 28 CHECK (review_window_days >= 1),
    review_conclusion TEXT CHECK (review_conclusion IN ('提升', '持平', '下降', '数据不足')),
    review_basis TEXT,
    baseline_missing INTEGER NOT NULL DEFAULT 0 CHECK (baseline_missing IN (0, 1)),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    article_request_id TEXT,
    seo_evidence_json TEXT,
    target_url TEXT,
    FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
    FOREIGN KEY (review_of_task_id) REFERENCES website_tasks(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_website_tasks_queue ON website_tasks(website_id, status, due_at, id);
CREATE INDEX IF NOT EXISTS idx_website_tasks_type ON website_tasks(task_type, status, due_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_website_article_task ON website_tasks(website_id,article_request_id) WHERE article_request_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS website_articles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    website_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    markdown TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (website_id, content_hash),
    FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_website_articles_history ON website_articles(website_id, id DESC, title, created_at);
CREATE INDEX IF NOT EXISTS idx_website_articles_all ON website_articles(id DESC, website_id, title, created_at);

CREATE TABLE IF NOT EXISTS website_click_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id INTEGER NOT NULL,
    period_kind TEXT NOT NULL CHECK (period_kind IN ('before', 'after')),
    period_start TEXT NOT NULL,
    period_end TEXT NOT NULL,
    clicks INTEGER NOT NULL CHECK (clicks >= 0),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (task_id, period_kind),
    FOREIGN KEY (task_id) REFERENCES website_tasks(id) ON DELETE CASCADE
);
-- Website monitoring runs in a separate Worker sharing this D1 database.
CREATE TABLE IF NOT EXISTS website_monitors (
    website_id INTEGER PRIMARY KEY REFERENCES websites(id) ON DELETE CASCADE,
    domain_id INTEGER,
    domain TEXT,
    enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    allowed_redirect_hosts TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(allowed_redirect_hosts)),
    status TEXT NOT NULL DEFAULT 'unchecked' CHECK (status IN ('healthy','pending','failure','unchecked')),
    reason TEXT,
    http_status INTEGER,
    response_ms INTEGER,
    final_url TEXT,
    title TEXT,
    checked_at TEXT,
    next_check_at TEXT NOT NULL DEFAULT '1970-01-01T00:00:00.000Z',
    consecutive_failures INTEGER NOT NULL DEFAULT 0,
    config_version INTEGER NOT NULL DEFAULT 0,
    lease_token TEXT,
    lease_until TEXT
);
CREATE INDEX IF NOT EXISTS idx_monitor_due ON website_monitors(enabled, next_check_at);
CREATE INDEX IF NOT EXISTS idx_monitor_attention ON website_monitors(status,website_id) WHERE status='failure';

CREATE TABLE IF NOT EXISTS website_monitor_checks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    website_id INTEGER NOT NULL REFERENCES websites(id) ON DELETE CASCADE,
    domain TEXT NOT NULL,
    checked_at TEXT NOT NULL,
    outcome TEXT NOT NULL CHECK (outcome IN ('healthy','failure')),
    reason TEXT NOT NULL,
    http_status INTEGER,
    response_ms INTEGER NOT NULL,
    final_url TEXT NOT NULL,
    title TEXT
);
CREATE INDEX IF NOT EXISTS idx_monitor_checks_site ON website_monitor_checks(website_id, checked_at DESC);
CREATE INDEX IF NOT EXISTS idx_monitor_checks_retention ON website_monitor_checks(checked_at);

CREATE TABLE IF NOT EXISTS website_monitor_incidents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    website_id INTEGER NOT NULL REFERENCES websites(id) ON DELETE CASCADE,
    domain TEXT NOT NULL,
    reason TEXT NOT NULL,
    opened_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    resolved_at TEXT,
    read_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_monitor_open_incident ON website_monitor_incidents(website_id) WHERE resolved_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_monitor_unread_incidents ON website_monitor_incidents(read_at, opened_at DESC);

CREATE TABLE IF NOT EXISTS monitor_runner (
    id INTEGER PRIMARY KEY CHECK(id=1),
    last_started_at TEXT,
    last_completed_at TEXT,
    last_error TEXT,
    lease_token TEXT,
    lease_until TEXT,
    next_favicon_scan_at TEXT,
    next_prune_at TEXT
);

-- Seed existing websites once; ongoing maintenance is scoped to domain mutations.
INSERT OR IGNORE INTO website_monitors(website_id,domain_id,domain)
SELECT w.id,d.id,d.domain FROM websites w LEFT JOIN domains d ON d.website_id=w.id AND d.is_primary=1;

CREATE TRIGGER IF NOT EXISTS trg_website_monitor_create AFTER INSERT ON websites
BEGIN
    INSERT OR IGNORE INTO website_monitors(website_id) VALUES(NEW.id);
END;

CREATE TRIGGER IF NOT EXISTS trg_domain_monitor_insert AFTER INSERT ON domains
BEGIN
    UPDATE website_monitor_incidents SET resolved_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
    WHERE website_id IN (NEW.website_id) AND resolved_at IS NULL
      AND domain IS NOT (SELECT d.domain FROM domains d WHERE d.website_id=website_monitor_incidents.website_id AND d.is_primary=1 LIMIT 1);
    UPDATE website_monitors SET
        domain_id=(SELECT d.id FROM domains d WHERE d.website_id=website_monitors.website_id AND d.is_primary=1 LIMIT 1),
        domain=(SELECT d.domain FROM domains d WHERE d.website_id=website_monitors.website_id AND d.is_primary=1 LIMIT 1),
        status='unchecked',reason=NULL,http_status=NULL,response_ms=NULL,final_url=NULL,title=NULL,checked_at=NULL,
        next_check_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),consecutive_failures=0,lease_token=NULL,lease_until=NULL,config_version=config_version+1
    WHERE website_id IN (NEW.website_id) AND (
        domain_id IS NOT (SELECT d.id FROM domains d WHERE d.website_id=website_monitors.website_id AND d.is_primary=1 LIMIT 1)
        OR domain IS NOT (SELECT d.domain FROM domains d WHERE d.website_id=website_monitors.website_id AND d.is_primary=1 LIMIT 1));
END;

CREATE TRIGGER IF NOT EXISTS trg_domain_monitor_update AFTER UPDATE OF domain, website_id, is_primary ON domains
BEGIN
    UPDATE website_monitor_incidents SET resolved_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
    WHERE website_id IN (OLD.website_id,NEW.website_id) AND resolved_at IS NULL
      AND domain IS NOT (SELECT d.domain FROM domains d WHERE d.website_id=website_monitor_incidents.website_id AND d.is_primary=1 LIMIT 1);
    UPDATE website_monitors SET
        domain_id=(SELECT d.id FROM domains d WHERE d.website_id=website_monitors.website_id AND d.is_primary=1 LIMIT 1),
        domain=(SELECT d.domain FROM domains d WHERE d.website_id=website_monitors.website_id AND d.is_primary=1 LIMIT 1),
        status='unchecked',reason=NULL,http_status=NULL,response_ms=NULL,final_url=NULL,title=NULL,checked_at=NULL,
        next_check_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),consecutive_failures=0,lease_token=NULL,lease_until=NULL,config_version=config_version+1
    WHERE website_id IN (OLD.website_id,NEW.website_id) AND (
        domain_id IS NOT (SELECT d.id FROM domains d WHERE d.website_id=website_monitors.website_id AND d.is_primary=1 LIMIT 1)
        OR domain IS NOT (SELECT d.domain FROM domains d WHERE d.website_id=website_monitors.website_id AND d.is_primary=1 LIMIT 1));
END;

CREATE TRIGGER IF NOT EXISTS trg_domain_monitor_delete AFTER DELETE ON domains
BEGIN
    UPDATE website_monitor_incidents SET resolved_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
    WHERE website_id IN (OLD.website_id) AND resolved_at IS NULL
      AND domain IS NOT (SELECT d.domain FROM domains d WHERE d.website_id=website_monitor_incidents.website_id AND d.is_primary=1 LIMIT 1);
    UPDATE website_monitors SET
        domain_id=(SELECT d.id FROM domains d WHERE d.website_id=website_monitors.website_id AND d.is_primary=1 LIMIT 1),
        domain=(SELECT d.domain FROM domains d WHERE d.website_id=website_monitors.website_id AND d.is_primary=1 LIMIT 1),
        status='unchecked',reason=NULL,http_status=NULL,response_ms=NULL,final_url=NULL,title=NULL,checked_at=NULL,
        next_check_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),consecutive_failures=0,lease_token=NULL,lease_until=NULL,config_version=config_version+1
    WHERE website_id IN (OLD.website_id) AND (
        domain_id IS NOT (SELECT d.id FROM domains d WHERE d.website_id=website_monitors.website_id AND d.is_primary=1 LIMIT 1)
        OR domain IS NOT (SELECT d.domain FROM domains d WHERE d.website_id=website_monitors.website_id AND d.is_primary=1 LIMIT 1));
END;


CREATE TABLE IF NOT EXISTS website_batches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    source TEXT,
    goal TEXT,
    hypothesis TEXT,
    status TEXT NOT NULL DEFAULT '进行中' CHECK (status IN ('进行中', '待复盘', '已复盘', '已归档')),
    review_conclusion TEXT,
    next_action TEXT,
    review_requested_at TEXT,
    reviewed_at TEXT,
    archived_at TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_website_batches_status ON website_batches(status, updated_at DESC);

CREATE TABLE IF NOT EXISTS website_batch_members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_id INTEGER NOT NULL REFERENCES website_batches(id) ON DELETE CASCADE,
    website_id INTEGER NOT NULL REFERENCES websites(id) ON DELETE CASCADE,
    joined_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    member_note TEXT,
    membership_status TEXT NOT NULL DEFAULT 'active' CHECK (membership_status IN ('active', 'removed')),
    removed_at TEXT,
    removed_reason TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_website_batch_members_active ON website_batch_members(batch_id, website_id) WHERE membership_status='active';
CREATE INDEX IF NOT EXISTS idx_website_batch_members_batch ON website_batch_members(batch_id, membership_status, joined_at);
CREATE INDEX IF NOT EXISTS idx_website_batch_members_website ON website_batch_members(website_id, membership_status);

CREATE TABLE IF NOT EXISTS website_batch_reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_id INTEGER NOT NULL REFERENCES website_batches(id) ON DELETE CASCADE,
    reviewed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    member_count INTEGER NOT NULL CHECK (member_count >= 0),
    stage_counts TEXT NOT NULL DEFAULT '{}',
    content_totals TEXT NOT NULL DEFAULT '{}',
    conclusion TEXT,
    next_action TEXT
);
CREATE INDEX IF NOT EXISTS idx_website_batch_reviews_batch ON website_batch_reviews(batch_id, reviewed_at DESC, id DESC);


CREATE TABLE IF NOT EXISTS domain_favicons (
    domain_id INTEGER PRIMARY KEY REFERENCES domains(id) ON DELETE CASCADE,
    source_domain TEXT NOT NULL,
    source_url TEXT,
    image_data TEXT,
    mime_type TEXT,
    content_hash TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','success','failure')),
    fetched_at TEXT,
    last_attempt_at TEXT,
    retry_after TEXT,
    last_error TEXT
);

CREATE TABLE IF NOT EXISTS website_accounts (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 website_id INTEGER NOT NULL REFERENCES websites(id) ON DELETE CASCADE,
 account_id INTEGER NOT NULL REFERENCES provider_accounts(id) ON DELETE CASCADE,
 memo TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(website_id, account_id)
);
CREATE INDEX IF NOT EXISTS idx_website_accounts_account ON website_accounts(account_id);

-- Additive: legacy daily operation records remain unchanged.
CREATE TABLE IF NOT EXISTS gsc_accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE,
    email TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_gsc_account_email ON gsc_accounts(lower(email)) WHERE email <> '';
CREATE TABLE IF NOT EXISTS website_gsc_accounts (
    website_id INTEGER PRIMARY KEY REFERENCES websites(id) ON DELETE CASCADE,
    account_id INTEGER NOT NULL REFERENCES gsc_accounts(id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_website_gsc_account ON website_gsc_accounts(account_id);
CREATE TABLE IF NOT EXISTS website_work_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    website_id INTEGER NOT NULL REFERENCES websites(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK(kind IN ('TDK调整','计算器开发','文章开发','样式调整')),
    request_id TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    voided_at TEXT,
    UNIQUE(website_id,request_id)
);
CREATE INDEX IF NOT EXISTS idx_work_record_site ON website_work_records(website_id,kind,created_at DESC);
-- Workspace-wide prompt library. No existing rows need conversion.
CREATE TABLE IF NOT EXISTS prompt_categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK(length(trim(name)) BETWEEN 1 AND 50),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS prompts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category_id INTEGER REFERENCES prompt_categories(id) ON DELETE RESTRICT,
    title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 200),
    content TEXT NOT NULL CHECK(length(content) BETWEEN 1 AND 100000),
    is_favorite INTEGER NOT NULL DEFAULT 0 CHECK(is_favorite IN (0,1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_prompts_category_title ON prompts(COALESCE(category_id,0),title COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_prompts_updated ON prompts(updated_at DESC,id DESC);

CREATE TABLE IF NOT EXISTS website_top_page_snapshots (
 website_id INTEGER NOT NULL REFERENCES websites(id) ON DELETE CASCADE,
 recorded_date TEXT NOT NULL,
 pages_json TEXT NOT NULL CHECK(json_valid(pages_json)),
 gsc_json TEXT CHECK(gsc_json IS NULL OR json_valid(gsc_json)),
 gsc_saved_at TEXT,
 PRIMARY KEY(website_id,recorded_date)
);

CREATE INDEX IF NOT EXISTS idx_top_pages_gsc_saved ON website_top_page_snapshots(website_id,gsc_saved_at);
-- Ahrefs history uses server receipt times; no daily rows or polling.
CREATE TABLE IF NOT EXISTS domain_seo_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    domain_id INTEGER NOT NULL REFERENCES domains(id) ON DELETE CASCADE,
    domain TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'ahrefs' CHECK(source='ahrefs'),
    organic_keywords INTEGER NOT NULL CHECK(organic_keywords>=0),
    metrics_json TEXT NOT NULL,
    captured_at TEXT NOT NULL,
    saved_at TEXT NOT NULL,
    UNIQUE(domain_id,domain,saved_at)
);
CREATE INDEX IF NOT EXISTS idx_domain_seo_latest ON domain_seo_snapshots(domain_id,domain,saved_at DESC);
-- Google site: estimates are distinct from verified indexing and content page counts.
CREATE TABLE IF NOT EXISTS website_search_snapshots (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 website_id INTEGER NOT NULL REFERENCES websites(id) ON DELETE CASCADE,
 domain TEXT NOT NULL,
 query TEXT NOT NULL,
 scope TEXT NOT NULL,
 estimated_count INTEGER NOT NULL CHECK(estimated_count>=0),
 source_url TEXT NOT NULL,
 captured_at TEXT NOT NULL,
 saved_at TEXT NOT NULL,
 UNIQUE(website_id,domain,scope,captured_at)
);
CREATE INDEX IF NOT EXISTS idx_website_search_latest ON website_search_snapshots(website_id,domain,scope,captured_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS idx_website_search_history ON website_search_snapshots(website_id,captured_at DESC,id DESC);
CREATE TABLE IF NOT EXISTS website_keyword_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    website_id INTEGER NOT NULL,
    domain TEXT NOT NULL,
    scope TEXT NOT NULL,
    report_date TEXT NOT NULL,
    country TEXT NOT NULL,
    row_count INTEGER NOT NULL,
    page_offset INTEGER NOT NULL,
    page_limit INTEGER NOT NULL,
    source_url TEXT NOT NULL,
    rows_json TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    captured_at TEXT NOT NULL,
    saved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    report_id INTEGER REFERENCES website_keyword_reports(id) ON DELETE SET NULL,
    UNIQUE (website_id, content_hash),
    FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_website_keywords_history ON website_keyword_snapshots(website_id, id DESC, domain, report_date, country, row_count, page_offset, page_limit, captured_at, saved_at);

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
CREATE INDEX IF NOT EXISTS idx_keyword_snapshot_report ON website_keyword_snapshots(report_id,page_offset,page_limit);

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
-- GSC query samples retain their exact report scope, independently of daily summaries.
CREATE TABLE IF NOT EXISTS website_gsc_query_reports (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 website_id INTEGER NOT NULL REFERENCES websites(id) ON DELETE CASCADE,
 scope TEXT NOT NULL,
 property TEXT NOT NULL,
 period_start TEXT NOT NULL,
 period_end TEXT NOT NULL,
 search_type TEXT NOT NULL CHECK(search_type='web'),
 country TEXT NOT NULL DEFAULT '',
 device TEXT NOT NULL DEFAULT '',
 page TEXT,
 page_filter TEXT,
 coverage TEXT NOT NULL CHECK(coverage='partial'),
 captured_at TEXT NOT NULL,
 UNIQUE(website_id,scope)
);
CREATE TABLE IF NOT EXISTS website_gsc_query_entries (
 report_id INTEGER NOT NULL REFERENCES website_gsc_query_reports(id) ON DELETE CASCADE,
 query TEXT NOT NULL,
 clicks INTEGER NOT NULL CHECK(clicks>=0),
 impressions INTEGER NOT NULL CHECK(impressions>=clicks),
 position REAL CHECK(position>0),
 captured_at TEXT NOT NULL,
 PRIMARY KEY(report_id,query)
);
CREATE INDEX IF NOT EXISTS idx_gsc_queries_site ON website_gsc_query_reports(website_id,period_end DESC,id DESC);
CREATE INDEX IF NOT EXISTS idx_gsc_queries_retention ON website_gsc_query_reports(period_end);
CREATE TRIGGER IF NOT EXISTS clear_inactive_gsc_queries AFTER UPDATE OF stage,lifecycle ON websites
WHEN NEW.stage='暂停' OR NEW.lifecycle='stopped'
BEGIN DELETE FROM website_gsc_query_reports WHERE website_id=NEW.id; END;
CREATE TRIGGER IF NOT EXISTS guard_gsc_queries_insert BEFORE INSERT ON website_gsc_query_reports
WHEN EXISTS(SELECT 1 FROM websites WHERE id=NEW.website_id AND (stage='暂停' OR lifecycle='stopped'))
BEGIN SELECT RAISE(ABORT,'collection_disabled'); END;
CREATE TRIGGER IF NOT EXISTS guard_gsc_queries_update BEFORE UPDATE ON website_gsc_query_reports
WHEN EXISTS(SELECT 1 FROM websites WHERE id=NEW.website_id AND (stage='暂停' OR lifecycle='stopped'))
BEGIN SELECT RAISE(ABORT,'collection_disabled'); END;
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
