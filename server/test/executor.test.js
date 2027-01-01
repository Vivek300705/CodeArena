// User code must not reach our secrets. Needs Linux and root, like the live container:
// node --test test/executor.test.js
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

process.env.USE_DOCKER = "false";
process.env.JWT_SECRET = "top-secret-value";
const { checkNetworkBlock, executeCode } = await import("../src/workers/executor.js");

const skip = process.getuid?.() !== 0 && "needs Linux and root";
const root = fs.mkdtempSync(path.join(os.tmpdir(), "executor-"));
fs.chmodSync(root, 0o755);
after(() => fs.rmSync(root, { recursive: true, force: true }));

const EXT = { cpp: "cpp", c: "c", java: "java", python: "py", node: "js", go: "go", rust: "rs" };
let n = 0;
const run = async (language, code, inputs = ["2 3\n"], timeLimit = undefined) => {
  const dir = path.join(root, `run_${n++}`);
  const out = [];
  for (const [i, input] of inputs.entries()) {
    const tcDir = path.join(dir, `tc_${i}`);
    fs.mkdirSync(tcDir, { recursive: true });
    const fileName = `solution.${EXT[language]}`;
    fs.writeFileSync(path.join(tcDir, fileName), code);
    fs.writeFileSync(path.join(tcDir, "input.txt"), input);
    out.push((await executeCode({ language, tcDir, fileName, memoryLimit: 256, timeLimit })).stdout.trim());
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

// Each program tries to reach a server that is really listening next to it.
const connectInC = (port) => `#include <stdio.h>\n#include <arpa/inet.h>\nint main(){int s=socket(AF_INET,SOCK_STREAM,0);struct sockaddr_in a={0};a.sin_family=AF_INET;a.sin_port=htons(${port});a.sin_addr.s_addr=htonl(INADDR_LOOPBACK);puts(connect(s,(struct sockaddr*)&a,sizeof a)?"blocked":"online");}`;
const CONNECT = {
  cpp: connectInC,
  c: connectInC,
  python: (port) => `import socket\ntry:\n    socket.create_connection(("127.0.0.1",${port}),2); print("online")\nexcept OSError: print("blocked")`,
  node: (port) => `require("net").connect(${port},"127.0.0.1",()=>{console.log("online");process.exit()}).on("error",()=>console.log("blocked"))`,
  java: (port) => `public class solution{public static void main(String[] x){try{new java.net.Socket("127.0.0.1",${port});System.out.println("online");}catch(java.io.IOException e){System.out.println("blocked");}}}`,
  go: (port) => `package main\nimport ("fmt";"net")\nfunc main(){_,e:=net.Dial("tcp","127.0.0.1:${port}");if e!=nil{fmt.Println("blocked")}else{fmt.Println("online")}}`,
  rust: (port) => `fn main(){println!("{}",if std::net::TcpStream::connect("127.0.0.1:${port}").is_ok(){"online"}else{"blocked"});}`,
};
for (const [language, code] of Object.entries(CONNECT)) {
  test(`${language} cannot use the network`, { skip }, async () => {
    const server = net.createServer((socket) => socket.end()).listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      assert.deepEqual(await run(language, code(server.address().port)), ["blocked"]);
    } finally {
      server.close();
    }
  });
}

test("the network block has no way around it", { skip }, async () => {
  assert.equal(checkNetworkBlock(), true);
  // Every kind of socket, the io_uring and x32 routes, and a child process.
  const code = `
import ctypes, subprocess
c = ctypes.CDLL(None, use_errno=True)
def call(*a):
    return c.syscall(*a) < 0 and ctypes.get_errno() == 13
p = ctypes.create_string_buffer(120)
sockets = [call({'x86_64': 41, 'aarch64': 198}[__import__('platform').machine()], f, t, 0) for f in (1, 2, 10, 16, 17, 40) for t in (1, 2, 3)]
child = subprocess.run(['python3', '-c', 'import socket; socket.socket()'], capture_output=True, text=True).stderr
print(all(sockets), call(425, 1, p), call(0x40000000 + 41, 2, 1, 0), 'PermissionError' in child)`;
  assert.deepEqual(await run("python", code), ["True True True True"]);
});

test("endless loops, endless output and crashes fail", { skip }, async () => {
  await assert.rejects(run("cpp", "int main(){volatile int i=0;while(1)i++;}"), { code: 124 });
  await assert.rejects(run("python", "while True: print('x'*9999)"), /Output Limit/);
  await assert.rejects(run("c", "#include <stdlib.h>\nint main(){abort();}"));
  await assert.rejects(run("cpp", "int main(){ oops }"), (e) => /oops/.test(e.stderr));
});

test("each problem's own time limit decides", { skip }, async () => {
  // Uses 1.4 seconds of processor time, whatever the speed of the machine.
  const busy = { python: "import time\nwhile time.process_time() < 1.4: pass\nprint('done')", node: "const used = () => { const { user, system } = process.cpuUsage(); return user + system; };while (used() < 1.4e6);console.log('done')" };
  for (const [language, code] of Object.entries(busy)) {
    await assert.rejects(run(language, code, ["\n"], 1000), { code: 124, message: "Your program took longer than 1 second", stderr: "" }, language);
    assert.deepEqual(await run(language, code, ["\n"], 2000), ["done"], language);
  }
  const sleeps = "import time\ntime.sleep(1.5)\nprint('done')"; // waiting is not computing
  assert.deepEqual(await run("python", sleeps, ["\n"], 1000), ["done"]);
  const ignores = "import signal\nsignal.signal(signal.SIGXCPU, signal.SIG_IGN)\nwhile True: pass";
  const start = Date.now();
  await assert.rejects(run("python", ignores, ["\n"], 1000));
  assert.ok(Date.now() - start < 6000);
});

test("crashes leave no dump and say only what stopped them", { skip }, async () => {
  const crash = "#include <stdio.h>\n#include <signal.h>\nint main(){puts(\"half\");fflush(stdout);raise(SIGSEGV);}";
  await assert.rejects(run("c", crash), { message: "Program stopped with SIGSEGV", stderr: "" });
  // 1 byte is the only limit that also stops hosts which hand dumps to a program.
  assert.deepEqual(await run("python", "import resource as r\nprint(r.getrlimit(r.RLIMIT_CORE))"), ["(1, 1)"]);
});

test("a program cannot raise its own limits", { skip }, async () => {
  const code = "import resource as r\nprint(r.getrlimit(r.RLIMIT_NPROC)[1], r.getrlimit(r.RLIMIT_AS)[1] >> 20)";
  assert.deepEqual(await run("python", code), ["128 256"]);
});

test("unknown languages are refused", async () => {
  await assert.rejects(executeCode({ language: "cpp; id", tcDir: root, fileName: "x" }), /Unsupported/);
});
