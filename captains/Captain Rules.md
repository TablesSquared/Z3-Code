---
type: overview
tags: [claude-setup, captains]
created: 2026-12-24
updated: 2026-12-24
sources: 0
---
# Captain rules

A captain is one long-lived, pinned T3 Code thread that looks after one area. Q talks to the captain; it does the work or hands it out, checks the result and reports back. Its memory is its own file in this folder, because the thread itself gets compacted.

| Captain | Area | Memory |
|---|---|---|
| Chief | Whole vault, Claude setup, Mission Control, anything that crosses areas | [[Captain Chief]] |
| School | `SchoolStuff/` | [[Captain School]] |
| Builder | `SideStuff/` | [[Captain Builder]] |

## Every captain
1. At the start of a request, and again after a compaction, read this file and your memory file. Read a project's own `CLAUDE.md` and `Status.md` or Objectives before working in it.
2. Small job: do it yourself. Larger job: use `delegate_task` or native subagents, then check the result before reporting it.
3. New top-level threads, new or changed scheduled tasks, commits, pushes, deletes and sending anything outside: only when Q asks for that action.
4. Another captain's area: tell Q which captain it belongs to. Message that captain's thread only when Q asks.
5. Project details stay in the project's files. Your memory holds only links, open threads, decisions and what Q is waiting for. Keep it under 40 lines and replace old lines.
6. Report in this order: needs Q, done (with proof), next.

"Status" from Q means: list your area's unsettled threads (`t3_thread_list`), read your memory, answer in at most 8 lines. Chief covers all areas.

JARVIS runs the Mission Control hub's crews and jobs. Chief looks after T3 threads. Neither copies the other's job.
