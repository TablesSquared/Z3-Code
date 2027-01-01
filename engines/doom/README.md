# Doom for Z3 Code

The engine behind `/doom`: the original Doom source, compiled to WebAssembly. The part that draws and plays sound is in the T3 Code patch, in `apps/web/src/mods/builtin/doom/`; it loads `doom.wasm`, which is built from this folder.

## Build

Needs Python 3 and Zig as a Python package (`pip install ziglang`, built with 0.17.1).

```
python build.py ../../../t3code-mata/apps/web/src/mods/builtin/doom/doom.wasm
```

## The game's data

`DOOM1.WAD` (shareware 1.9, 4,196,020 bytes, MD5 `f0cefca49926d00903cf57551d901abe`) is not in this repository. Id Software released the source code under the GPL, but the levels, pictures and sounds are still copyrighted. Put the file in `~/.t3/scratch/doom/`.

## Where the code comes from

| Folder | Source | Licence |
|---|---|---|
| `engine/` | [doomgeneric](https://github.com/ozkl/doomgeneric), based on Chocolate Doom and id Software's release | GPL-2.0 |
| `music/` | [Chocolate Doom](https://github.com/chocolate-doom/chocolate-doom): music player and MIDI reader | GPL-2.0 |
| `music/opl3.*`, `music/wf_rom.h` | Nuked OPL3 by Nuke.YKT, faster version by Tony Gies | LGPL-2.1 or later |
| `web/`, `music/compat.h` | ours | GPL-2.0 |

The licence text is in [LICENSE](LICENSE).

## Changes to the engine (December 2026)

- `d_main.c`: the melting screen between levels moves one step per frame instead of waiting in a loop; one exit function got the exact type WebAssembly needs.
- `d_loop.c`: returns when no game step is due instead of waiting.
- `i_system.c`: no error pop-up; leaving tells the browser.
- `i_sound.c`: no SDL.
- `m_config.c`: settings are written and read again; doomgeneric had switched that off.
- `i_input.c`: left out; `web/web.c` replaces it.
- `music/i_oplmusic.c`: small changes to fit this engine's music interface.
