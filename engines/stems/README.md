# Stem mixer

Turns the drums, bass, vocals or the rest of a song down while an app plays it. Windows, and Linux with PipeWire or PulseAudio. It is the engine behind the mixer button in the T3 Code music player, and it also works by itself from a terminal.

## How it works (Windows)

1. It records the sound of one app (Windows process loopback) and lowers that app's own volume to 0.5 %, so you only hear the mix.
2. Every 0.51 seconds the graphics card splits the newest 3.9 seconds into four parts with Demucs' `htdemucs` network, through ONNX Runtime and DirectML.
3. It plays the original plus the changes. With all sliders at 100 % the output is the untouched original, and after a while the graphics card rests.

| Measured on an RTX 4070 Laptop | |
|---|---|
| Delay | about 1.3 s |
| Work per 0.51 s of sound | 54 to 60 ms |
| Video memory / memory | 663 MB / 385 MB |
| Processor | 5 to 8 % of one core |
| Ready after | 2 s |

## How it works (Linux)

1. It moves only the app's streams to a silent output of its own (`zenith_stems`), so the original is not heard. `parec` records that output and `pacat` plays the mix to your default output.
2. Every 2.04 seconds the processor splits the newest 3.9 seconds with the same network. There is no graphics card step.
3. When it stops, the app's streams go back to the output they came from. A guard process does this when the mixer is killed.

| Measured in WSL on an i9-14900HX (4 threads), PulseAudio and PipeWire | |
|---|---|
| Delay | about 4.5 s |
| Work per 2.04 s of sound | about 0.9 s |
| Processor | 130 % of one core (4 % of 32 threads); about 1 % while all sliders are at 100 % |
| Ready after | 6 s |

The long step is needed: the Windows model and its 0.51 s step took 1.2 s per step here.

## Install

### Windows

```powershell
powershell -ExecutionPolicy Bypass -File install.ps1 -Model path\to\htdemucs-live.onnx
```

This needs Rust and the Visual Studio C++ build tools. It downloads ONNX Runtime and DirectML from NuGet, checks their hashes, and puts everything in `%LOCALAPPDATA%\t3-zenith\stems`. The model (95 MB) is not in the repo; `tools/export.py` makes it, and its first lines say how. To remove the mixer, turn it off and delete that folder.

### Linux (x86_64)

```sh
sudo apt install pulseaudio-utils
sh install.sh path/to/htdemucs-cpu.onnx
```

No root for the install itself. It needs Rust and a C linker, downloads ONNX Runtime from its official release, checks the hash, and puts everything in `~/.local/share/t3-zenith/stems` (or under `$XDG_DATA_HOME`). The model (189 MB) comes from `python tools/export.py --cpu htdemucs-cpu.onnx`; the Windows model does not work here. To remove the mixer, turn it off and delete that folder.

## Use without T3 Code

```
zenith-stems run --app spotify --levels 100 100 100 0
```

Then type `vocals 50`, `levels 100 100 100 0`, `playing 0`, `app NAME` or `quit`. Levels are percent, 0 to 200. `zenith-stems restore` stops a running mixer and puts the volume back.

## If something goes wrong

- The app's volume is written to `volume.txt` before it is touched. It is put back when the mixer stops, and also when the mixer is killed.
- One mixer runs at a time; a new one stops the old one.
- Linux: `zenith-stems restore` moves the app back and removes the silent output. The player runs it at start if something was left over.

## Limits (Windows)

- You hear the song 1.3 s after the app plays it, so pictures and videos do not match.
- The original leaks through at -46 dB.
- Very quiet passages (peaks under about -40 dBFS) may drop out, because Windows hands over silence there.
- Not tested yet with Spotify itself, only with stand-in players; and only with one graphics card and one sound output.

## Limits (Linux)

- You hear the song about 4.5 s after the app plays it; skips and pauses in the app take that long to be heard.
- A new stream of the app can be heard directly for up to 0.4 s before it is moved.
- A computer that needs more than 1.6 s for one step gets "too slow" and no mixer.
- Not tested with Spotify itself or on real sound hardware; only with stand-in players and silent outputs.

## Licences

The split follows [stemflow](https://github.com/rabbiveesh/stemflow) (MIT). The network and its weights are [Demucs](https://github.com/facebookresearch/demucs) by Meta (MIT). ONNX Runtime is MIT; DirectML has Microsoft's own terms. The texts are in [`licenses/`](../licenses).
