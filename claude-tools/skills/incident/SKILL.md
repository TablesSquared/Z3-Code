---
name: incident
description: "/incident report [what went wrong]: draft a concise incident report into the project's _Claude/Incidents/ folder so the next /lauran-tanning-it run can turn it into a fix. Use for /incident."
disable-model-invocation: true
argument-hint: "report <what went wrong>"
---

# Incident report

Q flags a problem as it happens. Claude writes a short report and does **not** fix the root cause now; `/lauran-tanning-it` handles that. Fixing the immediate damage (with Q's OK) is fine.

## Where

The project the incident happened in: the nearest folder above the files involved that has `_Claude/` or a root `CLAUDE.md` (a SideStuff project, a module `Project/`, an ICA or a lab). Write to `<project>/_Claude/Incidents/YYYY-MM-DD <short-slug>.md`, creating `Incidents/` if needed. If no project is involved (vault or setup level), use `ClaudeSetup/incidents/`. `_Claude/` is git-ignored globally, so reports never get pushed.

## Draft (≤20 lines, fill from this session; ask Q only for what's unknown)

```markdown
---
type: incident
status: open
date: YYYY-MM-DD
session: <session title, if known>
---
# <one-line what happened>

- **What happened:** <observable result, 1–2 lines>
- **Expected:** <what Q wanted>
- **Trigger:** <the command, edit or tool call that caused it; paths exact>
- **Cause:** <if known, else "Unknown">
- **Damage / fixed now:** <what was undone, or "none">
- **Suggested level:** hook | check | skill | rule (<one-line idea>)
```

Show the path and the draft. Save on Q's OK, or straight away if Q's message already says what happened.
