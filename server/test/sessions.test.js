// Logins must renew with the right role and nothing else. Run with: node --test test/sessions.test.js
import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import RefreshToken from "../src/models/RefreshToken.js";
import User from "../src/models/User.model.js";
import auth from "../src/middleware/auth.js";
import { loginUser } from "../src/controllers/loginUser.js";
import { refreshAccessToken } from "../src/controllers/refreshToken.js";

process.env.JWT_SECRET = "test-only";
const call = async (handler, req) => {
  const out = {};
  const res = { status: () => res, json: (b) => { out.body = b; } };
  await handler(req, res, (err) => { out.passed = true; out.error = err; });
  return out;
};
const refreshToken = jwt.sign({ userId: "u1" }, "test-only");
const stored = (fields) => async () => ({ expiresAt: new Date(Date.now() + 1000), revoked: false, ...fields });

test("renewing a login keeps the user's current role", async (t) => {
  t.mock.method(RefreshToken, "findOne", stored());
  t.mock.method(User, "findById", () => ({ select: async () => ({ _id: "u1", role: "admin" }) }));
  const { body } = await call(refreshAccessToken, { body: { refreshToken } });
  assert.equal(jwt.verify(body.accessToken, "test-only").role, "admin");
  const ok = await call(auth, { headers: { authorization: `Bearer ${body.accessToken}` } });
  assert.ok(ok.passed && !ok.error);
});

test("ended logins are not renewed, and a refresh token opens nothing by itself", async (t) => {
  for (const fields of [{ revoked: true }, { expiresAt: new Date(0) }]) {
    t.mock.method(RefreshToken, "findOne", stored(fields));
    assert.equal((await call(refreshAccessToken, { body: { refreshToken } })).error.statusCode, 403);
  }
  t.mock.method(RefreshToken, "findOne", stored());
  const oldSecret = jwt.sign({ userId: "u1" }, "before-the-change");
  assert.equal((await call(refreshAccessToken, { body: { refreshToken: oldSecret } })).error.statusCode, 403);
  assert.equal((await call(auth, { headers: { authorization: `Bearer ${refreshToken}` } })).error.statusCode, 401);
});

test("an account without a password refuses password logins", async (t) => {
  t.mock.method(User, "findOne", async () => ({ _id: "u1", email: "a@b.co" }));
  const { error } = await call(loginUser, { body: { email: "a@b.co", password: "anything" } });
  assert.equal(error.statusCode, 401);
});
