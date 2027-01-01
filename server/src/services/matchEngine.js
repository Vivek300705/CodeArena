import redisClient from "../config/redis.js";

const DUEL_PREFIX = "duel:";

class MatchEngine {
  async createMatch(matchId, players, problems) {
    const matchKey = `${DUEL_PREFIX}${matchId}`;
    const startTime = Date.now();

    // Store basic match info
    await redisClient.hSet(matchKey, {
      status: "active",
      startTime: startTime,
      player1: players[0],
      player2: players[1],
      score1: 0,
      score2: 0,
    });

    // Store problems state
    for (const problem of problems) {
      const key = `${matchKey}:problems:${problem._id}`;
      await redisClient.hSet(key, "status", "unsolved");
      await redisClient.expire(key, 7200);
    }

    // Expire match after 2 hours max to prevent memory leaks
    await redisClient.expire(matchKey, 7200); 

    // Store reverse mapping for user -> match
    await redisClient.set(`active_match:${players[0]}`, matchId, { EX: 7200 });
    await redisClient.set(`active_match:${players[1]}`, matchId, { EX: 7200 });
    
    return { matchId, startTime, players, problems };
  }

  async getMatch(matchId) {
    const matchKey = `${DUEL_PREFIX}${matchId}`;
    const matchData = await redisClient.hGetAll(matchKey);
    return Object.keys(matchData).length === 0 ? null : matchData;
  }

  async getActiveMatchForUser(userId) {
    return await redisClient.get(`active_match:${userId}`);
  }

  async getProblemState(matchId, problemId) {
    const key = `${DUEL_PREFIX}${matchId}:problems:${problemId}`;
    const state = await redisClient.hGetAll(key);
    return Object.keys(state).length === 0 ? null : state;
  }

  // Both writes are atomic, so two verdicts arriving together can't both count as first.
  async markProblemSolved(matchId, problemId, userId) {
    const key = `${DUEL_PREFIX}${matchId}:problems:${problemId}`;
    const isNewSolve = Boolean(await redisClient.hSetNX(key, `solved:${userId}`, "1"));
    const isFirstSolver = isNewSolve && Boolean(await redisClient.hSetNX(key, "firstSolver", userId));
    return { isNewSolve, isFirstSolver };
  }

  async addWrongAttempt(matchId, problemId, userId) {
    await redisClient.hIncrBy(`${DUEL_PREFIX}${matchId}:problems:${problemId}`, `wrong:${userId}`, 1);
  }

  async addScore(matchId, userId, points) {
    const matchData = await this.getMatch(matchId);
    if (!matchData) return null;
    const field = matchData.player1 === userId ? "score1" : "score2";
    return await redisClient.hIncrBy(`${DUEL_PREFIX}${matchId}`, field, points);
  }

  async endMatch(matchId) {
    const matchKey = `${DUEL_PREFIX}${matchId}`;
    const matchData = await this.getMatch(matchId);
    if (!matchData) return null;

    await redisClient.hSet(matchKey, "status", "completed");
    // Cleanup reverse mapping
    await redisClient.del(`active_match:${matchData.player1}`);
    await redisClient.del(`active_match:${matchData.player2}`);

    return matchData;
  }
}

export default new MatchEngine();
