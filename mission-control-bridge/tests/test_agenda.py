"""Agenda feed for the Calendar view: due-date parsing and T3 schedules. Temp files only, no quota."""
import json
import os
import sqlite3
import sys
import tempfile
import unittest
from datetime import date, datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from mc import agenda  # noqa: E402

SGT = timezone(timedelta(hours=8))
NOW = datetime(2026, 12, 24, 12, 0, tzinfo=SGT)
README = """# Due
## Timeline
| When | Module | What | Weight | Status | Link |
| ---- | ------ | ---- | ------ | ------ | ---- |
| **Fri 18 Dec, 2359** | MOD302 | Old | 20% | ✅ | - |
| **Sat 26 Dec, 2359** | MOD302 | Finished | 20% | ✅ Done 17 Dec | - |
| 24 Dec – 3 Jan | — | Break | | ✅ | - |
| **Sun 10 Jan, 2359** | MOD351 | ICA #2: **[[a/b\\|cover letter]]** | 30% | ✅ | - |
| **Week 13–15 (11–31 Jan) ⚠** | MOD310 | PRAC2 | 25% | ❓ confirm week | - |
| **Wed 20 Jan, 13:00–14:50** | MOD346 | Test | 30% | ✅ | - |
| Sometime soon | MOD305 | Mystery | 1% | ❓ | - |
| Thu 4 Feb (SDL 5) | MOD302 | Too far | 1% | ❓ | - |

## By module
| Sun 27 Dec | X | not in the timeline | 1% | ✅ | - |
"""


class DeadlineTests(unittest.TestCase):
    def setUp(self):
        self.vault = tempfile.mkdtemp(prefix="mc-agenda-")
        os.makedirs(os.path.join(self.vault, "SchoolStuff"))
        with open(os.path.join(self.vault, "SchoolStuff", "README - Due Dates AY2026 S2.md"), "w", encoding="utf-8") as fh:
            fh.write(README)

    def test_open_rows_in_range(self):
        rows, unread = agenda.deadlines(self.vault, NOW.date())
        self.assertEqual([(r["module"], r["start"], r["end"], r["exact"]) for r in rows], [
            ("MOD351", "2027-01-10", "2027-01-10", True),
            ("MOD310", "2027-01-11", "2027-01-31", False),
            ("MOD346", "2027-01-20", "2027-01-20", True)])
        self.assertEqual(rows[0]["what"], "ICA #2: cover letter")
        self.assertEqual(unread, ["Sometime soon"])

    def test_cross_month_range(self):
        self.assertEqual(agenda._dates("Week 7 (30 Nov – 6 Dec)", 2026), (date(2026, 11, 30), date(2026, 12, 6)))
        self.assertEqual(agenda._dates("Sun 14 Feb (Week 17)", 2026), (date(2027, 2, 14), date(2027, 2, 14)))

    def test_no_vault(self):
        self.assertEqual(agenda.deadlines("", NOW.date()), ([], []))


class T3Tests(unittest.TestCase):
    def setUp(self):
        self.path = os.path.join(tempfile.mkdtemp(prefix="mc-t3-"), "s.sqlite")

    def test_schedules(self):
        c = sqlite3.connect(self.path)
        c.execute("CREATE TABLE scheduled_tasks (task_id, title, enabled, schedule_json, last_run_status, last_run_error, last_run_at)")
        for i, s in enumerate(({"type": "fixed_time", "timeOfDay": "9:05", "weekdays": [1, 3]}, {"type": "interval", "everyMs": 1800000},
                               {"type": "once", "runAt": "2026-12-24T23:30:00Z"}, {"type": "webhook"})):
            c.execute("INSERT INTO scheduled_tasks VALUES (?,?,1,?,'never',NULL,NULL)", (str(i), f"t{i}", json.dumps(s)))
        c.commit()
        c.close()
        t, err = agenda.t3_tasks(self.path, NOW)
        self.assertIsNone(err)
        self.assertEqual((t[0]["time"], t[0]["days"]), ("09:05", [1, 3]))
        self.assertEqual(t[1]["every_min"], 30)
        self.assertEqual((t[2]["date"], t[2]["time"], t[2]["days"]), ("2026-12-25", "07:30", [5]))
        self.assertIsNone(t[3]["time"])

    def test_missing_and_changed_database(self):
        self.assertEqual(agenda.t3_tasks(self.path, NOW), ([], None))
        sqlite3.connect(self.path).close()
        open(self.path, "ab").close()
        self.assertTrue(agenda.t3_tasks(self.path, NOW)[1])


if __name__ == "__main__":
    unittest.main()
