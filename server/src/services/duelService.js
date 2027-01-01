import Problem from "../models/Problem.model.js";
import Submission from "../models/submission.model.js";
import Duel from "../models/Duel.model.js";
import matchEngine from "./matchEngine.js";
import { calculateSubmissionPoints } from "./scoreEngine.js";
import { calculateEloChange } from "./eloService.js";
import User from "../models/User.model.js";
import { AppError } from "../utils/AppError.js";

export const DUEL_MS = 60 * 60 * 1000;

class DuelService {
  async getUnsolvedProblems(user1Id, user2Id, difficulty, limit = 1) {
    // Find all accepted problems for both users
    const solvedSubmissions = await Submission.find({
      userId: { $in: [user1Id, user2Id].filter(Boolean) },
      verdict: "Accepted",
    }).select("problemId");

    const solvedProblemIds = solvedSubmissions.map((sub) => sub.problemId);

    // Query for problems not in solved array matching difficulty
    const problems = await Problem.aggregate([
      {
        $match: {
          _id: { $nin: solvedProblemIds },
          difficulty: difficulty,
          isDeleted: false,
        },
      },
      { $sample: { size: limit } },
    ]);

    return problems;
  }

  async setupDuel(user1Id, user2Id) {
    // Find 3 problems: 1 easy, 1 medium, 1 hard if possible. Fallbacks to random if not enough
    const easy = await this.getUnsolvedProblems(user1Id, user2Id, "easy", 1);
    const mid = await this.getUnsolvedProblems(user1Id, user2Id, "medium", 1);
    const hard = await this.getUnsolvedProblems(user1Id, user2Id, "hard", 1);

    const selectedProblems = [...easy, ...mid, ...hard];
    // If we couldn't find 3 specific difficulty ones, just grab random ones that are NOT already selected
    if (selectedProblems.length < 3) {
      const existingIds = selectedProblems.map(p => p._id);
      const more = await Problem.aggregate([
        {
          $match: {
            isDeleted: false,
            _id: { $nin: existingIds }
          }
        },
        { $sample: { size: 3 - selectedProblems.length } },
      ]);
      selectedProblems.push(...more);
    }

    const players = [{ user: user1Id }];
    if (user2Id && user2Id !== user1Id) {
      players.push({ user: user2Id });
    }

    // Create Duel in DB
    const duelDoc = new Duel({
      players: players,
      problems: selectedProblems.map((p) => ({ problem: p._id })),
      status: "pending",
    });

    await duelDoc.save();

    return { duelId: duelDoc._id.toString(), problems: selectedProblems };
  }

  // Returns null when the duel was not waiting to start, so a second call can't restart it.
  async startDuel(duelId) {
    const duel = await Duel.findOneAndUpdate(
      { _id: duelId, status: "pending", "players.1": { $exists: true } },
      { status: "active", startTime: new Date() },
      { returnDocument: "after" }
    ).populate("problems.problem");
    if (!duel) return null;

    const players = duel.players.map((p) => p.user.toString());
    const problems = duel.problems.map((p) => p.problem);

    try {
      await matchEngine.createMatch(duelId, players, problems);
    } catch (error) {
      await Duel.updateOne({ _id: duelId }, { status: "pending" });
      throw error;
    }

    // closeOverdue covers duels whose timer was lost in a restart.
    setTimeout(() => this.endDuel(duelId).catch(console.error), DUEL_MS).unref();

    // Notify clients that match has started
    if (this.io) {
      this.io.to(`duel:${duelId}`).emit("match:start", {
        matchId: duelId,
        startTime: duel.startTime,
        problems: problems.map(p => ({
          _id: p._id,
          title: p.title,
          difficulty: p.difficulty
        }))
      });
    }

    return duel;
  }

  async processSubmissionVerdict(matchId, userId, problemId, verdict) {
    const matchData = await matchEngine.getMatch(matchId);
    if (!matchData || matchData.status !== "active") return;

    const elapsed = Date.now() - parseInt(matchData.startTime);
    if (elapsed >= DUEL_MS) {
      await this.endDuel(matchId);
      return;
    }

    // Practice submissions made during a duel don't count, nor do repeats of a solved problem.
    const state = await matchEngine.getProblemState(matchId, problemId);
    if (!state || state[`solved:${userId}`]) return;

    const problem = await Problem.findById(problemId);
    if (!problem) return;

    const isCorrect = verdict === "Accepted";
    let isFirstSolver = false;
    if (isCorrect) {
      const solve = await matchEngine.markProblemSolved(matchId, problemId, userId);
      if (!solve.isNewSolve) return;
      isFirstSolver = solve.isFirstSolver;
    } else {
      await matchEngine.addWrongAttempt(matchId, problemId, userId);
    }

    const points = calculateSubmissionPoints(
      problem.difficulty,
      isFirstSolver,
      isCorrect,
      Math.floor(elapsed / 60000),
      parseInt(state[`wrong:${userId}`] || 0)
    );

    const newScore = await matchEngine.addScore(matchId, userId, points);

    const duel = await Duel.findByIdAndUpdate(matchId, {
      $push: {
        logs: {
          message: `${userId} submitted solution for ${problem.title}. Verdict: ${verdict}. Points: ${points}`,
          type: "submission",
        },
      },
      // update the mongo doc scores too
      $set: {
        "players.$[elem].score": newScore
      }
    }, {
      arrayFilters: [ { "elem.user": userId } ]
    });

    return { points, newScore, isFirstSolver, solvedAll: isCorrect && await this.hasSolvedAll(duel, userId) };
  }

  async hasSolvedAll(duel, userId) {
    const states = await Promise.all(
      duel.problems.map((p) => matchEngine.getProblemState(duel._id.toString(), p.problem.toString()))
    );
    return states.every((state) => state?.[`solved:${userId}`]);
  }

  // The highest score wins, unless a player forfeits.
  async endDuel(duelId, forfeitedBy = null) {
    // Only one caller can move it out of "active", so ratings change once.
    const duel = await Duel.findOneAndUpdate(
      { _id: duelId, status: "active" },
      { status: "completed", endTime: new Date() },
      { returnDocument: "after" }
    );
    if (!duel) return null;

    const [p1, p2] = duel.players;
    const matchData = await matchEngine.endMatch(duelId).catch(console.error);
    if (matchData) {
      p1.score = parseInt(matchData.score1);
      p2.score = parseInt(matchData.score2);
    }

    const p1Id = p1.user.toString();
    const p2Id = p2.user.toString();
    const [result1, result2] = forfeitedBy
      ? [Number(forfeitedBy !== p1Id), Number(forfeitedBy !== p2Id)]
      : [p1.score, p2.score];
    if (result1 !== result2) duel.winner = result1 > result2 ? p1Id : p2Id;

    try {
      const [user1, user2] = await Promise.all([User.findById(p1Id), User.findById(p2Id)]);
      const { changeA, changeB } = calculateEloChange(user1.elo ?? 1200, user2.elo ?? 1200, result1, result2);
      p1.ratingChange = changeA;
      p2.ratingChange = changeB;
      await User.findByIdAndUpdate(p1Id, { $inc: { elo: changeA } });
      await User.findByIdAndUpdate(p2Id, { $inc: { elo: changeB } });
    } catch (e) {
      console.error("Elo calculation error:", e);
    }

    await duel.save();
    this.io?.to(`duel:${duelId}`).emit("duel_ended", { duelId });
    return duel;
  }

  async closeOverdue(filter) {
    const overdue = await Duel.find({
      ...filter,
      status: "active",
      startTime: { $lte: new Date(Date.now() - DUEL_MS) },
    }).select("_id");
    for (const { _id } of overdue) await this.endDuel(_id.toString());
  }

  // Leaving before the start cancels the duel; leaving a running one forfeits it.
  async leaveDuel(duelId, userId) {
    const duel = await Duel.findById(duelId);
    if (!duel) throw new AppError("Duel not found", 404);
    if (!duel.players.some((p) => p.user?.toString() === userId)) {
      throw new AppError("You are not a player in this duel", 403);
    }

    const cancelled = await Duel.findOneAndUpdate(
      { _id: duelId, status: "pending" },
      { status: "cancelled", endTime: new Date() }
    );
    if (cancelled) {
      this.io?.to(`duel:${duelId}`).emit("duel_cancelled", { duelId });
      return;
    }

    if (!(await this.endDuel(duelId, userId))) throw new AppError("This duel is already over", 409);
  }

  setIo(io) {
    this.io = io;
  }
}

export default new DuelService();
