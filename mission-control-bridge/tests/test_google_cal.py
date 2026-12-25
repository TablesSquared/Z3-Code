"""Google Calendar feed: fixed calendar text, no network and no stored address."""
import os
import sys
import unittest
from datetime import datetime
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from mc import google_cal as g  # noqa: E402
from mc.clock import SGT  # noqa: E402

NOW = datetime(2026, 12, 24, 12, 0, tzinfo=SGT)
URL = "https://calendar.google.com/calendar/ical/someone%40example.com/private-abc123/basic.ics"


def cal(*events):
    body = "".join(f"BEGIN:VEVENT\r\nUID:{i}\r\n{e}\r\nEND:VEVENT\r\n" for i, e in events)
    return f"BEGIN:VCALENDAR\r\n{body}END:VCALENDAR\r\n".replace("|", "\r\n")


def starts(*events):
    out, unread = g.parse(cal(*events), NOW)
    assert unread == 0
    return [x["start"] for x in out]


class ParseTests(unittest.TestCase):
    def test_single_event_in_local_time(self):
        out, unread = g.parse(cal(("a", "DTSTART:20261224T010000Z|DTEND:20261224T023000Z|SUMMARY:Lab\\, block|  A|LOCATION:L4\\nroom"
                                        "|DESCRIPTION:private|BEGIN:VALARM|SUMMARY:alarm|END:VALARM")), NOW)
        self.assertEqual(unread, 0)
        self.assertEqual(out, [{"id": "a:20261224T0900", "title": "Lab, block A", "place": "L4 room", "allDay": False,
                                "start": "2026-12-24T09:00", "end": "2026-12-24T10:30"}])

    def test_whole_days_end_the_day_after(self):
        out, _ = g.parse(cal(("a", "DTSTART;VALUE=DATE:20261225|DTEND;VALUE=DATE:20261227|SUMMARY:Trip")), NOW)
        self.assertEqual((out[0]["allDay"], out[0]["start"], out[0]["end"]), (True, "2026-12-25", "2026-12-27"))

    def test_weekly_with_until_exception_and_moved_day(self):
        got = starts(("w", "DTSTART;TZID=Asia/Singapore:20261207T090000|DTEND;TZID=Asia/Singapore:20261207T100000"
                           "|RRULE:FREQ=WEEKLY;UNTIL=20270104T010000Z;BYDAY=MO|EXDATE;TZID=Asia/Singapore:20261214T090000|SUMMARY:x"),
                     ("w", "DTSTART;TZID=Asia/Singapore:20261222T150000|DTEND;TZID=Asia/Singapore:20261222T160000"
                           "|RECURRENCE-ID;TZID=Asia/Singapore:20261221T090000|SUMMARY:x"))
        self.assertEqual(got, ["2026-12-07T09:00", "2026-12-22T15:00", "2026-12-28T09:00", "2027-01-04T09:00"])

    def test_repeats_keep_their_hour_across_daylight_saving(self):
        got = starts(("n", "DTSTART;TZID=America/New_York:20270307T090000|DTEND;TZID=America/New_York:20270307T100000"
                           "|RRULE:FREQ=WEEKLY;COUNT=2|SUMMARY:x"))
        self.assertEqual(got, ["2027-03-07T22:00", "2027-03-14T21:00"])

    def test_cancelled_is_left_out_and_broken_is_counted(self):
        out, unread = g.parse(cal(("a", "DTSTART:20261224T010000Z|STATUS:CANCELLED"), ("b", "DTSTART:nonsense"), ("c", "SUMMARY:x")), NOW)
        self.assertEqual((out, unread), ([], 2))


class FeedTests(unittest.TestCase):
    def test_failure_keeps_the_last_events_and_never_shows_the_address(self):
        feed = g.Feed()
        with mock.patch.object(g, "addresses", return_value=[URL]):
            with mock.patch.object(g, "_fetch", return_value=cal(("a", "DTSTART:20261224T010000Z|SUMMARY:x"))):
                feed._refresh(NOW)
            with mock.patch.object(g, "_fetch", side_effect=OSError(URL)):
                feed._refresh(NOW)
        self.assertEqual((len(feed.events), feed.linked), (1, True))
        self.assertTrue(feed.error)
        self.assertNotIn("private-", feed.error)

    def test_only_a_secret_google_address_is_accepted(self):
        self.assertEqual(g.ADDRESS.findall(f" {URL}\n"), [URL])
        for bad in (URL.replace("https", "http"), URL.replace("google.com", "google.com.evil.io"), URL.replace("private-abc123", "public")):
            self.assertEqual(g.ADDRESS.findall(bad), [])


if __name__ == "__main__":
    unittest.main()
