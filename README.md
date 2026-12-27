# Z3 Code (Zenith Code)

A personal build of [T3 Code](https://github.com/pingdotgg/t3code) and the tools around it. Public, and still being tuned.

![Koi pond behind clear glass panels](docs/images/koi.webp)

## What it adds

A second desktop for agents, so their tests stay off your screen:

![A Windows program on the hidden desktop, inside the Environment tab](docs/images/environment.webp)

A music player for Spotify, drawn in characters:

![The music player with a made-up song](docs/images/music.webp)

Moving wallpapers, and games to play while agents work:

| | |
|---|---|
| ![Black hole](docs/images/black-hole.webp) Black hole | ![Drum game](docs/images/taiko.webp) `/taiko` |
| ![Floor game](docs/images/chunithm.webp) `/chunithm` | ![Doom](docs/images/doom.webp) `/doom` |

| Feature | In short |
|---|---|
| [Environment](docs/Features.md#environment) | A Linux desktop and, on Windows, a hidden Windows desktop for agents: watch side by side, pop out, approve programs |
| [Robot simulation](docs/Features.md#robot-simulation) | MuJoCo and Gazebo inside the app, for you and your agents; off until switched on |
| [Devices](docs/Features.md#devices) | Every linked computer on one page: let agents work there, stop its chats, and open its screen over Tailscale |
| [Studio](docs/Features.md#studio) | Plan, make and post short videos with your agents: ideas, mockups, a week plan, results, a local voice with captions, clips from long footage and a weekly batch; off until switched on |
| [Captains](docs/Features.md#captains) | Long-lived threads with a face, a memory file and a crew |
| [Calendar](docs/Features.md#calendar) | Your events and deadlines beside the agents' scheduled tasks |
| [Usage](docs/Features.md#usage) | What is left of each plan, and what each skill, MCP server and subagent spends |
| [Undo](docs/Features.md#undo-undo-and-redo) | `/undo` takes back the last message and the agent's file edits, not yours; `/redo` brings the files back |
| [Account switcher](docs/Features.md#account-switcher-account) | A page to sign in several ChatGPT and Antigravity accounts; what is left of each account, and a switch in one click |
| [Claude plugin bars](docs/Features.md#claude-plugin-bars) | The bars that Claude Code plugins draw, above the message box |
| [Wallpaper engine](docs/Features.md#wallpaper-engine) | Pictures, glass panels, snow, koi, a black hole and your own scenes |
| [Music player](docs/Features.md#music-player) | `/spotify`: controls, search, playlists, lyrics and a stem mixer |
| [Sidekick](docs/Features.md#sidekick) | `/sidekick`: a character who explains each reply out loud, with a local model |
| [Games](docs/Features.md#games) | `/taiko`, `/chunithm`, `/tetris`, `/touhou`, `/doom` and `/bad-apple` |
| [Mods](docs/Features.md#mods) | Your own commands, popups and corner companions in a sealed frame, from a folder, a zip or GitHub; one page switches every mod and addition on or off |

Games, the player and the environment load only when you open them.

Captains, Tasks, Notes and the keep-awake button come from the [`spaces` branch of teixeirabrunovmt-a11y/t3code](https://github.com/teixeirabrunovmt-a11y/t3code/tree/spaces), moved onto T3 Code 0.1.18. The calendar, plan icons, wallpapers, captain pictures and moods are ours.

## What is in this repository

| Folder | What it is |
|---|---|
| [`t3-build/`](t3-build) | `zenith.patch`: every change to the T3 Code interface (`zenith-files.patch`: its pictures and programs), and the scripts that build it: `build.ps1` for Windows, `build.sh` for Linux |
| [`T3-wallpaper-engine/`](T3-wallpaper-engine) | Pictures, color looks, snow, koi, a black hole and your own scenes |
| [`mods/`](mods) | The mods that come with the app, and [how to make one](mods/README.md) |
| [`theme/`](theme) | The Cloudbreaker Evening theme |
| [`captains/`](captains) | Rules and memory files for the three long-lived captain threads |
| [`mission-control-bridge/`](mission-control-bridge) | The part of Mission Control that shares its schedule with the T3 calendar |
| [`stems/`](stems) | The stem mixer: a program in Rust for Windows and Linux that turns vocals or instruments of the playing song down |
| [`desktop-rust/`](desktop-rust) | Z3 Code, the desktop app with a Rust program in place of Electron (experimental) |
| [`native/`](native) | A first try at a fully native interface with Rust and GPUI (experimental) |
| [`claude-tools/`](claude-tools) | Skills `/lauran-tanning-it`, `/essay`, `/pitch`, `/incident`, and two guard hooks |
| [`docs/`](docs) | [Setup](docs/Setup.md), [every feature in detail](docs/Features.md) and research |

## Start

For Windows and Linux. See [docs/Setup.md](docs/Setup.md); the parts that only run on Windows are listed there.

## Stack

T3 Code: Electron, React 19, TypeScript, Tailwind 4, Zustand, Vite+, and a Node.js server with Effect and SQLite. Wallpapers: canvas 2D and WebGL2. Mission Control: Python 3.12 standard library and SQLite (Google Calendar also needs python-dateutil and tzdata). The two talk through JSON files in `~/.t3/scratch`, without a port or a token.

## Keep it current

The music player also has a repository of its own, [Z3-Music-Player](https://github.com/TablesSquared/Z3-Music-Player).

`python ClaudeSetup/export_repos.py zenith` in the vault copies the live files here and reports emails, ID numbers, keys and personal paths. It does not touch the READMEs, `docs/`, `licenses/` or the build scripts.

## Credits

Z3 Code stands on other people's work. Licence texts are in [`licenses/`](licenses), [`doom/LICENSE`](doom/LICENSE) and [`desktop-rust/LICENSES.md`](desktop-rust/LICENSES.md).

**Code in this repository, or that our code is built on**

| Project | By | Licence | Used for |
|---|---|---|---|
| [T3 Code](https://github.com/pingdotgg/t3code) | T3 Tools Inc. | MIT | The app itself |
| [T3 Code, `spaces` branch](https://github.com/teixeirabrunovmt-a11y/t3code/tree/spaces) | teixeirabrunovmt-a11y | MIT | Captains, Tasks, Notes, keep-awake button |
| [ASCII Koi](https://github.com/pursurer/ascii-koi) | pursurer | MIT | The koi ponds; its technique draws on [ascii-sharks](https://github.com/stackedlol/ascii-sharks) (MIT) and daoho.dev |
| [ascii](https://github.com/bas3line/ascii) | bas3line | MIT | The black hole's ray table and gas rings |
| [Cloudbreaker](https://github.com/Haaris-7/Cloudbreaker) | Haaris-7 | MIT | The Cloudbreaker Evening theme |
| [liquid-glass](https://github.com/archisvaze/liquid-glass) and [Liquid Glass in the Browser](https://kube.io/blog/liquid-glass-css-svg/) | Archis Vaze; kube.io | MIT; article | The math of the glass panels |
| [doomgeneric](https://github.com/ozkl/doomgeneric) and [Chocolate Doom](https://github.com/chocolate-doom/chocolate-doom) | ozkl; the Chocolate Doom authors; id Software | GPL-2.0 | `/doom`: source, our changes and licence in [`doom/`](doom) |
| [Nuked OPL3](https://github.com/tgies/Nuked-OPL3-fast) | Nuke.YKT, Tony Gies | LGPL-2.1 | Doom's music chip |
| [stemflow](https://github.com/rabbiveesh/stemflow) | rabbiveesh | MIT | How the stem mixer splits a live song |

**Libraries and models, downloaded when you build or install**

| Project | Licence | Used for |
|---|---|---|
| [Demucs](https://github.com/facebookresearch/demucs) (Meta) | MIT | The network of the stem mixer |
| [ONNX Runtime](https://github.com/microsoft/onnxruntime), DirectML | MIT; Microsoft's terms | Runs that network |
| [ort](https://github.com/pykeio/ort), [realfft](https://github.com/HEnquist/realfft), [windows-rs](https://github.com/microsoft/windows-rs) | MIT or Apache-2.0; MIT; MIT or Apache-2.0 | Rust crates of the mixer |
| [wry](https://github.com/tauri-apps/wry), [tao](https://github.com/tauri-apps/tao) | MIT or Apache-2.0 | The Rust desktop app |
| [TigerVNC](https://github.com/TigerVNC/tigervnc), [noVNC](https://github.com/novnc/noVNC), [websockify](https://github.com/novnc/websockify), [JWM](https://github.com/joewing/jwm), Chromium, [Debian](https://www.debian.org) | GPL-2.0, MPL-2.0, LGPL-3.0, MIT, BSD, various | The Linux environment, built on your computer |
| [MuJoCo](https://github.com/google-deepmind/mujoco), [Gazebo](https://gazebosim.org), [ROS 2](https://www.ros.org) | Apache-2.0 | The robot simulation |
| [three.js](https://github.com/mrdoob/three.js) | MIT | Draws the robots |
| [trimesh](https://github.com/mikedh/trimesh), [pycollada](https://github.com/pycollada/pycollada) | MIT; BSD-3-Clause | Read the meshes for Gazebo |
| [RustDesk](https://github.com/rustdesk/rustdesk), [Tailscale](https://github.com/tailscale/tailscale) | AGPL-3.0; BSD-3-Clause | Screens on the Devices page; RustDesk's viewer is downloaded on your computer, Tailscale is yours |
| [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx), [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M), [faster-whisper](https://github.com/SYSTRAN/faster-whisper) | MIT; Apache-2.0; MIT | Studio's voice and caption times, installed on your computer |

**Services and programs it talks to:** [osu.direct](https://osu.direct), [catboy.best](https://catboy.best) and [osu!](https://osu.ppy.sh) (songs and charts, which belong to their artists and mappers), [LRCLIB](https://github.com/tranxuanthang/lrclib) (lyrics, only when switched on), [Ollama](https://ollama.com), [Kokoro](https://github.com/hexgrad/kokoro), [VOICEVOX](https://github.com/VOICEVOX/voicevox) and [RVC WebUI](https://github.com/RVC-Project/Retrieval-based-Voice-Conversion-WebUI) (the sidekick's words and voices), [faster-whisper](https://github.com/SYSTRAN/faster-whisper) (Studio's caption times), and YouTube, Instagram and [Buffer](https://buffer.com) (Studio's posts, only for accounts you connect).

**Ideas only, no code:** [liquid-glass-studio](https://github.com/iyinchao/liquid-glass-studio) for the look of the glass. The dancing mascot is drawn after the one in Claude Code, which belongs to Anthropic. The drum and floor games use their own art and sounds, and nothing from Bandai Namco or SEGA.
