# 插件草稿本地迁移（批次 6a）

> 历史资料，保留原适用时期的行为与验收；现行规范见 [项目入口](../../../README.md)，本次状态见 [执行记录](../../../docs/audit/execution.md)。文中的旧路径、命令和通过记录不代表当前入口或本轮验证。

当前插件 0.4.21 仅支持各工具当前格式，不再隐式迁移。用户确认原加载目录 dist-extension 4，并经 Chrome 版本页核实 Profile 1。已从可信扩展页取得两次一致的草稿投影，原文件 SHA-256 b824f27bf95aaf31c69e1f0df809c6eb062fce602a70f2cd0d424f215359e708，存放于受忽略的 backups/plugin-profile-migration/Profile-1-2026-12-03，目录 0700、文件 0600；不含会话 Token。其他 Profile 未进行数据回写。按 [ADR 0021](../../../docs/adr/0021-current-version-only.md)，这不再是源码退出的前置条件。工具只转换导出副本，不写 Chrome storage、不调用网站或 D1。

输入为受控导出的 chrome.storage.local 完整对象，至少包含 draftOwner、connection.origin，以及需迁移的 draft/toolDrafts；GSC 还需要同源 sites.items。连接会话及草稿可能敏感，输入／输出只保存在受保护的本机目录，不提交 Git。正式导出／回写前须确认 Profile 和身份并备份；本轮未执行。不要从浏览器正在使用的 LevelDB 文件直接拷贝后修改。

```sh
# 仅预览，不产生输出文件；日志只有工具类别、状态、原因和输入摘要
node scripts/migrate-extension-drafts.mjs --input /protected/export.json
# 新建权限 0600 的副本，拒绝覆盖任何既有路径
node scripts/migrate-extension-drafts.mjs --input /protected/export.json --output /protected/migrated.json
```

GSC 复用网站唯一匹配规则，分别根据资源确定归属；缓存来源不符、重复域名、已存在目标冲突或资源不明则整份 GSC 草稿保持原样。快捷表单和其他字段保留。收入／续费只在不存在全局记录时新增 version 2，原逐站键不删除；同一目标多个来源全部进入 legacy，不取第一个。维护按原用途包入 active；网址绑定复用当前校验及默认 Site 规则，容量冲突保留原记录。提示词和 Markdown 的 version 1 原样保留。未知／未来版本不转换。

已存在的 version 2 全局记录不会自动合入逐站旧键；这些旧键仍原位保留，并在每次预览中继续列为 pending，必须在真实核对中逐项裁定。不能把重复运行没有新增变化解释为全部冲突已解决。预览和转换报告不输出正文、地址、用户名、Token 或路径。

验收包括合成数据迁移前后完整性、冲突保留、重跑结果一致、CLI 原输入不变／新输出 0600，以及把迁移结果加载到真实构建插件，在收入、续费、维护界面读取字段；没有自动提交业务请求。实际 Profile 数据仍标记为未验证。

回滚：离线副本转换不改变输入；使用原输入恢复受控测试环境。真实 Profile 回写须先关闭使用中的插件页面并固定版本，使用相应完整备份与配套版本恢复；不能用业务 JSON 备份代替 Chrome 本机数据。6b 已按最新版决定退出运行时旧转换；未知或冲突副本继续保留。


实际 Profile 1 副本：根 version 2、Ahrefs／Markdown／Site 当前 v1、context 当前无版本；旧 renewal 为单份空输入及活动选择。离线新副本仅新增 renewal:global，保留活动选择、raw、expiry_date、嵌套 domains 与全部原键／值。相邻旧键不表示新版本会读取它们。遇到未处理 legacy／unassignedGsc 时当前运行拒绝恢复，不静默覆盖，须在副本明确裁定。
