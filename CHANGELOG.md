# Changelog

Versions of Z3 Code. Each one is built on the T3 Code version named with it.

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
