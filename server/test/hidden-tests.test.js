// Players must never receive hidden tests or driver code. Run with: node --test test/hidden-tests.test.js
import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { getProblemById, getProblemBySlug, getProblems } from "../src/controllers/problem.controller.js";
import { challengeUser } from "../src/controllers/duel.controller.js";
import duelService from "../src/services/duelService.js";

const full = {
  _id: "661abc123def456789abcdef",
  title: "Two Sum",
  slug: "two-sum",
  difficulty: "easy",
  description: "text",
  boilerplates: [{ language: "cpp", code: "class Solution {};" }],
  testcases: [{ input: "1", output: "SECRET", isHidden: true }],
  driverCode: [{ language: "cpp", code: "SECRET" }],
};

const call = async (handler, req) => {
  let body;
  const res = { status: () => res, json: (b) => { body = b; } };
  await handler(req, res, (err) => { throw err; });
  return body;
};

const assertPublic = (problem) => {
  assert.equal(problem.title, "Two Sum");
  assert.doesNotMatch(JSON.stringify(problem), /SECRET|testcases|driverCode/);
};

test("problem endpoints leave out private fields", async (t) => {
  // Stands in for MongoDB by applying the exclusions the controller asked for.
  t.mock.method(mongoose.Query.prototype, "exec", async function () {
    const excluded = Object.keys(this.projection() ?? {}).map((k) => k.replace(/^-/, ""));
    return Object.fromEntries(Object.entries(full).filter(([k]) => !excluded.includes(k)));
  });
  for (const problem of [
    await call(getProblemById, { params: { id: full._id } }),
    await call(getProblemBySlug, { params: { slug: full.slug } }),
  ]) {
    assertPublic(problem);
    assert.ok(problem.boilerplates && problem.description);
  }

  const short = (await call(getProblems, { query: {} })).problems;
  assertPublic(short);
  assert.equal(short.description, undefined);
  const withText = (await call(getProblems, { query: { full: "true" } })).problems;
  assertPublic(withText);
  assert.equal(withText.description, "text");
});

test("creating a duel leaves out private fields", async (t) => {
  t.mock.method(duelService, "setupDuel", async () => ({ duelId: "d1", problems: [full] }));
  const { data } = await call(challengeUser, { user: { userId: "u1" }, body: {} });
  assert.equal(data.duelId, "d1");
  assertPublic(data.problems[0]);
});
