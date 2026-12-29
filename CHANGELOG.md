# Changelog

Versions of Z3 Code. Each one is built on the T3 Code version named with it.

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
