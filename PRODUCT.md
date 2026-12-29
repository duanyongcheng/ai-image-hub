# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

standalone interactive HTML/CSS/JS prototype (formal full-stack engineering stack to be finalized after interactive UI prototype review)

## Users

1. **AI Creators & Agent Power Users (普通注册用户)**: Designers, indie makers, e-commerce operators, and prompt engineers on a public multi-user self-hosted platform. They either brainstorm and refine prompts inside conversational AI tools such as **WorkBuddy** (invoking this platform remotely via MCP to generate and iteratively edit images) or log directly into the Web Studio for visual multi-turn refinement, brush-mask inpainting, and gallery asset management. They may pay platform credits to use out-of-the-box System Channels or connect their own official/third-party relay API keys at zero platform credit cost.
2. **Site Administrators / Operators (站点管理员)**: Operators of the self-hosted public multi-user instance who configure upstream System Channels (official keys or New API / One API relays), define per-model credit pricing and user wallet recharges/quotas, configure Local Disk vs. S3-compatible object storage and TTL retention policies, manage open registration and user permissions, and audit generation logs and security operations.

## Product Purpose

Provide a self-hosted, multi-user AI image generation and editing platform that unifies **Google Gemini Nano Banana** models and **OpenAI GPT Image** models across both a full-featured **Web Creative Studio** and a zero-install remote **MCP Server** (for WorkBuddy and other AI Agents), complete with dual-tier provider routing (billed System Channels + zero-fee User Private Channels), credit wallet billing, persistent asset storage, and full operational auditing.

## Positioning

Unlike single-user local image wrappers or Web-only SaaS generators, this platform bridges **conversational Agent workflows (WorkBuddy via Streamable HTTP/SSE MCP)** and **visual Web manipulation (multi-turn edit timelines + canvas brush-mask inpainting)** on one shared asset and billing backbone: every image generated via MCP or Web gets a persistent `asset_id` and hosted URL (avoiding multi-megabyte Base64 payload failures over remote MCP), lands in the user's unified Web Gallery, and seamlessly routes across platform-billed System Channels or user-owned official/relay API keys using each model family's clean standard protocol.

## Operating Context

- **Dual Entry Workflow**: Users frequently start inside **WorkBuddy** (or Cursor / Claude Desktop) to chat with an Agent, co-write detailed visual prompts, call `generate_image` or `edit_image` (referencing a previous `asset_id`) over remote MCP authenticated by a Personal Access Token (`PAT`), and later open the Web Studio to inspect high-res outputs, paint a localized `<canvas>` inpainting mask, continue multi-turn visual edits, or manage credits and API channels.
- **Upstream API Reality**: Early-stage scope deliberately avoids fragile cross-protocol scraping (`/v1/chat/completions` regex image extraction). Instead, **Gemini Nano Banana** models (`gemini-2.5-flash-image`, `gemini-3-pro-image-preview`, `gemini-3.1-flash-image`, `gemini-nano-banana-3`, plus custom relay aliases) use the native Google Gemini `/v1beta/models/{model}:generateContent` standard with custom `Base URL`, while **OpenAI GPT Image** models (`gpt-image-2` series, `gpt-image-1.5`, `gpt-image-1`, plus custom relay aliases) use the standard OpenAI `/v1/images/generations` and `/v1/images/edits` endpoints with custom `Base URL`.
- **Storage Reality**: Upstream official endpoints return raw Base64 bytes (or short-lived relay URLs). Server-side `StorageDriver` abstraction persists originals and WebP thumbnails to **Local Disk** by default or **S3-compatible buckets** (Cloudflare R2, Aliyun OSS, Tencent COS, MinIO) with configurable TTL cleanup (favorited assets exempted).

## Capabilities and Constraints

- **Confirmed Interactive UI Prototype Scope (6 Core Modules + Enhanced Studio)**:
  1. **Auth, Registration & Role Perspective**: Open user registration/login flow, plus an interactive prototype switch between **Regular User** and **Site Administrator** views.
  2. **Enhanced Web Creative Studio**:
     - Mode 1: **Text-to-Image & Multi-Reference Image Fusion** with dynamic model-family parameter forms (Nano Banana `aspectRatio` + `imageSize` vs. GPT Image `size` + `quality` + `background` transparency + `output_format`), channel selector (System Channel showing real-time credit cost vs. Personal Channel showing `0 积分 · 自有 Key`), and live credit pre-estimation.
     - Mode 2: **Multi-Turn Conversational Refinement** timeline allowing iterative natural-language adjustments and branching on generated assets.
     - Mode 3: **Canvas Brush-Mask Inpainting** interactive `<canvas>` workspace (brush size, eraser, clear/invert mask, localized repaint prompt) tailored to GPT Image mask editing and visual region guidance.
  3. **Unified Web & MCP Asset Gallery**: Centralized asset library showing source badges (`Web Studio` vs. `MCP · WorkBuddy`), prompt/parameter provenance, `asset_id` copy, favorite protection against TTL expiry, one-click parameter reuse, and "Send to Multi-Turn / Mask Edit".
  4. **Dual-Tier Provider Hub**:
     - System Channels (read-only masked view for users showing model availability and credit rates; full CRUD, key masking, upstream `Base URL`, and per-model pricing setup for Admins).
     - User Private Channels (encrypted user-owned official or relay `Base URL` + `API Key`, custom model ID registration, connectivity probe, and default model binding).
  5. **WorkBuddy & Agent MCP Center**: Personal Access Token (`PAT`) lifecycle management (create once-visible token, set expiry/note, revoke), default MCP model & return format configuration (URL + `asset_id` + optional lightweight preview block), ready-to-copy WorkBuddy Custom Connector / `.mcp.json` configuration snippets, and interactive MCP call test/simulation.
  6. **Wallet, Billing, Audit Logs & Admin Storage Console**:
     - User Credit Wallet: Balance overview, recharge/redeem flow, per-generation credit deduction ledger (distinguishing System Channel billed calls vs. free Personal Channel calls).
     - Dual Logs: Structured `generation_logs` (`Web` vs. `MCP`, model, channel tier, prompt, latency, status/error, credit cost) and security `audit_logs` (auth events, PAT creation/revocation, channel changes, admin user/balance operations).
     - Admin Console: User & balance management, registration policy & per-model credit pricing table, and `StorageDriver` configuration (Local Disk path vs. S3 bucket credentials + TTL auto-cleanup rules).
- **Explicitly Undecided**: Final production backend/frontend framework selection (deferred until user validates the standalone interactive UI prototype) and real third-party payment gateway integration (prototype covers credit wallet, recharge/redeem UI, and admin credit adjustment).

## Evidence on Hand

- Requirements & architecture specification draft at `/Users/bary/.gemini/antigravity/brain/c5c44417-5ca8-4701-ab4e-954732913f58/requirements_draft.md` (v0.2).
- No pre-existing brand logo, production API endpoints, or live user dataset yet; all gallery artworks, prompts, wallet ledgers, and MCP call traces in the interactive prototype must be authored at realistic fidelity and clearly treated as interactive demonstration state.

## Product Principles

1. **Seamless Agent-to-Studio Continuity**: An image started via WorkBuddy MCP (`asset_id`) and an image refined on the Web Canvas belong to one continuous asset history—never isolated silos.
2. **Honest Protocol & Parameter Transparency**: Controls adapt strictly to what the selected model family actually honors (Nano Banana `/v1beta` vs. GPT Image `/v1/images`), never exposing fake flags that silently fail upstream.
3. **Clear Cost & Key Ownership Boundaries**: Every generation action makes it unmistakable before clicking whether it consumes platform credits on a System Channel or runs free of platform charge on the user's encrypted Personal Key.
4. **Zero-Dependency Self-Hosting First**: Default configurations (Local Disk storage, single-URL remote HTTP MCP connector) work out of the box while scaling cleanly to S3 buckets and public multi-user billing.
