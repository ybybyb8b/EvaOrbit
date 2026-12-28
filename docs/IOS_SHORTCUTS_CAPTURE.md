# iOS 快捷指令采集契约 · Project #81

**仅通过隔离测试，尚未接入 iPhone。** 复用现有 POST /api/mcp 的 eo_create。没有新建 HTTP 路由、签发令牌或改动权限。下列 .invalid 域名和凭证均为占位符。仓库根目录执行以下命令即可离线验证请求体和权限规则。

```powershell
node --test scripts/ios-shortcuts-contract.test.mjs scripts/ios-shortcuts-mcp.test.mjs
```

## 「获取 URL 内容」配置

1. 每条指令只做一种新增。前提是有能安全获取、刷新和撤销凭证的独立 OAuth 连接，并在 EvaOrbit 的 AI 访问管理中仅授权对应的 inbox:create、echo:create 或 task:create。没有这种连接时只做上述本机测试。不要复制现有 ChatGPT 连接令牌、网页 Cookie、HealthKit、定时任务或管理凭证。不要把密钥明文保存在可分享的指令里。
2. 使用「询问输入」取得文字，再用「词典」构建下面的完整 JSON。params、arguments 与 data 都是嵌套词典。日期、时间、UUID 都是文本。每次新采集使用新的 UUID v4，同时填入 id 和 params.arguments.request_id。同一请求超时后保留原 UUID 和原内容。下面三个固定编号仅供测试。
3. 「获取 URL 内容」使用已核验的 HTTPS 地址，例为 `https://evaorbit.invalid/api/mcp`。方法选 POST，正文选 JSON，按示例逐层填写。不要把整个 JSON 作为单个字符串。设置以下标头。

```text
Authorization: Bearer <仅限本资源新增的短期访问凭证>
Content-Type: application/json
Accept: application/json, text/event-stream
MCP-Protocol-Version: 2025-11-25
```

### 收件箱

```json
{"jsonrpc":"2.0","id":"0dec6c50-2a82-4fc3-b706-fba25fe935d1","method":"tools/call","params":{"name":"eo_create","arguments":{"resource":"inbox","request_id":"0dec6c50-2a82-4fc3-b706-fba25fe935d1","data":{"content":"示例素材待整理"}}}}
```

### Memo（资源名 echo）

```json
{"jsonrpc":"2.0","id":"20dffe6d-e78f-441d-88fc-076014044ecb","method":"tools/call","params":{"name":"eo_create","arguments":{"resource":"echo","request_id":"20dffe6d-e78f-441d-88fc-076014044ecb","data":{"title":"示例笔记","content":"这里放输入的正文"}}}}
```

### 任务

```json
{"jsonrpc":"2.0","id":"6ed0e3b3-8788-43cb-bd6b-391dcca53aca","method":"tools/call","params":{"name":"eo_create","arguments":{"resource":"task","request_id":"6ed0e3b3-8788-43cb-bd6b-391dcca53aca","data":{"title":"整理示例文件","notes":"只保留最新版本","due_date":"2028-02-29","due_time":"09:30"}}}}
```

4. 若收到 JSON，使用「获取词典值」。若收到 event-stream 文本，按行拆分，取唯一以 `data:` 开头的 JSON 行，移除前缀后转成词典。无法可靠解析则显示「结果未确认」，不要显示原文。真机处理事件流的能力尚未验证。
5. 先核对 JSON-RPC id，确认没有 error 和 result.isError，并检查 result.structuredContent.resource 与请求一致。item.id 为正整数时显示「已记录」。若 replayed 为 true 且 request_id 一致则显示「已处理」。401、403 时停止并检查授权。其他情况显示「结果未确认」，保留原编号，不自动换新编号重试。服务响应可能含创建的正文，勿展示或写入日志。

## 实际权限与重试边界

- [Web 会话](../src/lib/supabase/proxy.ts#L32) 与 [MCP OAuth](../src/lib/mcp-oauth.ts#L153) 相互隔离。后者还会检查[连接状态和资源权限](../src/lib/mcp/server.ts#L63)。[策略](../src/lib/mcp/agent-policy.ts#L38) 将 memo 映射到 echo。权限限制到资源和操作，不能将本地词典的字段限制视为服务端新增授权策略。
- [写入回执](../src/lib/mcp/server.ts#L76) 对 Inbox 使用专用路径，对其余写入先声明 request_id 再写入，最后标记成功。回执未确认时不能保证重试一定成功。测试通过现有 MCP 处理器及临时 SQLite 验证三种请求，单独验证权限策略，不涉及真实 OAuth、生产回执、RLS 或跨实例竞争。
- tracker、reminder、Siri、分享入口和 App Intents 未接入。

## 内部测试输入

以下是 [shortcutMcpBody](../src/lib/ios-shortcuts-contract.ts) 的输入，转换后才是上面的完整请求。请勿将这些简写直接发送给 MCP。

### 收件箱

```json
{"request_id":"0dec6c50-2a82-4fc3-b706-fba25fe935d1","resource":"inbox","data":{"content":"示例素材待整理"}}
```

### Memo

```json
{"request_id":"20dffe6d-e78f-441d-88fc-076014044ecb","resource":"memo","data":{"title":"示例笔记","content":"这里放输入的正文"}}
```

### 任务

```json
{"request_id":"6ed0e3b3-8788-43cb-bd6b-391dcca53aca","resource":"task","data":{"title":"整理示例文件","notes":"只保留最新版本","due_date":"2028-02-29","due_time":"09:30"}}
```

任务沿用 Asia/Shanghai，截止时间必须带日期，不自动创建提醒。仅限 16 KiB UTF-8 JSON。收件箱正文最多 10000 字符，Memo 标题最多 300 字符，任务标题最多 160 字符、备注最多 2000 字符。额外字段、空文本、错误日期和非法时间均被拒绝。

## 仅限隔离模拟的响应

以下状态码只适用于 evaluateShortcutRequest 模拟适配器。它没有线上路由。内存 SQLite 模拟账户与请求编号的原子回执，不代表线上 MCP 的 HTTP 状态或事务保证。

响应仅含 ok 和 code，使用 Cache-Control no-store。所有失败均为 ok=false。

| HTTP | code | 处理 |
|---|---|---|
| 201 | created | 已新增 |
| 200 | duplicate | 同账户同编号且规范化内容相同，已处理 |
| 400 | invalid_request / invalid_input | 检查地址、Cookie、JSON 和字段 |
| 401 / 403 | unauthorized / forbidden | 验证授权或资源范围，停止自动重试 |
| 405 / 413 / 415 | method_not_allowed / too_large / unsupported_media_type | 检查 POST、字节数和 JSON 类型 |
| 409 | request_id_conflict | 同一编号已用于其他内容，停止并核对 |
| 503 | not_configured / unavailable | 未装配时停用。暂时失败只可用相同编号重试 |
