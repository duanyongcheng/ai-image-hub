import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { sha256, createPat } from "../lib/crypto.js";
import { audit } from "../db/index.js";
import { HttpError, required } from "../lib/http.js";
import { sessionUser } from "../routes/auth.js";
import { generationService } from "../services/generationService.js";
import { detail, gallery, readImage } from "../services/assets.js";
import { readSettings } from "../storage/index.js";
import { logs } from "../routes/wallet.js";

export interface McpContext {
  user: NonNullable<Awaited<ReturnType<typeof sessionUser>>>;
  clientName: string;
}
const schemas = {
  list_image_models: z.object({}),
  generate_image: z.object({
    prompt: z.string().min(1),
    model: z.string().optional(),
    channel_tier: z.enum(["system", "own"]).optional(),
    system_channel_id: z.string().optional(),
    user_channel_id: z.string().optional(),
    aspect_ratio: z.string().optional(),
    image_size: z.enum(["1K", "2K", "4K"]).optional(),
    size: z.string().optional(),
    quality: z.enum(["low", "medium", "high", "auto"]).optional(),
    background: z.enum(["auto", "opaque", "transparent"]).optional(),
    output_format: z.enum(["png", "webp", "jpeg"]).optional(),
    reference_asset_ids: z.array(z.string()).optional(),
    return_preview: z.boolean().optional(),
  }),
  edit_image: z.object({
    asset_id: z.string(),
    prompt: z.string().min(1),
    model: z.string().optional(),
    channel_tier: z.enum(["system", "own"]).optional(),
    system_channel_id: z.string().optional(),
    user_channel_id: z.string().optional(),
    mask_base64: z.string().optional(),
    return_preview: z.boolean().optional(),
  }),
  get_asset: z.object({ asset_id: z.string() }),
  search_assets: z.object({
    query: z.string().optional(),
    source: z.string().optional(),
    model: z.string().optional(),
    favorite_only: z.boolean().optional(),
    limit: z.number().int().min(1).max(100).optional(),
  }),
};
export type ToolName = keyof typeof schemas;

export async function executeTool(
  pool: Pool,
  context: McpContext,
  tool: ToolName,
  args: unknown,
): Promise<CallToolResult> {
  const parsed = schemas[tool].parse(args);
  if (tool === "list_image_models") {
    const { rows: models } =
      await pool.query(`SELECT model_id AS id,family,name,price,enabled FROM model_pricing
      WHERE enabled ORDER BY family,price DESC`);
    const { rows: channels } = await pool.query(
      `SELECT id,name,family,kind,models FROM system_channels WHERE enabled`,
    );
    const { rows: privateChannels } = await pool.query(
      `SELECT id,name,families,kind,custom_models AS models FROM user_channels WHERE user_id=$1`,
      [context.user.id],
    );
    const result = {
      models,
      systemChannels: channels,
      privateChannels,
      credits: context.user.credits,
      defaultModel: context.user.mcpDefaultModel,
    };
    return {
      content: [{ type: "text", text: JSON.stringify(result) }],
      structuredContent: { ...result },
    };
  }
  if (tool === "generate_image") {
    const a = parsed as z.infer<typeof schemas.generate_image>;
    const chosenModel = a.model || context.user.mcpDefaultModel;
    const response = await generationService(
      pool,
      context.user.id,
      {
        op: "create",
        prompt: a.prompt,
        family: chosenModel.startsWith("gemini") ? "gemini" : "openai",
        model: chosenModel,
        channelTier: a.channel_tier || "system",
        systemChannelId: a.system_channel_id,
        userChannelId: a.user_channel_id,
        aspect: a.aspect_ratio,
        imageSize: a.image_size,
        size: a.size,
        quality: a.quality,
        background: a.background,
        format: a.output_format,
        referenceAssetIds: a.reference_asset_ids,
        count: 1,
      },
      "mcp",
      context.clientName,
    );
    return responsePayload(
      pool,
      context,
      response.activeAsset.id,
      response.creditsCharged,
      response.creditsRemaining,
      a.return_preview,
    );
  }
  if (tool === "edit_image") {
    const a = parsed as z.infer<typeof schemas.edit_image>;
    const {
      rows: [base],
    } = await pool.query(
      "SELECT family FROM assets WHERE id=$1 AND user_id=$2 AND deleted_at IS NULL",
      [a.asset_id, context.user.id],
    );
    required(base, "作品不存在");
    const chosenModel = a.model || context.user.mcpDefaultModel;
    const response = await generationService(
      pool,
      context.user.id,
      {
        op: a.mask_base64 ? "mask" : "refine",
        prompt: a.prompt,
        baseAssetId: a.asset_id,
        family: a.model
          ? chosenModel.startsWith("gemini")
            ? "gemini"
            : "openai"
          : base.family,
        model: chosenModel,
        channelTier: a.channel_tier || "system",
        systemChannelId: a.system_channel_id,
        userChannelId: a.user_channel_id,
        ...(a.mask_base64
          ? { maskDataUrl: "data:image/png;base64," + a.mask_base64 }
          : {}),
      },
      "mcp",
      context.clientName,
    );
    return responsePayload(
      pool,
      context,
      response.activeAsset.id,
      response.creditsCharged,
      response.creditsRemaining,
      a.return_preview,
    );
  }
  if (tool === "get_asset") {
    const result = await detail(
      pool,
      context.user.id,
      (parsed as z.infer<typeof schemas.get_asset>).asset_id,
    );
    return {
      content: [{ type: "text", text: JSON.stringify(result) }],
      structuredContent: { ...result },
    };
  }
  const a = parsed as z.infer<typeof schemas.search_assets>;
  const result = {
    assets: await gallery(pool, context.user.id, {
      q: a.query,
      source: a.source,
      model: a.model,
      favorite: a.favorite_only,
      limit: a.limit,
    }),
  };
  return {
    content: [{ type: "text", text: JSON.stringify(result) }],
    structuredContent: { ...result },
  };
}

async function responsePayload(
  pool: Pool,
  context: McpContext,
  id: string,
  charged: number,
  remaining: number,
  preview?: boolean,
) {
  const { asset } = await detail(pool, context.user.id, id);
  const payload = {
    asset_id: asset.id,
    url: asset.imageUrl,
    thumb_url: asset.thumbUrl,
    root_id: asset.rootId,
    version: asset.versionIndex,
    model: asset.model,
    channel_tier: asset.channelTier,
    credits_charged: charged,
    credits_remaining: remaining,
  };
  const content: CallToolResult["content"] = [
    { type: "text", text: JSON.stringify(payload) },
  ];
  if (preview ?? context.user.mcpReturnMode === "preview") {
    const config = await readSettings(pool);
    const original = await pool.query(
      "SELECT * FROM assets WHERE user_id=$1 AND id=$2",
      [context.user.id, id],
    );
    content.push({
      type: "image",
      data: (
        await readImage(config, required(original.rows[0]), true)
      ).toString("base64"),
      mimeType: "image/webp",
    });
  }
  return { content, structuredContent: payload };
}

function server(pool: Pool, context: McpContext) {
  const mcp = new McpServer({ name: "prismforge", version: "0.1.0" });
  for (const tool of Object.keys(schemas) as ToolName[]) {
    mcp.registerTool(
      tool,
      { description: tool.replaceAll("_", " "), inputSchema: schemas[tool] },
      async (args: Record<string, unknown>) => {
        try {
          return await executeTool(pool, context, tool, args);
        } catch (error) {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text: error instanceof Error ? error.message : "调用失败",
              },
            ],
          };
        }
      },
    );
  }
  return mcp;
}

export function mcpRoutes(app: FastifyInstance, pool: Pool) {
  app.post("/api/mcp/tokens", async (req) => {
    const data = z
      .object({
        name: z.string().trim().min(1).max(100),
        expiresInDays: z.number().int().positive().max(36500).nullable(),
      })
      .parse(req.body);
    const token = createPat();
    const {
      rows: [row],
    } = await pool.query(
      `INSERT INTO personal_access_tokens(user_id,name,token_prefix,token_hash,expires_at)
      VALUES($1,$2,$3,$4,now()+$5*interval '1 day') RETURNING id,name,token_prefix AS prefix,created_at AS "createdAt",expires_at AS "expiresAt",last_used_at AS "lastUsedAt"`,
      [
        req.user.id,
        data.name,
        token.slice(0, 12),
        sha256(token),
        data.expiresInDays,
      ],
    );
    await audit(pool, req.user.id, "pat.create", row.id, row.name, req.ip);
    return { token: row, rawToken: token };
  });
  app.get("/api/mcp/tokens", async (req) => {
    const { rows: tokens } = await pool.query(
      `SELECT id,name,token_prefix AS prefix,created_at AS "createdAt",expires_at AS "expiresAt",last_used_at AS "lastUsedAt"
      FROM personal_access_tokens WHERE user_id=$1 AND revoked_at IS NULL ORDER BY created_at DESC`,
      [req.user.id],
    );
    return {
      tokens,
      preferences: {
        defaultModel: req.user.mcpDefaultModel,
        returnMode: req.user.mcpReturnMode,
      },
    };
  });
  app.delete("/api/mcp/tokens/:id", async (req) => {
    const id = z.object({ id: z.string() }).parse(req.params).id;
    const result = await pool.query(
      "UPDATE personal_access_tokens SET revoked_at=now() WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL",
      [id, req.user.id],
    );
    if (!result.rowCount) throw new HttpError(404, "令牌不存在");
    await audit(pool, req.user.id, "pat.revoke", id, "", req.ip);
    return { ok: true };
  });
  app.put("/api/mcp/preferences", async (req) => {
    const data = z
      .object({
        defaultModel: z.string().min(1),
        returnMode: z.enum(["url", "preview"]),
      })
      .parse(req.body);
    const {
      rows: [user],
    } = await pool.query(
      'UPDATE users SET mcp_default_model=$2,mcp_return_mode=$3 WHERE id=$1 RETURNING mcp_default_model AS "defaultModel",mcp_return_mode AS "returnMode"',
      [req.user.id, data.defaultModel, data.returnMode],
    );
    return { preferences: user };
  });
  app.post("/api/mcp/test-call", async (req) => {
    const start = Date.now();
    const data = z
      .object({
        tool: z.enum([
          "generate_image",
          "edit_image",
          "list_image_models",
          "get_asset",
          "search_assets",
        ]),
        prompt: z.string().optional(),
        assetId: z.string().optional(),
        model: z.string().optional(),
        channelTier: z.enum(["system", "own"]).optional(),
      })
      .parse(req.body);
    const tool = data.tool;
    const args =
      tool === "generate_image"
        ? {
            prompt: data.prompt || "",
            model: data.model,
            channel_tier: data.channelTier,
          }
        : tool === "edit_image"
          ? {
              asset_id: data.assetId,
              prompt: data.prompt || "",
              model: data.model,
              channel_tier: data.channelTier,
            }
          : tool === "get_asset"
            ? { asset_id: data.assetId }
            : {};
    const result = await executeTool(
      pool,
      { user: req.user, clientName: "PrismForge Web Console" },
      tool,
      args,
    );
    const text = result.content.find((item) => item.type === "text");
    const parsed = JSON.parse(
      text?.type === "text" ? text.text : "{}",
    ) as Record<string, unknown>;
    const { credits } = (
      await pool.query("SELECT credits FROM users WHERE id=$1", [req.user.id])
    ).rows[0];
    return {
      latencyMs: Date.now() - start,
      requestJson: args,
      responseJson: parsed,
      createdAsset:
        typeof parsed.asset_id === "string"
          ? (await detail(pool, req.user.id, parsed.asset_id)).asset
          : undefined,
      creditsRemaining: credits,
    };
  });
  app.all("/mcp", async (req, reply) => {
    const raw = req.headers.authorization?.replace(/^Bearer\s+/i, "");
    const token = raw
      ? await pool.query(
          `SELECT p.user_id FROM personal_access_tokens p JOIN users u ON u.id=p.user_id
      WHERE p.token_hash=$1 AND p.revoked_at IS NULL AND (p.expires_at IS NULL OR p.expires_at>now()) AND NOT u.disabled`,
          [sha256(raw)],
        )
      : { rows: [] };
    const row = token.rows[0];
    if (!row)
      return reply
        .code(401)
        .send({
          jsonrpc: "2.0",
          error: { code: -32001, message: "Unauthorized" },
          id: null,
        });
    await pool.query(
      "UPDATE personal_access_tokens SET last_used_at=now() WHERE token_hash=$1",
      [sha256(raw!)],
    );
    const user =
      (await sessionUser(pool, {
        ...req,
        headers: { ...req.headers, authorization: undefined },
        cookies: {},
      } as never)) ??
      (
        await pool.query(
          'SELECT id,email,display_name AS "displayName",role,credits,mcp_default_model AS "mcpDefaultModel",mcp_return_mode AS "mcpReturnMode",disabled,created_at AS "createdAt" FROM users WHERE id=$1',
          [row.user_id],
        )
      ).rows[0];
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server(pool, {
      user,
      clientName: String(req.headers["x-client-name"] || "WorkBuddy"),
    }).connect(transport);
    try {
      await transport.handleRequest(req.raw, reply.raw, req.body);
    } finally {
      await transport.close();
    }
    return reply;
  });
}
