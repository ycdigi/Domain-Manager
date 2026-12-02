# v1.37.0 索引迁移与回滚方案

> 历史资料，保留原适用时期的行为与验收；现行规范见 [项目入口](../../../README.md)，本次状态见 [执行记录](../../../docs/audit/execution.md)。文中的旧路径、命令和通过记录不代表当前入口或本轮验证。

仅基于本地 schema、v1.24 fixture 和 v1.25—v1.36 迁移；没有生产数据、数据库身份或版本证据。此方案先于 SQL 修改记录。本轮不执行远程数据库命令。

前置：待处理队列已在批次 5 使用 status='failure'，本地／目标库已完成适用的 v1.36 前置升级。核对 idx_monitor_attention 原定义，记录所有业务表行数、PRAGMA foreign_key_check 与 integrity_check；保存完整受保护 SQL 和配套应用版本。不是清理旧监控数据的迁移。

前向：新增根目录 schema-migration-v1.37.0.sql，在一个事务中 DROP 旧 attention 索引，重建 ON website_monitors(status,website_id) WHERE status='failure'；同步新库 schema。旧 v1.36 文件保持历史定义。可重跑。若旧库仍缺字段或约束，不用本迁移代替其先前版本升级。

回滚：scripts/rollback/schema-v1.37.0.sql 在一个事务中重建原 WHERE status IN ('failure','review','incomplete') 索引；与原应用版本配套。索引不改业务数据，逐表行数必须一致；失败则从迁移前完整 SQL 恢复到隔离新库，确认后再决定后续操作。不能仅从 JSON 备份恢复全部凭据／运行状态。

验收：升级链与新库比较表字段、外键、索引完整 SQL（保留谓词／表达式）、触发器完整 SQL；对两库执行同一组 CHECK、唯一性、主域名保护、监控初始化和域名变更重置行为；校验 failure 查询可使用部分索引。新库与升级库都拒绝 retired review/incomplete 状态。验证正向、重复执行、逆向及再次正向后所有行不变、外键为空、integrity=ok。所有测试仅用合成数据和本地 SQLite／Pages+D1。

SQL 文件沿用现有增量迁移风格，不内嵌事务控制语句；本地测试调用方包裹 BEGIN IMMEDIATE/COMMIT。未来若单独授权经 Wrangler 执行，须确认目标版本及采用受支持的单一原子执行方式。此处未新增或运行远程 npm 迁移命令。
