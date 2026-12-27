# [cheesecake] three uses, one content check (Claude context, junk, secrets):
# [cheesecake]   no argument: Claude PreToolUse hook, git writes go to GitHub Copilot (Q, 2026-12-26)
# [cheesecake]   --check "<repo>": run before briefing Copilot; also covers changes not committed yet
# [cheesecake]   --pre-push: git hook in ~/.gitconfig (hook.push-check), checks every push whoever makes it
import json, os, re, shutil, subprocess, sys, tempfile, urllib.error, urllib.request

OWNER = "TablesSquared"
APPROVED = "# Q-approved"
START = r"(?:^|[;&|(){}\n`]|\b(?:then|do|else|time|exec|env|sudo)\b)\s*(?:\w+=\S*\s+)*(?:\S*[/\\])?"
GIT_WRITE = re.compile(
    START + r"git(?:\.exe)?(?:\s+-[cC]\s*\S+|\s+--?[\w-]+(?:=\S+)?)*\s+"
    r"(?:(?:commit|push|merge|rebase|cherry-pick|revert|am)(?![\w-])"
    r"|tag\s+(?!-l\b|--list|-n|--contains|--points-at|--sort|--merged|--no-merged|-v\b|[;&|\n])\S)", re.I)
GH_WRITE = re.compile(START + r"gh(?:\.exe)?\s+(?:pr\s+(?:create|merge|edit|close|reopen|ready|review|comment)"
                      r"|release\s+(?:create|edit|delete|upload)|repo\s+(?:create|delete|edit|rename|archive|unarchive|fork|sync))\b", re.I)
# [cheesecake] /dev-repo script commands that commit or push
DEV_WRITE = re.compile(START + r"(?:python3?|py)(?:\.exe)?\s+(?:-\S+\s+)*(?:\"[^\"\n]*\bdev\.py\"|'[^'\n]*\bdev\.py'|\S*\bdev\.py)\s+(?:publish|push)\b", re.I)
HEREDOC = re.compile(r"<<-?\s*(['\"]?)(\w+)\1([^\n]*)\n.*?^\s*\2[ \t]*$", re.S | re.M)
SHELL_ARG = re.compile(r"\b(?:ba|z)?sh(?:\.exe)?\s+-\w*c\s+(\"(?:[^\"\\]|\\.)*\"|'[^']*')|\b(?:pwsh|powershell)(?:\.exe)?\b[^\n;|]*?-c\w*\s+(\"[^\"]*\"|'[^']*')", re.I)
QUOTED = re.compile(r"\"(?:[^\"\\]|\\.)*\"|'[^']*'", re.S)
DIR = re.compile(r"(?:\bcd|\bSet-Location|\bgit\s+-C)\s+(?:\"([^\"]+)\"|'([^']+)'|([^\s;&|]+))", re.I)
REMOTE_OWNER = re.compile(r"github\.com[:/]+([^/]+)/", re.I)
BAD = re.compile(
    r"(^|/)(CLAUDE\.md|CLAUDE\.local\.md|AGENTS\.md|GEMINI\.md|_Claude/|\.claude/|\.dev/|_Notes/"
    r"|\.env(\.(?!example$|sample$|template$|dist$)[\w.-]+)?$|__pycache__/|node_modules/|\.?venv/|\.DS_Store$|Thumbs\.db$)|\.(pyc|log)$", re.I)
MAX_MB = 50


class Failed(Exception):
    pass


def git(d, *a, env=None, data=None, must=False):
    r = subprocess.run(["git", "-C", d, "-c", "core.quotepath=off", *a], capture_output=True, text=True, encoding="utf-8",
                       errors="replace", env=env, input=data)
    if must and r.returncode:
        # [cheesecake] a check that could not read the repo must never count as clean
        raise Failed(f"git {a[0]} failed: {r.stderr.strip()[-300:]}")
    return r.stdout.strip() if r.returncode == 0 else ""


def repo_dir(cmd, cwd):
    # [cheesecake] first cd / Set-Location / git -C anywhere in the chain, else cwd
    m = DIR.search(cmd)
    return os.path.join(cwd, next(g for g in m.groups() if g)) if m else cwd


def mine(top, url=None):
    m = REMOTE_OWNER.search(url or git(top, "remote", "get-url", "origin"))
    return bool(m) and m.group(1).lower() == OWNER.lower()


def private_dev(top, url=None):
    # [cheesecake] /dev-repo companions exist to hold Claude files: allowed only while GitHub hides them from strangers
    m = re.search(r"github\.com[:/]+([^/]+)/([^/]+?-dev)(?:\.git)?/?$", url or git(top, "remote", "get-url", "origin"))
    if not m:
        return False
    try:
        urllib.request.urlopen(urllib.request.Request(f"https://api.github.com/repos/{m.group(1)}/{m.group(2)}",
                                                      headers={"User-Agent": "push-check"}), timeout=15)
    except urllib.error.HTTPError as e:
        return e.code == 404
    except OSError:
        pass
    return False


def big(top, rng):
    # [cheesecake] sizes from the objects being sent, so a big file deleted later still counts
    names = dict(l.split(" ", 1) for l in git(top, "rev-list", "--objects", *rng, must=True).splitlines() if " " in l)
    if not names:
        return []
    out = git(top, "cat-file", "--batch-check=%(objectname) %(objecttype) %(objectsize)", data="\n".join(names) + "\n", must=True)
    rows = [l.split() for l in out.splitlines()]
    return [f"{names[x[0]]} (>{MAX_MB} MB)" for x in rows if x[1:2] == ["blob"] and int(x[2]) > MAX_MB * 1e6]


def secrets(top, *args, env=None):
    exe = shutil.which("gitleaks") or os.path.expanduser("~/scoop/shims/gitleaks.exe")
    fd, report = tempfile.mkstemp(suffix=".json")
    os.close(fd)
    try:
        r = subprocess.run([exe, "git", *args, "--no-banner", "--redact", "--exit-code", "3", "-f", "json", "-r", report, top],
                           capture_output=True, text=True, encoding="utf-8", errors="replace", env=env)
        if r.returncode == 3:
            with open(report, encoding="utf-8") as f:
                return [f"SECRET {x['RuleID']}: {x['File']}:{x['StartLine']} {x.get('Commit', '')[:8]}".strip() for x in json.load(f)]
        # [cheesecake] gitleaks reports a git failure on stderr and may still exit 0
        if r.returncode or re.search(r"\b(ERR|FTL)\b", r.stderr):
            return [f"secret scan failed: {r.stderr.strip()[-300:]}"]
        return []
    except OSError as e:
        return [f"secret scan could not run ({e}). Install: scoop install gitleaks (Linux: github.com/gitleaks/gitleaks/releases)"]
    finally:
        os.remove(report)


def scan(top, rng, tip, url=None):
    # [cheesecake] rng = rev arguments for the commits being sent, tip = commit whose files are checked
    bad = []
    if mine(top, url) and not private_dev(top, url):
        files = set(git(top, "ls-tree", "-r", "--name-only", tip, must=True).splitlines())
        files |= set(f for f in git(top, "log", "--format=", "--name-only", "--diff-filter=d", *rng, must=True).splitlines() if f)
        bad = sorted(f for f in files if BAD.search(f))
    return bad + big(top, rng) + secrets(top, "--log-opts=" + " ".join(rng))


def check_repo(d):
    top = git(d, "rev-parse", "--show-toplevel")
    if not top:
        return [f"not a git repository: {d}"]
    bad = scan(top, ["HEAD", "--not", "--remotes"], "HEAD") if git(top, "rev-parse", "-q", "--verify", "HEAD") else []
    # [cheesecake] a throwaway index and object folder hold what a full commit would add; the repo is untouched
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as t:
        os.mkdir(os.path.join(t, "objects"))
        env = dict(os.environ, GIT_INDEX_FILE=os.path.join(t, "index"), GIT_OBJECT_DIRECTORY=os.path.join(t, "objects"),
                   GIT_ALTERNATE_OBJECT_DIRECTORIES=os.path.join(top, git(top, "rev-parse", "--git-path", "objects")))
        real = os.path.join(top, git(top, "rev-parse", "--git-path", "index"))
        if os.path.exists(real):
            shutil.copy(real, env["GIT_INDEX_FILE"])
        r = subprocess.run(["git", "-C", top, "add", "-A"], env=env, capture_output=True, text=True, errors="replace")
        if r.returncode:
            return bad + [f"could not read uncommitted changes: {r.stderr.strip()[-300:]}"]
        new = [f for f in git(top, "diff", "--cached", "--name-only", "--diff-filter=d", env=env, must=True).splitlines() if f]
        if mine(top):
            bad += [f for f in new if BAD.search(f)]
        bad += [f"{f} (>{MAX_MB} MB)" for f in new
                if os.path.isfile(os.path.join(top, f)) and os.path.getsize(os.path.join(top, f)) > MAX_MB * 1e6]
        bad += secrets(top, "--staged", env=env)
    return list(dict.fromkeys(bad))


def pre_push(remote, url, lines, d="."):
    top, bad = git(d, "rev-parse", "--show-toplevel") or os.getcwd(), []
    for line in lines:
        parts = line.split()
        if len(parts) != 4 or not parts[1].strip("0"):
            continue
        sha, old = parts[1], parts[3]
        rng = [sha, "--not", f"--remotes={remote}"]
        if old.strip("0") and git(top, "cat-file", "-t", old):
            rng.append(old)
        bad += scan(top, rng, sha, url)
    return list(dict.fromkeys(bad))


def report(bad):
    shown = "\n".join(f"  {b}" for b in bad[:15]) + (f"\n  ... {len(bad) - 15} more" if len(bad) > 15 else "")
    return (f"Push check: this must not reach GitHub:\n{shown}\n"
            "Fix: files: `git rm -r --cached <paths>` keeps them on disk. Secrets: tell Q, remove them, and change any that were ever pushed. "
            "A false alarm: `gitleaks:allow` in a comment on that line. Never use --no-verify. "
            "Only if Q approved these exact items: `git -c hook.push-check.enabled=false push ...`.")


def git_write(cmd):
    inner = [next(g for g in m.groups() if g)[1:-1] for m in SHELL_ARG.finditer(cmd)]
    if any(git_write(i) for i in inner):
        return True
    bare = QUOTED.sub("Q", HEREDOC.sub(r"\3", cmd))
    bare = re.sub(r"(^|\s)#[^\n]*", r"\1", bare)
    return bool(GIT_WRITE.search(bare) or GH_WRITE.search(bare) or DEV_WRITE.search(HEREDOC.sub(r"\3", cmd)))


def scratch(cmd, cwd):
    # [cheesecake] test repos in the temp folder with no GitHub remote are free
    top = git(repo_dir(cmd, cwd), "rev-parse", "--show-toplevel") or repo_dir(cmd, cwd)
    temp = os.path.realpath(tempfile.gettempdir()).replace("\\", "/").lower() + "/"
    return (os.path.realpath(top).replace("\\", "/").lower() + "/").startswith(temp) and "github.com" not in git(top, "remote", "-v")


def check(cmd, cwd):
    if APPROVED in cmd or not git_write(cmd) or (not GH_WRITE.search(cmd) and scratch(cmd, cwd)):
        return None
    return ("Git writes (commit, merge, tag, push, PR, release, repo) go to GitHub Copilot, not Claude (Q, 2026-12-26). "
            f'1) `python "{os.path.abspath(__file__).replace(chr(92), "/")}" --check "<repo>"`. '
            "2) `delegate_task`, provider `acpRegistry_github_copilot`, model `default`: repo path, exact files, message, branch and remote, "
            "no attribution lines, no --no-verify, stop on any surprise. 3) Check with `git show --stat` and `git status`. "
            "Subagents: report back to the parent instead. Copilot missing or out of quota: tell Q and stop. "
            f"Only if Q said to do this one yourself, append `{APPROVED}`.")


def selftest():
    V = "<VAULT>"
    yes = ["git push", "git commit -m x", f'git -C "{V}/SideStuff/Z3 Code" push origin main', "git add -A && git commit -m x && git push",
           "cd a; git tag v1.0", "GIT_EDITOR=true git rebase main", "git.exe push", "/usr/bin/git push", "(git merge dev)",
           "gh pr create --fill", "gh release create v1", "gh repo create x --source . --push", 'bash -c "git push"',
           "pwsh -NoProfile -Command 'git commit -m x'", "git -c user.name=t commit -m x", "if true; then git push; fi",
           "Set-Location 'x y'; git commit -m x", "git --no-pager push", "git commit -F - <<'E'\nhello\nE", "x=$(git push)", "git push 2>&1 | tail -3", "python .dev/dev.py push", "cd a && python3 .dev/dev.py publish", 'python "C:/a b/dev.py" push']
    no = ["git status", "git log --grep=push", 'echo "git commit"', "git merge-base a b", "git tag", "git tag -l", "git diff | grep push",
          "gh pr view 3", "gh pr list", "cat > n.md <<'E'\ngit push\nE", "grep -rn 'git push' .", "git show HEAD --stat", "# git push\nls",
          "git stash list", "git push # Q-approved", "git log -3 --format=%s; echo commit", "git config push.default simple", "cat git push.txt", "python .dev/dev.py status", "python .dev/dev.py pull"]
    wrong = [c for c in yes if not check(c, V)] + [c for c in no if check(c, V)]
    assert not wrong, wrong
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as t:
        d, far = os.path.join(t, "a"), os.path.join(t, "far.git")
        url = f"https://github.com/{OWNER}/x.git"
        os.mkdir(d)
        subprocess.run(["git", "init", "-q", "--bare", far], check=True)
        who = ["-c", "user.name=t", "-c", "user.email=t@example.invalid"]

        def put(name, text):
            with open(os.path.join(d, name), "w") as f:
                f.write(text)

        def commit(*names):
            git(d, "add", "-f", *names)
            git(d, *who, "commit", "-qm", "x")
            return git(d, "rev-parse", "HEAD")

        git(d, "init", "-q")
        assert check("git commit -m x", d) is None, "scratch repo blocked"
        git(d, "remote", "add", "origin", url)
        assert check("git commit -m x", d), "temp repo with a GitHub remote let through"
        zero = "0" * 40
        put("main.py", "print(1)\n")
        first = commit("main.py")
        sent = [f"refs/heads/m {first} refs/heads/m {zero}"]
        try:
            pre_push("origin", url, [f"r {'a' * 40} r {zero}"], d)
            assert False, "unreadable commit counted as clean"
        except Failed:
            pass
        assert check_repo(d) == [] and pre_push("origin", url, sent, d) == [], "clean repo blocked"
        put("CLAUDE.md", "x\n")
        two = commit("CLAUDE.md")
        git(d, "rm", "-q", "--cached", "CLAUDE.md")
        os.remove(os.path.join(d, "CLAUDE.md"))
        three = commit("main.py")
        assert "CLAUDE.md" in pre_push("origin", url, [f"r {three} r {first}"], d), "deleted file still in outgoing history missed"
        assert pre_push("origin", url, [f"r {three} r {two}"], d) == [], "already pushed history blocked"
        assert pre_push("origin", "https://github.com/other/x.git", [f"r {two} r {first}"], d) == [], "file rule hit a repo that is not Q's"
        assert pre_push("origin", url, [f"(delete) {zero} r {first}"], d) == [], "branch delete blocked"
        # [cheesecake] made-up token, joined here so this file never matches a scan
        key = "ghp_" + "aB3dE5fG7hJ9kL1mN3pQ5rS7tU9vW1xY3zA5"
        put("cfg.py", f"token = '{key}'\n")
        found = check_repo(d)
        assert any("SECRET" in x for x in found) and key not in str(found), f"uncommitted secret: {found}"
        assert git(d, "status", "--short") == "?? cfg.py", "check changed the real index"
        assert "prunable" not in git(d, "fsck", "--unreachable") and "unreachable" not in git(d, "fsck", "--unreachable"), "check left objects"
        four = commit("cfg.py")
        assert any("SECRET" in x for x in pre_push("origin", "https://github.com/other/x.git", [f"r {four} r {three}"], d)), "secret push missed"
    print("push guard self-check ok")


if __name__ == "__main__":
    if "--test" in sys.argv:
        selftest()
        sys.exit(0)
    if "--check" in sys.argv:
        try:
            found = check_repo(sys.argv[sys.argv.index("--check") + 1])
        except Failed as e:
            found = [str(e)]
        print(report(found) if found else "Push check: clean")
        sys.exit(1 if found else 0)
    if "--pre-push" in sys.argv:
        try:
            found = pre_push(sys.argv[-2], sys.argv[-1], sys.stdin.read().splitlines())
        except Failed as e:
            found = [str(e)]
        if found:
            print(report(found), file=sys.stderr)
        sys.exit(1 if found else 0)
    try:
        data = json.load(sys.stdin)
    except ValueError:
        sys.exit(0)
    if data.get("tool_name") not in ("Bash", "PowerShell"):
        sys.exit(0)
    reason = check((data.get("tool_input") or {}).get("command", ""), data.get("cwd") or os.getcwd())
    if reason:
        print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse",
                                                 "permissionDecision": "deny",
                                                 "permissionDecisionReason": reason}}))
