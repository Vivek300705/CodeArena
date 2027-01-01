import pinoHttp from "pino-http";
import logger from "../config/logger.js";

const requestLogger = pinoHttp({
  logger,
  serializers: {
    // The address of a reset link is as good as a password.
    req: (req) => ({ ...req, url: req.url.replace(/(resetpassword\/)[^/?]+/, "$1[REDACTED]"), params: undefined }),
  },
});

export default requestLogger;
