# PrismForge · `sshm hk` 部署指南（`prismforge.117199.xyz`）

本目录对齐 `/root/damail` 的容器化结构：从 GHCR 拉取镜像、不向宿主机暴露端口，通过外部 `npm_default` 网络同时打通 **Nginx Proxy Manager**（`http://prismforge:3001`）与现有 **PostgreSQL 17 容器**（`postgresql:5432`）。

---

## 1. 在现有 PostgreSQL 17 中创建数据库

登录 `sshm hk` 后，在现有的 `postgresql` 容器中新建数据库（以下二选一）：

### 方式 A：直接用现有管理员账号新建库（最简）

```bash
docker exec -it postgresql psql -U <现有超级用户名> -d postgres -c "CREATE DATABASE prismforge;"
```

### 方式 B：创建独立数据库账号 + 独立库（推荐，注意 PG 15+/17 需指定 `OWNER`）

> PostgreSQL 15+ 默认取消了普通用户在 `public` schema 上的建表权限，建库时指定 `OWNER` 可确保应用启动自动迁移（`migrations.ts`）拥有完整权限。

```bash
docker exec -it postgresql psql -U <现有超级用户名> -d postgres <<'SQL'
CREATE ROLE prismforge WITH LOGIN PASSWORD '替换为强密码';
CREATE DATABASE prismforge OWNER prismforge;
SQL
```

---

## 2. 放置 Compose 与 `.env`

在 `sshm hk` 上创建 `/root/prismforge`，将本目录下的 `compose.yaml`、`compose.override.yaml` 放入其中，并根据 `.env.example` 创建 `.env`：

```bash
mkdir -p /root/prismforge
cd /root/prismforge
chmod 700 /root/prismforge

# 上传或写入 compose.yaml、compose.override.yaml 后：
cp .env.example .env
chmod 600 .env
```

编辑 `/root/prismforge/.env` 时的关键检查项：

1. **`DATABASE_URL`**：容器与 `postgresql` 同处 `npm_default` 网络，主机名填 `postgresql`，**端口填 `5432`**（不要填宿主机映射端口 `56712`，也不要填 `127.0.0.1`）。
2. **`PUBLIC_BASE_URL`**：`https://prismforge.117199.xyz`（无末尾斜杠）。
3. **`SESSION_SECRET` / `ENCRYPTION_KEY`**：可在服务器上执行两次 `openssl rand -hex 32` 填入（注意：`ENCRYPTION_KEY` 用于 AES-256-GCM 加密后台填入的渠道 Key 和 S3 密钥，投产后请妥善备份、勿随意更改）。
4. **`GEMINI_API_KEY` / `OPENAI_API_KEY`**：保持留空，启动后在 Web 后台配置自定义中转 `Base URL` 与密钥，避免香港原生 IP 直连官方接口被 `403` 地域拦截。

---

## 3. 启动并自检容器

```bash
cd /root/prismforge
docker compose pull
docker compose up -d
docker compose ps
docker compose logs --tail=50 app
```

在 `npm` 容器内验证内网连通性：

```bash
docker exec npm curl -fsS http://prismforge:3001/api/health
# 预期输出：{"ok":true}
```

---

## 4. 配置 Nginx Proxy Manager（`prismforge.117199.xyz`）

在 NPM 管理面板新建 **Proxy Host**：

- **Details**：
  - Domain Names：`prismforge.117199.xyz`
  - Scheme：`http`
  - Forward Hostname / IP：`prismforge`
  - Forward Port：`3001`
  - Block Common Exploits：开启
  - Websockets Support：开启
  - Cache Assets：**关闭**
- **SSL**：
  - Request a new SSL Certificate（Let's Encrypt）
  - Force SSL：开启
  - HTTP/2 Support：开启
- **Advanced**（支持 35MB 参考图/蒙版上传、高清生图长耗时及 `/mcp` Streamable HTTP 无缓冲响应）：

```nginx
client_max_body_size 40m;
proxy_buffering off;
proxy_read_timeout 180s;
proxy_send_timeout 180s;
```

---

## 5. 验收与日常升级

### 外部验收

- Web 控制台：`https://prismforge.117199.xyz`
- 健康检查：`curl -fsS https://prismforge.117199.xyz/api/health` → `{"ok":true}`
- 远程 MCP 端点：`https://prismforge.117199.xyz/mcp`（请求头 `Authorization: Bearer img_pat_...`）

### 升级版本

若 `.env` 中固定了版本标签（如 `PRISMFORGE_VERSION=v0.1.0`），修改为新版本后执行：

```bash
cd /root/prismforge
docker compose pull
docker compose up -d
```

> 日常维护切勿执行 `docker compose down -v`，以免删除本地图片持久卷 `prismforge_storage-data`。
