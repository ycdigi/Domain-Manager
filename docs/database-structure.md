# 当前数据库结构

结构来源：[schema.sql](../schema.sql) 与 `scripts/migrations/` 中的增量迁移。当前本地 schema 为 v1.47，45 张表、67 个显式索引、26 个触发器（SQLite 自动索引另计）。`npm run check:service` 从 schema 和迁移文件计算当前结构，不以历史发布记录推断生产版本。此处描述本地源码，不声明线上版本。

网站账号与真实资源分开；网站收入与 AdSense 账号收入分开；公开页面数量、GSC、Ahrefs 与 Site 数量不互相推算。普通备份排除凭据、favicon、Runner 和租约，完整恢复须另外保存 SQL。

当前分批计划与回滚协议见 [审查计划](audit/batches.md)。下方关系图来自本地 schema 的 36 条外键，字段字典与迁移测试共同维护；历史升级记录位于 `remove/docs/`，不能作为现行升级命令。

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
    website_articles {
        INTEGER id PK
    }
    website_keyword_snapshots {
        INTEGER id PK
        INTEGER website_id FK
        INTEGER report_id FK
    }
    website_keyword_reports {
        INTEGER id PK
        INTEGER website_id FK
    }
    website_keyword_entries {
        INTEGER report_id PK,FK
        TEXT country PK
        TEXT keyword_key PK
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
    websites ||--o{ website_articles : "website_id"
    websites ||--o{ website_keyword_snapshots : "website_id"
    websites ||--o{ website_keyword_reports : "website_id"
    website_keyword_reports |o--o{ website_keyword_snapshots : "report_id"
    website_keyword_reports ||--o{ website_keyword_entries : "report_id"
    websites ||--o{ website_top_page_snapshots : "website_id"
    websites ||--o{ website_work_records : "website_id"
    adsense_accounts o|--o{ websites : "adsense_account_id"
```

非空外键的关联行要求一个存在的父记录；可空外键允许没有关联，父记录可以没有子记录。单列 INTEGER PRIMARY KEY 具有非空标识语义，即使 SQLite 的 `table_info.notnull` 显示 0 也不能画成可缺父记录。`website_gsc_accounts.website_id` 是主键，故每站至多一个 GSC 账号；account_id 不唯一，故一个账号可关联多站。`website_tasks.review_of_task_id` 可空且唯一，因此一个任务至多对应一个复查任务。复合唯一索引、业务限制和部分索引仍以 schema 定义为准。无外键的 `monitor_runner` 等表也单独列出。

## 字段字典

### `adsense_accounts`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| name | TEXT | 是 | — | — |
| owner | TEXT | 是 | — | — |
| currency | TEXT | 是 | 'USD' | — |
| status | TEXT | 是 | '未知' | — |
| publisher_id | TEXT | 否 | — | — |
| opened_date | TEXT | 否 | — | — |
| memo | TEXT | 否 | — | — |
| created_at | DATETIME | 否 | CURRENT_TIMESTAMP | — |

### `adsense_income`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| adsense_account_id | INTEGER | 是 | — | — |
| income_month | TEXT | 是 | — | — |
| amount_usd | REAL | 是 | 0 | — |
| amount_cny | REAL | 否 | — | — |
| transfer_date | TEXT | 否 | — | — |
| memo | TEXT | 否 | — | — |
| created_at | DATETIME | 否 | CURRENT_TIMESTAMP | — |

关联：`adsense_account_id` → `adsense_accounts.id`，删除 NO ACTION。
### `domain_favicons`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| domain_id | INTEGER | 是 | — | 1 |
| source_domain | TEXT | 是 | — | — |
| source_url | TEXT | 否 | — | — |
| image_data | TEXT | 否 | — | — |
| mime_type | TEXT | 否 | — | — |
| content_hash | TEXT | 否 | — | — |
| status | TEXT | 是 | 'pending' | — |
| fetched_at | TEXT | 否 | — | — |
| last_attempt_at | TEXT | 否 | — | — |
| retry_after | TEXT | 否 | — | — |
| last_error | TEXT | 否 | — | — |

关联：`domain_id` → `domains.id`，删除 CASCADE。
### `domain_seo_snapshots`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| domain_id | INTEGER | 是 | — | — |
| domain | TEXT | 是 | — | — |
| source | TEXT | 是 | 'ahrefs' | — |
| organic_keywords | INTEGER | 是 | — | — |
| metrics_json | TEXT | 是 | — | — |
| captured_at | TEXT | 是 | — | — |
| saved_at | TEXT | 是 | — | — |

关联：`domain_id` → `domains.id`，删除 CASCADE。
### `domains`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| website_id | INTEGER | 否 | — | — |
| domain | TEXT | 是 | — | — |
| registrar | TEXT | 是 | — | — |
| registrar_link | TEXT | 否 | — | — |
| registrar_date | TEXT | 是 | — | — |
| expiry_date | TEXT | 是 | — | — |
| dns_config | TEXT | 否 | — | — |
| renewal_price | REAL | 否 | — | — |
| renewal_currency | TEXT | 否 | — | — |
| renewal_period_months | INTEGER | 否 | — | — |
| renewal_price_checked_date | TEXT | 否 | — | — |
| service_type | TEXT | 是 | — | — |
| domain_role | TEXT | 是 | '主域名' | — |
| is_primary | INTEGER | 是 | 1 | — |
| status | TEXT | 是 | '离线' | — |
| memo | TEXT | 否 | — | — |
| last_status_check_at | DATETIME | 否 | — | — |
| created_at | DATETIME | 否 | CURRENT_TIMESTAMP | — |

关联：`website_id` → `websites.id`，删除 CASCADE。
### `gsc_accounts`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| name | TEXT | 是 | — | — |
| email | TEXT | 是 | '' | — |
| created_at | TEXT | 是 | strftime('%Y-%m-%dT%H:%M:%fZ','now') | — |

### `monitor_runner`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| last_started_at | TEXT | 否 | — | — |
| last_completed_at | TEXT | 否 | — | — |
| last_error | TEXT | 否 | — | — |
| lease_token | TEXT | 否 | — | — |
| lease_until | TEXT | 否 | — | — |
| next_favicon_scan_at | TEXT | 否 | — | — |
| next_prune_at | TEXT | 否 | — | — |

### `prompt_categories`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| name | TEXT | 是 | — | — |
| created_at | TEXT | 是 | strftime('%Y-%m-%dT%H:%M:%fZ','now') | — |
| updated_at | TEXT | 是 | strftime('%Y-%m-%dT%H:%M:%fZ','now') | — |

### `prompts`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| category_id | INTEGER | 否 | — | — |
| title | TEXT | 是 | — | — |
| content | TEXT | 是 | — | — |
| is_favorite | INTEGER | 是 | 0 | — |
| created_at | TEXT | 是 | strftime('%Y-%m-%dT%H:%M:%fZ','now') | — |
| updated_at | TEXT | 是 | strftime('%Y-%m-%dT%H:%M:%fZ','now') | — |

关联：`category_id` → `prompt_categories.id`，删除 RESTRICT。
### `provider_accounts`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| provider | TEXT | 是 | — | — |
| name | TEXT | 是 | — | — |
| provider_name | TEXT | 否 | — | — |
| github_username | TEXT | 否 | — | — |
| login_email | TEXT | 否 | — | — |
| status | TEXT | 是 | '正常' | — |
| memo | TEXT | 否 | — | — |
| created_at | DATETIME | 否 | CURRENT_TIMESTAMP | — |
| updated_at | DATETIME | 否 | CURRENT_TIMESTAMP | — |

### `provider_credentials`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| account_id | INTEGER | 是 | — | — |
| label | TEXT | 是 | — | — |
| is_default | INTEGER | 是 | 0 | — |
| ciphertext | TEXT | 是 | — | — |
| token_last4 | TEXT | 否 | — | — |
| expires_at | TEXT | 否 | — | — |
| status | TEXT | 是 | '有效' | — |
| created_at | DATETIME | 否 | CURRENT_TIMESTAMP | — |
| updated_at | DATETIME | 否 | CURRENT_TIMESTAMP | — |

关联：`account_id` → `provider_accounts.id`，删除 CASCADE。
### `provider_resources`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| account_id | INTEGER | 否 | — | — |
| provider | TEXT | 是 | — | — |
| name | TEXT | 是 | — | — |
| resource_url | TEXT | 否 | — | — |
| identifier | TEXT | 否 | — | — |
| ip_address | TEXT | 否 | — | — |
| port | INTEGER | 否 | — | — |
| region | TEXT | 否 | — | — |
| status | TEXT | 是 | '正常' | — |
| expires_at | TEXT | 否 | — | — |
| memo | TEXT | 否 | — | — |
| created_at | DATETIME | 否 | CURRENT_TIMESTAMP | — |
| updated_at | DATETIME | 否 | CURRENT_TIMESTAMP | — |

关联：`account_id` → `provider_accounts.id`，删除 SET NULL。
### `website_accounts`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| website_id | INTEGER | 是 | — | — |
| account_id | INTEGER | 是 | — | — |
| memo | TEXT | 是 | '' | — |
| created_at | TEXT | 是 | CURRENT_TIMESTAMP | — |

关联：`account_id` → `provider_accounts.id`，删除 CASCADE；`website_id` → `websites.id`，删除 CASCADE。
### `website_ai_note_versions`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| note_id | INTEGER | 是 | — | — |
| kind | TEXT | 是 | — | — |
| content | TEXT | 是 | — | — |
| version_no | INTEGER | 是 | — | — |
| created_at | DATETIME | 否 | CURRENT_TIMESTAMP | — |

关联：`note_id` → `website_ai_notes.id`，删除 CASCADE。
### `website_ai_notes`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| website_id | INTEGER | 是 | — | — |
| kind | TEXT | 是 | — | — |
| content | TEXT | 是 | — | — |
| created_at | DATETIME | 否 | CURRENT_TIMESTAMP | — |
| updated_at | DATETIME | 否 | CURRENT_TIMESTAMP | — |
| archived_at | DATETIME | 否 | — | — |

关联：`website_id` → `websites.id`，删除 CASCADE。
### `website_batch_members`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| batch_id | INTEGER | 是 | — | — |
| website_id | INTEGER | 是 | — | — |
| joined_at | DATETIME | 是 | CURRENT_TIMESTAMP | — |
| member_note | TEXT | 否 | — | — |
| membership_status | TEXT | 是 | 'active' | — |
| removed_at | TEXT | 否 | — | — |
| removed_reason | TEXT | 否 | — | — |

关联：`website_id` → `websites.id`，删除 CASCADE；`batch_id` → `website_batches.id`，删除 CASCADE。
### `website_batch_reviews`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| batch_id | INTEGER | 是 | — | — |
| reviewed_at | DATETIME | 是 | CURRENT_TIMESTAMP | — |
| member_count | INTEGER | 是 | — | — |
| stage_counts | TEXT | 是 | '{}' | — |
| content_totals | TEXT | 是 | '{}' | — |
| conclusion | TEXT | 否 | — | — |
| next_action | TEXT | 否 | — | — |

关联：`batch_id` → `website_batches.id`，删除 CASCADE。
### `website_batches`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| name | TEXT | 是 | — | — |
| source | TEXT | 否 | — | — |
| goal | TEXT | 否 | — | — |
| hypothesis | TEXT | 否 | — | — |
| status | TEXT | 是 | '进行中' | — |
| review_conclusion | TEXT | 否 | — | — |
| next_action | TEXT | 否 | — | — |
| review_requested_at | TEXT | 否 | — | — |
| reviewed_at | TEXT | 否 | — | — |
| archived_at | TEXT | 否 | — | — |
| created_at | DATETIME | 否 | CURRENT_TIMESTAMP | — |
| updated_at | DATETIME | 否 | CURRENT_TIMESTAMP | — |

### `website_click_snapshots`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| task_id | INTEGER | 是 | — | — |
| period_kind | TEXT | 是 | — | — |
| period_start | TEXT | 是 | — | — |
| period_end | TEXT | 是 | — | — |
| clicks | INTEGER | 是 | — | — |
| created_at | DATETIME | 否 | CURRENT_TIMESTAMP | — |

关联：`task_id` → `website_tasks.id`，删除 CASCADE。
### `website_effort`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| website_id | INTEGER | 是 | — | — |
| week_start | TEXT | 是 | — | — |
| hours | REAL | 是 | — | — |
| memo | TEXT | 否 | — | — |
| created_at | DATETIME | 否 | CURRENT_TIMESTAMP | — |

关联：`website_id` → `websites.id`，删除 CASCADE。
### `website_gsc_accounts`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| website_id | INTEGER | 是 | — | 1 |
| account_id | INTEGER | 是 | — | — |

关联：`account_id` → `gsc_accounts.id`，删除 RESTRICT；`website_id` → `websites.id`，删除 CASCADE。
### `website_income`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| website_id | INTEGER | 是 | — | — |
| income_month | TEXT | 是 | — | — |
| source | TEXT | 是 | — | — |
| currency | TEXT | 是 | — | — |
| amount | REAL | 是 | — | — |
| memo | TEXT | 否 | — | — |
| created_at | DATETIME | 否 | CURRENT_TIMESTAMP | — |

关联：`website_id` → `websites.id`，删除 CASCADE。
### `website_monitor_checks`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| website_id | INTEGER | 是 | — | — |
| domain | TEXT | 是 | — | — |
| checked_at | TEXT | 是 | — | — |
| outcome | TEXT | 是 | — | — |
| reason | TEXT | 是 | — | — |
| http_status | INTEGER | 否 | — | — |
| response_ms | INTEGER | 是 | — | — |
| final_url | TEXT | 是 | — | — |
| title | TEXT | 否 | — | — |

关联：`website_id` → `websites.id`，删除 CASCADE。
### `website_monitor_incidents`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| website_id | INTEGER | 是 | — | — |
| domain | TEXT | 是 | — | — |
| reason | TEXT | 是 | — | — |
| opened_at | TEXT | 是 | — | — |
| last_seen_at | TEXT | 是 | — | — |
| resolved_at | TEXT | 否 | — | — |
| read_at | TEXT | 否 | — | — |

关联：`website_id` → `websites.id`，删除 CASCADE。
### `website_monitors`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| website_id | INTEGER | 是 | — | 1 |
| domain_id | INTEGER | 否 | — | — |
| domain | TEXT | 否 | — | — |
| enabled | INTEGER | 是 | 1 | — |
| allowed_redirect_hosts | TEXT | 是 | '[]' | — |
| status | TEXT | 是 | 'unchecked' | — |
| reason | TEXT | 否 | — | — |
| http_status | INTEGER | 否 | — | — |
| response_ms | INTEGER | 否 | — | — |
| final_url | TEXT | 否 | — | — |
| title | TEXT | 否 | — | — |
| checked_at | TEXT | 否 | — | — |
| next_check_at | TEXT | 是 | '1970-01-01T00:00:00.000Z' | — |
| consecutive_failures | INTEGER | 是 | 0 | — |
| config_version | INTEGER | 是 | 0 | — |
| lease_token | TEXT | 否 | — | — |
| lease_until | TEXT | 否 | — | — |

关联：`website_id` → `websites.id`，删除 CASCADE。
### `website_operations`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| website_id | INTEGER | 是 | — | — |
| operation_date | TEXT | 是 | — | — |
| operation_kind | TEXT | 是 | — | — |
| created_at | DATETIME | 否 | CURRENT_TIMESTAMP | — |

关联：`website_id` → `websites.id`，删除 CASCADE。
### `website_resources`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| website_id | INTEGER | 是 | — | — |
| resource_id | INTEGER | 是 | — | — |
| role | TEXT | 是 | '其他' | — |
| is_primary | INTEGER | 是 | 0 | — |
| memo | TEXT | 否 | — | — |
| created_at | DATETIME | 否 | CURRENT_TIMESTAMP | — |

关联：`resource_id` → `provider_resources.id`，删除 RESTRICT；`website_id` → `websites.id`，删除 CASCADE。
### `website_search_snapshots`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| website_id | INTEGER | 是 | — | — |
| domain | TEXT | 是 | — | — |
| query | TEXT | 是 | — | — |
| scope | TEXT | 是 | — | — |
| estimated_count | INTEGER | 是 | — | — |
| source_url | TEXT | 是 | — | — |
| captured_at | TEXT | 是 | — | — |
| saved_at | TEXT | 是 | — | — |

关联：`website_id` → `websites.id`，删除 CASCADE。
### `website_tasks`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| website_id | INTEGER | 是 | — | — |
| article_request_id | TEXT | 否 | — | — |
| task_type | TEXT | 是 | '其他' | — |
| title | TEXT | 是 | — | — |
| description | TEXT | 否 | — | — |
| status | TEXT | 是 | '待做' | — |
| completion_summary | TEXT | 否 | — | — |
| result_url | TEXT | 否 | — | — |
| due_at | TEXT | 否 | — | — |
| completed_at | TEXT | 否 | — | — |
| review_of_task_id | INTEGER | 否 | — | — |
| review_delay_days | INTEGER | 是 | 28 | — |
| review_window_days | INTEGER | 是 | 28 | — |
| review_conclusion | TEXT | 否 | — | — |
| review_basis | TEXT | 否 | — | — |
| baseline_missing | INTEGER | 是 | 0 | — |
| created_at | DATETIME | 否 | CURRENT_TIMESTAMP | — |
| updated_at | DATETIME | 否 | CURRENT_TIMESTAMP | — |

关联：`review_of_task_id` → `website_tasks.id`，删除 CASCADE；`website_id` → `websites.id`，删除 CASCADE。
### `website_top_page_snapshots`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| website_id | INTEGER | 是 | — | 1 |
| recorded_date | TEXT | 是 | — | 2 |
| pages_json | TEXT | 是 | — | — |
| gsc_json | TEXT | 否 | — | — |
| gsc_saved_at | TEXT | 否 | — | — |

关联：`website_id` → `websites.id`，删除 CASCADE。
### `website_work_records`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| website_id | INTEGER | 是 | — | — |
| kind | TEXT | 是 | — | — |
| request_id | TEXT | 是 | — | — |
| created_at | TEXT | 是 | strftime('%Y-%m-%dT%H:%M:%fZ','now') | — |
| voided_at | TEXT | 否 | — | — |

关联：`website_id` → `websites.id`，删除 CASCADE。
### `websites`

| 字段 | 类型 | 必填 | 默认值 | 主键顺序 |
|---|---|---|---|---|
| id | INTEGER | 是 | — | 1 |
| name | TEXT | 是 | — | — |
| lifecycle | TEXT | 是 | 'active' | — |
| ownership | TEXT | 是 | '自营网站' | — |
| industry | TEXT | 否 | — | — |
| platform | TEXT | 是 | '其他' | — |
| platform_other | TEXT | 否 | — | — |
| adsense_account_id | INTEGER | 否 | — | — |
| adsense_connected | TEXT | 是 | '未知' | — |
| adsense_opened_date | TEXT | 否 | — | — |
| gsc_connected | TEXT | 是 | '未知' | — |
| seo_last_date | TEXT | 否 | — | — |
| daily_clicks | INTEGER | 否 | — | — |
| daily_clicks_range | TEXT | 否 | — | — |
| clicks_updated_date | TEXT | 否 | — | — |
| calculator_count | INTEGER | 否 | — | — |
| article_count | INTEGER | 否 | — | — |
| computer_name | TEXT | 否 | — | — |
| content_stats_updated_date | TEXT | 否 | — | — |
| potential | TEXT | 否 | — | — |
| priority_order | INTEGER | 是 | 0 | — |
| next_action | TEXT | 否 | — | — |
| next_action_due_date | TEXT | 否 | — | — |
| next_action_status | TEXT | 是 | '待做' | — |
| new_site_override | INTEGER | 否 | — | — |
| page_count | INTEGER | 否 | — | — |
| created_at | DATETIME | 否 | CURRENT_TIMESTAMP | — |
| github_push_url | TEXT | 否 | — | — |
| wp_login_url | TEXT | 否 | — | — |
| stage | TEXT | 是 | '待评估' | — |

关联：`adsense_account_id` → `adsense_accounts.id`，删除 NO ACTION。

## 迁移与执行

历史迁移保留原内容，不删除或改写。ALTER ADD／DROP 等版本不能假定可重复执行；先检查实际列和索引，再按确定路径在本地副本演练。v1.25／v1.26 会清理旧结构，必须保留完整 SQL 和旧值归档。后续新增迁移需先给出前向、回滚及配套应用版本方案。

D1 绑定名为 DB；监控 Worker 配置包含 production 和 preview。Pages 的实际绑定不由本地 Worker 配置推定。任何远程执行须单独授权。

## v1.38 历史 AI 表修正

v1.15 原迁移创建的 website_ai_notes／website_ai_note_versions 缺少当前 kind CHECK、三个 CURRENT_TIMESTAMP 默认值及两条索引。v1.38 通过同一次原子导入重建两表，保留所有原值（含 NULL）、主键、版本关联与 AUTOINCREMENT 高水位，再创建与 schema 相同的索引。已有内容不回填时间，不改写无效类型；预检发现无效类型时停止。回滚 SQL 位于 scripts/rollback/schema-v1.38.0.sql，恢复本次升级前的旧表契约；完整恢复还须受保护 SQL 或 Time Travel。前向、逆向、重跑须与配套应用一起验证，不能逐条拆成独立请求。

## v1.39 网站文章库

`website_articles` 保存 `id`（自增主键）、`website_id`（非空网站外键，删除 CASCADE）、`title`、完整原文 `markdown`、SHA-256 `content_hash` 和非空 `created_at`（默认 CURRENT_TIMESTAMP）。`created_at` 为确认入库时服务器生成的 UTC 时间，界面按北京时间显示当天日期，不从文章提取、不接受客户端回填。每站 `(website_id,content_hash)` 唯一，重复提交保留首次日期；覆盖索引 `idx_website_articles_history(website_id,id DESC,title,created_at)` 与 `idx_website_articles_all(id DESC,website_id,title,created_at)` 分别支撑单站及全站游标分页，只扫描列表索引，不访问正文。

文章保存不改动任务、工作登记或已发布文章数量。同站同原文重试返回已有文章；修改正文另存历史。API 校验标题 1–200 字符、正文 1–500000 字符。列表 `GET /api/articles` 支持网站筛选及编号游标，与单站接口共用每页 20 篇的查询，仅返回 id／website_id／title／created_at，不计算正文长度或总数。POST 回执为上述元数据及 created 布尔值，不返回全文；详情单篇按网站＋编号读取。JSON 备份带完整原文与内容摘要，恢复前校验归属、摘要、时间、重复编号及内容键；与其他业务数据同一批次写入。

前向迁移为 `scripts/migrations/schema-migration-v1.39.0.sql`，可重跑，只新增表和索引。回退应用时保留文章表和所有数据；如需完整恢复，使用升级前的受保护 SQL／Time Travel，并先单独导出升级后新写入的文章。不提供会直接删除文章表的默认回滚操作。线上迁移与配套 Pages 发布须单独授权。

## v1.40 Ahrefs 关键词页面快照

`website_keyword_snapshots` 保存自增 id、网站外键 website_id（删除 CASCADE）、domain、规范 scope、report_date、country、row_count、page_offset、page_limit、source_url、完整 rows_json、SHA-256 content_hash、captured_at 和默认 CURRENT_TIMESTAMP 的 saved_at。除主键外均非空。每站 `(website_id,content_hash)` 唯一，摘要含报告日期、范围、分页与逐词行集，重试不覆盖历史。

覆盖索引 `idx_website_keywords_history(website_id,id DESC,domain,report_date,country,row_count,page_offset,page_limit,captured_at,saved_at)` 服务元数据列表，每页二十条、读取二十一条判断下一页；不读 JSON 或查询总数。详情按网站及快照编号共同限定，用户选择后才读取行集。每页最多一千行／二十万字符；同国家同关键词唯一，排名为 1–100，数值为空保留 null，落地页须属于报告域名范围。当前页样本不能推断全站新增／流失。

迁移 `scripts/migrations/schema-migration-v1.40.0.sql` 仅新增表及索引，可重跑。JSON 备份恢复含全部字段，校验网站关联、scope、日期、行数、摘要及内容去重，重映射冲突编号。回退应用保留新表与记录；灾难恢复前保护升级后写入，不默认删除新表。

## v1.41 关键词跨页报告

`website_keyword_reports`：id、website_id（网站 CASCADE）、domain、scope、report_date、country、keyword_count、page_count、created_at、updated_at。网站／域名／规范范围／报告日期唯一。范围排除分页、排序和展示参数，保留语义筛选；元数据覆盖索引按网站和报告日期排序，全站日期索引支持独立关键词库，每次二十条。

`website_keyword_entries`：report_id（报告 CASCADE）、country、keyword_key 为复合主键，keyword 保留展示原文；position（1–100）、volume、kd、cpc、traffic、url、intents、captured_at、source_hash 为完整指标及来源。keyword_key 为 NFC、空白整理及小写；同国词不因 URL 改变而重复计数。较新采集更新同日值，缺失指标保留既有非空值，时间相同按来源摘要确定顺序。两条触发器维护增删词计数。

原快照增加可空 report_id（报告删除 SET NULL），原字段和哈希保持；报告关联既为来源追溯也为已投影标记，索引覆盖 report_id／page_offset／page_limit。保存快照、投影逐词、关联来源、累计分页统计同一个 D1 batch 原子执行；重复或迟到页面不覆盖较新词。同报告页数按已采集 offset／limit 段去重计数，不表示全站完成度。

`GET /api/keywords` 按网站可选筛选、日期／编号游标读取摘要，不读取 JSON；`GET /api/websites/:id/keyword-reports/:report_id` 每次五十词，支持国家、关键词、复合主键游标及 comparison_id；仅同站同域同范围的更早报告可对照，以关键词主键联查本页，未在对照采集不推断流失。原单页 POST 保持兼容并增加 report_id／keyword_count／page_count 回执。

使用 `npm run db:migrate:v1.41.0`：先按列存在性处理新增关联列，再执行 `scripts/migrations/schema-migration-v1.41.0.sql` 的其余幂等结构，按未关联旧来源分批调用相同投影。发布后以 `node scripts/migrate-keyword-reports.mjs --remote --backfill-only` 追平旧应用写入。勿直接重复执行包含 ADD COLUMN 的原 SQL。JSON 备份包含原始快照与报告／明细，校验三者一致，按来源原子重建汇总与编号；旧格式无汇总时照样重建。应用回滚保留新结构和全部历史，不默认 DROP 或全库覆盖恢复。

## v1.43 文章待办身份

`scripts/migrations/schema-migration-v1.43.0.sql` 给 website_tasks 追加可空 article_request_id，并在非空时按网站与身份唯一。普通任务保持 NULL；文章标题确认后按规范标题 SHA-256 生成身份，完成时核验所属网站 URL，并和文章开发工作记录同批写入。标题保存不计已完成工作，不修改文章数量或文章库。完整备份保留身份，恢复后重试仍幂等。

ADD COLUMN 不可重复执行。发布前核对列、唯一部分索引和目标库状态，先在真实副本演练，已有数据只新增 NULL 列，不初始化或重跑历史迁移；随后核验外键、原记录与序号，再发布配套 Pages。应用回滚保留字段、索引及新任务，真实发布结果见 [执行记录](audit/execution.md)。

## v1.42 域名资料与续费报价

迁移 `scripts/migrations/schema-migration-v1.42.0.sql` 仅新增五个可空字段，不回填注册日期、DNS 或价格，不改网站归属。DNS 保存最多 2000 字的注册商资料；插件 0.4.36 自动识别只取首个完整 IP／第一条完整 NS 作为摘要，手工值、数据库及备份中的已有资料不批量重写，不做 DNS 查询或写入。报价金额 0–1000000、最多两位小数，与有效币种成对出现；期限为可空的 1–120 整月，仍是内部兼容与预算字段，插件不提供续费月数／年数输入，明确年期随报价显示，未知期限不猜一年。核对日期由保存报价的服务端生成。普通域名新增／更新、网站附带域名、批量确认及完整备份恢复共用校验；无报价时不计预算，未知期限不折年，各币种独立。只保存最新报价，不宣称保存实际费用或报价历史。

`POST /api/domains/sync` 沿用登录鉴权，接受 1–100 个不同的标准化域名。新资产不关联网站、非主域名、备用用途及离线默认值；离线默认值表示尚未核验，不执行 HTTP 检查。已有域名只更新白名单内的明确差异，SQL 在写入时核对原值（报价同时核对金额、币种、期限）。唯一索引去重，重试同值返回一致；一轮 D1 batch 内 SQL 异常整批回滚，资料冲突按项返回未覆盖，其余成功项返回回执，不把部分成功伪装成全量成功。

发布前须对目标库实际列做授权预检，先在本地副本按 v1.41→v1.42 演练；ADD COLUMN 不可直接重跑。核对五列全部不存在后执行完整迁移，如有部分列则先调查中断状态，不盲目重跑。迁移成功后才发布配套 Pages 与当前扩展，部署校验已增加五列检查。2026-12-04 沿既有完整升级授权，已完成生产完整备份、真实副本演练和五列增量；36 个应用表结构／外键验证通过，145 个网站及145 个域名保持，新增资料列全 NULL，不回填猜测值。Pages 发布与最终接口探测以 [执行记录](audit/execution.md) 为准。回退应用时保留新增列及数据，不默认 DROP；完整恢复前保护升级后新增资产、报价和网站经营状态，使用授权 SQL 备份／Time Travel。

## 后台运行控制表（v1.47）

`jobs` 保存任务类型、身份、幂等键、资源键、优先级、入队／开始／完成时间、下次可用／派发时间、租约、尝试次数、安全错误码与结果。`job_attempts` 按任务和尝试编号记录结果；`job_locks` 提供消费者全局预算；`service_state` 保存调度／执行心跳、维护游标和业务活跃时间。

`ops_incidents` 记录运行事件、等级、已读、恢复和通知时间，活动事件按 dedupe_key 唯一。`archive_objects` 记录私有 R2 对象来源、SHA-256、字节数、行数、校验状态和到期时间。队列、租约和运行状态不进入业务 JSON 备份。完整 SQL 仍是完整恢复来源。

新增索引面向任务派发与到期、事件历史、监控单站事件、待跟进／复查日期、Site 收据与关键词报告到期。不得直接把已有数据库重跑 schema；v1.45、v1.46、v1.47 必须先检查当前结构，再按缺失版本演练。详见 [后台运行决策](adr/0022-background-operations.md)。

2026-12-04 交叉检查：应用包与现行 schema 均为 1.47.0（check:service 校验），插件独立为 0.4.42。未修改历史迁移或读取线上结构。网站摘要接口只读轻量列表投影，完整单站数据通过 `/api/websites/:id` 读取；无新增业务表。到期归档实际按对应日期列排序，监控历史 EXPLAIN 命中 `idx_monitor_checks_retention`。冷热归档与后台备份不等于已完成可恢复大导出，后者仍受 20 MiB 原文内存上限约束；四批状态见 [逐项验收](audit/batches.md)。

### v1.48：本地副本版本清单

新增 business_versions，每个 backupColumns 业务表一行；INSERT／DELETE 及已导出业务字段 UPDATE 触发版本递增。密码、凭据、队列和运行日志不参与。Native 通过认证的 /api/business-sync 清单和版本绑定的分页接口建立独立业务副本。shared/business-schema.json 的列类型与业务外键由回归测试对照 schema.sql，不能单独改动。迁移 scripts/migrations/schema-migration-v1.48.0.sql 可重跑且不重置既有版本。
