import jwt from "jsonwebtoken";
import RefreshToken from "../models/RefreshToken.js";
import { storedForms } from "../utils/hashToken.js";
import User from "../models/User.model.js";
import { AppError } from "../utils/AppError.js";

export const refreshAccessToken = async (req, res, next) => {
  try {
    const { refreshToken } = req.body;

    if (!refreshToken) {
      return next(new AppError("Refresh token required", 401));
    }

    const storedToken = await RefreshToken.findOne({ token: storedForms(refreshToken) });

    if (!storedToken || storedToken.revoked || storedToken.expiresAt < new Date()) {
      return next(new AppError("Invalid refresh token", 403));
    }

    let decoded;
    try {
      decoded = jwt.verify(refreshToken, process.env.JWT_SECRET);
    } catch {
      // Signed with an earlier JWT_SECRET. The site logs people out on a 403, but not on a server error.
      return next(new AppError("Invalid refresh token", 403));
    }

    const user = await User.findById(decoded.userId).select("role");
    if (!user) return next(new AppError("Invalid refresh token", 403));

    const newAccessToken = jwt.sign(
      {
        userId: user._id,
        role: user.role,
      },
      process.env.JWT_SECRET,
      { expiresIn: "15m" },
    );

    res.json({
      accessToken: newAccessToken,
    });
  } catch (error) {
    next(error);
  }
};
