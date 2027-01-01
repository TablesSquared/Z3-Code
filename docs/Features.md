# Features

What each part of Z3 Code does and how to use it. The [README](../README.md) has the short version; [Setup.md](Setup.md) has the installation.

| Work | Look and sound | Play |
|---|---|---|
| [Environment](#environment) and [Robot simulation](#robot-simulation) | [Wallpaper engine](#wallpaper-engine) | [Drum game](#drum-game-taiko) |
| [Captains](#captains) | [Black hole](#black-hole) | [Floor game](#floor-game-chunithm) |
| [Calendar](#calendar) | [Koi ponds](#koi-ponds-koi-and-koi2) | [Tetris](#tetris), [Context Storm](#context-storm), [Mods](#mods) |
| [Usage](#usage) | [Music player](#music-player) | [Doom](#doom) |
| [Claude plugin bars](#claude-plugin-bars) | [Sidekick](#sidekick) | [Bad Apple](#bad-apple) |
| [Undo](#undo-undo-and-redo) | | |
| [Account switcher](#account-switcher-account) | | |
| [Devices](#devices) | | |
| [One-way link](#one-way-link) | | |
| [SSH hosts](#ssh-hosts) | | |
| [Studio](#studio) | | |
| [Pages and shortcuts](#pages-and-shortcuts) | | |
| [Agents](#agents) | | |

## Pages and shortcuts

The sidebar row keeps the pages you use most: Inbox, Calendar, Tasks and Notes. Every other page waits in the **Pages** menu at the end of the row (`Alt+M`), grouped as Plan, Work and Make. While one of them is open, the menu button shows its icon. **Pin to sidebar** in that menu puts any page back in the row, or takes one out. Pages that are switched off under Settings, Mods are in neither place.

| Shortcut | Does |
|---|---|
| `Ctrl+/` (`⌘/` on a Mac), or `?` when you aren't typing | The list of shortcuts. Click one of Zenith's and press new keys: Escape cancels, Backspace clears it |
| `Ctrl+K` | T3's command palette, which now also opens every Zenith page and the shortcut list |
| `Alt+M` | The Pages menu |
| `Alt+I` | Inbox |
| `Alt+C`, `Alt+T`, `Alt+N` | Calendar, Tasks, Notes |
| `Alt+E`, `Alt+D`, `Alt+A` | Environments, Devices, Accounts |
| `Alt+S`, `Alt+G` | Studio, GitHub (once switched on) |
| `Alt+1` to `Alt+9`, `Alt+0` | Pick a space, or show every project |

A page's shortcut opens it, and pressing it again goes back to the chat. Zenith's shortcuts can also change under Settings, Keybindings, in the Zenith group at the top. They are saved on this computer, not in T3's `keybindings.json`, so T3 itself is never asked about them. When a new shortcut is also used by T3, by a space, by the browser or by the system, the row says so. Zenith's shortcut still comes first in the app, but the system or the browser can take some keys before the app sees them. A shortcut without Ctrl, Alt or ⌘ only works when you aren't typing in a text box.

## Environment

![A Windows program on the hidden desktop, inside the Environment tab](images/environment.webp)

Desktops of their own for your agents, on this computer. Agents open and test apps there, so your own screen, mouse and keyboard stay yours, and you can watch them build. You can click and type in it like on a normal desktop. All threads share it, and every provider can use it through an MCP server.

Open **Environments** from the Pages menu in the sidebar (`Alt+E`), or the tab in the right panel. It shows one full desktop at a time, and you switch at the top. To see several views side by side instead, switch off "Show one full desktop on the Environments page" under Settings, Mods.

The Windows side is the real Windows desktop: your wallpaper, icons, taskbar and Start menu, on a second desktop that only this page shows. If Windows' own desktop does not start there, a simple one with a dock takes its place.


- **What goes on:** each view names the thread that uses it and its last action. Click the name to open the thread.
- **Pop out:** the view becomes a small video above all your apps. Drag it anywhere and keep working. One view at a time.
- **Focus** fills the page with one view. **Pause** holds agents back while you use it yourself.
- **Notice:** when an agent starts to use a desktop, a short silent notice offers to watch. Watching only shows the picture, so it never disturbs the agent. Switch notices off under Settings, Mods.

On a Linux PC there is only the Linux desktop.

**Programs need your approval.** The first time an agent opens a Windows program, Zenith asks: "Don't allow", "Allow once" or "Allow for all". "Allow for all" adds it to the list under Settings, Mods, Environment, where you can also add programs and folders or remove them. This covers the environment's own tools. An agent that has a normal shell on your PC can still start programs there, so it is a gate and not a lock.

| | Linux (default) | Windows |
|---|---|---|
| What it is | A small Debian desktop with a browser, in a container | A hidden desktop of your own Windows |
| Good for | Websites, web apps, Linux programs | Windows programs (`.exe`) |
| Needs | WSL (on a Linux PC: Podman or Docker); the first setup downloads about 1.7 GB | No download; about 280 MB of memory |
| Separate from your files and accounts | Yes | **No** |
| Turns itself off | About 30 seconds after the agents say they are done, else 5 minutes after the last use | The same, or 1 minute after its last window closes |

A thread that uses one says "Using environment", "Using browser" or "Using Windows environment" in color, and the tab gets a dot.

A desktop that you are looking at, or that another thread still uses, stays on. Your files there stay when it turns off; running programs do not.

**Extra environments.** All threads share one Linux desktop. For rare, very heavy work an agent can ask for one of its own and gives the reason. You choose "Don't allow" or "Allow once"; there is no "Allow for all", so it asks every time. At most two exist at once, each used only by the thread that asked. An extra shows beside Linux and Windows on the Environments page, turns off when its agent is done, and keeps its files until you remove it.

**Agents need your permission for each side.** "Agents can use it" is a separate switch for Linux and for Windows. Windows starts switched off.

> **The Windows side is not a sandbox.** Programs there run as you, with your real files, settings and clipboard. It only keeps their windows off your screen.
>
> On the Linux side, sign-ins stay and agents can use them. Use separate accounts for anything sensitive.

Limits of the Windows side:

- The right end of the taskbar (Wi-Fi, sound, clock) only shows; it cannot be clicked.
- Agents cannot click the desktop icons or the taskbar, so they cannot get around the approval. Their pictures do show the names of your icons.
- For about the first 12 seconds the taskbar only opens the Start menu.
- A folder that is already open in File Explorer on your real screen does not open a second time.
- Microsoft Store apps, such as the new Notepad, cannot open there and are refused with a message.
- A program that is already running may open its new window on your real screen.
- Edge can sign itself in with your Microsoft account, even with an empty profile. Agents are told to use the Linux browser for websites.
- Electron apps can stay black unless started with `--disable-features=CalculateNativeWinOcclusion` and their own `--user-data-dir`.
- Console programs show no window. Sound and games have not been tested.
- "Turn off" also closes every program that was opened there.

## Robot simulation

Off by default. Switch it on under Settings, Mods, and two more views appear in Environments: **MuJoCo** and **Gazebo**. Agents get tools to open a robot, set its joints and motors, move things, take pictures and run scripts, and you see each change live. You can also drive it yourself with the bar and the "Controls" panel.

| | MuJoCo | Gazebo |
|---|---|---|
| Opens | `.xml` (MJCF), `.urdf` | `.sdf` worlds and models, `.urdf` |
| Runs | On your PC, in a Python folder of its own | Gazebo Harmonic and ROS 2 Jazzy, in a Linux container |
| Needs | Python 3.10 or newer; about 60 MB to download | WSL (on a Linux PC: Podman or Docker); about 3 GB on disk |

- "Try an example" opens a small rover with an arm.
- Your model files are only read, never changed.
- Python scripts in MuJoCo run as you on your PC, so they need your approval like a program. Gazebo's shell stays in its container.
- Both stop by themselves 10 minutes after the last use.
- Gazebo cannot set a joint to an angle at once, and does not draw heightmaps or colors stored inside `.dae` files.

**What it costs:** on an i9-14900HX with an RTX 4070 Laptop, all four views live and both simulations running, the whole PC was at 15% CPU, 6% of it from other programs. Minimized with a pop-out, Zenith used about 0.4%.

## Agents

A page with every agent at work (`Alt+B`, in the Pages menu under Work). It reads only what T3 Code already knows, so it adds no prompt, tool or model call.

- **Columns:** Needs you, Working, Testing and Done. A working agent moves to Testing while its newest step runs tests. Done shows the newest 5, then **Show all**. A failure you have opened leaves Needs you.
- **Cards:** the model's mascot, title, project, a line on what the agent does now, tags (building, coding, designing, ideating), a progress bar from its to-do list with a finish time once a step is done, and how long it has run. Tags also say starting, waiting, offline, failed, paused, or limited until a time.
- **Mascots:** Claude, the ChatGPT cloud and the Gemini drop from Context Storm without their costumes, and a blue whale maid for OpenCode. Coding types at a laptop, designing swings a hammer, testing takes notes, building turns a wrench, reading thinks. They move only while the agent runs and the card is on screen.
- **Header:** how many work and how many need you, search, and one filter menu for project and captain.
- **Keys:** `J` and `K` move through Needs you, `Enter` opens the thread, when you are not typing.
- **Live view:** click a card to watch one agent beside the board (below it on narrow windows): its latest edit as a diff with the changed files as tabs, the command it runs with the last 200 lines of output, and T3's own buttons when it waits for you. Its toolbar holds **Pause** (stops the current turn and keeps the card as paused; **Resume** opens the thread to carry on), **Terminate** (asks first, then ends the session; the thread and its changes stay), **Follow** and **Open thread**. Edits appear one finished edit at a time, since T3 Code never sends text that is still being written.
- **Slides:** when the agent edits a `.pptx` and [OfficeCLI](https://github.com/iOfficeAI/OfficeCLI) is installed, the view runs `officecli watch` on this computer only while it is open and shows the slide that changed last. Zenith never installs it.
- **Badge:** the Agents button and the window title, as in `(2) Zenith`, count the agents that need you. The bell switches on a system notice for each new one; it is off until you switch it on.
- **Cost:** detail loads only for cards on screen in Needs you or Working, at most 12, and nothing while the window is hidden.
- **Agents outside Zenith:** off by default; switch it on in the filter menu. It shows the hook settings to add to Claude Code's `settings.json` yourself, and lists each project folder where a Claude Code session works, waits or went idle in the last hour. Zenith never writes Claude's settings. The hook keeps only the event, time, project folder and tool name, never prompts, commands or file contents, and stays under 64 KB. It is read when the section opens and when the window comes back, never on a timer.

## Devices

A page for every computer this app is linked to (`Alt+D`). It opens on a **Map**: this computer in the centre and an arrow to each device it controls, dashed when offline, with the status written beside the colour. Zoom with the buttons or `Ctrl` and the wheel, drag to move, and use the arrow keys to go from device to device. **Add device** covers a linked computer, a Raspberry Pi and an SSH host. Click a device for its details; **List** keeps the earlier view. T3 Code's own linked environments do the work underneath.

- **Agents:** a switch per computer says whether agents here may use it. Off cuts the link; on makes it again. A link to a computer that is off waits until it comes back.
- **Chats:** how many run on each computer, with **Stop all**, and a load preference per computer.
- **Screens (Windows):** **Open screen** shows another computer's desktop with [RustDesk](https://github.com/rustdesk/rustdesk) over [Tailscale](https://tailscale.com), straight between the two computers, never through RustDesk's servers. On the other computer, **Screen of this computer**, **Set up** and **Let ... open this screen** choose the one computer that may open it. That is off by default, off again after a restart, and Windows asks for permission.
- Needs Tailscale installed and signed in on both computers for screens. The RustDesk viewer is downloaded once and checked against its known hash.
- **In Environments:** the **+** beside the environments adds a linked computer as a view next to the sandboxes, with the same switch, chats and screen. **Remove from Environments** only hides the view.

### One-way link

Zenith can show another computer's desktop and let agents work on it, over a link that only that computer opens: a Raspberry Pi, a laptop, a server, on Linux, macOS or Windows.

1. In Environments, press **+**, then **Link a device**, and **Make link**.
2. Pick the device's system. Run its setup line once (Node; on Linux also the desktop viewer: `sudo apt install -y nodejs novnc websockify x11vnc`), then its link line. The link line downloads `z3-link.mjs` from this computer, checks its hash, and joins.
3. `node z3-link.mjs service` keeps the device linked after a restart (systemd on Linux, launchd on macOS, a sign-in entry on Windows).

- **One way:** the device dials this computer; nothing on it listens on the network. On Linux its own VNC server and viewer listen on `127.0.0.1` only, and Zenith can reach nothing else there.
- **Keys:** the link works once and for ten minutes. The device trades it for a key of its own, kept in its config folder (`~/.config/z3-link/link.json`). The connection is TLS with that shared key (ECDHE-PSK, so each session has fresh keys). **Unlink this device** stops the key at once; `node z3-link.mjs leave` makes the device forget it.
- **Desktop:** Linux devices show their desktop, with X11 (`x11vnc`) or Wayland (`wayvnc`, already on Raspberry Pi OS). macOS and Windows devices share no desktop; agents use their shell.
- **Agents:** off until you switch **Agents** on in the device's view. Then any provider gets `device_screenshot` and `device_act` (mouse and keys, Linux) and `device_run` (a command in the device's own shell, like SSH). Link with `--no-shell` to leave `device_run` out.
- **Network:** both must be on the same network or Tailscale. Windows asks once whether Node may use the network; allow it on private networks. The hub runs only while a device is linked. Needs Node 18 or newer on the device.

### SSH hosts

For any computer with an SSH server: Linux, macOS or Windows.

1. In Environments, press **+**, then **Add an SSH host**, and **Make Zenith's key**.
2. Pick the host's system and run the line Zenith shows on it once; it adds Zenith's public key to the right file (`~/.ssh/authorized_keys`, `%USERPROFILE%\.ssh\authorized_keys`, or `administrators_authorized_keys` for a Windows administrator).
3. Fill in user, host and port, and press **Add and test**. The test also finds the host's shell.

- **Keys only:** Zenith uses its own key in its Scratch folder (`devices/ssh/id_ed25519`) or your own SSH keys; it never asks for or keeps a password. The host's key is learned on the first connection and a changed one is refused after that.
- **Any shell:** commands run in the host's own shell: sh on Linux and macOS, cmd or PowerShell on Windows. Reading and writing files works the same on all of them.
- **The view:** a command line with its output, the host's system, and a copy of the `ssh` line for your own terminal.
- **Agents:** off until you switch **Agents** on in the host's view. Then any provider gets `ssh_list`, `ssh_run`, `ssh_read` and `ssh_write`, so it can build and edit code on the host.
- **Forget this host** stops using it and forgets its host key; remove Zenith's key from the host yourself.
- Needs OpenSSH on this computer, which Windows 10 and 11 include. The host needs an SSH server: Remote Login on macOS, `openssh-server` on Linux, OpenSSH Server on Windows.

## Studio

Off by default. Switch it on under Settings, Mods, and a Studio page appears in the sidebar's Pages menu (`Alt+S`). It is a place to plan, make and post short videos with your agents: many cheap drafts, few good posts, one change at a time.

| Tab | What it holds |
|---|---|
| Ideas | A short list per channel and format; agents write the scripts. **Weekly batch** sets a day and time for agents to do it on their own |
| Reels | One line in, a whole reel out: an agent researches and writes it, you preview the opening and make it |
| Remix | Winners pasted in, a teardown of one, a rewrite for your product, carousel slides out |
| Mockups | Drafts in a 9:16 grid; `K` keep, `X` drop, `M` more like this, `N` note |
| Polish | One kept video at a time: change scene words, make the final, check it |
| Week | Seven days of posts: plan, approve the exact post, drag to move |
| Results | Each video against its own channel's usual at the same age |
| Wiki | What works, with its evidence; a hunch stays a hunch until enough videos back it |
| Channels | Who each channel is for, its voice, formats, footage and accounts, and the switch for agents |

**Voice and captions.** Set up the voice on the Channels tab once: Studio makes a Python folder of its own and gets [Kokoro](https://github.com/hexgrad/kokoro) (20 English voices, through [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx)) and, with Exact captions, [faster-whisper](https://github.com/SYSTRAN/faster-whisper) for word times. Both run on your PC, free, about 450 MB in all; Python 3.10 to 3.13 is needed. Each channel picks its voice, and the play button lets you hear it first. Without Whisper the caption times are spread over the voice by length.

**Clips from long footage.** In Footage, **Clips** on a video file looks for hard cuts, pauses and, with captions set up, whole sentences, and shows the best moments in a grid. Pick **Shorts, 15 to 60 s** or **Quick, 3 to 12 s**. An agent reads them and the transcript, and marks its picks with a title and grades from A+ to D for hook (the first 2 seconds), flow (starts and ends cleanly) and value (a payoff, a number or a punchline). You choose the framing (follow the face, middle, left, right or the whole picture), captions, and full screen or split screen with B-roll, then cut. Each clip is a 1080x1920 file that keeps the source and licence of the footage it came from; clips from footage that isn't yours carry a reminder to add your own commentary. **Import from a link** under Footage downloads a video that is your own, Creative Commons or used with written permission, and needs that licence written down.

**One-prompt reels.** On the Reels tab, type what the reel is about and its length, then **Copy request for an agent** and paste it into any chat with Studio's tools on. The agent reads the channel's brief, researches the topic, and saves its notes, sources and the whole script in one go. **Preview the opening** draws the first 6 seconds with no voice, which is quick; **Make it** makes the draft with the voice, captions and picture. Click a scene to write what should change there; **Copy notes for an agent** asks it to redo those scenes. Clips you cut and footage you add can be used in the scenes.

**Remix.** Paste a table of winning products from FastMoss, Social1 or a spreadsheet; Studio never scrapes those sites. **Tear down** a winner's video (a picture each second, contact sheets and a transcript) or a carousel's pictures, and an agent or you marks what each beat does: hook, reveal, payoff, proof, ask. Then rewrite it for your product as a carousel (3:4 or 9:16 slides) or a video idea. The copy check warns when the words are too close to the original. Slides with AI pictures keep an AI label until you say you posted with it. Enter a remix's orders, units and views to see them beside the original's.

**Optional helpers.** Studio installs neither of these; add them yourself if you want them.

| Helper | For | How | Without it |
|---|---|---|---|
| [MediaPipe](https://github.com/google-ai-edge/mediapipe) | Framing that follows the face | Set up the voice first, then `studio\voice\venv\Scripts\pip install mediapipe` (Linux and macOS: `studio/voice/venv/bin/pip install mediapipe`) in Scratch | Clips crop to the middle |
| [yt-dlp](https://github.com/yt-dlp/yt-dlp) | Import from a link | Put `yt-dlp` on the PATH, or its full path as `ytdlp` in `studio/config.json` | Save the file and add it by its path |

The doctor (`node studio.mjs doctor`) shows whether each is found.

**Weekly batch.** A [T3 workflow](https://github.com/pingdotgg/t3code/blob/main/docs/user/workflows.md): one agent writes ideas, another picks the best and sharpens the hooks, a third writes the scripts, and Studio draws storyboards for you to look at. Each step can use its own model, so a cheaper one can do the ideas. Turn on Settings, Labs, Workflows first; Studio writes `~/.t3/workflows/zenith-studio.ts` and removes it when every batch is off. T3 Code has to be open at that time, as for any workflow.

- Needs Node 22 or newer and FFmpeg on your PC. The first open writes Studio's scripts to Scratch `studio/`.
- Agents get fourteen tools: read the brief, save scripts and edits, read a video and results, save findings, read and grade clips, read winners, read and save teardowns, save remixes, and read and answer one-prompt reels. None of them approves, connects, cuts, exports or posts; only you can.
- Studio connects to nothing by itself; you can enter numbers by hand.
- While the page is closed, it only checks every 15 minutes for approved posts to send and numbers that are due.

## GitHub

Off by default. Switch it on under Settings, Mods, and a GitHub page appears in the sidebar's Pages menu (`Alt+G`). It reads a token from `GITHUB_TOKEN` (or `ZENITH_GITHUB_TOKEN`, `GH_TOKEN`) or from the GitHub CLI after `gh auth login`, and never saves it. A fine-grained token needs Metadata (read) and Administration (read) on your repositories; Administration is what the traffic numbers need.

| Tab | What it holds |
|---|---|
| Repositories | Every repository you own: public or private, language, stars, forks, open issues, last push. **Map** opens the map of one that is a project on this computer or sits inside one |
| Traffic | Views, viewers and clones per day for all your repositories, kept past GitHub's 14 days, with each CV or portfolio you sent marked on the chart and the week after it compared with the week before |
| Map | A local repository as a **Diagram** (boxes, with arrows for imports) or as **Cards**: what each file exports and imports, which files import it, **Open in VS Code** for one file, and the agents working there on the file they read or edit |

**What the traffic can and cannot show.** GitHub gives repository owners counts only: views and unique visitors per day, clones, the top 10 referring sites and the top 10 pages, for the last 14 days. It never says who looked, and it says nothing about your profile page. Zenith keeps every sync, so open the page or press **Sync** at least once every two weeks to keep the history whole. A rise after a send fits someone looking; it does not prove who.

**A map for agents.** Switch on **Agents read the map first** and agents get three tools that only read: `repo_map` (the whole repository in a few thousand tokens: each file with its line count, exports and in-repo imports; a large repository comes as a folder outline, and `folder` opens one), `repo_find` and `repo_file`. On Zenith's own Studio folder the map is about 2,500 tokens against about 112,000 to read every file. **Save map in the repo** writes it to `.zenith/repo-map.md`, for agents in other tools. Under **Map in the repo**, two switches, both off: **Keep the saved map fresh** rewrites that file when the checked-out commit changes (checked when you open the GitHub page or a thread of that project, never on a timer), and **Point agents to the map** adds one line, shown first, to `AGENTS.md` (or `CLAUDE.md` when only that exists). The map tools can be limited to some projects with the menu beside **Agents read the map first**; every project is the default. The map itself is rebuilt only when the commit changes. Imports are found by pattern for TypeScript, JavaScript, Python, Rust and C, not by a compiler, so an unusual import can be missed.

## Captains

![Creating a captain and its reactions](images/captain-reactions.jpg)

Threads with a face, a memory file and a crew. The face can be your own PNG, JPEG or GIF, with anime marks for each mood.

## Calendar

Press Alt+C. Two calendars on one page, and each can be hidden. Yours has Google events (optional, read-only: press "Sign in with Google"; it needs Python 3 and a free app ID of your own, and the page it opens shows how to make one), today's checklist and school deadlines. The agents' has T3 scheduled tasks and Mission Control jobs.

## Usage

**Plan icons.** The Usage button in the sidebar shows each provider as one icon, with a ring for what is left of the tightest limit. Several accounts of a provider are rings around the same icon; hover to see which is which, from the outside in.

**Sources.** Tokens and estimated cost per skill, MCP server, subagent and plugin, read from the logs of Claude Code and Codex on this computer.

## Undo: `/undo` and `/redo`

`/undo` takes back your last message: the chat goes back to before it, and the message returns to the box. **Edit from here** on an older message does the same for everything after it. A dialog first lists the files, and you choose between the chat alone and the files too.

- **Undo files too** takes back the edits the agent made. Your own edits stay, also in the same file. Where yours touch the same lines, that file stays as it is and the dialog says so.
- Changes that a command made, or that you made between two messages, look the same to the app. They stay unless you tick **Undo other changes**. A file the agent deleted with a command that names it comes back without that.
- `/redo`, or **Bring changes back** in the notice, puts the file changes back, one undo at a time, until the window closes. The chat messages do not come back.
- It needs a project with Git. Pictures and other binary files, and files outside the project folder, stay as they are.
- Threads with their own worktree keep T3 Code's restore, which resets the whole worktree.

## Account switcher: `/account`

With two or more accounts of one provider, a button beside the model shows the name of the account and what is left of its plan. One click lists all of them with each limit and its reset time; another click switches this chat. `/account` opens the same list, or the Accounts page when there is only one ChatGPT or Antigravity account.

**ChatGPT and Antigravity accounts** have their own page: the person icon in the sidebar, or `Alt+A`.

1. Press **Add account** beside ChatGPT or Antigravity. The sign-in page opens in your browser.
2. Sign in. The browser may pick the account it already knows; for another one, copy the sign-in link into a private window. If Antigravity's page shows a code, paste it into the field on the account and press **Connect**.
3. Press **Use** on an account to go back to your chat with it.

The page shows the plan and the limits of every account, and renames, signs out or removes them. The first account of each provider cannot be removed.

- ChatGPT accounts share your chats, skills and plugins; each keeps its own sign-in. On Windows without Developer Mode, an added account also starts with its own `config.toml` and `hooks.json`.
- Every Antigravity account has its own profile. If its limits do not show, press **Show limits** and allow usage access.
- Accounts of other providers: Settings, Providers, Add provider.
- The page can be switched off in Settings, Mods.
- A chat that moves to another account continues with a shortened history.
- Switching is always your click. T3 Code itself advises against several Codex accounts; check your provider's terms.

## Claude plugin bars

Off by default; switch it on in Settings, Mods. It shows the bar that Claude Code plugins such as Ponytail draw above the message box in the Claude app, with working buttons. The plugin draws it itself, and the arrow at its end minimises it.

T3 Code then starts `claude` through a small Node script in Scratch (`claude-bar/bar.mjs`), which asks Claude Code for the drawing and passes everything else through. That part of Claude Code is not documented, so an update can break the bar; switching it off goes back to plain `claude`.

## Wallpaper engine

![Koi behind a glass sidebar](images/glass-sidebar.jpg)

- Panels as Plain, Blur, Clear glass or Frosted glass, with opacity. One style for all, or separate for the sidebar, right side and message box, with a live preview.
- A frame rate setting for moving scenes, and a choice of what draws them and the drum game: automatic, graphics card (GPU) or processor (CPU). Moving scenes rest after a minute without input or when you leave the window, and endless animations run at 30 frames per second instead of the screen's rate.
- Sound, keys and a `/command` of its own for each wallpaper folder, with a volume control in the sidebar.
- Small animations in the sidebar and pages, on or off: captains and spaces glide over their last few pixels and new ones fade in.
- Wallpaper folders: paste one into `~/.t3/scratch/wallpapers/` and it is listed.

The [wallpaper engine guide](Wallpaper.md) explains every setting and the format of a wallpaper folder.

### Black hole

![The black hole](images/black-hole.webp)

A black hole in ASCII letters. A right click drops in what you copied, or a random planet. Your clipboard content is then on screen for a few seconds.

### Koi ponds: `/koi` and `/koi2`

![Koi pond with lily pads behind clear glass](images/koi.webp)

`/koi` adds one koi to whatever is on screen. `/koi2` is a koi pond with lily pads. A click on a pad or the water sends out a ripple that bends the picture, drawn in ASCII characters. In both ponds a right click drops food; hold the right button and let go on "Feed clipboard" to feed the fish the text or picture you copied, which falls apart as they eat it.

When you are away, the koi swim down out of sight and the pond stops drawing; your next move brings them back up. "Koi dive when you are away" in Settings, Appearance, Wallpaper switches this off: they then stand still where they are.

## Music player

![The music player with a made-up song](images/music.webp)

`/spotify`. Controls the Spotify app through the media controls of Windows or Linux. Drag it to the sidebar, below the details card or above the message box. The song shows as its cover, a turning record or an ASCII disc, with sound bars behind it. Search for songs and switch playlists inside the player. A small Claude mascot dances to the beat (can be switched off in the player).

On Linux, a search opens in Spotify itself, and playlists and the next song are missing: Linux gives other apps no way to read them.

The sliders button opens the **stem mixer** (experimental, off by default, needs [`stems/`](../stems) installed): turn drums, bass, vocals or the rest down while the song plays, about 1.3 seconds late on Windows and 4.5 seconds on Linux, where the processor does the work. While it is on, four Claudes play the parts: drums, bass, vocals and an instrument that is guessed from the song (press it for another one). A part at zero stands still.

## Sidekick

`/sidekick` is an ASCII mascot on top of the message box who explains what the session did so far, then each new reply, in their own style and out loud, with a small step diagram where it helps. The chat goes on as always. Five characters come with it (Asuka, Hikari, Shizuku, Mochi, Seraphina); your own go in `sidekicks` in Scratch, with a name, personality, voice, look or text art.

The words come from a local model through [Ollama](https://ollama.com) (`qwen3.5:9b` unless `sidekicks/model.txt` names another), so they are free, have no limit and stay on your computer. The voices are Kokoro, on your own computer, after you press "Get AI voices" in the window; until then a system voice speaks.

You can optionally convert Kokoro output with the local RVC WebUI runtime by putting its files and a compatible `.pth` model in `sidekicks/rvc` in Scratch, then enabling "RVC voice conversion" in the character menu. A model alone is not the RVC runtime; see the generated `sidekicks/rvc/README.md` for setup.

For Japanese voices, install and open [VOICEVOX](https://voicevox.hiroshiba.jp/) (`winget install HiroshibaKazuyuki.VOICEVOX`), then turn on "Japanese voice (VOICEVOX)" in the character menu. The window credits the voice, as VOICEVOX asks.

## Mods

**Settings, Mods** lists everything Z3 Code adds to T3 Code, each with a switch and its own options: the mods, and the built-in additions such as the music player, Doom, wallpapers and the calendar. Switched off means gone: no command, no button, nothing loaded. An addition's own settings wait behind **Options** in its row, and **Add a mod** at the top opens the window for adding one.

A mod is a folder with a `plugin.json` and one script. It gets a command with a popup in the chat window, a place in a corner of the window, or both, and runs in a sealed frame without network, files or accounts. Add one from a GitHub address, from a zip file, or by putting its folder in the mods folder. It starts switched off, and asks before it may use anything of yours.

The **Koi companion** is a corner mod that comes with the app, off by default: it swims while agents work, comes up when one waits for you, and grows with every finished reply. How to make one: [mods/README.md](../mods/README.md).

**Quiet errors.** Background jobs that fail without a word, such as a scan or a helper file that could not be written, are listed under **Settings, Diagnostics**: the last 200 since the app opened, with the job, the error type and the time. Messages are never kept, since they can hold paths, file text or keys.

## Games

Games pause with Esc (resume, retry, change difficulty, leave) and when you go to another chat, where they wait for you; closing or reloading T3 Code ends them. A song starts once the frames run smoothly.

Several games can be open above the message box at once; drag the handle between them to share the space.

### Drum game: `/taiko`

![The drum game](images/taiko.webp)

A two-key drum game under the chat, drawn in colored dots or as fine pixel blocks. A full gauge turns into a moving rainbow. The wallpaper rests while a song runs. You can animate the mascot yourself: a folder per state (`idle`, `miss`, `combo`) with numbered text frames, timed by `config.json`, in `drum-game/sprites` in Scratch.

The short way is Settings → Mods → Rhythm games → **Mascot pictures**: pick or drop one picture and the game stretches it into every move. Miss, combo, cleared and not cleared can have a picture of their own, a plain background is removed, and each game can have its own mascot. The pictures stay on your computer.

Effects, notes, the ring and the drum take folders too. The drum sounds are made by the game; your own `don.wav`, `ka.wav` and others in `drum-game/sounds` replace them (Settings has a button that opens the folder and a list of the names). The skull button turns on evil mode: new replies show only as you hit notes, and in full when the song ends or you close the game.

A button in the game switches between the full chat width and the width of the message box. `python ascii-profile/ascii_profile.py picture.png --install` makes the mascot frames from any picture: it stretches the whole picture and puts anime marks (anger, sparkle, heart, drop) on its corner. Song search lists ranked charts first and marks the others as unranked.

The list keeps loading as you scroll, through every taiko chart the site has. Songs and charts come from [osu.direct](https://osu.direct) while you play, or from [catboy.best](https://catboy.best) while osu.direct does not answer, and are kept in memory only. The second site knows no order by popularity, so without a search its newest charts come first. It loads when the command is used, and can be switched off in Settings, Appearance, Wallpaper.

**Recent** and **Favourites** are tabs beside the full list; `Ctrl+D` marks the song under the pointer. **Random song** rolls the list and stops on one of the loaded songs.

"Set keys or trackpad" opens the controls. On a laptop's touchpad (experimental; a precision touchpad on Windows) the drum is a half circle on the bottom edge: taps inside it are red, taps around it are blue. A slider sets the size of the half circle and another one the timing; a test run tells how early or late you tap.

At the end of a chart, small Claudes come out over the lane with the outcome: sad when the song was not cleared, happy when it was, and in a moving rainbow after a full combo. It stays a moment before the results; Esc or Enter skips it.

**Filter** narrows the song list by difficulty, stars, result, length and ranked charts, and sets the order. The highlighted song shows its picture as ASCII; click it for the plain picture.

Best scores, clears and full combos are saved in `drum-game/saves/progress.json` (Settings → Mods → Rhythm games → Open saves folder), and a banner pops up when you pass your best mid-song.

### Floor game: `/chunithm`

![Notes coming down the floor](images/chunithm.webp)

Notes come down one wide floor of 16 cells in perspective, and can be one cell wide or all of it. Red notes are tapped, gold ones always count as good, orange bands are held, blue bands wander over the floor and are followed, green arrows take Space or a swipe up, and red arrows take Space or a swipe down.

The first time, you set your keys: pick the rows of the keyboard, then press the key furthest left and the one furthest right, and each row is spread over the whole floor. More keys aim better; "Set keys" changes them at any time. The floor also takes the mouse and touch, and a finger can slide along.

On a laptop it can also be played on the touchpad (experimental; a precision touchpad on Windows), in T3 Code and in the Rust desktop app: several fingers tap, hold and slide, a flick forward takes the green arrows and a flick back the red ones. "Calibrate" runs a short practice chart (bars to tap, a trail to follow, then arrows both ways) and fits the pad to the hand: which part of it is used, how early or late the taps and flicks are, how steady the taps are, and how far a flick goes in each direction. "Test run" plays the same chart with that fit.

In T3 Code a small helper reads the fingers. On Windows it is compiled on your PC the first time; on Linux it is a Python script, and the game shows a command that lets you read the touchpad. It runs only while a game needs it and ends by itself. It keeps the pointer still and holds back clicks and scrolling during a song. Windows' three and four finger gestures are a Windows setting: press "Windows gestures" in the trackpad setup once, and the game switches them off while a song runs and back on afterwards.

"Only play" (on by default) keeps the pad for the game during a song, in T3 Code and in the Rust app. A folder `chunithm` in the sprites folder gives the game a character of its own. Left and right set the note speed.

It plays osu!mania charts from the same sites, whose 1 to 10 lanes are laid out over the floor by the game (the same way each time); an arrow is added after long holds, every third one pointing down, as those charts have none. Songs, filters, saved scores, evil mode and both drawing styles are shared with the drum game. Its art and sounds are its own; nothing in it comes from SEGA.

### A phone as the pad

Experimental, for both games. The phone button in the game starts a small web server on your computer and shows a code to scan and the link to copy; the phone then is the drum or the floor, drawn in the style of the game, with its own settings. Both devices must be on the same network, and some school or guest networks keep devices apart (a hotspot works). The server runs only while this mode is on and the game is open.

### Tetris

![Falling blocks on a pond](images/lilyfall.webp)

`/tetris`: the classic falling-block game on a pond: seven shapes, each once in every seven, five to come, hold, ghost piece, standard wall kicks (SRS), T-spins and minis, back-to-back, combos, all clears, and the usual points and speeds. In evil mode each point shows one more character of new replies. It is a [mod](#mods).

### Context Storm

`/touhou`: a bullet-hell game on top of this very chat. You are a small Claude on a broom: it takes off from the message box, and the real conversation scrolls by behind the bullets as you fly toward the first message. Closing the game puts the chat back where it was. The bullets are words of the chat, or classic Touhou bullets with the switch on the start card. Little Claudes in costume lead to four bosses, each the mascot of its model in a Touhou-style costume: ChatGPT, the cloud with a terminal face, as a witch, Gemini, the rainbow drop, as an ice fairy, Grok, the black ball, as a maid who stops time, and Claude, who attacks with a context window, thinking, tool calls, subagents and compaction. Each attack is a spell card, with a magic circle, a portrait that crosses the screen and its own background. Three difficulties, practice against any of the four bosses, about six minutes a run. Arrows or WASD move, Shift slows down and shows the hit point, X fires `/clear`, a wide laser that also removes the bullets. Touching an enemy costs a life. A fan homage with its own art and music: a theme for the way up and one for each boss, in the style of the Touhou soundtracks. It is a [mod](#mods).

### Doom

![Doom drawn in characters](images/doom.webp)

`/doom`: the original Doom from 1993, not a remake: its own engine compiled to WebAssembly, with the original sound effects, music, menus, cheats and saved games, drawn as characters or as pixels. WASD or arrows to move, F to fire, E or Space to open; click the picture to use the mouse. In evil mode a kill frees 100 characters of the reply, a secret 250.

It needs `DOOM1.WAD` from the free shareware version in `~/.t3/scratch/doom/`; that file is not in this repository.

### Bad Apple

`/bad-apple` plays Bad Apple!! above the message box, as wide as that box. "Pixel ASCII" draws it in fine characters. "Past chats" cuts the silhouettes out of the text of your conversations, which stays on your computer: it starts with the newest and moves to an older, fainter one at each change of scene.

The film and song come from osu.direct or catboy.best when you use the command and are kept in memory only. Space pauses, Esc closes.
