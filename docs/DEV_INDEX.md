# EvaOrbit 开发导航

本页只索引长期有效的结构、依赖与设计决定。新任务先定位模块，再读取对应入口及必要的详细文档；无需通读全部文档。架构、职责或重要依赖变化时更新本页，普通 Bug 修复和小幅 UI 调整无需更新。任务、验收和开发进度继续由 Project 系统管理。

模块名也是新聊天标题的统一用名，格式为 `模块｜具体任务`。Food 指 Food & Drink，Memory 包含 Memory Graph；Training 虽位于 Health 页面，仍可独立命名。跨模块工作可用 Core 或 Architecture，后者只是标题归类。

## 本地业务在线读写

本地 React 当前在 Tracker 离线同步之外接入统一的 [在线业务请求层](LOCAL_ONLINE_BUSINESS.md)：原版表单通过账户绑定的 `BusinessRequestContext`、平台 `businessRequest` 与 Native `business.request` 使用既有 API；其余模块只在联网时保存，下载快照和访问缓存用于离线查看，不建立新的写入队列。Web 默认 fetch 和业务服务保持原职责。服务器须发布 `onlineBusinessProtocol:1` 并明确配置测试账号，不能仅靠 UI 解除只读；发布契约、已授权的 Media 迁移与独立 API 发布/回退记录见该文。

本地缺图仅退化到占位图，不得阻断业务快照；认证失败、损坏图片及容量越界仍拒绝。表单首次打开优先使用已下载数据，不等待在线候选请求。Tracker 的记录增删改继续使用独立副本；整个 Tracker 的永久删除单独走测试账号在线白名单 DELETE，确认后先同步并检查该 Tracker 自身待提交操作，不重放其他模块队列。修复与验收边界见 [本地版集中验收修复](LOCAL_ACCEPTANCE_FIXES.md)。

下方各模块的“只读阶段”说明保留其 GET 快照、缓存容量与原始迁移边界；当前真实账户的交互写入以本节为准。Home 跨模块链接经本地路由适配；系统权限写入、Graph 和 Tracker 高级设置仍未因此开放；Eva 纸条后台通过下文独立接口接入。

## 模块速查

| 统一名称 | 职责与页面入口 |
| --- | --- |
| [Core](#core) | 数据访问、认证、全局 UI、时间、缓存与备份 |
| [Home](#home) | `/`：日历、每日聚合、提醒与今日一记 |
| [Days](#days) | `/days`：如期，重要日子的正数／倒数、年度纪念与提醒 |
| [Food](#food) | `/food-drink`、`/food`、`/drinks/history`、`/food/places`、`/food/library` |
| [Health](#health) | `/health`：睡眠、体重、能量、周期与健康记录 |
| [Training](#training) | `/health?view=training`：训练记录与循环计划 |
| [Memory](#memory) | `/memo`、`/memo/graph`、`/memory`：叙事、图谱与旧记忆 |
| [Parlor](#parlor) | `/ai`：私人会客厅、Persona、Provider 与 Model |
| [Insights](#insights) | MCP `insight_context`：只读分析上下文，无独立页面 |
| [Inbox](#inbox) | `/inbox`：捕获、处理与转换 |
| [Tasks](#tasks) | `/tasks`：待办及其提醒规则 |
| [Trackers](#trackers) | `/trackers`：自定义观测、属性、记录与目标 |
| [Calendar](#calendar) | Home 时间线、日历解释与 Apple Calendar 导入 |
| [Notifications](#notifications) | `/notifications`、`/settings/notifications`：统一提醒与投递 |
| [Cats](#cats) | `/cats`：猫咪、健康护理、例行事项与食品库存 |
| [Relations](#relations) | `/relations`：人物、交往、往来与人物笔记 |
| [Media](#media) | `/media`：影视收藏、系列与观看历史 |
| [Subscriptions](#subscriptions) | `/subscriptions`：订阅、续费、付款与价格历史 |
| [Projects](#projects) | `/projects`：项目与开发事项进度 |
| [Chronicle](#chronicle) | `/chronicle`：按日期保存的纪事 |
| [MCP](#mcp) | `/api/mcp`：对外业务资源与操作契约 |
| [Native](#native) | iOS Host、桥接、HealthKit、EventKit 与原生同步 |

下文列主要表和接口，不是完整 schema。MCP 名称指通用工具的业务 `resource`，不代表直接数据库 CRUD。字段及能力以当前实现为准：`src/lib/types.ts` → `src/lib/repositories/types.ts` → Services / Repository → migrations。详细文档保留原专题内容，不在此复制部署步骤或验证日志；早期 README、PROJECT_STATUS、FOOD_SYSTEM 中的状态与旧工具示例不作为当前能力清单。

## Core

- **文件选择**：备份和普通文件入口复用 [FileSelectField](../src/components/file-select-field.tsx)，统一主题按钮、已选文件名、多选、禁用和同文件重选；原生 file input 隐藏，由按钮触发。图片上传沿用 [ImageUploadField](../src/components/image-upload-field.tsx)，避免新入口再次出现浏览器默认文件框。

- **分区滑动**：[use-section-swipe.ts](../src/components/use-section-swipe.ts) 统一触摸方向锁定、系统边缘保留、横向滚动控件避让和滑动后的误点抑制；页面声明分区顺序、切换回调与专属排除选择器。Subscriptions、Tracker、Notifications、猫咪详情、Tasks 列表／月历和 Project 视图按需接入；编辑表单或模态弹层打开时暂停，不注册全局页面手势，也不把筛选条件当作视图。

- **下拉刷新**：[pull-to-refresh-core.tsx](../src/components/pull-to-refresh-core.tsx) 共享手势、阻尼、阈值和提示；Web 包装失效缓存并刷新路由，本地 [适配器](../src/local-trackers/pull-to-refresh.tsx) 调用 [refresh.ts](../src/local-trackers/refresh.ts) 中当前挂载模块注册的既有加载器，不重载文档、不模拟网络恢复或前台事件。本地 Host 关闭原生刷新控件和滚动回弹，避免露出网页外背景；普通在线 Host 保持原行为。
- **侧栏排序**：Web 与本地壳共用 [导航](../src/components/app-navigation.tsx) 和 [排序交互](../src/components/sortable-navigation.tsx)，长按或 Shift+F10 进入；[账号偏好 Provider](../src/components/navigation-order-provider.tsx) 经 /api/preferences/navigation 读写 ui_preferences.navigation_order，本地复用 settings.configuration，不使用设备级 localStorage 同步。新增导航 ID 追加至 [顺序清单](../src/lib/navigation-order.ts)，不同端不可见项保留位置。
- **入口**：[App shell](../src/components/app-shell.tsx)、[Form Sheet](../src/components/form-sheet.tsx)、[Disclosure](../src/components/disclosure.tsx)、[全局样式](../src/app/globals.css)、[Settings](../src/app/settings/)、[Services](../src/lib/services/)、[Repository](../src/lib/repositories/index.ts)、[SQLite schema](../src/lib/db.ts)、[Postgres migrations](../supabase/migrations/)。Disclosure 统一内容折叠的整行标题、摘要与计数、独立前置控件、受控／非受控展开、隐藏表单校验后的展开聚焦、保留输入及减少动态效果。Health／Training、Cats、Tracker 设置、Projects、Tasks、Relations、Eva、Home 短记和开发说明共用；筛选下拉与操作菜单保留各自语义，卡片堆叠继续由原组件管理。
- **模块退役**：Lucius 页面、API、MCP、通知触发及本地入口已移除；专属 Supabase 数据先导出并隔离恢复验证，再经带备份校验门的迁移删除。代码与私有数据不进入 Git，恢复步骤及旧 Host 边界见 [Lucius 退役](LUCIUS_RETIREMENT.md)。
- **数据与接口**：`ui_preferences` 保存界面及相关偏好；认证位于 `src/lib/supabase/`；偏好 API 位于 `src/app/api/preferences/`。账户与备份入口采用 [统一容器](../src/lib/unified-backup.ts) 和 [age客户端加密](../src/lib/backup-encryption.ts)，通过 [浏览器磁盘暂存](../src/lib/backup-browser.ts) 保存最终 `.eobak`；云端 `/api/data-backup/export?format=archive` 由账户绑定 SQL 快照读取业务/日历/健康/Hermes，完成文件读取后复核一致性。业务格式/顺序位于 [data-backup.ts](../src/lib/data-backup.ts)，[覆盖政策](../src/lib/backup-policy.ts) 与 [原生表清单](../src/lib/backup-native-policy.ts) 防止新增表漏备份；[业务ZIP](../src/lib/backup-archive.ts) 保留原图绑定及未绑定受管Storage文件。[桌面工具](../scripts/backup-tool.mjs) 只向全新 SQLite/资源目录发布，[隔离云工具](../scripts/restore-backup-cloud.mjs) 要求空目标及显式 marker；原生本机汇总可纳入同一文件，Tracker 恢复后暂停队列。Native健康/偏好激活、EventKit匹配、正式原环境替换和断点续传仍未完成，详见 [备份范围与恢复边界](DATA_BACKUP.md)。
- **边界**：页面/API/AI/MCP 复用业务服务与 Repository；生产为 Supabase Auth + Postgres RLS，SQLite 为本地后备。请求身份和缓存必须按账户隔离；Secret 只在服务端加密处理。沿用全局组件、主题与交互，不为局部调整引入新体系。
- **公共纯函数**：客户端与本地 React 的错误消息解析统一走 [response-error.ts](../src/lib/response-error.ts)，保留 HTTP 状态及业务 code；[request-diagnostics.ts](../src/lib/request-diagnostics.ts) 与 Native `NativeDiagnostics.swift` 在共用边界记录模块操作、失败步骤和安全诊断码，不依赖 Next、不自动重试请求，也不输出正文或查询参数，见 [错误诊断](LOCAL_ERROR_DIAGNOSTICS.md)。服务端列表参数复用 [api.ts](../src/lib/api.ts) 的 `optionalLimit` / `optionalEnum`，由路由显式保留数量上限、空白处理和业务枚举。日期平移复用 `time.ts` 的 `shiftDate`。
- **共享外观**：Web 与本地版共用 [Vintage](../src/app/vintage-theme.css) 和 [Spectrum](../src/app/spectrum-theme.css)，首页任务汇总同时呈现到期提醒。独立 [Due 卡组件](../src/components/due-reminders-view.tsx) 和 [Classic 插画图标](../src/components/icons.tsx) 保留备用。两端共用 [AppearanceSettings](../src/components/appearance-settings.tsx)，支持语言、字体与浅色／深色／跟随系统。[配色编辑器](../src/components/palette-settings.tsx) 由 Web 和本地设置的 `/settings/app-appearance/colors` 及登录前外观面板复用。Vintage 的燕麦紫（默认）与玫瑰花园在本机切换，分别使用 vintage 与 rose-garden 配色键，字体仍按 Vintage 共享。编辑浅深配色不改变当前显示模式。草稿按主题配色与明暗模式暂存在当前会话，应用后写入本机，备份只导出已保存的配色。单个 HEX 色号生成当前模式的整套配色，普通 [JSON 字段](../src/lib/palette.ts) 只覆盖指定项。复制模板包含渐变等材质的建议色，精确还原使用同一主题和模式的 `evaorbit.palette.v1` 备份，空备份恢复默认。新增颜色需同步维护字段分组、生成值、首屏映射和实际使用位置，运行 `node --test scripts/palette.test.mjs scripts/theme-coverage.test.mjs`。[首屏脚本](../public/theme-init.js) 与运行时共用变量映射，浏览器顶栏读取 `--browser-theme-color`。[iOS 开屏取色](../src/lib/launch-palette.ts) 从浅深两套主题解析动画和重试界面颜色，由 [ThemeController](../src/components/theme-controller.tsx) 通过原有外观接口保存给下次冷启动，详见 [原生维护契约](IOS_NATIVE_MAINTENANCE.md)。本地其余外观只写设备存储，Web 沿用外观偏好 API。历史数据库迁移保留，当前偏好 API 只处理语言、字体与显示模式。本地初始语言与英文字体为英语／August，旧字体键 `ibm` 对应 August。
- **共享设置**：[SettingsDirectory](../src/app/settings/settings-directory.tsx) 由 Web 注入链接、本地注入导航，统一设置目录；[SettingsDetail](../src/components/settings-detail.tsx) 统一内页标题、返回目录、分组与响应式样式，低频配置通过 Disclosure 默认折叠并保留输入；Web／本地共用 [AccountBackupSettings](../src/components/account-backup-settings.tsx) 管理账户、同步入口及本机／云端备份边界。目录按界面与交互、记录与日常规则、连接与权限、AI 与对话、账户与数据分组；账户入口名为“账户与备份”，沿用 `/settings/data-backup`。应用与外观中的悬浮球开关仅保存本机偏好，两端共用，隐藏不停止会话处理；[SettingsWorkspace](../src/local-trackers/settings-workspace.tsx) 复用外观、生活日、日历解读、AI 和导出卡片。生活日/日历规则经 [在线配置白名单](../src/lib/settings-configuration-request.ts) 与账户绑定 Bridge 保存，不缓存或进入 outbox，服务端 `settingsConfigurationProtocol:1` 就绪后启用。原生健康/日历/通知仅读取状态与来源，不开启业务同步；通知规则、云端完整备份与旧 Memory 仍通过 Web 管理。详见 [Settings 阶段](SETTINGS_LOCAL_SHARED.md)。
- **字体选择**：Web 与本地 React 共用 [fonts.css](../src/app/fonts.css) 的字体资源、[外观设置](../src/components/appearance-settings.tsx) 和 [Vintage 字体规则](../src/app/vintage-theme.css)。中文支持华新体、霞鹜文楷、刻宋、仓耳玄三、昭源环方、霞鹜新致宋＋；标题、正文、控件及用户内容中的中文都跟随中文字体选择，与界面语言独立。英文／数字沿用所选英文字体及既有数值角色；中文字体偏好经共享规范化、首屏恢复及 SQLite／Postgres 约束保存。 新增字体的官方摘要、许可与原版恢复方式见 [字体来源](FONT_SOURCES.md)。
- **浏览位置**：Web 通过 [useBackScrollRestoration](../src/components/use-back-scroll-restoration.ts) 处理历史返回。本地模块内部切换详情时，由 [useWorkspaceScroll](../src/local-trackers/use-workspace-scroll.ts) 等待列表恢复高度，用户主动滚动可中止。筛选和页码复用 [useRememberedState](../src/components/use-remembered-state.ts)，本地仅在当前账户的模块实例内保留，离开模块即释放。
- **操作反馈**：Web 与本地 React 均挂载 [ErrorFeedbackProvider](../src/components/error-feedback.tsx) 和 [ActionToastViewport](../src/components/action-toast.tsx)。提交/页面错误通过 `ErrorNotice` 显示常驻顶部条幅，向上滑动或关闭可收起，来源卸载/错误清除时移除；同文案合并收起，具体字段校验可用 `inline`。成功胶囊在保存成功后触发，本地保存明确标为“已保存到本机”；同步冲突仍保留专用处理面板。任务完成、Inbox 状态和影视收藏可通过同一组件的 `useUndoToast` 在当前页撤销最近一次操作，撤销沿用原业务写入接口，不覆盖永久删除。组件内候选加载、字段校验等局部提示保留现场语境，尚未全部迁移。
- **共享记录入口**：[bottom-log-core.tsx](../src/components/bottom-log-core.tsx) 统一页面动作注册、最新回调及过期清理；Web 包装注入 Next 路径，本地 Provider 提供模块路径，两端共用底栏、Log 触发器、选择器及 [菜单定义](../src/components/quick-log-options.ts)。本地 [Universal Log](../src/local-trackers/quick-log.tsx) 与 Tracker 页面经 [tracker-session.ts](../src/local-trackers/tracker-session.ts) 共用会话 Store、字段校验和独立同步队列；首页向表单传递所选日期，一键快速记录沿用当前时间语义。其他模块复用原表单，明确授权的测试账户通过统一在线请求层保存，离线只读适配仍作为读取后备。`FormPreview` 只提供验收状态，具体模块仍须显式拦截提交、删除及未经适配的读取；不能仅凭禁用保存按钮认定安全。
- **共享导航**：[app-navigation.tsx](../src/components/app-navigation.tsx) 统一 Web 与本地 React 按日常、生活、记录与收藏分组的侧栏菜单、图标、选中状态及含设置入口的手机抽屉（焦点约束、Escape、遮罩关闭和关闭后焦点恢复）。Web 保留全部入口、认证退出和系统协调器，本地仅注入已迁移模块链接；Home/Settings 继续复用底栏，本地不再维护顶部模块按钮。
- **本地数据状态**：[DownloadStatusProvider](../src/local-trackers/download-status.tsx) 将各业务加载器的下载时间、忙碌、失败及完整性投影到统一 Header 云朵入口，不另发请求，不把快照下载称为离线写同步。Tracker 保留独立副本状态与冲突处理。账户卡片两端复用 [AccountSettings](../src/components/account-settings.tsx)，入口归 Account & Backup（账户与备份）；[数据与同步](../src/app/settings/data-sync/page.tsx) 是两端统一管理入口，本地 [LocalSyncManager](../src/local-trackers/sync-manager.tsx) 读取各账户快照状态、按两板块并发更新，Tracker 独立队列/冲突控制集中在其详情中；设置目录不再单列账户或 Tracker Sync。模块能力由 [sync-modules](../src/lib/sync-modules.ts) 明确声明，不能用 UI 开关伪装尚无协议的离线写入。
- **Header 与返回契约**：内页名称与操作通过 [PageNavigationProvider / Portal](../src/components/page-navigation-heading.tsx) 进入当前视口的紧凑导航栏，保留单份组件状态；[PageHeading](../src/components/page-heading.tsx) 及独立详情标题共用此契约。两端复用 [NavigationBackControl](../src/components/navigation-back-control.tsx)，Web 保留 `PageBackButton` 的历史/fallback 语义；本地壳层管理返回，详情仅注册动作，账户操作归 Settings。新模块不再自画返回按钮，现有模块的批量迁移边界见 [统一 Header](SHARED_NAVIGATION_HEADER.md)。
- **本地缓存管理**：Days（列表/分类/照片背景）和 Memory Graph 已纳入统一下载；Native 自动安全备份在新副本 quick_check 成功后轮换为最多两份/目标256 MiB，业务记录和待同步队列保留。既有验收响应附可选存储统计，详见 [Native 缓存修复](IOS_NATIVE_MAINTENANCE.md#缓存与存储修复候选2026-12-03)。
- **时间与缓存**：[time.ts](../src/lib/time.ts) 与 [validation.ts](../src/lib/validation.ts) 统一日期处理；未知时间保留日期锚点及 explicit-time 标记。生活日分界由 [life-day.ts](../src/lib/life-day.ts) 和 [服务](../src/lib/services/life-day.ts) 计算循环完成日期，不把所有业务日期统一平移。新增可缓存 API 时同时检查 [cache-policy.ts](../src/lib/cache-policy.ts) 的读取白名单与依赖失效。
- **详文**：[开发规则](../AGENTS.md)、[部署](../DEPLOYMENT.md)、[客户端缓存](CLIENT_PAGE_CACHE.md)、[备份与本地恢复](DATA_BACKUP.md)、[表单体验](FORM_INPUT_EXPERIENCE_REVIEW.md)。

## Home

- **当地天气**：[HomeWeather](../src/components/home-weather.tsx) 共用顶部入口与居中详情；账户隔离设备缓存，每天首次进入单次定位并获取彩云实况／当天温度范围，未来小时／多日预报仅按钮请求。服务端 `/api/weather/{today|forecast}` 使用 `CAIYUN_WEATHER_TOKEN`，本地复用账户绑定 `business.request`。Native 可选 `location.current` 提供前台单次 CoreLocation；无新 entitlement 或业务表。配置、旧 IPA 降级与原生验收边界见 [维护契约](IOS_NATIVE_MAINTENANCE.md#home-天气源码候选)。

- **Timeline 关联规则**：`/settings/timeline-association` 管理账户偏好 `ui_preferences.timeline_association`；[匹配与投影](../src/lib/timeline-association.ts) 由 [读取服务](../src/lib/services/timeline-association.ts) 接入 Home 日/月及 Timeline。首期仅 Calendar ↔ 指定 Tracker；完整 ID 分页、双向唯一匹配、跨日投影，仅影响展示。餐次算法保持独立，原始记录和统计不变。Web／本地共享设置与详情，未同步 Tracker 不参与服务端投影。契约与发布顺序见 [Timeline 关联规则](TIMELINE_ASSOCIATION.md)。

- **完成事项汇总**：Home 按完成日期读取普通 Tasks 与 Reminder occurrence，复用 Timeline 中的护理、家务、订阅付款和用药事实。`home-completions.ts` 按来源身份去重。普通任务可取消勾选，完成日期可更正，Tracker 提醒显示为已处理。Web 与本地快照共享 DTO，兼容旧快照。

- **首页叠放**：[PersonalWidgetStack](../src/components/personal-widget-stack.tsx) 固定在 Tasks 下方，以单体雾面亚克力表面及原生 Scroll Snap 停靠统一纵向分页、当前位置、实例编辑与 Pointer 拖拽／键盘排序；[注册表](../src/components/widgets/widget-registry.ts) 分别接入 Tracker、Days、Cat Care 和 Training Summary 的卡片、配置与业务动作。同类可有多个独立实例，默认使用已有 Poo／Shower；账户隔离设备偏好保存实例、选项、顺序、当前实例；材质仅跟随现有 Vintage 浅／深色外观，无独立配色选项，读取旧配置时忽略历史 material 字段，迁移原 Tracker Stack 偏好且保留旧键。Web 复用既有 API；[本地适配](../src/local-trackers/personal-widget-stack.tsx) 使用账户绑定在线读取及已有模块快照，Tracker 继续走共享 session 与独立队列，护理完成只走既有在线业务接口。记录复用 TrackerEntryEditor 居中 Modal。Greeting、Calendar、固定 Tasks 与 Timeline 保持现有实现；Days 只作为自主添加组件展示，原模块与数据服务保留。

- **共享界面与只读 Host**：[HomePageView](../src/components/home-page-view.tsx)、[HomeCalendarTimeline](../src/components/home-calendar-timeline.tsx)、[DueRemindersView](../src/components/due-reminders-view.tsx) 同时供 Web 和本地 React 使用；Web 包装注入 Next 导航、Log 和规则编辑器。本地 [HomeWorkspace](../src/local-trackers/home-workspace.tsx) 使用账户隔离快照，表单复用在线业务请求，跨模块链接由 [本地路由](../src/local-trackers/routes.tsx) 转入已迁移模块。
- **叠放里的今日训练**：训练组件新增「今日训练」显示选项，原周／月汇总配置仍可用。查看待练、完成状态，或在本设备选择／撤销今日休息；休息按 EvaOrbit 日期和账户隔离，不写入训练日志、不改循环、不读取经期数据。
- **安全读取边界**：Host 只使用 `/api/native/home-readonly/{day|month|due}/{date|month|current}`；服务显式跳过订阅自动补账和药物提醒校准，Repository 进一步限制为审计过的读取方法。旧 Home GET 有补账副作用，不能作为只读回退。只读接口独立于 Tracker 同步协议及迁移；当前支持最近七天和访问过的日期缓存，缺失日期明确提示，非全量历史离线。
- **职责与入口**：[page.tsx](../src/app/page.tsx)、[home-calendar-timeline.tsx](../src/app/home-calendar-timeline.tsx)、[home-day 服务](../src/lib/services/home-day.ts)、[timeline 服务](../src/lib/services/timeline.ts)。
- **数据与接口**：`/api/home-day`、`/api/timeline`；读取 Calendar、Tasks、Food/Drink、Trackers、Health、Cats、Relations、Subscriptions 等原始记录。今日一记使用 `daily_journal_entries` 与 `/api/daily-journal`，服务为 [daily-journal.ts](../src/lib/services/daily-journal.ts)。
- **依赖与决定**：日/月摘要和时间线由原模块聚合，Home 不另存一套业务记录；编辑仍走所属模块。睡眠摘要复用 Health，日历餐次解析复用 Calendar；Home 快照与全局缓存共享账户隔离存储。
- **详文**：[客户端缓存](CLIENT_PAGE_CACHE.md)、[睡眠与 Calendar 窗口](HEALTHKIT_SLEEP.md)。

## Days

- **纪念回忆**：[预览与时间轴](../src/app/days/memories.tsx)、[统一记录表单](../src/app/days/memory-editor.tsx)、[接口](../src/app/api/important-dates/[id]/memories/route.ts)。独立表 `day_memories` 按账户和日子归属，发生日期倒序；精选图与摘录随回忆删除。先应用 `202612150001_day_memories.sql` 和 `202612150002_backup_snapshot.sql`（备份 v27），再发布 Web 和更新本地包。见 [Days](DAYS.md#纪念回忆)。

- **农历**：[共享换算](../src/lib/lunar-calendar.ts) 与固定 1901—2100 年历法数据供 Web、本地、Home 和 Widget 共用；原始公历锚点与农历年／月／日／闰月独立保存，支持无同名闰月时普通月回退或跳过，小月三十按二十九。Postgres 同数据函数与原提醒 trigger 维护排程，旧客户端省略历法字段保留既有农历。详见 [Days 规则与功能差距](DAYS.md)。

- **职责与入口**：[Days](../src/app/days/)、[日期计算](../src/lib/important-dates.ts)、[服务](../src/lib/services/important-dates.ts)；`important_dates`，`/api/important-dates` 及 `/:id`。保存用完整 PUT，日期与提醒时间独立，年／月／周重复保留原始日期；公历缺日取月底且不漂移，农历月重复包含闰月、三十遇小月取二十九，每周固定自然日星期。剩余／累计天数按 EvaOrbit 自然日计算，不使用生活日偏移。
- **主题卡片**：背景元数据与压缩照片分列保存，列表不携带图片字节；账户绑定 JSON 背景接口按版本读取。材质、纯色、渐变与照片沿用 Vintage，首页和表单共用拖动/缩放裁切设置；展开预览完整显示图片，文字位于照片外侧。图片新上传压缩至 100 KB 以下；事件级展示方向与起始日计数在 Days、Home 与内部 Widget 共用，不改变排序和提醒。
- **共享与本地**：[DaysWorkspace](../src/local-trackers/days-workspace.tsx) 复用 Web 页面与 FormSheet；账户绑定 `business.request` 在线保存，访问过的列表复用既有账户缓存离线读取，不增加 outbox。Home 历史快照保留重要日子聚合；当前 Days Widget 按实例读取完整模块列表并复用日期计算，不生成 Task 或真实发生记录；旧 Home 快照缺少该字段时兼容为空。
- **提醒与数据**：`important_date` 来源只接 Bark／Web Push，不进入 Due 待办、EventKit 或 Native 本地通知。Postgres trigger 与 SQLite 事务维护唯一提醒投影，改期／归档／删除取消旧排程；既有 Cron 调用受 service_role 限制的年度校准函数，无需打开 App。已过的首次提醒时间跳过；不因改标题／置顶重复发送。分类颜色由 `important_date_categories` 按账户和分类共享，表单在分类选择器中独立保存颜色，旧 API 仍支持随日子原子改色；顶部卡片优先手动置顶，否则取最近日子，下方完整列表按日期排列。纳入备份 v24，旧备份兼容为空。MCP 通过 `important_date` 与只读 `important_date_category` 接入现有通用工具，复用历法校验和提醒保存事务；筛选、派生天数、分类配色和 PATCH 契约见 [Days](DAYS.md#mcp)。
- **发布边界**：先应用 `202611260001_important_dates.sql`、`202611260002_important_date_categories.sql`、`202611270001_important_dates_lunar.sql` 、`202611270002_important_dates_mcp.sql`、`202611270003_important_date_backgrounds.sql` 与 `202611270004_important_date_repeats.sql`，再发布 Web/API，最后按原链路更新本地 IPA。Host 与本地路由只新增 `/days` 深链白名单，不改变 bridge 方法、权限、framework、entitlement 或签名链。农历实现与后续功能对照见 [Days 规则](DAYS.md)；人物／猫咪生日关联与系统小组件后置。

## Food

- **本地只读阶段**：[FoodWorkspace](../src/local-trackers/food-workspace.tsx) 复用总览、记录列表，以及原版 Places / 地点详情 / Library 组件和表单。[FoodDataProvider](../src/components/food-data-context.tsx) 注入只读数据与导航；[本地读取适配](../src/lib/food-local-reader.ts) 将账户快照投影成既有页面读取契约。SQLite / IndexedDB 缓存近 30 天记录、最多 200 个地点和 100 个库条目，以及按访问下载的有界详情/参考；不等于全量历史离线。`/api/native/food-readonly` 及其目录/详情子路由通过 Repository 白名单读取，生产发布与真机验收另行完成。共享 Log 核心、表单预览、缓存限制与回退见 [阶段说明](FOOD_LOCAL_READONLY_POC.md)。

- **职责与入口**：[共同主页](../src/app/food-drink/)、[Food / Places / Library](../src/app/food/)、[Drinks](../src/app/drinks/)；服务入口 [food.ts](../src/lib/services/food.ts)、[drink.ts](../src/lib/services/drink.ts)、[food-catalog.ts](../src/lib/services/food-catalog.ts)、[food-drink-home.ts](../src/lib/services/food-drink-home.ts)。
- **数据与接口**：`food_logs`、`drink_logs`、`food_places`、`food_dishes`（含饮品菜单）、`food_library`、`drink_limits`；`/api/food/*`、`/api/drinks/*`、`/api/food-drink/home`。MCP：`food_log`、`drink_log`、`food_place`、`food_dish`、`food_library`、`drink_limit`。一条 Food 代表一顿饭，可关联多个来源；只读 `food_place_ids` 从用餐地点、菜品所属店铺、食品快照来源去重派生，单店每餐计一次。
- **依赖与决定**：Food / Drink 独立存储，共享来源与候选；共同主页负责 Brief、入口和 Limits，行为发现进入 Insights，能量分析由 Health 负责。食品可显式归属一个 Place，菜单可关联 Library 营养参考；历史消费关联不证明独占归属，不据此猜填。营养快照保留历史基准；未知食用重量/饮用量保持空，包装容量不等于实际摄入。日历推导的用餐时间不覆盖原始时间。
- **详文**：[信息架构](FOOD_DRINK_INFORMATION_ARCHITECTURE.md)、[食用量与营养快照](FOOD_CALCULATION.md)、[Places kind/scope](FOOD_PLACES_SOURCE_MODEL.md)。后者的早期“商品关系仅由记录派生”不覆盖当前目录归属规则，须同时看 [目录来源迁移](../supabase/migrations/202610100002_food_catalog_sources.sql) 与当前 catalog 服务；旧记录字段的兼容整理见 [精简迁移](../supabase/migrations/202610130003_simplify_consumption_records.sql)。

## Health

- **症状历程**：[跟进与关联](../src/app/health/symptom-history.tsx)、[事件排序与投影](../src/lib/symptom-episode.ts)、[写入校验](../src/lib/symptom-write.ts)。每次跟进有独立编号、日期精度、变化、可选程度和备注。症状在 `health_records.details.__eoEpisode` 保存跟进及关联引用，仓库单独映射为 `episode`。经原记录 PATCH 用版本校验同时更新恢复状态，普通详情编辑保留历程。服药关联指向真实服药事件，其他关联指向原健康记录。日历按跟进日期投影，MCP 只读历程。旧摘要保留原文。

- **本地只读阶段**：[HealthWorkspace](../src/local-trackers/health-workspace.tsx) 复用原 Health 内容、各分区及表单；[HealthDataProvider](../src/components/health-data-context.tsx) 注入快照读取与导航。`/api/native/health-readonly` 经 Repository 白名单跳过补账/提醒校准，快照含训练库及其内嵌参考图。独立 SQLite/IndexedDB 缓存上限 8 MiB，超出训练库预算时仍可下载其余健康数据。范围、验收和发布边界见 [Health 本地阶段](HEALTH_LOCAL_READONLY_POC.md)。

- **职责与入口**：[health/](../src/app/health/)、[health-dashboard.ts](../src/lib/health-dashboard.ts)；服务为 [health.ts](../src/lib/services/health.ts)、[sleep.ts](../src/lib/services/sleep.ts)、[weight.ts](../src/lib/services/weight.ts)、[nutrition.ts](../src/lib/services/nutrition.ts)、[period-medication.ts](../src/lib/services/period-medication.ts)。
- **数据与接口**：`health_records`、`weight_records`、`weight_settings`、`menstrual_periods`、`menstrual_flow_records`、`medication_presets`、`medication_dose_events`、`daily_nutrition_summaries`、`healthkit_daily_energy`、`healthkit_read_samples`；`/api/health/*`、`/api/nutrition/daily` 及其 history。MCP：`health_record`、`nutrition_daily`、`daily_energy`；不据页面功能推定其他资源已开放。
- **依赖与决定**：摄入实时汇总 Food + Drink，手工能量可覆盖 HealthKit，清空覆盖后回退；无消耗数据时能量差未知。Calendar 只提供 Sleep Window，不能冒充实际睡眠。训练使用下节独立服务；周期用药提醒投影到统一 Reminder。
- **详文**：[HealthKit Sleep](HEALTHKIT_SLEEP.md)、[体重样本合并](HEALTHKIT_WEIGHT_MERGE.md)；HealthKit 与经期同步涉及 Native 时先读 [维护契约](IOS_NATIVE_MAINTENANCE.md)。

## Training

- **动作快捷填写**：[training-session.ts](../src/lib/training-session.ts) 从现有训练历史生成最近动作参数和上次清单，Web/本地表单共用“一次填写、历史复用”；单／双侧与每组次数/时长保存在原 `target` 文本中，旧记录兼容。训练内容以动作清单为主，自由文本和完成进度按需展开，不新增动作库、独立偏好表或健康 MCP 输出。

- **Apple Health Workout**：复用 Native readChanges / SQLite outbox，在 `training_logs` 以账号＋Workout UUID 幂等保存原始运动 JSON，与 `training_content`、部位、老师、课程、备注及动作快照分开。Universal Log 可选待补充训练；Health、Calendar/Timeline 共用一条记录。删除保留墓碑防复活；同步不推进计划、不累计每日能量。Health 有界快照包含待补充候选，部署及真机边界见 [Workout 同步](HEALTHKIT_WORKOUTS.md)。

- **职责与入口**：[training-section.tsx](../src/app/health/training-section.tsx)、[计划编辑器](../src/app/health/training-plan-editor.tsx)、[training 服务](../src/lib/services/training.ts)、[training-plan.ts](../src/lib/training-plan.ts)。页面属于 Health，没有独立 `/training` 路由。
- **数据与接口**：`training_logs`、`training_plans`；`/api/health/training`、`/api/health/training/plan`、`/api/health/training/plan/complete`；MCP `training_log` 只对应记录。
- **经期课表**：Training 页在同一张计划卡里手动切换常规／经期课表，默认始终显示常规；经期记录只调整经期课表内的提示，不自动切换。经期课表选项按临时训练记录，不推进常规轮次；今日记录、历史和首页 Stack 独立。
- **依赖与决定**：每账户一份循环计划，按训练日顺序推进，不按日历自动跳日。临时训练与计划完成共用 Apple Watch 运动多选，每次保存一条训练详情，`session_details.workoutLogIds` 引用所选原始运动，单条补充会预选原始运动并新建训练详情，已关联的运动打开已有详情，旧的单条细节继续可读。计划完成原子保存并推进，带版本冲突检查和请求幂等键，同一原始运动只能用于一次计划完成；普通记录不推进计划。旧版单条完成 API 继续兼容。训练记录进入 Health 与 Timeline。
- **跟练循环**：计划编辑器可套用三练视频模板，保存前只改草稿。每个训练日可在原计划 JSON 中保存轻量跟练视频、动作、说明与预计时长，两版共用训练日进度；明确保存完成后才推进，预计时长不直接记入实际训练。视频库轻点打开视频、长按编辑，鼠标悬停或键盘聚焦仍可进入编辑；表单多选不变。
- **填写与自主训练**：日志按老师、课程、动作名称分别提供历史候选，不再应用整组 Recent & Common 预设。训练日 JSON 可带轻量动作清单（名称、可选目标组数、次数/时长文本）；日志的可选 `session_details` 保存当次计划参考、动作组数进度与视频完成状态的独立快照。课程与备注记录实际情况；动作库按名称保存参考图（可选），组数、次数与侧别保存在计划或日志；表单可按同名、同分组沿用最近记录的空白项。暂不记录逐组重量或推算热量。Web 与本地 Health 共用表单与在线业务请求，MCP `training_log` 保持原字段兼容并可选读写 `session_details`。
- **视频标题**：[training-video.ts](../src/lib/training-video.ts) 提取 B 站分享文本标题，纯链接经 `/api/health/training/video` 查询视频信息；短链逐跳校验站点，保留分 P。标题可选、可修改，保存在训练日 JSON 的 `videoTitles` 与日志视频快照的 `title`，旧 URL 数组兼容，独立视频收藏沿用训练库表，每支视频可有一位老师；旧课程原样保留。选择器支持按常用老师和随手收藏分组、多选，计划及日志分别保存视频老师快照；临时链接不自动入库。标题解析失败可重试或手填，不阻断保存。
- **热身与正式训练**：现有动作 JSON 可选 `phase: warmup|training`，未标记的旧动作按正式训练展示；计划、日志与历史沿用保留分组，页面按热身、视频、正式训练排列。动作名称直接编辑，只修改名称，不隐式覆盖组次或完成进度；已有动作可移至另一分组。
- **历史选项管理**：训练表单和计划编辑器在老师、课程、动作的下拉列表中直接提供候选删除，同名选项需要时可重新输入并创建；按账户持久化于 `training_suggestion_exclusions`，仅过滤老师、课程、动作候选及历史组合，不修改日志或计划内容。`/api/health/training/suggestions` 的 PATCH 独立保存，GET 与 Health 快照统一过滤；备份包含删除状态。
- **依据**：无单独专题文档；查 [计划迁移及事务](../supabase/migrations/202610150001_training_plans.sql)、[计划单测](../src/lib/training-plan.test.ts)、[SQLite 集成测试](../scripts/training-plan-sqlite.test.mjs)。

## Memory

- **职责与入口**：[Echo](../src/app/memo/)（`/memo`）汇集近期更新的 Memo 和 Fact；[Memos](../src/app/memo/memos/) 负责浏览和筛选，[Graph](../src/app/memo/graph/) 以 Cytoscape 渲染有向实体关系，复用分页读取、事实证据和候选审核。JSON 值仅显示在事实详情中。旧 Memory 位于 [`/memory`](../src/app/memory/)。
- **数据与接口**：叙事 `memos` → `/api/memos`、MCP `memo`；旧记忆 `memories` → `/api/memories`；Graph `memory_entities`、`memory_facts`、`memory_sources`、`memory_fact_candidates` → `/api/memory-graph` 及 candidates；MCP `memory_entity`、`memory_fact`、`memory_source`。
- **依赖与决定**：Graph 为 owner-scoped Entity → Fact → Source；正式 Fact 通过 Candidate 审核与原子事务写入。MCP 使用 memory_candidate submit（强制 request_id），普通审核仅走 Web，拒绝直接创建 Fact；user_confirmed 是带原话、审计和幂等 ID 的调用方确认声明。Entity 合并保留重定向，Fact 作废与现实有效期分离。AI 工具阶段不接收 Graph 召回，最终回复使用独立 JSON 数据消息且不开放工具。SQLite Web 只通过 loopback 启动器访问。
- **统一召回**：[Memory Context](../src/lib/services/memory-context.ts) 复用分页读取并返回匹配、时间、证据和覆盖信息。[Echo Recall](../src/app/memo/recall/)、内部聊天、Graph 召回和 MCP [memory_context](../MCP.md#memory-context-c3) 共用该服务。
- **详文**：[Memory Graph](MEMORY_GRAPH.md)、[写入治理](MEMORY_WRITE_GOVERNANCE.md)、[MCP 兼容与生命周期](../src/lib/mcp/README.md)、[Memo 通知条件](../src/lib/push/README.md)。

- **Echo 本地视图**：[MemoWorkspace](../src/local-trackers/memo-workspace.tsx) 复用 Echo、Web 列表、详情和 [MemoEditor](../src/app/memo/memo-editor.tsx)，通过 [MemoDataProvider](../src/components/memo-data-context.tsx) 注入账户快照读取和导航。[GraphWorkspace](../src/local-trackers/graph-workspace.tsx) 复用网页版图谱及事实详情，下载通过账户绑定的业务缓存，离线只读。范围、缓存和回退见 [Memo 只读阶段](MEMO_LOCAL_READONLY_POC.md)。

## Parlor

- **EvaOrbit 单聊操作（候选）**：发送前逐条开启「使用 EvaOrbit」。Native 用当前模型选取一个有界操作，查询同账户的待办、日期范围内的 EvaOrbit 日程，或当前人格的本地记忆。查询结果仅选取回答所需字段并作为数据传给当前模型。新增任务与 Inbox 速记需在原生确认中核对准确内容，成功由 App 出回执。仍经既有账户桥接；无新远端工具令牌或业务离线队列。详见 [设置与原生权限](SETTINGS_LOCAL_SHARED.md)。

- **本地人格记忆基础（源码候选）**：[Phase A](PARLOR_MEMORY_PHASE_A.md) 在独立 AIStore v6 增加账户／人格隔离的版本化记忆及会话归属；旧历史仅在证据完整唯一时回填，群聊保持公共结构。Memory 设置支持手动 CRUD、来源和版本；Privacy 提供当前账户独立备份／校验恢复，复用 SQLite online backup 与原生分享。删除清理版本正文和相关内部副本。八个可选 Native 方法兼容旧 Host；Phase A 单阶段没有模型记忆读取；下方 Phase B 已增加本地读取，Echo、自动提取与压缩尚未启用。Swift 编译与真机待验收。
- **本地上下文管理（Phase A/B 合并源码候选）**：[Phase B](PARLOR_MEMORY_PHASE_B.md) 将 AIStore 升级至 v7；按实际模型窗口组装摘要、待办、完整近期轮次及相关人格记忆，公共快照与私人引用独立。Parallel 冻结同轮公共输入，Discussion 继承已完成轮次；分页读取替代固定历史长度。Context 设置手动管理摘要版本与水位，备份 v2 支持引用及 ordinal 重映射；无新增推理、Echo 或远端存储。旧 Host 通过可选能力兼容；Swift 与真机验证待后续安排。
- **自动记忆批处理（Phase A/B/C 合并源码候选）**：[Phase C](PARLOR_MEMORY_PHASE_C.md) 在 AIStore v8 增加人格级模型/触发配置、任务/尝试及审核提案，默认关闭。复用 Native 传输与实际 dispatch/Usage，单人格每批合并提取和摘要；公共群聊输入不含已有私有记忆，本地分别去重与审核。新聊天抢占、未知请求不自动重发，有效缓存可零推理本地重试。独立备份 v3 保留任务和来源，恢复关闭自动处理；尚未 Swift 编译/真机验收，未接 Echo。
- **可选 Echo 共享记忆（Phase A/B/C/D 合并源码候选）**：[Phase D](PARLOR_MEMORY_PHASE_D.md) 在 AIStore v9 增加召回快照/绑定、独立权限和受控分享回执；直接复用完整 getMemoryContext 与原业务安全通道，Parallel 单次召回、Discussion 冻结，原私人记忆不共享。预览确认后提交人工 Candidate/Source，稳定 requestId 查询与重试；关闭读取撤回缓存正文，失败继续本地聊天。备份 v4 只含召回元数据，恢复关闭读写；不新增远端表、MCP 或推理请求。旧 Host/服务端可降级；尚未 Swift 编译或真机验收。

- **多人格群聊（源码候选）**：[Group Chat](PARLOR_GROUP_CHAT.md) 在既有 Native `AIRuntime`、`AIStore` 与 `ai.sqlite3` v5 内实现 2–8 人格 Parallel / Discussion；每轮原子保存一致上下文／配置快照及独立占位回答，Discussion 采用同轮并行／轮间互读的有界调度，支持插话、暂停／继续／结束与指定人格总结；新增 ai_discussions 保存预算及恢复状态。单独停止／重生成与全部取消共用既有流式传输、账户门和消息事件。`ai_personas` 支持 Sebastian 及 UUID 人格，保留默认人格与旧消息。订阅与 API 共用传输调度，模型仍在本机直连；旧 Host 经可选方法检测保留单聊。尚未 macOS 编译／真机验收。

- **会话模型选择（源码候选）**：[快捷切换](PARLOR_CONVERSATION_MODELS.md) 复用配置与传输，`ai.setConversationModel` 将账户／会话／人格的选择存入同一 AIStore v5 的 ai_conversation_models。单聊顶部显示实际模型；Parallel 切换只停止目标人格，Discussion 先暂停、从下一轮应用；历史与 retry 使用原快照。旧 Host 通过可选能力检测保留聊天，尚待原生编译／真机验收。

- **订阅接入候选**：[Provider 整合](PARLOR_SUBSCRIPTION_PROVIDER.md) 将已验证 SIWC 协议接入 `AIRuntime`，与 API 并列管理；登录按 EO 账户隔离 Keychain，经原 Bridge 调用并复用本地聊天持久化。尚未原生编译／真机验收，不代表正式发布。

- **订阅接入独立实验（历史）**：[SIWC PoC](PARLOR_SUBSCRIPTION_POC.md) 在 Debug 启动参数或显式 `subscription_poc` 本地测试包中打开原生面板，独立 Keychain／OAuth／Responses，不注册 Provider 或 Bridge。workflow 限制手动测试分支及 `local_trackers=true`；普通 Release 不含模块，正式可用性仍须原生编译及用户真机授权／推理验证。

- **空间与人格**：UI 统一为 Parlor，本地模块标识 `parlor`，继续使用 `/ai` 路径兼容旧链接。默认人格 Sebastian 由独立 [ParlorPersona](../ios/EvaOrbitHost/Sources/ParlorPersona.swift) 与账户隔离的 `ai_personas` 保存；名称、提示词、交流偏好和默认模型不绑定 Runtime。新回答保存当时的人格署名，旧历史不改写。共用 [ParlorSettings](../src/components/parlor-settings.tsx) 集中八类设置，原 `/settings/ai-connection` 兼容转入；未来记忆、群聊、工具仅说明真实边界。见 [Parlor V1](PARLOR_V1.md)。

- **Native Eva（Phase 1A）**：本地安装包通过 `host.getInfo.methods` 检测完整 `ai.*` 能力，首页悬浮入口与 `/ai` 直接使用 [NativeEvaChat](../src/components/native-eva-chat.tsx)；无该能力时提示升级本地 Host。Swift [AIRuntime](../ios/EvaOrbitHost/Sources/AIRuntime.swift) 直连 OpenAI-compatible HTTPS SSE，独立 `ai.sqlite3` 保存账户隔离的配置、会话、消息与请求用量，API Key 仅存独立 Keychain。React 复用 Hermes 消息、Markdown、输入、键盘适配与 Vintage 样式；本地模型设置不复用云端密钥。不导入旧 Hermes 历史。实现与尚待原生验收见 [Phase 1A](NATIVE_EVA_PHASE1A.md)。

- **Native-only 入口**：[ParlorActivity](../src/components/parlor-activity.tsx) 保留首页悬浮、拖动贴边与本地状态面板，不再轮询电脑或云端 Hermes。无完整 Native 能力时明确提示升级 Host，不回退到电脑 Agent。旧连接 API、通知回调和插件已从测试分支移除；服务端历史表与已应用迁移保留，见 [Native 测试发布](PARLOR_NATIVE_TEST.md)。

- **旧纸条兼容**：[EvaWorkbench](../src/components/eva-workbench.tsx)、`eva_settings`／`eva_jobs`／`eva_calls` 和原处理服务仅保留历史记录、迁移及测试兼容；新页面不挂载，旧 API 禁止触发原 AI。旧 `/ai/papers` 转至 Parlor，Home 通用 Log 保留原记录按钮。历史约定见 [后台契约](EVA_WORKBENCH.md)；快捷指令继续后置。

- **本机 AI 配置**：Parlor 设置使用 Native `ai.*` 与独立 Keychain；不调用旧在线 Provider 配置。旧在线配置底层为兼容保留，不作为 Parlor 设置入口。

- **模型目录与报价**：[AIModelCatalog](../ios/EvaOrbitHost/Sources/AIModelCatalog.swift) 解析原生直连 `GET /models`，通过可选能力 `ai.listModels` / `ai.cancelModelList` 获取与取消；旧 Host 保留手填。复用现有 URLSession、Keychain、Bridge 账户安全边界。[NativeModelPicker](../src/components/native-model-picker.tsx) 支持多关键词搜索、厂商／已选／Token 免费筛选、价格与上下文排序和分批显示。仅选中模型保存；OpenRouter 官方目录的 USD/Token 转换为 USD/百万 Token，其他未知格式不猜价，手动报价不覆盖。详见 [模型目录契约](PARLOR_MODEL_CATALOG.md)。

- **职责与入口**：[Web 入口](../src/app/ai/page.tsx)、[本地聊天入口](../src/local-trackers/native-eva-entry.tsx)、[Parlor 设置](../src/components/parlor-settings.tsx)。旧在线聊天相关代码见 [chat API](../src/app/api/ai/chat/route.ts)、[persona.ts](../src/lib/persona.ts) 和 [ai-tools.ts](../src/lib/ai-tools.ts)。
- **数据与接口**：`chat_sessions`、`chat_messages`、`ai_settings`、`ai_providers`、`ai_model_configs`；`/api/ai/*`。
- **依赖与决定**：Persona 从 SELF_PERSONA、偏好、时间与动态上下文组装；业务 Tool Calling 复用服务，Graph 负责事实召回。界面昵称/头像不改变消息 role 或 Persona；Key 归 Provider，Model 引用 Provider，密钥不发送给客户端。内置聊天工具与远程 MCP 是不同入口，勿混用旧工具名。
- **详文**：[Persona 内容](../SELF_PERSONA.md)、[README 架构与密钥](../README.md)、[部署配置](../DEPLOYMENT.md)。

Parlor 保留原聊天外观和自动分段气泡。为避免丢失设备偏好，沿用原 IndexedDB／localStorage 格式标识；这些名称不代表存在 Hermes 连接。头像与背景按账户保存在设备的 IndexedDB，选择图片时缩小后保存，打开对话时直接读取本机副本。

## Inbox

- **职责与入口**：[inbox/](../src/app/inbox/)、[inbox 服务](../src/lib/services/inbox.ts)；表 `inbox_items`，API `/api/inbox` 及 convert，MCP `inbox`。
- **依赖与决定**：待整理捕获与长期内容分开；现有 convert 目标是 Task 或旧 Memory（`memories`），不会直接生成 Memo/Graph；转换后保留原项及处理状态、目标引用。
- **契约**：[MCP 边界](../src/lib/mcp/README.md)；转换行为以服务为准。

- **本地只读**：[InboxWorkspace](../src/local-trackers/inbox-workspace.tsx) 复用 Web 列表/筛选和捕获表单，经 [InboxDataProvider](../src/components/inbox-data-context.tsx) 读取账户快照。既有纯 GET 下载最多500条，行内/Log 表单只预览，处理/归档/恢复/删除禁用；不保证完整历史。边界与回退见 [Inbox 只读阶段](INBOX_LOCAL_READONLY_POC.md)。

## Tasks

- **本地只读阶段**：[TasksContent](../src/app/tasks/tasks-content.tsx) 由 Web 路由与本地 Host 共同使用；日期、提醒和完成状态直接读取原业务投影，预览表单不完成任务、不协调提醒、不触发 EventKit。与 Projects/Lucius 共用 [WorkspaceDataProvider](../src/components/workspace-data-context.tsx) 和账户隔离快照；容量与验收见 [本地阶段](WORKSPACES_LOCAL_READONLY_POC.md)。

- **职责与入口**：[tasks/](../src/app/tasks/)、[task 服务](../src/lib/services/task.ts)；`tasks`、`task_reminders`；`/api/tasks`，MCP `task`。
- **依赖与决定**：到期日期、明确到期时间和提醒规则分别处理。完成日期使用 `completed_on`，既有 `completed_at` 兼容旧记录并供 Apple Reminders 同步。Task 服务在完成／重开时协调所属提醒，Home 按完成日期聚合。
- **详文**：[MCP Task 与 Reminder 边界](../src/lib/mcp/README.md)、[EventKit 偏好恢复](EVENTKIT_ACCOUNT_PREFERENCES.md)。

## Trackers

- **职责与入口**：[trackers/](../src/app/trackers/)、[tracker 服务](../src/lib/services/tracker.ts)；`trackers`、`tracker_fields`、`tracker_entries`、`tracker_goals`、`tracker_reminders`；`/api/trackers/*`，MCP `tracker`。
- **依赖与决定**：属性 stable key/type 保持历史语义；归档保留记录，永久删除才清理数据。旧属性 DELETE 仍为归档，永久删除需显式选择。`time_range` 是自定义属性而非主记录时间，服务端重新计算时长。提醒依赖 Notifications，记录参与 Timeline。
- **详文**：[生命周期](TRACKER_SETTINGS_LIFECYCLE.md)、[时间段属性](TRACKER_TIME_RANGE.md)、[MCP 子对象操作](../MCP.md)。
- **本地客户端**：[共享 React 入口](../src/local-trackers/)、[本地工作区](../src/local-trackers/tracker-workspace.tsx)、[持久队列与状态机](../src/lib/tracker-local-store.ts)、[协议 2](../src/lib/tracker-local-contract.ts)。Web/本地共用 [登录外观](../src/components/login-surface.tsx)、`PageHeading`、Tracker 创建/记录表单、卡片内容、时间线/筛选、洞察及 [完整设置展示](../src/app/trackers/tracker-settings-view.tsx)；页面数据适配与认证传输分别保留在 Web 与本地入口。设置编辑器由 Web 注入原表单；本地真实账户现已接入独立 Tracker 编辑副本：新建 Tracker、数值/文本属性、记录增删改与基础信息修改；已有云端记录须先完成协议2版本握手再编辑。目标/提醒与认证图片仍来自独立只读快照。本轮编辑使用 `tracker_replica_state` / `replica-v1:`，旧记录和冻结 outbox 始终隔离；可在设置暂停编辑且保留本机草稿。同一IPA在服务端就绪后自动恢复同步，详见 [Tracker 编辑阶段](TRACKER_EDITABLE_REPLICA.md)。浏览器以 IndexedDB、Host 以 SQLite 原子保存记录和 outbox，创建 Tracker 与多个字段一次提交。云端事务 RPC 与数据库行版本覆盖 Web/MCP/Native 并发写入，完整快照处理删除。Web 与本地共用分组和组内 Tracker 排序，顺序按账户保存在当前设备；属性管理、目标/提醒的本地写入迁移仍待后续阶段。范围与验收见 [Tracker Local-first PoC](TRACKER_LOCAL_FIRST_POC.md)。

## Calendar

- **来源配色**：Apple Integration 的日历来源支持跟随 Apple 原色或覆盖为 Vintage 色；Native status 可选 color → eventkit_preferences sources → 账户 EventKit binding → Calendar DTO calendarSource → Timeline metadata。复用现有偏好与来源恢复，细线和玻璃浅底在共享 Home 渲染。见 [来源偏好](EVENTKIT_ACCOUNT_PREFERENCES.md)。

- **职责与入口**：[calendar-event 服务](../src/lib/services/calendar-event.ts)、[timeline 服务](../src/lib/services/timeline.ts)、[日历解释设置](../src/app/settings/calendar-interpretation/)、[eventkit-sync.ts](../src/lib/eventkit-sync.ts)。主要 UI 在 Home。
- **数据与接口**：`calendar_events`、`eventkit_links`、`eventkit_logical_links`、`eventkit_preferences`；解释规则通过 Repository 偏好接口保存；`/api/calendar-events`、`/api/calendar-interpretation`、`/api/eventkit/*`、`/api/timeline`，MCP `calendar_event`。
- **依赖与决定**：Apple Calendar 单向导入 EO，MCP Calendar 写入只改 EO；不要套用 Apple Reminders 的同步方向。解释规则供 Sleep Window、餐次和时间线分类复用，餐次匹配结果仅派生。账户偏好和安装关联分层，重装后有歧义的列表暂停同步，不猜选。EventKit 共用分项编排、近期发现与历史重试；专用 records 接口完整分页业务记录，Reminder 原子导入依赖配套迁移，见 [同步范围与执行](APPLE_SYNC_SCOPE.md)。
- **详文**：[EventKit 偏好](EVENTKIT_ACCOUNT_PREFERENCES.md)、[Native 维护契约](IOS_NATIVE_MAINTENANCE.md)、[Sleep Window](HEALTHKIT_SLEEP.md)。

## Notifications

- **职责与入口**：[通知页](../src/app/notifications/)、[reminder 服务](../src/lib/services/reminder.ts)、[来源注册表](../src/lib/reminder-source-registry.ts)、[push/](../src/lib/push/)、[native-notifications.ts](../src/lib/native-notifications.ts)。
- **数据与接口**：`reminders`、`reminder_occurrences`、`notification_deliveries`、`push_subscriptions`、`meal_reminder_rules`、`bark_notification_settings`；`/api/reminders/*`、`/api/notifications`、`/api/push/*`；MCP `reminder`。
- **依赖与决定**：Tasks、Trackers、Cats、Subscriptions、周期用药、体重和餐次服务拥有各自提醒投影，统一层负责到期、完成、推迟与投递。启用 Bark 后使用主通道且不在失败时跨通道重复投递；保留 Apple 已负责的首次提醒归属。仅日期不能凭空生成提醒时间；即时 Lucius/Memo 通知与定时调度分开。
- **详文**：[Bark](BARK_NOTIFICATIONS.md)、[Web Push 与即时触发](../src/lib/push/README.md)、[原生通知维护](IOS_NATIVE_MAINTENANCE.md)。

## Cats

- **本地只读阶段**：[CatsWorkspace](../src/local-trackers/cats-workspace.tsx) 直接复用原版总览、猫咪时间线/健康/护理/档案、猫粮列表和详情；[CatsDataProvider](../src/components/cats-data-context.tsx) 注入账户快照的 GET 与导航，表单临时草稿及读取历史共享，保存/删除/护理完成/库存/头像写入均拦截。`/api/native/cats-readonly` 通过 Repository 白名单聚合，头像字节随快照缓存，原生 SQLite 与浏览器 IndexedDB 不触碰旧 outbox。边界、验收与发布/回退见 [Cats 只读阶段](CATS_LOCAL_READONLY_POC.md)。

- **职责与入口**：[cats/](../src/app/cats/)、[cats 服务](../src/lib/services/cats.ts)、[cat-routine.ts](../src/lib/services/cat-routine.ts)、[cat-food.ts](../src/lib/services/cat-food.ts)。
- **数据与接口**：`pets`、`cat_events`、`cat_symptoms`、`vet_visits`、`cat_medications`、`cat_measurements`、`cat_routines`、`cat_food_items`、`cat_food_purchases`；`/api/cats/*`；MCP `cat_pet`、`cat_record`、`cat_routine`。
- **周期完成一致性**：Routine 按生活日去重，护理完成记录默认只有日期。页面及 Apple 回写携带到期与完成水位，旧请求不能消费下一期。Repository 在同一事务写入护理、执行记录、周期和提醒。更正最近一期会调整按完成日期推算的下次到期，固定周期沿用原计划。撤销最近一期通过事务恢复完成前的排程及提醒状态。
- **依赖与决定**：Routine 通过 Reminder 周期执行，归档与永久删除不同；保留已生成护理记录与投递快照。猫咪删除兼容入口实际为归档。猫食品库存独立于人的 Food Library，不能合并；护理/健康事件进入 Timeline。
- **详文**：[MCP 生命周期与按 kind 字段](../src/lib/mcp/README.md)、[提醒契约](../MCP.md)。

## Relations

- **本地只读阶段**：[RelationsWorkspace](../src/local-trackers/relations-workspace.tsx) 复用原人物列表、详情和表单；[RelationsDataProvider](../src/components/relations-data-context.tsx) 注入账户快照和导航。新增 `/api/native/relations-readonly`，含认证照片、笔记、稳定 ID 分页的完整有界往来/余额校验，离线大图使用缩略副本，总快照仍限8 MiB；SQLite/IndexedDB独立缓存不触碰旧队列。边界与验证见 [Relations 本地阶段](RELATIONS_LOCAL_READONLY_POC.md)。

- **职责与入口**：[relations/](../src/app/relations/)、[relations 服务](../src/lib/services/relations.ts)；`/people` 重定向至 `/relations`。人物可选关联现有 Days 生日卡（单一日期来源，并保留未链接时的旧生日字段）；Days 预览仅取关联人物的展示名和入口，不创建回忆。
- **数据与接口**：`relation_people`、`relation_events`、`relation_event_parties`、`relation_event_items`、`relation_event_flows`、`person_memory_notes`；`/api/relations/*`；MCP `relation_person`、`relation_event`、`person_note`。
- **礼物明细**：送出时可选一位或多位收礼人，收到时选一位赠送人。多人赠礼共用每人的礼物明细，合计由每人金额乘人数，每位对方只计自己的已知金额。没有方向字段的旧礼物沿用原逐笔流向，可继续编辑。Web、本地读取和 MCP 共用同一往来模型。
- **送礼进度与多人见面**：礼物保留可选购买／送出日期和 Days 生日发生日；见面共享一条事件，收礼人必须在参与人中。关联与日期更新在同一事务完成，解除关联保留真实送出日期。待送礼物不更新最近交往；旧只读客户端下载不含新增礼物状态的兼容快照。
- **依赖与决定**：人物笔记与 Graph Entity 是独立模型，不能仅凭名称合并。交往事件参与 Timeline；代垫结清以 flow ID 执行业务操作，不使用 event ID。事件 update 现有契约要求完整输入，不能当普通 PATCH。
- **详文**：[MCP 操作与限制](../src/lib/mcp/README.md)。

## Media

- **共享与本地只读**：[MediaWorkspace](../src/local-trackers/media-workspace.tsx) 复用 Web 收藏、母作品、详情和 MediaFields；Provider 仅适配读取与导航。母作品改名保留 ID，首次完成要求日期并依赖待批准的 completion RPC 迁移。账户缓存含封面和有界完整观看历史，不改旧 outbox；限制、发布和回退见 [Media 阶段](MEDIA_LOCAL_READONLY_POC.md)。

- **职责与入口**：[media/](../src/app/media/)、[media 服务](../src/lib/services/media.ts)；`media_items`、`media_series`、`media_viewings`；`/api/media/*`，MCP `media`、`media_series`。
- **依赖与决定**：收藏条目、系列和多次观看历史分别保存；封面由 [media-cover 服务](../src/lib/services/media-cover.ts) 管理，不把资源文件内嵌进备份 JSON。
- **详文**：[备份边界](DATA_BACKUP.md)、[MCP action schema](../MCP.md)。

## Subscriptions

- **本地订阅**：[SubscriptionsWorkspace](../src/local-trackers/subscriptions-workspace.tsx) 共用 Overview／Trends／Library、轮播、时间线、日期调整、详情及表单，复用分区手势。`SubscriptionsDataProvider` 注入账户快照 GET、本地导航与订阅／软件图标字节；`/api/native/subscriptions-readonly` 仅通过 Repository 白名单读取，不补记自动付款。缓存支持离线查看；写操作沿用账户绑定在线通道，不进入 outbox。容量与历史阶段见 [本地订阅](SUBSCRIPTIONS_LOCAL_READONLY_POC.md)。

- **职责与入口**：[subscriptions/](../src/app/subscriptions/)、[subscription 服务](../src/lib/services/subscription.ts)；`subscriptions`、`subscription_payments`、`subscription_price_changes`；`/api/subscriptions/*`，MCP `subscription`。
- **手动续期会员**：`mode=manual` 以 `expires_on` 管理权益，购买元数据与幂等标识存入原付款表，通过 `/api/subscriptions/:id/purchases`／MCP `record_purchase` 幂等、原子记录实际付款与有效期；不进入自动补账、固定周期推进或未来确定支出。截止日含当天，已到期为派生状态，生命周期仍保留 Active／Paused／Ended。Web／本地共享表单和展示；详见 [手动续期会员](SUBSCRIPTIONS_MANUAL_MEMBERSHIP.md)。
- **续费时间线**：总览保留品牌卡片，补充未来 30 天及未处理计划、已记录付款；日期调整复用订阅 PATCH，不补记被调整的旧计划，提醒跟随新日期，已有付款不改写。
- **软件库（Web／本地）**：`/subscriptions/library` 使用独立 `software_library` 表记录软件、自定义图标、平台、授权／获取方式及来源链接，手机四列图标网格与共享详情表单；`/api/subscriptions/library/*` 走账户隔离 Repository，纳入备份。可选另一语言名称参与搜索，iOS 支持 CN／US 多选，兼容旧缓存；可选实际购买金额／币种复用获取日期，独立按币种汇总一次性费用（未知与零元分开），不进入订阅付款、续费或预测；MCP `software_library` 复用同一服务。本地快照通过可选 `library`／`libraryIconSources` 扩展兼容旧缓存，最多 500 个软件，与订阅合计不超过 8 MiB；写入及图标上传复用 `business.request`。旧预览地址重定向至正式页。
- **依赖与决定**：自动续费的读取可补记付款并推进续费日，不视为纯无副作用查询；手工付款、跳过与启停走业务服务。提醒投影由订阅服务维护，付款参与 Timeline。历史实际付款日可通过 `/api/subscriptions/:id/payments/:paymentId` PATCH／MCP `subscription.update_payment_date` 修正，保留账期归属、金额、币种、备注，不推进固定续费日；Web／本地共享日期表单。
- **详文**：[MCP 读取副作用](../src/lib/mcp/README.md)、[通知通道](BARK_NOTIFICATIONS.md)。

- **续费时间线（Web）**：总览展示未来30天、未处理计划及已有付款；时间线与详情页可调整下次续费日期，沿用订阅PATCH和提醒投影，不补记被调整的旧计划，不改写付款历史。
- **软件库（Web／本地共享界面）**：`/subscriptions/library` 使用独立 `software_library` 表记录软件、自定义图标、平台、授权／获取方式及来源链接，手机四列图标网格与详情表单，Overview／Trends／Library 分区导航；`/api/subscriptions/library/*` 走账户隔离 Repository，纳入备份。可选另一语言名称参与搜索，iOS 支持 CN／US 多选，兼容旧缓存；可选实际购买金额／币种复用获取日期，独立按币种汇总一次性费用（未知与零元分开），不进入订阅付款、续费或预测；MCP `software_library` 复用同一服务。共享 `SubscriptionsDataProvider` 与账户请求上下文默认保持 Web 行为，本地分支注入导航、快照及在线写入。`/api/native/subscriptions-readonly` 可选增加 `library`／`libraryIconSources`，兼容旧缓存，最多 500 个软件，全部快照合计仍限 8 MiB；旧预览地址重定向至正式页。本地新界面需后续更新前端包。

## Projects

- **本地只读阶段**：原项目列表、详情、事项详情和表单由 [ReadOnlyWorkspace](../src/local-trackers/read-only-workspace.tsx) 注入读取与导航，保留 Done/Verified 和生命周期差异；不创建或修改事项。与 Tasks 共用 `/api/native/workspace-readonly/:kind` 与独立缓存，见 [阶段说明](WORKSPACES_LOCAL_READONLY_POC.md)。

- **职责与入口**：[projects/](../src/app/projects/)、[project 服务](../src/lib/services/project.ts)；`projects`、`project_items`；`/api/projects`、`/api/project-items`，MCP `project`、`project_item`。
- **依赖与决定**：这里管理当前开发事项、模块、状态、结果和下一步；索引不替代进度系统。`done` 与 `verified` 分开，生命周期时间由服务端维护；写回须保留不相关内容并复用既有事项。
- **详文**：[AGENTS 的 Project 写回规则](../AGENTS.md)、[MCP 通用契约](../MCP.md)。

## Chronicle

- **职责与入口**：[chronicle/](../src/app/chronicle/)、[chronicle 服务](../src/lib/services/chronicle.ts)；`chronicle_entries`；`/api/chronicle`，MCP `chronicle`。
- **依赖与决定**：纪事保存 date、标题、Markdown 正文和来源；与 Home 今日一记、Memo 各有数据表及服务，修改时不要按“都是日记”互相替换。
- **契约**：[MCP](../MCP.md)；字段与校验以 [chronicle.ts](../src/lib/chronicle.ts) 为准。

- **历史浏览**：Web 与本地列表每批加载 50 篇，在列表底部追加，按日期和 ID 倒序，通过 `before=YYYY-MM-DD:ID` 继续读取。查询支持年月、日期和文本。本地联网时可读取更早的纪事，离线浏览仍受下载范围限制。
- **共享/本地只读**：[ChronicleWorkspace](../src/local-trackers/chronicle-workspace.tsx) 通过 [ChronicleDataProvider](../src/components/chronicle-data-context.tsx) 复用原版列表、详情与 [ChronicleEditor](../src/app/chronicle/chronicle-editor.tsx)。既有纯 GET 下载最近 100 篇至账户隔离缓存；表单只预览、不写入 outbox。排版、阅读宽度及预览改进同时作用于 Web 和 Host。范围、媒体限制与回退见 [Chronicle 只读阶段](CHRONICLE_LOCAL_READONLY_POC.md)。

## Insights

- **唯一入口**：MCP `insight_context` 仅支持 get，ID 为 `yesterday`、`day/YYYY-MM-DD`，限已经结束的上海自然日。[Context service](../src/lib/services/insight-context.ts) 经独立只读 Repository 白名单读取原始业务记录；保留 7/30 天基线、证据、覆盖限制、Tracker 统计与营养估算，不执行补账、同步或写入。
- **移除范围**：Web／本地版报告页面、侧栏／空间菜单入口、展示组件与 `/api/insights` 系列接口已移除，生产 MCP 不再注册 `insight_run`、`insight_report`。Context 不再查询报告表；兼容字段 `related_reports` 为空数组。Tracker 自身的 Insights 图表保留。
- **兼容与清理**：旧表、Repository 和内部报告服务仅保留迁移／备份兼容及历史契约测试；[停用迁移](../supabase/migrations/202610290001_insight_retirement.sql) 撤销旧报告 RPC 的客户端执行权，阻止旧客户端和 Agent 重建报告。旧数据通过 [账户限定清理](../scripts/purge-insight-reports.sql) 删除，不在通用迁移中跨账户清空。详见 [Context 口径](INSIGHTS_CONTEXT.md)。

## MCP

- [iOS 快捷指令采集契约](IOS_SHORTCUTS_CAPTURE.md) 仅供隔离测试，未开放路由或签发权限。

- **职责与入口**：[route.ts](../src/app/api/mcp/route.ts)、[server.ts](../src/lib/mcp/server.ts)、[resource-registry.ts](../src/lib/mcp/resource-registry.ts)、[服务适配](../src/lib/mcp/resource-registry.server.ts)。
- **数据与接口**：[AI 访问管理](../src/app/settings/ai-access/) 管理账户内每个 OAuth 连接的权限、暂停、撤销和审计。OAuth 身份经请求级授权后，通过受控的 Data API 通道进入当前用户 Repository。Projects、Tracker、Inbox 的对象范围在读取时生效，外部 OAuth 凭据直连 Data API、RPC 与受保护 Storage 被拒绝。
- **依赖与决定**：只注册八个通用工具，资源逐个显式注册，禁止任意表 CRUD。能力、字段、actions 和更新模式由 registry 决定；新增业务表不等于自动开放 MCP。检索不授权持久写入；个人记忆须有用户明确请求。
- **详文**：[AI 访问与发布顺序](AGENT_ACCESS.md)、[远程 MCP 配置与契约](../MCP.md)、[服务边界与兼容限制](../src/lib/mcp/README.md)。

## Native

- **Apple 读取与续传**：[范围契约](APPLE_SYNC_SCOPE.md)、[JS 日期口径](../src/lib/apple-read-scope.ts)、[账户／安装隔离断点](../src/lib/eventkit-work-state.ts)。EventKit 近期优先、历史有限批次推进，完整身份索引用于防重；Native HealthKit 按统一日期下界读取，睡眠按醒来日期保留完整一晚。

- **手机页面热更新**：[同网 HTTPS 开发配置](IOS_PHONE_PREVIEW.md) 复用已有 Debug 固定开发源；workflow 的 `tracker_development_url` 非空时仅允许本地 Debug 包，空值保持 Release/包内资源。Vite 显式配置证书后开放局域网 HTTPS/WSS，日用默认仍为 loopback。原 Bridge 白名单、Bundle ID、数据和签名安装链保留。
- **本地主用版收尾候选**：[LocalNativeIntegrations](../src/local-trackers/native-integrations.tsx) 只注入原生调用与 [原生 API 适配](../src/lib/native-api.ts)，复用 EventKit/通知/健康协调规则；`native.invoke`/`native.api` 验证主账号，测试账号禁止系统写入。共享 [native-routes.json](../src/lib/native-routes.json) 控制配套接口，不使用全局 fetch 替换，也不增加业务离线写队列。设置直接复用原版控件；原生结果刷新本地页面，账户切换停止旧校准。服务端 session/主账号开关与 IPA 分别发布，实际结果见 [在线业务层](LOCAL_ONLINE_BUSINESS.md)。

- **主用本地版候选**：Tracker 高级配置共享 `TrackerDetailContent`，在线业务账户通道由独立正式账户开关控制；会话过期弹层保留草稿。`navigation.openNativeSettings` 复用三项在线系统设置，账户锁定、Cookie 隔离、测试账户禁止；本地自动系统同步与真机验收尚未完成。详见 [在线业务层](LOCAL_ONLINE_BUSINESS.md)。

- **Tracker 只读验收边界**：`tracker-readonly.ts` 验证生产 GET 快照，`local-trackers/platform.ts` 和 Native bridge 的旧 commit/sync 通道继续关闭；独立编辑副本只放行新冻结队列，见 [编辑阶段](TRACKER_EDITABLE_REPLICA.md)；原生 SQLite 的独立 `tracker_readonly_cache` 不替换旧 state/outbox。`trackers.acceptanceStatus` 执行含 WAL 的自动 SQLite backup 与 quick_check。正式双向写入仍以单独批准的协议 2 部署为前提，参见 [验收记录](TRACKER_POC_VALIDATION.md)。

- **职责与入口**：[ios/EvaOrbitHost](../ios/EvaOrbitHost/)、[桥接](../src/lib/native-bridge.ts)、[同步服务](../src/lib/native-sync-service.ts)、[同步契约](../src/lib/native-sync-contract.ts)、[EventKit 自动同步](../src/lib/eventkit-auto-sync.ts)。
- **数据与接口**：`native_devices`、`native_sync_mutations`，以及 HealthKit / EventKit 各自的样本、回执与映射表；`/api/native/*`、`/api/healthkit/energy/ingest`、`/api/eventkit/*`。
- **依赖与决定**：Web 主体仍部署在 Vercel；普通 Host 加载线上页面，独立 Tracker PoC 模式加载安装包 React 资源，并经原生 SQLite/受限 bridge 读写本地业务副本。独立 SwiftUI 工程已废弃。`/api/native/sync` 使用协议 2 的 Tracker 事务同步，旧协议写入停用；HealthKit、EventKit、原生通知继续遵循各自契约。保留已验证的 macOS CI ad-hoc IPA → patched xtool → Personal Team 重签 → Windows/WSL 安装链。

- **职责与入口**：[ios/EvaOrbitHost](../ios/EvaOrbitHost/)、[桥接](../src/lib/native-bridge.ts)、[同步服务](../src/lib/native-sync-service.ts)、[Tracker 协议2](../src/lib/tracker-local-contract.ts)、[EventKit 自动同步](../src/lib/eventkit-auto-sync.ts)。旧 [协议1](../src/lib/native-sync-contract.ts) 仅保留兼容代码，不再连接生产同步路由。
- **数据与接口**：`native_devices`、`tracker_sync_receipts`、`tracker_sync_heads` 与 Tracker 行版本，以及 HealthKit / EventKit 各自样本、回执与映射表；`/api/native/sync` 使用原子 RPC，`/api/native/*-readonly` 使用各模块只读 Repository 白名单；旧 `native_sync_mutations` 保留。在线配置会话声明及账户头保护见 [main 整合说明](NATIVE_API_MAIN_RELEASE.md)。
- **依赖与决定**：Web 主体仍部署在 Vercel，Host 用 WKWebView 提供原生能力；设备本地 outbox/幂等与账户数据隔离。HealthKit、EventKit、原生通知分别遵循各自授权及同步契约，网页缓存不能替代设备状态。保留已验证的 macOS CI ad-hoc IPA → patched xtool → Personal Team 重签 → Windows/WSL 安装链。
- **详文**：涉及本节改动先完整阅读 [维护契约](IOS_NATIVE_MAINTENANCE.md)，再按需看 [Host Runbook](IOS_NATIVE_HOST.md)、[安装简版](IOS_IPA_INSTALL_QUICKSTART.md)、[Sleep](HEALTHKIT_SLEEP.md)、[体重合并](HEALTHKIT_WEIGHT_MERGE.md)、[EventKit 偏好](EVENTKIT_ACCOUNT_PREFERENCES.md)。
