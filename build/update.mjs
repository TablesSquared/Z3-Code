// [cheesecake] moves Zenith onto a newer T3 Code. See README.md
//   node update.mjs --check      does the newest nightly still fit? Changes nothing
//   node update.mjs              merge the newest release, test and build it in a separate folder
//   node update.mjs --continue   after conflicts were solved in that folder
//   node update.mjs --install    put the finished build in place; the old one is kept
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const OFFICIAL = "https://github.com/pingdotgg/t3code.git";
const HERE = import.meta.dirname;
const SIDE = path.resolve(HERE, "../..");
const REPO =
  process.env.ZENITH_REPO ??
  ["t3code-mata", "t3code-zenith"].map((name) => path.join(SIDE, name)).find(fs.existsSync);
const mode = process.argv[2] ?? "";

const stop = (text) => {
  console.error(text);
  process.exit(1);
};
if (!["", "--check", "--continue", "--install"].includes(mode)) stop(`Unknown option: ${mode}`);
if (REPO === undefined) stop("No T3 Code source found. Run build.ps1 (Linux: build.sh) first, or set ZENITH_REPO.");

// [cheesecake] outside the project folders, so T3 Code does not take snapshots of it
const WORK = process.env.ZENITH_WORK ?? path.join(os.homedir(), ".z3/update");
const TRIAL = path.join(os.homedir(), ".z3/update-check");
const LIVE = path.join(REPO, "apps/web/dist");
const NOTE = path.join(WORK, "node_modules/.zenith-update.json");

const git = (cwd, ...args) =>
  execFileSync("git", ["-C", cwd, "-c", "core.longpaths=true", "-c", "core.autocrlf=false", ...args], {
    encoding: "utf8",
    maxBuffer: 1 << 28,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
const run = (cwd, command, env = {}) => {
  console.log(`> ${command}`);
  const { status } = spawnSync(command, {
    ...{ cwd, shell: true, stdio: "inherit", env: { ...process.env, ...env } },
  });
  return status === 0;
};

function newest(nightly) {
  const tags = git(REPO, "ls-remote", "--tags", "--refs", OFFICIAL, "v*")
    .split("\n")
    .map((line) => line.split("refs/tags/")[1])
    .filter((tag) => (nightly ? /^v[\d.]+-nightly\./ : /^v[\d.]+$/).test(tag));
  const parts = (tag) => tag.match(/\d+/g).map(Number);
  tags.sort((a, b) => {
    const [x, y] = [parts(a), parts(b)];
    const i = x.findIndex((n, at) => n !== y[at]);
    return i < 0 ? 0 : x[i] - (y[i] ?? 0);
  });
  return tags.at(-1);
}

function merge(folder, tag) {
  git(REPO, "fetch", "--no-tags", "--filter=blob:none", OFFICIAL, `refs/tags/${tag}:refs/tags/${tag}`);
  try {
    // [cheesecake] rerere solves a conflict by itself that was solved the same way before
    git(folder, "-c", "rerere.enabled=true", "-c", "rerere.autoUpdate=true", "merge", "--no-commit", "--no-ff", tag);
  } catch {}
  return git(folder, "diff", "--name-only", "--diff-filter=U").split("\n").filter(Boolean);
}

function finish(tag) {
  const left = git(WORK, "diff", "--name-only", "--diff-filter=U");
  if (left !== "") stop(`Still in conflict:\n${left}\nSolve them, "git add" them, then run --continue.`);
  const web = path.join(WORK, "apps/web");
  const steps = [
    [WORK, "npx -y pnpm@12.26.0 install --frozen-lockfile --prefer-offline --ignore-scripts"],
    [web, "npx --no-install vp test run src/mods src/zenithVersion.test.ts src/reactCompilerCoverage.test.ts"],
    [web, "npx --no-install vp build"],
  ];
  for (const [cwd, command] of steps)
    if (!run(cwd, command, { APP_VERSION: tag.slice(1) }))
      stop(`Stopped: this step failed. The Zenith in use was not touched.\nFix it in ${WORK}, then run --continue.`);
  if (!fs.existsSync(path.join(web, "dist/index.html"))) stop("The build made no page.");
  if (git(WORK, "status", "--porcelain") !== "") {
    git(WORK, "add", "-A");
    git(WORK, "commit", "--no-verify", "-m", `Zenith on T3 Code ${tag.slice(1)}`);
  }
  fs.writeFileSync(NOTE, JSON.stringify({ tag, built: true }));
  console.log(`\nReady for T3 Code ${tag.slice(1)}. Put it in place with: node update.mjs --install`);
}

if (mode === "--check") {
  const tag = newest(true) ?? newest(false);
  if (fs.existsSync(TRIAL)) stop(`${TRIAL} is left over from a stopped check. Look at it and remove it first.`);
  console.log(`Trying ${tag}`);
  git(REPO, "worktree", "add", "--detach", TRIAL, "HEAD");
  try {
    const conflicts = merge(TRIAL, tag);
    console.log(
      conflicts.length === 0
        ? "Merges without conflicts. (Merged only, not built.)"
        : `${conflicts.length} files need work by hand:\n${conflicts.join("\n")}`,
    );
  } finally {
    git(REPO, "worktree", "remove", "--force", TRIAL);
  }
} else if (mode === "--install") {
  const built = path.join(WORK, "apps/web/dist");
  const note = fs.existsSync(NOTE) ? JSON.parse(fs.readFileSync(NOTE, "utf8")) : {};
  if (!note.built) stop("Nothing is ready. Run update.mjs first.");
  if (git(REPO, "status", "--porcelain", "--untracked-files=no") !== "")
    stop(`${REPO} has changes that are not committed. Commit them first.`);
  const branch = git(WORK, "branch", "--show-current");
  const kept = path.join(os.homedir(), `.z3/build-before-${note.tag}`);
  if (!fs.existsSync(kept) && fs.existsSync(LIVE)) fs.cpSync(LIVE, kept, { recursive: true });
  // [cheesecake] the page comes last: an open T3 Code reloads when it changes, and by then every part is there
  fs.cpSync(built, LIVE, { recursive: true, filter: (file) => file !== path.join(built, "index.html") });
  fs.copyFileSync(path.join(built, "index.html"), path.join(LIVE, "index.html"));
  git(REPO, "merge", "--ff-only", branch);
  run(REPO, "npx -y pnpm@12.26.0 install --frozen-lockfile --prefer-offline --ignore-scripts");
  console.log(`Zenith now runs on ${note.tag}. The old build is in ${kept}`);
} else {
  let tag;
  if (mode === "--continue") {
    if (!fs.existsSync(WORK)) stop("There is no update to continue.");
    tag = git(WORK, "branch", "--show-current").replace("zenith-", "v");
  } else {
    tag = newest(false);
    if (git(REPO, "status", "--porcelain", "--untracked-files=no") !== "")
      stop(`${REPO} has changes that are not committed. Commit them first.`);
    try {
      git(REPO, "merge-base", "--is-ancestor", tag, "HEAD");
      stop(`Zenith is already on ${tag}.`);
    } catch {}
    if (fs.existsSync(WORK)) stop(`${WORK} exists. Run --continue or --install, or remove it first.`);
    git(REPO, "worktree", "add", "-b", tag.replace("v", "zenith-"), WORK, "HEAD");
    const conflicts = merge(WORK, tag);
    if (conflicts.length > 0)
      stop(`${conflicts.length} files need work by hand, in ${WORK}:\n${conflicts.join("\n")}\nSolve them, "git add" them, then run --continue. The Zenith in use was not touched.`);
  }
  finish(tag);
}
