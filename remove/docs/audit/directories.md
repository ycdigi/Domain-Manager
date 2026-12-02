# 当前目录核对

> 历史资料，保留原适用时期的行为与验收；现行规范见 [项目入口](../../../README.md)，本次状态见 [执行记录](../../../docs/audit/execution.md)。文中的旧路径、命令和通过记录不代表当前入口或本轮验证。

2026-12-03。代码、配置和文档覆盖 Git 起始 472 文件及本轮新增文件；逐项当前路径、分类、历史提交、文件修改时间、SHA-256、完整路径引用及构建／测试用途见 [当前台账](../../../docs/audit/current-inventory.csv)。起始台账仍保持原提交证据。当前台账是生成时快照，其自身不自哈希；静态全文路径引用不覆盖动态加载，不能单独据此删除文件。

| 目录 | 分类与处理 | 依据 |
|---|---|---|
| src、public | 在用，保留 | Vite 网站入口、静态资源、Pages routes；主站构建及本地 Pages+D1 验收 |
| extension | 在用，保留 | 插件构建入口、后台、DOM 读取器、当前工具；六组隔离 MV3 浏览器回归 |
| functions、shared、workers | 在用，保留 | Pages API、共同领域规则、独立监控 Worker；Functions／Worker 类型与 Node 回归 |
| scripts | 在用，保留 | package scripts、迁移预览和发布前校验；识别器复用，新增离线工具和 rollback，未操作远程 |
| tests、tests/fixtures | 在用，保留 | Node 通配调用、具名 Python 验收、旧 schema 升级；未运行的浏览器脚本不声称通过 |
| docs/adr、docs/archive、docs/plans、docs/requirements、docs/specs | 历史文件按台账保留 | 不以过时删除历史决策；适用状态／替代关系已标注，历史断链已修正 |
| docs/audit | 在用，本轮审查与证据 | 当前执行记录、逐项复核、基线与当前台账、Mermaid 图、每批实际结果 |
| remove | 过时／重复文件的归档，在用作回滚证据 | 六个跟踪文件哈希不变；旧构建另有逐文件哈希，保留原相对路径；活跃源码、测试、脚本和构建配置引用检查 |
| .vscode | 在用，保留 | 跟踪的编辑器项目配置，不要求业务代码 import |
| .github | 不确定，原位保留 | 当前没有跟踪文件，不据空目录推断可删或恢复旧 Workflow |
| dist、dist-extension | 在用，已生成当前构建 | 原输出移至 remove 原相对路径后重建；网站构建与 0.4.21 插件通过 |
| dist-extension 4 | 在用，已更新至 0.4.21 | 原 0.4.20 全目录移至 remove/dist-extension 4；新输出与 dist-extension 逐文件一致；Chrome 重新加载显示 0.4.21 及同一加载来源 |
| dist-extension 2、dist-extension 3、旧 ZIP | 过时，移至 remove 原相对路径 | 用户要求完整最新版后，0.2.0／0.2.1 与旧打包退出当前目录；逐文件哈希一致，保留恢复，新 ZIP 为 0.4.21 |
| backups、.wrangler | 不确定，原位保留 | 受忽略的本机数据与运行状态；用户确认暂无可授权演练的完整 SQL 导出，未读取既有备份正文或执行数据库迁移；本轮新增受保护 Profile 1 草稿投影 |
| node_modules | 在用，原位保留 | 现有依赖供构建／检查使用；未安装或升级依赖 |
| .hallmark | 不确定，原位保留 | 被 Git 忽略；与本轮业务兼容收口没有明确引用或退出证据 |

根目录归档：DASHBOARD-VERIFICATION.md、vite.config.js、vite.config.d.ts、tsconfig.tsbuildinfo、tsconfig.node.tsbuildinfo；逐项原／新位置及引用修正见 [moves.json](../../../docs/audit/moves.json)。schema、38 个历史迁移、现行 vite.config.ts、根级规范及回归入口保留，另新增 v1.37 正向 SQL。另将退役自动迁移接口移至 remove/functions/api/resources/credentials/migrate/index.ts。没有直接删除目录或未知文件。

扩展安装核对按用户给定 ID 定位，后续通过 Chrome 版本页确认当前 Profile 1。从扩展可信页读取限定草稿投影，不读取会话 Token、不直接拷贝活跃 LevelDB。实际 Chrome 已重新加载 0.4.21，同一加载来源，Service Worker 列出且无“无效”标记；实际侧栏当前网站和 GSC 预览恢复。其他 Profile 未进行数据回写，不再作为旧代码退出条件。

本机旧构建归档见 [local-build-archives.json](evidence/local-build-archives.json)，6 个输出位置合计 87 个文件逐项哈希前后相同，生成物受 Git 忽略。当前构建及真实 Chrome 观察见 [local-current-build.json](evidence/local-current-build.json)。跟踪文件移动总数仍为六，不与本机生成物计数混用。

最终维护提示修正后，首份网站预览的 42 文件另保留于 remove/build-revisions/0.4.21-first/dist；哈希及最终构建文件见 local-current-build.json。原始旧输出 87 文件的台账不变。最终插件构建已在此前确认的 Chrome 窗口再次重新加载；另一个未安装此扩展的 Profile 未安装或修改。
