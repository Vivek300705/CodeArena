// Problems must be editable and solvable. Run with: node --test test/judge.test.js
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Problem from "../src/models/Problem.model.js";
import sanitizeCode from "../src/middleware/sanitizeCode.js";
import { updateProblem } from "../src/controllers/problem.controller.js";
import { sameOutput, toPlayerProblem } from "../src/utils/judge.js";

process.env.USE_DOCKER = "false";
const { executeCode } = await import("../src/workers/executor.js");
// Inside the server folder on purpose: its "type": "module" used to break every JavaScript answer.
const root = fs.mkdtempSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "tmp-judge-"));
fs.chmodSync(root, 0o755); // on Linux the run's own user must get in
after(() => fs.rmSync(root, { recursive: true, force: true }));

test("JavaScript answers can use require", { skip: process.platform !== "win32" && process.getuid() !== 0 }, async () => {
  const tcDir = path.join(root, "tc_0");
  fs.mkdirSync(tcDir);
  fs.writeFileSync(path.join(tcDir, "solution.js"), "console.log(Number(require('fs').readFileSync(0, 'utf8')) + 1)");
  fs.writeFileSync(path.join(tcDir, "input.txt"), "41\n");
  const { stdout, stderr } = await executeCode({ language: "node", tcDir, fileName: "solution.js" });
  assert.deepEqual([stdout.trim(), stderr], ["42", ""]);
});

test("any admin can save a problem, whoever created it", async (t) => {
  const problem = new Problem({ title: "Old", description: "d", difficulty: "easy", createdBy: "a".repeat(24) });
  t.mock.method(Problem.collection, "insertOne", async () => ({ acknowledged: true }));
  t.mock.method(Problem, "findById", async () => problem);
  let body;
  const req = { params: { id: "x" }, user: { userId: "b".repeat(24) }, body: { title: "New Name" } };
  await updateProblem(req, { json: (b) => { body = b; } }, (err) => { throw err; });
  assert.equal(body.slug, "new-name");
});

test("template literals are accepted", () => {
  let passed = false;
  sanitizeCode({ body: { code: "console.log(`${$(1)}`)" } }, {}, () => { passed = true; });
  assert.ok(passed);
});

test("only spaces at line ends are forgiven", () => {
  assert.ok(sameOutput("1 2 \r\n3 \n", "1 2\n3"));
  for (const wrong of ["1  2\n3", "12\n3", "1 2\n\n3", "1 2 3"]) assert.ok(!sameOutput(wrong, "1 2\n3"), wrong);
});

test("players see which languages work, not the judge code", () => {
  const driverCode = ["cpp", "java"].map((language) => ({ language }));
  assert.deepEqual(toPlayerProblem({ title: "T", testcases: [1], driverCode }), { title: "T", languages: ["cpp"] });
});
