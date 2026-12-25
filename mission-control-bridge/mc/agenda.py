"""Read-only agenda for the Calendar view: today's hub jobs, T3 Code scheduled tasks and school deadlines."""
import glob
import json
import os
import re
import sqlite3
from contextlib import closing
from datetime import date as Date, datetime, timedelta

from .scheduler import weekday_sun0

T3_DB = os.path.join(os.path.expanduser("~"), ".t3", "userdata", "statev2.sqlite")
MONTHS = {m: i for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(), 1)}


def _plain(text):
    text = re.sub(r"\[\[(?:[^\]|]*\\?\|)?([^\]|]+)\]\]", r"\1", text)
    return re.sub(r"[*⚠]", "", text).strip()


def _dates(when, ay):
    """'Week 15 (25–31 Jan)' gives (25 Jan, 31 Jan). Semester 2 runs Oct to Mar, so Jan to Jun is the next year."""
    found, month = [], None
    for m in reversed(list(re.finditer(r"\b(\d{1,2})\b(?!:)(?:\s+(" + "|".join(MONTHS) + r"))?(?=\s*[–)-]|\s|,|$)", when))):
        month = m.group(2) or month
        if not month or not 1 <= int(m.group(1)) <= 31:
            continue
        if not m.group(2) and not re.match(r"\s*[–-]", when[m.end():]):
            continue
        n = MONTHS[month]
        found.append(Date(ay + (n < 7), n, int(m.group(1))))
    return (min(found), max(found)) if found else None


def deadlines(vault, today, days=30):
    """Open rows of the due-dates README that end within `days`. A row that cannot be read is reported, never dropped."""
    out, unread = [], []
    for path in sorted(glob.glob(os.path.join(glob.escape(vault), "SchoolStuff", "README - Due Dates AY*.md"))) if vault else []:
        ay = int(re.search(r"AY(\d{4})", os.path.basename(path)).group(1))
        with open(path, encoding="utf-8") as fh:
            section = fh.read().partition("## Timeline")[2].partition("\n## ")[0]
        for line in section.splitlines():
            c = [x.strip() for x in re.split(r"(?<!\\)\|", line.strip().strip("|"))]
            if len(c) < 5 or c[0] == "When" or set(c[0]) <= {"-", ":"}:
                continue
            when, module, what, weight, status = _plain(c[0]), _plain(c[1]), _plain(c[2]), _plain(c[3]), c[4]
            if re.search(r"\bDone\b", status) or module in ("", "—"):
                continue
            span = _dates(when, ay)
            if not span:
                unread.append(when)
                continue
            if span[1] < today or span[0] > today + timedelta(days=days):
                continue
            out.append({"start": span[0].isoformat(), "end": span[1].isoformat(), "when": when, "module": module,
                        "what": what, "weight": weight, "exact": span[0] == span[1] and "❓" not in status})
    return sorted(out, key=lambda x: (x["start"], x["end"])), unread


def t3_tasks(path, now):
    """T3 Code's scheduled tasks, opened read-only. Returns (tasks, error); prompts are never read."""
    if not os.path.exists(path):
        return [], None
    try:
        with closing(sqlite3.connect("file:" + path.replace("\\", "/") + "?mode=ro", uri=True, timeout=1)) as c:
            rows = c.execute("SELECT task_id, title, enabled, schedule_json, last_run_status, last_run_error, last_run_at "
                             "FROM scheduled_tasks ORDER BY title").fetchall()
        out = []
        for tid, title, enabled, sched, status, err, last in rows:
            s = json.loads(sched)
            t = {"id": tid, "title": title, "enabled": bool(enabled), "kind": s["type"], "time": None, "days": [],
                 "date": None, "status": status, "error": err, "last": last}
            if s["type"] == "fixed_time":
                t["time"], t["days"] = s["timeOfDay"].zfill(5), sorted(s.get("weekdays") or range(7))
            elif s["type"] == "interval":
                t["every_min"] = round(s["everyMs"] / 60000)
            elif s["type"] == "once":
                at = datetime.fromisoformat(s["runAt"].replace("Z", "+00:00")).astimezone(now.tzinfo)
                t["time"], t["date"], t["days"] = at.strftime("%H:%M"), at.date().isoformat(), [weekday_sun0(at.date())]
            out.append(t)
        return out, None
    except (sqlite3.Error, ValueError, KeyError) as e:
        return [], f"T3 schedule could not be read: {e}"


def agenda(hub):
    now = hub.sched.clock.now()
    today = now.date()
    slots = {s["id"]: s for s in hub.sched.slots()}
    ran = {r["job_id"]: r["status"] for r in hub.db.q(
        "SELECT job_id, status FROM runs WHERE slot_date = ? AND job_id IS NOT NULL ORDER BY started", (today.isoformat(),))}
    items = []
    for j in hub.sched.jobs():
        s = slots.get(hub.sched.job_slot_on(j, today))
        if s:
            items.append({"time": s["start_hhmm"], "title": j["name"] or j["id"], "who": j["agent_id"] or "hub",
                          "status": ran.get(j["id"], "planned")})
    tasks, err = t3_tasks(hub.cfg.get("t3_db") or T3_DB, now)
    for t in tasks:
        if t["enabled"] and t["time"] and (t["date"] == today.isoformat() if t["date"] else weekday_sun0(today) in t["days"]):
            last = datetime.fromisoformat(t["last"].replace("Z", "+00:00")).astimezone(now.tzinfo).date() if t["last"] else None
            items.append({"time": t["time"], "title": t["title"], "who": "T3 Code", "status": t["status"] if last == today else "planned"})
    due, unread = deadlines(hub.cfg.get("vault_path"), today)
    return {"date": today.isoformat(), "today": sorted(items, key=lambda x: x["time"]), "t3": tasks, "t3_error": err,
            "deadlines": due, "unread": unread}
