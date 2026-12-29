# AI 大模型生图平台（Web 自部署 + MCP 服务）— 需求与架构方案 (v0.3)

基于多轮沟通与交互原型对齐，本项目定位已锁定为 **面向公开多用户场景的自部署 AI 生图平台，兼具“增强型 Web 创作工作台”与“标准远程 MCP 服务端”双入口**，支持用户在 **WorkBuddy** 等 Agent 工具中聊透提示词后一键调起生图，并与 Web 端画廊、多轮微调、蒙版重绘及积分钱包实时互通。

---

## 1. 已锁定的核心产品决策总览

| 决策维度 | 已锁定方案 |
| :--- | :--- |
| **模型与协议边界** | **前期不做非标跨协议兼容（一族一标准协议 + 自定义 `Base URL`）**：<br>• **Gemini Nano Banana 系列** → Google 原生 `/v1beta/models/{model}:generateContent`<br>• **OpenAI GPT Image 系列** → OpenAI 标准 `/v1/images/generations` 与 `/v1/images/edits` |
| **站点运营模式** | **公开多用户自部署站点**：支持开放注册（后台可开关并配置新用户赠送体验积分）、登录态与 RBAC 权限管控 |
| **双层渠道与计费** | • **系统公共渠道**：站点管理员配置官 Key 或中转池（对普通用户隐藏密钥与上游地址），按模型与规格扣减用户**平台积分**<br>• **用户私有渠道**：用户自行绑定官 Key 或中转站 API（加密存储，仅本人可用），调用消耗 **0 平台积分** |
| **Web 创作深度** | **增强创作版**：除单次文生图与多图参考融合外，内置 **多轮对话式连续微调** 与 **HTML5 `<canvas>` 画笔涂抹蒙版局部重绘（Mask Inpainting）** |
| **Agent / MCP 生态** | 内置远程 `Streamable HTTP / SSE` MCP 端点（`/mcp`），用户凭个人访问令牌（`PAT`）零安装在 **WorkBuddy** 等客户端接入，支持 `list_image_models`、`generate_image`、`edit_image`（凭 `asset_id` 连续改图） |
| **图片存储架构** | **统一 `StorageDriver` 抽象**：默认落**服务器本地磁盘**（开箱即用），后台支持无缝切换 **S3 兼容对象存储桶**（Cloudflare R2 / OSS / COS / MinIO），支持 TTL 过期自动清理底层原图（收藏图片永久豁免） |
| **审计与日志** | 双表分离记录：**生图调用日志**（区分 `Web`/`MCP`、渠道层、模型、积分扣减、耗时与错误诊断）+ **安全操作审计日志**（登录、令牌签发吊销、渠道变更、充值与后台管控） |

---

## 2. 六大业务模块与交互闭环

```mermaid
flowchart TB
    subgraph Entry["双端创作与调用入口"]
        WebUI["Web 增强创作台<br>(文生图 / 多轮微调 / 画布蒙版)"]
        WB["WorkBuddy 等 Agent 客户端<br>(对话细化 Prompt -> 远程 MCP 调用)"]
    end

    subgraph Core["认证、计费与路由中枢"]
        Auth["Web 会话鉴权 & MCP PAT 令牌校验"]
        Billing["积分钱包预检与结算引擎<br>(系统渠道按模型扣费 / 个人渠道 0 积分)"]
        Router["单族标准协议路由器"]
    end

    subgraph Upstream["上游大模型渠道"]
        Gemini["Gemini Nano Banana 系列<br>(POST /v1beta/...:generateContent)"]
        GPT["OpenAI GPT Image 系列<br>(POST /v1/images/generations & /edits)"]
    end

    subgraph Persist["持久化与治理层"]
        Storage["StorageDriver 统一存储<br>(默认本地磁盘 / 可切 S3 存储桶 + TTL 清理)"]
        Logs["生图调用记录 + 安全操作审计库"]
    end

    WebUI --> Auth
    WB --> Auth
    Auth --> Billing --> Router
    Router --> Gemini
    Router --> GPT
    Gemini --> Storage
    GPT --> Storage
    Storage --> Logs
```

### 2.1 登录、开放注册与双角色权限
- **开放注册与体验金**：支持邮箱/账号注册（管理员可随时关闭开放注册或调整“注册赠送体验积分”额度）。
- **角色隔离**：普通注册用户使用创作台、个人画廊、自有渠道、MCP 令牌及个人钱包账单；站点管理员额外拥有系统渠道池、模型定价矩阵、全站用户额度管控、存储驱动切换及全局审计权限。

### 2.2 增强创作工作台（三大模式）
1. **文生图与多图参考融合**：
   - 动态协议参数表单：选 **Nano Banana** 时展示 `aspectRatio`（`1:1`~`21:9`）、`imageSize`（`1K`/`2K`/`4K`）、多张参考图挂载；选 **GPT Image** 时无缝切换为 `size`、`quality`（`low`/`medium`/`high`/`auto`）、`background`（`opaque`/`transparent`/`auto`）、`output_format`（`png`/`webp`/`jpeg`）与单次张数。
   - 实时路由与计费票据条：出图前清晰展示当前走的是哪条协议端点、预计扣除多少积分（或自有 Key 0 积分）及存储落盘策略。
2. **多轮对话微调**：基于已生成图像的 `asset_id` 与模型上下文（如 Gemini `thoughtSignature` 或串联 `edits`）通过自然语言连续迭代光影、构图与细节，保留完整版本分支树。
3. **画布蒙版局部重绘（Mask Inpainting）**：在浏览器 `<canvas>` 上提供画笔粗细调节、涂抹遮罩、橡皮擦、反选与清空操作，生成标准透明通道 Mask 提交局部重绘。

### 2.3 Web 与 MCP 统一资产画廊
- 无论图片是在 Web 工作台生成，还是在 **WorkBuddy** 中通过 MCP 生成，均自动持久化原图与轻量 WebP 缩略图，统一归入用户名下画廊并标注来源（`Web 工作台` / `MCP · WorkBuddy`）。
- 支持一键复制 `asset_id`、复用完整生图参数、直接送入“多轮微调”或“蒙版重绘”，以及点击 **收藏** 豁免 TTL 过期自动清理。

### 2.4 双层生图渠道管理
- **系统公共渠道**：展示可用模型清单、在线延迟状态与单张积分价格；API Key 与上游 `Base URL` 对普通用户严格屏蔽。
- **用户私有渠道**：支持用户填入自己的 Google AI Studio 官 Key、OpenAI 官 Key 或兼容对应官方原生路径的 New API / One API 中转站 `Base URL` + `API Key`，支持自定义中转模型别名、一键连通性探测，并可绑定为个人的 **MCP 默认调用模型**。

### 2.5 WorkBuddy / Agent MCP 接入中心
- **PAT 个人令牌管理**：创建仅单次明文可见的 `img_pat_...` 访问令牌，支持备注设备用途、设置过期时间与一键吊销。
- **防超限返回策略**：针对远程 HTTP MCP 传输十几 MB Base64 易触发网关 `413` 报错及撑爆 Agent 上下文的痛点，默认返回 **持久化访问 URL + `asset_id` + 生成摘要**，并支持按需勾选附带 `<150KB` 轻量 WebP `ImageContent` 缩略预览供多模态 Agent 审图。
- **零配置粘贴**：自动生成适配 WorkBuddy 自定义连接器（`Streamable HTTP`）与标准 `.mcp.json` 的配置代码。

### 2.6 积分钱包、双审计日志与管理后台
- **积分钱包与计费**：清晰区分“系统渠道积分消费”与“个人渠道 0 积分调用”；支持套餐充值 / 卡密兑换流水与透明的模型档位价目表；上游触发安全拦截（Safety Block）或网关异常时不扣减用户积分。
- **双表日志与存储后台**：完整记录 `generation_logs` 与 `audit_logs`；管理员可在后台动态调整各模型积分单价、调整用户余额、配置个人私有渠道日志脱敏策略，以及在 **服务器本地磁盘** 与 **S3 兼容存储桶** 之间切换并测试读写连通性。

---

## 3. 下一步工程落地衔接

在确认交互 UI 原型（[ui_prototype.html](file:///Users/bary/.gemini/antigravity/brain/c5c44417-5ca8-4701-ab4e-954732913f58/ui_prototype.html) / [index.html](file:///Users/bary/.gemini/antigravity/scratch/ai-image-hub/ui-prototype/index.html)）的页面布局、字段与交互流程符合预期后，即可敲定正式前后端技术栈（例如 `Next.js 全栈 TypeScript + PostgreSQL + Prisma + Docker Compose` 或 `React + FastAPI/Go`），进入数据库建模与核心接口开发。
