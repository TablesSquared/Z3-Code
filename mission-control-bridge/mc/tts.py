"""Optional ElevenLabs voices for agents (Q asked for them; everything else stays offline).

- Off unless Q stores an API key himself, in Windows Credential Manager (target `MissionControl/elevenlabs`:
  `cmdkey /generic:MissionControl/elevenlabs /user:api /pass:<key>`) or the ELEVENLABS_API_KEY env var.
  The hub never writes, logs or returns the key.
- Only the line being spoken leaves the PC. Audio is cached by (voice, model, text): replays cost nothing.
- Cost guard: `tts.daily_chars` (default 20 000) caps the characters billed per day; `speakable()` already trims a
  line to `voice.max_chars`. Every billed or cached line is logged in `tts_usage` for the cost counters.
"""
import hashlib
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

from .clock import iso

API = "https://api.elevenlabs.io"
TARGET = "MissionControl/elevenlabs"
DEFAULTS = {"model": "eleven_flash_v2_5", "daily_chars": 20000, "format": "mp3_44100_64"}


def settings(cfg):
    return {**DEFAULTS, **(cfg.get("tts") or {})}


def _cred_read(target):
    """Windows Credential Manager generic credential → its secret, or None (stdlib ctypes; no extra packages)."""
    if sys.platform != "win32":
        return None
    import ctypes
    from ctypes import wintypes

    class CRED(ctypes.Structure):
        _fields_ = [("Flags", wintypes.DWORD), ("Type", wintypes.DWORD), ("TargetName", wintypes.LPWSTR),
                    ("Comment", wintypes.LPWSTR), ("LastWritten", wintypes.FILETIME),
                    ("CredentialBlobSize", wintypes.DWORD), ("CredentialBlob", ctypes.POINTER(ctypes.c_ubyte)),
                    ("Persist", wintypes.DWORD), ("AttributeCount", wintypes.DWORD), ("Attributes", ctypes.c_void_p),
                    ("TargetAlias", wintypes.LPWSTR), ("UserName", wintypes.LPWSTR)]
    p = ctypes.POINTER(CRED)()
    adv = ctypes.windll.advapi32
    if not adv.CredReadW(target, 1, 0, ctypes.byref(p)):          # 1 = CRED_TYPE_GENERIC
        return None
    try:
        blob = ctypes.string_at(p.contents.CredentialBlob, p.contents.CredentialBlobSize)
        for enc in ("utf-16-le", "utf-8"):                          # cmdkey stores UTF-16
            try:
                s = blob.decode(enc).strip("\x00").strip()
                if s.isprintable() and s:
                    return s
            except UnicodeDecodeError:
                pass
        return None
    finally:
        adv.CredFree(p)


def key():
    return os.environ.get("ELEVENLABS_API_KEY") or _cred_read(TARGET)


def _http(method, url, headers, body=None, timeout=30):
    """One HTTPS call → (status, content-type, bytes). Tests replace this."""
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.headers.get("Content-Type", ""), r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.headers.get("Content-Type", ""), e.read()


def _call(method, path, params=None, body=None):
    k = key()
    if not k:
        raise ValueError("no ElevenLabs key: run  cmdkey /generic:MissionControl/elevenlabs /user:api /pass:YOUR_KEY")
    url = API + path + ("?" + urllib.parse.urlencode({x: y for x, y in (params or {}).items() if y not in (None, "")}) if params else "")
    headers = {"xi-api-key": k, "Accept": "application/json" if not path.startswith("/v1/text-to-speech") else "audio/mpeg"}
    data = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body).encode()
    st, ct, raw = _http(method, url, headers, data)
    if st >= 400:
        try:
            msg = json.loads(raw).get("detail")
            msg = msg.get("message") if isinstance(msg, dict) else msg
        except (ValueError, AttributeError):
            msg = raw[:200].decode("utf-8", "replace")
        raise ValueError(f"ElevenLabs {st}: {msg}")
    return raw if "audio" in ct else json.loads(raw or b"{}")


def my_voices():
    out = _call("GET", "/v1/voices")
    return [{"voice_id": v.get("voice_id"), "name": v.get("name"), "category": v.get("category"),
             "labels": v.get("labels") or {}, "preview_url": v.get("preview_url")} for v in out.get("voices", [])]


def library(search="", page=0, page_size=24, gender=None, accent=None):
    """The shared Voice Library (public voices). Previews are public mp3 links the browser can play."""
    out = _call("GET", "/v1/shared-voices", {"search": search, "page": page, "page_size": page_size,
                                             "gender": gender, "accent": accent})
    keep = ("public_owner_id", "voice_id", "name", "gender", "age", "accent", "descriptive", "use_case", "preview_url")
    return {"voices": [{k2: v.get(k2) for k2 in keep} for v in out.get("voices", [])], "has_more": bool(out.get("has_more"))}


def add_shared(public_owner_id, voice_id, name):
    """Add a library voice to Q's ElevenLabs voices (needed before it can speak). Returns the new voice id."""
    out = _call("POST", f"/v1/voices/add/{urllib.parse.quote(public_owner_id)}/{urllib.parse.quote(voice_id)}",
                body={"new_name": name[:60]})
    return out.get("voice_id") or voice_id


def _cache_dir(cfg):
    return os.path.join(os.path.dirname(os.path.abspath(cfg["db_path"])), "tts-cache")


def used_today(hub):
    day = hub.clock.now().date().isoformat()
    return hub.db.one("SELECT COALESCE(SUM(chars),0) AS n FROM tts_usage WHERE cached = 0 AND substr(at,1,10) = ?",
                      (day,))["n"]


def speak(hub, agent, text):
    """→ (mp3 bytes, cached). `agent` needs voice_id. Billed lines count against the daily cap."""
    s = settings(hub.cfg)
    vid = agent.get("voice_id")
    if not vid:
        raise ValueError(f"{agent.get('id')} has no ElevenLabs voice")
    text = text.strip()
    if not text:
        raise ValueError("nothing to say")
    h = hashlib.sha1(f"{vid}|{s['model']}|{s['format']}|{text}".encode()).hexdigest()
    path = os.path.join(_cache_dir(hub.cfg), h + ".mp3")
    log = {"at": iso(hub.clock.now()), "agent_id": agent.get("id"), "provider": "elevenlabs", "voice_id": vid, "chars": len(text)}
    if os.path.exists(path):
        hub.db.insert("tts_usage", {**log, "cached": 1})
        with open(path, "rb") as fh:
            return fh.read(), True
    if used_today(hub) + len(text) > s["daily_chars"]:
        raise ValueError(f"daily ElevenLabs cap reached ({s['daily_chars']} characters; tts.daily_chars in config.json)")
    audio = _call("POST", f"/v1/text-to-speech/{urllib.parse.quote(vid)}", {"output_format": s["format"]},
                  {"text": text, "model_id": s["model"]})
    if not isinstance(audio, (bytes, bytearray)) or not audio:
        raise ValueError("ElevenLabs returned no audio")
    os.makedirs(_cache_dir(hub.cfg), exist_ok=True)
    with open(path, "wb") as fh:
        fh.write(audio)
    hub.db.insert("tts_usage", {**log, "cached": 0})
    return bytes(audio), False
