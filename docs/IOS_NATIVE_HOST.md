# EvaOrbit iOS Native Host：Windows / WSL 安装与续签 Runbook

## 单条训练心率（源码候选）

本地 Host 在训练详情由用户点击后通过受限的 native.invoke 读取。校验主账户和会话，服务端 GET 只用于从已有训练条目解析 Apple 运动 UUID，不上传心率。系统只请求心率读取，不改变默认同步、后台 observer、数据库和签名。iOS 27 且使用含新 SDK 的构建时原样展示 Apple 区间，旧构建或无区间时只显示可用的心率统计与曲线，不重估区间。旧 IPA／纯网页无入口，真机验收需要单独构建新 IPA，对比同一场 Apple 健身详情。

## 图片备份补齐（下一批源码）

`trackers.exportState` 保持 v1 bridge 和 v2 JSON，新增 `images` / `missingImages`，导出记录、原有待提交队列以及版本匹配的已下载图标；未下载或过期图标明确列出，不冒充完整云端备份。Native 等待系统分享完成，取消不更新最近导出时间；随机临时文件在回调后清理。无新权限、entitlement、framework 或签名链变化。需要后续新版 IPA；新增 XCTest 和 iPhone 分享/取消尚未运行，当前已打包版本不包含这些修改。云端业务 ZIP 的范围与隔离恢复步骤见 [备份与图片恢复](DATA_BACKUP.md)，源码说明见 [维护契约](IOS_NATIVE_MAINTENANCE.md#图片备份补齐下一批源码)。

## 缓存与存储修复候选（2026-12-03）

安全验收仍使用包含 WAL 的 SQLite backup 和 quick_check；同一数据库实例内按账户合并重复备份，校验成功后才轮换 AcceptanceBackups 中自动生成的 UUID.sqlite3 普通文件。保留最新一份及至多一份旧副本，合计目标 256 MiB；最新单份超过预算时仍保留它。其他文件、符号链接、业务数据库、旧 state、新 replica 和两套 outbox 均不清理。升级后首次访问缓存时处理历史累积备份；当前实现须有空间先完成新备份，磁盘完全耗尽时不会先删恢复副本。

既有 trackers.acceptanceStatus 成功响应可选增加 storage（业务数据库含 WAL/SHM 的文件字节、缓存 JSON 字节、自动备份份数和字节），由存储与安全折叠区显示；它不代表整个 App 的总占用，也不包含独立 AI/Health 数据库。Bridge 仍为 v1，无新方法、权限、framework、entitlement 或签名链变更，旧 IPA 缺少统计字段时照常显示原信息。

Relations 快照沿用 v1/账户隔离/8 MiB 总上限，改为通过 Repository 的稳定 ID 游标按 250 条读取完整往来和笔记。余额及最近往来均从同一完整事件集派生，最多 100 人物、10000 个唯一事件、每人物 10000 条笔记；超限、损坏或账户不符保留旧快照。大于 64 KiB 的照片只对离线副本生成至多 256px WebP，原图不变；安装新版 Host 后支持超过旧 500/1000 行边界的缓存。旧 Host 会拒绝超出旧边界的快照，继续保留旧缓存，不显示截断余额。

Days 与 Memory Graph 纳入统一数据与同步清单；Days 下载列表、分类和带版本的照片背景，Graph 复用既有离线接口，全部更新后可离线查看。状态检查只读取设备缓存；Days 无下载时间字段时不虚构时间，缺图或被共享缓存逐出时显示部分下载。

本轮为源码候选：Node 完整回归 918 通过、15 环境条件跳过，Web/本地前端构建、类型检查、本次文件 ESLint 和缓存浏览器回归（402/1280）通过；全仓 ESLint 扫描历史生成的 src/local-trackers/tmp 大文件时内存耗尽，未记为通过。既有 relations-offline-browser 脚本仍断言表单全部只读，与当前在线写模式不符；本轮 scripts/native-cache-browser.mjs 验证当前缓存链路。Swift XCTest、macOS 编译及 iPhone 16 Pro 的实际占用/升级验收未运行。无 SQL migration。需要先发布兼容 Web/API，再按原签名链构建并覆盖安装 IPA；禁止卸载来清缓存。


## 当前打包方式（2026-11-27）

`iOS Native Host` 工作流现仅生成本地 Native Host IPA，自动及手动入口均固定本地模式，不再传 `local_trackers`。仍使用 `com.evaorbit.nativehost.trackerspoc`、`evaorbit-trackers-poc` 和原 ad-hoc → patched xtool 免费 Team 重签 → Windows/WSL 覆盖安装链；保留既有数据库和队列。`run_native_tests` 可选、默认 false，SIWC 实验入口仍限测试分支的手动运行。隔离 Supabase 检查通过后才进入 macOS 打包。以下关于可选 Web Host 或 `local_trackers` 参数的内容仅为历史记录。

SIWC 手机实验包已获用户本批构建授权：在 `codex/parlor-native-test` 手动运行原 iOS workflow，设 `local_trackers=true`、`subscription_poc=true`。保持 Release / iphoneos / ad-hoc 签名和既有 xtool 安装链，只在该包显式编译实验模块并保存默认关闭的 Info.plist 开关；手机启动直接打开测试面板。普通包不受影响；此说明不代表 CI 已成功或真机授权通过。旧段落的 Debug-only 说明是最初源码状态，现以此处为准。

Parlor SIWC 实验仅 Debug 本地 Host 加 `--parlor-subscription-poc` 后出现，普通 Release IPA 不包含模块或入口。未改变既有签名安装链，本轮未打包或运行 CI；Xcode、iOS 回环回调和用户 Plus 授权／推理均未验证。不要用已有 Release IPA 作为本实验已上机的证据。下一步及条件见 [独立 PoC 报告](PARLOR_SUBSCRIPTION_POC.md)。

Project Ideas 发布顺序：先应用 `202611040001_project_item_ideas.sql` 并部署 Web/API，再按本文原链路重建、重签和覆盖安装本地 IPA。原生 Workspace 缓存需接受 `idea` 和独立 `ideaCount`；旧 IPA 对含 Ideas 的新快照会拒绝并保留旧缓存。没有新增 Bridge、权限、framework、entitlement 或签名链变化；本轮不发布、不打包，Swift XCTest／真机尚未执行。

Timeline 关联规则为既有 `settings.configuration` 增加精确 GET/PUT `/api/timeline-association` 白名单。确认发布后，先应用配套迁移与 Web/API，再依照本文原链路重建、重签和覆盖安装本地 IPA；旧 IPA 可在 Web 管理规则，原 Home 快照通道仍可展示服务端关联。无新 Bridge 方法、权限、framework、entitlement 或签名链变化；新增 XCTest 仍待 macOS／真机。详见 [关联规则契约](TIMELINE_ASSOCIATION.md)。

Supabase 隔离验证任务固定使用 `ubuntu-24.04` 和 `supabase/setup-cli@v3.0.1`，CLI 本身仍为 `2.121.0`，消除旧 Action runtime 与浮动系统镜像提醒。打包和签名步骤不变；新配置尚待后续 CI 实跑，无需为此重新生成已有 IPA。

EventKit 自动同步和手动 Sync all 共用分项编排：Calendar／Reminders 的权限、错误与结果分别处理，账户失效或切换才共同中止；本地 Health 待写回和通知校准也独立收集错误。近期发现每轮执行，历史按季度与有限关联批次继续；完成断点只记录已解决项，未解决项以 30 秒至 10 分钟退避重新核对，手动可重试。执行断点版本升级仅重建元数据，不清业务数据或队列。Reminder Import all 改走原子导入，Tasks／Reminders 使用专用 ID 分页读取。新 API／数据库函数须先发布，本地包与恢复索引优化须重建 IPA；Windows 检查不等于原生实测。 日期下界与身份防重规则继续遵循 [Apple 同步范围](APPLE_SYNC_SCOPE.md)。

错误细化覆盖 Native 共用出口与本地 React 请求层：显示实际操作/步骤、HTTP 或安全系统错误码，保留账户、只读、冲突及写入结果不明语义，不自动重放、不清理数据。Health 上传错误保留连接原因，现有重试调度不变。详见 [本地错误诊断](LOCAL_ERROR_DIAGNOSTICS.md)；需新 IPA，Windows 检查不能替代 Swift 编译、XCTest 和真机验收。

本地同步诊断：在线写请求未收到明确结果时，错误追加请求方法、去除查询参数的接口路径及网络错误码（如超时 -1001、离线 -1009），不包含请求内容或凭据；仍不自动重试，需先联网核对实际结果。此项增强诊断，尚未确认手机 Calendar／Reminders 的底层网络失败原因。须新 IPA 验证，Windows 未运行新增 Swift 测试。Tracker 图片缓存为空时在成功同步记录后补下载；资源失败保留已同步记录与全部待提交内容。

Training Log 点击删除无反应的 Host 修复：补齐可信主框架的 JavaScript confirm 原生确认框，用户确认后才发出既有 DELETE；取消、导航或离开页面不继续。Apple Health 导入 Workout 仍由 Apple Health 删除。需重建覆盖安装，未打包/上机前不能宣称此问题已在手机恢复；原 Bridge、权限和签名链保持。

本地加载层仅行星持续环绕，原图形直接完整显示，内容就绪后立即撤下，不等待固定时长或一圈结束，也不做淡入/淡出、描边或呼吸。保留已有首页内容就绪门槛、25秒失败/重试与系统减少动态效果；首页无缓存的页面内等待也显示环绕，有缓存则直接展示。登录页移除空导航行与外观入口的布局占位，手机卡片从安全区下的入口后开始排列。需新IPA后在iPhone验证加载快/慢、重进首页及键盘；本轮未打包或安装，不改变权限和签名链。

本地主用版主屏幕显示名称为 `EvaOrbit`（此前为 `EO Dev`）（workflow的`local_trackers=true`）；沿用 `com.evaorbit.nativehost.trackerspoc` 与原URL scheme，覆盖安装而非新建应用。正式在线Host仍显示`EvaOrbit`。改名需新IPA，不改变签名、权限或数据目录。

本地 Host 的下拉刷新改用 Web 共享的页面内手势与提示，调用当前模块加载器，保留页面筛选及详情状态。仅本地关闭 `UIRefreshControl`、`bounces` 与 `alwaysBounceVertical`，网页背景使用当前主题，避免顶部回弹露出底层背景；普通在线 Host 不变。合成浏览器已验证刷新及弹层/横滑保护，黑边、顶部安全区与普通滚动仍待下一次 IPA 在 iPhone 16 Pro 验收，本轮不打包。

按用户要求，IPA 打包不再编译或执行 Simulator XCTest。保留前端构建/Node 回归、设备版 Release 编译、ad-hoc 签名、entitlement 校验及产物哈希；原生功能安装后在手机验收。原生测试源码保留，CI 成功不代表 XCTest 或真机已通过。#60/#61 的模拟器失败保留为未验证的历史问题。

待后续打包的本地返回手势：从屏幕左边缘向右滑，完成有效手势后复用顶部返回按钮目的地；表单/侧栏打开时不退页，无返回目的地时不动作。仅独立本地 Host 启用，不修改普通在线 Host。源代码更新暂未安装到手机，不能将 React 事件测试通过作为原生边缘手势已验证。

页面位移由原生层跟手驱动，取消时回弹，松手成功时移出离开页临时快照并显示返回页；系统减少动态效果时改为轻淡出。反向拖动、弹层中途出现、快速反复拖动及旋转/前后台切换都需在下次真机验收中检查，本轮不打包、不安装。

本地主用版收尾候选使用账户绑定的 `native.invoke`/`native.api` 连接现有原生分派和白名单 API；原生配置页在本地 React 直接复用 Web 控件。主账号须通过 session 和两个服务器开关授权，测试账号仍只能读状态。系统 API/凭据不进入本地业务缓存或重放队列；不添加权限、framework、entitlement，不改变本页安装链。必须先通过新候选 macOS 设备版构建与签名校验，再覆盖安装独立开发版，保留正式 EO、SQLite 和未同步队列；生产发布仍单独确认。详见 [维护契约](IOS_NATIVE_MAINTENANCE.md) 与 [在线业务层](LOCAL_ONLINE_BUSINESS.md)。

独立本地 Host 对主文档注入固定为 1 的 viewport 缩放范围，并在初始化与每次页面加载完成后禁用页面 pinch 手势；保留安全区、滚动、侧滑返回及系统辅助功能缩放，普通在线 Host、Web/PWA 和 Windows 预览不注入限制。需要新 IPA 覆盖安装后检查首次打开、下拉刷新及重进页面的双指缩放，并确认输入框键盘和滚动正常。Windows 仅通过脚本检查；macOS/XCTest 与真机手势仍待验收。不需 API 发布、权限或签名变更。

主用本地版候选新增 `navigation.openNativeSettings`：仅三个既有系统设置路径，复用线上设置/Bridge，非持久 Cookie、打开期间锁定本地账户切换，服务端双开关且拒绝测试账户。`session_expired` 错误供本地重新登录弹层保留草稿。没有新 framework、权限、entitlement 或安装链变更。新增 UIKit 面板/XCTest 尚待 macOS CI；本地主界面自动 EventKit/通知协调和 HealthKit 写回尚未等同在线 Host。发布、验收与回退边界见 [在线业务层](LOCAL_ONLINE_BUSINESS.md)。

## Tracker Local-first PoC（独立运行模式）

独立 SwiftUI 界面已废弃。现有 Host 可选加载本地打包 React Tracker，流程见 [Tracker PoC 契约](TRACKER_LOCAL_FIRST_POC.md)。Windows 使用 `npm run dev:trackers` 实时预览；构建前执行 `npm run build:trackers`。CI 手动启用 `local_trackers` 会使用独立 Bundle ID 构建 PoC，默认仍构建线上 Host。先应用新的 Tracker 同步迁移并部署 API，再验收设备双向同步；本地自动化不等于迁移已应用或真机已通过。

签名、HealthKit entitlement 和安装工具链沿用本文；回退时保留 PoC 安装及未同步数据库，先同步或导出。不要将卸载重装当作 Local-first 数据迁移方式。

### 真实账户只读验收包

组合包增加 Home 只读离线界面：直接共享 Web 的首页、日历时间线和提醒组件，使用 `home.readOnlyResource` 与独立 `home_readonly_cache`，不触碰旧 outbox。只读 API `/api/native/home-readonly/...` 必须单独获批上线；不存在时明确提示未下载，不回退至有补账副作用的旧 Home GET。最近七天及访问过的日期下载后离线可读，未迁移模块导航和所有编辑行为禁用。Tracker 设置展示共用 Web 组件，上传图标通过认证 GET 缓存为验证过的本地图片。

共享外观更新：本地与 Web 共用字体资源、偏好生命周期和外观设置组件，本地无历史偏好时使用英语／August，已有选择保留。设备外观设置不调用云端偏好 API，也不进入业务 outbox。更新打包字体/React 后必须重建 IPA；没有新增 bridge、系统权限、framework 或 entitlement，签名链保持不变。浏览器验证不等于 WKWebView 存储和真机字体验证。

当前阶段仅通过已有 session 和 Tracker GET 接口读取真实数据，Native/React 均禁用业务提交与 sync；独立 SQLite 只读缓存不覆盖旧记录或队列。新方法 `trackers.readOnlySnapshot`、`trackers.acceptanceStatus` 要求重新构建 PoC IPA；旧包不能提供此安全边界。首次读取先自动 SQLite backup + quick_check，UI 显示队列数量。先验收列表、表单和离线重启；生产协议 2 迁移及 API 未单独批准前，不开放真实写入。

本次覆盖安装执行 `EVAORBIT_SKIP_RENEWAL=1 bash scripts/ios/xtool-install.sh <IPA>`，避免更新生产续签 Task。不要卸载应用。此标志不改变签名/传输链。`xtool-env.sh` 仅在 WSL usbmuxd 已运行时非交互停止；缺少 sudo 权限立即退出，设备 ActivationState 探测超时退出。保持原有 SHA 校验和 Windows usbmuxd endpoint。

Cats 同批验收新增 `cats.readOnlySnapshot` 与 `/api/native/cats-readonly`，复用原版猫咪总览、时间线/健康/护理/档案、猫粮库存与购买表单。头像随账户隔离快照持久化，业务写入、护理完成、库存扣减和头像修改均禁用；旧队列保留。新增只读 API 尚未发布，需要单独批准发布并构建新独立 IPA；原生 XCTest 与真机验收待运行，详见 [Cats 只读阶段](CATS_LOCAL_READONLY_POC.md)。

Subscriptions 同批增加原版总览/轮播、趋势、详情及表单预览，使用 `subscriptions.readOnlySnapshot` 与独立账户缓存。只读接口 `/api/native/subscriptions-readonly` 不调用普通 GET 的自动补账逻辑，付款/续费日期/提醒和旧队列不被修改；上传图标随快照离线保存。API 发布仍须单独确认、新 IPA 仍需重建，XCTest 和真机验证待执行。见 [Subscriptions 本地只读阶段](SUBSCRIPTIONS_LOCAL_READONLY_POC.md)。

## Bark 通知打开 Host（需要新版 IPA）

新版注册 `evaorbit://open/<页面路径>`，点击 Bark 通知可打开 Host 的对应页面。先部署兼容 Web 与 `202610130002_bark_host_links.sql`，再按原有 CI/xtool 链路构建并安装新版；安装后到「设置 → 通知 → Bark」点击「改为打开 Host」并发送测试通知。旧版保持打开网页，不能仅靠重签旧 IPA 获得此入口。

安装成功后，`xtool-install.sh` 会记录实际安装时间，更新同一条续签 Task 为安装后 6 天提醒；再次安装更新原 Task，不新建重复项。脚本现在使用仓库内公开的 Supabase CA 校验数据库 TLS；失败仍保留安装记录，可用 `node scripts/ios/host-renewal-reminder.mjs --retry` 重试。验证时检查 EO Task 的日期和通知规则，并在 Host 前台同步 Apple 提醒事项；不要把数据库保存成功当作已经收到手机通知。

> 后续开发会话在修改 Native Host、iOS 权限/capability、bridge、打包或签名之前，还必须先阅读维护契约 [`docs/IOS_NATIVE_MAINTENANCE.md`](./IOS_NATIVE_MAINTENANCE.md)。本文保留已经真机走通的详细安装、续签和故障排查步骤。
>
> 只想安装已经打包好的 IPA 时，先看 [`docs/IOS_IPA_INSTALL_QUICKSTART.md`](./IOS_IPA_INSTALL_QUICKSTART.md)。

本文只固化已经在 2026-09-01 实际跑通的构建、免费 Apple ID 重签、Windows → WSL → iPhone 通信和安装链路。EvaOrbit 仍是由 Vercel 托管、Supabase 提供后端的 Next.js Web 应用；iOS 工程只是加载生产站点的轻量 `WKWebView` Host。

EventKit 接入不新增 entitlement，也不改变本 runbook 的 ad-hoc IPA、patched xtool、免费 Team 重签与安装链。它新增 `EventKit.framework`、Calendar/Reminders 隐私文案和对应 bridge 方法；实际权限与同步必须在新版 IPA 的 Apple Integration 设置页由用户明确启用并完成真机验证。Calendar 固定为 Apple → EO 单向读取，EO 不创建、修改或删除 Apple Event；Reminders 按 EO domain 将 Tasks、Cats、Cats Household、Trackers、Health 与 Subscriptions 路由到指定 Apple List，只 reconcile 已有关联项，不导入同一列表里的其他私人提醒。带明确时间的 Due 创建普通零偏移 Apple alert，date-only Due 不创建定时通知；不映射 priority。循环来源只投影当前一期，完成后由 EO 创建下一期。

本文的主体仍是已经实际跑通的构建、签名、安装与续签 runbook。仓库包含 HealthKit 能量读取、Body Mass 与 Menstrual Flow 双向同步：能量按日聚合，体重逐样本处理，经量使用独立 CategorySample 路径并保留 source/sample/sync identity。三者复用原生 SQLite/outbox、设备凭据、后台 anchored query 和同步 API。部署时须按顺序应用 `supabase/migrations/202609010001_healthkit_energy.sql`、`supabase/migrations/202609090002_weight.sql`、`supabase/migrations/202609130001_period_medication.sql`、`supabase/migrations/202609130002_period_medication_reminder_projection.sql` 与 `supabase/migrations/202609130003_healthkit_menstrual_flow.sql`，再发布 Web，最后构建并重签新的 IPA。签名、patched xtool 和 Windows/WSL 通信基线没有改变。

EventKit 自动同步由全局 App shell 负责：启动、回到前台、系统数据变化、网络恢复和设置变更触发，前台在线在上一轮结束后等待 60 秒再补偿；无需进入设置页，手动 Sync now 仍可用。本轮批量 EO 记录复用于核对，仅批次缺失/窗口外关联单独读取；关联恢复完成后先同步并刷新 Calendar，再处理 Reminders。标题包含“续火花”的 Reminder 不参与导入、导出或已有关联项的更新，已有数据与映射保留。App 不运行时仍不保证即时同步。

循环护理在 EO 完成（包括午夜后完成前一天的任务）时，同步应将原 Apple Reminder 标为完成并保留原 Due，再创建下一期；改期/跳过不生成完成记录。基线 `eoLastCompletedAt` 防止重试重复完成 EO；旧基线仅补认到期后的完成，既往被改期覆盖的历史不重建。在线 Host 更新 Web，本地 Host 更新安装包内 React；无需新 migration、Bridge 或权限。真机检查旧项完成、下一期未完成，以及重试/改期不增加重复项。

EventKit 稳定性更新新增 bridge v1 的 `eventkit.getItem`：已有 mapping 的 Apple 对象未出现在批量结果时，按 identifier 直接查找，并区分 found、明确 missing 与 unavailable。Calendar 移出发现窗口仍更新原 EO ID；权限异常、来源暂停或不可读不会被当作删除。旧 IPA 通过 capability detection 安全降级，保留未读到的关联并暂停删除/重建；完整行为需要重新构建和安装 IPA。没有新增 framework、Info.plist 权限或 entitlement，原构建、免费 Team 重签及 Windows/WSL 安装链不变。

此前稳定性更新的 Web 发布前先应用 `supabase/migrations/202610040001_eventkit_calendar_import.sql`，再部署 Web，最后安装新 Host。迁移新增 security-invoker RPC，使 Calendar EO event 和 mapping 在同一事务内建立、失败回滚、重试复用 ID；EO Calendar 与 mapping 列表完整分页，已关联 EO 对象直接按 ID 读取。未完成 Task 的镜像明确删除后重建，包括旧完成任务 reopen；已完成 Task 不重建。日期时间在冲突比较/hash 前统一 UTC ISO，date-only 不转换为伪造时间。

抗重装更新增加 `supabase/migrations/202610050001_eventkit_logical_links.sql`：账户级 logical link 与 installation binding 分离，重装 UUID 变化后先恢复原 EO ID 和基线，再同步。新增 bridge `eventkit.recover`；Calendar 仍只读，Reminder 空 URL 使用无敏感信息的 opaque UUID 标记，已有 URL 永不覆盖。多候选或来源异常保留关系、暂停新增；旧 Web 协议拒绝同步，旧 Host 无 recover 时暂停恢复和新建镜像。创建前服务器保留 marker、pending 状态与短期租约，binding 写失败重试先认回原镜像。循环下一期使用独立 token。疑似重复在 `eventkit_identity_conflicts` 和 mapping identity conflict 中列出，不合并、不删除。EventKit installation ID 和 HealthKit identity 保持独立。未来发布需按时间顺序应用两份 migration，再部署 Web、按现有链更新 Host；本轮未发布、未应用生产迁移、未构建 IPA。

本地 Web 回归测试位于 `src/lib/eventkit-stability.test.ts`；隔离 PostgreSQL 事务测试位于 `scripts/eventkit-import-transaction.test.mjs`，设置 `EVENTKIT_PGLITE_PATH` 为临时 PGlite 的 `dist/index.js` 路径后运行，不需要生产数据库凭据或增加项目依赖。Native 编译/单测、IPA entitlement 审计和 iPhone 16 Pro 真机查找/移窗/删除测试仍须通过本 runbook 的 macOS CI 与安装链完成。

## 已验证基线

### Native Host 构建链

日常页面、组件、样式、前端依赖和业务代码改动可正常提交并 push，iOS workflow 不自动打包；生成的 `ios/EvaOrbitHost/Resources/TrackerWeb/**` 也不自动触发。原生工程、资源准备/IPA 打包脚本或 workflow 自身改动仍自动构建。需要安装累计的前端更新时，在 Actions 手动运行 `iOS Native Host`，本地 React 版选择 `local_trackers=true`；提交到远端不等于已安装包获得了新界面。

GitHub Actions 的 iOS Native Host 使用标准 xcode-27（arm64）runner，固定选择 Xcode 27.2 并在编译前检查设备 SDK；不使用 xlarge 池。IPA 的签名、entitlement 检查和直接上传保持不变：

1. 安装 XcodeGen 并从 `ios/EvaOrbitHost/project.yml` 生成 Xcode 工程。
2. 为 Simulator 编译 Host 和测试 bundle。
3. 使用 `iphoneos`、`Release` 和 ad-hoc signing 构建设备 `.app`。
4. 导出签名 entitlements，逐项断言以下值为 `true`：
   - `com.apple.developer.healthkit`
   - `com.apple.developer.healthkit.background-delivery`
5. 直接上传 `EvaOrbitHost-ad-hoc.ipa`，在运行摘要中记录 IPA SHA-256、Git SHA 和 Xcode 版本。

第一次实际构建产物导出的 entitlements 已确认上述两项均为 `true`。设备构建必须继续使用 ad-hoc code signing，不能用 `CODE_SIGNING_ALLOWED=NO` 生成完全 unsigned 的设备包；否则 patched xtool 没有可读取并重建的 entitlement。workflow 中 Simulator 编译使用 `CODE_SIGNING_ALLOWED=NO` 不属于设备包构建，不需要改变。

### 原生启动核心资源

启动轨道中央的核心图来自 `ios/EvaOrbitHost/Resources/Assets.xcassets/LoadingCore.imageset`：`LoadingCoreLight.png` 是 universal 默认浅色资源，`LoadingCoreDark.png` 是 dark luminosity 变体。修改任一图片后都要重新运行 `iOS Native Host` workflow 并安装新 IPA；仅替换这组资源不会改变 bridge、entitlement、framework、系统权限、签名方式或本文已经验证的 IPA 打包、重签和安装链。

App Icon 使用 `ios/EvaOrbitHost/Resources/AppIconSources` 中的浅色与深色 1024×1024 RGB PNG；`scripts/ios/prepare-assets.sh` 在构建前复制到 `AppIcon.appiconset`。浅色图为米白底黑石，深色 luminosity 变体为炭黑底米色石；不支持深色 App Icon 的旧系统继续使用默认图。修改图标同样需要重新构建并安装 IPA，但不改变权限、entitlement、framework、bridge 或签名方式。

### 原生触感反馈

Native Host 通过现有版本化 bridge 的 `haptic.play` 使用 UIKit 播放 `selection`、`light`、`medium`、`success`、`warning` 和 `error` 六种固定语义。它不使用 Web Vibration API，不需要 Core Haptics framework、权限、Info.plist 文案或 entitlement。Web 端通过 `host.getInfo().methods` 检查能力；旧 IPA 和普通浏览器会静默跳过。

星球环绕动画读取本机上次保存的浅深两套颜色。设置 → 应用与外观 → 自定义配色 → iOS 开屏动画可单项覆盖或恢复跟随主题。Bridge v1 的 `appearance.setPreference` 通过 `launchPaletteVersion` 能力检测兼容旧版。系统静态启动画面继续使用 LoadingBackground。首次升级未保存配色时使用内置资源，主界面就绪后同步供下次启动使用。

按原链路构建并覆盖安装新版 IPA，无需迁移或重新授权。验收时分别设置浅深模式的轨道和行星颜色，切换到跟随系统，关闭应用并改变设备外观后离线冷启动。检查轨道、行星、星色和字标，以及超时重试按钮。恢复单项和整套默认色后再次冷启动，核对原来的环绕速度、减少动态效果和内容就绪退出行为。Windows 源码与浏览器检查不能替代这些验收。

本地冷启动在轨道取得有效尺寸后启动一次行星环绕，布局变化时延续环绕进度。安装新版 IPA 后可用冷启动录屏检查行星是否从第一帧连续移动。

Swift 端是通用触感执行器，具体页面触发点和业务语义仍由 Web 决定。因此首次加入 `haptic.play` 需要重新构建并安装 IPA；之后只增删 Web 触发点通常只需部署 Web，不需要再次重装 Host。

### patched xtool 基线

- xtool upstream 固定为 `2d58d987edff728fccebc6df643b1672e3583f00`。
- `tools/xtool/patches/0001-healthkit-background-delivery.patch` 必须保留。它让免费 Team 重签时保留 `com.apple.developer.healthkit.background-delivery`。
- `tools/xtool/patches/0002-password-auth-compatibility.patch` 包含安全诊断、有限 503 重试、token 原子持久化和 fresh-TLS compatibility fix。
- 不使用未知来源的预编译 xtool，也不随意升级 upstream commit。升级前必须重新审计两份 patch、workflow 校验和真机行为。

今天出现过两个容易混淆的 AppImage 版本：

| EvaOrbit 提交 | AppImage SHA-256 | 结论 |
| --- | --- | --- |
| `652d234` | `5ec1cec6d5b60bb5d70c122b6f72b0da214f2e5d4831b67da42e507af8e79461` | auth compatibility 的有限 503 重试版本；真实日志中三次 AppTokens 请求仍全部 503，不能作为最终成功基线 |
| `0bacf52` | `9f23739f9ca45a7506d3290878853e067706b26f510deefafc9728add3c5a628` | 在前者基础上加入 fresh-TLS 修复；2026-09-01 实际完成 `Logged in` 和真机安装，当前复用基线 |

当前 workflow 会按顺序应用 HealthKit patch 和 auth patch，并检查 fresh-TLS marker。推荐把已审计 AppImage 安装为：

```bash
mkdir -p "$HOME/.local/bin"
install -m 755 /path/to/xtool-x86_64.AppImage "$HOME/.local/bin/xtool"
sha256sum "$HOME/.local/bin/xtool"
```

当前已验证输出必须是：

```text
9f23739f9ca45a7506d3290878853e067706b26f510deefafc9728add3c5a628
```

WSL 中运行 AppImage 需要：

```bash
export PATH="$HOME/.local/bin:$PATH"
export APPIMAGE_EXTRACT_AND_RUN=1
```

辅助脚本会自动设置这两项；无需把它们写进全局 shell 配置。

## 一次性准备

### Windows 和 iPhone

手机正常通过 USB 插在 Windows 上，不使用 `usbipd`，也不把 USB 设备附加给 WSL。已验证链路使用 Apple 安装在 Windows 的 usbmuxd：

```text
Windows 127.0.0.1:27015
  → Windows portproxy 0.0.0.0:27016
  → WSL <windows-gateway>:27016
  → iPhone
```

准备条件：

- Windows 已安装 Apple Devices、iTunes 或其他包含 Apple Mobile Device Service 的官方组件。
- iPhone 已解锁、信任这台电脑并开启 Developer Mode。
- WSL Ubuntu 已安装 `usbmuxd`、`libimobiledevice-utils`、`zip` 和 `timeout`（Ubuntu 的 `coreutils`）。
- 仓库可从 WSL 访问，例如 Windows 的 `E:\EvaOrbit` 对应 `/mnt/e/EvaOrbit`。

在管理员 PowerShell 中先确认 Apple 服务监听 27015，然后建立 portproxy 和防火墙规则：

```powershell
netstat -ano | findstr 27015
netsh interface portproxy add v4tov4 listenaddress=0.0.0.0 listenport=27016 connectaddress=127.0.0.1 connectport=27015
New-NetFirewallRule -DisplayName "usbmuxd-wsl" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 27016
```

此配置在 Windows 重启和 WSL 新会话后通常仍保留，不要每次重复创建。可用以下命令检查：

```powershell
netsh interface portproxy show v4tov4
Get-NetFirewallRule -DisplayName "usbmuxd-wsl"
```

27016 会监听所有 Windows 网络接口，只应在可信网络使用。不再需要时可在管理员 PowerShell 删除：

```powershell
netsh interface portproxy delete v4tov4 listenaddress=0.0.0.0 listenport=27016
Remove-NetFirewallRule -DisplayName "usbmuxd-wsl"
```

### WSL 依赖

只需首次安装：

```bash
sudo apt-get update
sudo apt-get install -y usbmuxd libimobiledevice-utils zip coreutils
```

脚本运行时出现 `[sudo] password for ...`，需要输入 WSL/Ubuntu 用户密码，不是 Apple ID 密码。终端不显示密码字符属于正常行为。

## WSL 环境辅助脚本

在每个新 WSL 会话中，从仓库根目录 source：

```bash
cd /mnt/e/EvaOrbit
source scripts/ios/xtool-env.sh
```

必须使用 `source`，因为普通执行的子进程无法把环境变量带回当前 shell。脚本会：

1. 检查 `~/.local/bin/xtool` 是否存在且可执行。
2. 默认校验当前真机验证版本的 SHA-256。
3. 设置 `PATH` 和 `APPIMAGE_EXTRACT_AND_RUN=1`。
4. 停止 WSL 自己的 usbmuxd，避免与 Windows transport 冲突。
5. 通过以下已验证方式自动解析 Windows gateway：

   ```bash
   windows_gateway="$(ip route show default | awk 'NR == 1 { print $3 }')"
   export USBMUXD_SOCKET_ADDRESS="${windows_gateway}:27016"
   ```

6. 检查 gateway 的 TCP 27016 是否可达。
7. 只调用 `ideviceinfo -k ActivationState` 验证真机，不输出 UDID、IMEI 或序列号。
8. 输出 `auth status`、设备检查和安装的下一步命令。

如果 AppImage 是经过重新审计的新构建，可以临时跳过固定 SHA 检查：

```bash
source scripts/ios/xtool-env.sh --skip-sha256
```

不要把 `--skip-sha256` 当成日常选项。应先更新脚本和本文中的已审计 SHA，才能把新构建作为长期基线。

`scripts/ios/xtool-install.sh` 会自动 source 同一辅助脚本，因此直接安装时也会执行 SHA、TCP 和 `ideviceinfo` 检查。

## Apple authentication：已验证问题和处理

实际验证表明 Apple ID 密码、SRP 和 2FA 可以完成。失败发生在认证成功后的 App Token 请求：

```text
request: GrandSlamAppTokensRequest
endpoint: https://gsa.apple.com/grandslam/GsService2
status: 503
content-type: text/html
body size: 190 bytes
```

原始 xtool 没有先检查 HTTP 响应，把 HTML 直接交给 plist decoder，因而表现为：

```text
Encountered unknown tag html on line 1
```

auth compatibility patch 的安全诊断只记录阶段、请求类型、不含 query 的 Apple endpoint、HTTP status、Content-Type、粗粒度响应类型和字节数；不会输出 Apple ID 密码、2FA、token、cookie 或完整响应。

`652d234` 加入了严格限定的重试策略：

- 只重试 `GrandSlamAppTokensRequest` 的 HTTP 503。
- 初次请求加两次重试，总计最多三次，间隔 2 秒、4 秒。
- 每次请求重新获取 anisette。
- 不重试密码、SRP、2FA 或其他 HTTP/解析错误。

真实日志证明仅靠重试仍可能连续三次得到相同 503。停止高频尝试并等待后，最终基线又让 GrandSlam complete 后的 App Token 请求使用 fresh TLS；2026-09-01 的下一次完整登录成功，并随后完成真机安装。

如果三次仍全部 503：

1. 立即停止，不要连续高频请求 Apple 服务。
2. 等待一段时间后，从 `xtool auth login` 完整重新登录。
3. 不使用 `--reset-2fa`，保留已经验证过的 xtool pseudo-device。
4. 只有排障时才启用安全诊断：

   ```bash
   XTL_AUTH_DIAGNOSTICS=1 xtool auth login
   ```

5. 分享日志前仍需检查并移除账号、验证码、token、cookie 和设备标识。

日常先运行：

```bash
xtool auth status
```

只有显示未登录或 token 失效时才运行：

```bash
xtool auth login
```

如果明确提示已有认证文件但无法读取，使用 patched xtool 清理后重新登录：

```bash
xtool auth logout
xtool auth login
```

不要把 Apple ID、密码、2FA、token 或 cookie 写进仓库、脚本、命令参数、CI secret 或排障日志。

## 场景 A：第一次安装

### 1. 获取 Native Host IPA

在 GitHub Actions 手动运行 `iOS Native Host`，直接下载 `EvaOrbitHost-ad-hoc.ipa`。在 WSL 中进入下载目录，计算 IPA 的 SHA-256，并与同一次运行摘要中的值核对。

```bash
sha256sum EvaOrbitHost-ad-hoc.ipa
```

不要用旧 workflow 生成的完全 unsigned IPA。

### 2. 安装并确认 patched xtool

从 `Build patched xtool` 的已审计 artifact 取得 AppImage，安装到 `~/.local/bin/xtool`，并确认 SHA 为当前基线 `9f23739f...5a628`。不要从第三方下载预编译二进制。

### 3. 恢复 WSL → iPhone 环境

保持 iPhone 解锁并插在 Windows 上，然后：

```bash
cd /mnt/e/EvaOrbit
source scripts/ios/xtool-env.sh
```

脚本应依次报告 SHA 正确、TCP 27016 可达和 iPhone activation state。

### 4. 检查设备和认证

```bash
xtool devices
xtool auth status
```

`xtool devices` 只在本地查看，不要复制其设备标识到文档、issue 或聊天。如果未登录，再运行 `xtool auth login`。只有 xtool 明确索要 Apple ID password 时才输入 Apple ID 密码；`sudo` 提示输入的是 WSL 密码。

### 5. 安装 IPA

例如已验证的 Windows 文件 `D:\下载\EvaOrbitHost-ad-hoc.ipa` 在 WSL 中是：

```bash
cd /mnt/e/EvaOrbit
bash scripts/ios/xtool-install.sh /mnt/d/下载/EvaOrbitHost-ad-hoc.ipa
```

路径包含空格时使用一对普通半角双引号。若 Bash 只显示 `>`，说明上一条命令存在未闭合的引号；按实体键盘 `Ctrl+C` 取消并重新输入完整的一行。

如果 xtool 询问是否撤销旧的免费 Team certificate，按当前安装提示确认。不要主动 reset pseudo-device。

## 场景 B：7 天后续签 / 重新 install

安装脚本现在会在 `xtool install` 成功后，自动记录安装时间并更新一条「重新签名安装 EO Host」任务，默认在安装后第 6 天提醒。依赖 Windows 或 WSL 的 Node.js 24+，以及本仓库 `.env.local` 中可连接的 `DATABASE_URL`；多账户需设置 `EVAORBIT_ALLOWED_EMAIL`。提醒写入使用现有任务/提醒表的事务，不改变签名和传输链。

安装成功后打开 Host，并保持 Apple Integration 中 Tasks 路由及目标列表的双向同步启用，任务才会自动同步为 Apple 提醒事项。每次重装更新同一条任务及关联的 Apple Reminder，不新增每周重复系列。实际签名有效期从 profile 签发时起算，脚本当前仅按安装后 7 天估算，未读取重签后的真实到期时间。

数据库暂时不可达时，安装结果仍然成功，安装时间保存在 Git 忽略的 `tmp/ios-host-installation.json`。恢复连接后，在仓库根目录执行 `node scripts/ios/host-renewal-reminder.mjs --retry`；它沿用记录中的安装日期。直接调用 `xtool install` 绕过包装脚本不会记录时间或更新提醒。尚无安装记录时不得用重试当作一次新安装。

免费签名需要周期性重新安装。续签不需要重新构建 Native Host；可以继续使用同一个可信 IPA，除非 EvaOrbit Native Host 代码已经更新。

最短流程：

```bash
cd /mnt/e/EvaOrbit
source scripts/ios/xtool-env.sh
xtool auth status
xtool devices
bash scripts/ios/xtool-install.sh /mnt/d/下载/EvaOrbitHost-ad-hoc.ipa
```

- WSL 依赖不需要重装。
- Windows portproxy 和防火墙规则通常不需要重建，只在辅助脚本报告 27016 不可达时检查。
- patched xtool 不需要重新构建或重新下载。
- pseudo-device 不要主动 reset，也不要使用 `--reset-2fa`。
- `auth status` 有效时不需要重新 `auth login`。
- 新开 WSL 后必须重新 export 环境；`source scripts/ios/xtool-env.sh` 会完成。
- 使用原 bundle identifier 和同一签名链重新 install；安装后仍要验证启动、登录状态和关键数据，本文不对 iOS 在所有异常签名状态下的数据保留作未经验证的保证。

## 场景 C：EvaOrbit 发布新版 IPA 后升级安装

先重新运行 `iOS Native Host` workflow，下载最新 IPA，并用该次运行摘要中的 SHA-256 校验。之后不需要重建 Windows/WSL/xtool 环境：

```bash
cd /mnt/e/EvaOrbit
source scripts/ios/xtool-env.sh
xtool auth status
xtool devices
bash scripts/ios/xtool-install.sh /path/to/new/EvaOrbitHost-ad-hoc.ipa
```

只有 Native Host 代码、资源、版本或 entitlement 发生变化时才需要新 IPA。仅 Vercel 上的 Web 内容更新通常会由 WKWebView 直接加载，不需要因为 Web 发布重新安装 Host。

Local-first 试验回退后，新 Host 再次直接加载生产根页面；`/native` 只保留在线跳转，供尚未升级的旧 IPA 平滑过渡，不提供离线启动能力。

如果 auth 已失效，在安装前补一次 `xtool auth login`；其他持久配置不需要重复。

## 安装后的真机检查

EventKit 同步完成刷新使用 bridge v1 的 `host.notifyDataChanged` → `eo:data-changed`（detail: `domains` 数组与 `source`）。部署 Web 后，旧 Host 可本地发出同名事件；安装含该方法的新 IPA 后由 Swift 通知 Web。无需新增权限或 entitlement，重建和安装仍走本文原链路。验证时停留 Homepage，在 Apple Calendar 新增/编辑/删除普通事件、在已关联 Reminder 修改允许回写的字段，回到 Host 后应自动更新当前日期、月份标记、Task 与 Due 卡片，无需切页。浏览非今日日期、跨月周视图和编辑未保存日记时，日期选择、展开、输入和滚动应保留；短时间连续同步应合并刷新，切换日期或离开首页后旧请求不得覆盖新数据。无变化同步不刷新，`eo:data-changed` 或数据 refetch 不得再次启动 EventKit sync。当前 Web + Bridge 单元检查不等同于该项真机验收。

每次首次安装或 Native Host 升级后至少检查：

- App 能启动并加载 EvaOrbit 生产站点，而不是空白页或循环刷新。
- Supabase 登录、退出、App 重启后的 cookie/session 行为。
- 内部导航、返回手势、外部链接和新窗口链接。
- 从 Photos 和 Files 上传头像、关系照片、媒体封面和 tracker 图片。
- iPhone 16 Pro 的安全区、横竖屏、表单、键盘聚焦和交互式收起。
- AI streaming，以及 WebKit content process 恢复。
- 离线启动错误页、重试和恢复联网。
- `window.EvaOrbitNative.call("host.ping")` 和 `host.getInfo()` 基础 bridge。
- 在待办完成、表单提交、选择控件、危险操作、错误提示和下拉刷新阈值上检查触感；确认普通导航、滚动、输入与后台同步不会连续触发。

安装包含当前 HealthKit 同步的新 IPA 后，再进入 EvaOrbit 的 Health 页面并点击 `Connect / Request Access`；仅安装或启动 App 不会主动弹出权限框。授权页应出现 Resting Energy、Active Energy、Body Mass 和 Menstrual Flow 的读取请求，以及 Body Mass、Menstrual Flow 的写入请求。随后检查 `Data read`、四类 background delivery、pending 数、最近本地同步和最近上传时间。除体重回归外，还需验证：Apple Health 新增经量可进入 EO；cycle-start 能建立/关联 Period；EO 自己创建的记录新增、编辑、删除可反映到 Apple Health；EO 写入回读不重复；Apple Health 来源记录在 EO 中只读；date-only 记录按 EO 的日期锚点落入正确自然日。iOS 不向读取方透露每一种类型是否被允许，因此不能把“授权请求已完成”当成“读权限已授予”；`Data read` 只有在 EvaOrbit 实际读到样本后才会变化。

HealthKit 运行时实现不会改变本 runbook 的续签步骤。Web-only/PWA 不显示授权按钮；设备 token 和 anchor 不写入 Web 日志。服务端接收按自然日、按类型聚合的 kcal 快照、Body Mass 逐样本变化，以及 Menstrual Flow 的 start/end、分类、cycle-start、UUID、source 和 sync identity；不接收能量原始样本。

Sleep / 只读指标扩展见 [`HEALTHKIT_SLEEP.md`](./HEALTHKIT_SLEEP.md)：新增迁移 `202610050002_healthkit_sleep_read_samples.sql`，Host authorization revision `4` 增加 Sleep Analysis、Heart Rate、Resting Heart Rate 与 HRV 读取，不增加四项 write。Sleep 使用独立 interval/stage read DTO 与数据库表；三项心脏指标默认 sync disabled，可通过服务端 `HEALTHKIT_SYNC_METRICS` 和重新连接开启，已具备 v4 能力的 Host 无须再修改。首次安装或升级后仍需由用户在 Settings → Health & Native 更新 Health Access；仅安装/启动不弹授权。迁移 → Web/API → macOS CI IPA → 现有免费重签/安装链的顺序不变。实际睡眠、时间线窗口、fallback、效率、原始时区缺失和 session 分组规则、回滚验证命令以及尚待真机验证的场景均记录在该文档中。

安装包含系统默认本地通知声音的新 IPA 后，在 Notifications 页面确认 `Permission`、`Alerts`、`Sounds` 和 `Scheduled`。Alerts 与 Sounds 都应为 Enabled；旧版 Host 已经授权过的设备可能需要从 `Open iOS Settings` 手动开启 Sounds。点击 `Test notification` 后等待约 5 秒，前台和后台都应出现 banner 并播放 iOS 默认通知音；不会设置 app badge。真实提醒只有在联网成功读取 `/api/notifications` 后才会写入本机，而且 date-only、没有明确时间也没有 snooze 时间的提醒按产品语义不会调度；`Scheduled = 0` 时应先联网 Refresh status 并检查提醒是否有未来明确时间。

## 常见故障定位

### 辅助脚本提示 xtool SHA 不匹配

停止操作，确认 `command -v xtool` 和 `~/.local/bin/xtool`。不要因为方便直接跳过校验。只有来源、固定 upstream、两份 patch 和 workflow 都完成审计后，才使用 `--skip-sha256` 做一次性验证并更新基线。

### TCP 27016 不可达

依次检查：

1. Windows 的 Apple usbmuxd 是否仍监听 `127.0.0.1:27015`。
2. `netsh interface portproxy show v4tov4` 是否仍有 `0.0.0.0:27016 → 127.0.0.1:27015`。
3. `usbmuxd-wsl` 防火墙规则是否启用。
4. Windows 网络是否为可信网络，防火墙是否改变。
5. 新 WSL 会话是否重新运行了环境辅助脚本。

### TCP 可达但 ideviceinfo 失败

解锁 iPhone，确认信任提示、Developer Mode、USB 线和 Apple Mobile Device Service。不要切换到 `usbipd`；已经验证的方案是 Windows usbmuxd TCP。

### `auth status` 显示 Logged out

在环境脚本成功后运行 `xtool auth login`。如果进入 2FA，按提示完成；不要 reset pseudo-device。

### AppTokens 返回 503 HTML

确认当前 xtool SHA 是 `9f23739f...5a628`。如果有限重试仍全部失败，停止并等待后再完整登录，不要高频撞 Apple 服务。安全诊断日志不能包含完整响应或任何认证信息。

### Bash 一直显示 `>`

这是未闭合引号的续行提示，不是安装进度。按实体键盘 `Ctrl+C`，使用实际路径重新输入单行命令，不要原样输入 `<username>` 等占位符。

## 持久配置与会话配置

Food & Drink 本地扩展使用 `food.readOnlySnapshot` / `food.readOnlyResource` 和独立账户 SQLite 快照，覆盖食品、饮品、Places、地点详情和 Library；共享底栏、上下文 Log 与原表单可预览，不能提交。生产只读 API 未发布时保留缓存并提示，不回退业务写接口。此阶段需要新 PoC IPA，不能以 #47 验收；发布、测试和回退边界见 [Food 本地只读阶段](FOOD_LOCAL_READONLY_POC.md)。

| 项目 | 是否持久 | 何时需要重做 |
| --- | --- | --- |
| Windows Apple Mobile Device Service | 持久安装 | 服务缺失或损坏时修复 |
| Windows portproxy 27016 和防火墙规则 | 通常持久 | 规则丢失、网络/防火墙变化或主动删除时 |
| WSL 软件包 | 持久 | 新建/重装 WSL distro 时 |
| `~/.local/bin/xtool` | 持久 | 审计并采用新的 patched xtool 时 |
| xtool pseudo-device | 持久数据 | 不主动 reset；仅按明确故障方案处理 |
| xtool auth token | 持久但会失效 | `auth status` 失效时重新登录 |
| IPA 文件 | 持久文件 | Native Host 发布新版或文件被删除时重新下载 |
| `PATH`、`APPIMAGE_EXTRACT_AND_RUN` | 当前 WSL shell | 每次新开会话由辅助脚本设置 |
| `USBMUXD_SOCKET_ADDRESS` | 当前 WSL shell，且 gateway 可能变化 | 每次新开会话由辅助脚本重新解析并设置 |
| WSL 本地 usbmuxd 停止状态 | 不应假设持久 | 每次由辅助脚本停止 |

需要人工保留的只有非敏感审计信息：使用的 EvaOrbit Git SHA、GitHub Actions run/artifact、IPA 的 SHA-256、Xcode 版本、固定 xtool upstream commit 和已审计 AppImage SHA。Apple ID、密码、2FA、token、cookie、UDID、IMEI、手机号和设备序列号都不得记录。

### Chronicle 只读缓存补充

本地包复用 Web Chronicle 列表/详情/表单；bridge v1 增加 `chronicle.readOnlySnapshot`，底层只放行精确 `GET /api/chronicle`，包装最近 100 篇到 8 MiB 账户缓存。SQLite 仅新增 `chronicle_readonly_cache`，保留既有记录/outbox/备份及身份检查；旧 Host 通过能力检测提示升级。未增加系统权限、framework 或 entitlement，安装签名链不变。此模块无需新增生产 API/migration；Web 视觉更新仍需单独授权部署，Host 需重建 IPA。Windows 浏览器验证不替代 macOS XCTest/iPhone 验收。详见 [Chronicle 只读阶段](CHRONICLE_LOCAL_READONLY_POC.md)。

### Memo 只读缓存补充

本地复用原 Memo React 页面与表单；bridge v1 增加 `memo.readOnlySnapshot`，仅精确 GET `/api/memos`，最近更新 100 条/每账户8 MiB，新增 `memo_readonly_cache` 而不改旧 state/outbox/备份。身份/generation 校验与旧 Host 能力检测沿用现有契约；保存、归档、删除和通知触发禁用，Memory Graph 未接入。本模块不需新生产 API/migration，需要新 PoC IPA；不增加权限/framework/entitlement。Windows 不替代 macOS XCTest/iPhone 验收。见 [Memo 只读阶段](MEMO_LOCAL_READONLY_POC.md)。

### Inbox 只读缓存补充

沿用桥接 v1 增加本地 PoC 专用 `inbox.readOnlySnapshot`。仅符号路径 `inbox` 的 GET 固定映射既有 `/api/inbox?status=all`；不开放外部查询、详情、convert 或写方法。最多缓存500条/每账户8 MiB，独立 `inbox_readonly_cache`，身份/generation/备份校验和旧 Host capability 检测沿用现有契约。React 列表与捕获表单共享，行内/Log 只预览，处理/归档/恢复/删除禁止。不需生产 API/migration，但需要新 PoC IPA；无新权限、framework、entitlement 或签名链变化。Windows 不能替代 macOS XCTest/真机。见 [Inbox 只读阶段](INBOX_LOCAL_READONLY_POC.md)。

本地开发版默认启动页已调整为 Home；HTTP 404 仅提示只读接口不可用并保留缓存，不等同于确定未部署。需要重建 PoC IPA，API 发布仍独立审批。接口清单见 [只读 API 发布清单](LOCAL_READONLY_API_RELEASE.md)。

Health 本地只读扩展增加 `health.readOnlySnapshot` 和账户隔离 `health_readonly_cache`（8 MiB）。仅精确 GET `/api/native/health-readonly`，保持身份/generation/备份验收与旧队列不变；复用原 Web 各分区和表单，禁止 Apple Health、业务和提醒写入。不增加权限、framework、entitlement 或改变签名链。新 API 需单独批准发布，PoC IPA 需重建，macOS XCTest/真机验收待完成。见 [Health 阶段](HEALTH_LOCAL_READONLY_POC.md)。

Relations 本地只读扩展增加 `relations.readOnlySnapshot` 和账户隔离 `relations_readonly_cache`（8 MiB，最多100人物）；仅精确 GET `/api/native/relations-readonly`，保持备份、身份/generation和旧队列保护。照片字节随快照缓存，业务写入/照片上传/还款禁用。无新权限、framework、entitlement或签名链变化。API发布需单独批准，PoC IPA需重建，macOS XCTest及真机待验收。见 [Relations 阶段](RELATIONS_LOCAL_READONLY_POC.md)。

Media 本地只读扩展增加 `media.readOnlySnapshot` 与账户隔离 `media_readonly_cache`（8 MiB）。只放行精确 GET `/api/native/media-readonly`，复用原备份/账户/generation校验并保留旧 state/outbox。共享原版 React 收藏/母作品/详情/表单，封面字节随快照缓存；全部业务写入和上传禁用。不增加权限、framework、entitlement或改变签名链。新 API、Web completion 迁移和 IPA 发布均需分别确认；新增 XCTest 待 macOS CI/iPhone 验证。详见 [Media 阶段](MEDIA_LOCAL_READONLY_POC.md)。

## Tasks、Projects 与 AI 设置

本地 React 通过 `workspaces.readOnlySnapshot` 请求 Tasks、Projects 两种账户隔离快照，Native SQLite `workspace_readonly_cache` 与旧业务队列分离。`settings.aiConfiguration` 是仅限在线 Provider/模型管理的独立能力：固定路径/方法白名单、服务端协议与账户绑定、临时无缓存 HTTP 请求，无离线密钥或请求重放。原 Web Host 不公开这些本地专用方法；原权限、签名、HealthKit/EventKit/通知链不变。验收与回退见 [阶段说明](WORKSPACES_LOCAL_READONLY_POC.md)。

Vercel resource optimization: EventKit reads only enabled domains. Optional mapping GET `kind=event|reminder` limits links and existence checks, while omitted kind preserves old clients. Committed business changes publish refreshes; mapping maintenance does not refresh Calendar. The 60-second foreground compensation, Native bridge, permissions and IPA remain unchanged. Calendar/Health local replacement is deferred.

## Insights 双端发布

本地 React 新增 Insights 入口，复用 Web 的每日简报与既有 business.request 账户通道。安装包 business-routes.json 增加 Insights GET 列表/餐次状态/运行、POST 排队及 UUID 报告 GET/DELETE；Swift 动态读取原有清单，无新增方法、权限、framework、entitlement、数据库队列或签名链变更。断网不显示旧的分析结论或提交写入，联网后重新读取。Web/MCP 与两项 Insights 数据迁移先发布，本地包以 local_trackers=true 按原链路构建。Windows 已通过打包前浏览器模拟 Bridge 与生产前端构建；macOS 编译和真机验收不得据此记为通过。


## 本地版 Bark 跳转发布（2026-11-05）

Bark 的「打开 Host」现在发送 `evaorbit-trackers-poc://open/<页面路径>`，明确唤起本地版，避免和旧 Web Host 的 `evaorbit://` 争抢。设备 Key 与 open_in_host 偏好不变，无需重新绑定 Bark；已发出的旧通知仍保留原链接。新链接须安装本次新版 IPA 后使用，旧本地 IPA 虽注册该 scheme 但尚无对应路由接收。

本地版继续使用 `com.evaorbit.nativehost.trackerspoc` 和原 scheme，显示名称改为 EvaOrbit；按原链路覆盖安装保留 SQLite／队列。Swift 验证允许的路径后只向可信本地页面投递内存中的 `evaorbit:open-path` 事件，React 在账户恢复／登录完成后消费一次，保留 query／fragment；冷启动仍加载包内页面，不切换到线上 Web。网页 Host 继续使用原协议。没有新增 Bridge 方法、权限、framework 或 entitlement；需要 Web 部署和新 IPA，真实 Bark 点按／冷启动留待手机验收。

## Home 天气（源码候选）

Home 顶部天气共用 HomeWeather，使用 Reicon 图标及现有 centered-modal FormSheet。每天按设备本地日期首次打开时单次定位并请求实况与当天日预报；之后读取账户隔离的设备缓存，手动点击重新定位刷新。自动尝试日期也会保留，失败后不在每次挂载时重试；无存储能力时由进程内状态去重。未来 24 小时和三天预报仅由按钮触发，刷新基础天气会清除旧预报，避免混用不同位置。

服务端配置 CAIYUN_WEATHER_TOKEN，GET /api/weather/today 与 /api/weather/forecast 经过既有认证和账户绑定 business.request；分别调用彩云 v2.6 realtime + daily(dailysteps=1)、hourly(hourlysteps=24) + daily(dailysteps=3)，不调用综合接口。GPS 在大陆转换为 GCJ-02，港澳台及其他地区保留 WGS84；显示定位坐标而不额外调用逆地理编码服务。无数据库迁移、后台轮询或离线写队列。

Native bridge v1 新增可选 location.current，仅可信主框架可用；CoreLocation.framework + NSLocationWhenInUseUsageDescription 实现前台单次定位，25 秒超时，拒绝后提示系统设置，进入后台中断。按用户明确要求，首次进入 Home 会触发定位授权；后续按每日缓存规则获取，不持续追踪。浏览器使用 Geolocation API。旧 IPA 显示升级提示，不回退到不支持的本地网页定位。没有新增 entitlement，Personal Team、patched xtool、构建签名及安装链保持原样。

需配置 Token 并先发布 Web/API，再按既有链路重建覆盖安装 IPA。Windows 的模拟定位与天气数据不能代替 macOS Swift 编译、XCTest 或 iPhone 16 Pro 首次授权／拒绝恢复／后台中断的真机验收。
