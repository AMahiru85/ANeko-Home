# ANeko Home

基于 Astro 和 Vue 的个人站点前端，部署于 Cloudflare Workers。具有博客、相册、云盘和私人邮箱等功能，使用[ANeko Home 管理后台](https://github.com/AMahiru85/ANeko-Home-admin-worker)提供的数据接口。

后台联调、生产部署与接口约定见[前端接口文档](docs/frontend-api.md)。

## 项目结构

| 路径 | 用途 |
| --- | --- |
| `src/pages/`、`src/layouts/` | 页面路由与布局 |
| `src/features/` | 按功能组织的组件、逻辑与样式 |
| `src/components/`、`src/lib/` | 共用组件、API 客户端与工具模块 |
| `src/data/` | 站点数据与[英文文案](src/data/english.ts) |
| `worker/` | 前端 Worker 入口 |

## 许可证

项目源代码采用 [MIT 许可证](LICENSE)。

站点字体采用 SIL Open Font License 1.1：[Noto Sans SC](https://fonts.google.com/noto/specimen/Noto+Sans+SC)（[许可证](public/fonts/noto-sans-sc-OFL.txt)）和[得意黑（Smiley Sans）](https://github.com/atelier-anchor/smiley-sans/tree/v2.0.1)（[许可证](public/fonts/smiley-sans-OFL.txt)）。
