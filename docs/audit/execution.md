# 实际执行记录

基线 `8ede47f`；本记录跟踪实际批次，不改写 inventory 的历史 SHA-256。当前用户授权本地按批次持续执行，通过后继续。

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

新增 draft-migration.ts 与 CLI，只处理本机导出副本，保留原逐站键、未知格式及冲突；见 [迁移说明](draft-migration.md)。未改正常运行的旧格式读取。复核第 4 批时补发现工作台测试中一个旧名称条件让失败后重试分支未执行，现改为当前名称并保留原断言。新增实际构建插件消费迁移结果的浏览器断言。

验证：通过。383 项 Node、构建、lint、类型、引用和 diff 检查通过；工作台真实插件浏览器测试通过，含离线迁移后恢复字段及无业务写入断言，见 evidence/batch-6a.json 与 evidence/batch-6a-browser.json。

## 批次 6b：待实际安装核验

用户确认 0.4.20、扩展 ID 与 dist-extension 4 加载来源；按该 ID 只读核对 Chrome 安装元数据，Default、Profile 1/2/6/9/13 均配置该目录且存在存储目录。未读取草稿或修改 Profile；仍缺各 Profile 当前使用情况与一致性导出副本，实际迁移与旧分支退出均未验证。dist-extension 4 原位保留。

## 批次 7：GitHub 本地迁移准备

新增本地 SQL 副本预览／迁移工具，复用现有 PAT 判别、GitHub 地址校验和 AES-GCM 加密；唯一映射才补显式地址及账号，冲突保留并报告编号。输入不变，生成新 0600 SQL，临时数据库事务、外键、完整性及全表行数检查；见 [迁移说明](github-migration.md)。合成用例定位并修正无 updated_at 网站字段的错误假设；本机 Python 3.9/SQLite 组合的 set_authorizer(None) 复现不兼容，保留原授权检查即可通过。没有关闭安全检查。

验证：通过。388 项 Node、构建、lint、类型、引用和 diff 检查通过；合成完整 SQL 输入预览、生成、重导入重跑、错误密钥及拒绝覆盖均通过，见 evidence/batch-7.json。实际导出仍未验证。

## 批次 8：待真实副本及冲突裁定

用户明确回复“暂无”本地 SQL 导出；此前 GitHub 资料不是 SQL 副本路径，未打开其中认证 URL。没有真实库迁移验收依据，保留运行时迁移与回退，不声称已退出。

## 批次 9a：插件消息边界

新增可辨别消息联合类型，rpc 调用者接受当前协议；后台从 unknown 读取并先校验信封、窗口／页面、开关、归属及各类参数。原有重复基础校验移到入口，业务校验、API 允许列表、发送者限制、并发存储队列、旧草稿读取均保留。畸形消息回归先复现边界调用再修正；当前 v1 提示词／MD 与 v2 工具可正常往返。

验证：通过。390 项 Node、构建、lint、类型与引用检查通过，六组插件浏览器测试重验全部通过，含 48 个上下文场景，见 evidence/batch-9a.json 与 evidence/batch-9a-browser.json。初次 MV3 CSP 拒绝字符串布局等待的失败保留在 batch-9a-browser-initial.json；改用根元素 scrollWidth 的 Playwright 重试断言，等于视口宽度，未放宽条件或改 CSP。

## 批次 9b：待 6b 退出条件

真实 Profile 未核验，保留 TOOL_DRAFT 旧格式转换，未执行退出。

## 批次 10：索引与结构迁移

先记录 [迁移与回滚方案](migration-v1.37.md)，再新增 v1.37 及 scripts/rollback 反向 SQL，新库 attention 谓词同步为 failure。既有迁移未改写。结构回归比较完整索引／触发器 SQL、自动唯一索引、字段／外键，补充新旧库同组 CHECK、默认凭据唯一性、主域名保护、监控初始化和域名变更重置行为；v1.26 旧状态明确转 unchecked 的断言补齐。正反向与重跑逐表原始行比较，完整性／外键均检查。发布前校验增加谓词检查，使用本地 SQLite 替代 Wrangler 传输验证，未执行远程检查。

验证：通过。393 项 Node、构建、lint、类型、引用和 diff 检查通过；网站管理和网站组合两份构建页面验收在隔离本地 Pages+D1 通过，见 evidence/batch-10.json、batch-10-pages.json。网站组合脚本补齐过时的 12 列断言（现核对 16 列完整顺序），及直接 HTTP 夹具更新绕过前端缓存后的显式刷新。首次错误默认测试 URL 和修正前失败均保留，不冒充通过。

## 批次 11：截至真实数据退出前的复核

已逐项对照 C1—C10、源码、实际构建页面和每批验收；review.md 记录当前状态。新增 directories.md 和 current-inventory.csv，将起始台账、当前路径及新增文件区分；5 个归档 SHA 不变，基线 472 个 Git 对象、最后提交及 31 条外键基数复核通过。现状／目标拓扑与逻辑树同步本地实现；只做 Mermaid 结构核对，渲染布局未验证。引用扫描补上 scripts 与 TS/Vite 配置。

最终代码复核补发现：已有当前全局草稿时，旁边保留的旧逐站草稿未出现在预览待确认报告；增加红灯断言后修正，重跑仍保留明确 pending，不覆盖全局记录。构建页面核对发现的旧列数、重试旧导航条件、CSP 等待和缓存刷新遗漏均已修正并重验。

验证：截至可本地验证范围通过，见 evidence/batch-11-final.json：393 项 Node、网站／插件构建、lint、Functions／Worker 类型、引用与 diff 均通过；先前门槛另保留在 batch-11.json。批次 6b、8、9b 仍依赖真实数据，故完整规划未全部验收，不能标记整个项目兼容退出完成。用户要求提交并推送当前已核验修正，最终推送提交号以回复和 Git 远端核对为准；本轮未执行部署或远程数据库操作。
