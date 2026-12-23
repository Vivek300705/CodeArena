// User code must not reach our secrets. Needs Linux and root, like the live container:
// node --test test/executor.test.js
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.USE_DOCKER = "false";
process.env.JWT_SECRET = "top-secret-value";
const { executeCode } = await import("../src/workers/executor.js");

const skip = process.getuid?.() !== 0 && "needs Linux and root";
const root = fs.mkdtempSync(path.join(os.tmpdir(), "executor-"));
fs.chmodSync(root, 0o755);
after(() => fs.rmSync(root, { recursive: true, force: true }));

const EXT = { cpp: "cpp", c: "c", java: "java", python: "py", node: "js", go: "go", rust: "rs" };
let n = 0;
const run = async (language, code, inputs = ["2 3\n"]) => {
  const dir = path.join(root, `run_${n++}`);
  const out = [];
  for (const [i, input] of inputs.entries()) {
    const tcDir = path.join(dir, `tc_${i}`);
    fs.mkdirSync(tcDir, { recursive: true });
    const fileName = `solution.${EXT[language]}`;
    fs.writeFileSync(path.join(tcDir, fileName), code);
    fs.writeFileSync(path.join(tcDir, "input.txt"), input);
    out.push((await executeCode({ language, tcDir, fileName, memoryLimit: 256 })).stdout.trim());
  }
  return out;
};

const SUM = {
  cpp: "#include <bits/stdc++.h>\nint main(){int a,b;std::cin>>a>>b;std::cout<<a+b;}",
  c: "#include <stdio.h>\nint main(){int a,b;scanf(\"%d %d\",&a,&b);printf(\"%d\",a+b);return 0;}",
  python: "print(sum(map(int,input().split())))",
  node: "import fs from 'fs';console.log(fs.readFileSync(0,'utf8').trim().split(' ').reduce((a,b)=>+a + +b))",
  java: "public class solution{public static void main(String[] x){var s=new java.util.Scanner(System.in);System.out.println(s.nextInt()+s.nextInt());}}",
  go: "package main\nimport \"fmt\"\nfunc main(){var a,b int;fmt.Scan(&a,&b);fmt.Println(a+b)}",
  rust: "use std::io;fn main(){let mut s=String::new();io::stdin().read_line(&mut s).unwrap();let t:i32=s.split_whitespace().map(|x|x.parse::<i32>().unwrap()).sum();println!(\"{}\",t);}",
};
for (const [language, code] of Object.entries(SUM)) {
  test(`${language} runs several tests`, { skip }, async () => {
    assert.deepEqual(await run(language, code, ["2 3\n", "10 20\n"]), ["5", "30"]);
  });
}

test("user code sees no secrets and is not root", { skip }, async () => {
  const code = `
import os
def read(p):
    try: return open(p, 'rb').read().decode('utf8', 'replace')
    except OSError: return ''
seen = str(dict(os.environ)) + ''.join(read(f'/proc/{p}/environ') for p in os.listdir('/proc') if p.isdigit())
print('top-secret' in seen, os.getuid() >= 20000, os.getgroups())`;
  assert.deepEqual(await run("python", code), ["False True []"]);
});

test("one run cannot read or signal another", { skip }, async () => {
  const other = path.join(root, "run_0", "tc_0", "input.txt");
  const code = `
import os
def attempt(f):
    try: f(); return 'allowed'
    except PermissionError: return 'denied'
print(attempt(lambda: open('${other}').read()), attempt(lambda: os.kill(${process.pid}, 0)), attempt(lambda: open('../x', 'w')))`;
  assert.deepEqual(await run("python", code), ["denied denied denied"]);
});

test("background processes end with the run", { skip }, async () => {
  const code = "import subprocess\nprint(subprocess.Popen(['sleep','987'],start_new_session=True,stdout=-3,stderr=-3).pid)";
  const [pid] = await run("python", code);
  await new Promise((r) => setTimeout(r, 300));
  const state = fs.existsSync(`/proc/${pid}/stat`) ? fs.readFileSync(`/proc/${pid}/stat`, "utf8").split(") ")[1][0] : "gone";
  assert.ok(["gone", "Z"].includes(state), state);
});

test("endless loops, endless output and crashes fail", { skip }, async () => {
  await assert.rejects(run("cpp", "int main(){volatile int i=0;while(1)i++;}"), { code: 124 });
  await assert.rejects(run("python", "while True: print('x'*9999)"), /Output Limit/);
  await assert.rejects(run("c", "#include <stdlib.h>\nint main(){abort();}"));
  await assert.rejects(run("cpp", "int main(){ oops }"), (e) => /oops/.test(e.stderr));
});

test("a program cannot raise its own limits", { skip }, async () => {
  const code = "import resource as r\nprint(r.getrlimit(r.RLIMIT_NPROC)[1], r.getrlimit(r.RLIMIT_AS)[1] >> 20)";
  assert.deepEqual(await run("python", code), ["128 256"]);
});

test("unknown languages are refused", async () => {
  await assert.rejects(executeCode({ language: "cpp; id", tcDir: root, fileName: "x" }), /Unsupported/);
});
