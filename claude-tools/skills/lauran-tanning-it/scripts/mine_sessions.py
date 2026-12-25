# [cheesecake] mine Claude Code transcripts for friction: corrections, interrupts, denials, tool errors
import json, re, sys, glob, os, time
from datetime import datetime
from pathlib import Path

PROJECTS = Path.home() / ".claude" / "projects"
STAMP = Path(__file__).resolve().parents[4] / "ClaudeSetup" / "lauran-tanning-it-last-run.txt"

# [cheesecake] user phrasing that usually means "you got it wrong"
CORRECTION = re.compile(
    r"\b(no+|nope|nvm|wrong|stop|dont|don't|didn't ask|not what|why did you|undo|revert|"
    r"i said|i told you|again\??|instead|actually|wait|never|shouldn't|you missed|forgot|"
    r"too long|too much|shorter|ugh|wtf|bruh)\b", re.I)
SKIP_PREFIX = ("<command-", "<local-command", "<system-reminder", "Caveat:", "This session is being continued",
               "<task-notification", "<pasted_content", "Continue where you left off", "Delegated task", "[T3 Code: the agent", "Note: the T3 server",
               "Context handoff", "Tool loaded.")
# [cheesecake] T3 puts this note in front of Q's own words
T3_NOTE = re.compile(r"^Note: T3 Code stopped your previous turn.*?User message:\s*", re.S)
CONTEXT_TAG = re.compile(r"<t3_context\b.*?</t3_context>", re.S)


def text_of(content):
    if isinstance(content, str):
        return content
    out = []
    for b in content or []:
        if isinstance(b, dict) and b.get("type") == "text":
            out.append(b.get("text", ""))
    return "\n".join(out)


def last_action(prev):
    # [cheesecake] short label of what the assistant did just before the user spoke
    for b in reversed(prev):
        if b.get("type") == "tool_use":
            inp = b.get("input", {})
            hint = inp.get("file_path") or inp.get("command") or inp.get("description") or ""
            return f"{b.get('name')}: {str(hint)[:90]}"
        if b.get("type") == "text" and b.get("text", "").strip():
            return "said: " + b["text"].strip().replace("\n", " ")[:120]
    return ""


def is_new(record, since):
    # [cheesecake] by message time: a long thread's file is always new
    stamp = record.get("timestamp")
    return not stamp or datetime.fromisoformat(stamp.replace("Z", "+00:00")).timestamp() > since


def said_by_q(record):
    """Q's words, also when sent while Claude was working (an attachment, not a user record)."""
    if record.get("type") == "attachment":
        sent = record.get("attachment") or {}
        text = text_of(sent.get("prompt")) if sent.get("type") == "queued_command" else ""
    elif record.get("isMeta") or record.get("isCompactSummary"):
        return ""
    else:
        text = text_of((record.get("message") or {}).get("content"))
    text = CONTEXT_TAG.sub("", T3_NOTE.sub("", text.strip())).strip()
    return "" if text.startswith(SKIP_PREFIX) else text


def mine(path, since=0):
    hits, prev, seen = [], [], set()
    title = ""
    for line in open(path, encoding="utf-8", errors="replace"):
        try:
            r = json.loads(line)
        except ValueError:
            continue
        if r.get("type") == "custom-title":
            title = r.get("customTitle", "")
        elif r.get("type") == "ai-title":
            title = title or r.get("aiTitle", "")
        if r.get("isSidechain"):
            continue
        msg = r.get("message") or {}
        content = msg.get("content")
        if r.get("type") == "assistant":
            prev = [b for b in (content or []) if isinstance(b, dict)]
            continue
        if r.get("type") not in ("user", "attachment") or not is_new(r, since):
            continue
        if isinstance(content, list):
            for b in content:
                if isinstance(b, dict) and b.get("type") == "tool_result" and b.get("is_error"):
                    t = text_of(b.get("content")) if not isinstance(b.get("content"), str) else b["content"]
                    kind = "DENIED" if "doesn't want to proceed" in t else "TOOL_ERR"
                    hits.append((kind, t.strip().replace("\n", " ")[:160], last_action(prev)))
        t = said_by_q(r)
        if not t:
            continue
        if "[Request interrupted by user" in t:
            hits.append(("INTERRUPT", "", last_action(prev)))
        elif len(t) < 600 and t not in seen and CORRECTION.search(t[:200]):
            seen.add(t)
            hits.append(("CORRECTION", t.replace("\n", " ")[:300], last_action(prev)))
    return title, hits


def context_budget():
    # [cheesecake] always-loaded context (chars/4 ~ tokens): instruction files + every skill description
    vault = STAMP.parents[1]
    home = Path.home() / ".claude"
    files = {"global CLAUDE.md": home / "CLAUDE.md", "vault CLAUDE.md": vault / "CLAUDE.md",
             "MEMORY.md": home / "projects" / "<VAULT-SLUG>" / "memory" / "MEMORY.md"}
    rows = {k: len(p.read_text(encoding="utf-8", errors="ignore")) // 4 for k, p in files.items() if p.exists()}
    desc = 0
    for sk in (home / "skills").glob("*/SKILL.md"):
        txt = sk.read_text(encoding="utf-8", errors="ignore")
        if re.search(r"^disable-model-invocation:\s*true", txt, re.M):
            continue
        m = re.search(r"^description:\s*(.+)$", txt, re.M)
        desc += len(m.group(1)) // 4 if m else 0
    rows["skill descriptions (~/.claude/skills)"] = desc
    base_p = STAMP.with_name("lauran-tanning-it-budget.json")
    base = json.loads(base_p.read_text()) if base_p.exists() else {}
    print("\n## Context budget (approx tokens, loaded every session)")
    for k, v in rows.items():
        d = v - base.get(k, v)
        print(f"- {k}: {v}" + (f" ({d:+d} since last run)" if d else ""))
    print(f"- total: {sum(rows.values())}")
    if "--stamp" in sys.argv:
        base_p.write_text(json.dumps(rows))


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    since = float(STAMP.read_text().strip()) if STAMP.exists() and "--all" not in sys.argv else 0
    for a in sys.argv:
        if a.startswith("--since="):
            since = time.mktime(time.strptime(a[8:], "%Y-%m-%d"))
    files = [f for f in glob.glob(str(PROJECTS / "*" / "*.jsonl")) if os.path.getmtime(f) > since]
    files.sort(key=os.path.getmtime)
    counts = {}
    for f in files:
        title, hits = mine(f, since)
        if not hits:
            continue
        proj = Path(f).parent.name[-40:]
        print(f"\n### {title or Path(f).stem[:8]}  ({proj})")
        for kind, t, act in hits:
            counts[kind] = counts.get(kind, 0) + 1
            if kind == "TOOL_ERR" and "--errors" not in sys.argv:
                continue
            print(f"- {kind}: {t}" + (f"  <- after {act}" if act else ""))
    print(f"\n{len(files)} sessions scanned since {time.strftime('%Y-%m-%d %H:%M', time.localtime(since)) if since else 'ever'}; counts {counts}")
    context_budget()
    if "--stamp" in sys.argv:
        STAMP.write_text(str(time.time()))
        print(f"stamp written: {STAMP}")


if __name__ == "__main__":
    main()
