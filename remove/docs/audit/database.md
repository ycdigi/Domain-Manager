# 本地 D1 结构盘点

> 历史资料，保留原适用时期的行为与验收；现行规范见 [项目入口](../../../README.md)，本次状态见 [执行记录](../../../docs/audit/execution.md)。文中的旧路径、命令和通过记录不代表当前入口或本轮验证。

日期：2026-12-03。代码基线：`8ede47f`。仅在内存 SQLite 中执行仓库 schema，未读取 `.wrangler/`、备份正文或线上 D1。

32 张业务表、58 个索引（包含 SQLite 自动索引）、6 个触发器。SQLite 的内部自增表不计入业务表。字段定义、外键和索引以 [schema.sql](../../../schema.sql) 为准。

空库 `PRAGMA foreign_key_check` 无结果、`PRAGMA integrity_check` 为 `ok`，仅证明本地 schema 可初始化；不证明实际数据或线上结构一致。

## 表与依赖

| 表 | 字段 | 外键 | 索引 |
|---|---|---|---|
| `adsense_accounts` | id (PK), name, owner, currency, status, publisher_id, opened_date, memo, created_at | 无 | uq_adsense_accounts_publisher_id, sqlite_autoindex_adsense_accounts_1 |
| `adsense_income` | id (PK), adsense_account_id, income_month, amount_usd, amount_cny, transfer_date, memo, created_at | adsense_account_id → adsense_accounts.id / DELETE NO ACTION | sqlite_autoindex_adsense_income_1 |
| `domain_favicons` | domain_id (PK), source_domain, source_url, image_data, mime_type, content_hash, status, fetched_at, last_attempt_at, retry_after, last_error | domain_id → domains.id / DELETE CASCADE | 无 |
| `domain_seo_snapshots` | id (PK), domain_id, domain, source, organic_keywords, metrics_json, captured_at, saved_at | domain_id → domains.id / DELETE CASCADE | idx_domain_seo_latest, sqlite_autoindex_domain_seo_snapshots_1 |
| `domains` | id (PK), website_id, domain, registrar, registrar_link, registrar_date, expiry_date, service_type, domain_role, is_primary, status, memo, last_status_check_at, created_at | website_id → websites.id / DELETE CASCADE | idx_domains_one_primary_per_website, idx_domains_expiry_date, idx_domains_website, uq_domains_normalized_name |
| `gsc_accounts` | id (PK), name, email, created_at | 无 | idx_gsc_account_email, sqlite_autoindex_gsc_accounts_1 |
| `monitor_runner` | id (PK), last_started_at, last_completed_at, last_error, lease_token, lease_until, next_favicon_scan_at, next_prune_at | 无 | 无 |
| `prompt_categories` | id (PK), name, created_at, updated_at | 无 | sqlite_autoindex_prompt_categories_1 |
| `prompts` | id (PK), category_id, title, content, is_favorite, created_at, updated_at | category_id → prompt_categories.id / DELETE RESTRICT | idx_prompts_updated, idx_prompts_category_title |
| `provider_accounts` | id (PK), provider, name, provider_name, github_username, login_email, status, memo, created_at, updated_at | 无 | sqlite_autoindex_provider_accounts_1 |
| `provider_credentials` | id (PK), account_id, label, is_default, ciphertext, token_last4, expires_at, status, created_at, updated_at | account_id → provider_accounts.id / DELETE CASCADE | idx_credentials_account, idx_credentials_default |
| `provider_resources` | id (PK), account_id, provider, name, resource_url, identifier, ip_address, port, region, status, expires_at, memo, created_at, updated_at | account_id → provider_accounts.id / DELETE SET NULL | idx_provider_resources_provider, sqlite_autoindex_provider_resources_1 |
| `website_accounts` | id (PK), website_id, account_id, memo, created_at | account_id → provider_accounts.id / DELETE CASCADE；website_id → websites.id / DELETE CASCADE | idx_website_accounts_account, sqlite_autoindex_website_accounts_1 |
| `website_ai_note_versions` | id (PK), note_id, kind, content, version_no, created_at | note_id → website_ai_notes.id / DELETE CASCADE | idx_website_ai_note_versions_note |
| `website_ai_notes` | id (PK), website_id, kind, content, created_at, updated_at, archived_at | website_id → websites.id / DELETE CASCADE | idx_website_ai_notes_site |
| `website_batch_members` | id (PK), batch_id, website_id, joined_at, member_note, membership_status, removed_at, removed_reason | website_id → websites.id / DELETE CASCADE；batch_id → website_batches.id / DELETE CASCADE | idx_website_batch_members_website, idx_website_batch_members_batch, idx_website_batch_members_active |
| `website_batch_reviews` | id (PK), batch_id, reviewed_at, member_count, stage_counts, content_totals, conclusion, next_action | batch_id → website_batches.id / DELETE CASCADE | idx_website_batch_reviews_batch |
| `website_batches` | id (PK), name, source, goal, hypothesis, status, review_conclusion, next_action, review_requested_at, reviewed_at, archived_at, created_at, updated_at | 无 | idx_website_batches_status |
| `website_click_snapshots` | id (PK), task_id, period_kind, period_start, period_end, clicks, created_at | task_id → website_tasks.id / DELETE CASCADE | sqlite_autoindex_website_click_snapshots_1 |
| `website_effort` | id (PK), website_id, week_start, hours, memo, created_at | website_id → websites.id / DELETE CASCADE | sqlite_autoindex_website_effort_1 |
| `website_gsc_accounts` | website_id (PK), account_id | account_id → gsc_accounts.id / DELETE RESTRICT；website_id → websites.id / DELETE CASCADE | idx_website_gsc_account |
| `website_income` | id (PK), website_id, income_month, source, currency, amount, memo, created_at | website_id → websites.id / DELETE CASCADE | idx_website_income_month, sqlite_autoindex_website_income_1 |
| `website_monitor_checks` | id (PK), website_id, domain, checked_at, outcome, reason, http_status, response_ms, final_url, title | website_id → websites.id / DELETE CASCADE | idx_monitor_checks_retention, idx_monitor_checks_site |
| `website_monitor_incidents` | id (PK), website_id, domain, reason, opened_at, last_seen_at, resolved_at, read_at | website_id → websites.id / DELETE CASCADE | idx_monitor_unread_incidents, idx_monitor_open_incident |
| `website_monitors` | website_id (PK), domain_id, domain, enabled, allowed_redirect_hosts, status, reason, http_status, response_ms, final_url, title, checked_at, next_check_at, consecutive_failures, config_version, lease_token, lease_until | website_id → websites.id / DELETE CASCADE | idx_monitor_attention, idx_monitor_due |
| `website_operations` | id (PK), website_id, operation_date, operation_kind, created_at | website_id → websites.id / DELETE CASCADE | idx_website_operations_date, sqlite_autoindex_website_operations_1 |
| `website_resources` | id (PK), website_id, resource_id, role, is_primary, memo, created_at | resource_id → provider_resources.id / DELETE RESTRICT；website_id → websites.id / DELETE CASCADE | idx_website_resources_resource, idx_website_resources_one_primary, sqlite_autoindex_website_resources_1 |
| `website_search_snapshots` | id (PK), website_id, domain, query, scope, estimated_count, source_url, captured_at, saved_at | website_id → websites.id / DELETE CASCADE | idx_website_search_history, idx_website_search_latest, sqlite_autoindex_website_search_snapshots_1 |
| `website_tasks` | id (PK), website_id, task_type, title, description, status, completion_summary, result_url, due_at, completed_at, review_of_task_id, review_delay_days, review_window_days, review_conclusion, review_basis, baseline_missing, created_at, updated_at | review_of_task_id → website_tasks.id / DELETE CASCADE；website_id → websites.id / DELETE CASCADE | idx_website_tasks_type, idx_website_tasks_queue, sqlite_autoindex_website_tasks_1 |
| `website_top_page_snapshots` | website_id (PK), recorded_date (PK), pages_json, gsc_json, gsc_saved_at | website_id → websites.id / DELETE CASCADE | idx_top_pages_gsc_saved, sqlite_autoindex_website_top_page_snapshots_1 |
| `website_work_records` | id (PK), website_id, kind, request_id, created_at, voided_at | website_id → websites.id / DELETE CASCADE | idx_work_record_site, sqlite_autoindex_website_work_records_1 |
| `websites` | id (PK), name, lifecycle, ownership, industry, platform, platform_other, adsense_account_id, adsense_connected, adsense_opened_date, gsc_connected, seo_last_date, daily_clicks, daily_clicks_range, clicks_updated_date, calculator_count, article_count, computer_name, content_stats_updated_date, potential, priority_order, next_action, next_action_due_date, next_action_status, new_site_override, page_count, created_at, github_push_url, wp_login_url, stage | adsense_account_id → adsense_accounts.id / DELETE NO ACTION | idx_websites_due_action, idx_websites_platform, idx_websites_ownership, idx_websites_stage_priority |

## 数据关系图

以下是 schema 外键图，不包含仅在应用层校验的引用，也不将业务展示关系推断为外键。

```mermaid
erDiagram
    adsense_accounts {
        INTEGER id PK
    }
    adsense_income {
        INTEGER id PK
    }
    domain_favicons {
        INTEGER domain_id PK
    }
    domain_seo_snapshots {
        INTEGER id PK
    }
    domains {
        INTEGER id PK
    }
    gsc_accounts {
        INTEGER id PK
    }
    monitor_runner {
        INTEGER id PK
    }
    prompt_categories {
        INTEGER id PK
    }
    prompts {
        INTEGER id PK
    }
    provider_accounts {
        INTEGER id PK
    }
    provider_credentials {
        INTEGER id PK
    }
    provider_resources {
        INTEGER id PK
    }
    website_accounts {
        INTEGER id PK
    }
    website_ai_note_versions {
        INTEGER id PK
    }
    website_ai_notes {
        INTEGER id PK
    }
    website_batch_members {
        INTEGER id PK
    }
    website_batch_reviews {
        INTEGER id PK
    }
    website_batches {
        INTEGER id PK
    }
    website_click_snapshots {
        INTEGER id PK
    }
    website_effort {
        INTEGER id PK
    }
    website_gsc_accounts {
        INTEGER website_id PK
    }
    website_income {
        INTEGER id PK
    }
    website_monitor_checks {
        INTEGER id PK
    }
    website_monitor_incidents {
        INTEGER id PK
    }
    website_monitors {
        INTEGER website_id PK
    }
    website_operations {
        INTEGER id PK
    }
    website_resources {
        INTEGER id PK
    }
    website_search_snapshots {
        INTEGER id PK
    }
    website_tasks {
        INTEGER id PK
    }
    website_top_page_snapshots {
        INTEGER website_id PK
        TEXT recorded_date PK
    }
    website_work_records {
        INTEGER id PK
    }
    websites {
        INTEGER id PK
    }
    adsense_accounts ||--o{ adsense_income : "adsense_account_id"
    domains ||--o| domain_favicons : "domain_id"
    domains ||--o{ domain_seo_snapshots : "domain_id"
    websites o|--o{ domains : "website_id"
    prompt_categories o|--o{ prompts : "category_id"
    provider_accounts ||--o{ provider_credentials : "account_id"
    provider_accounts o|--o{ provider_resources : "account_id"
    provider_accounts ||--o{ website_accounts : "account_id"
    websites ||--o{ website_accounts : "website_id"
    website_ai_notes ||--o{ website_ai_note_versions : "note_id"
    websites ||--o{ website_ai_notes : "website_id"
    websites ||--o{ website_batch_members : "website_id"
    website_batches ||--o{ website_batch_members : "batch_id"
    website_batches ||--o{ website_batch_reviews : "batch_id"
    website_tasks ||--o{ website_click_snapshots : "task_id"
    websites ||--o{ website_effort : "website_id"
    gsc_accounts ||--o{ website_gsc_accounts : "account_id"
    websites ||--o| website_gsc_accounts : "website_id"
    websites ||--o{ website_income : "website_id"
    websites ||--o{ website_monitor_checks : "website_id"
    websites ||--o{ website_monitor_incidents : "website_id"
    websites ||--o| website_monitors : "website_id"
    websites ||--o{ website_operations : "website_id"
    provider_resources ||--o{ website_resources : "resource_id"
    websites ||--o{ website_resources : "website_id"
    websites ||--o{ website_search_snapshots : "website_id"
    website_tasks o|--o| website_tasks : "review_of_task_id"
    websites ||--o{ website_tasks : "website_id"
    websites ||--o{ website_top_page_snapshots : "website_id"
    websites ||--o{ website_work_records : "website_id"
    adsense_accounts o|--o{ websites : "adsense_account_id"
```

非空外键的关联行要求一个存在的父记录；可空外键允许没有关联，父记录可以没有子记录。单列 INTEGER PRIMARY KEY 具有非空标识语义，即使 SQLite 的 `table_info.notnull` 显示 0 也不能画成可缺父记录。`website_gsc_accounts.website_id` 是主键，故每站至多一个 GSC 账号；account_id 不唯一，故一个账号可关联多站。`website_tasks.review_of_task_id` 可空且唯一，因此一个任务至多对应一个复查任务。复合唯一索引、业务限制和部分索引仍以 schema 定义为准。无外键的 `monitor_runner` 等表也单独列出。

## 触发器

| 名称 | 作用表 | 定义位置 |
|---|---|---|
| `trg_domain_monitor_delete` | `domains` | [schema.sql:363](../../../schema.sql#L363) |
| `trg_domain_monitor_insert` | `domains` | [schema.sql:333](../../../schema.sql#L333) |
| `trg_domain_monitor_update` | `domains` | [schema.sql:348](../../../schema.sql#L348) |
| `trg_domains_keep_last_delete` | `domains` | [schema.sql:63](../../../schema.sql#L63) |
| `trg_domains_keep_last_move` | `domains` | [schema.sql:70](../../../schema.sql#L70) |
| `trg_website_monitor_create` | `websites` | [schema.sql:328](../../../schema.sql#L328) |

这些是现行约束，不能作为已移除的数量同步触发器一并删除。

## 备份边界

普通 JSON 备份表范围由 [backup-format.ts](../../../shared/backup-format.ts) 定义；排除 provider_credentials、domain_favicons、monitor_runner 及监控租约。Excel 为业务导出，不是完整 SQL 恢复来源。Token 迁移与完整数据库回滚必须另外保护加密凭据及元数据。

## 迁移与验证边界

起始 38 个历史迁移逐文件记录在 [盘点台账](inventory.md)，完整引用见 CSV。批次 10 新增 v1.37，当前迁移测试包含从 v1.24 夹具执行 v1.25—v1.37 的路径及其他独立版本回归；不宣称从最初版本至当前的全部历史路径已重新执行。

- website_monitors.status 只接受 healthy、pending、failure、unchecked；attention 索引谓词仍列 review/incomplete，修正方案见 [C4](compatibility.md#c4监控旧状态)。
- v1.32—v1.35 文件存在且被测试引用，package.json 没有同版本迁移命令；新增执行入口前必须明确环境并保持本地演练与线上执行分开。
- 新库与升级库回归已比较字段、外键、索引列与唯一性以及触发器名称；仍需补充部分索引谓词、触发器定义和行为差异。
- 本轮未运行任何 remote 命令，不根据历史发布记录推断生产 schema 版本。

数据迁移前置条件、预览与回滚协议见 [分批计划](../../../docs/audit/batches.md#d1-迁移与回滚协议)。
