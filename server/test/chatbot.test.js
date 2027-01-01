import { test, mock } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

test("the assistant searches for problems and sends Gemini its signature back", async (t) => {
  const asked = [];
  const gemini = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    asked.push(JSON.parse(body));
    const call = { functionCall: { name: "searchProblems", args: { query: "array" } }, thoughtSignature: "c2ln" };
    const parts = asked.length === 1 ? [call] : [{ text: "Try Two Sum" }];
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ candidates: [{ content: { role: "model", parts } }] }));
  });
  await new Promise((done) => gemini.listen(0, "127.0.0.1", done));
  t.after(() => gemini.close());
  process.env.GEMINI_API_KEY = "test";
  process.env.GOOGLE_GEMINI_BASE_URL = `http://127.0.0.1:${gemini.address().port}`;

  const { default: Problem } = await import("../src/models/Problem.model.js");
  const found = [{ _id: "1", title: "Two Sum", difficulty: "easy", tags: ["Array"] }];
  const query = { select: () => query, sort: () => query, limit: () => query, lean: async () => found };
  mock.method(Problem, "find", () => query);
  const { handleChat } = await import("../src/controllers/chatbot.controller.js");

  const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
  await handleChat({ body: { message: "an array problem" } }, res);

  assert.deepEqual(res.body, { response: "Try Two Sum" });
  const [, modelTurn, results] = asked[1].contents;
  assert.equal(modelTurn.parts[0].thoughtSignature, "c2ln");
  assert.match(results.parts[0].functionResponse.response.result, /Two Sum/);
});
