# Setup

Needs Windows or Linux, T3 Code 0.1.18, Git and Node.js 24 or newer. Checked with Node 26.13.0 on Windows and 24.23.0 on Ubuntu 26.04.

On Linux, use the official T3 Code app for Linux and give it the Z3 build as below. The [Rust desktop app](../desktop-rust) is a Windows program and does not run there. What each part needs on Linux is in [On Linux](#on-linux).

## 1. Theme

1. Close T3 Code.
2. Copy both files from `theme/` to `%USERPROFILE%\.t3\userdata\themes\` (Linux: `~/.t3/userdata/themes/`).
3. Open T3 Code and choose **Settings → Appearance → Cloudbreaker Evening**.

## 2. The build

```powershell
.\t3-build\build.ps1
```

On Linux:

```bash
bash t3-build/build.sh
```

It downloads the base version, applies `zenith.patch` and `zenith-files.patch`, installs packages without running their install scripts, and builds. The result is `t3code-zenith\apps\web\dist`, beside this folder. Then, in T3 Code:

1. Press **Alt** to show the menu.
2. Choose **View → Use Custom Frontend…** and pick that `dist` folder.
3. Choose **Trust and Use**.

To go back to normal T3 Code, use the same menu. Threads and settings stay the same either way. This build is made for T3 Code 0.1.18.

### On Linux

| Part | Needs |
|---|---|
| Linux desktop for agents, Gazebo | Podman (`sudo apt install podman`), or Docker with your account in the `docker` group. That group is as powerful as root; Podman needs no such right. |
| MuJoCo | Python 3.10 to 3.14 with venv (`sudo apt install python3-venv`) |
| MuJoCo pictures for agents while no view is open | Chrome, Chromium, Edge or Brave |
| Google calendar | Python 3 |
| Music player | Spotify's app for Linux; `sudo apt install pulseaudio-utils` for the sound bars and the dancing |
| Stem mixer (experimental) | The same package, and [`stems/install.sh`](../stems/README.md#linux-x86_64): it needs Rust and a model you make once |
| `/chunithm` and `/taiko` on the laptop's trackpad (experimental) | Python 3, and once the right to read the touchpad: the game shows the command to copy |
| Claude plugin bars, games with keyboard, mouse or phone, wallpapers, mods, accounts, usage | Nothing more |

Only on Windows: the hidden Windows desktop, the song after this one and playlists in the music player, and the Rust desktop app.

This was tested in Ubuntu 26.04 under WSL, not yet on a PC that starts Ubuntu itself. Not tried on Linux yet: Spotify itself, a real touchpad, T3 Code's desktop app.

### After a T3 Code update

T3 Code updates by itself; Zenith follows when you run its update script.

- **While it updates**, T3 Code closes for about a minute and opens again by itself. Do not open it before that: the update then does not finish.
- **When the versions differ**, Zenith says so once and offers **Use T3's own look**. If Zenith cannot load at all, the start screen shows the same button.

```
node t3-build/update.mjs --check      # does the newest nightly still fit? Changes nothing
node t3-build/update.mjs              # merge, test and build the newest release in ~/.z3/update
node t3-build/update.mjs --install    # put it in place; the old build is kept in ~/.z3
```

If T3 Code changed the same lines as Zenith, the script lists the files and stops. Solve them in `~/.z3/update`, then run it with `--continue`. The Zenith in use is not touched before `--install`.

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
