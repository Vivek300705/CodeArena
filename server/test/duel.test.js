// Plays whole duels. Run with: node --test test/duel.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { acceptChallenge, cancelDuel, getDuel } from "../src/controllers/duel.controller.js";
import duelService, { DUEL_MS } from "../src/services/duelService.js";
import matchEngine from "../src/services/matchEngine.js";
import { addDuel, duels, installFakes, problems, users } from "./duel-fakes.js";

installFakes();
const [A, B, C] = users.map((u) => u._id);
const [easy, medium, hard] = problems.map((p) => p._id);

const call = async (handler, userId, { params = {}, body = {} } = {}) => {
  const out = { status: 200 };
  const res = { status: (s) => { out.status = s; return res; }, json: (b) => { out.body = b; } };
  await handler({ user: { userId }, params, body }, res, (err) => { out.status = err.statusCode ?? 500; out.error = err.message; });
  return out;
};
const accept = (duelId, userId) => call(acceptChallenge, userId, { body: { duelId } });
const leave = (id, userId) => call(cancelDuel, userId, { params: { id } });
const view = async (id, userId) => (await call(getDuel, userId, { params: { id } })).body.data;
const submit = (id, userId, problemId, verdict = "Accepted") => duelService.processSubmissionVerdict(id, userId, problemId, verdict);
const start = async () => { const id = addDuel(A); assert.equal((await accept(id, B)).status, 200); return id; };
const resetElo = () => users.forEach((u) => { u.elo = 1200; });

test("the judge tells the duel which problem was submitted", () => {
  const worker = readFileSync(new URL("../src/workers/submission.worker.js", import.meta.url), "utf8");
  assert.match(worker.slice(worker.indexOf('"SUBMISSION_UPDATED"')), /problemId: submission\.problemId/);
});

test("joining: problems stay hidden until two players are in, and nobody else gets in", async () => {
  const id = addDuel(A);
  assert.deepEqual((await view(id, A)).duel.problems, []);
  assert.equal((await accept(id, A)).status, 400);
  assert.equal((await accept("nonsense", B)).status, 404);
  assert.equal((await accept(id, B)).status, 200);
  assert.equal((await view(id, A)).duel.problems.length, 3);

  await submit(id, A, easy);
  assert.equal((await accept(id, C)).status, 409);
  assert.equal((await accept(id, B)).status, 200);
  assert.equal((await matchEngine.getMatch(id)).score1, "180", "joining again must not reset the match");

  const second = addDuel(C);
  assert.equal((await accept(second, A)).status, 409, "one running duel at a time");
  await leave(second, C);
  await leave(id, A);
});

test("scoring: each problem counts once, clean solves and first solves earn a bonus", async () => {
  const id = await start();
  assert.equal((await submit(id, A, easy)).points, 180);
  assert.equal(await submit(id, A, easy), undefined);
  assert.equal(await submit(id, A, "9".repeat(24)), undefined);
  assert.equal((await submit(id, B, easy, "Wrong Answer")).points, -20);
  assert.equal((await submit(id, B, easy)).points, 100);
  assert.equal((await matchEngine.getMatch(id)).score2, "80");

  const both = await Promise.all([submit(id, A, medium), submit(id, B, medium)]);
  assert.equal(both.filter((r) => r.isFirstSolver).length, 1);
  await leave(id, A);
});

test("solving everything ends the duel and changes ratings once", async () => {
  resetElo();
  const id = await start();
  assert.equal((await submit(id, A, easy)).solvedAll, false);
  await submit(id, A, medium);
  assert.equal((await submit(id, A, hard)).solvedAll, true);
  await Promise.all([duelService.endDuel(id), duelService.endDuel(id)]);
  const duel = duels.get(id);
  assert.equal(duel.status, "completed");
  assert.equal(duel.winner, A);
  assert.deepEqual(users.map((u) => u.elo), [1216, 1184, 1200]);
  assert.equal(await submit(id, B, easy), undefined);
  assert.equal(await matchEngine.getActiveMatchForUser(A), null);
});

test("leaving: strangers are refused, a running duel is forfeited, a waiting one is cancelled", async () => {
  resetElo();
  const id = await start();
  await submit(id, A, easy);
  assert.equal((await leave(id, C)).status, 403);
  assert.equal(duels.get(id).status, "active");
  assert.equal((await leave(id, A)).status, 200);
  assert.equal(duels.get(id).winner, B, "the leader still loses by leaving");
  assert.deepEqual(users.map((u) => u.elo), [1184, 1216, 1200]);
  assert.equal((await leave(id, B)).status, 409);

  const waiting = addDuel(A);
  await leave(waiting, A);
  assert.equal(duels.get(waiting).status, "cancelled");
  assert.equal((await accept(waiting, B)).status, 409);
});

test("a duel past its time limit ends when someone next opens it", async () => {
  const id = await start();
  await submit(id, B, easy);
  duels.get(id).startTime = new Date(Date.now() - DUEL_MS);
  const { duel } = await view(id, A);
  assert.equal(duel.status, "completed");
  assert.equal(String(duels.get(id).winner), B);
});
