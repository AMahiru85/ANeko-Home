# 前端接口文档

前端在构建时读取 `API_URL`，默认请求同源的 `/api`。请求实现与数据类型见 [`src/lib/api.ts`](../src/lib/api.ts)。

## Cloudflare Workers 部署

构建和部署命令：

```sh
pnpm build
npx wrangler deploy
```

在 Workers 中，以仓库根目录作为工作目录，分别配置上述构建和部署命令。在 Cloudflare 的「域和路由」中添加以下路由。

| 路由 | Worker |
| --- | --- |
| `example.com/*` | `aneko-home` |
| `example.com/admin/*` | `aneko-home-admin-worker` |
| `example.com/api/*` | `aneko-home-admin-worker` |

在 Worker 中绑定 D1（`DB`）和 R2（`BUCKET`）。首次访问 `/admin/` 时，会自动初始化 D1 表。使用 `GET /api/health` 检查 API 路由。

公开 API 部署在独立域名时，构建前将 `API_URL` 设为完整前缀（如 `https://api.example.com/api`），并将后台的 `SITE_ORIGIN` 设为前端来源（如 `https://example.com`）。

## 请求约定

- 接口表中的路径相对于 `API_URL`，例如 `GET /api/posts?lang=zh-CN`。`lang` 使用 `zh-CN` 或 `en`。
- 数据读取接口直接返回 JSON 对象或数组。写入请求使用 `Content-Type: application/json`，下文写入接口成功时返回 `204 No Content`。
- 请求携带会话 Cookie（`credentials: include`）。需要登录时返回 `401`，访问被拒绝返回 `403`。请求超时为 12 秒；邮箱接口为 32 秒。

## 公开接口

| 方法 | 路径 | 响应 |
| --- | --- | --- |
| `GET` | `/posts?lang={lang}` | 文章摘要数组，按日期降序。摘要字段为 `slug`、`title`、`date`（`YYYY-MM-DD`）、`category`、`minutes`（阅读分钟数）。 |
| `GET` | `/posts/{slug}?lang={lang}&format=markdown` | 文章摘要及 `body`（Markdown 原文）。前端兼容旧版 `paragraphs` 数组。 |
| `GET` | `/gallery?lang={lang}` | 照片数组。字段为 `title`、`src`、`width`、`height` 和 `collection`。宽高以像素计，`collection` 用于分组。 |
| `GET` | `/drive?lang={lang}` | `{ files, folders }`，分别为根目录文件和一级文件夹。每个文件夹包含 `name` 和 `files`。 |

云盘文件包含 `name`、`url`（下载地址）、`bytes`（字节数）和可选的 `preview`（图片预览地址）。相册和云盘的媒体地址使用站点根路径或完整 HTTP(S) URL；后台文件路由 `/api/files/{id}` 默认下载，带 `?preview=1` 时提供图片预览。

文章阅读地址为 `/blog/read/?slug={slug}`，英文版为 `/blog/read/en/?slug={slug}`。

## 邮箱接口

在同域的 `/admin/` 登录后，通过 `/mail/` 访问私人邮箱。IMAP 和 SMTP 连接在后台「邮箱设置」中维护。

| 方法 | 路径 | 请求或响应 |
| --- | --- | --- |
| `GET` | `/mail/settings` | `{ canSend: boolean }`，表示当前是否可发信。 |
| `GET` | `/mail/messages` | 邮件数组，按时间降序。 |
| `GET` | `/mail/messages/{id}` | `{ body: string }`，纯文本正文。 |
| `PATCH` | `/mail/messages/{id}` | 提交需要更新的字段：`unread`、`starred`、`folder` 或 `draft`。 |
| `POST` | `/mail/messages/{id}/reply` | `{"text":"回复正文"}`。 |
| `POST` | `/mail/compose` | `{"to":"user@example.com","subject":"主题","text":"正文"}`。 |

邮件以 `id` 标识，包含 `sender`、`address`、`date`、`subject`、`body`、`folder`、`unread`、`starred`、`draft` 和可选的 `label`。列表项标记 `bodyPending: true` 时，打开邮件后再读取正文。

`folder` 取值为 `inbox`、`archive` 或 `trash`；移动 IMAP 邮件后重新读取列表以取得当前 ID。`draft` 为回复草稿，传空字符串清除。

## 博客 Markdown

同域预览页 `/blog/preview/` 与阅读页共用渲染器。

GitHub 卡片独占一行，提示框类型为 `note`、`tip`、`important`、`warning`、`caution`，也支持 GitHub 风格的 `> [!TIP]`。

````markdown
::github{repo="saicaca/fuwari"}

:::tip[提示标题]
点击查看 :spoiler[隐藏内容]。
:::

```js title="hello.js"
console.log('Hello');
```
````
