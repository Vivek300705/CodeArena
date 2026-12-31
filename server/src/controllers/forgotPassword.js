import crypto from "crypto";
import User from "../models/User.model.js";
import { sendEmail } from "../utils/sendEmail.js";

const CLIENT_URL =
  process.env.CLIENT_URL ||
  (process.env.NODE_ENV === "production" ? "https://codearena.sbs" : "http://localhost:5173");

// @desc    Forgot password
// @route   POST /api/auth/forgotpassword
// @access  Public
export const forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email || typeof email !== "string") {
      return res.status(400).json({ success: false, error: "Please provide an email" });
    }

    const user = await User.findOne({ email });

    if (!user) {
      // Same answer as a sent email, so this form can't be used to look up who has an account.
      return res.status(200).json({ success: true, data: "Email sent" });
    }

    // Generate token
    const resetToken = crypto.randomBytes(20).toString("hex");

    // Hash token and set to resetPasswordToken field
    user.resetPasswordToken = crypto.createHash("sha256").update(resetToken).digest("hex");

    // Set expire to 10 minutes
    user.resetPasswordExpire = Date.now() + 10 * 60 * 1000;

    await user.save();

    const resetUrl = `${CLIENT_URL}/reset-password/${resetToken}`;

    const message = `Someone asked to reset the password for your CodeArena account.\n\nOpen this link within 10 minutes to choose a new one:\n\n${resetUrl}\n\nIf this wasn't you, ignore this email and your password stays the same.`;

    try {
      await sendEmail({
        email: user.email,
        subject: "Reset your CodeArena password",
        message,
      });

      res.status(200).json({ success: true, data: "Email sent" });
    } catch (err) {
      console.error(err);
      user.resetPasswordToken = undefined;
      user.resetPasswordExpire = undefined;

      await user.save({ validateBeforeSave: false });

      return res.status(500).json({ success: false, error: "Email could not be sent" });
    }
  } catch (error) {
    next(error);
  }
};
