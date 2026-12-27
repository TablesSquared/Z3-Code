# [cheesecake] read-only disk review of the vault: areas, rebuildable folders, big files, duplicates, project backup state
# [cheesecake] --stamp saves the totals so the next run shows growth
import hashlib, json, os, re, subprocess, sys, time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.realpath(__file__)), *[".."] * 4)).replace("\\", "/")
BASE = f"{ROOT}/ClaudeSetup/disk-baseline.json"
GEN = {".venv", "venv", "node_modules", "target", "__pycache__", ".pytest_cache", ".next", ".gradle", ".turbo"}
LISTS = ("uv.lock", "requirements.txt", "requirements.lock.txt", "poetry.lock", "pnpm-lock.yaml", "package-lock.json", "yarn.lock",
         "bun.lock", "Cargo.lock", "pyproject.toml", "package.json", "Cargo.toml")
CONTEXT = re.compile(r"/(\.claude|_Claude|\.dev|_Notes)/|/(CLAUDE|AGENTS|GEMINI)\.md$")
FIXED = re.compile(r"^Raw Sources/|/Raw Notes/")
BIG, IDLE, NOW = 50e6, 30, time.time()

files, gen, gits, repos = [], {}, {}, []


def total(d):
    size, stack = 0, [d]
    while stack:
        try:
            for e in os.scandir(stack.pop()):
                if e.is_symlink() or e.is_junction():
                    continue
                if e.is_dir(follow_symlinks=False):
                    stack.append(e.path)
                else:
                    size += e.stat(follow_symlinks=False).st_size
        except OSError:
            pass
    return size


def walk():
    stack, slow = [ROOT], []
    while stack:
        d = stack.pop()
        try:
            entries = list(os.scandir(d))
        except OSError:
            continue
        names = {e.name for e in entries}
        for e in entries:
            p = e.path.replace("\\", "/")[len(ROOT) + 1:]
            try:
                if e.is_symlink() or e.is_junction():
                    continue
                if e.name == ".git":
                    repos.append(os.path.dirname(p))
                if not e.is_dir(follow_symlinks=False):
                    s = e.stat(follow_symlinks=False)
                    files.append((p, s.st_size, s.st_mtime))
                elif e.name == ".git":
                    slow.append((gits, p, e.path))
                elif e.name in GEN and not FIXED.search(p + "/") and (e.name != "target" or "Cargo.toml" in names):
                    slow.append((gen, p, e.path))
                else:
                    stack.append(e.path)
            except OSError:
                pass
    with ThreadPoolExecutor(8) as ex:
        for (store, p, _), size in zip(slow, ex.map(lambda x: total(x[2]), slow)):
            store[p] = size


def git(d, *a):
    try:
        r = subprocess.run(["git", "-C", f"{ROOT}/{d}", *a], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=20)
        return r.stdout.strip() if r.returncode == 0 else None
    except subprocess.TimeoutExpired:
        return None


def projects():
    # [cheesecake] each SideStuff folder; a folder with repos and no files of its own counts as its children
    out = []
    for n in sorted(os.listdir(f"{ROOT}/SideStuff")):
        p = f"SideStuff/{n}"
        if not os.path.isdir(f"{ROOT}/{p}") or n.startswith((".", "_")):
            continue
        kids = {r.split("/")[2] for r in repos if r.startswith(p + "/")}
        if p in repos or not kids or any(e.is_file() for e in os.scandir(f"{ROOT}/{p}")):
            out.append(p)
        else:
            out += [f"{p}/{k}" for k in sorted(os.listdir(f"{ROOT}/{p}")) if os.path.isdir(f"{ROOT}/{p}/{k}") and not k.startswith(".")]
    return out


def backup(p):
    if p not in repos:
        return "no repo of its own"
    url = git(p, "config", "remote.origin.url")
    if not url:
        return "git, but no GitHub remote"
    sent, dirty = git(p, "rev-list", "--count", "--branches", "--not", "--remotes"), git(p, "status", "--porcelain")
    if sent is None or dirty is None:
        return "could not read git state"
    stash = git(p, "stash", "list") or ""
    todo = [t for n, t in ((int(sent), f"{sent} unsent commits"), (len(dirty.splitlines()), f"{len(dirty.splitlines())} unsaved changes"),
                           (len(stash.splitlines()), "stashes")) if n]
    return ("on GitHub" if not todo else ", ".join(todo)) + (f" ({m.group(1)})" if (m := re.search(r"github\.com[:/]+(.+?)(?:\.git)?$", url)) else " (not GitHub)")


def status_of(p):
    for f in ("CLAUDE.md", "_Claude/CLAUDE.md"):
        try:
            with open(f"{ROOT}/{p}/{f}", encoding="utf-8") as h:
                m = re.search(r"^status:\s*(\S+)", h.read(1500), re.M)
            if m:
                return m.group(1)
        except OSError:
            pass
    return "-"


def digest(p):
    h = hashlib.blake2b()
    try:
        with open(f"{ROOT}/{p}", "rb") as f:
            while b := f.read(1 << 22):
                h.update(b)
        return h.hexdigest()
    except OSError:
        return None


gb = lambda n: f"{n / 1e9:.2f} GB"
walk()
under = lambda p, d: p.startswith(d + "/")
area = defaultdict(int)
for p, s, _ in files:
    area[p.split("/")[0] if "/" in p else "(root files)"] += s
for store in (gen, gits):
    for p, s in store.items():
        area[p.split("/")[0]] += s
old = json.load(open(BASE, encoding="utf-8")) if os.path.exists(BASE) else {}
print(f"## Vault {gb(sum(area.values()))}" + (f", was {gb(sum(old['area'].values()))} on {old['date']}" if old else ""))
for a, s in sorted(area.items(), key=lambda x: -x[1]):
    if s > 1e8:
        d = s - old["area"].get(a, 0) if old else 0
        print(f"{gb(s):>10}  {a}" + (f"  ({d / 1e9:+.2f})" if abs(d) > 1e8 else ""))

print(f"\n## Projects (idle = days since a source file changed; finished? = done, or idle {IDLE}+)")
ps = projects()
with ThreadPoolExecutor(8) as ex:
    state = list(ex.map(backup, ps))
idle_of = {}
for p, b in zip(ps, state):
    own = [x for x in files if under(x[0], p)]
    idle_of[p] = int((NOW - max((m for f, _, m in own if not CONTEXT.search(f)), default=NOW)) / 86400)
    made = sum(s for g, s in {**gen, **gits}.items() if under(g, p))
    st = status_of(p)
    done = st in ("done", "finished", "archived", "complete", "completed")
    mark = "finished? " if done or (idle_of[p] >= IDLE and st != "active") else ""
    print(f"{p[10:]} | files {gb(sum(s for _, s, _ in own))}, generated and git {gb(made)} | idle {idle_of[p]}d | status {st} | {mark}{b}")

print("\n## Rebuildable folders over 100 MB")
for g, s in sorted(gen.items(), key=lambda x: -x[1]):
    if s > 1e8:
        d = os.path.dirname(g)
        have = next((n for n in LISTS if os.path.exists(f"{ROOT}/{d}/{n}")), None)
        proj = next((p for p in ps if under(g, p)), None)
        print(f"{gb(s):>10}  {g} | project idle {idle_of.get(proj, '?')}d | " + (f"rebuild from {have}" if have else "NO package list: save one first"))

print("\n## Git stores over 500 MB")
for g, s in sorted(gits.items(), key=lambda x: -x[1]):
    if s > 5e8:
        print(f"{gb(s):>10}  {g}")

print(f"\n## Files over {BIG / 1e6:.0f} MB (top 20, Raw folders left out)")
for p, s, _ in sorted((f for f in files if f[1] > BIG and not FIXED.search(f[0])), key=lambda x: -x[1])[:20]:
    print(f"{s / 1e6:7.0f} MB  {p}")

same = defaultdict(list)
for p, s, _ in files:
    if s > 5e6:
        same[s].append(p)
cand = [p for g in same.values() if len(g) > 1 for p in g]
hashed = defaultdict(list)
sizes = {p: s for p, s, _ in files}
with ThreadPoolExecutor(4) as ex:
    for p, h in zip(cand, ex.map(digest, cand)):
        if h:
            hashed[h].append(p)
dup = sorted((g for g in hashed.values() if len(g) > 1), key=lambda g: -sizes[g[0]] * (len(g) - 1))
print(f"\n## Exact duplicates over 5 MB: {gb(sum(sizes[g[0]] * (len(g) - 1) for g in dup))} extra (top 12; [fixed] = never touch)")
for g in dup[:12]:
    print(f"{sizes[g[0]] / 1e6:7.0f} MB  " + "  =  ".join(p + (" [fixed]" if FIXED.search(p) else "") for p in g))

if "--stamp" in sys.argv:
    with open(BASE, "w", encoding="utf-8") as f:
        json.dump({"date": time.strftime("%Y-%m-%d"), "area": dict(area)}, f, indent=1)
    print("\nbaseline saved")
