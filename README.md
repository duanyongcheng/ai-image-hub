# PrismForge · AI 生图与 MCP 平台

自部署的多用户 AI 生图平台：支持 Gemini Nano Banana 系列与 OpenAI GPT Image 系列，官方 Key 或第三方中转站均可；内置远程 MCP 服务，可在 WorkBuddy 等 Agent 中直接调用。

## 目录结构

| 目录 | 说明 | 状态 |
| :--- | :--- | :--- |
| `web/` | 前端：React + Vite + TypeScript（暗房 / 灯箱三栏设计体系 + 6 套配色） | 已完成 |
| `server/` | 后端：Node.js (Fastify) + TypeScript + 官方 MCP SDK + PostgreSQL 16 | 已完成 |
| `shared/` | 前后端与 MCP 共享的类型、模型目录、计费与协议参数定义 | 已完成 |
| `design/prototype/` | 纯静态可交互暗房 UI 设计原型 | 已归档参照 |
| `docs/` | 需求与架构文档（`requirements.md`） | 已有 |
| `PRODUCT.md` | 产品定位、用户、能力范围 | 已有 |

## 已确认的关键决策

- 一族一标准协议：Nano Banana → Google `/v1beta/models/{model}:generateContent`；GPT Image → OpenAI `/v1/images/generations` 与 `/edits`；均可自定义 `Base URL`。
- 公开多用户站点：开放注册（可开关）、角色权限、系统渠道（扣积分）+ 个人渠道（0 积分）。
- 积分：注册赠送 + 管理员批量生成兑换码 + 后台手动充扣；预留支付接口。
- 存储：`StorageDriver` 抽象，默认本地磁盘，可切 S3 兼容存储桶，支持 TTL 清理（收藏豁免）。
- MCP：Streamable HTTP，个人访问令牌（PAT）；工具 `list_image_models` / `generate_image` / `edit_image`；默认返回图片 URL + `asset_id`。
- 日志：`generation_logs` 与 `audit_logs` 分表。

## 本地运行

```bash
# 1. 启动 PostgreSQL 16（Docker）并安装依赖
npm install
npm run db:up

# 2. 本地 npm 开发时，将 PUBLIC_BASE_URL 设为 http://127.0.0.1:3001，再分别启动后端（127.0.0.1:3001，含 /mcp）与前端（127.0.0.1:5174）
npm run build:shared
npm run dev:server
npm run dev:web

# 3. 运行集成测试与全量构建
npm run test
npm run build
```

- 默认管理员账号：`admin@prismforge.local` / `admin123456`
- 演示体验兑换码：`PRISM-500`
- 远程 MCP 地址：`http://127.0.0.1:3001/mcp`（开发态亦可通过 `http://127.0.0.1:5174/mcp` 访问，`Authorization: Bearer img_pat_...`）

## Docker Compose 部署（含 PostgreSQL）

Docker Compose 会构建单个 PrismForge 应用容器，由 Fastify 同时提供 Web SPA、API、生成文件和 MCP 服务，并启动 PostgreSQL 16。首次部署时复制环境模板并替换管理员密码、数据库密码、SESSION_SECRET 和 ENCRYPTION_KEY。可使用 openssl rand -hex 32 生成 SESSION_SECRET 和 ENCRYPTION_KEY，并设置足够长的唯一管理员及数据库密码。

    cp .env.example .env
    npm run docker:up

服务默认通过 http://localhost:3000 访问。APP_PORT 用于调整宿主机 Web、API 和 MCP 端口，APP_BIND_IP 控制应用监听地址。PostgreSQL 默认只绑定 127.0.0.1:5432，可用 POSTGRES_BIND_IP 和 POSTGRES_PORT 调整本机开发连接端口，避免把数据库端口直接暴露到公网。生产环境可将 APP_BIND_IP 限制到需要的接口或由反向代理接入。

将 PUBLIC_BASE_URL 设置为外部访问所用的完整 origin，包含反向代理域名和需要时的端口，例如 https://prismforge.example.com。默认值 http://localhost:3000 匹配默认 APP_PORT。应用通过该值生成 /files/* 资源 URL，因此它应与用户和 Agent 实际访问的域名一致。WEB_ORIGIN 可设置允许跨域访问的前端 origin，单容器同源访问通常留空即可。

远程 MCP Streamable HTTP 端点为 https://prismforge.example.com/mcp，请将域名替换为实际的 PUBLIC_BASE_URL 主机，并使用 Authorization: Bearer img_pat_... 认证。

PostgreSQL 数据持久化在 prismforge_pgdata，上传和生成文件持久化在 prismforge_storage。执行 npm run docker:down 会停止服务并保留这两个卷，执行 docker compose down -v 会删除卷及其数据。
