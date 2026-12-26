# Mods

Z3 Code can be extended with mods: small programs that open in the chat window with a command of
their own, or stay in a corner of the window. Three come with the app, and their source is here.

| Mod                            | Command   | Uses                                                                                   |
| ------------------------------ | --------- | -------------------------------------------------------------------------------------- |
| [Tetris](lilyfall)             | `/tetris` | `replies`: evil mode holds new replies back                                            |
| [Context Storm](context-storm) | `/touhou` | `chat`: the words of the chat are the bullets; `over`: it is played on the chat itself |
| [Koi companion](koi-buddy) | none; a corner, off at first | `events`: swims while agents work, grows with every finished reply |

## Make one

Each folder in `mods` in Scratch (`~/.t3/scratch/mods`) is one mod: a `plugin.json` and one script. Nothing has to be built or
restarted. After adding a mod, press Refresh in Settings, Mods and turn it on. After
changing its script, close the popup and open it again; turn a corner mod off and on.

Settings, Mods can also add one from a GitHub address (a repository or a folder in one, with
`plugin.json` in it) or from a zip file, and update it later. To remove a mod, delete its folder.

```json
{
  "id": "hello",
  "apiVersion": 1,
  "name": "Hello",
  "version": "1.0.0",
  "description": "Says hello in the chat window",
  "command": "hello",
  "entries": { "popup": "main.js" },
  "permissions": []
}
```

```js
// main.js
let count = z3.saved?.count ?? 0;
const button = document.createElement("button");
button.className = "z3-button";
button.textContent = "Clicked " + count;
button.onclick = () => {
  count += 1;
  button.textContent = "Clicked " + count;
  z3.save({ count });
};
z3.root.append(button);
```

A mod can also stay in a corner of the window for as long as it is on, where the user can drag it:
`"entries": { "corner": "main.js" }`, with `"size": [120, 120]`, each side from 40 to 240. It may
have a popup, a corner or both. Without a popup it has no `command`.

`settings` are choices that the app draws under the mod:

```text
"settings": [
  { "key": "loud", "label": "Loud", "type": "switch", "default": false },
  { "key": "speed", "label": "Speed", "type": "range", "min": 1, "max": 9, "step": 1, "default": 5 },
  { "key": "coat", "label": "Coat", "type": "choice", "default": "red",
    "options": [{ "value": "red", "label": "Red" }, { "value": "blue", "label": "Blue" }] }
]
```

The script runs in a sealed frame: it cannot see your chats, files, accounts or other mods, and its
network requests are blocked. It has this:

| Name | What it does |
|---|---|
| `z3.root` | The element to draw in |
| `z3.look` | `light`, `reducedMotion`, `style` (`ascii` or `blocks`), `holding` |
| `z3.on("look", f)` | Calls `f` when any of these change |
| `z3.on("pause", f)` | Calls `f` when the user looks elsewhere |
| `z3.saved`, `z3.save(value)` | What the mod keeps, up to 100 KB as JSON |
| `z3.settings`, `z3.on("settings", f)` | What the user chose, by key; `f` runs after a change |
| `z3.agents`, `z3.on("agents", f)` | How many agents are `working` and `waiting` for the user; needs the `events` permission |
| `z3.on("event", f)` | Calls `f({ type })` when an agent `started`, `finished`, `failed` or is `waiting`; needs `events` |
| `z3.on("tap", f)` | Calls `f` when the user clicks the corner. The corner's page itself gets no clicks |
| `z3.sound()` | `{ context, out }` for Web Audio; follows the app's volume |
| `z3.playing(true)` | Lets the wallpaper rest while the mod is busy |
| `z3.chat` | This chat's messages when it was opened, the newest last, as `{ role, text }` with the role `user` or `assistant`; needs the `chat` permission, otherwise empty |
| `z3.earn(points)` | Shows that many characters of held replies; needs the `replies` permission |
| `z3.scroll(speed)` | Scrolls the chat behind the popup towards its first message, in pixels a second, up to 2000; `0` rests; needs `"over": true` |
| `z3.above` | How many pixels of the chat are still above; `0` without `"over": true` |
| `z3.close()` | Closes the popup |

Pictures and sounds go into the script as `data:` addresses. A script can be up to 1 MB. Colors:
`var(--foreground)`, `--muted-foreground`, `--border`, `--popover`, `--primary`. Classes:
`z3-card`, `z3-button` (with `data-kind="outline"` or `"ghost"`). `"styles": true` in
`plugin.json` adds the ASCII / Blocks switch, `"tall": true` gives the popup the chat's full height.
`"over": true` takes the window away: what the mod draws lies on the chat itself, which stays visible
wherever the mod leaves its page empty. Closing it puts the chat back where it was.

A mod with the id of one that comes with the app takes its place.

## The mods in this folder

They are written in TypeScript. `node build.mjs`, or `node build.mjs lilyfall` for one, checks each
`plugin.json` and bundles the mod into the web app's `public/mods`. It expects the T3 Code checkout
beside this repository. [`z3.d.ts`](z3.d.ts) has the types of `z3`. Tests: `node --test
src/logic.test.ts` in the mod's folder.

## Limits

- The seal is the browser's sandbox. A mod can still try to open another page in its own frame; the
  app then stops it, but that one request has been sent.
- All mods share one process, so a mod stuck in an endless loop stops the other open mods too. The app
  itself keeps running, and "Start again" brings a mod back.
- A mod can be a popup, a corner or both. Other places are on the to-do list.
- An installed mod has a script and nothing beside it: pictures and sounds go inside the script.
