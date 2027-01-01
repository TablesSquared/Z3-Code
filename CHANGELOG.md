# Changelog

Versions of Z3 Code. Each one is built on the T3 Code version named with it.

## Unreleased

- **Security, medium items:**
  - **Approvals:** programs that start others (cmd, PowerShell, Python, node, shortcuts, tools) never get "Allow for all", and the helpers ignore them on the list. Agents can't open `.lnk` shortcuts, and a batch file's words may not hold `& | < > ^ % ! " ( )`. A yes already covers the exact words shown.
  - **Agent tools per project:** the environments, the simulation, SSH hosts and linked devices have an "In every project" picker beside their switch, like the repo map and Studio.
  - **Remote commands ask:** every `ssh_run`, `ssh_write` and `device_run` waits for your yes in Zenith, with the command shown.
  - **SSH host keys:** Zenith no longer trusts a new host's key by itself. Test shows the key's fingerprint and a "Trust this key" button; trusting scans again and stops if the key changed.
  - **Mod frames:** mod frames carry the name `z3-mod`, and the desktop shell cancels any page change in them (WebView2 `FrameNavigationStarting`), so a mod can't carry chat text off to a site.
  - **Pinned:** torch 2.16.0, gymnasium 1.4.0, stable-baselines3 2.9.2, tensorboard 2.22.0, trimesh 5.2.6, pycollada 0.10.0; both container images by digest; the build checks that the T3 tag still points at `54edf6af`; `update.mjs` installs with `--frozen-lockfile`; the desktop and native builds use `cargo build --locked`.
  - **Studio's weekly batch** starts in Supervised mode unless you choose otherwise.
- **Security, second pass (from the re-check):**
  - **Take over threads** run in Supervised mode in a folder of their own, "Zenith Take over" beside Scratch, never a real repo. A shell command or file edit asks you in the thread; only the Take over tools act unasked (the folder's `.claude/settings.json` allows `mcp__takeover`, put back at each start). The "Runs go to" picker is gone.
  - **Signed approvals:** Zenith makes a signing key at each start and keeps it only in memory. Answers, the always-allowed list and the device list in Scratch are signed with it; Zenith's helpers get the public half and take nothing unsigned. A yes is signed for the question exactly as you saw it, so a question an agent changed runs nothing. The always-allowed list now lives in the app and starts empty once; helpers from before a restart ask for a new chat.
  - **Take over keys and clicks:** a click on a button's text is judged as the button. Delete, Backspace, paste, undo and single letters count as typing only in a text box that takes typing; on a list or a web page they ask.
  - **Training reports:** the chat Zenith starts when a run ends now runs in Supervised mode in its own "Zenith Training reports" folder beside Scratch, not your first project. Only the read-only run status skips the question. The run's name and goal go in as one clipped, quoted line each, marked as labels and not instructions.
- **Security (from the 1 Jan check):**
  - **Take over:** before a click on any button, link or menu item (other than back, cancel, close and the like), a box such as "I agree", or any key but typing and moving, the small window asks about that exact step, in words the helper writes itself, and Go covers that step only. Go counts only for a real click of your own mouse, never one a program sends; the agent's clicks can't land on Zenith's own windows, it can't act while a question is open or after the run ends, keys go only to the window you were in, typing needs a text box in focus, and a run binds to its thread once. The agent tools' key is kept outside Scratch, apart from the page's.
  - **Commands:** the hidden terminal refuses any line with characters a shell could run, and run, SSH host and device ids are checked when read, so a changed id in a state file can't run a command on Stop, Test, Forget or Unlink.
  - **Scratch:** Take over runs and training reports start in the first project that is not Scratch. The SSH key, its known hosts and the link hub's device keys moved to `%LOCALAPPDATA%\z3-ssh` and `z3-links` (moved once from Scratch). Helper scripts are compared file by file at every app start, so an edited one is put back.
  - **Training:** each `train_start` asks you first, with the script's path, its SHA-256 and its first lines, every time; the run uses the copy you allowed.
- **Design pass (design standard):** Take over's bar and small window scale with the display (they were drawn at 100 % only), slide 8 px up into place in 220 ms, use radius 16 and 16 px inner spacing, and give Open, Stop, Go and No 28 px targets; the bar has a hint in its text box. The desktop cursor is drawn smoothly with its own transparency and a soft shadow, glides in 280 ms, and jumps instead when Windows animations are off. The default colour is system blue. On the web, the cursor's label is 11 px; the Agents carry takes 400 ms on the panel curve, without the tilt, with one cursor for up to five cards, and measures cards only when they move; Studio marks new items with a ring that only fades, at most five. Robotics run cards and tags match the Agents cards, the Training tab has a short line and an example ask, and finished runs are read once instead of every 4 s. Take over's code loads only when it is switched on.
- **Zenith Robotics (was Robot simulation):** a page of its own (`Alt+R`, in the Pages menu under Make) with three tabs. **Simulation** holds the MuJoCo and Gazebo live views, which left the Environments page. **Training** shows each training run with its curve, latest numbers, log and Stop. An agent starts a run with `train_start` from a Python script that logs through `z3train` (`log(step, reward=...)`, or `sb3_callback()` for Stable-Baselines3) and saves its policy to `final_path()`; `train_setup` installs torch (CUDA on NVIDIA), gymnasium, stable-baselines3 and TensorBoard after your yes. When a run ends, Zenith starts a thread that asks an agent to judge the final policy (replaying it in MuJoCo when the simulation tools are on), debug what went wrong and rank improvements for the next run; it writes `report.md` in the run folder. Switch that off on the Training tab. **Tools** lists what is in Zenith and what is worth adding next. Training runs use the MuJoCo Python on this computer; Gazebo runs still go through the agent's `bash` tool.
- **Studio:** when an agent's new work lands (an idea, a reel, a remix slide, a clip), the same Zenith cursor glides to each new item and outlines it, up to eight at a time. Opening a tab or running your own command does not set it off, and it stays still with reduced motion.
- **Take over (Windows, off until switched on in Mods):** press `Ctrl+Alt+Space` in any window and a small bar opens. Say what to do, such as "fill this form with my details" or "summarise this paper", and press Enter; Tab makes it read only. An agent works in that window while a coloured cursor marked Zenith glides to each field or button it uses, and a small window at the bottom right shows what it does, with Open (its thread in Zenith) and Stop. It reads the window's own parts through Windows accessibility before it takes pictures, and fills a whole form in one step. It asks in that small window before anything named like submit, send, pay, buy, order, delete, post, sign or book, and before Enter in a text box. Esc or the shortcut stops it, and your own mouse or keys make it wait. Each run is a thread in the Scratch project (or one you pick), so you can open it later. The shortcut, the colour and the project are under Options.
- **Agents page:** when a task finishes, a small cursor in the Take over colour picks its card up and carries it into Done. It stays still with Small animations off or reduced motion.
- **Less compute:** the repository map reuses every file whose size and time are unchanged, so a rebuild after a commit takes about 0.4 s instead of 1.2 s on a 12,500-file repo, with the same result. The Agents button reads the quiet thread list, so streaming replies no longer rebuild its board. The captain and space dialogs load after start-up (main bundle 1.83 MB to 1.72 MB). A thread left open under Settings or Usage for two minutes is let go and opens again when you come back.
- **Full-page graphs you can zoom:** the device map, the repository diagram and a new map view of the Agents page fill the page. Drag or scroll to move, `Ctrl` and the wheel (or a pinch) to zoom at the pointer, double-click to zoom in (`Shift` to zoom out), `+`, `-`, `0` to fit and `1` for actual size. The zoom bar shows the scale and has a full screen button (`Esc` leaves). Choosing a device, file or agent zooms to it.
- **Agents map:** one lane per column, with captains on the left and a line to each agent of their crew. **Columns** keeps the list view.
- **Repository:** folders regrouped: `t3-build/` is now `build/`; `desktop-rust/` and `native/` are under `apps/`; `doom/` and `stems/` under `engines/`; `ascii-profile/` under `tools/`; `theme/` and the screenshots under `assets/`. Paths in the scripts and the Rust app follow. The detailed docs are no longer in this repository.

## v1.6.0, 2027-01-01 (T3 Code 0.1.18)

- **Agents page, four columns:** Needs you, Working, Testing and Done. A working agent moves to Testing while its newest step runs tests (vitest, pytest, `cargo test` and the like).
- **Mascots at work:** each card shows its model's mascot from Context Storm, without the costumes: Claude, the ChatGPT cloud, the Gemini drop, and a new blue whale maid for OpenCode. Coding types at a laptop, designing swings a hammer, testing takes notes, building turns a wrench, reading and searching thinks. They move only while the agent runs and the card is on screen, and stop with Small animations off, reduced motion or a hidden window.
- **Task tags:** building, coding, designing and ideating, read from the agent's own commands, files and tools.
- **Progress:** a bar from the agent's own to-do list, with a finish time once one step is done (the time so far per step, times the steps left). No tokens. An agent with no to-do list gets a moving bar and no estimate.
- **Pause and terminate:** the live view has one toolbar: Pause stops the current turn and keeps the card in Working as paused; Resume opens the thread to carry on. Terminate asks first, then stops the turn and ends the session; the thread and its changes stay. Follow and Open thread sit beside them.
- **Motion:** cards pop in (the first five, 30 ms apart), counts bump when they change, the live view slides in, and the filter menu grows from its button.
- **OpenCode:** T3 Code 0.1.18 already runs OpenCode as a provider and counts its tokens on the Usage page once it is added under Settings, Providers. The Sources tab still covers Claude and Codex only.

## v1.5.0, 2027-01-01 (T3 Code 0.1.18)

- **Agents page:** a new page (`Alt+B`, in the Pages menu under Work) shows every agent in three columns: Needs you, Working and Done. Each card has the title, project, provider, what the agent does now, its step bar when it keeps a to-do list, and how long it has run. Tags say starting, waiting, offline, failed or limited until a time. Search and one filter menu for project and captain. `J` and `K` move through Needs you and `Enter` opens the thread. It adds no prompt, tool or model call: it reads what T3 already has.
- **Live view:** click a card to watch that one agent beside the board: its latest edit as a real diff with the changed files as tabs, the command it runs with the last 200 lines of output, a live slide preview when it edits a `.pptx` and OfficeCLI is installed, and T3's own buttons when it waits for you. **Follow** scrolls with new work. Stop sits in a menu. Edits arrive one finished edit at a time; nothing is faked.
- **Needs-you badge:** the Agents button and the window title show how many agents need you. System notices are off until you switch them on with the bell.
- **Device map:** the Devices page opens on a map with this computer in the centre and an arrow to each device it controls. Dashed means offline, and the status is always written. One **Add device** button covers all link types. Click a device for its details; the list stays under **List**.
- **Agents outside Zenith:** off by default (Agents filter menu). Shows the Claude Code hook settings to add yourself; Zenith never writes Claude settings. The hook keeps only the event, time, project folder and tool name, under 64 KB.
- **Repository map:** the map is rebuilt when the checked-out commit changes, not on a timer. Two switches on the Map tab, both off: keep `.zenith/repo-map.md` fresh, and add one line to `AGENTS.md` or `CLAUDE.md` that points agents to it. The line is shown before you switch it on.
- **Agent tools per project:** the map and Studio tools can be limited to the projects you pick. Every project stays the default, so nothing changes on update.
- **Quiet errors:** background jobs that fail without a word are listed under Settings, Diagnostics (the last 200, until reload). Only the job and the error type are kept, never messages, file text or keys.
- **Under the hood:** Studio, GitHub, Devices and Agents share one page frame and one set of parts; the space keys go through Zenith's one key listener; the pictures and `doom.wasm` are plain files in `t3-build/files/` and `zenith-files.patch` is gone.

Fixes found by running device links, SSH, Studio and the repository map on Windows:

- **Agents switch:** switching agents off for a linked device or an SSH host now also stops sessions that are already running.
- **Device links:** the hub uses port 27291 (or 17291, 22291, 47291), because WSL's mirrored network can block higher ports on Windows, and says why when it cannot start. It recovers after a restart, and two copies of the script on one device no longer cut each other off. Windows devices return UTF-8 text and the real exit code, a command that takes too long ends with everything it started, and `service` works without administrator rights.
- **SSH:** files on Windows hosts are read and written byte for byte. A file over 200 KB or that isn't UTF-8 is refused instead of coming back damaged. Only Zenith's own key is offered, and no agent or port is forwarded.
- **Studio:** a dropped or reopened video can't be approved, and a package that changed after approval is not handed off or uploaded again. A program that takes too long ends with everything it started. Quoted paths, a `config.json` with a BOM and a PC with only the `py` launcher work.
- **Repository diagram:** the Map tab draws the open folder as boxes, with an arrow to whatever each one imports. Click a folder to go inside or a file for its details. The earlier view is under **Cards**.
- **Mods page:** the additions are grouped into Pages and tools, Appearance, and Games and music. A mod's settings wait behind **Options**, and adding a mod is one button that opens a small window.
- **Repository map:** repositories inside a project are listed too, by name first, and **Map** on the Repositories tab finds them. A project folder that holds other repositories shows their files, and a folder inside a bigger repository maps by itself instead of staying blank. Agents of the outer project show on the inner repository's map.

## v1.4.0, 2026-12-29 (T3 Code 0.1.18)

- **A calmer sidebar:** the row of page buttons keeps Inbox, Calendar, Tasks and Notes. Environments, Devices, Accounts, Studio and GitHub move into one **Pages** menu at the end of the row (`Alt+M`), grouped as Plan, Work and Make. **Pin to sidebar** puts any page back in the row. While a page from the menu is open, the menu button shows its icon.
- **Shortcuts you can change:** every page shortcut, the Pages menu and the shortcut list now go through one list. Change them under Settings, Keybindings, in the new Zenith group, or straight from the shortcut list. Each row says when T3, a space, the browser or the system also uses the keys. They are saved on this computer.
- **Shortcut list:** `Ctrl+/` (`⌘/` on a Mac), or `?` when you aren't typing, shows Zenith's shortcuts, the space keys and T3's main ones.
- **Command palette:** `Ctrl+K` now opens every Zenith page and the shortcut list too.
- The old shortcuts stay the same: `Alt+I`, `Alt+C`, `Alt+T`, `Alt+N`, `Alt+E`, `Alt+D`, `Alt+A`, `Alt+S`, `Alt+G`, and `Alt+0` to `Alt+9` for spaces.

## v1.3.0, 2026-12-28 (T3 Code 0.1.18)

- **GitHub page:** a new page in the sidebar (`Alt+G`), off until switched on under Settings, Mods. It lists every repository you own and reads a token from `GITHUB_TOKEN` or the GitHub CLI; the token is never saved.
- **Traffic kept past 14 days:** each sync keeps GitHub's daily views, viewers and clones, its top sites and pages, so the history grows. Note the days you sent a CV or portfolio, and the chart marks them and compares the week after with the week before. GitHub gives counts only, never who looked, and the page says so.
- **Repository map:** a local repository as folders and files, with what each file exports and imports and which files import it. **Open in VS Code** opens one file. Agents at work in that repository show on the file they read or edit.
- **A map for agents:** three read-only tools, `repo_map`, `repo_find` and `repo_file`, so an agent reads a few thousand tokens of map before it opens files. **Save map in the repo** writes `.zenith/repo-map.md`.

## v1.2.0, 2026-12-28 (T3 Code 0.1.18)

- **One-prompt reels:** a new Reels tab in Studio. Type one line, like "Make a reel about what an ADE is", and copy the request to any chat with Studio's tools. The agent researches it, saves its notes and sources, and writes the whole script. **Preview the opening** draws the first 6 seconds with no voice; **Make it** adds the voice, captions and picture. Write "what should change here?" on any scene, and the agent redoes just those scenes.
- **Remix:** a new Remix tab. Paste winners from FastMoss, Social1 or a spreadsheet (Studio never scrapes them), tear one down into a picture each second, contact sheets and a transcript, mark its hook, reveal and payoff, then rewrite it for your product. Carousels export as 3:4 or 9:16 slides. A copy check warns when a remix is too close to the original, an AI label stays on until you say you posted with it, and each remix's sales and views sit beside the original's.
- **Better clips:** a Shorts length (15 to 60 seconds), an agent's title and grades for hook, flow and value on each clip, a grid of clips with those grades, captions burned in, framing that follows the face, a split screen with B-roll you may use, and a reminder to add your own commentary when the footage isn't yours. **Import from a link** downloads a video you may use, and only with its licence written down.
- **Optional helpers:** MediaPipe (face framing) and yt-dlp (link import) are not installed by Studio. Without them clips crop to the middle and footage is added by its path. See [Studio](docs/Features.md#studio).
- **Fix:** a missing program, such as yt-dlp, no longer keeps Studio's helper running for 30 minutes.
- Agents now get fourteen Studio tools. None of them approves, connects, cuts, exports or posts.

## v1.1.1, 2026-12-28 (T3 Code 0.1.18)

- **Any device:** the one-way link is no longer only for a Raspberry Pi. **Link a device** gives setup lines for Linux, macOS and Windows; Linux devices share their desktop, and every device gives agents its shell (PowerShell on Windows). Agents' tools are now `device_list`, `device_screenshot`, `device_act` and `device_run`, and the script on the device is `z3-link.mjs`.
- **SSH to any system:** SSH hosts can be Linux, macOS or Windows. Zenith finds the host's shell (sh, cmd or PowerShell) when it tests the connection, and reads and writes files the way that shell needs. The key setup line comes for Linux and macOS, Windows, and Windows administrators. User names with spaces, `DOMAIN\name` or `name@domain` work.

## v1.1.0, 2026-12-28 (T3 Code 0.1.18)

- **Other devices in Environments:** a plus beside the environments adds a linked computer as a view next to the sandboxes, with its state, the agents switch, its chats and its screen. The Devices page stays as the overview.
- **Raspberry Pi link:** make a link in Zenith that works once and for ten minutes; the Pi uses it to dial this computer and gets its own key. Zenith shows the Pi's desktop, and agents can see, click, type and run commands on it once you switch them on. Nothing on the Pi listens on the network, and **Unlink** stops its key at once.
- **SSH link:** add any SSH host from the same plus menu. Zenith signs in with a key it makes for itself, keeps no password, and pins the host's key on first use. Agents can run commands and read and write files there once you switch them on.
- **Faster:** linked Pis and SSH hosts share one reader for the whole window instead of one per view, read less while the window is hidden, and draw again only when something changed. A Pi's desktop streams only while its view is on screen, and the plus menu's dialogs load only when one opens.

## v1.0.0, 2026-12-28 (T3 Code 0.1.18)

The first numbered version: everything so far, in one build.

- **Studio:** plan, make and post short videos with agents, with a local voice, exact captions, clips from long footage and a weekly batch.
- **Devices:** every linked computer on one page, agents per computer, and screens over Tailscale.
- **Linux:** `t3-build/build.sh`, and Linux versions of the music player, trackpad and stem mixer.
- **Earlier work:** environments, robot simulation, the mods platform, undo, the account switcher, captains, calendar, usage, wallpapers, the music player, the sidekick and the games.
- **Fixes:** Devices loads off Windows and shows this computer's name; the drum game and Devices pass T3's compiler check; the calendar has no -0 shift in UTC.
- **Repository:** pictures and programs moved to `t3-build/zenith-files.patch`; the wallpaper guide moved to `docs/Wallpaper.md`; old copies in `T3-wallpaper-engine/` removed, since `zenith.patch` holds that code.
