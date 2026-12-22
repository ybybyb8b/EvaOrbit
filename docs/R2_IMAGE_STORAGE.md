# EvaOrbit 图片存储 R2

## 发布顺序
- R2 使用私有 Standard 桶。服务端环境变量：R2_ENDPOINT（完整 S3 endpoint）、R2_BUCKET、R2_ACCESS_KEY_ID、R2_SECRET_ACCESS_KEY。不要把密钥写入 Git、客户端或日志。
- 使用仅限该桶的对象读写密钥。CORS 限制正式 Web origin 的 GET/HEAD/PUT，Content-Type。原生 WebView 如果直传不可用则使用现有账户绑定请求桥接的 2MiB 分块上传，避免 Vercel 4.5MB 限制。
- 建议 R2 Lifecycle 添加规则：只对 `staging/` 前缀在 1 天后过期。不要在全部对象上设置过期。
- **先应用 202612220002_r2_day_background.sql 与 202612220003_journal_documents.sql**，再发布 Web。数据库结构不新增表；日期背景支持 R2 引用，并继续接受老图；日记使用旧表新增的独立 JSON 字段，不改变今日一句。确认 Web 实际生成私有签名和上传、读取、备份（假图），之后再执行正式迁移，最后打包 IPA，不跳过真实 iPhone 验收。

## 图片规则
- Days 回忆照片：最大 32 MiB，JPEG/PNG/WebP 原始字节独立保留，480px 缩略图进入列表和离线缓存；放大时按需申请 120 秒私有 GET 地址。R2 Key 使用 SHA-256，数据库只保存 `r2-day:<hash>.<ext>`。
- 日期背景：R2 模式目标 400 KiB/长边 2000px，上限 500 KiB；本地旧模式继续保留 100KB 限制。裁剪和位置属于原来的日期记录。
- 人物照片、猫咪头像、封面、软件图标等保持各自已有业务对象路径；后台改用 R2，读取时仅在明确 404 时退回 Supabase，绝不把超时/权限失败当作不存在。人物详情在线读取更清晰的预览，离线仍只保留缩略图。其他图标不无故增大。
- 完成上传但取消表单可能留有孤立原图；不自动清理可能仍被其他记录引用的内容地址。未来可按引用快照做独立 GC，先报告再删除。
- 不恢复已经压缩损失的细节。已有图按原有字节复制。

## 正式迁移（仅已认证的所有者）
- 首先完成完整业务备份，保存 ZIP/加密 .eobak，并验证可读。
- GET /api/r2-migration 返回账户内现有记忆、背景及 Supabase 图片的迁移清单。不返回图片字节/密钥。
- 逐条 POST：`{action:"copy-file",bucket,name}`，源和目标按 SHA-256 逐字节比较；不同的目标绝不覆盖。
- 逐条 POST：`{action:"move-memory",id,hash}`、`{action:"move-background",id,hash}`，先写并回读 R2 原图与缩略图，再通过数据库函数比较旧值并更新对应记录；任何冲突保留原记录。
- 再次 GET 清单，核对剩余内联图；有冲突时预览后重试，不能覆盖并发编辑。
- Web 和手机实际核验；重新生成完整备份。所有绑定图片来自 R2/旧 Storage 的统一读取层。Days 原图、缩略图作为 `r2-days` 文件记录归档；必须存在各个引用并验证原图哈希。
- 只有用户确认旧 Storage 可释放后，逐条 POST `{action:"verify-file",bucket,name}` 获得 matches 与 hash，再 POST `{action:"clear-file",bucket,name,confirmHash:hash}`。重复校验失败不删除。非图片附件仍留在 Supabase。
- 备份云端恢复仅支持独立的 `eo-restore-<target UUID>` R2 桶，使用四个 EVAORBIT_RESTORE_R2_* 环境变量；不会触及正式桶。离线恢复从显式隔离的 EVAORBIT_RESTORED_FILES_DIR 读取原图。
- 真机编辑的照片裁剪原图选择问题与存储迁移不同，需 iPhone 实测确认。

## 验证
本地模拟 R2 使用假 token 和内存对象；不读取或写入真实数据。运行 `node --test src/lib/r2-store.test.ts src/lib/day-r2-assets.test.ts src/lib/r2-migration.test.ts`，以及现有 Days、备份、数据库测试。

## 日记发布验收补充
- 浏览器隔离库已验证图片日记保存、重新打开、查看大图；验证训练、往来原记录精确跳转、跨日 Timeline、Apple Music 与 Spotify 公共链接的实际封面与元数据。正式 Web 先用测试图片校验 R2 私有直传和原图签名读取，确认备份完整再迁移旧图。
- iPhone 新版验收日记工具栏跟随键盘、时间选择、Apple Music/Spotify 外部跳转、HEIC/已裁剪照片原图读取。
- Apple Health 同一天一条即时情绪和一条全天心情，读取后分别保留原始 score、valenceCode、moodKind、标签及因素；只有选择的那条记录才进入日记。Apple 来源没有精力字段，不能默认中性。空读取不能诊断权限被拒绝。手动 7×5 点位和中文标签重开核验；不进行自动健康写回。
