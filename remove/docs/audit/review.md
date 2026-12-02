# 规划、源码、构建页面与验收复核

> 历史资料，保留原适用时期的行为与验收；现行规范见 [项目入口](../../../README.md)，本次状态见 [执行记录](../../../docs/audit/execution.md)。文中的旧路径、命令和通过记录不代表当前入口或本轮验证。

2026-12-03；起始源码基线 `8ede47f`。本表描述当前本地实现；472 项起始台账及最早验收保留在 inventory.csv、scope.json 与 verification.md。各批命令结果分别记录，不能把原始报告或历史发布结果当作当前通过。

| 项目／批次 | 实际源码与规划对应 | 结果与证据 | 尚未完成 |
|---|---|---|---|
| C1／2 | 唯一 vite.config.ts，TS 缓存输出 .cache；四个旧构建副本移至 remove | 两次连续网站／插件构建、配置发现和未重生旧路径通过；batch-2.json | 生产构建环境未核验 |
| C2／1 | README、DESIGN 十六列／1648px；数据库字典 32 表；AI 提示词及 ADR／历史计划适用状态 | 文档链接、移动前后 SHA、类型／构建／376 Node 通过；batch-1.json | 不将历史 ADR 正文改写成新决定 |
| C3／3 | enrichment 复用已有 stack-detection；保留网站名称、行业、按域名定位的 SQL 边界 | CLI mock-fetch 与真实 SQLite 回归、377 Node 通过；batch-3.json | 未运行真实域名采集或写生产 |
| C4／5、10 | Pages 工作队列及 attention 索引只查询 failure；新增 v1.37 与反向 SQL | 队列列表／摘要、有效与退役状态、升级／回滚数据不变通过；batch-5.json、batch-10.json | 真实 D1 版本与数据未验证 |
| C5／7、8 | 离线 SQL 工具保留；正常账号页与 copy 不再隐式迁移，旧接口归档 | 合成完整导出、冲突保留、加密、错误密钥、重导入重跑、原文件不变通过；batch-7.json | 真实 SQL 数据迁移未验证；源码已按 ADR 0021 退出旧路径 |
| C6／7、8 | 只有唯一且有效候选才补齐显式地址／直接账号，不覆盖已明确配置 | 多账号、停用源、邮箱／凭据缺失和账号冲突保留；显式推送地址独立于资源；batch-7.json | 运行时回退与入口／表单回退均退出；词汇表、ADR 配套更新；batch-8-latest 与 browser 通过 |
| C7／6a、6b | 按工具识别格式，离线新副本迁移；保留冲突、逐站原键和未知版本 | 幂等、归属不明不改写、GSC 跨站、收入冲突、当前 v1 提示词／MD；实际构建插件恢复收入／续费／维护通过；batch-6a.json、batch-6a-browser.json | Profile 1 已取得受保护导出；旧转换与恢复 UI 退出；当前格式拒绝旧稿且不覆盖；batch-6b-9b-latest |
| C8／9a、9b | 新增 protocol 联合类型与运行时入口校验；rpc／bridge 采用；保留安全后台 | 畸形消息在外部边界前拒绝；原 API 允许列表、身份／迟到响应、并发语义及六组 MV3 测试通过；batch-9a.json、batch-9a-browser.json | 旧草稿聚合退出；严格当前键及域名格式回归；安全后台继续保留 |
| C9／4 | 六份 Python 测试使用当前导航名称，移除 LABELS 映射 | 六组实际构建 MV3 回归通过；batch-4.json、batch-4-browser.json | 旧页面区域名称有业务含义，不作全局替换 |
| C10／10 | 升级链 v1.24 fixture→v1.37 与 fresh schema 对比 | 完整索引 SQL／表达式／谓词、完整触发器 SQL、自动唯一索引、字段／外键、关键约束与触发行为通过；393 Node，batch-10.json | 不能据此称最早版本至今全部路径已验证 |
| 发布前校验／10 | verify-d1 原来只验索引名，现在同时验 attention 谓词 | 用真实 SQLite 替代 Wrangler 传输的回归先复现旧谓词漏验，再验证拒绝；verify-d1.test.mjs | 没有执行远程 verify 或数据库迁移 |
| 目录／11 | 六个跟踪文件保留原路径归档；所有其他目录逐项说明；增加当前文件台账 | directories.md、current-inventory.csv、moves.json、check-maintenance | dist-extension 2/3、备份、未知本地状态不擅自移动 |
| 数据与拓扑 | D1 31 条外键基数保持；现状图已体现唯一配置、共享检测器、协议及离线工具 | architecture.md／database.md；当前 schema 元数据复核 | Mermaid 渲染布局和远程服务身份未验证；Profile 1 草稿副本核验已完成 |

## 构建页面及发现的验收遗漏

网站和插件先在隔离副本构建，复用现有 node_modules；实际加载目录更新另见最终本地发布记录。六组插件测试使用临时 Chromium profile 和本地 fixture；上下文组现覆盖 49 个具名场景。6a 还把离线迁移输出交给真实收入、续费和维护组件，断言恢复字段且没有业务保存请求。

第 10 批使用隔离的新 Miniflare Pages+D1，真实 dist 页面和当前 schema，运行 website-management-local-ui.py 与 portfolio-local-ui.py，均通过。完整 API／浏览器流程覆盖网站编辑、任务、收入、备份、恢复等既有断言；不代表真实 SQL 或用户资料迁移。

复核补齐了四类旧验收记录遗漏：工作台离线失败后的重试条件还使用旧导航名；上下文布局字符串等待曾被 MV3 CSP 拒绝，改为等于视口宽度的原生重试断言；本地组合验收仍写 12 列，现核对 16 列完整顺序；直接 HTTP fixture 修改绕过前端五分钟缓存后，现显式刷新再验停止经营。没有关闭 CSP、隐藏元素、放宽业务断言或改产品行为掩盖问题。初次错误测试 URL 与其他失败均在相应 evidence 记录，重跑结果单列。

下面是第 10 批本地 Pages+D1 构建页面的 390px 抽屉截图，只证明该时刻的可见布局，业务验收仍以脚本断言为准。

![当前本地 Pages+D1 移动视口](evidence/website-built-current-mobile.png)

以下两张截图是第 0 批构建 fixture 的历史截图，不作为后续修改的独立验收；当前通过以每批命令及浏览器记录为准。

![第 0 批网站构建 fixture](evidence/website-built.png)

![第 0 批隔离 MV3 fixture](evidence/extension-built.png)

## 仍保留的边界与事实更正

复制接口为 POST；多直接 GitHub 账号在任何迁移前返回 400；认证后显式复制返回 Token 属当前业务，普通列表、备份、日志不应泄露。bridge 是必要的后台权限与会话边界。PromptLibrary／Markdown 的 version 1 是当前格式。Excel 由前端读取 backups 后生成，不能代替完整 SQL。Pages 的工作队列不是 Cron；Worker 及手工检查均可发出 HTTP 请求。website-management 的 HEAD:schema 用例只是当前 schema 重跑；本轮独立升级证据来自固定 v1.24 fixture 链。

用户确认原插件 0.4.20、加载目录 dist-extension 4；通过 Chrome 版本页确认活动 Profile 1。所需草稿投影已受保护导出，原输入不变，未取得会话 Token。用户明确要求完整最新版，已按 ADR 0021 完成源码 6b、8、9b，插件版本为 0.4.21。其他 Profile 数据未回写；用户暂无 SQL，真实 D1 数据迁移、线上 schema、部署仍未验证，不恢复旧运行路径。

新回归发现并补齐：续费迁移必须保留嵌套域名表与当前编辑；离线对象域名识别不能随运行时代码删除；已打开页面收到不支持缓存时须显示错误而非抛出未处理异常。旧 GSC 拒绝测试先停用页面再注入，避免原页正常草稿保存覆盖夹具。测试未关闭 CSP、权限或业务断言。


最终复核补齐独立 Markdown 恢复入口：未知版本原先会被忽略并可能在编辑后初始化覆盖，已使用同一当前版本校验拒绝；真实 MV3 version 99 副本测试先失败再修复。current v1 文稿及原有 Worker、导入、导出、权限与排版验收继续保留。最终六组结果为 batch-11-latest-browser.json，395 Node 与构建为 batch-11-latest.json；网站管理和组合的实际构建＋隔离 Pages/D1 两份验收见 batch-11-latest-pages.json，均为合成数据，非线上数据库。
