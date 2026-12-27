# Wallpaper engine

Pictures, color styles and moving, interactive scenes behind T3 Code. The settings are in **Settings → Appearance → Wallpaper**; the picture button at the bottom of the sidebar switches between saved looks.

![Wallpaper settings](images/wallpaper-settings.jpg)

## A look

| Setting | What it does |
|---|---|
| Picture | PNG, JPEG, GIF or WebP up to 25 MB, or the theme's own picture. Drag it in the preview or use the arrow keys. Photos over 3840 px are made smaller |
| Zoom, Faint, Blur, Dim | Size, fade into the background color, softness, darkness |
| Text fade | A dark band behind the text in the middle, fading out to both sides |
| Tone, Button color | Tints the picture; colors buttons and links |
| Panels | Plain, Blur, Clear glass or Frosted glass, each with an opacity |
| Moving scene | Snow, Koi pond, Black hole, or your own |

Looks morph into each other for one second. "Theme only" switches the engine off.

## Panels

With **All panels match** on, the sidebar, the right side and the message box share one style and opacity. Turn it off to set each of the three. The preview in the settings shows the change at once. The bend at the edge of the two glass styles is Chromium only; elsewhere the panel only blurs.

## Scenes

| Scene | Pointer | Left click | Right click |
|---|---|---|---|
| Snow | Blows flakes away and digs through the drifts | A burst of snow | – |
| Koi pond | – | The cat's paw; the koi flee | Food; the koi race to it |
| Black hole | – | The disk flares and the hole pulses | Drops a thing into the hole |

Clicks only count on empty space, never on text, buttons or panels. Typing `/koi` in a message box adds one koi: to the pond if it is showing, otherwise over whatever is on screen.

**Frame rate** sets how often every scene draws: Automatic, or 10, 15, 24, 30, 45, 60 or 120 frames a second. A higher rate is smoother and uses more power.

## Black hole

A black hole drawn in ASCII letters. A right click on empty space drops something in: what you copied last (a picture or text) and a random planet take turns. With nothing copied, or when the clipboard cannot be read, only planets come. The thing is stretched, pulled apart and swallowed. Long text is cut at 220 characters. With reduced motion, nothing drops.

> **Privacy:** what is on your clipboard is shown on screen for a few seconds. Do not right-click the wallpaper while sharing your screen if you have copied a password or anything private.

## Wallpaper folders

Each folder in `~/.t3/scratch/wallpapers/` is one wallpaper. Paste a folder in, go back to T3 Code, and it is listed in the settings. Remove the folder to remove the wallpaper. **Open wallpapers folder** in the settings creates it, and **Save as folder** writes the shown look into it.

```
wallpapers/
  Rising dots/
    wallpaper.json    name, colors and sliders
    scene.js          what moves in front
    background.png    the picture
    planet.png        any other picture, for scene.js
    song.mp3          any sound, for scene.js
```

All files are optional, but a folder needs at least one of `wallpaper.json`, `scene.js` or a picture.

- The picture is named `background`, `picture` or `wallpaper`, as png, jpg, jpeg, webp or gif.
- Other pictures (up to 24) reach the scene as `stage.images["planet.png"]`.
- At most 40 folders are read.
- `name` is the folder name if not set. `tone` and `accent` are `#rrggbb`.
- Numbers: `x`, `y` (0 to 100), `zoom` (1 to 4), `dim` (0 to 0.9), `shade`, `faint` (0 to 0.95), `blur` (0 to 40), `strength`, `sidebar`, `right`, `box` (0 to 1). A number out of range is pulled back into it.
- `sidebarStyle`, `rightStyle` and `boxStyle` are `dark` (Plain), `blur`, `glass` or `frost`. The right side and message box values are used only with `"ownPanels": true`.
- `command` (such as `"moon"`) adds `/moon` to the message box: it shows the wallpaper, and typing it again goes back. Names of T3 Code's own commands are ignored.
- `scene` is `snow`, `koi` or `hole`. A `scene.js` in the folder replaces it.
- Changes made in the app stay until `wallpaper.json` changes.

`wallpaper.json`:

```json
{
  "name": "Rising dots",
  "tone": "#4e707f",
  "accent": "#d98a3d",
  "dim": 0.3,
  "ownPanels": true,
  "sidebar": 0.45,
  "sidebarStyle": "frost",
  "right": 0.6,
  "rightStyle": "blur",
  "box": 0.7,
  "boxStyle": "glass"
}
```

`scene.js`:

```js
const dots = [];

return {
  frame(dt) {
    const { ctx, width, height, accent } = stage;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = accent;
    for (const dot of dots) {
      dot.y -= 40 * dt;
      ctx.fillRect(dot.x, dot.y, 4, 4);
    }
    while (dots.length > 0 && dots[0].y < 0) dots.shift();
  },
  press(x, y) {
    dots.push({ x, y });
  },
};
```

A scene from a folder runs in the same sandbox as one you write in the app. Only add wallpapers from people you trust.

## Write your own

Choose **Moving scene → Write your own…**. The code gets `stage` and returns what it reacts to:

```js
return {
  frame(dt, time) {},   // about 30 times a second, or the Frame rate setting
  move(x, y, dx, dy) {},
  press(x, y) {},       // left click on empty space
  feed(x, y) {},        // right click on empty space
  keys: ["KeyF", "KeyJ"], // heard after a click on the wallpaper, until a click elsewhere
  key(code, down) {},
  resize() {}, recolor() {}, stop() {},
  rate: () => 30,       // return less while the scene is calm
};
```

`stage` has `ctx` (canvas 2D, in CSS pixels), `width`, `height`, `dark`, `accent`, `images` (from a wallpaper folder) and `still` (reduced motion). See [`examples/trail.js`](examples/trail.js).

Sound files of the folder (mp3, ogg, wav, m4a) play with `stage.sound`:

| Call | What it does |
|---|---|
| `play("song.mp3", { loop, volume })` | Starts a file |
| `stop("song.mp3")` | Stops it |
| `time("song.mp3")` | Seconds played, or `null`. Move things by this and they stay on the beat |
| `level` | How loud it is now, 0 to 1 |

While something plays, a volume button is in the sidebar's bottom row. The preview in the settings is silent.

Your code runs in a sandboxed frame without an origin and with a policy that blocks all network access. It can draw and follow the pointer; it cannot read T3 Code, its data or your files. A scene that freezes the window is not started again until you press **Run**. Still, only load code you have read.

A built-in scene has the same shape in TypeScript: add a file beside `engine/snow.ts` and list it in `BUILT_IN` in `SceneView.tsx`.

## Load

Measured on a 1500 × 900 window in headless Edge with software graphics, as a share of one core on the main thread:

| | In front | Not in focus |
|---|---|---|
| No scene | 0.1% | 0.1% |
| Snow | about 2.5% | 0.2% |
| Koi pond | about 8% (13% before tuning) | 0.2% |

Scenes stop when T3 Code loses focus. With Frame rate on Automatic, calm koi run at 20 frames a second, and calm snow and a calm black hole at 12; all go to 30 when something happens.

While the black hole swallows things it uses 19 to 24% of one core (64% before its disk was cached; 14% when calm), with one picture or ten. Glass panels add about 0.7 ms a frame for three panels together; they took 13 to 18 ms before. Both measured in Edge on an RTX 4070 Laptop.

## Files

`apps/web/src/mods/builtin/wallpaper/engine/` (in the built T3 Code) has no React and no T3 Code in it, so it can move to another app. The rest of `wallpaper/` connects it to T3 Code. `engine/vendor/pond.js` is [ASCII Koi](https://github.com/pursurer/ascii-koi)'s own file, byte for byte (MIT), taken from commit `9bfdf52`. Its sister projects do the same thing for Codex and Claude; this is the T3 Code counterpart.

## Credits

- [Liquid Glass in the Browser](https://kube.io/blog/liquid-glass-css-svg/) and [liquid-glass](https://github.com/archisvaze/liquid-glass) (MIT): the refraction and rim light math.
- [liquid-glass-studio](https://github.com/iyinchao/liquid-glass-studio) (MIT): idea and reference for the glass.
- [ascii](https://github.com/bas3line/ascii) (MIT): the black hole's ray table and gas rings. Its licence is in [`licenses/ascii.txt`](../licenses/ascii.txt).
