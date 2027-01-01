import rateLimit from "express-rate-limit";

const limit = (minutes, max, options) => rateLimit({
  windowMs: minutes * 60 * 1000,
  max,
  standardHeaders: true,
  legacyHeaders: false,
  // The pages that use these read either field.
  message: { success: false, message: "Too many requests. Please try again later.", error: "Too many requests. Please try again later." },
  ...options,
});

// shortcut: counts live in memory and reset on restart, use the Redis store when running several servers.
export const registerRateLimit = limit(60, 20); // per visitor; a college or office can share one address
export const forgotPasswordRateLimits = [
  limit(15, 10),
  limit(15, 3, { keyGenerator: (req) => String(req.body?.email).trim().toLowerCase() }), // protects one inbox
];
export const chatRateLimit = limit(15, 30, { keyGenerator: (req) => req.user.userId });

/** Slows password guessing: only failed attempts count, per visitor. */
const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { success: false, message: "Too many failed attempts. Please try again in 15 minutes." },
});

export default authRateLimit;
