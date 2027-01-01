import rateLimit from "express-rate-limit";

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
