import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import multipart from "@fastify/multipart";
import type { Pool } from "pg";
import { HttpError } from "../lib/http.js";
import { sessionUser } from "./auth.js";
import { adminRoutes } from "./admin.js";
import { authRoutes } from "./auth.js";
import { fileRoute, assetRoutes } from "./assets.js";
import { channelRoutes } from "./channels.js";
import { mcpRoutes } from "../mcp/mcpServer.js";
import { walletRoutes } from "./wallet.js";
import { generationService } from "../services/generationService.js";
import { registerStaticRoutes } from "./static.js";

export function createApp(pool: Pool): FastifyInstance {
  const app = Fastify({
    bodyLimit: 35 * 1024 * 1024,
    logger: process.env.NODE_ENV !== "test",
  });
  app.register(cors, {
    origin: process.env.WEB_ORIGIN || true,
    credentials: true,
  });
  app.register(cookie);
  app.register(multipart, { limits: { fileSize: 35 * 1024 * 1024 } });
  app.decorateRequest(
    "user",
    null as unknown as import("@prismforge/shared").UserDto,
  );
  app.addHook("preHandler", async (req) => {
    if (req.routeOptions.url === "*") return;
    const pathname = req.url.split("?")[0];
    if (pathname === "/api/health" || pathname === "/mcp") return;
    if (pathname.startsWith("/files/")) return;
    if (!pathname.startsWith("/api/")) return;
    if (
      pathname.startsWith("/api/auth/") &&
      [
        "GET /api/auth/status",
        "POST /api/auth/login",
        "POST /api/auth/register",
      ].includes(req.method + " " + pathname)
    )
      return;
    const user = await sessionUser(pool, req);
    if (!user) throw new HttpError(401, "请先登录");
    req.user = user;
  });
  app.get("/api/health", async () => ({ ok: true }));
  authRoutes(app, pool);
  fileRoute(app, pool);
  assetRoutes(app, pool);
  channelRoutes(app, pool);
  walletRoutes(app, pool);
  mcpRoutes(app, pool);
  app.post("/api/generations", (req) =>
    generationService(pool, req.user.id, req.body),
  );
  adminRoutes(app, pool);
  app.setErrorHandler((error: Error & { statusCode?: number }, _req, reply) => {
    const status =
      error instanceof HttpError
        ? error.statusCode
        : error.name === "ZodError"
          ? 400
        : "statusCode" in error && typeof error.statusCode === "number"
          ? error.statusCode
          : 500;
    if (status >= 500) app.log.error(error);
    return reply
      .code(status)
      .send({
        error:
          status >= 500 && process.env.NODE_ENV !== "test"
            ? "内部服务错误"
            : error.message,
      });
  });
  registerStaticRoutes(app);
  return app;
}
