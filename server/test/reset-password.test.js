// The emailed link must open the site and carry a token that works. Run with: node --test test/reset-password.test.js
import test from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import nodemailer from "nodemailer";
import RefreshToken from "../src/models/RefreshToken.js";
import User from "../src/models/User.model.js";
import { forgotPassword } from "../src/controllers/forgotPassword.js";
import { resetPassword } from "../src/controllers/resetPassword.js";

const call = async (handler, req) => {
  const out = { status: 200 };
  const res = { status: (s) => { out.status = s; return res; }, json: (b) => { out.body = b; } };
  await handler(req, res, (err) => { throw err; });
  return out;
};

test("a reset link opens the site and sets the new password once", async (t) => {
  const user = { email: "a@b.co", save: async () => {} };
  t.mock.method(User, "findOne", async (q) =>
    q.email === user.email || (q.resetPasswordToken && q.resetPasswordToken === user.resetPasswordToken) ? user : null);
  const revoke = t.mock.method(RefreshToken, "updateMany", async () => {});
  const sent = [];
  t.mock.method(nodemailer, "createTransport", () => ({ sendMail: async (m) => { sent.push(m); return {}; } }));

  const known = await call(forgotPassword, { body: { email: user.email }, protocol: "https", get: () => "evil.example" });
  const [, origin, token] = sent[0].text.match(/(https?:\/\/\S+)\/reset-password\/([a-f0-9]{40})/);
  assert.equal(origin, "http://localhost:5173");

  const unknown = await call(forgotPassword, { body: { email: "nobody@b.co" } });
  assert.deepEqual(unknown, known);
  assert.equal(sent.length, 1);

  const reset = () => call(resetPassword, { params: { token }, body: { password: "NewPass123" } });
  assert.equal((await reset()).status, 200);
  assert.equal(revoke.mock.callCount(), 1);
  assert.ok(await bcrypt.compare("NewPass123", user.passwordHash));
  assert.equal((await reset()).status, 400);
});
