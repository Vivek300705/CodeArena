import logger from "../config/logger.js";

export const errorHandler = (err, req, res, next) => {
  // Mongoose reports bad ids and bad input this way; the rest are our own failures.
  const isBadInput = err.name === "CastError" || err.name === "ValidationError";
  const isDuplicate = err.code === 11000; // MongoDB: a unique field is already taken
  const isBadId = err.name === "CastError" && err.path === "_id"; // an address that can't belong to anything
  const statusCode = err.statusCode || (isBadId ? 404 : isBadInput ? 400 : isDuplicate ? 409 : 500);
  let message = err.message;
  if (err.name === "CastError") message = isBadId ? `${err.message.match(/for model "(\w+)"/)?.[1] ?? "Item"} not found` : `Invalid ${err.path}`;
  if (isDuplicate) message = `That ${Object.keys(err.keyPattern ?? {})[0] ?? "value"} is already taken`;
  if (statusCode >= 500) {
    // Unexpected errors can name internal hosts and fields, so only the log gets the details.
    logger.error({ err, path: req.path }, "Request failed");
    message = "Something went wrong. Please try again.";
  }

  res.status(statusCode).json({ status: err.status || "error", message });
};