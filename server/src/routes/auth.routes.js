import express from "express";
import { registerUser } from "../controllers/registerUser.js";
import { loginUser } from "../controllers/loginUser.js";
import { refreshAccessToken } from "../controllers/refreshToken.js";
import { logoutUser } from "../controllers/logoutUser.js";
import { socialLogin } from "../controllers/socialLogin.js";
import auth from "../middleware/auth.js";
import authRateLimit, { forgotPasswordRateLimits, registerRateLimit } from "../middleware/authRateLimit.js";
import { escapeRegExp } from "../utils/escapeRegExp.js";
import { validate } from "../middleware/validate.js";
import {
  registerSchema,
  loginSchema,
  refreshTokenSchema,
} from "../validators/auth.validators.js";

import { forgotPassword } from "../controllers/forgotPassword.js";
import { resetPassword } from "../controllers/resetPassword.js";
import User from "../models/User.model.js";

const router = express.Router();

router.get("/check-username", async (req, res, next) => {
  try {
    const { username } = req.query;
    if (!username || typeof username !== "string" || username.trim().length < 3 || username.length > 30) {
      return res.json({ available: false });
    }
    const existing = await User.findOne({
      username: { $regex: new RegExp(`^${escapeRegExp(username.trim())}$`, "i") },
    });
    return res.json({ available: !existing });
  } catch (error) {
    next(error);
  }
});

router.post("/register", registerRateLimit, validate(registerSchema), registerUser);

router.post("/login", authRateLimit, validate(loginSchema), loginUser);

router.post("/social-login", authRateLimit, socialLogin);

router.post("/forgotpassword", forgotPasswordRateLimits, forgotPassword);

router.put("/resetpassword/:token", authRateLimit, resetPassword);

router.post("/refresh", validate(refreshTokenSchema), refreshAccessToken);

router.post("/logout", validate(refreshTokenSchema), logoutUser);

router.get("/profile", auth, (req, res) => {
  res.json({
    message: "Protected route",
    user: req.user,
  });
});

export default router;
