import express from "express";
import dotenv from "dotenv";
import cors from "cors";
import helmet from "helmet";
import swaggerUi from "swagger-ui-express";
import http from "http";

import { errorHandler } from "./middleware/errorHandler.js";
import logger from "./config/logger.js";
import requestLogger from "./middleware/requestLogger.js";
import connectDB from "./config/db_config.js";
import redisClient from "./config/redis.js";
import auth from "./middleware/auth.js";
import { adminOnly } from "./middleware/admin.js";
import globalRateLimit from "./middleware/globalRateLimit.js";
import { swaggerSpec } from "./config/swagger.js";
import { metricsHandler } from "./controllers/metrics.controller.js";
import authRoutes from "./routes/auth.routes.js";
import problemRoutes from "./routes/problem.routes.js";
import submissionRoutes from "./routes/submission.routes.js";
import leaderboardRoutes from "./routes/leaderboard.routes.js";
import benchmarkRoutes from "./routes/benchmark.routes.js";
import duelRoutes from "./routes/duel.routes.js";
import chatbotRoutes from "./routes/chatbot.routes.js";
import aiRoutes from "./routes/ai.routes.js";
import { initSocket } from "./utils/socket.js";

dotenv.config();

// 🔥 Crash protection (VERY IMPORTANT)
process.on("uncaughtException", (err) => {
  console.error("❌ UNCAUGHT EXCEPTION:", err);
});

process.on("unhandledRejection", (err) => {
  console.error("❌ UNHANDLED REJECTION:", err);
});

const app = express();
// Render adds three hops (Cloudflare, load balancer, local proxy); trusting more would let clients spoof req.ip.
if (process.env.RENDER) app.set("trust proxy", 3);
const server = http.createServer(app);

// Initialize Socket.io
initSocket(server);

// ── Security Middleware ─────────────────────────────────────
app.use(helmet());

const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:4173",
  "http://localhost:80",
  "http://localhost",
  ...(process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(",")
    : []),
];

app.use(
  cors({
    origin: function (origin, callback) {
      // Allow all origins
      callback(null, true);
    },
    credentials: true,
  })
);

app.use(express.json());
app.use(globalRateLimit);
app.use(requestLogger);

// ── Routes ──────────────────────────────────────────────────

// Health check (Render uses this)
app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    uptime: process.uptime(),
    timestamp: Date.now(),
  });
});

app.get("/metrics", auth, adminOnly, metricsHandler);

app.use(
  "/api-docs",
  swaggerUi.serve,
  swaggerUi.setup(swaggerSpec, {
    customSiteTitle: "CodeArena API Docs",
    swaggerOptions: { persistAuthorization: true },
  })
);

app.get("/api-docs.json", (req, res) => {
  res.setHeader("Content-Type", "application/json");
  res.json(swaggerSpec);
});

app.use("/auth", authRoutes);
app.use("/api", problemRoutes);
app.use("/api/v1/submissions", submissionRoutes);
app.use("/api", leaderboardRoutes);
app.use("/api", benchmarkRoutes);
app.use("/api/v1/duel", duelRoutes);
app.use("/api/chat", chatbotRoutes);
app.use("/api/ai", aiRoutes);

// Error handler (must be last)
app.use(errorHandler);

// ── START SERVER FIRST (CRITICAL FIX) ───────────────────────

const PORT = process.env.PORT || 10000;

console.log("🚀 Starting CodeArena...");
console.log("PORT:", PORT);
console.log("MONGO:", process.env.MONGODB_URI ? "OK" : "MISSING");
console.log("REDIS:", process.env.REDIS_URL ? "OK" : "MISSING");

server.listen(PORT, () => {
  logger.info(`🚀 Server running on port ${PORT}`);
});

// ── Initialize Services (NON-BLOCKING) ──────────────────────

(async () => {
  try {
    console.log("Connecting to MongoDB...");
    await connectDB();
    logger.info("✅ MongoDB connected");
  } catch (err) {
    logger.error(
      { err: err.message },
      "❌ MongoDB connection failed"
    );
  }

  try {
    console.log("Connecting to Redis...");
    if (typeof redisClient.safeConnect === "function") {
      await redisClient.safeConnect();
    } else {
      await redisClient.connect();
    }
    logger.info("✅ Redis connected");
  } catch (err) {
    logger.error(
      { err: err.message },
      "❌ Redis connection failed"
    );
  }

  // Without Docker there is no separate worker service, so judge submissions here.
  if (process.env.USE_DOCKER === "false") {
    await import("./workers/submission.worker.js");
  }
})();
// nodemon restart trigger