# Setup

Needs Windows, T3 Code 0.1.17, Git and Node.js 26. Checked with Node 26.13.0.

## 1. Theme

1. Close T3 Code.
2. Copy both files from `theme/` to `%USERPROFILE%\.t3\userdata\themes\`.
3. Open T3 Code and choose **Settings → Appearance → Cloudbreaker Evening**.

## 2. The build

```powershell
.\t3-build\build.ps1
```

It downloads the base version, applies `zenith.patch`, installs packages without running their install scripts, and builds. The result is `t3code-zenith\apps\web\dist`, beside this folder. Then, in T3 Code:

1. Press **Alt** to show the menu.
2. Choose **View → Use Custom Frontend…** and pick that `dist` folder.
3. Choose **Trust and Use**.

To go back to normal T3 Code, use the same menu. Threads and settings stay the same either way. After a T3 Code update, check that the build still works; it is made for 0.1.17.

## 3. Mission Control in the calendar

1. Copy `mission-control-bridge/mc/*.py` into Mission Control's `mc/` folder.
2. In `mc/hub.py`, add `("t3", lambda: bridge.sync(self))` to the list in `periodic()`.
3. In `config.json`, set `"t3_bridge"` to the full path of `%USERPROFILE%\.t3\scratch`.
4. Start the hub. Its jobs and the deadlines show in T3 within a minute.

The hub writes `mission-control.json`. A job changed in T3 goes to `mission-control.edits.json`; the hub checks it, applies it and removes the file. While the hub is off, the calendar shows the last schedule and says so.

## 4. Captains

1. Put the files from `captains/` in the vault, in `ClaudeSetup/captains/`.
2. Start one thread per captain and tell it to read `Captain Rules.md` and its own file first.
3. Pin the threads.

## 5. Claude tools

- Skills: copy a folder from `claude-tools/skills/` to `%USERPROFILE%\.claude\skills\`.
- Hooks: register both files from `claude-tools/hooks/` as `PreToolUse` hooks in Claude Code's `settings.json`. `guard_git_push.py` stops Claude context files from reaching GitHub; change `OWNER` to your own account. `guard_work_files.py` stops work files from being deleted.

`<VAULT>` and `<HOME>` in the files stand for your vault folder and your user folder.
