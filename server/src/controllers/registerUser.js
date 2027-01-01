import User from "../models/User.model.js";
import logger from "../config/logger.js";
import { hashPassword } from "../utils/password.utils.js";
import { AppError } from "../utils/AppError.js";
import jwt from "jsonwebtoken";
import RefreshToken from "../models/RefreshToken.js";
import { hashToken } from "../utils/hashToken.js";

export const registerUser = async (req, res, next) => {
  try {
    const { username, email, password } = req.body;

    logger.info("Register request received");

    if (!username || !email || !password) {
      logger.warn("Please provide all the required fields");
      return next(
        new AppError("Username, email and password are required", 400),
      );
    }

    const existingUser = await User.findOne({
      $or: [
        { email: email.toLowerCase() },
        { username: username.trim() },
      ],
    });

    if (existingUser) {
      if (existingUser.email.toLowerCase() === email.toLowerCase()) {
        logger.warn({ email }, "User with this email already exists");
        return next(new AppError("An account with this email already exists", 409));
      }
      logger.warn({ username }, "User with this username already exists");
      return next(new AppError("Username is already taken", 409));
    }

    const passwordHash = await hashPassword(password);

    const user = await User.create({
      username: username.trim(),
      email: email.toLowerCase(),
      passwordHash,
      role: "contestant", // never from the request: anyone can call this route
    });

    logger.info({ userId: user._id, email }, "User registered successfully");

    const accessToken = jwt.sign(
      {
        userId: user._id,
        role: user.role,
      },
      process.env.JWT_SECRET,
      { expiresIn: "15m" },
    );

    const refreshToken = jwt.sign(
      {
        userId: user._id,
      },
      process.env.JWT_SECRET,
      { expiresIn: "7d" },
    );

    await RefreshToken.create({
      userId: user._id,
      token: hashToken(refreshToken),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    const userData = {
      id: user._id,
      username: user.username,
      email: user.email,
      role: user.role,
      elo: user.elo,
    };

    res.status(201).json({
      status: "success",
      message: "User registered successfully",
      accessToken,
      refreshToken,
      user: userData,
      data: userData,
    });
  } catch (error) {
    logger.error(error, "Register error");
    next(error);
  }
};
