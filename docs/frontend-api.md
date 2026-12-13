# 四个栏目与前端接口

Astro 生成静态页面，Cloudflare Worker 负责提供页面和资源，数据接口由独立后台提供。类型、请求与超时处理见 `src/lib/section-api.ts`。

## Cloudflare Workers 部署

在前端仓库根目录运行 `pnpm build`，部署命令为 `npx wrangler deploy`。使用 Workers Builds 时根目录设为 `/`。不要仅上传 `dist/`，否则不会带上 `worker/index.ts`，也不能在控制台添加绑定。

首次部署不需要预先绑定资源。静态文件优先由 Cloudflare 提供，未命中的请求由 Worker 交给 `ASSETS`，保留原有的 404 行为。`wrangler.jsonc` 通过实验性的 `unsafe.metadata.keep_bindings` 请求保留控制台配置的服务、KV、D1、R2、变量和密钥。本项目的 `DB`、`BUCKET` 和 `ADMIN` 只需配置在后台，不要在前端重复绑定。

## 配置

默认不配置 `API_URL`，博客、相册、云盘使用本地公开素材；邮箱显示虚构来信，只在组件内存中保存操作，不提供发送按钮。离开邮箱或刷新即清空。

联调时，在项目根目录 `.env` 中设置以下变量，重启 `pnpm dev`。发布时在前端项目的构建变量中设置 `API_URL`，修改后重新构建。仅设置 Worker 运行时变量不会改变已生成的页面：

```dotenv
API_URL=http://127.0.0.1:8787/api
```

线上设置 `API_URL=https://admin.example.com/api`，同源代理可用 `/api`。该变量会进入浏览器，不能包含令牌、密码或私钥。下表路径均相对此前缀，例如实际请求为 `/api/posts?lang=zh-CN`。前端不创建这些路由。

## 请求约定

- 数据请求仅在浏览器执行。GET 成功直接返回 JSON，列表返回数组，不包裹 `data`；无结果返回空数组。写入发送 `application/json`，成功接受任意 2xx，建议 204。
- 请求携带当前会话 Cookie（`credentials: include`），优先同源。跨域时，API 需允许实际页面来源和凭据。私人邮箱的登录和访问控制由服务端负责，前端不保存凭据、不持久化邮件。
- 未登录或无访问权限返回 401 或 403，不重定向为 HTML。请求超时为 12 秒，读取失败提供手动重试，不会回退到演示数据。写操作不自动重试，失败保留编辑内容。
- 公开页面 `lang` 为 `zh-CN` 或 `en`。`slug` 和邮件 `id` 均为稳定且唯一的单段标识符。文字、文章段落和邮件正文均按纯文本显示。

| 方法 | 路径 | 数据格式 |
| --- | --- | --- |
| GET | `/posts?lang=zh-CN` | `PostSummary[]`，按日期降序 |
| GET | `/posts/{slug}?lang=zh-CN` | `Article`，摘要字段加 `paragraphs: string[]` |
| GET | `/gallery?lang=zh-CN` | `Photo[]`，原图宽高单位为像素 |
| GET | `/drive?lang=zh-CN` | `Drive`，根目录文件和一级文件夹 |
| GET | `/mail/messages` | `MailItem[]`，当前用户的邮件，含正文和草稿，按时间降序 |
| PATCH | `/mail/messages/{id}` | 只提交变化字段：`unread`、`starred`、`folder`、`draft` |
| POST | `/mail/messages/{id}/reply` | `{"text":"回复正文"}`。成功后清空该邮件的回复草稿 |

## 响应示例

博客列表项（详情增加 `paragraphs`，一项一段）。接口模式下，中文阅读地址为 `/blog/read/?slug=sky`，英文为 `/blog/read/en/?slug=sky`，不需要预生成远端文章路径。

```json
{"slug":"sky","title":"给天空留一点位置","date":"2026-12-08","category":"随笔","minutes":1}
```

相册列表项。`collection` 用于分组，图片按返回顺序排列。

```json
{"title":"蓝天下的两个人","src":"/images/travel/a70fb1.jpg","width":1680,"height":1200,"collection":"彩色插画"}
```

云盘。`bytes` 为实际字节数；`preview` 可选，仅提供图片预览地址。没有预览时点击文件直接下载。媒体地址使用站点根路径或完整 HTTP(S) URL。跨域下载需由文件服务设置附件响应头。

```json
{
  "folders": [{"name":"插画","files":[{"name":"蓝天.jpg","bytes":305115,"url":"/images/travel/a70fb1.jpg","preview":"/images/travel/a70fb1.jpg"}]}],
  "files": []
}
```

邮箱列表项。同一发件人可以有多封邮件，按 `id` 操作。`folder` 仅为 `inbox`、`archive` 或 `trash`；星标、未读、草稿和可选 `label` 为独立属性，筛选和搜索在浏览器内完成。

```json
{
  "id":"m1","sender":"Lin Xia","address":"lin@example.com","date":"2026-12-12T10:24:00+08:00",
  "subject":"画集","body":"第一段。\n\n第二段。","folder":"inbox","label":"插画",
  "unread":true,"starred":false,"draft":""
}
```

打开未读邮件发送 `{"unread":false}`；归档、移入回收站和恢复分别使用 `{"folder":"archive"}`、`{"folder":"trash"}`、`{"folder":"inbox"}`。保存草稿发送 `{"draft":"正文"}`，丢弃时传空字符串。不执行永久删除。
