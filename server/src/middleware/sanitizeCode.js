/**
 * Code Sanitization Middleware
 *
 * Validates user-submitted code before it reaches the queue:
 *  1. Enforces max payload size (64 KB)
 *  2. Blocks null bytes
 *
 * Code is written to a file and never passed through a shell, so `$(` and backticks
 * are safe: JavaScript templates and Go raw strings need them.
 */

const MAX_CODE_BYTES = 64 * 1024; // 64 KB

const BLOCKED_PATTERNS = [
  // Null byte (path traversal / injection)
  { pattern: /\x00/, label: "null byte" },
];

const sanitizeCode = (req, res, next) => {
  const { code } = req.body;

  if (!code) return next(); // let controller validation handle missing code
  if (typeof code !== "string") {
    return res.status(400).json({ success: false, message: "Code must be text." });
  }

  // 1. Size check
  const codeBytes = Buffer.byteLength(code, "utf8");
  if (codeBytes > MAX_CODE_BYTES) {
    return res.status(400).json({
      success: false,
      message: `Code exceeds maximum allowed size of ${MAX_CODE_BYTES / 1024} KB.`,
    });
  }

  // 2. Blocked patterns
  for (const { pattern, label } of BLOCKED_PATTERNS) {
    if (pattern.test(code)) {
      return res.status(400).json({
        success: false,
        message: `Submission rejected: code contains disallowed pattern (${label}).`,
      });
    }
  }

  next();
};

export default sanitizeCode;
