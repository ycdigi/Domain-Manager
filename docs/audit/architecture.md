# 软件拓扑与逻辑树

当前工作树包含插件 0.4.42、v1.44–v1.46 既有改动和新增 v1.47 后台运行控制面；历史生产结果见 execution.md。下方旧拓扑保留业务边界，新增服务拓扑以本节及 ADR 0022 为准，不代表已部署。

```mermaid
flowchart LR
  Web[Vue 网站] --> API[Pages Functions：鉴权／快速事务／任务提交]
  Ext[Chrome 插件] --> API
  Web <--> Local[本机共享缓存：路径锁／写入栅栏]
  Ext <--> Local
  API --> D1[(D1：业务＋任务控制面)]
  Cron[Cron 每分钟] --> Scheduler[调度 Worker]
  Scheduler --> D1
  Scheduler --> Queue[Queue：仅 job_id]
  Queue --> Consumer[有界消费者]
  Consumer --> D1
  Consumer --> Sites[站点 HTTP／favicon]
  Consumer --> R2[私有 R2：校验后的 gzip 归档]
  Watch[独立 watchdog] --> D1
  Watch --> Mail[邮件适配器]
  Consumer --> Mail
  Logs[Tail 白名单结构化日志] --> R2
```

启用前仍由原监控 Worker 工作；正式切换必须停用旧 Cron，防止维护路径双跑。Pages 运行变量和 R2 绑定需在原 Pages 项目配置，不从 Worker 的绑定推断。

## 现状拓扑

```mermaid
flowchart LR
  subgraph Browser[浏览器]
    Web[Vue 网站]
    Cache[会话缓存与写入队列]
    Panel[MV3 插件侧栏]
    Draft[本机缓存与当前格式草稿]
    BG[后台 bridge：消息类型／校验／权限／会话／白名单]
    DOM[已授权页面 DOM：GSC／Ahrefs／Site／内容]
    MD[Markdown Worker 与导出]
    Excel[前端 XLSX 生成与文件下载]
    Web <--> Cache
    Web -->|下载工具| Excel
    Panel <--> Draft
    Panel <--> BG
    BG -->|页面注入读取| DOM
    DOM -->|页面数据，不含会话| BG
    Panel <--> MD
  end
  Cache <-->|认证 API| API[Cloudflare Pages Functions]
  BG <-->|允许的 API| API
  AI[人工触发 AI 工作流] <-->|API_TOKEN：ai/sync 与 Top 10| API
  API <--> DB[(D1)]
  API -->|认证复制，只读| GH[显式推送地址／直接账号／加密默认 Token]
  GH <--> DB
  Cron[Cron] --> Worker[监控 Worker]
  Worker <--> DB
  Worker --> Sites[网站 HTTP 检查与图标获取]
  API -->|手动监控、域名在线检查、图标刷新| Sites
  API <--> JSON[JSON 导入／导出]
  API -->|GET backups 数据| Excel
  SQL[本地 schema 与 40 份增量迁移] -. 本地与真实副本演练 .-> Local[(隔离 SQLite／本地 D1)]
  SQL -. v1.37／v1.38 已授权原子升级 .-> DB
  Export[受保护的本机导出副本] --> Convert[离线预览与迁移工具]
  Convert --> Local
  Convert -. Profile 1 已取得受保护副本；离线工具不自行回写 .-> Draft
  Docs[现行指南／ADR／remove 历史记录] -. 现行入口与历史适用状态 .-> API
```

## 目标拓扑

```mermaid
flowchart LR
  subgraph Browser[浏览器]
    Web[Vue 网站]
    Cache[会话隔离缓存与写入队列]
    Panel[MV3 插件侧栏]
    Draft[当前格式草稿]
    BG[MV3 后台：消息类型／权限／API 白名单]
    DOM[由用户授权的页面 DOM]
    MD[本机 Markdown Worker 与导出]
    Excel[前端 XLSX 生成与文件下载]
    Web <--> Cache
    Web --> Excel
    Panel <--> Draft
    Panel <--> BG
    BG <-->|身份校验与页面数据| DOM
    Panel <--> MD
  end
  Cache <-->|认证业务 API| API[Pages API：正常访问不隐式迁移]
  BG <-->|认证业务 API| API
  AI[人工触发 AI 工作流] <-->|API_TOKEN：ai/sync 与 Top 10| API
  API <--> DB[(规范 D1 结构)]
  Cron[Cron] --> Worker[监控 Worker：租约／清理]
  Worker <--> DB
  Worker -->|HTTP 请求| Sites[网站 HTTP／图标端点]
  API -->|显式检查与刷新| Sites
  API <--> JSON[JSON 导入／导出]
  API -->|GET backups 数据| Excel
  Old[受保护的旧数据／草稿副本] --> Convert[显式预览与一次迁移]
  Convert --> Local[隔离的本地库／profile 副本]
  Convert -. 核验后恢复当前格式 .-> Draft
  Local --> Verify[数据、结构与行为核验]
  Verify -. 后续独立授权 .-> DB
  Current[现行规范入口] -. 对齐 .-> API
  Current -. 对齐 .-> BG
  History[历史 ADR、迁移、夹具] -. 证据与回归 .-> Convert
  Removed[已确认退出文件] -. 保留原相对路径 .-> History
```

## 现状逻辑树

```mermaid
flowchart TB
  Root[Domain Manager]
  Root --> Website[网站工作区]
  Root --> Extension[Chrome 插件]
  Root --> Backend[Pages Functions 与 D1]
  Root --> Monitor[监控 Worker]
  Root --> Governance[构建、测试与规范]
  Website --> W1[网站、域名、账号与部署资源]
  Website --> W2[任务、批次、工作登记与操作记录]
  Website --> W3[收入、投入、提示词及 SEO／Site 历史]
  Website --> W4[JSON 备份与 Excel 导出]
  Extension --> E1[GSC／Ahrefs／Site 页面采集与预览]
  Extension --> E2[本机草稿、网址绑定及 Markdown]
  Extension --> E3[后台权限与会话边界]
  Extension --> E4[仅接受当前格式；不支持的草稿保留并报错]
  Backend --> A1[认证、校验、集合读取与原子写入]
  Backend --> A2[账号显式 Token 写入与安全脱敏]
  Backend --> A3[推送仅使用显式地址与直接账号]
  Backend --> A4[待处理队列与汇总仅查询 failure]
  Monitor --> M1[HTTP／标题检查与事件]
  Monitor --> M2[Cron、租约、保留期及 favicon 队列]
  Backend --> A5[生产 D1：failure 索引与 AI 表当前约束已核验]
  Governance --> G1[唯一 TS 配置；输出进入忽略缓存]
  Governance --> G2[两入口共用技术栈识别器]
  Governance --> G3[现行文档对齐源码，历史计划明确适用状态]
```

## 目标逻辑树

```mermaid
flowchart TB
  Root[Domain Manager]
  Root --> Business[保留的业务能力]
  Root --> Clients[网站与插件客户端]
  Root --> Services[服务端与数据]
  Root --> Migration[历史退出]
  Root --> Evidence[治理与验证]
  Business --> B1[网站／域名／账号／真实资源]
  Business --> B2[任务／批次／工作／监控]
  Business --> B3[财务／提示词／采集历史／备份]
  Clients --> C1[网站：会话隔离读取与业务写入]
  Clients --> C2[插件：当前草稿格式、明确消息类型与权限校验]
  Services --> S1[认证 Pages API 与明确数据契约]
  Services --> S2[D1 规范 schema 与可复演增量迁移]
  Services --> S3[Worker 仅调度有效状态与租约]
  Migration --> X1[受保护数据副本与迁移预览]
  Migration --> X2[冲突保留、人工裁定、结果核验]
  Migration --> X3[运行时旧转换已退出；离线副本供恢复]
  Evidence --> V1[唯一构建配置与共享技术栈识别]
  Evidence --> V2[现行文档与明确 ADR 替代关系]
  Evidence --> V3[逐文件引用台账与逐批回滚]
```

## 调用与构建依据

| 边界 | 源码／配置 | 限制 |
|---|---|---|
| 网站业务 API | `src/utils/request.ts`、`workspaceCache.ts`、`writeQueue.ts` | 网站层不直接连接 D1；收入、凭据和备份等仍新鲜读取 |
| JSON 与 Excel | `src/utils/downloads.ts`、`functions/api/backups/index.ts` | JSON 与 Excel 均先读取 backups；XLSX 在客户端生成，不是独立 Excel 服务。`/api/adsense/income/export` 为另一个 JSON 收入导出 |
| 认证边界 | `functions/[[path]].ts`、`functions/utils/auth.ts`、Top 10 `authorize` | `/api/ai/*` 仅 API_TOKEN；Top 10 接受 API_TOKEN 或会话；其他受保护业务路由使用会话。不是 API_TOKEN 可调用所有端点 |
| 插件后台与 DOM | `background.ts`、`rpc.ts`、`bridge.ts`、manifest | RPC 只接受可信扩展侧栏，DOM 脚本不得接触会话或代发业务 API |
| HTTP／图标访问 | `workers/monitor.ts`、`functions/domain/monitor.ts`、`favicons.ts`、domains/check 与 favicon、monitor/check API | 自动 Worker 与手工 API 均可触发访问；域名在线检查只返回状态，网站监控另存检查与事件 |
| D1 绑定 | `Env.DB`、`wrangler.monitor.jsonc` | 图为源码依赖设计；本仓库没有被跟踪的 Pages wrangler.toml，不能由 Worker 配置推断已部署 Pages 绑定身份 |
| 运行／静态路径 | `public/_routes.json`、Pages 路由构建测试 | 只有 `/api/*` 进入 Functions；普通 SPA 路由由静态托管承接 |
| 网站构建 | `package.json`、Vite 配置、TS config | `npm run build` → 类型检查与 Vite → dist；当前仅发现并加载 TS 配置 |
| 插件构建 | `scripts/build-extension.mjs`、manifest | 独立 Vite 配置 `configFile:false`；侧栏／后台加两份注入 bundle → dist-extension 4；构建不等同安装 |
| 监控 Worker | `wrangler.monitor.jsonc` 的 main 与 env | 生产 Cron 每分钟；preview 无 Cron 且 MONITOR_ENABLED=false；生产已发布并确认后续成功巡检 |

完整 D1 外键图及没有外键的表见 [数据库结构与完整外键图](../database-structure.md)。Excel 当前工作表列表不覆盖所有 JSON 备份表，两者都不能替代完整 SQL 恢复；本轮仅记录边界，不扩大导出功能。

## 需要收口部分与当前退出条件

以下对照保留问题与源码依据，历史分析已移至 `remove/docs/audit/compatibility.md`，不作为另一套现行规范。

| 项目 | 源码／涉及模块 | 现状与目标 | 旧逻辑退出条件／差异 |
|---|---|---|---|
| C1 构建副本 | Vite、TS config | 唯一 TS 配置；插件仅输出当前加载目录 | 重复配置已归档；生成物不留备份，按 AGENTS.md |
| C2 文档冲突 | docs 五份指南、AGENTS、ADR | 当前行为以源码与本次验收为准 | 历史设计／发布／报告移至 remove；图表按实际交互修正 |
| C3 技术栈识别 | scripts/enrich-domains.mjs、shared 识别器 | 共享同一识别规则 | 旧重复实现已退出，Node 回归维护边界 |
| C4 监控状态 | work-queue、monitor、schema | failure 是 attention 查询与部分索引的统一条件 | 本地 v1.37 正反迁移与生产谓词已核验 |
| C5 Token 备注迁移 | github-credentials、Resources、credentials API | 只通过显式 Token 字段写入加密凭据 | 正常加载／复制不迁移；旧接口归档，日志与备份继续脱敏 |
| C6 推送回退 | 维护入口、网站账号关系 | 显式 github_push_url＋唯一直接 GitHub 账号 | 不从主要仓库推导；真实旧数据裁定须本地 SQL 副本 |
| C7 旧草稿转换 | App、各工具、local-draft | 仅接受工具当前格式，未知格式拒绝且不覆盖 | 运行转换已退出；离线副本工具保留，未裁定数据不被吞掉 |
| C8 插件通信 | protocol、rpc、bridge、background | 类型联合与运行时校验维护权限／会话边界 | 必要 MV3 后台保留；历史聚合退出，当前消息回归验证 |
| C9 测试旧标签 | tests/extension_navigation.py 与六套浏览器测试 | 使用当前入口语义 | 无旧名称回退；隔离 MV3 验收通过才接受路径调整 |
| C10 schema 一致性 | schema、40 份迁移、structure-migration 回归 | 新库、适用升级链与完整生产副本比较结构与行为 | v1.38 补齐 v1.15 AI 表遗漏；真实副本原行／序号与正反迁移通过，生产变更表摘要一致 |

目录目标：五份指南、六份审计入口、`scripts/migrations/` 的 40 份 SQL（39 份原历史文件不改，新增 v1.38）、一个插件构建目录。历史源码与资料只有 `remove/<原相对路径>` 一个落点，已有私有备份原位保护。回滚通过 Git、移动台账、配套反向 SQL 及必要数据恢复，不新建构建副本。

## 2026-12-04 四批交叉验收边界

现行应用包／schema 为 1.47.0，插件独立版本 0.4.42。历史 v1.45 完整源码没有独立 Git 冻结证据；当前哈希台账不冒充旧版本。

Web 总表使用 `view=summary` 游标接口，单站域名分区按需读取 `/api/websites/:id`，五分钟缓存策略保持。批量 domain_check 通过统一 jobs 入口提交，单任务最多五个目标；自动监控与归档选择先排除在途工作，失败来源不阻塞其他来源。API JSON 错误补统一代码和追踪 ID，未知 500 不透出数据库文本。

服务化拓扑是本地代码与配置，未证明已部署。后台备份仍为 20 MiB 上限内存导出；Element Plus 仍有约 930 kB 大块；每分钟 Cron＋D1 是当前调度方式，未实现自适应并发或专用时间轮。全量逐项结论及上线门槛见 [分批计划](batches.md)，实际本轮检查见 [执行记录](execution.md)。
