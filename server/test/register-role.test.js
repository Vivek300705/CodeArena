// Signing up must never grant admin rights. Run with: node --test test/register-role.test.js
import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import RefreshToken from "../src/models/RefreshToken.js";
import User from "../src/models/User.model.js";
import { registerUser } from "../src/controllers/registerUser.js";

test("asking for the admin role still creates a contestant", async (t) => {
  process.env.JWT_SECRET = "test-only";
  t.mock.method(User, "findOne", async () => null);
  t.mock.method(User, "create", async (data) => ({ _id: "u1", ...data }));
  t.mock.method(RefreshToken, "create", async () => {});

  let body;
  const res = { status: () => res, json: (b) => { body = b; } };
  const req = { body: { username: "mallory", email: "m@b.co", password: "Passw0rd!", role: "admin" } };
  await registerUser(req, res, (err) => { throw err; });

  assert.equal(User.create.mock.calls[0].arguments[0].role, "contestant");
  assert.equal(body.user.role, "contestant");
  assert.equal(jwt.verify(body.accessToken, "test-only").role, "contestant");
});
