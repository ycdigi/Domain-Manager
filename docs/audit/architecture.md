# 软件拓扑与逻辑树

起始基线：`8ede47f`；现状图描述本地最新版 0.4.21 与配套网站源码，目标图描述发布后应保持的边界。图示不代表线上部署或真实 D1 数据迁移。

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
  SQL[本地 schema、38 个历史迁移及新增 v1.37] -. 本地演练 .-> Local[(隔离 SQLite／本地 D1)]
  SQL -. 远程执行脚本存在，本轮未运行 .-> DB
  Export[受保护的本机导出副本] --> Convert[离线预览与迁移工具]
  Convert --> Local
  Convert -. Profile 1 已取得受保护副本；离线工具不自行回写 .-> Draft
  Docs[入口规范／ADR／计划／历史记录] -. 现行入口与历史适用状态 .-> API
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
  Backend --> A5[本地 D1 索引已收敛为 failure；生产未核验]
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
| 插件构建 | `scripts/build-extension.mjs`、manifest | 独立 Vite 配置 `configFile:false`；侧栏／后台加两份注入 bundle → dist-extension；构建不等同安装 |
| 监控 Worker | `wrangler.monitor.jsonc` 的 main 与 env | 生产 Cron 每分钟；preview 无 Cron 且 MONITOR_ENABLED=false；本轮未部署 |

完整 D1 外键图及没有外键的表见 [本地结构](database.md)。Excel 当前工作表列表不覆盖所有 JSON 备份表，两者都不能替代完整 SQL 恢复；本轮仅记录边界，不扩大导出功能。
