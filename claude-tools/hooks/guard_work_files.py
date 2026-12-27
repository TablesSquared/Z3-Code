# [cheesecake] PreToolUse guard: block (until Q approves) deleting, moving or overwriting work files in SchoolStuff/SideStuff
# [cheesecake] from /lauran-tanning-it 2026-12-22 (Q kept restating "dont touch the original")
import json, re, sys, os
try:
    from shell_targets import all_harmless
except Exception:
    # [cheesecake] without the parser nothing counts as harmless, so the guard stays strict
    def all_harmless(*_):
        return False

WORK_EXT = r"\.(docx?|pptx?|pdf|xlsx?|png|jpe?g|gif|webp|svg|mp4|mov)\b"
# [cheesecake] Linux paths are case-sensitive: ~/.claude/projects is not a work folder
AREAS = re.compile(r"(SchoolStuff|SideStuff)", re.I if os.name == "nt" else 0)
DESTRUCTIVE = re.compile(r"(?<!\bwslc)(?<!\bdocker)(^|[\s;&|(])(rm|rmdir|del|erase|rd(?!\s*[(=])|mv|Remove-Item|Move-Item|ri|Rename-Item|Set-Content|Out-File|shutil\.(rmtree|move)|os\.(remove|unlink|rename))\b|Copy-Item\b.*-Force|\bcp\s+-\w*f", re.I)
APPROVED = "# Q-approved"
RECURSIVE = re.compile(r"(\brm\s+-\w*r|Remove-Item\b.*-Recurse|\brd\s+/s|shutil\.rmtree)", re.I)


def block(reason):
    # [cheesecake] deny, not ask: "ask" can be auto-approved in bypassPermissions mode
    print(json.dumps({"hookSpecificOutput": {
        "hookEventName": "PreToolUse",
        "permissionDecision": "deny",
        "permissionDecisionReason": reason + f" Ask Q in chat first. Only after Q approves this exact action, rerun it with the comment `{APPROVED}` appended."}}))
    sys.exit(0)


def check(tool, inp, cwd=""):
    if tool in ("Bash", "PowerShell"):
        cmd = inp.get("command", "")
        if APPROVED in cmd:
            return None
        if DESTRUCTIVE.search(cmd) and (AREAS.search(cmd) or AREAS.search(cwd)):
            # [cheesecake] the parser can only lift a block, never add one
            if (re.search(WORK_EXT, cmd, re.I) or RECURSIVE.search(cmd)) \
                    and not all_harmless(cmd, cwd, DESTRUCTIVE, AREAS, WORK_EXT):
                return "Deletes or moves Q's work files (docx/pdf/pptx/xlsx/images) in SchoolStuff/SideStuff. Only context files may change unless Q approved this exact action. Your own test output (screenshots, builds, temp files)? Leave it, list it for Q, and write it to the session scratchpad next time."
    elif tool == "Write":
        p = inp.get("file_path", "")
        if AREAS.search(p) and re.search(WORK_EXT + "$", p, re.I) and os.path.exists(p):
            return f"Overwrites an existing work file: {p}. Make a copy (e.g. '<name> - Draft') instead unless Q asked to overwrite."
    return None


if __name__ == "__main__":
    if "--test" in sys.argv:
        # [cheesecake] self-check on real past cases
        bad = [("Bash", {"command": 'rm "SchoolStuff/MOD310 Wafer Fabrication/Labs/img/fig1.png"'}),
               ("PowerShell", {"command": 'Remove-Item -Recurse "SchoolStuff/MOD303 TechnoProject/Project/Old"'}),
               ("Bash", {"command": 'mv "SideStuff/X/report.docx" "SideStuff/X/_Archive/"'}),
               ("PowerShell", {"command": 'Copy-Item -Force new.docx "SchoolStuff\\MOD346\\Project\\Report.docx"'})]
        ok = [("Bash", {"command": 'rm "SchoolStuff/MOD303 TechnoProject/Project/_Claude/notes.md"'}),
              ("Bash", {"command": "ls SchoolStuff/*.pdf"}),
              ("Bash", {"command": "rm /tmp/x.png"}),
              ("Bash", {"command": 'rm "SchoolStuff/a/b.pdf" # Q-approved'})]
        assert all(check(t, i) for t, i in bad), [i for t, i in bad if not check(t, i)]
        assert not any(check(t, i) for t, i in ok), [i for t, i in ok if check(t, i)]
        # [cheesecake] false alarms logged 2026-12-24, then the same shapes aimed at work files; cwd is a code repo
        import tempfile
        T = tempfile.gettempdir().replace("\\", "/")
        V = "<VAULT>"
        repo = V + "/SideStuff/t3code-mata"
        fine = [f'rm -f "{T}/"don.png "{T}/"don-grid.png', f"S={T}/s; rm -rf $S/band/d; mkdir -p $S/band/d",
                f"S={T}/s\nrm -rf $S/edge-b; cp -r $S/edge $S/edge-b 2>/dev/null; ls t-*.png", "rm -rf __pycache__",
                "rm src/taiko/picture.ts; ls a.png", f"cd {V}\nrm -r SideStuff/T3-Zenith/tests/__pycache__",
                f"S={T}/s; mv $S/a/progress.json $S/progress.old.json; ls s-rpl*.png",
                f"S={T}/s; rm SideStuff/x/festival.ts; ls $S/eleph/elephant.png",
                "cat > notes.py <<'E'\nshutil.rmtree(folder)\nE\nls",
                # [cheesecake] logged 2026-12-26: a helper named rd, containers
                "python - <<'E'\ndef rd(p): return open(p).read()\nrd=lambda n: n\nrd('a.png')\nE", "wslc rm -f desk-test; ls a.png"]
        real = ["rm -rf $S/x", "rm -rf assets", "rm a.png", f"S={T}/s; rm $S/a.png b.png", "for f in *.png; do rm $f; done",
                f"S={T}; rm -rf $S/../../../Desktop/files/SecondBallSaac/SideStuff", f"rm -rf {V}",
                "python - <<'E'\nos.remove('a.png')\nE", "cat > a.sh <<'E'\nrm a.png\nE\nsh a.sh", "rm $(ls *.png)",
                "find . -name '*.png' | xargs rm", f"cd {T}/none; rm a.png", f"mv {T}/a.png img/",
                f"S={T}; S=.; rm -r $S/img", f"cd {V}; rm -rf SchoolStuff/MOD310", "ls | rm -rf *", "git rm a.png",
                "rm 'a.ts' \"b.png\"", "rm -r __pycache__ img", "cp -rf x.png y.png", f"(cd {T}); rm a.png",
                f"(cd {T} && rm b.ts); rm a.png", "rm -rf '$S/x'", f"rm -rf {T}/s && rm -rf .", "rm a.ts # it's\nrm b.png",
                "rd /s /q img", "wslc rm -f x; rm a.png", "docker rm x && rm -r img"]
        wrong = [c for c in fine if check("Bash", {"command": c}, repo)]
        wrong += [c for c in real if not check("Bash", {"command": c}, repo)]
        assert not wrong, wrong
        print("guard self-check ok")
        sys.exit(0)
    try:
        data = json.load(sys.stdin)
    except ValueError:
        sys.exit(0)
    reason = check(data.get("tool_name", ""), data.get("tool_input") or {}, data.get("cwd", ""))
    if reason:
        block(reason)
