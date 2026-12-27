/* oxlint-disable t3code/namespace-node-imports -- runs alone under plain Node */
// [cheesecake] makes the touchpad reader if needed, starts it, and says where it answers
// [cheesecake] Windows has its own program, Linux a Python one
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const say = (mark) => console.log(`\n@@${JSON.stringify(mark)}`);

/** Its program is made here, with the compiler that comes with Windows. */
function compile() {
  const source = path.join(import.meta.dirname, "trackpad.cs");
  const folder = path.join(process.env.LOCALAPPDATA ?? import.meta.dirname, "z3-trackpad");
  const hash = createHash("sha256").update(fs.readFileSync(source)).digest("hex").slice(0, 12);
  const program = path.join(folder, `trackpad-${hash}.exe`);
  if (fs.existsSync(program)) return program;
  fs.mkdirSync(folder, { recursive: true });
  const made = path.join(folder, `trackpad-${process.pid}.tmp`);
  execFileSync(
    path.join(
      process.env.SystemRoot ?? "C:\\Windows",
      "Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe",
    ),
    ["/nologo", "/optimize", "/platform:x64", "/target:winexe", `/out:${made}`, source],
    { windowsHide: true, encoding: "utf8" },
  );
  fs.renameSync(made, program);
  return program;
}

/** What to start here; `null` where no reader exists. */
function reader() {
  // oxlint-disable-next-line t3code/no-global-process-runtime -- runs on its own, outside T3 Code
  const { platform } = process;
  if (platform === "win32") return [compile(), []];
  if (platform !== "linux") return null;
  return ["python3", ["-I", path.join(import.meta.dirname, "trackpad-linux.py")]];
}

try {
  const found = reader();
  if (found === null) {
    say({ ok: true, trackpad: null });
    process.exit(0);
  }
  const child = spawn(...found, {
    detached: true,
    windowsHide: true,
    stdio: ["ignore", "pipe", "ignore"],
  });
  const line = await new Promise((resolve, reject) => {
    let text = "";
    child.stdout.on("data", (data) => {
      text += data;
      if (text.includes("\n")) resolve(text);
    });
    child.on("error", reject);
    child.on("exit", (code) => reject(new Error(`The touchpad reader stopped with ${code}.`)));
  });
  say({ ok: true, trackpad: JSON.parse(line) });
} catch (error) {
  say({ ok: false, error: String(error.stdout || error.message).slice(0, 300) });
}
process.exit(0);
