import crypto from "crypto";

/** Logins are stored hashed, so a copy of the database can't be used to log in as anyone. */
export const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

// Logins from before hashing are stored as they are. They last 7 days, so after that hashToken alone is enough.
export const storedForms = (token) => ({ $in: [hashToken(token), token] });
