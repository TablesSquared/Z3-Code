# [cheesecake] SessionStart (compact): at the 3rd compaction, then every 3rd, reminds Claude to hand over to a fresh thread
# [cheesecake] from /lauran-tanning-it 2026-12-25 (Main Session was compacted 17 times in a day)
import json, sys

EVERY = 3


def count(path):
    # [cheesecake] line by line: long transcripts reach hundreds of MB
    with open(path, "rb") as lines:
        return sum(b'"isCompactSummary":true' in line for line in lines)


def note(n):
    if n == 0 or n % EVERY:
        return ""
    return (f"This thread has been compacted {n} times. Finish the current request first. Then save the state "
            "(the folder's Status.md or Objectives.md, else a short handoff in the reply) and offer Q, in one line, "
            "to go on in a fresh thread. Do not open one unasked.")


if __name__ == "__main__":
    if "--test" in sys.argv:
        assert [bool(note(n)) for n in range(7)] == [False, False, False, True, False, False, True]
        print("long-thread self-check ok")
        sys.exit(0)
    try:
        data = json.load(sys.stdin)
        if data.get("source") == "compact":
            print(note(count(data["transcript_path"])), end="")
    except (ValueError, KeyError, OSError):
        pass
