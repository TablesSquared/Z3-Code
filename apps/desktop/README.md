# Z3 Code: the desktop app in Rust (experimental)

A Rust program that takes the place of Electron. It shows the same Zenith interface in WebView2, the browser engine that is part of Windows 11, so every page, wallpaper, game and glass style is the same code. T3's own Node.js server still does the work behind it.

Only the desktop shell is Rust. The interface is about 456,000 lines of TypeScript and is not rewritten. `../native` is a separate, much smaller experiment that draws its own interface with GPUI.

## Requirements

- Windows 11 with WebView2 (built in)
- Rust (version in `rust-toolchain.toml`) and Node.js, both on `PATH`
- the T3 Code checkout in `../../../t3code-mata` with its packages installed and the web interface built (`apps/web/dist`)

## Build and start

```powershell
.\build.ps1
```

It bundles the server, builds the app and prints where `z3-code.exe` is. Close the app first, and run it again after changing server code. Without the bundle the app runs the server from source: it works, but starts in about 10 s instead of 3 s.

| Option | Meaning | Default |
|---|---|---|
| `--home <folder>` | data folder: threads, settings, wallpapers | `%LOCALAPPDATA%\t3-zenith\home` |
| `--web <folder>` | built interface | `t3code-mata/apps/web/dist` |
| `--server <file>` | server entry | the bundle, else the source |
| `--t3-home <folder>` | T3 Code's data folder, for sharing and import | `%USERPROFILE%\.t3` |
| `--t3-profile <folder>` | T3 Code's window data, to see whether it is open | the installed app's |

The app has its own data folder, so threads and settings of the Electron app are not there at first. Share them or copy them:

**Sharing:** Settings > Environments > Share with T3 Code. Both apps then use T3 Code's own threads, projects and settings, through one server: the one of T3 Code when it is open, else one that this app starts from T3 Code's installed server, so the versions always match. Both can be open together. Opening or closing T3 Code hands the server over, which stops an agent that is working at that moment. Threads made only here come back when the switch is off.

**Import:** Settings > Environments > Import from T3 Code copies projects, threads and settings, then restarts the app. It is a one-time copy, not a sync, and it replaces what the Rust app had; the old data stays in `userdata-before-import-<time>` in the data folder. The source is only read. Scheduled tasks arrive switched off, so they do not run twice. Not copied: theme, wallpaper and player look, unsent drafts, speech models, and sign-ins to other devices. After a copy, continue a thread in one of the two apps only.

Do not point `--home` at the Electron app's folder, use the switch: two servers cannot share it, and a newer server may upgrade the database so the older app can no longer read it. `/doom` looks for `DOOM1.WAD` in `scratch/doom` inside the data folder.

## Compared with the Electron app

Works: local server with restart after a crash, server on or off, network access, SSH machines, sign-in storage (encrypted by Windows), file and folder pickers, native menus, opening files in editors, dropping files, zoom, theme, full screen, window position, thread pop-outs, SnapShots (Shift+Shift or a chord), playing `/chunithm` on the touchpad, with Windows' own gestures held back during a song (in T3 Code they must be switched off by hand), the browser panel (through T3's server browser, as in the web version), one window per data folder.

Not there:

- Electron's own browser engine for the browser panel; the server's browser is used, which streams the page as pictures
- WSL backends and Tailscale
- updates from inside the app, and installing the `t3` command
- `t3://` links and starting the app from another program
- choosing another interface build
- the flash and flying picture of a SnapShot, and the window's text beside the picture

A window that is minimized or fully covered by others draws nothing, so wallpapers and games cost nothing there.

Named Z3 Code, with a koi as its icon, so it is not mistaken for T3 Code. The data folder keeps its old name. Some messages inside the shared interface still say T3 Code.

## Files

| File | Job |
|---|---|
| `main.rs` | window, messages between page and app |
| `frame.rs`, `frame.js` | no title bar: the window buttons sit in the page's top bar; snapping, resizing and the first koi on screen |
| `splash.js` | loading screen, until the threads are there |
| `bridge.js` | `window.desktopBridge`, the interface T3's web code expects |
| `calls.rs`, `store.rs` | pickers, menus, editors; settings and encrypted sign-ins |
| `server.rs`, `helper.rs` | start and watch the T3 server; SSH and sign-in through T3's own TypeScript |
| `share.rs` | sharing with T3 Code: whose server runs, and handing it over |
| `assets.rs` | serves the interface, with this app's own icons |
| `popouts.rs` | thread windows |
| `capture.rs`, `picture.rs`, `keys.rs` | SnapShots |
| `touchpad.rs` | fingers on a precision touchpad, holding the pointer still and holding back the system's gestures during a song |
| `system.rs` | wake-up notice, single window, covered windows, file drag-out |

Tests: `cargo test`. Licences: [LICENSES.md](LICENSES.md).
