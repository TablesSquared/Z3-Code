"""T3 Code bridge: schedule file out, validated job edits in. Temp folders only, no quota."""
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _fixtures  # noqa: E402,F401

from mc import bridge, config, google_cal  # noqa: E402
from mc.hub import Hub  # noqa: E402


class BridgeTests(unittest.TestCase):
    def setUp(self):
        bridge._feed = google_cal.Feed()
        self.enterContext(mock.patch.object(google_cal, "addresses", return_value=[]))
        self.dir = tempfile.mkdtemp(prefix="mc-bridge-")
        cfg = {**config.DEFAULTS, "root": ROOT, "db_path": os.path.join(self.dir, "hub.db"), "runner_mode": "replay", "t3_bridge": self.dir}
        self.hub = Hub(cfg=cfg, db_path=cfg["db_path"])
        self.hub.db.insert("slots", {"id": "D", "name": "Deals", "start_hhmm": "04:00", "window_h": 5, "enabled": 1}, replace=True)
        self.hub.db.insert("slots", {"id": "G", "name": "Give", "start_hhmm": "04:30", "window_h": 5, "enabled": 1}, replace=True)
        self.hub.db.insert("jobs", {"id": "deals", "name": "Deals", "slot_id": "D", "days": "0123456", "enabled": 1}, replace=True)

    def edit(self, jobs):
        with open(os.path.join(self.dir, bridge.EDITS), "w", encoding="utf-8") as fh:
            fh.write(jobs if isinstance(jobs, str) else json.dumps({"jobs": jobs}))

    def out(self):
        with open(os.path.join(self.dir, bridge.OUT), encoding="utf-8") as fh:
            return json.load(fh)

    def test_edit_then_snapshot(self):
        self.edit({"deals": {"enabled": False, "days": "135", "slot_id": "G"}})
        self.assertEqual(bridge.sync(self.hub), 1)
        job = next(j for j in self.out()["jobs"] if j["id"] == "deals")
        self.assertEqual((job["enabled"], job["days"], job["slot"]), (False, "135", "G"))
        self.assertFalse([f for f in os.listdir(self.dir) if "edits" in f])

    def test_bad_edits_change_nothing(self):
        self.edit({"deals": {"days": "9;", "slot_id": "nope", "enabled": "yes", "lane": "cloud", "name": "x"}, "ghost": {"enabled": False}})
        self.assertEqual(bridge.sync(self.hub), 0)
        job = self.hub.sched.job("deals")
        self.assertEqual((job["enabled"], job["days"], job["slot_id"], job["name"]), (1, "0123456", "D", "Deals"))

    def test_broken_file_is_removed(self):
        self.edit("{nope")
        with self.assertRaises(ValueError):
            bridge.sync(self.hub)
        self.assertEqual(bridge.sync(self.hub), 0)
        self.assertTrue(self.out()["slots"])

    def test_off_by_default(self):
        self.hub.cfg["t3_bridge"] = ""
        self.assertEqual(bridge.sync(self.hub), 0)
        self.assertFalse(os.path.exists(os.path.join(self.dir, bridge.OUT)))


if __name__ == "__main__":
    unittest.main()
