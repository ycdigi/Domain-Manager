# Domain Manager

Manage websites, domains, deployment accounts, repositories, tasks, monitoring, income and effort using Vue, Cloudflare Pages and D1.

The current installation, verification, database upgrade and deployment instructions are maintained in [README.md](README.md). See [website structure](docs/website-structure.md), [database structure](docs/database-structure.md) and [upgrade and rollback protocol](docs/audit/batches.md).

Backups use format_version=1 through the single /api/backups endpoint. Credentials and favicon cache are excluded. Existing databases require a verified backup, a local rehearsal, and every applicable missing incremental migration through the current v1.37 schema before publishing matching Pages and Worker versions. Do not replay schema.sql on an existing database or assume the production version from historical release records.
