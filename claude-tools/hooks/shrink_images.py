# [cheesecake] PreToolUse on Read: first look at a large image is a 1200 px copy, reading it again gives the original
# [cheesecake] images were ~14% of carried tokens (2026-12-25). Any error leaves the read unchanged
import hashlib, json, os, sys, tempfile, time

MAX_SIDE = 1200
MAX_RATIO = 2.2  # [cheesecake] long strips would become unreadable
EXTS = {".png", ".jpg", ".jpeg", ".webp"}
CACHE = os.path.join(tempfile.gettempdir(), "claude-small-images")
KEEP_S = 2 * 86400


def clean():
    for n in os.listdir(CACHE):
        p = os.path.join(CACHE, n)
        if time.time() - os.path.getmtime(p) > KEEP_S:
            os.remove(p)


def shrink(path, session):
    if os.path.splitext(path)[1].lower() not in EXTS or not os.path.isfile(path):
        return None
    if os.path.dirname(os.path.abspath(path)) == os.path.abspath(CACHE):
        return None
    from PIL import Image
    with Image.open(path) as im:
        w, h = im.size
        if max(w, h) <= MAX_SIDE or max(w, h) / min(w, h) > MAX_RATIO or getattr(im, "is_animated", False):
            return None
        os.makedirs(CACHE, exist_ok=True)
        st = os.stat(path)
        key = hashlib.sha1(f"{session}|{os.path.abspath(path)}|{st.st_mtime_ns}|{st.st_size}".encode()).hexdigest()[:16]
        out = os.path.join(CACHE, key + ".png")
        if os.path.exists(out):
            return None
        clean()
        r = MAX_SIDE / max(w, h)
        size = (round(w * r), round(h * r))
        im.convert("RGBA" if "A" in im.getbands() or "transparency" in im.info else "RGB").resize(size, Image.LANCZOS).save(out)
    return out, (w, h), size


def main():
    try:
        d = json.load(sys.stdin)
        ti = d.get("tool_input") or {}
        got = shrink(ti.get("file_path") or "", d.get("session_id") or "")
        if not got:
            return
        out, (w, h), (sw, sh) = got
        print(json.dumps({"hookSpecificOutput": {
            "hookEventName": "PreToolUse",
            "updatedInput": {**ti, "file_path": out},
            "additionalContext": f"Image shown at {sw}x{sh}; the original is {w}x{h}. For small text, fine alignment "
                                 "or exact pixel coordinates, Read the same path again to get the original."}}))
    except Exception:
        return


if __name__ == "__main__":
    main()
