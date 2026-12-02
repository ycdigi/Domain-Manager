# 插件草稿本地迁移（批次 6a）

用户确认 0.4.20、扩展 ID akoehjailgjfnmomnkmgbilahlbphkid、加载目录 dist-extension 4。仅按此 ID 只读核对 Chrome 安装元数据：Default、Profile 1、2、6、9、13 均配置该目录且存在扩展存储目录；这不证明六个 Profile 当前都在使用。未读取草稿、未打开 LevelDB 或修改实际 Profile，也未退出旧读取分支。[待补充:各 Profile 使用情况及一致性完整导出副本]。工具只在导出的 JSON 副本上运行，不写 Chrome storage、不调用网站或 D1。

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

回滚：离线副本转换不改变输入；使用原输入恢复受控测试环境。真实 Profile 回写须先关闭使用中的插件页面并固定版本，使用相应完整备份与配套版本恢复；不能用业务 JSON 备份代替 Chrome 本机数据。待 6b 用户逐项确认后才另行移走旧转换分支。
