# Domain Manager

网站管理工作区，用于管理自营网站与企业客户网站的域名、托管、代码、任务、监控、收入与投入。基于 Vue 3、Element Plus、Cloudflare Pages、D1 和监控 Worker。

默认网站总表为十六列，包含网站、技术栈、页面数量、搜索表现、部署账号、管理电脑、AdSense、阶段和操作入口；服务器 IP 在部署资料中查看。技术栈、电脑和阶段可通过选择浮层修改；数量及日点击可编辑并记录统计日期。所有技术栈独立记录总页面数、计算器和文章数量；电脑归网站。账号关系与实际托管、仓库资源分别管理。网站详情按任务分区打开，编辑内容受到离开保护。

“网站管理”单独记录四类工作次数、最近时间和 GSC 账号归属；每次登记可查看历史、撤销，原按日操作记录保留。JSON 与 Excel 包含新记录与账号关联。规格和发布步骤见 [网站管理](docs/specs/website-management.md)。

## 项目文档

- [完整网站结构](docs/website-structure.md)
- [数据库结构与字段](docs/database-structure.md)
- [网站监控](docs/website-monitoring.md)
- [插件安装与使用](docs/chrome-extension.md)
- [Top 10 与 GSC 数据](docs/top-pages.md)
- [AI 手动同步提示词](AI-SYNC-PROMPT.md)
- [现行设计规范](DESIGN.md)
- [全项目审查：分类、拓扑、差异与分批计划](docs/audit/README.md)

## 本地开发与验证

```sh
npm ci
npm run dev
npm run build
npm run lint:cleanup
npx tsc --noEmit -p functions/tsconfig.json
npm run typecheck:monitor
node --test tests/*.test.mjs
```

浏览器回归使用现有 Python Playwright，运行 tests/portfolio-ui.py、batch-ui.py、resources-ui.py、finance-ui.py；监控回归通过 MONITOR_UI_URL 指定本地 Vite 地址。完整本地 Pages+D1 验收为 tests/portfolio-local-ui.py，仅允许写入 127.0.0.1。

## 配置与部署

Pages 项目为 domain-manager，构建 npm run build，产物 dist。D1 绑定名称 DB。登录需要 USER、PASS，AI 手动回写使用 API_TOKEN，凭据加密使用 CREDENTIAL_ENCRYPTION_KEY。这些值仅配置在服务端环境中。

监控配置为 wrangler.monitor.jsonc，生产环境显式使用 --env production。新库使用 schema.sql；已有库不得重跑初始 schema，须按实际缺失版本逐项预检、备份并在本地副本演练，再执行相应增量迁移。仓库现行结构包含 v1.47，不能仅执行 v1.25／v1.26 后就部署当前应用。迁移与回滚协议见 [分批计划](docs/audit/batches.md)，当前结构见 [数据库说明](docs/database-structure.md)。本地审查不代表生产已升级。

## 数据入口

GET /api/backups 导出 format_version=1 的网站管理数据；POST /api/backups 导入，同一路径 dry_run=1 只预校验。数据管理页提供 JSON 备份与多表 Excel。普通备份不含完整 Token、加密凭据、图标缓存、监控租约和巡检器运行状态。完整数据库备份另行保护保存。

旧数组备份和旧字段不再被运行接口接受；升级前完成一次转换与核验。历史 SQL、测试夹具、ADR 和 `remove/docs/` 保留历史证据。

批量网站设置与批次历史的行为见 [批量网站设置](docs/specs/website-bulk-settings.md)。网站管理、阶段、维护入口和采集历史使用不同增量版本，按数据库实际结构核对迁移；不要把历史发布记录当作当前环境升级命令。

## 提示词库

侧栏「运营管理 → 提示词库」提供单条粘贴识别、分类、收藏、全文搜索与快捷复制。标题行可写 `【提示词标题】运营.重复任务自动化`，第一个英文点号分隔分类和标题；其后全部内容作为正文原样保存。正文中的反斜杠、转义、空行和缩进不做自动清理。可手动新增、修改和删除，分类删除只移动条目到未分类，遇到同名冲突时阻止操作。

网站总表头部「刷新」之后也可直接「新增提示词」，与提示词库共用收集弹窗；首页保存成功后保持当前页面、搜索与排序。弹窗支持分类新增和标题、分类、正文分别编辑，重名和保存失败会保留输入。

提示词与网站无关联，包含在统一 JSON 备份中（含分类、收藏与时间）；恢复预览显示同分类同标题的覆盖数量。未包含提示词数据的旧版本 1 备份不会删除现有提示词。设计决策见 [工作区提示词库](docs/adr/0016-workspace-prompt-library.md)。

已有 v1.30.0 数据库先备份并在副本演练，再运行 `npm run db:migrate:v1.31.0`，随后发布配套 Pages。迁移只新增两张表及索引，可重复运行。部署前不要将新版应用连接到尚未迁移的生产库。

验证：`npm run test:prompts`、`node --test tests/*.test.mjs`、`npm run build`、`npm run lint:cleanup`、`npx tsc --noEmit -p functions/tsconfig.json`。本地 Pages + 隔离 D1 启动后，使用 `PROMPTS_TEST_URL=http://127.0.0.1:8797 python3 tests/prompts-local-ui.py` 验收；仅允许本地地址，测试登录为 preview / preview-local-only，勿连接生产数据。

## 后台服务（v1.47，本地实现）

任务队列、站内系统事件、邮件适配器、独立看门狗、压缩归档和低峰维护见 [ADR 0022](docs/adr/0022-background-operations.md)。网站监控页可展开“系统运行状态”，查看任务、故障和手动重试，并后台生成压缩备份。`npm run check:service` 给出本地 schema 版本和对象统计，`npm run test:operations` 验证任务、浏览器轮询与原生 D1／Queue／R2。

配置入口为 wrangler.jobs.jsonc、wrangler.watchdog.jsonc、wrangler.logs.jsonc；旧 wrangler.monitor.jsonc 默认不启用新服务。生产开关、私有 R2、Queue、Secret、停旧 Cron、日志生命周期和回滚步骤见 [分批计划](docs/audit/batches.md)。本地构建不创建云资源、不变更套餐、不发真实邮件、不执行迁移或发布。

应用包与现行 schema 均为 1.47.0，插件独立版本 0.4.42。四批逐条状态见分批计划中的交叉验收表；历史 v1.45 冻结、大型分片导出和真实 Preview／生产尚未完成，不因本地回归通过而标为已上线。
