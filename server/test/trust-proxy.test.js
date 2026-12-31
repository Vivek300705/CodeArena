// Each visitor behind Render's proxies gets their own rate limit. Run with: node --test test/trust-proxy.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const PORT = "18765";
const PROXIES = "172.71.195.123, 10.226.90.65"; // Cloudflare, then Render's load balancer

const remaining = async (forwardedFor) => {
  const res = await fetch(`http://127.0.0.1:${PORT}/api-docs.json`, {
    headers: { "X-Forwarded-For": `${forwardedFor}, ${PROXIES}` },
  });
  return Number(res.headers.get("ratelimit-remaining"));
};

test("forwarded clients get separate limits and cannot spoof a new one", { timeout: 60000 }, async (t) => {
  const server = spawn(process.execPath, ["src/main.js"], {
    // Closed ports keep the test away from any real database or Redis.
    env: {
      ...process.env,
      RENDER: "true",
      PORT,
      MONGODB_URI: "mongodb://127.0.0.1:1/test",
      REDIS_URL: "redis://127.0.0.1:1",
      USE_DOCKER: "true",
    },
    stdio: "ignore",
  });
  t.after(() => server.kill());

  for (;;) {
    assert.equal(server.exitCode, null, "server exited early");
    if (await fetch(`http://127.0.0.1:${PORT}/health`).catch(() => null)) break;
    await new Promise((r) => setTimeout(r, 200));
  }

  assert.equal(await remaining("203.0.113.1"), 199);
  assert.equal(await remaining("203.0.113.2"), 199);
  assert.equal(await remaining("198.51.100.7, 203.0.113.1"), 198);
  assert.equal(await remaining("198.51.100.8, 203.0.113.1"), 197);
});
