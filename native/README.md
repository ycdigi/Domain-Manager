# 同机共享缓存服务

此目录维护 Chrome 原生消息服务。插件与网站的已确认业务数据共用一个 SQLite 文件，Chrome 用户配置、Google 账号不参与缓存分区；分区为服务端认证确认的工作区地址及用户。未提交草稿、浏览器窗口状态和登录凭据仍留各自配置，不写入共享数据库。

Python 3 标准库实现，无第三方依赖，无 TCP 监听端口。Chrome 按需启动进程；多个进程以操作系统文件锁协调同一个 SQLite 文件。同路径读取通过最多 64 个锁分片合并，不同路径可并发；全局共享栅栏保护读取，保存使用独占栅栏并先失效缓存。缓存未命中合并，写入前失效；失败的写入不重放。网站通过同源内容脚本转发自己已有的会话，不取得插件的令牌。

## 启用顺序

1. 按项目发布流程先应用 `scripts/migrations/schema-migration-v1.44.0.sql`，发布 Pages 与 monitor worker。此安装脚本不操作 D1 或部署。
2. `npm run build:extension`，在每个 Chrome 配置重新加载 `dist-extension 4/`，接受新增的原生消息权限。
3. 从 `chrome://extensions` 取得本插件 ID，运行 `npm run cache:install -- --extension-id <ID>`。若配置的 ID 不同，重复 `--extension-id`。注册表保留此前已授权 ID。源码位置应保持不变。
4. 重新打开网页。默认工作区是 `https://domain-manager-4j0.pages.dev`；自定义地址需安装时传 `--origin https://your-host`，并在插件登录授权该地址，注册该工作区的内容脚本。

当前安装器支持 macOS，同一系统用户下共享 `~/Library/Application Support/Domain Manager/cache.sqlite3`。不存在跨操作系统用户共享。Chrome 原生消息注册位于用户级 `NativeMessagingHosts`，不修改 Chrome Profile 或现有插件存储。

## 保留与失败行为

业务 GET 默认缓存 5 分钟，监控总览 1 分钟；显式刷新绕过缓存。仅明确允许的业务路径缓存，财务、凭据、备份、导出、未知路径保持新鲜读取。会话校验接口不访问 D1，验证结果最多留 5 分钟，数据库只存令牌哈希。共享缓存只保留 24 小时内访问形成的响应，正文总量上限 64 MiB；SQLite 可复用已释放页，不复制历史数据库。

未安装本机服务时继续使用原来的浏览器缓存。服务已接收请求后遇到错误，明确报错，绝不自动重试写操作。Native Messaging 响应分块，单块低于 Chrome 1 MiB 上限；请求及远端正文上限 16 MiB。备份文件下载保持原通道。

## 验证

`python3 tests/local-cache-service.test.py` 覆盖共享、并发、会话隔离、强制刷新、写入失效、敏感路径和过期。`node --test tests/local-cache.test.mjs tests/collection-retention.test.mjs` 覆盖浏览器桥接及云端清退。测试使用临时数据库，不读取用户缓存。

通知服务 v2：经过工作区身份验证后，用 SQLite 原子领取事件 ID，同机不同 Chrome 配置共用去重记录，最多保留 180 天。不得将领取操作暴露给网页桥接。macOS 换机安装使用 install-macos.command + local_cache.py，需要 Python 3，不要求 Node 或源码目录；脚本不会删除原缓存。Windows／Linux 安装器尚未提供。

v3 增加 business_replica.py。按工作区独立保存业务 SQLite，临时下载在同库 staging，版本和关联检查通过后事务切换。接口缓存和完整副本互不覆盖；完整副本不按 64 MiB／一天淘汰。安装器必须同时复制两个 Python 文件。已验证会话可以离线读取，退出会话在本机撤销，不清除其他 Chrome 配置的数据。
