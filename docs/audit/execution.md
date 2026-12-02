# 实际执行记录

基线 `8ede47f`；本记录跟踪实际批次，不改写 inventory 的历史 SHA-256。当前用户授权本地按批次持续执行，通过后继续。

以下原批次 1—11 为既往功能修正的历史记录；其中旧目录、构建备份流程和 evidence 文件名只描述当时状态，已由下方“目录收口”记录及 AGENTS.md 替代。固定证据统一在 `remove/docs/audit/`，当前验证须查看本轮实际结果。

## 批次 1：文档与目录

已将旧 Dashboard 验证文档移至 remove，修正其中相对链接及历史引用；移动详情见 [moves.json](moves.json)。更新现行 README、DESIGN、数据库字典、AI 提示词并标明 ADR 与历史计划的替代关系。未移动不确定文件、迁移 SQL、夹具、实际插件构建目录或备份。

验证：通过。网站／插件构建、Functions／Worker 类型、lint、全仓 Markdown 链接与归档哈希、376 项 Node 测试及 diff 检查均通过，见 evidence/batch-1.json。修复 11 个早先归档留下的 Markdown 断链，历史结果正文保留。

## 批次 2：唯一构建配置

归档四个根目录构建副本，保留 vite.config.ts；TypeScript 输出和 build info 统一进入 .cache/typescript，Git 忽略该目录。全部原内容与哈希见 moves.json。

验证：通过。基础门槛及 376 项 Node 测试通过；同一隔离副本连续两次网站／插件构建成功，实际 Vite 配置为 TS；四个旧文件没有重建，build-info 位于 .cache，见 evidence/batch-2.json。

## 批次 3：技术栈识别

通过实际 enrichment CLI 的 mock-fetch 用例先复现旧实现对正文、错误页、挑战页、冲突签名的误判，再复用已有 detectStack。共享识别器已有的自定义技术栈按当前 platform=其他／platform_other 规则输出 SQL，保持与当前 API 的技术栈字段约定一致。测试在 SQLite 验证输入域名映射、未知不覆盖、已知技术栈及无关网站不改写。

验证：通过。定向 CLI／SQLite 回归及 377 项全量 Node 测试通过，构建、lint、类型、引用和 diff 检查均通过，见 evidence/batch-3.json。初次红灯测试与修正前夹具失败保留在 batch-3-initial.json；没有降低断言。

## 批次 4：测试导航旧名称退出

六个插件浏览器测试调用当前网站／GSC／录入／续费／维护／收入／MD 的实际导航名称；辅助模块移除 LABELS 历史映射。页面区域名称和业务字段定位没有全局替换。

验证：通过。377 项 Node、构建、lint、类型及引用检查通过，六组现有插件浏览器测试全部通过（含 48 个上下文场景），见 evidence/batch-4.json 与 evidence/batch-4-browser.json。

## 批次 5：监控队列

摘要和列表仅查询当前 HTTP failure，不再将 review/incomplete 当作故障；测试同时覆盖 healthy、pending、unchecked、停止经营网站，以及用旧结构语义构造的遗留状态。查询不修改或伪装遗留数据，真实数据库是否完成旧迁移仍未验证。

验证：通过。红灯用例确认旧查询返回 1、6、7，修正后只返回 1；378 项 Node、构建、lint、类型、引用和 diff 检查通过，见 evidence/batch-5.json。

## 批次 6a：插件离线迁移

新增 draft-migration.ts 与 CLI，只处理本机导出副本，保留原逐站键、未知格式及冲突；见 [迁移说明](../../remove/docs/audit/draft-migration.md)。未改正常运行的旧格式读取。复核第 4 批时补发现工作台测试中一个旧名称条件让失败后重试分支未执行，现改为当前名称并保留原断言。新增实际构建插件消费迁移结果的浏览器断言。

验证：通过。383 项 Node、构建、lint、类型、引用和 diff 检查通过；工作台真实插件浏览器测试通过，含离线迁移后恢复字段及无业务写入断言，见 evidence/batch-6a.json 与 evidence/batch-6a-browser.json。

## 批次 6b：仅支持当前格式

用户确认加载目录 dist-extension 4；通过 Chrome 版本页确认当前 Profile 1，并从扩展可信页面导出所需草稿投影，不包含会话 Token。原始文件保存于受忽略、0700 目录中的 0600 文件；两次投影一致，原始 SHA-256 为 b824f27bf95aaf31c69e1f0df809c6eb062fce602a70f2cd0d424f215359e708。旧续费只有空输入及选择，离线输出新增 current global 并保留全部原键／值。其他 Profile 未进行数据回写。

用户随后要求完整最新版，按 ADR 0021 移除 App GSC／网址绑定、收入、续费、维护的运行时转换及手动旧稿恢复。根与工具加载校验当前版本，不支持或未处理冲突拒绝且不覆盖。当前 v1 工具保留。续费离线器补齐嵌套域名表、当前输入优先于旧槽、选择保留和冲突完整副本回归；离线对象域名识别独立保留。

验证：batch-6a-renewal.json 及 browser 记录补齐前的 394 Node 和续费恢复；最新 batch-6b-9b-latest.json 记录 395 Node、网站／插件构建、类型、lint、引用与 diff；浏览器结果单列 batch-6b-9b-latest-browser.json。首次旧稿测试注入被仍运行页面正常保存覆盖，已改为停用测试页后注入；另新增活动缓存错误事件回归并补明确错误处理。

## 批次 7：GitHub 本地迁移准备

新增本地 SQL 副本预览／迁移工具，复用现有 PAT 判别、GitHub 地址校验和 AES-GCM 加密；唯一映射才补显式地址及账号，冲突保留并报告编号。输入不变，生成新 0600 SQL，临时数据库事务、外键、完整性及全表行数检查；见 [迁移说明](../../remove/docs/audit/github-migration.md)。合成用例定位并修正无 updated_at 网站字段的错误假设；本机 Python 3.9/SQLite 组合的 set_authorizer(None) 复现不兼容，保留原授权检查即可通过。没有关闭安全检查。

验证：通过。388 项 Node、构建、lint、类型、引用和 diff 检查通过；合成完整 SQL 输入预览、生成、重导入重跑、错误密钥及拒绝覆盖均通过，见 evidence/batch-7.json。实际导出仍未验证。

## 批次 8：显式 GitHub 配置

按最新版本决定，资源页不再 POST 自动迁移，copy 不再隐式迁移、不取仓库地址或所属账号。Token 只从明确字段写入；备注纯 PAT 提交拒绝，已有敏感备注编辑须离线处理或明确填写 Token 后替换，防泄露过滤保留。自动迁移路由按原相对路径归档；凭据动态 ID 路由拒绝非数字 ID。维护入口、表单、词汇表、ADR、API 与页面夹具配套更新。

验证：batch-8-latest.json：393 Node、构建、lint、类型、引用、diff 全通过；batch-8-latest-browser.json：实际网站构建页面复制、WordPress、自定义地址、账号 Token 输入及无自动迁移请求通过。用户暂无完整 SQL，因此真实数据库数据迁移未验证，没有远程操作。

## 批次 9a：插件消息边界

新增可辨别消息联合类型，rpc 调用者接受当前协议；后台从 unknown 读取并先校验信封、窗口／页面、开关、归属及各类参数。原有重复基础校验移到入口，业务校验、API 允许列表、发送者限制、并发存储队列、旧草稿读取均保留。畸形消息回归先复现边界调用再修正；当前 v1 提示词／MD 与 v2 工具可正常往返。

验证：通过。390 项 Node、构建、lint、类型与引用检查通过，六组插件浏览器测试重验全部通过，含 48 个上下文场景，见 evidence/batch-9a.json 与 evidence/batch-9a-browser.json。初次 MV3 CSP 拒绝字符串布局等待的失败保留在 batch-9a-browser-initial.json；改用根元素 scrollWidth 的 Playwright 重试断言，等于视口宽度，未放宽条件或改 CSP。

## 批次 9b：旧草稿通信退出

TOOL_DRAFT 只读取精确当前键，不聚合旧逐站收入／续费。local-draft 不再接受 legacy 返回，网站目录仅接受字符串域名且不自动转换或重写旧缓存；活动缓存不匹配显示明确错误，保留最近有效选择。当前身份、权限、消息校验、API 白名单和迟到写保护不变。验证合并至 batch-6b-9b-latest 与六组 MV3 浏览器记录。

## 批次 10：索引与结构迁移

先记录 [迁移与回滚方案](../../remove/docs/audit/migration-v1.37.md)，再新增 v1.37 及 scripts/rollback 反向 SQL，新库 attention 谓词同步为 failure。既有迁移未改写。结构回归比较完整索引／触发器 SQL、自动唯一索引、字段／外键，补充新旧库同组 CHECK、默认凭据唯一性、主域名保护、监控初始化和域名变更重置行为；v1.26 旧状态明确转 unchecked 的断言补齐。正反向与重跑逐表原始行比较，完整性／外键均检查。发布前校验增加谓词检查，使用本地 SQLite 替代 Wrangler 传输验证，未执行远程检查。

验证：通过。393 项 Node、构建、lint、类型、引用和 diff 检查通过；网站管理和网站组合两份构建页面验收在隔离本地 Pages+D1 通过，见 evidence/batch-10.json、batch-10-pages.json。网站组合脚本补齐过时的 12 列断言（现核对 16 列完整顺序），及直接 HTTP 夹具更新绕过前端缓存后的显式刷新。首次错误默认测试 URL 和修正前失败均保留，不冒充通过。

## 批次 11：最终源码与本地发布复核

已逐项对照 C1—C10、源码、实际构建页面和每批验收；review.md 记录当前状态。新增 directories.md 和 current-inventory.csv，将起始台账、当前路径及新增文件区分；5 个归档 SHA 不变，基线 472 个 Git 对象、最后提交及 31 条外键基数复核通过。现状／目标拓扑与逻辑树同步本地实现；只做 Mermaid 结构核对，渲染布局未验证。引用扫描补上 scripts 与 TS/Vite 配置。

最终代码复核补发现：已有当前全局草稿时，旁边保留的旧逐站草稿未出现在预览待确认报告；增加红灯断言后修正，重跑仍保留明确 pending，不覆盖全局记录。构建页面核对发现的旧列数、重试旧导航条件、CSP 等待和缓存刷新遗漏均已修正并重验。

后续按用户最新版决定补齐 6b、8、9b。旧批次证据为当时历史，不作为本次新增改动的通过依据。最终源码、目录发布与验证以本节后续记录和最新版证据为准。生产 D1、网站与 Worker 均未操作。


最新版本地发布：旧 dist、dist-extension、dist-extension 2/3/4 和 ZIP 已移至 remove 原相对路径，87 文件前后哈希一致；新网站 dist 与插件 0.4.21 已构建，dist-extension 和实际加载目录 dist-extension 4 逐文件一致，ZIP 已更新，权限字段不变。通过原 Chrome 扩展详情的重新加载，实际显示 0.4.21、同一加载来源、Worker 无“无效”标记；可信插件页当前网站和 GSC 预览恢复。仅本地更新和冒烟，未点击任何业务保存。见 local-build-archives.json 与 local-current-build.json。

最终逐项复核另发现 Markdown 有独立恢复流程，未经过 useToolDraft 的当前版本校验。新增真实 MV3 未知 version 99 草稿断言先复现未提示，再补同一校验，避免后续编辑初始化覆盖。当前 version 1 Markdown 格式与原有导入、导出、权限、Worker 和排版均保留。

最后差异审阅补齐维护表单的旧帮助文字：明确填写地址及直接关联账号，删除“留空取主要仓库”的过时提示；构建页面验收新增正反文案断言。

最终门槛：batch-11-latest-final.json 的 395 Node、网站／插件构建、lint、Functions／Worker 类型、引用与 diff 均通过；batch-11-latest-browser.json 六组插件回归通过（含 49 个上下文与 Markdown 未知版本保持）；batch-11-latest-pages.json 两组隔离 Pages+D1 验收通过；batch-11-latest-website.json 对最终维护表单文字和复制／账号流程再验通过。472 基线对象、最后提交、31 条外键、图节点和引用的 21 项复核通过，Mermaid 视觉渲染仍未验证。最终构建已同步到本机加载目录并再次重新加载，权限未扩大。源码退出已完成；真实 D1 数据迁移、其他 Profile 数据和生产部署不据此宣称完成。

分批源码提交：GitHub 显式配置为 6efbef4；插件当前格式与 0.4.21 为 59c9fe2。审查、图、目录、归档哈希与验收记录随后单独提交。当前台账记录生成时的 Git 状态，提交后不把生成时“修改未提交”解释为仍有未完成改动。

## 目录收口 1：统一工作约定

按用户确认的清理计划，将样式规则合并至 AGENTS.md，规定目录、备份、构建与退役资料的唯一入口。空 wrangler.vars.json、重复旧环境声明及 STYLE-CLEANUP.md 已逐项查引用后移至 remove 原路径，字节哈希一致。保留现有类型声明、数据备份与插件存储。本批网站／插件构建、lint、Functions／监控类型检查和 395 项 Node 测试通过。首次引用检查发现固定盘点 Markdown 的三个链接仍指向旧路径，已同步改为归档位置，重跑通过（85 篇 Markdown、9 个归档）；diff 检查通过。

## 目录收口 2：文档与旧工具

现行 docs 根目录保留网站、数据库、插件、监控及 Top 10 五份指南；审计目录保留六份维护入口。78 个已确认历史文件（发布／设计／计划／旧审计证据及三份旧版一次性演练脚本）移动到 remove 原相对路径；Markdown 补历史适用说明并重算归档哈希，CSV／JSON／图片及脚本保持原字节。维护检查继续核验全部归档链接和哈希，不将被忽略的私有历史 .hallmark 图像树当现行规范；该树仅移动一次，未复制或提交。

数据库的 31 条外键图归并到现行字段字典；插件指南去掉反复追加的旧版发布段落，按 bridge.ts 修正资料缓存为五分钟，按当前界面修正每日曲线为悬停值。旧版过程通过 Git 历史查看，不再生成副本。离线草稿与 GitHub 工具仍保留，未知用途文件、现有私有备份和插件数据未动。

本批网站／插件构建、lint、Functions／监控类型、395 项 Node 测试、Markdown 链接／87 个归档哈希和 diff 检查均通过。现行 docs 根目录五篇、audit 六份的目录检查通过；remove/.hallmark 已确认仍受 Git 忽略。

## 目录收口 3：唯一插件构建

构建脚本直接输出 `dist-extension 4`，六份现有 MV3 测试读取同一位置，插件指南同步安装路径。按用户明确允许直接清除生成物的选择，清除旧 `dist-extension`、ZIP 和 remove 内的历史构建／ZIP，共 145 个可再生成文件、18377774 字节；不归档、不复制当前构建、不操作插件存储。当前加载路径、manifest 0.4.21、ID／权限契约保持。

网站／插件构建、lint、Functions／监控类型、395 项 Node、引用和 diff 检查通过；15 个构建文件、0.4.21 和完整 manifest 与源一致。六组 MV3 中五组首次通过，Markdown 组的 resize 后立即测量与 ResizeObserver 更新存在竞态，单独复现时通过；按原快捷栏测试等待 icons-only 布局状态，保留原 8px 精确间距断言后重跑通过。上下文组 49 个场景通过。实际 Chrome 同一 ID／加载路径已重新加载，0.4.21、Worker 与侧栏可用，原登录和网站选择保留；未触发真实业务保存。

## 目录收口 4：迁移 SQL 归位

39 份根目录 schema-migration SQL 移至 scripts/migrations，文件名、顺序和内容不变，逐文件 SHA-256 前后全部一致。根 schema.sql 保留；package 的既有命令名不变，仅修正 --file 路径；静态 URL、根路径和动态版本拼接测试均同步。历史 Markdown 修复可点击链接，冻结 CSV／JSON 与退役脚本内容保持原样。此批只移动文件，不运行 npm 远程迁移命令。

回滚：Git 同批恢复 SQL 原路径及 package／测试／指南引用，不涉及数据库恢复。新增 scripts/migrations 是本轮唯一新增的现行目录，维护入口为已有 package 命令、schema 与本地迁移测试，不新建迁移报告目录。

本批网站／插件构建、lint、Functions／监控类型、395 项 Node 测试、引用／归档哈希和 diff 检查通过；Node 包含本地结构一致性、升级、正反索引迁移、重跑及数据保留断言。另将全部 39 份 SQL 与上一提交原路径逐字节 SHA 比较通过，34 个既有 package 迁移命令的目标路径全部存在，未执行其中任何远程命令。

## 目录收口最终核验

根目录从 81 项／60 个文件减至 37 项／18 个文件；docs 根目录五篇产品指南，audit 六份维护文件；39 份原文迁移在 scripts/migrations，插件只有 dist-extension 4 的 15 个构建文件。87 个已退役跟踪文件由唯一 moves.json 记录；544 个实际跟踪文件更新至 current-inventory.csv。remove/README 仍为有效归档入口，不计作退役文件。现有私有备份、node_modules、.wrangler 与插件存储继续保护，没有新增日期／编号目录、构建备份、ZIP 或逐轮验收 JSON。

最终构建页面验收：website-maintenance-ui.py 在本机 Vite preview 上通过，验证 GitHub 复制、WordPress 登录链接、明确维护地址及 Token 输入；website-management-local-ui.py 与 portfolio-local-ui.py 在新建的临时 Miniflare Pages＋隔离 D1 上通过，只装载本地 schema 与合成数据。服务器和日志位于系统临时目录，验收后停止，未连接线上数据库。六组 MV3、395 项 Node、两端构建、lint、Functions／监控类型与引用／归档哈希验证见本轮各批实际记录。

本地 schema 为 32 张业务表，实际 31 条外键与现行数据库 Mermaid 图的 31 条边一致。Mermaid 已核对文本结构与边数，视觉渲染布局未验证。用户没有提供完整本地 SQL，真实数据迁移、冲突裁定、其他 Profile 数据回写及生产版本仍未验证；不据本地页面通过宣称线上发布。

回滚按四个清理提交逆序处理，源码与文档由 Git／移动台账恢复；SQL 只恢复路径与引用，数据库未改动；插件按配套源码重新构建至原加载路径，不复制旧构建备份。

## 2026-12-03 完整升级：准备与真实副本

本次用户明确授权生产升级，覆盖此前“本轮不操作线上”的历史范围。GitHub main 起始为 93fa059。Cloudflare Pages 已自动构建该提交，生产 DB 绑定核对为 domains-db；未更换现有登录／加密密钥。已有 OAuth 的 Worker 权限不足，使用本次明确提供的 Cloudflare 授权，仅在内存与子进程环境中传递，未写源码／配置。

完整生产导出仅保存一份 0600 SQL（2974139 字节，SHA-256 bff3c78b6ca36ef89ae91bbbdcc6c1b8eb2a34852123d1dd03433ca21b7500a2），私有文件受 Git 忽略。首次 Wrangler 下载网络失败，没有形成备份文件；随后通过相同 D1 导出 API 完成下载，没有多份副本。完整副本含 32 张业务表、144 个网站／域名、各 4 条 AI 记录与版本。账号备注中旧 PAT 模式计数为零，本次不臆造或重写 GitHub 凭据。

真实副本发现 v1.37 attention 谓词未应用，及 v1.15 AI 表缺失两条索引、类型 CHECK 与三个时间默认值。当前 AI 新增接口依赖数据库默认值，旧表会产生空时间，已先增加现有结构测试重现失败，再新增 v1.38 及精确反向 SQL。没有改写历史迁移或已有记录；SQL 的逐列顺序差异不构成重建其他表的理由。

真实副本前向、重跑、回滚、再次前向均通过：32 表全部原始行、NULL、关联与全表自增序号完全一致；最终字段、默认值、CHECK、索引、触发器与外键对齐新库 schema。仅在临时副本测试新增 AI 记录，时间默认值生效。隔离原生 D1 验证中途错误会整批回滚，不留下替换表。生产 PRAGMA integrity_check 返回 SQLITE_AUTH，此项仅本地完整副本通过；生产外键检查通过。详细前置与回滚方案先写入 batches.md 后才编写迁移。

生产 v1.37＋v1.38 已通过同一个 D1 文件导入原子请求完成（16 条语句），变更前后两张 AI 表全部记录及自增序号摘要一致：9640ce11d3f925d96808fdd28864be7d36bcefbf80ba1a626671ab2b14bbc242。升级前恢复点 000001c5-00000088-00005135-5b91af061bfbcaa9598dd1f6e0bb978f，完成点 000001c5-0000008e-00005135-eba7c17876ffbc277a5140cdc37868d0。远程 verify-d1 通过：32 表、144 网站／域名、7 凭据、12 提示词、7 分类，外键零违例；79 个业务 schema 对象名称、所有索引／触发器与新建 AI 表定义对齐，Cloudflare 内部 _cf_KV 不计业务结构。其余表的字段顺序不同已在真实副本按结构验证。

新增三个回归后总计 398 项 Node、网站／插件构建、lint、Functions／Worker 类型与维护引用检查通过；三组本地构建页面验收通过。监控 Worker 已发布 85c01479-0137-4e05-88c6-e3dc13366ed9，DB 绑定与每分钟 Cron 保持；旧版本 024c8a91-ecab-4cc2-9aeb-96f4100a3f98 可回滚。Pages 发布与线上验证继续跟进。

完整升级发布结果：应用修正提交 46f674c；Cloudflare Pages 生产部署 b1911707-eea0-4980-b4bf-225ee90d1aa3，部署状态 success，主站 HTML 及两份 JS／CSS 入口资源与本地已测试构建逐字节一致。八个线上路由探测通过（七个受保护接口 JSON 401、未知路由 JSON 404）。通过用户已有登录页面刷新核对网站总表、144／144 网站管理、监控数据与上海时间巡检记录，未执行新增、保存、删除或复制真实 Token。Worker 85c01479-0137-4e05-88c6-e3dc13366ed9 发布后，21:23:33 UTC 的巡检完成且 last_error 为 NULL。

升级前可回滚 Pages 为 ab6f4624-c407-4917-9006-332acb51cee4（93fa059），Worker 为 024c8a91-ecab-4cc2-9aeb-96f4100a3f98。生产没有重跑初始化 schema 或旧 ADD COLUMN，也没有恢复整个数据库覆盖并发监控写入。本次仅创建必要的一份完整 SQL 备份；旧私有备份不清除、不复制。插件仍为当前 0.4.21，只有原加载目录 dist-extension 4；数据契约升级不增加插件权限，不发布 ZIP。

最终六组现有 MV3 回归本次全部通过（含 49 个上下文场景、未知版本保留、Markdown 导出、权限及本机草稿）；构建路径仍唯一，manifest 0.4.21 与权限集合未变。与三组本地网站页面、398 Node 及真实 SQL 演练一起构成本次验证，不用旧批次结果代替。最终记录提交只更新文档／台账，运行代码与 46f674c 相同。
