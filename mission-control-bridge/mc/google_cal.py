"""Google Calendar, read-only: the hub reads each calendar's "Secret address in iCal format" for the T3 Code calendar.

- Off until Q links a calendar: `python -m mc.google_cal link` (the address goes to Windows Credential Manager,
  target `MissionControl/google-calendar`). `unlink` removes it, `check` reads it once.
- The address is a password for the calendar: it is never logged, returned or written to a file.
- Titles, places and times go into the schedule file; descriptions, guests and links do not.
- Needs python-dateutil and tzdata for repeating events.
"""
import getpass
import itertools
import re
import sys
import threading
import time
import urllib.error
import urllib.request
from datetime import date as Date, datetime, timedelta, timezone

from .tts import _cred_read

TARGET = "MissionControl/google-calendar"
ADDRESS = re.compile(r"https://calendar\.google\.com/calendar/ical/[^\s/]+/private-[^\s/]+/basic\.ics")
EVERY_S = 300
BACK, AHEAD = timedelta(days=35), timedelta(days=180)
MAX_BYTES, MAX_EVENTS = 20_000_000, 2000


def _cred_write(secret):
    """Stores the secret, or removes it when empty."""
    import ctypes
    from ctypes import wintypes

    class CRED(ctypes.Structure):
        _fields_ = [("Flags", wintypes.DWORD), ("Type", wintypes.DWORD), ("TargetName", wintypes.LPWSTR),
                    ("Comment", wintypes.LPWSTR), ("LastWritten", wintypes.FILETIME),
                    ("CredentialBlobSize", wintypes.DWORD), ("CredentialBlob", ctypes.c_char_p),
                    ("Persist", wintypes.DWORD), ("AttributeCount", wintypes.DWORD), ("Attributes", ctypes.c_void_p),
                    ("TargetAlias", wintypes.LPWSTR), ("UserName", wintypes.LPWSTR)]
    adv = ctypes.WinDLL("advapi32", use_last_error=True)
    if not secret:
        return bool(adv.CredDeleteW(TARGET, 1, 0))
    blob = secret.encode("utf-16-le")
    c = CRED(Type=1, TargetName=TARGET, CredentialBlobSize=len(blob), CredentialBlob=blob, Persist=2, UserName="ical")
    if not adv.CredWriteW(ctypes.byref(c), 0):
        raise OSError(f"Credential Manager refused the address (error {ctypes.get_last_error()})")
    return True


def addresses():
    return ADDRESS.findall(_cred_read(TARGET) or "")


def _fetch(url):
    with urllib.request.urlopen(url, timeout=15) as r:
        raw = r.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError("calendar too large")
    return raw.decode("utf-8", "replace")


def _blocks(text):
    """Each VEVENT as {name: [(params, value)]}; alarms inside an event are skipped."""
    event, nested = None, 0
    for line in re.sub(r"\r?\n[ \t]", "", text).splitlines():
        if line == "BEGIN:VEVENT":
            event, nested = {}, 0
        elif event is None:
            continue
        elif line == "END:VEVENT":
            yield event
            event = None
        elif line.startswith("BEGIN:"):
            nested += 1
        elif line.startswith("END:"):
            nested -= 1
        elif not nested:
            m = re.match(r'([A-Z-]+)((?:;[A-Z-]+=(?:"[^"]*"|[^;:"]*))*):(.*)$', line)
            if m:
                params = dict(p.split("=", 1) for p in re.findall(r';([A-Z-]+=(?:"[^"]*"|[^;:"]*))', m[2]))
                event.setdefault(m[1], []).append((params, m[3]))


def _text(event, name):
    value = event.get(name, [({}, "")])[0][1]
    return re.sub(r"\\([\\,;nN])", lambda m: " " if m[1] in "nN" else m[1], value).strip()


def _zone(name, home):
    from zoneinfo import ZoneInfo
    try:
        return ZoneInfo(name.strip('"')) if name else home
    except (KeyError, ValueError, OSError):
        return home


def _when(params, value, home):
    """(wall time, zone); the zone is None for a whole day."""
    if len(value) == 8:
        return datetime.strptime(value, "%Y%m%d"), None
    at = datetime.strptime(value.rstrip("Z"), "%Y%m%dT%H%M%S")
    return at, timezone.utc if value.endswith("Z") else _zone(params.get("TZID"), home)


def _wall(params, value, zone, home):
    """The same moment on the clock of `zone`, so repeats keep their hour across daylight saving."""
    at, own = _when(params, value, home)
    return at if own is None or zone is None else at.replace(tzinfo=own).astimezone(zone).replace(tzinfo=None)


def _starts(event, first, zone, home, lo, hi):
    if "RRULE" not in event and "RDATE" not in event:
        return [first] if lo <= first <= hi else []
    from dateutil.rrule import rruleset, rrulestr
    rules = rruleset()
    for _, rule in event.get("RRULE", []):
        if re.search(r"FREQ=(SECOND|MINUTE)LY", rule):
            raise ValueError("repeats too often")
        rule = re.sub(r"UNTIL=(\w+)", lambda m: "UNTIL=" + _wall({}, m[1], zone, home).strftime("%Y%m%dT%H%M%S"), rule)
        rules.rrule(rrulestr(rule, dtstart=first))
    if "RRULE" not in event:
        rules.rdate(first)
    for name, add in (("RDATE", rules.rdate), ("EXDATE", rules.exdate)):
        for params, values in event.get(name, []):
            for value in values.split(","):
                add(_wall(params, value, zone, home))
    return list(itertools.islice(itertools.takewhile(lambda at: at <= hi, rules.xafter(lo, inc=True)), MAX_EVENTS))


def parse(text, now):
    """Events around `now` on the clock of `now`. Returns (events, how many could not be read)."""
    home, out, unread = now.tzinfo, [], 0
    blocks = list(_blocks(text))
    moved = {}
    for e in blocks:
        if "RECURRENCE-ID" in e:
            moved.setdefault(_text(e, "UID"), []).append(e["RECURRENCE-ID"][0])
    today = now.replace(tzinfo=None)
    for e in blocks:
        try:
            if _text(e, "STATUS") == "CANCELLED":
                continue
            uid = _text(e, "UID")
            first, zone = _when(*e["DTSTART"][0], home)
            length = timedelta(days=1) if zone is None else timedelta(0)
            if "DTEND" in e:
                length = max(_wall(*e["DTEND"][0], zone, home) - first, timedelta(0))
            skip = set() if "RECURRENCE-ID" in e else {_wall(*r, zone, home) for r in moved.get(uid, [])}
            for start in _starts(e, first, zone, home, today - BACK - length, today + AHEAD):
                if start in skip:
                    continue
                end = start + length
                if zone is not None:
                    start, end = (t.replace(tzinfo=zone).astimezone(home) for t in (start, end))
                form = "%Y-%m-%d" if zone is None else "%Y-%m-%dT%H:%M"
                out.append({"id": f"{uid}:{start.strftime('%Y%m%dT%H%M')}", "title": _text(e, "SUMMARY") or "Busy",
                            "place": _text(e, "LOCATION"), "allDay": zone is None,
                            "start": start.strftime(form), "end": end.strftime(form)})
        except (ValueError, KeyError, OverflowError):
            unread += 1
    return sorted(out, key=lambda x: (x["start"], x["end"], x["title"])), unread


def read(now, urls=None):
    """One fresh read of every linked calendar. Errors never carry the address."""
    seen, unread, error = {}, 0, None
    for url in addresses() if urls is None else urls:
        try:
            events, bad = parse(_fetch(url), now)
        except ImportError:
            return None, "python-dateutil is missing: pip install python-dateutil tzdata"
        except urllib.error.HTTPError as e:
            error = f"Google refused the address (HTTP {e.code}); link it again if this stays"
            continue
        except (OSError, ValueError):
            error = "Google Calendar could not be reached"
            continue
        seen.update((x["id"], x) for x in events)
        unread += bad
    if error is None and unread:
        error = f"{unread} events could not be read"
    return sorted(seen.values(), key=lambda x: x["start"])[:MAX_EVENTS], error


class Feed:
    """Reads in its own thread, so a slow network never holds up the hub."""

    def __init__(self):
        self.events, self.error, self.linked, self._next, self._thread = [], None, False, 0.0, None

    def _refresh(self, now):
        urls = addresses()
        events, error = read(now, urls) if urls else ([], None)
        if events is not None and (error is None or events or not self.events):
            self.events = events
        self.error, self.linked = error, bool(urls)

    def snapshot(self, now):
        if time.monotonic() >= self._next and not (self._thread and self._thread.is_alive()):
            self._next = time.monotonic() + EVERY_S
            self._thread = threading.Thread(target=self._refresh, args=(now,), daemon=True)
            self._thread.start()
        return {"linked": self.linked, "events": self.events, "error": self.error}


def main(argv):
    from .clock import Clock
    command = argv[0] if argv else ""
    if command == "unlink":
        print("Unlinked." if _cred_write("") else "Nothing was linked.")
        return 0
    if command == "link":
        typed = getpass.getpass("Secret address in iCal format (hidden): ") if sys.stdin.isatty() else sys.stdin.read()
        new = ADDRESS.findall(typed)
        if not new:
            print("That is not a secret iCal address. It starts with https://calendar.google.com/calendar/ical/ and has /private- in it.")
            return 1
        events, error = read(Clock().now(), new)
        if error and not events:
            print(f"Not linked: {error}")
            return 1
        _cred_write(" ".join(dict.fromkeys(addresses() + new)))
    elif command != "check":
        print("Usage: python -m mc.google_cal link | check | unlink")
        return 1
    if not addresses():
        print("No calendar is linked.")
        return 1
    events, error = read(Clock().now())
    print(f"{len(addresses())} calendar(s) linked, {len(events or [])} events from last month to the next six months."
          + (f" Note: {error}." if error else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
