export const errorHandler = (err, req, res, next) => {
  // Mongoose reports bad ids and bad input this way; the rest are our own failures.
  const isBadInput = err.name === "CastError" || err.name === "ValidationError";
  err.statusCode = err.statusCode || (isBadInput ? 400 : 500);
  err.status = err.status || "error";

  res.status(err.statusCode).json({
    status: err.status,
    message: err.message
  });
};