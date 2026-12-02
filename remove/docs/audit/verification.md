# 验证记录：历史与当前

> 历史资料，保留原适用时期的行为与验收；现行规范见 [项目入口](../../../README.md)，本次状态见 [执行记录](../../../docs/audit/execution.md)。文中的旧路径、命令和通过记录不代表当前入口或本轮验证。

起始代码基线：`8ede47f`。下方保留第 0 批当时的验证及失败记录，不能作为后续修改的验收。当前结果以 [执行记录](../../../docs/audit/execution.md) 和 evidence/batch-*.json 为准。

## 第 0 批历史验证

| 检查 | 结果 | 方法与边界 |
|---|---|---|
| 固定基线台账 | 472 个路径及 SHA-256 匹配 | 逐项读取基线 Git 对象；计数 443 在用／7 冲突／17 过时／4 重复／1 不确定；当前改动不进入基线 |
| 本地 schema | 通过 | 内存 SQLite；32 张业务表、58 个索引（含自动索引）、6 个触发器；integrity=ok、foreign_key_check 为空；不是生产或业务数据核验 |
| npm run build | 通过，18.01s | 跟踪文件的隔离副本；保留既有 chunk 体积提示；实际 Vite 配置为根目录 JS |
| npm run build:extension | 通过，7.69s | 包含插件 vue-tsc；独立构建 dist-extension；不安装或覆盖用户插件 |
| npm run lint:cleanup | 通过 | 198 个源码文件、26 个 CSS；该 lint 尚未覆盖插件，不能称为全栈 lint |
| tsc --noEmit -p functions/tsconfig.json | 通过，0.93s | Functions 类型检查 |
| npm run typecheck:monitor | 通过，0.50s | Worker 及共享监控类型检查 |
| node --test tests/*.test.mjs | **376／376 通过，30723.615541ms** | 41 个测试文件；在原 Git 工作树执行以支持 git show；使用现有测试，未放宽断言 |
| tests/portfolio-ui.py | 通过，20.90s | 用 vite preview 服务新 dist，原 fixture 拦截 API；验证总表、编辑、排序、失败重试与响应式布局 |
| tests/workspace-layout-ui.py | 通过，37.19s | 同一生产静态构建；12 条路由 × 5 种视口；API fixtures；不是有真实数据的端到端验收 |
| tests/extension-toolbar-ui.py | 通过，7.50s | 新 MV3 构建、临时 profile、本地 fixtures；完整文字底栏最小宽度实测为 421 CSS px |
| tests/extension-context-ui.py | 通过，86.00s | 48 个具名场景，包括草稿归属、GSC 资源、Site 回执、自动预览与紧凑显示；不涉及真实账号 |
| 修正后 tests/extension-ui.py | **连续两次通过，4.58s／4.31s** | 原 GSC／92 日数据、更新间隔、提示词、重开草稿等断言保留；仅限定回执组件、等待既有响应式图标模式 |
| 文档与图交叉检查 | 通过 | 文件链接及页内锚点、代码围栏、472 行及分类一致性、Git 哈希、Mermaid 节点引用和 schema 外键／基数对应；未实际渲染 Mermaid 布局 |

## 浏览器执行方式

临时副本使用现有 node_modules，不改原目录 dist 或 dist-extension。主站先运行 build，再以 `node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5173 --strictPort` 提供构建产物；使用已安装 webapp-testing 的 with_server.py 管理服务生命周期，依次运行现有 Python 测试。插件测试自行创建临时 Chromium profile 并复制新构建，权限和 API 均指向原测试本地 fixtures。

[页面截图及逐项结论](review.md)仅证明当前 fixture 视图；不将截图当作所有业务、所有列或生产数据核验。

## 失败与记录更正

1. 上一轮初次独立副本的 Node 全量为 375／376：website-management.test.mjs 使用 git show HEAD:schema.sql，复制目录没有 Git 元数据。未改测试，回原仓库重跑后 376／376，原日志耗时 31571.2985ms；上一版报告的 37541ms 是转录错误。本轮最新结果与该历史重跑分开记录。
2. 本轮初次 extension-ui 在保存 GSC 后失败：全局 get_by_role('status') 同时命中账号资源读取状态与保存提示。修正为「GSC 采集」区内的 InlineNotice；保存成功及快照断言原样保留。
3. 仅修正选择器后的执行还触发 320px 即时宽度断言失败：诊断捕获未切图标的 Ahrefs 按钮，根 scrollWidth=372px。测试现在等待现有 icons-only 状态，再检查原宽度上限；没有固定 sleep、隐藏内容或扩大可接受宽度。完成两项修正后连续两次整份验收通过。

## 第 0 批当时未验证（当前以执行记录为准）

- 真实 Pages+D1 UI 写入及完整 SQL 导出恢复、其余未列出的 Python 脚本：本轮未运行。不把部分浏览器通过表述为全部验收通过。
- 真实插件 profile／安装目录、旧草稿迁移、GitHub Token 冲突处理：未提供或核验真实本地数据，仅检查源码与现有合成测试。
- 线上 D1 schema、当前部署、配额与数据：未读取或执行远程数据库命令，未推送、发布或部署。
- Mermaid 解析渲染与最终视觉布局：仅检查结构和业务对应，未调用渲染器。


## 0.4.21 当前版本验证补充

本轮按 ADR 0021 继续执行，未沿用历史通过声明。批次 8：393 Node、网站／插件构建、lint、Functions／Worker 类型、引用与 diff 通过；实际网站构建页面维护流程通过，明确断言资源页没有自动迁移请求。批次 6b／9b：395 Node、同组基础门槛及六组 MV3 浏览器回归通过，上下文现 49 场景。最初旧稿测试注入被原页保存覆盖的失败另保留；停用测试页后注入、离线转换再恢复、原值保持均重验。活动缓存错误事件也有回归。

本机实际构建为 0.4.21；dist-extension 与 dist-extension 4 逐文件一致，Manifest 权限集合不变，ZIP 已重新生成。Chrome 扩展详情显示 0.4.21、原加载来源和有效 Worker；可信扩展页显示当前网站及 GSC 预览恢复。这里只是实际安装冒烟检查，不等于线上业务写入或远程 D1 迁移。原构建 87 文件归档哈希一致，6 个跟踪归档文件保持原字节。

真实 SQL、其他 Profile 数据、远程 D1／服务身份、生产部署及 Mermaid 视觉渲染仍未验证。当前格式检查与离线旧格式处理职责分开，未增加依赖或扩大权限。最终本地 Pages 与全量结果见 evidence/batch-11-latest*.json；最终网站帮助文字对应 batch-11-latest-website.json，完整门槛对应 batch-11-latest-final.json。
