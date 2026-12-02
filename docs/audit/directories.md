# 当前目录核对

2026-12-03。代码、配置和文档覆盖 Git 起始 472 文件及本轮新增文件；逐项当前路径、分类、历史提交、文件修改时间、SHA-256、完整路径引用及构建／测试用途见 [当前台账](current-inventory.csv)。起始台账仍保持原提交证据。当前台账是生成时快照，其自身不自哈希；静态全文路径引用不覆盖动态加载，不能单独据此删除文件。

| 目录 | 分类与处理 | 依据 |
|---|---|---|
| src、public | 在用，保留 | Vite 网站入口、静态资源、Pages routes；主站构建及本地 Pages+D1 验收 |
| extension | 在用，保留 | 插件构建入口、后台、DOM 读取器、当前工具；六组隔离 MV3 浏览器回归 |
| functions、shared、workers | 在用，保留 | Pages API、共同领域规则、独立监控 Worker；Functions／Worker 类型与 Node 回归 |
| scripts | 在用，保留 | package scripts、迁移预览和发布前校验；识别器复用，新增离线工具和 rollback，未操作远程 |
| tests、tests/fixtures | 在用，保留 | Node 通配调用、具名 Python 验收、旧 schema 升级；未运行的浏览器脚本不声称通过 |
| docs/adr、docs/archive、docs/plans、docs/requirements、docs/specs | 历史文件按台账保留 | 不以过时删除历史决策；适用状态／替代关系已标注，历史断链已修正 |
| docs/audit | 在用，本轮审查与证据 | 当前执行记录、逐项复核、基线与当前台账、Mermaid 图、每批实际结果 |
| remove | 过时／重复文件的归档，在用作回滚证据 | 五个原文件哈希不变，保留原相对路径；活跃源码、测试、脚本和构建配置引用检查 |
| .vscode | 在用，保留 | 跟踪的编辑器项目配置，不要求业务代码 import |
| .github | 不确定，原位保留 | 当前没有跟踪文件，不据空目录推断可删或恢复旧 Workflow |
| dist、dist-extension | 在用作构建输出，原位保留 | Git 忽略；开发构建生成，不等于当前 Chrome 加载路径。本轮构建在隔离副本完成 |
| dist-extension 4 | 在用，原位保留 | 用户明确提供加载来源；manifest 0.4.20，六个 Chrome Profile 安装元数据匹配该路径，未覆盖或移动 |
| dist-extension 2、dist-extension 3 | 不确定，原位保留 | manifest 分别为 0.2.0／0.2.1；不能由较旧版本推断其他使用／恢复用途已退出 |
| backups、.wrangler | 不确定，原位保留 | 受忽略的本机数据与运行状态；用户确认暂无可授权演练的完整 SQL 导出，未读取备份数据或执行迁移 |
| node_modules | 在用，原位保留 | 现有依赖供构建／检查使用；未安装或升级依赖 |
| .hallmark | 不确定，原位保留 | 被 Git 忽略；与本轮业务兼容收口没有明确引用或退出证据 |

根目录归档：DASHBOARD-VERIFICATION.md、vite.config.js、vite.config.d.ts、tsconfig.tsbuildinfo、tsconfig.node.tsbuildinfo；逐项原／新位置及引用修正见 [moves.json](moves.json)。schema、38 个历史迁移、现行 vite.config.ts、根级规范及回归入口保留，另新增 v1.37 正向 SQL。没有直接删除目录或未知文件。

扩展安装核对只依据用户给出的 ID akoehjailgjfnmomnkmgbilahlbphkid 定位 Preferences／Secure Preferences 中的对应条目，未输出其他扩展或浏览器个人数据。Default、Profile 1、2、6、9、13 均配置 dist-extension 4，且各有 Local Extension Settings 目录；不说明它们全部当前启用。没有读取草稿、直接拷贝活跃 LevelDB、关闭浏览器或修改 Profile。[待补充:各 Profile 当前使用情况及一致性受保护导出副本]。因此 6b／9b 的退出仍未验证。
