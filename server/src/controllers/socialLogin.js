import { firebaseAuth } from "../config/firebase.js";
import User from "../models/User.model.js";
import jwt from "jsonwebtoken";
import RefreshToken from "../models/RefreshToken.js";
import { hashToken } from "../utils/hashToken.js";

export const socialLogin = async (req, res) => {
  try {
    const { idToken } = req.body;

    if (!idToken) {
      return res.status(400).json({ success: false, message: "ID token is required" });
    }

    if (!firebaseAuth) {
      // For development without credentials, we might reject or allow a mock if we want
      return res.status(500).json({ 
        success: false, 
        message: "Firebase Admin is not configured on the server. Social login is disabled." 
      });
    }

    // Verify token with Firebase Admin
    const decodedToken = await firebaseAuth.verifyIdToken(idToken);
    
    if (!decodedToken) {
      return res.status(401).json({ success: false, message: "Invalid Firebase token" });
    }

    const { uid, email, email_verified: emailVerified, name, picture } = decodedToken;

    if (!email) {
      return res.status(400).json({ success: false, message: "Your account shares no email address. Please sign up with an email instead." });
    }

    // Check if user exists
    let user = (await User.findOne({ firebaseUid: uid })) || (await User.findOne({ email }));

    // Anyone can claim an unverified address, so it must not open someone else's account.
    if (user && user.firebaseUid !== uid && !emailVerified) {
      return res.status(403).json({ success: false, message: "This email already has an account. Please log in the way you signed up." });
    }

    if (!user) {
      // Create new user
      // Generate a base username from name or email
      let baseUsername = (name || email.split('@')[0]).replace(/[^a-zA-Z0-9]/g, '').substring(0, 20);
      if (baseUsername.length < 3) baseUsername += Math.floor(1000 + Math.random() * 9000);
      
      // Ensure unique username
      let finalUsername = baseUsername;
      let count = 1;
      while (await User.findOne({ username: finalUsername })) {
        finalUsername = `${baseUsername}${count}`;
        count++;
      }

      user = await User.create({
        username: finalUsername,
        email: email,
        firebaseUid: uid,
        avatarUrl: picture,
        role: "contestant" // Default role
      });
    } else if (user.firebaseUid !== uid) {
      // Sign-up never proves who owns an email, but this login does. Whoever made the
      // account may be someone else, so their password and open sessions stop working.
      user.firebaseUid = uid;
      user.passwordHash = undefined;
      user.resetPasswordToken = undefined;
      user.resetPasswordExpire = undefined;
      if (!user.avatarUrl) user.avatarUrl = picture;
      await RefreshToken.updateMany({ userId: user._id }, { revoked: true });
      await user.save();
    }

    // Generate our JWT tokens
    const accessToken = jwt.sign(
      {
        userId: user._id,
        role: user.role,
      },
      process.env.JWT_SECRET,
      { expiresIn: "15m" }
    );

    const refreshToken = jwt.sign(
      {
        userId: user._id,
      },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    await RefreshToken.create({
      userId: user._id,
      token: hashToken(refreshToken),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    // Send response
    res.status(200).json({
      success: true,
      message: "Social login successful",
      accessToken,
      refreshToken,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role,
        elo: user.elo,
        avatarUrl: user.avatarUrl
      }
    });

  } catch (error) {
    console.error("Social login error:", error);
    res.status(401).json({ 
      success: false, 
      message: "Authentication failed. Please try again."
    });
  }
};
