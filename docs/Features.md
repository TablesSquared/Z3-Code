# Features

What each part of Z3 Code does and how to use it. The [README](../README.md) has the short version; [Setup.md](Setup.md) has the installation.

| Work | Look and sound | Play |
|---|---|---|
| [Environment](#environment) | [Wallpaper engine](#wallpaper-engine) | [Drum game](#drum-game-taiko) |
| [Captains](#captains) | [Black hole](#black-hole) | [Floor game](#floor-game-chunithm) |
| [Calendar](#calendar) | [Koi ponds](#koi-ponds-koi-and-koi2) | [Tetris](#tetris), [Context Storm](#context-storm), [Mods](#mods) |
| [Usage](#usage) | [Music player](#music-player) | [Doom](#doom) |
| [Claude plugin bars](#claude-plugin-bars) | [Sidekick](#sidekick) | [Bad Apple](#bad-apple) |

## Environment

![A Windows program on the hidden desktop, inside the Environment tab](images/environment.webp)

A second desktop on this computer, in a tab of the right panel. Agents open and test apps there, so your own screen, mouse and keyboard stay yours. You can click and type in it like on a normal desktop. All threads share it, and every provider can use it through an MCP server.

A switch at the top of the tab chooses the side:

| | Linux (default) | Windows |
|---|---|---|
| What it is | A small Debian desktop with a browser, in a container | A hidden desktop of your own Windows |
| Good for | Websites, web apps, Linux programs | Windows programs (`.exe`) |
| Needs | WSL; the first setup downloads about 1.7 GB | No download; about 30 MB of memory |
| Separate from your files and accounts | Yes | **No** |
| Turns itself off | 10 minutes after the last use | 10 minutes after the last use, or 1 minute after its last window closes |

A thread that uses it says "Using environment", "Using browser" or "Using Windows environment" in color, and the tab gets a dot.

**Agents need your permission for each side.** "Agents can use it" is a separate switch for Linux and for Windows. Windows starts switched off.

> **The Windows side is not a sandbox.** Programs there run as you, with your real files, settings and clipboard. It only keeps their windows off your screen.
>
> On the Linux side, sign-ins stay and agents can use them. Use separate accounts for anything sensitive.

Limits of the Windows side:

- Microsoft Store apps, such as the new Notepad, cannot open there and are refused with a message.
- A program that is already running may open its new window on your real screen.
- Edge can sign itself in with your Microsoft account, even with an empty profile. Agents are told to use the Linux browser for websites.
- Electron apps can stay black unless started with `--disable-features=CalculateNativeWinOcclusion` and their own `--user-data-dir`.
- Console programs show no window. Sound and games have not been tested.
- "Turn off" also closes every program that was opened there.

## Captains

![Creating a captain and its reactions](images/captain-reactions.jpg)

Threads with a face, a memory file and a crew. The face can be your own PNG, JPEG or GIF, with anime marks for each mood.

## Calendar

Press Alt+C. Two calendars on one page, and each can be hidden. Yours has Google events (optional, read-only: press "Sign in with Google"; it needs Python 3 on Windows and a free app ID of your own, and the page it opens shows how to make one), today's checklist and school deadlines. The agents' has T3 scheduled tasks and Mission Control jobs.

## Usage

**Plan icons.** The Usage button in the sidebar shows each plan as an icon, with a ring for what is left of its tightest limit.

**Sources.** Tokens and estimated cost per skill, MCP server, subagent and plugin, read from the logs of Claude Code and Codex on this computer.

## Claude plugin bars

Windows only, off by default; switch it on in Settings, Appearance. It shows the bar that Claude Code plugins such as Ponytail draw above the message box in the Claude app, with working buttons. The plugin draws it itself, and the arrow at its end minimises it.

T3 Code then starts `claude` through a small Node script in Scratch (`claude-bar/bar.mjs`), which asks Claude Code for the drawing and passes everything else through. That part of Claude Code is not documented, so an update can break the bar; switching it off goes back to plain `claude`.

## Wallpaper engine

![Koi behind a glass sidebar](images/glass-sidebar.jpg)

- Panels as Plain, Blur, Clear glass or Frosted glass, with opacity. One style for all, or separate for the sidebar, right side and message box, with a live preview.
- A frame rate setting for moving scenes, and a choice of what draws them and the drum game: automatic, graphics card (GPU) or processor (CPU). Moving scenes rest after a minute without input, and endless animations run at 30 frames per second instead of the screen's rate.
- Sound, keys and a `/command` of its own for each wallpaper folder, with a volume control in the sidebar.
- Small animations in the sidebar and pages, on or off: captains and spaces glide over their last few pixels and new ones fade in.
- Wallpaper folders: paste one into `~/.t3/scratch/wallpapers/` and it is listed.

The [wallpaper engine README](../T3-wallpaper-engine/README.md) explains every setting and the format of a wallpaper folder.

### Black hole

![The black hole](images/black-hole.webp)

A black hole in ASCII letters. A right click drops in what you copied, or a random planet. Your clipboard content is then on screen for a few seconds.

### Koi ponds: `/koi` and `/koi2`

![Koi pond with lily pads behind clear glass](images/koi.webp)

`/koi` adds one koi to whatever is on screen. `/koi2` is a koi pond with lily pads. A click on a pad or the water sends out a ripple that bends the picture, drawn in ASCII characters. In both ponds a right click drops food; hold the right button and let go on "Feed clipboard" to feed the fish the text or picture you copied, which falls apart as they eat it.

## Music player

![The music player with a made-up song](images/music.webp)

`/spotify`, Windows only. Controls the Spotify app through the media controls of Windows. Drag it to the sidebar, below the details card or above the message box. The song shows as its cover, a turning record or an ASCII disc, with sound bars behind it. Search for songs and switch playlists inside the player. A small Claude mascot dances to the beat (can be switched off in the player).

The sliders button opens the **stem mixer** (experimental, off by default, needs [`stems/`](../stems) installed): turn drums, bass, vocals or the rest down while the song plays, about 1.3 seconds late. While it is on, four Claudes play the parts: drums, bass, vocals and an instrument that is guessed from the song (press it for another one). A part at zero stands still.

## Sidekick

`/sidekick` is an ASCII mascot on top of the message box who explains what the session did so far, then each new reply, in their own style and out loud, with a small step diagram where it helps. The chat goes on as always. Five characters come with it (Asuka, Hikari, Shizuku, Mochi, Seraphina); your own go in `sidekicks` in Scratch, with a name, personality, voice, look or text art.

The words come from a local model through [Ollama](https://ollama.com) (`qwen3.5:9b` unless `sidekicks/model.txt` names another), so they are free, have no limit and stay on your computer. The voices are Kokoro, on your own computer, after you press "Get AI voices" in the window; until then a system voice speaks.

You can optionally convert Kokoro output with the local RVC WebUI runtime by putting its files and a compatible `.pth` model in `sidekicks/rvc` in Scratch, then enabling "RVC voice conversion" in the character menu. A model alone is not the RVC runtime; see the generated `sidekicks/rvc/README.md` for setup.

For Japanese voices, install and open [VOICEVOX](https://voicevox.hiroshiba.jp/) (`winget install HiroshibaKazuyuki.VOICEVOX`), then turn on "Japanese voice (VOICEVOX)" in the character menu. The window credits the voice, as VOICEVOX asks.

## Mods

A mod is a folder with a `plugin.json` and one script. It gets a command and a popup in the chat window, and runs in a sealed frame without network, files or accounts; what else it may use is listed beside its switch. Settings, Appearance, Wallpaper, Mods turns them on and off and opens the folder; a mod you add yourself starts switched off. How to make one: [mods/README.md](../mods/README.md).

## Games

Games pause with Esc (resume, retry, change difficulty, leave) and when you go to another chat, where they wait for you; closing or reloading T3 Code ends them. A song starts once the frames run smoothly.

Several games can be open above the message box at once; drag the handle between them to share the space.

### Drum game: `/taiko`

![The drum game](images/taiko.webp)

A two-key drum game under the chat, drawn in colored dots or as fine pixel blocks. A full gauge turns into a moving rainbow. The wallpaper rests while a song runs. You can animate the mascot yourself: a folder per state (`idle`, `miss`, `combo`) with numbered text frames, timed by `config.json`, in `drum-game/sprites` in Scratch.

Effects, notes, the ring and the drum take folders too. The drum sounds are made by the game; your own `don.wav`, `ka.wav` and others in `drum-game/sounds` replace them (Settings has a button that opens the folder and a list of the names). The skull button turns on evil mode: new replies show only as you hit notes, and in full when the song ends or you close the game.

A button in the game switches between the full chat width and the width of the message box. `python ascii-profile/ascii_profile.py picture.png --install` makes the mascot frames from any picture: it stretches the whole picture and puts anime marks (anger, sparkle, heart, drop) on its corner. Song search lists ranked charts first and marks the others as unranked.

The list keeps loading as you scroll, through every taiko chart osu.direct has. Songs and charts come from [osu.direct](https://osu.direct) while you play and are kept in memory only. It loads when the command is used, and can be switched off in Settings, Appearance, Wallpaper.

**Filter** narrows the song list by difficulty, stars, result, length and ranked charts, and sets the order. The highlighted song shows its picture as ASCII; click it for the plain picture.

Best scores, clears and full combos are saved in `drum-game/saves/progress.json` (Settings → Appearance → Games and extras → Open saves folder), and a banner pops up when you pass your best mid-song.

### Floor game: `/chunithm`

![Notes coming down the floor](images/chunithm.webp)

Notes come down one wide floor of 16 cells in perspective, and can be one cell wide or all of it. Red notes are tapped, gold ones always count as good, orange bands are held, blue bands wander over the floor and are followed, and green arrows take Space or a swipe up.

The first time, you set your keys: pick the rows of the keyboard, then press the key furthest left and the one furthest right, and each row is spread over the whole floor. More keys aim better; "Set keys" changes them at any time. The floor also takes the mouse and touch, and a finger can slide along.

In the Rust desktop app it can also be played on a precision touchpad (experimental): several fingers tap, hold and slide, and a flick up takes the arrows. "Calibrate" runs a short practice chart with a trail to follow and fits the pad to the hand: which part of it is used, how early or late the taps are, and how steady they are.

"Only play" (on by default) keeps the pad for the game during a song: Windows' three and four finger gestures, scrolling, zooming and clicks are held back. A folder `chunithm` in the sprites folder gives the game a character of its own. Left and right set the note speed.

It plays osu!mania charts from [osu.direct](https://osu.direct), whose 1 to 10 lanes are laid out over the floor by the game (the same way each time); an arrow is added after long holds, as those charts have none. Songs, filters, saved scores, evil mode and both drawing styles are shared with the drum game. Its art and sounds are its own; nothing in it comes from SEGA.

### Tetris

![Falling blocks on a pond](images/lilyfall.webp)

`/tetris`: the classic falling-block game on a pond: seven shapes, each once in every seven, five to come, hold, ghost piece, standard wall kicks (SRS), T-spins and minis, back-to-back, combos, all clears, and the usual points and speeds. In evil mode each point shows one more character of new replies. It is a [mod](#mods).

### Context Storm

`/touhou`: a bullet-hell game in this very chat. You are a koi swimming up the conversation, and its words are the bullets. Little Claudes in costume lead to four bosses, each the mascot of its model in a Touhou-style costume: ChatGPT, the cloud with a terminal face, as a witch, Gemini, the rainbow drop, as an ice fairy, Grok, the black ball, as a maid who stops time, and Claude, who attacks with a context window, thinking, tool calls, subagents and compaction. Three difficulties, practice for each boss you have met, about six minutes a run. Arrows or WASD move, Shift slows down and shows the hit point, X clears the screen. A fan homage with its own art and music. It is a [mod](#mods).

### Doom

![Doom drawn in characters](images/doom.webp)

`/doom`: the original Doom from 1993, not a remake: its own engine compiled to WebAssembly, with the original sound effects, music, menus, cheats and saved games, drawn as characters or as pixels. WASD or arrows to move, F to fire, E or Space to open; click the picture to use the mouse. In evil mode a kill frees 100 characters of the reply, a secret 250.

It needs `DOOM1.WAD` from the free shareware version in `~/.t3/scratch/doom/`; that file is not in this repository.

### Bad Apple

`/bad-apple` plays Bad Apple!! above the message box, as wide as that box. "Pixel ASCII" draws it in fine characters. "Past chats" cuts the silhouettes out of the text of your conversations, which stays on your computer: it starts with the newest and moves to an older, fainter one at each change of scene.

The film and song come from osu.direct when you use the command and are kept in memory only. Space pauses, Esc closes.
