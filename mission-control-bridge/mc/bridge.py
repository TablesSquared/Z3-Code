"""T3 Code bridge: the hub writes its schedule to a file the T3 Code calendar reads, and applies the job edits T3 leaves there.
Files only (no port, no token). Off unless config `t3_bridge` names T3 Code's Scratch folder."""
import json
import os
import re
import uuid

from .agenda import deadlines
from .clock import iso
from .google_cal import Feed

OUT = "mission-control.json"
EDITS = "mission-control.edits.json"
MAX_EDITS_BYTES = 100_000


def job_fields(db, body):
    """The only job settings an outside editor may change: on/off, days and slot."""
    fields = {}
    if isinstance(body.get("enabled"), bool):
        fields["enabled"] = 1 if body["enabled"] else 0
    if "days" in body and re.fullmatch(r"[0-6]*", str(body["days"])):
        fields["days"] = str(body["days"])
    if body.get("slot_id") and db.one("SELECT id FROM slots WHERE id = ?", (str(body["slot_id"]),)):
        fields["slot_id"] = str(body["slot_id"])
    return fields


def apply_edits(hub, folder):
    """Takes the edits file away first, so an edit T3 saves meanwhile lands in a new file and is not lost."""
    src = os.path.join(folder, EDITS)
    taken = f"{src}.{uuid.uuid4().hex}.tmp"
    try:
        os.replace(src, taken)
    except FileNotFoundError:
        return 0
    try:
        if os.path.getsize(taken) > MAX_EDITS_BYTES:
            raise ValueError("edits file too large")
        with open(taken, encoding="utf-8") as fh:
            edits = json.load(fh).get("jobs", {})
        done = 0
        for job_id, body in edits.items():
            job = hub.sched.job(job_id)
            fields = job_fields(hub.db, body) if job and isinstance(body, dict) else {}
            if fields:
                hub.db.update("jobs", {"id": job["id"]}, fields)
                hub.orch._event("t3.job_edit", None, job=job["id"], **fields)
                done += 1
        return done
    finally:
        os.remove(taken)


_feed = Feed()


def snapshot(hub):
    now = hub.sched.clock.now()
    today = now.date()
    ran = {r["job_id"]: r["status"] for r in hub.db.q(
        "SELECT job_id, status FROM runs WHERE slot_date = ? AND job_id IS NOT NULL ORDER BY started", (today.isoformat(),))}
    due, unread = deadlines(hub.cfg.get("vault_path"), today, days=120)
    return {"version": 1, "updatedAt": iso(now), "today": today.isoformat(), "ran": ran,
            "slots": [{"id": s["id"], "name": s["name"] or s["id"], "time": s["start_hhmm"]} for s in hub.sched.slots()],
            "jobs": [{"id": j["id"], "name": j["name"] or j["id"], "agent": j["agent_id"], "enabled": bool(j["enabled"]),
                      "days": str(j["days"] or ""), "slot": j["slot_id"]} for j in hub.sched.jobs()],
            "deadlines": due, "unread": unread, "google": _feed.snapshot(now)}


def sync(hub):
    folder = hub.cfg.get("t3_bridge")
    if not folder or not os.path.isdir(folder):
        return 0
    done = apply_edits(hub, folder)
    tmp = os.path.join(folder, OUT + ".tmp")
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(snapshot(hub), fh, ensure_ascii=False)
    os.replace(tmp, os.path.join(folder, OUT))
    return done
