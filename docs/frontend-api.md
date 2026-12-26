# 四个栏目与前端接口

Astro 生成静态页面，Cloudflare Worker 负责提供页面和资源，数据接口由独立后台提供。类型、请求与超时处理见 `src/lib/section-api.ts`。

## Cloudflare Workers 部署

在前端仓库根目录运行 `pnpm build`，部署命令为 `npx wrangler deploy`。使用 Workers Builds 时根目录设为 `/`。不要仅上传 `dist/`，否则不会带上 `worker/index.ts`，也不能在控制台添加绑定。

前后端独立部署到同一个域名。将 `example.com` 换成已开启 Cloudflare 代理的实际域名，在两个 Worker 的「设置 → 域和路由」中分别添加 **路由**：

| 路由 | Worker | 功能 |
| --- | --- | --- |
| `example.com/*` | `aneko-home` | 前台页面和资源；将 `/admin` 重定向到 `/admin/` |
| `example.com/admin/*` | `aneko-home-admin-worker` | 后台页面、脚本、样式、图标和字体 |
| `example.com/api/*` | `aneko-home-admin-worker` | 公开接口、登录、管理和文件请求 |

更具体的后台路由优先。不要重写或删除路径前缀，也无需在前端绑定后台服务。`DB`、`BUCKET` 和 `ADMIN` 只在后台配置。`GET /api/health` 用于检查接口路由；在 `/admin/` 登录后，同源的 `/mail/` 使用该会话。

## 配置

`API_URL` 是公开的构建变量，默认值为 `/api`。切换到同域名时请删除原来的独立后台地址或改为 `/api`，再重新构建前端。只修改 Worker 运行时变量不会改变已生成的页面。同源部署不需要配置后台 `SITE_ORIGIN`。不要把令牌、密码或私钥写入 `API_URL`。

本地同源联调：

1. 在独立后台仓库执行 `pnpm build`、`pnpm preview:site`，启动 `8787` 端口的后台预览。
2. 在前端执行 `pnpm dev` 或构建后运行 `pnpm preview`。使用 `http://127.0.0.1:4321/` 和 `http://127.0.0.1:4321/admin/`。本地代理保留 `/admin/*` 和 `/api/*` 路径；如需更改后台端口，在启动前端时设置环境变量 `ADMIN_PORT`。

GitHub Release 的静态压缩包使用默认的 `/api` 前缀。博客、相册、云盘和邮箱只显示后台返回的内容。首页、关于页和旅行页无需连接管理后台。

## 请求约定

- 数据请求仅在浏览器执行。GET 成功直接返回 JSON，列表返回数组，不包裹 `data`；无结果返回空数组。写入发送 `application/json`，成功接受任意 2xx，建议 204。
- 请求携带当前会话 Cookie（`credentials: include`），优先同源。跨域时，API 需允许实际页面来源和凭据。私人邮箱的登录和访问控制由服务端负责，前端不保存凭据、不持久化邮件。
- 未登录或无访问权限返回 401 或 403，不重定向为 HTML。普通请求超时为 12 秒；邮箱需要连接邮件服务商，为 32 秒。读取失败可手动重试；邮件不会自动重发。
- 公开页面 `lang` 为 `zh-CN` 或 `en`。`slug` 和邮件 `id` 均为稳定且唯一的单段标识符。仅博客正文按 Markdown 渲染，标题、分类和邮件正文等仍按纯文本显示。

| 方法 | 路径 | 数据格式 |
| --- | --- | --- |
| GET | `/posts?lang=zh-CN` | `PostSummary[]`，按日期降序 |
| GET | `/posts/{slug}?lang=zh-CN&format=markdown` | `Article`，摘要字段加 `body: string`，保留缩进、空行和行尾空格 |
| GET | `/gallery?lang=zh-CN` | `Photo[]`，原图宽高单位为像素 |
| GET | `/drive?lang=zh-CN` | `Drive`，根目录文件和一级文件夹 |
| GET | `/mail/settings` | `{"canSend":true}`，当前后台是否配置了发信服务 |
| GET | `/mail/messages` | `MailItem[]`，按时间降序。IMAP 邮件返回 `bodyPending: true`，正文在打开邮件时读取 |
| GET | `/mail/messages/{id}` | `{"body":"纯文本正文"}` |
| PATCH | `/mail/messages/{id}` | 只提交变化字段：`unread`、`starred`、`folder`、`draft` |
| POST | `/mail/messages/{id}/reply` | `{"text":"回复正文"}`。成功后清空该邮件的回复草稿 |
| POST | `/mail/compose` | `{"to":"someone@example.com","subject":"主题","text":"正文"}`，发送新邮件 |

## 博客写作

在后台「博客 → 写文章」中直接输入 Markdown，标题、分类和日期仍在独立字段填写。正文支持表格、任务列表、删除线、脚注、图片查看和代码块。两个及以上的一至三级标题会生成折叠目录。原始 HTML 显示为文本，不执行脚本。

以下扩展可以在正文中混用。仓库卡片请独占一行，提示框类型可选 `note`、`tip`、`important`、`warning`、`caution`，方括号标题可省略。

````markdown
## 项目

::github{repo="saicaca/fuwari"}

:::tip[提示标题]
这里支持 **粗体**，也可以写 :spoiler[点击揭晓的内容]。
:::

> [!NOTE]
> 同样支持 GitHub 风格的提示框。

## 示例

```ts title="hello.ts"
const message = 'Hello'
```
````

「预览」使用同源前台的 `/blog/preview/` 和文章页共用渲染器。请通过上文的同源站点访问 `/admin/`。预览不保存草稿，正文只在浏览器内传给预览页。图片建议用站点根路径或完整 HTTPS 地址。图片和 GitHub 卡片在预览和阅读时会请求对应资源；仓库数据取自 GitHub 公开接口，无需配置令牌，加载失败时保留可点击的仓库链接。

## 响应示例

博客列表项。中文阅读地址为 `/blog/read/?slug=sky`，英文为 `/blog/read/en/?slug=sky`，不需要预生成远端文章路径。不带 `format=markdown` 的旧请求仍返回 `paragraphs: string[]`；新版前台也兼容只返回段落数组的旧后台。

```json
{"slug":"sky","title":"天空","date":"2026-12-08","category":"随笔","minutes":1}
```

相册列表项。`collection` 用于分组，图片按返回顺序排列。

```json
{"title":"蓝天","src":"/api/files/photo-id?preview=1","width":1680,"height":1200,"collection":"风景"}
```

云盘。`bytes` 为实际字节数；`preview` 可选，仅提供图片预览地址。没有预览时点击文件直接下载。媒体地址使用站点根路径或完整 HTTP(S) URL。跨域下载需由文件服务设置附件响应头。

```json
{
  "folders": [{"name":"图片","files":[{"name":"蓝天.jpg","bytes":305115,"url":"/api/files/file-id","preview":"/api/files/file-id?preview=1"}]}],
  "files": []
}
```

邮箱列表项。同一发件人可以有多封邮件，按 `id` 操作。`folder` 仅为 `inbox`、`archive` 或 `trash`；星标、未读、草稿和可选 `label` 为独立属性，筛选和搜索在浏览器内完成。

```json
{
  "id":"m1","sender":"Alex","address":"alex@example.com","date":"2026-12-12T10:24:00+08:00",
  "subject":"邮件主题","body":"第一段。\n\n第二段。","folder":"inbox","label":"工作",
  "unread":true,"starred":false,"draft":""
}
```

打开未读邮件发送 `{"unread":false}`；归档、移入回收站和恢复分别使用 `{"folder":"archive"}`、`{"folder":"trash"}`、`{"folder":"inbox"}`。IMAP 邮件移动后重新加载列表，服务器可能分配新的 ID。保存草稿发送 `{"draft":"正文"}`，丢弃时传空字符串。不提供永久删除操作。IMAP、SMTP 及邮箱授权码只在后台 Worker 上配置，不放进此仓库或 `API_URL`。
