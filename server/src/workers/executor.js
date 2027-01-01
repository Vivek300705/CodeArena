import { spawn, spawnSync } from "child_process";
import fs from "fs";
import path from "path";
import logger from "../config/logger.js";

const MAX_OUTPUT = 5 * 1024 * 1024;
const COMPILE_TIMEOUT_MS = 60000; // the free Render plan has a fraction of a CPU
const isWindows = process.platform === "win32";
const NO_NETWORK = "/usr/local/bin/no-network"; // built from no-network.c by the Dockerfiles
const python = isWindows ? "python" : "python3";

// Direct-mode commands. Compilers run in <run>/build, programs in <run>/tc_N.
const main = `"${path.join("..", "build", "main")}"`;
const LANGUAGES = {
  cpp: { compile: "g++ solution.cpp -O2 -o main", run: main, capMemory: true },
  c: { compile: "gcc solution.c -O2 -o main -lm", run: main, capMemory: true },
  rust: { compile: "rustc -o main solution.rs", run: main, capMemory: true },
  go: { compile: "go build -o main solution.go", run: main },
  java: { compile: "javac solution.java", run: `java -cp "${path.join("..", "build")}" solution`, startupCpu: 2 },
  python: { run: `${python} solution.py`, capMemory: true },
  node: { run: "node solution.js" },
};

/**
 * Helper: Normalize Windows path for Docker volume mounts.
 * Converts D:\project\... → /d/project/...
 */
const normalizePathForDocker = (absolutePath) => {
  return absolutePath
    .replace(/^([A-Za-z]):\\/, (match, drive) => `/${drive.toLowerCase()}/`)
    .replace(/\\/g, "/");
};

const seconds = (ms) => (ms === 1000 ? "1 second" : `${ms / 1000} seconds`);

/**
 * Helper: Run a command (Docker or local) with timeout.
 */
const runCommandWrapper = (cmd, timeoutMs, options = {}) => {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, { shell: true, windowsHide: true, ...options });

    let stdout = "";
    let stderr = "";
    let isDone = false;

    const fail = (message, code) => {
      if (isDone) return;
      isDone = true;
      clearTimeout(timer);
      child.kill("SIGKILL");
      reject(Object.assign(new Error(message), { code, stdout, stderr }));
    };
    const timer = setTimeout(() => fail(`Your program ran for more than ${seconds(timeoutMs)}`, 124), timeoutMs);

    child.stdout.on("data", (data) => {
      stdout += data;
      if (stdout.length > MAX_OUTPUT) {
        stdout = "";
        fail("Output Limit Exceeded", 1);
      }
    });
    child.stderr.on("data", (data) => {
      if (stderr.length < MAX_OUTPUT) stderr += data;
    });

    child.on("error", (err) => fail(err.message, err.code));
    child.on("close", (code, signal) => {
      // Sent when the CPU limit runs out.
      if (signal === "SIGXCPU") return fail(`Your program took longer than ${seconds(options.timeLimit)}`, 124);
      if (code !== 0) return fail(`Program stopped with ${signal || `code ${code}`}`, code ?? 1);
      if (isDone) return;
      isDone = true;
      clearTimeout(timer);
      resolve({ stdout, stderr });
    });
  });
};

/** Some hosts may not allow the block. Every run would then fail, so say why when the server starts. */
export const checkNetworkBlock = () => {
  if (isWindows || process.env.USE_DOCKER !== "false") return;
  const { stderr, error } = spawnSync(NO_NETWORK, [python, "-c", "import socket; socket.socket()"], { encoding: "utf8", env: { PATH: process.env.PATH } });
  const works = stderr?.includes("PermissionError") ?? false;
  if (works) logger.info("Network block for user code works");
  else logger.error({ stderr, err: error }, "Network block for user code does not work");
  return works;
};

let nextUid = 20000;

/**
 * Direct execution shares a container with the API, so user code runs as a throwaway
 * user with an empty environment and no network: it cannot read our secrets or other players' runs.
 * shortcut: a shared CPU and kernel, use a separate sandbox service for real traffic.
 */
const executeDirectly = async ({ lang, tcDir, fileName, memoryLimit, timeLimit, timeoutMs }) => {
  const isolate = !isWindows;
  if (isolate && process.getuid() !== 0) {
    throw new Error("Refusing to run user code: direct execution must start as root so it can drop to a throwaway user.");
  }
  if (isolate && !fs.existsSync(NO_NETWORK)) throw new Error(`Refusing to run user code: ${NO_NETWORK} is missing.`);

  const buildDir = path.join(path.dirname(tcDir), "build");
  const isNewRun = !fs.existsSync(buildDir);
  if (isNewRun) fs.mkdirSync(buildDir);

  // The first test creates the run's user; later tests reuse the owner of its build folder.
  let uid;
  if (isolate) {
    if (isNewRun) nextUid = nextUid >= 60000 ? 20000 : nextUid + 1;
    uid = isNewRun ? nextUid : fs.statSync(buildDir).uid;
  }
  const own = (dir) => {
    if (!isolate) return;
    fs.chownSync(dir, uid, uid);
    fs.chmodSync(dir, 0o700);
  };

  const run = async (command, cwd, ms, limits) => {
    if (!isolate) return runCommandWrapper(command, ms, { cwd });
    try {
      // exec replaces the shell, which would add its own line about a crash to the player's errors.
      return await runCommandWrapper(`ulimit ${limits} && exec ${NO_NETWORK} ${command}`, ms, {
        timeLimit,
        cwd,
        uid,
        gid: uid,
        shell: "/bin/bash",
        env: { PATH: "/usr/local/bin:/usr/bin:/bin", HOME: cwd, TMPDIR: cwd, LANG: "C.UTF-8" },
      });
    } finally {
      // Ends anything the program left running, as that user, so it can only reach its own processes.
      spawnSync("/bin/bash", ["-c", "kill -9 -1"], { uid, gid: uid, env: {} });
    }
  };

  if (lang.compile && isNewRun) {
    fs.copyFileSync(path.join(tcDir, fileName), path.join(buildDir, fileName));
    own(buildDir);
    try {
      await run(lang.compile, buildDir, COMPILE_TIMEOUT_MS, "-u 256 -f 262144");
    } catch (err) {
      fs.rmSync(buildDir, { recursive: true, force: true }); // so the next test reports the same error
      if (err.code === 124) err.message = "Compilation took too long";
      throw Object.assign(err, { code: 1, isCompileError: true });
    }
  }
  // Without this, Node applies our own package.json ("type": "module") and every `require` fails.
  if (fileName.endsWith(".js")) fs.writeFileSync(path.join(tcDir, "package.json"), "{}");
  own(buildDir);
  own(tcDir);

  const memory = lang.capMemory ? ` -v ${(memoryLimit || 256) * 1024}` : "";
  // Counts the program's own processor time, so a busy server doesn't fail anyone.
  // shortcut: Linux counts whole seconds, so 1500 ms allows 2. Measure it ourselves if that ever matters.
  const cpu = Math.max(1, Math.ceil(timeLimit / 1000)) + (lang.startupCpu ?? 0);
  // The soft limit sends SIGXCPU, which tells a timeout from a crash. The hard one stops programs that ignore it.
  const start = Date.now();
  const result = await run(`${lang.run} < input.txt`, tcDir, timeoutMs, `-u 128 -f 65536${memory} && ulimit -S -t ${cpu} && ulimit -H -t ${cpu + 1}`);
  return { ...result, runtime: Date.now() - start };
};

// One direct run at a time: several compilers at once would exhaust a small server.
let lastRun = Promise.resolve();

/**
 * Execute code using Docker (default) or directly (if USE_DOCKER=false).
 */
export async function executeCode({ language, tcDir, fileName, memoryLimit, timeLimit = 1000, timeoutMs = 15000 }) {
  const lang = Object.hasOwn(LANGUAGES, language) && LANGUAGES[language];
  if (!lang) throw new Error(`Unsupported language: ${language}`);

  if (process.env.USE_DOCKER !== "false") {
    logger.info(`Executing in Docker for ${fileName}...`);
    const dockerCmd = `docker run --rm -v "${normalizePathForDocker(tcDir)}:/app/code" --read-only --tmpfs /tmp:exec --cap-drop ALL --security-opt no-new-privileges --cpus=0.5 -m ${memoryLimit || 256}m --network none codearena-runner bash /app/runner.sh ${language} /app/code/${fileName} /app/code/input.txt`;
    return await runCommandWrapper(dockerCmd, timeoutMs);
  }

  logger.info(`Executing directly (No Docker) for ${fileName}...`);
  const thisRun = lastRun.then(() => executeDirectly({ lang, tcDir, fileName, memoryLimit, timeLimit, timeoutMs }));
  lastRun = thisRun.catch(() => {});
  return thisRun;
}
