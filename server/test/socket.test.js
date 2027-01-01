import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createRequire } from "node:module";
import jwt from "jsonwebtoken";

// Set before the imports below, so a developer's .env is never used.
process.env.JWT_SECRET = "test-secret";
process.env.REDIS_URL = "redis://127.0.0.1:1";
process.env.REDIS_TLS = "false";
const { initSocket } = await import("../src/utils/socket.js");
const { io: connect } = createRequire(new URL("../../client/package.json", import.meta.url))("socket.io-client");

test("only a signed token joins a user's room", async () => {
  const server = http.createServer();
  const io = initSocket(server);
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const url = `http://127.0.0.1:${server.address().port}`;
  const open = (options) => new Promise((done) => {
    const socket = connect(url, { forceNew: true, ...options });
    socket.on("connect", () => done(socket.id));
  });

  const sign = (secret, expiresIn) => jwt.sign({ userId: "ann" }, secret, { expiresIn });
  const owner = await open({ auth: { token: sign("test-secret", "1h") } });
  const expired = await open({ auth: { token: sign("test-secret", -1) } });
  await open({ query: { userId: "ann" } });
  await open({ query: { userId: "ann" }, auth: { token: sign("other-secret", "1h") } });

  assert.deepEqual([...io.sockets.adapter.rooms.get("ann")].sort(), [owner, expired].sort());
});

test.after(() => setImmediate(() => process.exit()));
