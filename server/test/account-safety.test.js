// Accounts, limits and hidden tests must stay private. Run with: node --test test/account-safety.test.js
import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import RefreshToken from "../src/models/RefreshToken.js";
import User from "../src/models/User.model.js";
import Duel from "../src/models/Duel.model.js";
import matchEngine from "../src/services/matchEngine.js";
import { firebaseAuth } from "../src/config/firebase.js";
import { socialLogin } from "../src/controllers/socialLogin.js";
import { triggerPowerup } from "../src/controllers/duel.controller.js";
import { chatRateLimit, forgotPasswordRateLimits } from "../src/middleware/authRateLimit.js";
import { playerError } from "../src/utils/judge.js";
import { hashToken, storedForms } from "../src/utils/hashToken.js";
import { errorHandler } from "../src/middleware/errorHandler.js";
import requestLogger from "../src/middleware/requestLogger.js";
import { getProblems } from "../src/controllers/problem.controller.js";
import Problem from "../src/models/Problem.model.js";

process.env.JWT_SECRET = "test-only";
const call = async (handler, req) => {
  const out = { status: 200 };
  const res = { status: (s) => { out.status = s; return res; }, json: (b) => { out.body = b; } };
  await handler(req, res, (err) => { out.error = err; });
  return out;
};

test("Google login takes an account back from whoever registered the email", async (t) => {
  let verified = true;
  t.mock.method(firebaseAuth, "verifyIdToken", async () => ({ uid: "owner", email: "a@b.co", email_verified: verified }));
  const created = t.mock.method(RefreshToken, "create", async () => {});
  const revoke = t.mock.method(RefreshToken, "updateMany", async () => {});
  for (const firebaseUid of [undefined, "stranger"]) {
    const user = { _id: "u1", email: "a@b.co", passwordHash: "stranger's", firebaseUid, save: async () => {} };
    t.mock.method(User, "findOne", async (q) => (q.email === user.email || q.firebaseUid === user.firebaseUid ? user : null));

    verified = false;
    assert.equal((await call(socialLogin, { body: { idToken: "x" } })).status, 403);
    assert.equal(user.passwordHash, "stranger's");

    verified = true;
    assert.equal((await call(socialLogin, { body: { idToken: "x" } })).status, 200);
    assert.deepEqual([user.firebaseUid, user.passwordHash], ["owner", undefined]);

    user.passwordHash = "owner's own, set by a reset email";
    await call(socialLogin, { body: { idToken: "x" } });
    assert.ok(user.passwordHash);
  }
  assert.equal(revoke.mock.callCount(), 2);
  assert.match(created.mock.calls[0].arguments[0].token, /^[a-f0-9]{64}$/); // stored hashed
});

test("limits are per inbox and per chat user", async (t) => {
  const app = express().use(express.json());
  app.post("/forgot", forgotPasswordRateLimits, (req, res) => res.end());
  app.post("/chat", (req, res, next) => { req.user = { userId: req.body.id }; next(); }, chatRateLimit, (req, res) => res.end());
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise((done) => server.once("listening", done));
  const post = async (path, body) => (await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  })).status;

  for (const email of ["a@b.co", " A@b.co", "a@B.co"]) assert.equal(await post("/forgot", { email }), 200);
  assert.equal(await post("/forgot", { email: "a@b.co" }), 429);
  assert.equal(await post("/forgot", { email: "c@b.co" }), 200);

  for (let i = 0; i < 30; i++) assert.equal(await post("/chat", { id: "ann" }), 200);
  assert.equal(await post("/chat", { id: "ann" }), 429);
  assert.equal(await post("/chat", { id: "bob" }), 200);
});

test("hidden tests never show up in error messages", () => {
  assert.equal(playerError({ isHidden: false }, "line 3: oops", "code 1"), "line 3: oops");
  assert.doesNotMatch(playerError({ isHidden: true }, "SECRET INPUT", "Program stopped with code 1"), /SECRET/);
});

test("only players can use a power-up", async (t) => {
  t.mock.method(matchEngine, "getMatch", async () => ({}));
  t.mock.method(Duel, "updateOne", async (q) => ({ matchedCount: q["players.user"] === "ann" ? 1 : 0 }));
  const use = (userId, powerupType) => call(triggerPowerup, { params: { id: "d1" }, body: { powerupType }, user: { userId } });
  assert.equal((await use("ann", "freeze")).status, 200);
  assert.equal((await use("eve", "freeze")).error.statusCode, 403);
  assert.equal((await use("ann", "<any text>")).error.statusCode, 400);
});

test("stored logins are hashed, and older ones still renew", () => {
  assert.deepEqual(storedForms("abc"), { $in: [hashToken("abc"), "abc"] });
  assert.notEqual(hashToken("abc"), "abc");
});

test("unexpected errors hide their details, expected ones explain themselves", async () => {
  const answer = (err) => {
    const out = {};
    const res = { status: (s) => { out.status = s; return res; }, json: (b) => { out.message = b.message; } };
    errorHandler(err, { path: "/x" }, res);
    return out;
  };
  assert.doesNotMatch(answer(new Error("connect db.internal:27017")).message, /internal/);
  assert.deepEqual(answer(Object.assign(new Error("No"), { statusCode: 403 })), { status: 403, message: "No" });
  const bad = (query) => Problem.findOne(query).then(assert.fail, answer);
  assert.deepEqual(await bad({ _id: "two-sum" }), { status: 404, message: "Problem not found" });
  assert.deepEqual(await bad({ timeLimit: "abc" }), { status: 400, message: "Invalid timeLimit" });
  const duplicate = Object.assign(new Error("E11000 collection: codearena.problems"), { code: 11000, keyPattern: { title: 1 } });
  assert.deepEqual(answer(duplicate), { status: 409, message: "That title is already taken" });
});

test("reset links never reach the log", () => {
  const req = { method: "PUT", url: "/auth/resetpassword/abc123?x=1", headers: {}, socket: {} };
  requestLogger(req, { on() {}, removeListener() {}, headersSent: false });
  const shown = JSON.stringify(req.log.bindings());
  assert.match(shown, /REDACTED/);
  assert.doesNotMatch(shown, /abc123/);
});

test("odd list requests are bounded", async (t) => {
  t.mock.method(Problem, "countDocuments", async () => 0);
  const asked = {};
  const query = { select: () => query, sort: () => query, skip: (n) => { asked.skip = n; return query; }, limit: async (n) => { asked.limit = n; return []; } };
  t.mock.method(Problem, "find", () => query);
  const list = async (q) => { const { error } = await call(getProblems, { query: q }); assert.ifError(error); return { ...asked }; };
  assert.deepEqual(await list({}), { skip: 0, limit: 10 });
  assert.deepEqual(await list({ page: "3", limit: "20" }), { skip: 40, limit: 20 });
  assert.deepEqual(await list({ page: "-4", limit: "999999999", tags: ["a", "b"] }), { skip: 0, limit: 1000 });
});

test.after(() => setImmediate(() => process.exit()));
