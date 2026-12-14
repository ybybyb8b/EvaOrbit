# EvaOrbit 加密备份与恢复

当前业务文档 **v26**（`202612140001_backup_snapshot`）；包含文件的业务 ZIP 为 **v2**（兼容 v1），统一容器为 **v1**，最外层使用标准 **age v1** 加密，扩展名 `.eobak`。不要把独立的旧业务 ZIP、Tracker JSON、Parlor JSON 当成加密文件。

**当前仍不是全部目标均已完成的恢复系统。** 已实现 Web 加密生成/验证、独立 SQLite 恢复、隔离 Supabase 恢复工具、手机资料汇总、空 Tracker 副本恢复、Parlor 原有恢复的预览与安全修复。Native Health/偏好自动激活、EventKit 换机匹配界面、Tracker 恢复队列核对/解除暂停、正式原环境协调替换和崩溃自动回退仍未完成。下面明确区分“字节保存在包内”和“恢复到应用后已经可用”。

## 使用流程

### Web 创建

1. 部署包含本次修改的 Web/API 前，先在经过授权的目标环境应用 `supabase/migrations/202612140001_backup_snapshot.sql`。本轮没有应用生产迁移或部署。
2. 设置 → 账户与备份，输入至少 12 个字符的密码并确认。建议使用密码管理器生成的长随机密码或多个随机词。
3. 若要包含手机独有资料，先按下一节生成临时手机汇总，在“纳入手机导出资料”中选择。也接受旧 `eo-trackers-export-v2` 和 `parlor-native-backup` 临时文件。
4. 选择“创建加密备份”，等待生成及完整性校验，再点击“保存备份文件”。页面显示的是**最近生成并校验时间**，不是已经保存、分享或上传的证明。
5. 用百度网盘自己的网页或 App 手动上传最终 `.eobak`。EvaOrbit 不登录网盘、不接入 API、不自动上传。最终只需长期保管一个 `.eobak` 文件。
6. 下载网盘中的文件，在“验证与恢复预览”重新选择并输入密码。必须看到完整性校验通过，并检查缺失项目和恢复限制。确认后可删除各临时明文导出；不要在未保存并验证最终文件前删除。

密码只在客户端/本地命令进程内使用，不上传服务器、不写入日志、备份或默认存储。忘记密码无法恢复。请把密码单独保存在可靠的密码管理器或另一处安全位置，不能只把密码保存在加密文件内部。

### iPhone 纳入资料

需要重新构建并覆盖安装新版 Native Host；保持既有签名/安装链，不卸载旧 App。设置 → 账户与备份 → **导出手机资料汇总**，系统分享完成后得到一个**临时未加密 JSON**。它包含：

- Tracker legacy、replica、records、outbox、原 mutation/wire/版本/冲突信息、可用图标和 missingImages。
- Parlor 人格、会话、私聊/群聊/讨论消息、记忆及版本/来源、上下文与快照、非秘密服务商/模型配置、记忆处理任务/提案、Echo 可迁移收据。
- Health 本机十张白名单表（包括所有 outbox、删除操作），以及 readSyncMetrics。
- 当前 WebView 已保存的外观/配色/字体、Tracker 排序、个人组件、Parlor 气泡/头像位置/分段、IndexedDB 中**实际保留的图片字节**，以及两项原生外观 UserDefaults。

把这个临时汇总传给 Web 备份入口，合并进最终 `.eobak`。不会要求长期分别保存三个独立备份。仅从另一台电脑创建包不会自动读取 iPhone；缺少手机部分会明确列出。当前本地 business.request 有单次正文/响应限制，因此未将大云包硬塞进该通道。

Health 本机库是**设备范围**，不是按 EvaOrbit 账户分区；汇总仅由当前登录用户主动导出，`sourceScope=device` 会保留这个事实，不能把它描述成已经证明归属某个云账户的历史。不会导出 HealthKit anchors、授权凭据或设备身份。此新增 Swift 路径尚未经 macOS 编译、XCTest 和真机验收。

### 桌面独立验证与汇总

安装锁文件依赖：`npm ci`，Node.js ≥24。命令不自动读取 `.env.local`；密码在终端隐藏输入，不能放在命令参数或环境变量里。非交互测试可用 stdin，真实使用不建议把口令写进脚本/命令历史。

```sh
node scripts/backup-tool.mjs verify backup.eobak
node scripts/backup-tool.mjs create business.zip final.eobak phone-bundle.json
```

`create` 要求带源账户身份的当前业务 ZIP；拒绝覆盖输出文件。age 加密完成后再次解密、验证外层、业务 ZIP、原图绑定及原生部分，才把临时输出改名为最终文件。旧 ZIP/业务 JSON 仍可由旧本地恢复工具读取，但不能凭空补回旧包未包含的图片或模块。

## 数据覆盖

机器清单：[backup-policy.ts](../src/lib/backup-policy.ts)、[backup-native-policy.ts](../src/lib/backup-native-policy.ts)、[backup-native.ts](../src/lib/backup-native.ts)。业务表顺序仍由 [data-backup.ts](../src/lib/data-backup.ts) 定义。A=可迁移业务；B=需重新授权/关联；C=可重建缓存；D=认证秘密/设备身份排除；E=当前恢复支持仍有缺口。

| 来源 | 分类、范围和实际恢复行为 |
| --- | --- |
| 云端主业务表 | A。偏好、Memory/Graph/候选/来源、Chat、Inbox、Eva jobs/calls、Food/Drink/食物库/统计、Tracker、Cats/养护/猫粮、Tasks/Reminders/规则/历史、订阅/付款/价格历史、Software、Days/分类/重复/原图、Health/Training/计划/库、Weight/经期/用药、Media/观看、Chronicle/Journal、Memo、Projects、Relations、Insights 报告/不可变版本/运行/删除状态。全字段保存，ID/关联/日期显式时间/软删除/排序/审计字段保留；旧 Provider 外键按既有约定置 null。 |
| calendar_events | A。EO 自有事件；SQLite 和隔离云恢复。不是整个 Apple Calendar 数据库。 |
| eventkit_links / logical_links / preferences | B。完整保存原逻辑关联、来源选择、路由/方向、删除/去重状态；恢复时只隔离保存，不激活旧 installation/system IDs，不自动写入或删除 Apple 对象。来源重新匹配界面仍未完成。 |
| healthkit_daily_energy / read_samples / weight_merged_samples / workout_tombstones | A/B。已进入 EO 的能量、睡眠、心率、静息心率、HRV、Workout、合并关系和删除标记保留；体重/经期业务记录另在主表中。隔离云可导入原业务表；本地 SQLite 暂存在 `eo_backup_pending`，尚无完整健康历史适配器。 |
| hermes_conversations / messages / reads | A。保留会话、消息、已读标记；活跃消息恢复为 interrupted。原连接 token/instance 不迁移。SQLite 暂存 pending，云工具导入业务表。 |
| Supabase Storage | A。三个当前业务桶 avatars / tracker-icons / media-covers 内，当前账户的所有对象；包括 Tracker 图标、猫头像、人物照片、Media 封面、订阅/软件图标、用户/助手头像、未绑定历史文件。原字节、SHA-256、MIME、大小、原始桶和路径；当前记录绑定单独校验。 |
| Days 内嵌背景图 | A。随原业务字段保留，不以缩略图代替。 |
| Food 外部附件/图片、无法识别的路径 | E。保留业务引用；完整导出明确拒绝，不能显示完整成功。不会访问任意外部 URL。Memo/Chat 当前没有另外的受管附件表；正文中的外链只保留链接。 |
| Native Tracker 两套状态 | A。支持从认证后的统一文件恢复到**空副本**；保留恢复源副本、两套队列和 wire，不生成新 mutation ID，`restoreHold` 阻止自动同步；历史队列合并/解除暂停仍待实现。非空目标拒绝，CAS 冲突拒绝。 |
| Native Health samples / sample_days / daily_aggregates / outbox / body_mass_samples / body_mass_outbox / menstrual_flow_samples / menstrual_flow_outbox / read_samples / read_outbox | E。已实现白名单导出、验证、随包隔离还原为 JSON；尚未实现向新 iPhone HealthLocalStore 的安全激活与核对。不能声称本机健康已经恢复可用。 |
| Native Parlor | A/B。旧 v1–v4 校验/账户/引用规则和安全副本保留；恢复前有只读 Native 预览，供应商停用后需要重新连接。可从桌面隔离恢复目录提取 parlor.json，再经 Parlor 入口恢复；尚非在 iPhone 内一键完成整包恢复。 |
| Echo contextJSON、绑定/权限 | C/D。contextJSON 是可过期、可撤权的外部读取缓存，现有删除/到期契约和测试要求不恢复它；保留收据/用户分享内容，恢复关闭读写权限和旧绑定。非用户自己创作的长期聊天内容。 |
| Web localStorage / Native UserDefaults | A/B/E。只读取显式偏好白名单及当前账户键；原生白名单仅 `evaorbit.nativeAppearanceMode` / `evaorbit.launchPalettes.v1`，Health metadata 仅 readSyncMetrics。资料进入包内，自动应用这些偏好的恢复入口仍待完成。 |
| IndexedDB | eo-tracker-local-v1 中账号所属的两套状态 A，session D、各 read-only/business cache C；eo-home-v1 C；eo-hermes-appearance 中三个账户图片 A，实际保存的字节已经是上传流程处理后的图，源照片不曾保留，不能称为原始相册照片。 |
| 未保存表单、会话草稿 | E。组件内存表单不在备份中；请先保存。配色 sessionStorage 草稿也不导出，已应用配色进入白名单。普通视图 sessionStorage、天气/GPS 结果、最近访问/缓存失效标记 C。 |
| 凭据/认证 | D。Supabase Auth/session/cookies、Keychain、API key/ciphertext、SIWC 登录状态、Bark/Push/native/agent/Hermes 连接凭据全部排除；不打包完整数据库、WebView 存储或 UserDefaults。 |
| sync/import/schema receipts | C。设备上传收据、游标、Tracker heads、导入 ledger、迁移执行表不作为可重放业务恢复；业务删除标记/样本修订仍保留。 |
| Lucius | 按已批准的退役契约处理；不重新纳入当前业务包。历史资料依赖原已验证的退役归档，见 LUCIUS_RETIREMENT.md。 |

覆盖测试同时对照 Supabase migrations、SQLite DDL、Native 三类库的建表语句、Storage 桶政策。新增未分类项会失败。云端 snapshot 还会检查当前 public 表/当前用户未知桶，发现未分类资源直接拒绝完整导出；没有读取真实生产数据来推断覆盖。

## 一致性、格式和限制

原逐表 offset 分页已替换为账户绑定的 `eo_backup_snapshot()` SQL STABLE 函数，一次 MVCC 快照读取白名单表，避开 PostgREST 1000 行分页和无 id/复合主键排序问题；同时记录实际列和主键清单。security definer 使用固定 search_path，每张表显式 `user_id=auth.uid()`，仅 authenticated 可执行，匿名/空身份拒绝，无任意表名或用户参数。

原图下载完成后，再读取同样的业务/Storage 元数据快照并比对指纹及账户身份。变化时不输出最终 manifest/ZIP footer，客户端拒绝记录为生成成功。这是**检测后拒绝**，不是长时间锁住数据库。Storage updated_at/metadata 必须反映正常 API 写入；不防管理员绕过元数据手工更改底层对象。原图有独立字节哈希。更新频繁的账户需要停止编辑后重试。

统一文件内部是 ZIP（business.zip、可选 tracker/parlor/health-local/preferences JSON、manifest.json）；包内名称/清单/业务内容全部被外层 age 保护。清单记录格式版本、时间、账户、子文件大小/哈希、业务 schema/记录数、缺失/排除、恢复顺序和已知限制。业务 ZIP v2 额外记录未绑定受管文件；相同内容按哈希去重。二进制条目使用有明确流终止的 DEFLATE，避免嵌套 ZIP 的 STORE 不定长边界歧义。

加密使用固定版本 `age-encryption` 的标准实现：scrypt log N=18、每次随机盐/文件密钥、STREAM 分块 ChaCha20-Poly1305 认证加密；SHA-256 另外核对文件和绑定。不是自己设计密码协议，也不宣称新增代码已经获得独立安全审计。标准说明：[age](https://github.com/FiloSottile/age)、[TypeScript 实现](https://github.com/FiloSottile/typage)。

浏览器 fetch/加密/写入在 OPFS 中分块进行，不再 `response.blob()` 缓冲整个包；保存按钮使用磁盘 File 对象。失败/取消清理本轮暂存；系统杀进程可能遗留浏览器私有暂存，尚无自动清理/续传管理界面。显式验证也在一次性目录中解密，全部认证和校验通过前不会写业务数据。OPFS 不可用、配额/磁盘不足会失败，不降级成无限内存下载。

安全上限：业务 JSON 128 MiB、manifest 16 MiB、原生单部分 256 MiB、当前受管图片 4 MiB（沿用上传边界）、其他受管文件 32 MiB、展开总量 2 GiB、20,000 个内部业务条目。JSON/Native 文档解析仍在单部分内存上限内，并非每条记录全流式。Web 函数仍有 300 秒上限；**没有完成服务端持久备份任务、Range/断点续传、超大表分片和大规模压力测试**。中断需重新创建。不能宣称已解决任意规模或网络中断续传。

## 恢复到全新本地环境

```sh
node scripts/backup-tool.mjs verify downloaded.eobak
node scripts/backup-tool.mjs restore downloaded.eobak NEW_DIRECTORY
```

目标目录必须不存在。工具先完整解密/验证到独立暂存，再初始化独立 SQLite 和每一类资源目录；调用实际本地恢复链，核对 schema/外键/图片哈希与绑定，最后将完整环境目录原子改名发布。输出 database.sqlite、assets、restore-report.json、environment.example 及包内原生部分。按 environment.example 在**停止应用后**配置新环境，原环境留在原处，回退只需切回原配置。报告中标明 pending 模块，不把这些数据冒充已接入 SQLite 业务适配器。

SQLite：EO 日历可读写；云健康/Hermes 和 Apple 关联还保存在 eo_backup_pending 中。未知业务字段明确报错并回滚，不能为兼容静默裁剪。不同版本数据库可能需要升级或使用同 schema 的隔离 Supabase 恢复。

旧命令 `npm run data:restore -- file.zip|file.json` 不再默认清空非空目标；明确替换须加 `--replace`，且图片目录必须显式配置隔离路径。替换前创建 SQLite online backup 并 integrity_check，保留数据库/图片安全副本及 recovery.json；事务或文件写入异常会回滚。旧版本缺失的资源不再默认清空现有对应表。建议只用全新目录工具，旧命令的断电/强杀跨数据库与文件自动回退仍未实现；发生此类中断须停止应用，按安全副本人工还原，不要直接继续使用不确定的环境。

## 恢复到新 Supabase/Storage

本轮严禁生产恢复，工具也没有生产替换模式。

1. 新建**隔离** Supabase 项目，应用业务迁移，创建目标 Auth 用户及三个业务桶，不启用 Cron、AI worker、Apple/第三方写入或通知凭据。
2. 人工审阅并运行 `scripts/prepare-isolated-restore.sql`，给空目标写入新的 target UUID、目标 Storage origin 和停用集成声明。不要在生产建立该 marker。
3. 在操作者终端仅配置 `EVAORBIT_RESTORE_DATABASE_URL`、`EVAORBIT_RESTORE_STORAGE_ORIGIN`、`EVAORBIT_RESTORE_SERVICE_KEY`，不要复用生产 `.env`。脚本不会默认加载它。连接使用 TLS 验证（loopback 除外）。
4. 先只读预览，再明确 `--apply`：

```sh
node scripts/restore-backup-cloud.mjs downloaded.eobak TARGET_UUID TARGET_ACCOUNT_UUID
node scripts/restore-backup-cloud.mjs downloaded.eobak TARGET_UUID TARGET_ACCOUNT_UUID --preview-target
node scripts/restore-backup-cloud.mjs downloaded.eobak TARGET_UUID TARGET_ACCOUNT_UUID --apply
```

无参数预览只检查文件；`--preview-target` 用独立配置只读核对目标 marker、Auth 用户及各表数量，显示非空冲突，不写入当前资料。跨账户必须额外 `--remap-account`，不会默认改归属。实际写入前再次核验数据库与Supabase API共用 marker、源账户、Auth 用户和所有目标业务表为空；权限不足会拒绝。使用事务、恢复锁、原 ID/外键、identity 序列修复和 schema 列校验；Storage upsert=false，上传后逐字节回读。普通失败回滚数据库并清理已确认由本次创建的对象；不删预存对象。强杀或失去上传确认可能留下隔离项目孤儿对象，需要人工检查/清理后重试，不能宣称跨系统已有崩溃级原子提交。

恢复暂停活动 Eva/Insights/Hermes 操作；EventKit 三表进入 eo_backup_restore_pending，不接入活跃同步。供应商/设备/Push/Bark 凭据不恢复。**integrations_disabled 是操作者对隔离环境的明确声明，不是工具能证明外部 worker 已停止。** 正式对原环境替换、生产发布和实际服务切换没有自动化入口。

## iPhone 恢复

- 新版本地设置可选择最终 `.eobak`、输入密码、完整校验后预览并明确恢复**空 Tracker 副本**；非空目标/其他账户拒绝。恢复后队列保持暂停，legacy 和原恢复文档仍保留；没有自动解除暂停或重放操作。
- Parlor：先在桌面隔离目录得到 parlor.json，再由 Parlor 恢复入口选择；新 Host 先验证并显示时间/会话/消息/人格/记忆数量，明确确认替换后保留原生安全副本。失败的数据库恢复不会提前清除凭据；成功后若凭据清理失败会单独报告，供应商仍停用。旧 Host 不支持新增预览时应升级，不能绕过检查。
- Native Health、偏好/头像图片自动应用，以及跨模块协调切换、统一原生回退界面仍未完成。已导出的 JSON 可保存到独立恢复目录，不能说已经写回新的手机系统库。Apple Health/Calendar 权限须重新申请，绝不承诺重建 Apple 数据库，也不自动向 Apple Health 写入。

## 验证边界

新增测试覆盖真实导出路由的账户/RPC结构、空表/2001 行/无 id/复合主键、实际 Postgres 快照函数/未知表/匿名拒绝、覆盖政策、原图和受管附件（含嵌套 ZIP）、绑定/哈希、错误密码/篡改/截断/异常路径、Tracker 队列保护、隔离云空目标/跨账户/字段拒绝/事务回滚。灾难恢复测试删除源测试数据库、Storage 目录和明文 ZIP 后，从加密文件创建全新环境，核对所有 fixture 表记录/字段/外键，并通过七种真实业务图片服务读回字节。这是**合成 fixture 覆盖范围**，不等同于每张业务表都有复杂数据的完整业务演练。

浏览器测试使用新临时配置和 loopback 合成服务，通过加密创建/磁盘写入/保存/错误密码拒绝/重新选文件验证、402 与1280布局。不能替代 Safari/PWA、iPhone 16 Pro、系统分享、Swift编译或iOSSQLite真机验证。云 SQL 测试使用 PGlite，不代表真实 Supabase Storage/权限/网络故障演练。

可重复命令（禁止加载真实 env/隔离 DB 路径的封装）：

```sh
node scripts/backup-check.mjs test
node scripts/backup-check.mjs build
node scripts/backup-check.mjs lint
npm run typecheck
node --test scripts/backup-disaster.test.mjs scripts/backup-cloud.test.mjs scripts/backup-export-route.test.mjs
```

本轮未查看或输出真实业务资料/私人备份/凭据，没有生产迁移、恢复、上传、部署或 Git提交/推送；隔离检查包装器禁止加载真实 `.env`。真实 Supabase、macOS/XCTest、重新签名安装和 iPhone 验收需独立授权/可用设备，不把静态源码检查当作真机通过。

本轮交付检查：备份专项16项、作业恢复暂停19项、真实导出路由/隔离云只读预览、浏览器加密下载与重选验证、TypeScript及隔离生产构建通过；合成灾难恢复已实际移除源库/原图/明文ZIP，再通过业务服务读取新库和原图。最近全量回归1029项：1013通过、15跳过、1失败（Health视图测试替身缺少trainingSessionsForSummary，非本次备份改动）；备份专项lint通过，全量lint仍有3项工作区其他文件错误。测试服务4396端口已关闭核验。没有执行macOS/Swift测试或真实Supabase Storage演练。
