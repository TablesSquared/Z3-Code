# [cheesecake] tells whether every delete/move in a command provably misses Q's work files; any doubt = False
import os, re, tempfile

HEREDOC = re.compile(r"^(?P<line>[^\n]*?)<<-?\s*(?P<q>['\"]?)(?P<tag>\w+)(?P=q)(?P<rest>[^\n]*)\n(?P<body>.*?)^\s*(?P=tag)[ \t]*$", re.S | re.M)
JUNK = {"__pycache__", "node_modules", ".pytest_cache"}
LEAD = {"do", "then", "else", "{", "sudo", "!"}
DELETE = {"rm", "rmdir", "del", "erase", "rd", "ri", "remove-item"}
MOVE = {"mv", "move-item", "rename-item"}
WRITE = {"set-content", "out-file", "copy-item"}


class Doubt(Exception):
    pass


def split(cmd):
    # [cheesecake] segments of words; quotes removed, separators inside them kept
    segments, words, word, quote, i = [], [], None, None, 0
    while i < len(cmd):
        ch = cmd[i]
        if quote:
            if ch == quote:
                quote = None
            else:
                # [cheesecake] $ in single quotes is a plain letter: mark it so nothing expands it
                word += "\0" if ch == "$" and quote == "'" else ch
            i += 1
            continue
        if ch in "'\"":
            quote, word = ch, word or ""
        elif ch == "\\" and not re.match(r"[\w.\-]", cmd[i + 1:i + 2]):
            raise Doubt
        elif ch == "#" and word is None:
            while i < len(cmd) and cmd[i] != "\n":
                i += 1
            continue
        elif ch in ";|&\n" and not (ch == "&" and ((word or "").endswith(">") or cmd[i + 1:i + 2] == ">")):
            if word is not None:
                words.append(word)
            segments.append(words)
            words, word = [], None
            i += 2 if cmd[i:i + 2] in ("&&", "||") else 1
            continue
        elif ch in " \t\r":
            if word is not None:
                words.append(word)
            word = None
        else:
            word = (word or "") + ch
        i += 1
    if quote:
        raise Doubt
    if word is not None:
        words.append(word)
    return [s for s in segments + [words] if s]


def absolute(path, cwd):
    path = path.replace("\\", "/")
    # [cheesecake] Git Bash paths need translating on Windows; on Linux /tmp and /c are plain folders
    windows = os.name == "nt"
    drive = windows and re.match(r"^/([a-zA-Z])(/|$)", path)
    if drive:
        path = f"{drive[1]}:/{path[3:]}"
    elif windows and path == "/tmp" or windows and path.startswith("/tmp/"):
        path = tempfile.gettempdir() + path[4:]
    elif path.startswith("~"):
        path = os.path.expanduser(path)
    rooted = windows and path.startswith("/")
    if not os.path.isabs(path) or rooted:
        if not cwd or rooted:
            raise Doubt
        path = os.path.join(absolute(cwd, None), path)
    return os.path.normpath(path).replace("\\", "/")


def harmless(path, recursive, areas, work_ext):
    temp = os.path.realpath(tempfile.gettempdir()).replace("\\", "/").lower() + "/"
    real = os.path.realpath(path).replace("\\", "/")
    if real.lower().startswith(temp):
        return True
    if JUNK & set(real.split("/")) and "*" not in real:
        return True
    if not areas.search(path) and not areas.search(real):
        # [cheesecake] a parent folder of the areas is not outside them
        return not recursive and not os.path.isdir(real) and "*" not in real
    ext = os.path.splitext(path)[1]
    return (not recursive and not os.path.isdir(real) and re.fullmatch(r"\.[A-Za-z0-9]+", ext) is not None
            and re.search(work_ext, ext, re.I) is None)


def all_harmless(cmd, cwd, destructive, areas, work_ext):
    try:
        return _all_harmless(cmd, cwd, destructive, areas, work_ext)
    except (Doubt, OSError, ValueError, IndexError):
        return False


def _all_harmless(cmd, cwd, destructive, areas, work_ext):
    while True:
        doc = HEREDOC.search(cmd)
        if not doc:
            break
        after = cmd[doc.end():]
        first = re.split(r"[;&|]", doc["line"])[-1]
        target = re.search(r">\s*(\S+)", first + doc["rest"])
        name = os.path.basename(target[1].strip("'\"")) if target else ""
        # [cheesecake] text only written to a file is no command, unless the file is used again
        is_text = (first.split()[:1] in (["cat"], ["tee"]) and name and "$" not in name and name not in after
                   and "|" not in doc["rest"] and (doc["q"] or not re.search(r"\$\(|`", doc["body"])))
        if not is_text and destructive.search("\n" + doc["body"]):
            return False
        cmd = cmd[:doc.start()] + doc["line"] + " " + doc["rest"] + after
    known = {"HOME": os.path.expanduser("~")}
    lost = set(re.findall(r"\b(?:for|read|foreach)\s+(?:-\w+\s+)*\(?\$?(\w+)", cmd))

    def fill(word):
        def one(m):
            key = m[1] or m[2]
            if known.get(key) is None or key in lost:
                raise Doubt
            return known[key]
        word = re.sub(r"\$(?:\{(\w+)\}|(\w+))", one, word)
        if re.search(r"[$`%]", word):
            raise Doubt
        return word

    for words in split(cmd):
        while words and words[0] in LEAD:
            words = words[1:]
        if len(words) > 2 and words[1] == "=" and words[0].startswith("$"):
            words = [f"{words[0][1:]}={words[2]}"] + words[3:]
        if words and words[0] in ("export", "local"):
            words = words[1:]
        while words and re.match(r"^\w+=", words[0]):
            key, value = words[0].split("=", 1)
            try:
                value = fill(value)
            except Doubt:
                value = None
            if value is None or known.get(key, value) != value:
                lost.add(key)
            known[key] = value
            words = words[1:]
        if not words:
            continue
        name = os.path.splitext(words[0])[0].lower()
        # [cheesecake] any other way of changing folder (subshell, popd) is a doubt
        if name in ("cd", "pushd", "set-location"):
            cwd = absolute(fill(words[1]), cwd)
            if len(words) != 2 or not os.path.isdir(cwd):
                raise Doubt
            continue
        if re.search(r"(^|[(\s])(cd|popd|pushd|eval|source)\b", " ".join(words)) and name not in ("echo", "grep"):
            raise Doubt
        if not destructive.search(" " + " ".join(words)):
            continue
        if name not in DELETE | MOVE | WRITE | {"cp"}:
            return False
        targets, skip, recursive = [], False, name in ("rmdir", "rd")
        for word in words[1:]:
            if skip:
                skip = False
            elif re.match(r"^(\d*|&)>>?(&\d)?$", word):
                skip = "&" not in word[1:]
            elif re.match(r"^(\d*|&)>", word):
                pass
            elif word.startswith("-"):
                recursive |= bool(re.match(r"^-(\w*r|-recursive)", word, re.I))
            else:
                targets.append(absolute(fill(word), cwd))
        if name == "cp":
            targets = targets[-1:]
        if not targets or any(re.search(r"[{}()\0]", t) for t in targets):
            return False
        if not all(harmless(t, recursive, areas, work_ext) for t in targets):
            return False
    return True
