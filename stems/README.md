# Stem mixer

Turns the drums, bass, vocals or the rest of a song down while an app plays it. Windows only. It is the engine behind the mixer button in the T3 Code music player, and it also works by itself from a terminal.

## How it works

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

## Install

```powershell
powershell -ExecutionPolicy Bypass -File install.ps1 -Model path\to\htdemucs-live.onnx
```

This needs Rust and the Visual Studio C++ build tools. It downloads ONNX Runtime and DirectML from NuGet, checks their hashes, and puts everything in `%LOCALAPPDATA%\t3-zenith\stems`. The model (95 MB) is not in the repo; `tools/export.py` makes it, and its first lines say how. To remove the mixer, turn it off and delete that folder.

## Use without T3 Code

```
zenith-stems run --app spotify --levels 100 100 100 0
```

Then type `vocals 50`, `levels 100 100 100 0`, `playing 0`, `app NAME` or `quit`. Levels are percent, 0 to 200. `zenith-stems restore` stops a running mixer and puts the volume back.

## If something goes wrong

- The app's volume is written to `volume.txt` before it is touched. It is put back when the mixer stops, and also when the mixer is killed.
- One mixer runs at a time; a new one stops the old one.

## Limits

- You hear the song 1.3 s after the app plays it, so pictures and videos do not match.
- The original leaks through at -46 dB.
- Very quiet passages (peaks under about -40 dBFS) may drop out, because Windows hands over silence there.
- Not tested yet with Spotify itself, only with stand-in players; and only with one graphics card and one sound output.

## Licences

The split follows [stemflow](https://github.com/rabbiveesh/stemflow) (MIT). The network and its weights are [Demucs](https://github.com/facebookresearch/demucs) by Meta (MIT). ONNX Runtime is MIT; DirectML has Microsoft's own terms. The texts are in [`licenses/`](../licenses).
