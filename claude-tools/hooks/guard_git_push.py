# [cheesecake] PreToolUse guard: block git commit/push in Q's repos while Claude context or junk files are tracked
# [cheesecake] from /lauran-tanning-it 2026-12-24 (CLAUDE.md files got pushed to Q's GitHub repos)
import json, os, re, subprocess, sys

OWNER = "TablesSquared"
APPROVED = "# Q-approved"
GIT_ACTION = re.compile(r"\bgit\b.*\b(push|commit)\b|\bgh\s+repo\s+create\b.*--push", re.S)
PUSH = re.compile(r"\bpush\b|--push")
DIR = re.compile(r"(?:\bcd|\bSet-Location|\bgit\s+-C)\s+(?:\"([^\"]+)\"|'([^']+)'|([^\s;&|]+))", re.I)
REMOTE_OWNER = re.compile(r"github\.com[:/]+([^/]+)/", re.I)
BAD = re.compile(
    r"(^|/)(CLAUDE\.md|CLAUDE\.local\.md|AGENTS\.md|GEMINI\.md|_Claude/|\.claude/"
    r"|\.env(\.local|\.[a-z]+\.local)?$|__pycache__/|node_modules/|\.DS_Store$|Thumbs\.db$)|\.(pyc|log)$", re.I)
MAX_MB = 50


def git(d, *a):
    r = subprocess.run(["git", "-C", d, *a], capture_output=True, text=True, encoding="utf-8", errors="replace")
    return r.stdout.strip() if r.returncode == 0 else ""


def repo_dir(cmd, cwd):
    # [cheesecake] first cd / Set-Location / git -C anywhere in the chain, else cwd
    m = DIR.search(cmd)
    return os.path.join(cwd, next(g for g in m.groups() if g)) if m else cwd


def offenders(d, pushing=False):
    top = git(d, "rev-parse", "--show-toplevel")
    m = REMOTE_OWNER.search(git(top, "remote", "get-url", "origin")) if top else None
    if not m or m.group(1).lower() != OWNER.lower():
        return []
    files = git(top, "ls-files").splitlines()
    if pushing:
        # [cheesecake] outgoing commits too: a file deleted from the tree can still be in history
        hist = git(top, "log", "--format=", "--name-only", "@{u}..HEAD") or git(top, "log", "--format=", "--name-only", "HEAD")
        files = sorted(set(files) | set(f for f in hist.splitlines() if f))
    bad = [f for f in files if BAD.search(f)]
    for f in files:
        p = os.path.join(top, f)
        if os.path.isfile(p) and os.path.getsize(p) > MAX_MB * 1e6:
            bad.append(f"{f} (>{MAX_MB} MB)")
    return bad


def check(cmd, cwd):
    if APPROVED in cmd or not GIT_ACTION.search(cmd):
        return None
    bad = offenders(repo_dir(cmd, cwd), bool(PUSH.search(cmd)))
    if not bad:
        return None
    shown = "\n".join(f"  {b}" for b in bad[:12]) + ("\n  ..." if len(bad) > 12 else "")
    return (f"Pre-push check: this repo tracks files that must not reach GitHub (Claude context or junk):\n{shown}\n"
            "Fix: `git rm -r --cached <paths>` (keeps them on disk), commit, then push. "
            "~/.config/git/ignore stops them being re-added. "
            f"Only if Q approved keeping one, rerun with `{APPROVED}` appended.")


def selftest():
    import tempfile
    d = tempfile.mkdtemp()
    for a in (["init", "-q"], ["remote", "add", "origin", f"https://github.com/{OWNER}/x.git"]):
        git(d, *a)
    open(os.path.join(d, "main.py"), "w").write("print(1)\n")
    git(d, "add", "main.py")
    assert check("git push", d) is None, "clean repo blocked"
    open(os.path.join(d, "CLAUDE.md"), "w").write("x\n")
    git(d, "add", "-f", "CLAUDE.md")
    assert check(f'git -C "{d}" push origin main', os.getcwd()), "tracked CLAUDE.md not caught"
    assert check(f'cd "{d}" && git commit -m x', os.getcwd()), "cd form not caught"
    assert check(f"Set-Location '{d}'; git add -A; git commit -m x", os.getcwd()), "PowerShell chain not caught"
    assert check("git add -A && git commit -m x && git push", d), "chain not caught"
    assert check("gh repo create x --source . --push", d), "gh --push not caught"
    git(d, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "x")
    git(d, "rm", "-q", "--cached", "CLAUDE.md")
    assert check("git push", d), "CLAUDE.md in outgoing history not caught"
    assert check('git commit -m "y"', d) is None, "clean index blocked on commit"
    assert check("git push # Q-approved", d) is None, "override ignored"
    git(d, "remote", "set-url", "origin", f"https://github.com/someone/{OWNER}.git")
    assert check("git push", d) is None, "non-Q repo blocked"
    print("push guard self-check ok")


if __name__ == "__main__":
    if "--test" in sys.argv:
        selftest()
        sys.exit(0)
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
