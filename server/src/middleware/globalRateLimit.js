import rateLimit from "express-rate-limit";
import { RedisStore } from "rate-limit-redis";
import redisClient from "../config/redis.js";
import logger from "../config/logger.js";

/**
 * Global API rate limiter: 200 requests per 15 minutes per IP.
 * Uses Redis as backing store when available, with automatic fallback to memory store.
 */
const memoryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many requests from this IP. Please try again after 15 minutes.",
  },
  skip: (req) => req.path === "/health",
});

let redisLimiter = null;

function getRedisLimiter() {
  if (!redisLimiter) {
    redisLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 200,
      standardHeaders: true,
      legacyHeaders: false,
      passOnStoreError: true, // Never allow Redis store errors to crash or hang requests
      validate: { creationStack: false },
      message: {
        success: false,
        message: "Too many requests from this IP. Please try again after 15 minutes.",
      },
      store: new RedisStore({
        sendCommand: (...args) => redisClient.sendCommand(args),
        prefix: "rate:global:",
      }),
      handler: (req, res, next, options) => {
        logger.warn(
          { ip: req.ip, path: req.path },
          "Global rate limit exceeded",
        );
        res.status(options.statusCode).json(options.message);
      },
      skip: (req) => req.path === "/health",
    });
  }
  return redisLimiter;
}

const globalRateLimit = (req, res, next) => {
  if (req.path === "/health") return next();

  if (redisClient.isReady) {
    try {
      return getRedisLimiter()(req, res, next);
    } catch {
      return memoryLimiter(req, res, next);
    }
  }
  return memoryLimiter(req, res, next);
};

export default globalRateLimit;


