"""Turns one picture into an animated ASCII profile by stretching it.

  python ascii_profile.py duck.png              writes the folder duck-profile beside it
  python ascii_profile.py duck.png --head 0.97,0.04   the corner the emotion marks sit on
  python ascii_profile.py duck.png --play       also plays it in the terminal
  python ascii_profile.py duck.png --install    also puts it into the drum game

Needs Python 3.9+ and Pillow (pip install pillow).
"""
import argparse
import json
import math
import sys
import time
from collections import deque
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps

GAME = Path.home() / ".t3/scratch/drum-game/sprites"
# [cheesecake] light to heavy; a brighter color gets a heavier character
RAMP = ".:-;=+*iczaehkmdbqpXZ08%&#$"
CELL = 8
# [cheesecake] anime marks beside the head, one color per letter; none of these letters may be in RAMP
MARK_COLORS = {"V": (239, 51, 64), "N": (120, 220, 255), "S": (255, 200, 61), "L": (255, 92, 138), "Q": (108, 197, 255), "W": (255, 255, 255)}
ANGER = ("  V   V  ", "VVV   VVV", "         ", "VVV   VVV", "  V   V  ")
NOTE = ("  NNNN", "  N  N", "NNN NN", "NNN NN")
SPARKLE = ("   S   ", "  SSS  ", "SSSSSSS", "  SSS  ", "   S   ")
HEART = (" LL LL ", "LLLLLLL", " LLLLL ", "   L   ")
DROP = ("  Q  ", " QQQ ", "QQQQQ", " QQQ ")
SHOUT = ("WW WW", "WW WW", "WW WW", "     ", "WW WW")
# [cheesecake] what each state shows; states left out show nothing
MARKS = {"idle": NOTE, "miss": ANGER, "combo": SPARKLE, "jump": SHOUT, "clear": HEART, "fail": DROP}
STATES = ("idle", "miss", "combo", "hit-red", "hit-blue", "jump", "clear", "fail")


def wave(t):
    return math.sin(t * math.tau)


# [cheesecake] poses: wide, tall, lean (bottom stays put), lift and turn, for t from 0 to 1
def pose(state, t):
    w = wave(t)
    p = {"wide": 1.0, "tall": 1.0, "lean": 0.0, "lift": 0.0, "turn": 0.0}
    if state == "idle":
        p.update(wide=1 - 0.05 * w, tall=1 + 0.07 * w)
    elif state == "miss":
        p.update(wide=1.2, tall=0.66 + 0.03 * w, lean=0.05 * wave(2 * t))
    elif state == "combo":
        hop = abs(w)
        p.update(wide=1.14 - 0.26 * hop, tall=0.84 + 0.36 * hop, lean=0.2 * w, lift=0.1 * hop)
    elif state in ("hit-red", "hit-blue"):
        side = -1 if state == "hit-red" else 1
        p.update(wide=1.25 - 0.25 * t, tall=0.76 + 0.24 * t, lean=side * 0.38 * (1 - t))
    elif state == "jump":
        p.update(wide=0.92, tall=0.92, lift=0.24 * math.sin(t * math.pi), turn=360 * t)
    elif state == "clear":
        hop = abs(w)
        p.update(wide=1.18 - 0.3 * hop, tall=0.8 + 0.42 * hop, lift=0.12 * hop)
    elif state == "fail":
        p.update(wide=1.32, tall=0.46 + 0.02 * w, lean=0.1)
    return p


TIMING = {
    "idle": (8, {"beats": 2}),
    "miss": (6, {"beats": 2}),
    "combo": (8, {"beats": 2, "from": 10}),
    "hit-red": (5, {"ms": 220}),
    "hit-blue": (5, {"ms": 220}),
    "jump": (8, {"ms": 620}),
    "clear": (8, {"beats": 2}),
    "fail": (4, {"beats": 4}),
}


def clear_background(image, tolerance):
    """Empties what touches the edge and has the color of the nearest corner."""
    image = image.convert("RGBA")
    if image.getchannel("A").getextrema()[0] < 128:
        return image
    w, h = image.size
    px = image.load()
    corners = [px[x, y][:3] for x in (0, w - 1) for y in (0, h - 1)]
    plain = lambda c: any(max(abs(a - b) for a, b in zip(c, k)) <= tolerance for k in corners)
    seen = bytearray(w * h)
    queue = deque((x, y) for x in range(w) for y in (0, h - 1))
    queue.extend((x, y) for y in range(h) for x in (0, w - 1))
    while queue:
        x, y = queue.popleft()
        if not (0 <= x < w and 0 <= y < h) or seen[y * w + x]:
            continue
        seen[y * w + x] = 1
        if not plain(px[x, y][:3]):
            continue
        px[x, y] = (0, 0, 0, 0)
        queue.extend(((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)))
    return image


def load(path, tolerance):
    image = Image.open(path)
    image.seek(0)
    image = image.convert("RGBA")
    image.thumbnail((480, 480), Image.LANCZOS)
    if tolerance >= 0:
        image = clear_background(image, tolerance)
    box = image.getchannel("A").point(lambda a: 255 if a >= 128 else 0).getbbox()
    if box is None:
        sys.exit("Nothing left after removing the background. Try a lower --tolerance, or leave it out.")
    image = image.crop(box)
    # [cheesecake] even brightness and stronger color: a dull photo turns to mush in so few characters
    solid = image.getchannel("A")
    hard = solid.point(lambda a: 255 if a >= 128 else 0)
    hue, strength, value = image.convert("RGB").convert("HSV").split()
    value = Image.blend(value, ImageOps.equalize(value, mask=hard), 0.6).point(lambda v: 44 + v * 211 // 255)
    strength = strength.point(lambda v: min(255, v * 9 // 5))
    image = Image.merge("HSV", (hue, strength, value)).convert("RGB")
    image.putalpha(solid)
    return image


def place(image, p, W, H):
    """Size and top left corner of the picture in a pose, with room for the tallest and widest."""
    wide, tall = image.size
    fit = min(W * 0.76 / wide, H * 0.72 / tall)
    if p["turn"]:
        wide = tall = math.hypot(wide, tall)
        fit = min(fit, H * 0.74 / tall)
    w, h = max(1, round(wide * fit * p["wide"])), max(1, round(tall * fit * p["tall"]))
    return w, h, (W - w) / 2, H - h - p["lift"] * H


def stretch(image, state, t, columns, lines):
    """One frame, one pixel per character. A character is twice as tall as it is wide."""
    p = pose(state, t)
    W, H = columns * CELL, lines * CELL * 2
    w, h, left, top = place(image, p, W, H)
    if p["turn"]:
        side = max(1, round(math.hypot(*image.size)))
        square = Image.new("RGBA", (side, side))
        square.paste(image, ((side - image.width) // 2, (side - image.height) // 2))
        image = square.rotate(-p["turn"], Image.BICUBIC)
    body = image.resize((w, h), Image.LANCZOS)
    k = p["lean"]
    bottom = top + h
    frame = body.transform(
        (W, H), Image.AFFINE, (1, k, -left - k * bottom, 0, 1, -top), Image.BILINEAR
    )
    if state == "miss":
        frame = Image.blend(frame, tint(frame, (210, 90, 80)), 0.35)
    if state == "fail":
        frame = Image.blend(frame, tint(frame, (96, 128, 190)), 0.45)
    return frame.resize((columns, lines), Image.BOX)


def put_mark(rows, image, state, t, head, columns, lines):
    """Puts the state's mark over the corner of the head, wherever the pose has moved it."""
    mark = MARKS.get(state)
    # [cheesecake] the idle note comes and goes
    if mark is None or (state == "idle" and t < 0.5):
        return rows
    p = pose(state, t)
    W, H = columns * CELL, lines * CELL * 2
    w, h, left, top = place(image, p, W, H)
    y = top + h * head[1]
    x = left + w * head[0] + p["lean"] * (top + h - y)
    if p["turn"]:
        x, y = left + w * 0.85, top + h * 0.15
    wide, tall = len(mark[0]), len(mark)
    bob = int(t * 4) % 2
    x0 = min(columns - wide, max(0, round(x / CELL - wide / 2)))
    y0 = min(lines - tall, max(0, round(y / (CELL * 2) - tall / 2) - bob))
    out = [list(row) for row in rows]
    for j, line in enumerate(mark):
        for i, letter in enumerate(line):
            if letter != " ":
                out[y0 + j][x0 + i] = letter
    return ["".join(row) for row in out]


def tint(image, color):
    flat = Image.merge("RGB", [image.convert("L").point(lambda v, c=c: v * c // 160) for c in color])
    flat.putalpha(image.getchannel("A"))
    return flat


def palette_of(frames, count):
    """The few colors all frames share, and the character of each."""
    pixels = [p[:3] for f in frames for row in [f.load()] for y in range(f.height)
              for p in (row[x, y] for x in range(f.width)) if p[3] >= 128]
    strip = Image.new("RGB", (len(pixels), 1))
    strip.putdata(pixels)
    small = strip.quantize(count, Image.MEDIANCUT, kmeans=2)
    flat = small.getpalette()[: 3 * count]
    colors = sorted({tuple(flat[i : i + 3]) for i in {c for _, c in small.getcolors()} for i in [i * 3]},
                    key=lambda c: 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2])
    step = (len(RAMP) - 1) / max(1, len(colors) - 1)
    return {RAMP[round(i * step)]: color for i, color in enumerate(colors)}


def to_text(frame, palette):
    near = {}
    rows = []
    px = frame.load()
    for y in range(frame.height):
        row = ""
        for x in range(frame.width):
            *color, alpha = px[x, y]
            if alpha < 128:
                row += " "
                continue
            key = tuple(color)
            if key not in near:
                near[key] = min(palette, key=lambda m: sum((a - b) ** 2 for a, b in zip(palette[m], key)))
            row += near[key]
        # [cheesecake] full width on every line, so all frames are the same size
        rows.append(row)
    return rows


def write(folder, animations, palette, columns):
    folder.mkdir(parents=True, exist_ok=True)
    config_path = folder / "config.json"
    config = json.loads(config_path.read_text("utf-8")) if config_path.exists() else {}
    colors = {mark: "#%02x%02x%02x" % color for mark, color in palette.items()}
    for state, frames in animations.items():
        (folder / state).mkdir(exist_ok=True)
        for i, rows in enumerate(frames, 1):
            text = "\n".join(row.rstrip() for row in rows)
            (folder / state / f"{i}.txt").write_text(text + "\n", "utf-8", newline="\n")
        config[state] = {"frames": len(frames), **TIMING[state][1], "colors": colors}
    config_path.write_text(json.dumps(config, indent=2) + "\n", "utf-8")


def preview(path, animations, palette, columns, lines):
    """A GIF of every state in turn, drawn with the characters."""
    from PIL import ImageFont

    font = None
    for name in ("consolab.ttf", "consola.ttf", "DejaVuSansMono-Bold.ttf", "Menlo.ttc"):
        try:
            font = ImageFont.truetype(name, 13)
            break
        except OSError:
            continue
    font = font or ImageFont.load_default()
    shots = []
    for state, frames in animations.items():
        for rows in frames * (1 if "ms" in TIMING[state][1] else 2):
            shot = Image.new("RGB", (columns * 7, lines * 14 + 18), (14, 16, 22))
            draw = ImageDraw.Draw(shot)
            draw.text((6, 2), state, font=font, fill=(150, 156, 170))
            for y, row in enumerate(rows):
                for x, mark in enumerate(row):
                    if mark != " ":
                        color = palette[mark]
                        at = (x * 7, y * 14 + 18)
                        draw.rectangle((*at, at[0] + 6, at[1] + 13), fill=tuple(c * 3 // 4 for c in color))
                        draw.text(at, mark, font=font, fill=color)
            shots.append(shot)
    shots[0].save(path, save_all=True, append_images=shots[1:], duration=110, loop=0)


def play(animations, palette):
    paint = {m: "\x1b[38;2;%d;%d;%dm%s" % (*c, m) for m, c in palette.items()}
    if sys.platform == "win32":
        import os

        os.system("")  # [cheesecake] turns on colors in the old Windows console
    print("\x1b[2J\x1b[?25l", end="")
    try:
        for state, frames in animations.items():
            for rows in frames * 2:
                body = "\n".join("".join(paint.get(m, m) for m in row) for row in rows)
                print(f"\x1b[H\x1b[0m{state:<10}\n{body}\x1b[0m", flush=True)
                time.sleep(0.1)
    except KeyboardInterrupt:
        pass
    finally:
        print("\x1b[0m\x1b[?25h")


def spot_of(text):
    try:
        x, y = (float(part) for part in text.split(","))
    except ValueError:
        raise argparse.ArgumentTypeError("two numbers from 0 to 1, such as 0.5,0.3")
    if not (0 <= x <= 1 and 0 <= y <= 1):
        raise argparse.ArgumentTypeError("two numbers from 0 to 1, such as 0.5,0.3")
    return x, y


def main():
    parse = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parse.add_argument("picture", type=Path)
    parse.add_argument("--out", type=Path, help="folder to write (default: <picture>-profile)")
    parse.add_argument("--columns", type=int, default=88, help="characters across (default 88)")
    parse.add_argument("--lines", type=int, default=44, help="lines down (default 44)")
    parse.add_argument("--colors", type=int, default=20,
                       help=f"number of colors, 2 to {len(RAMP)} (default 20)")
    parse.add_argument("--head", type=spot_of, default=(0.97, 0.04), metavar="X,Y",
                       help="the corner the marks sit on: across and down, 0 to 1 (default 0.97,0.04)")
    parse.add_argument("--no-marks", action="store_true", help="leave the emotion marks out")
    parse.add_argument("--tolerance", type=int, default=-1,
                       help="remove a plain background: how close to the corner color counts, such as 24 "
                       "(default: keep the whole picture)")
    parse.add_argument("--states", nargs="+", choices=STATES, default=STATES, metavar="STATE",
                       help="only these: " + ", ".join(STATES))
    parse.add_argument("--play", action="store_true", help="play the result in the terminal")
    parse.add_argument("--install", action="store_true", help=f"also write into {GAME}")
    parse.add_argument("--force", action="store_true", help="replace animations that are already there")
    args = parse.parse_args()
    if not 2 <= args.colors <= len(RAMP) or not 16 <= args.columns <= 200 or not 8 <= args.lines <= 100:
        parse.error(f"--colors 2 to {len(RAMP)}, --columns 16 to 200, --lines 8 to 100")
    if not args.picture.is_file():
        parse.error(f"no such picture: {args.picture}")

    out = args.out or args.picture.with_name(args.picture.stem + "-profile")
    folders = [out] + ([GAME] if args.install else [])
    taken = [str(f / s) for f in folders for s in args.states if (f / s).exists() and any((f / s).iterdir())]
    if taken and not args.force:
        sys.exit("Already there:\n  " + "\n  ".join(taken) + "\nUse --force to replace the frames.")

    try:
        image = load(args.picture, args.tolerance)
    except OSError as error:
        sys.exit(f"Cannot read {args.picture}: {error}")
    # one-time animations end on their last frame, loops come back to the first
    small = {}
    for state in args.states:
        count, timing = TIMING[state]
        last = count - 1 if "ms" in timing else count
        small[state] = [stretch(image, state, i / last, args.columns, args.lines) for i in range(count)]
    palette = palette_of([f for frames in small.values() for f in frames], args.colors)
    animations = {}
    for state, frames in small.items():
        last = len(frames) - 1 if "ms" in TIMING[state][1] else len(frames)
        rows = [to_text(frame, palette) for frame in frames]
        if not args.no_marks:
            rows = [put_mark(each, image, state, i / last, args.head, args.columns, args.lines)
                    for i, each in enumerate(rows)]
        animations[state] = rows
    if not args.no_marks:
        palette.update(MARK_COLORS)
    for folder in folders:
        write(folder, animations, palette, args.columns)
        print(f"Wrote {sum(map(len, animations.values()))} frames to {folder}")
    preview(out / "preview.gif", animations, palette, args.columns, args.lines)
    print(f"Preview: {out / 'preview.gif'}")
    if args.play:
        play(animations, palette)


if __name__ == "__main__":
    main()
