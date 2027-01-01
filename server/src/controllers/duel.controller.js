import { toPlayerProblem } from "../utils/judge.js";
import duelService, { DUEL_MS } from "../services/duelService.js";
import mongoose from "mongoose";
import Duel from "../models/Duel.model.js";
import matchEngine from "../services/matchEngine.js";
import { AppError } from "../utils/AppError.js";

// POST /duel/challenge
// Starts a pending match, returning the room code / duelId
export const challengeUser = async (req, res, next) => {
  try {
    const user1Id = req.user.userId;
    const { opponentId } = req.body; // Can be empty for random matchmaking or specific user

    // For now we assume a specific opponent
    const { duelId } = await duelService.setupDuel(
      user1Id,
      opponentId // removed fallback to user1Id
    );

    res.status(201).json({
      success: true,
      // The problems stay secret until the opponent joins.
      data: { duelId },
      message: "Challenge created",
    });
  } catch (error) {
    next(error);
  }
};

// POST /duel/accept
export const acceptChallenge = async (req, res, next) => {
  try {
    const { duelId } = req.body;
    const userId = req.user.userId;

    const duel = mongoose.isValidObjectId(duelId) && (await Duel.findById(duelId));
    if (!duel) throw new AppError("Duel not found", 404);

    const creatorId = duel.players[0].user.toString();
    const isPlayer = duel.players.some((p) => p.user?.toString() === userId);

    if (duel.status === "pending") {
      if (creatorId === userId) throw new AppError("You created this duel. Send the code to your opponent", 400);

      // Each player can only be scored in one duel at a time.
      const busy = { "players.user": { $in: [userId, creatorId] } };
      await duelService.closeOverdue(busy);
      const running = await Duel.findOne({ ...busy, status: "active" });
      if (running) {
        const isMine = running.players.some((p) => p.user?.toString() === userId);
        throw new AppError(
          isMine ? "Finish or leave your current duel first" : "Your opponent is still in another duel",
          409
        );
      }

      if (!isPlayer) {
        const joined = await Duel.updateOne(
          { _id: duelId, status: "pending", "players.1": { $exists: false } },
          { $push: { players: { user: userId } } }
        );
        if (!joined.modifiedCount) throw new AppError("This duel already has two players", 409);
      }

      await duelService.startDuel(duelId);
    } else if (!isPlayer || duel.status !== "active") {
      throw new AppError("This duel is no longer open", 409);
    }

    res.status(200).json({
      success: true,
      message: "Duel started",
      data: { duelId },
    });
  } catch (error) {
    next(error);
  }
};

// GET /duel/:id
export const getDuel = async (req, res, next) => {
  try {
    const { id } = req.params;
    
    if (!mongoose.isValidObjectId(id)) throw new AppError("Duel not found", 404);
    await duelService.closeOverdue({ _id: id });

    // Check volatile state first
    const activeMatch = await matchEngine.getMatch(id);
    const duelDoc = await Duel.findById(id)
      .populate("players.user", "username")
      .populate("problems.problem", "title difficulty description boilerplates examples tags timeLimit memoryLimit driverCode.language");

    if (!duelDoc) {
      return res.status(404).json({ success: false, message: "Duel not found" });
    }

    const duel = duelDoc.toObject();
    duel.problems = duel.status === "pending"
      ? []
      : duel.problems.map((p) => ({ ...p, problem: p.problem && toPlayerProblem(p.problem) }));

    res.status(200).json({
      success: true,
      data: {
        duel,
        endsAt: duelDoc.startTime ? new Date(duelDoc.startTime.getTime() + DUEL_MS) : null,
        activeState: activeMatch || null,
      },
    });
  } catch (error) {
    next(error);
  }
};

// POST /duel/:id/powerup
export const triggerPowerup = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { powerupType } = req.body;
    const userId = req.user.userId;

    if (!["freeze", "hint"].includes(powerupType)) throw new AppError("Unknown power-up", 400);

    const activeMatch = await matchEngine.getMatch(id);
    if (!activeMatch) {
      return res.status(400).json({ success: false, message: "Duel is not active" });
    }

    // Here we would handle the powerup (store in redis or DB logs)
    // For now simply log it
    const used = await Duel.updateOne({ _id: id, "players.user": userId }, {
      $push: {
        logs: {
          message: `${userId} used powerup: ${powerupType}`,
          type: "powerup",
        },
      },
    });
    if (!used.matchedCount) throw new AppError("You are not in this duel", 403);

    res.status(200).json({
      success: true,
      message: `Powerup ${powerupType} triggered`,
    });
  } catch (error) {
    next(error);
  }
};

// GET /duel/history
export const getDuelHistory = async (req, res, next) => {
  try {
    const userId = req.user.userId;

    await duelService.closeOverdue({ "players.user": userId });

    const history = await Duel.find({
      "players.user": userId,
      status: { $in: ["active", "completed"] },
    })
      .populate("players.user", "username")
      .populate("winner", "username")
      .sort({ createdAt: -1 })
      .limit(20);

    res.status(200).json({
      success: true,
      data: history,
    });
  } catch (error) {
    next(error);
  }
};

export const cancelDuel = async (req, res, next) => {
  try {
    const { id } = req.params;
    await duelService.leaveDuel(id, req.user.userId);
    res.status(200).json({ success: true, message: "You left the duel" });
  } catch (error) {
    next(error);
  }
};
