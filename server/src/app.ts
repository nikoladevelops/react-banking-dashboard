import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { randomUUID } from "node:crypto";
import { pinoHttp } from "pino-http";
import { env } from "./config/env.js";
import { logger, serializeRequest } from "./config/logger.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { requireTrustedOrigin } from "./middleware/originCheck.js";
import {
  createApiLimiter,
  createAuthLimiter,
  type RateLimitOptions,
} from "./middleware/rateLimit.js";
import accountRoutes from "./routes/accountRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import { authRoutes } from "./routes/authRoutes.js";
import healthRoutes from "./routes/healthRoutes.js";
import transactionRoutes from "./routes/transactionRoutes.js";
import userRoutes from "./routes/userRoutes.js";

export interface AppOptions {
  rateLimit?: Partial<RateLimitOptions>;
}

/** Builds the Express app without starting a server or connecting to MongoDB. */
export function createApp(options: AppOptions = {}): Express {
  const config = env();
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", config.TRUST_PROXY);

  app.use(
    pinoHttp({
      logger,
      serializers: { req: serializeRequest },
      genReqId: (req, res) => {
        const incoming = req.headers["x-request-id"];
        const id =
          typeof incoming === "string" && /^[\w-]{1,64}$/.test(incoming)
            ? incoming
            : randomUUID();
        res.setHeader("X-Request-Id", id);
        return id;
      },
      autoLogging: { ignore: (req) => req.url === "/api/health" },
    }),
  );
  app.use(helmet());
  // Balances and personal data must never be kept by a browser or proxy cache.
  app.use("/api", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  app.use(
    cors({
      origin: config.FRONTEND_URL,
      credentials: true,
      exposedHeaders: ["X-Request-Id", "Idempotent-Replayed"],
    }),
  );
  app.use("/api", requireTrustedOrigin(config.FRONTEND_URL));
  app.use(express.json({ limit: "10kb" }));
  app.use(cookieParser());

  const authLimiter = createAuthLimiter(
    options.rateLimit?.authMax ?? config.RATE_LIMIT_AUTH_MAX,
  );
  const apiLimiter = createApiLimiter(
    options.rateLimit?.apiMax ?? config.RATE_LIMIT_API_MAX,
  );

  app.use("/api", healthRoutes);
  app.use("/api", apiLimiter);
  app.use("/api/auth", authRoutes(authLimiter));
  app.use("/api/users", userRoutes);
  app.use("/api/accounts", accountRoutes);
  app.use("/api/transactions", transactionRoutes);
  app.use("/api/admin", adminRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
