import { BUILT_IN_SCENES, DEFAULT_ACCENT, parseLook, type Look, type UserScene } from "./looks";

/** Under the machine's Scratch folder. Every folder in it is one wallpaper. */
export const WALLPAPERS_FOLDER = "wallpapers";
export const SETTINGS_FILE = "wallpaper.json";
export const SCENE_FILE = "scene.js";
const ID_PREFIX = "folder:";
const PICTURE = /^(background|picture|wallpaper)\.(png|jpe?g|webp|gif)$/i;
const IMAGE = /\.(png|jpe?g|webp|gif)$/i;
const SOUND = /\.(mp3|ogg|wav|m4a|flac)$/i;
export const MAX_DECALS = 24;

export const folderId = (name: string): string => `${ID_PREFIX}${name}`;
export const isFromFolder = (id: string): boolean => id.startsWith(ID_PREFIX);
export const folderNameOf = (id: string): string => id.slice(ID_PREFIX.length);

/** What one wallpaper folder holds, before its pictures are loaded. */
export interface FolderContents {
  readonly name: string;
  /** The text of `wallpaper.json`, empty without one. */
  readonly settings: string;
  readonly code: string | null;
  readonly files: readonly string[];
}

export const pictureOf = (files: readonly string[]): string | undefined =>
  files.find((file) => PICTURE.test(file));

/** Every other picture is handed to the scene by its file name. */
export const decalsOf = (files: readonly string[]): readonly string[] =>
  files.filter((file) => IMAGE.test(file) && !PICTURE.test(file)).slice(0, MAX_DECALS);

/** A sound file the scene asked for, if the folder has it. */
export const soundOf = (files: readonly string[], name: string): string | undefined =>
  files.find((file) => file === name && SOUND.test(file));

/** A folder is a wallpaper once it has something to show. */
export const isWallpaper = ({ settings, code, files }: FolderContents): boolean =>
  settings !== "" || code !== null || pictureOf(files) !== undefined;

function settingsOf(raw: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === "object" && value !== null ? { ...value } : {};
  } catch {
    // Broken settings must not hide the wallpaper.
    return {};
  }
}

/** The look a folder asks for; without settings of its own it gets the usual ones. */
export function lookOfFolder(contents: FolderContents): Look {
  const id = folderId(contents.name);
  const settings = settingsOf(contents.settings);
  const picture = pictureOf(contents.files);
  const { image: _image, scene, ...rest } = settings;
  return {
    ...parseLook({
      tone: DEFAULT_ACCENT,
      ...rest,
      name: typeof settings.name === "string" && settings.name ? settings.name : contents.name,
      id,
      ...(contents.code !== null ? { scene: id } : typeof scene === "string" ? { scene } : {}),
      ...(picture === undefined ? {} : { image: `${id}/${picture}` }),
    })!,
    folder: contents.settings,
  };
}

/**
 * Puts the found folders among the user's looks. Changes made in the app stay until the folder's
 * settings change; a folder that is gone takes its look with it.
 */
export function mergeFolders(
  now: { readonly looks: readonly Look[]; readonly scenes: readonly UserScene[] },
  found: readonly FolderContents[],
): { readonly looks: readonly Look[]; readonly scenes: readonly UserScene[] } {
  const fresh = new Map(found.map((contents) => [folderId(contents.name), lookOfFolder(contents)]));
  const kept = now.looks.flatMap((look) => {
    if (!isFromFolder(look.id)) return [look];
    const next = fresh.get(look.id);
    fresh.delete(look.id);
    if (next === undefined) return [];
    const same = look.folder === next.folder;
    return [same ? { ...look, image: next.image, scene: next.scene } : next];
  });
  const scenes = found.flatMap(({ name, code }) =>
    code === null ? [] : [{ id: folderId(name), name, code }],
  );
  return {
    looks: [...kept, ...fresh.values()],
    scenes: [...now.scenes.filter(({ id }) => !isFromFolder(id)), ...scenes],
  };
}

/** The `wallpaper.json` for a look. */
export function settingsFor(look: Look): string {
  const { id: _id, folder: _folder, image: _image, scene, ...rest } = look;
  const builtIn = BUILT_IN_SCENES.some((known) => known === scene);
  return `${JSON.stringify({ ...rest, ...(builtIn ? { scene } : {}) }, null, 2)}\n`;
}

/** A folder name Windows, macOS and Linux all accept. */
export const safeFolderName = (name: string): string =>
  name
    .replace(/[<>:"/\\|?*]/g, "")
    .replace(/[. ]+$/, "")
    .trim() || "Wallpaper";

export const FOLDER_GUIDE = `# Wallpapers

Every folder in here is one wallpaper. Paste a folder in, go back to T3 Code, and it is listed in
Settings, Appearance, Wallpaper. Remove the folder to remove the wallpaper.

    My wallpaper/
      background.png    the picture (png, jpg, webp or gif), optional
      scene.js          what moves in front of it, optional
      wallpaper.json    name, colors and sliders, optional
      song.mp3          sound for scene.js (mp3, ogg, wav, m4a or flac), optional
      planet.png        any other picture: scene.js gets it as stage.images["planet.png"]

## wallpaper.json

All parts are optional.

    {
      "name": "My wallpaper",
      "tone": "#4e707f",
      "accent": "#d98a3d",
      "dim": 0.3,
      "shade": 0.5,
      "strength": 0.4,
      "sidebar": 0.45,
      "sidebarStyle": "glass",
      "scene": "koi",
      "command": "moon"
    }

With "command", typing /moon in the message box shows this wallpaper, and typing it again goes back
to the one before. Use small letters, numbers and dashes.

"sidebarStyle" is dark, blur, glass or frost. "scene" is koi, koi2, snow or hole, and is only used
without a scene.js. The easiest way to get this file is "Save as folder" in the settings.

## scene.js

    return {
      frame(dt, time) {
        const { ctx, width, height, images } = stage;
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(images["planet.png"], width / 2 + Math.cos(time) * 200, height / 2);
      },
      move(x, y) {},   // the pointer moved
      press(x, y) {},  // left click on open space
      feed(x, y) {},   // right click on open space
      keys: ["KeyF", "KeyJ"],
      key(code, down) {},  // one of these keys, after a click on the wallpaper
    };

Sound: stage.sound.play("song.mp3", { loop: true, volume: 0.8 }) and stage.sound.stop("song.mp3").
stage.sound.time("song.mp3") is the position in seconds, to stay on the beat, and stage.sound.level
is how loud it is now, from 0 to 1. The volume button beside the wallpaper button is for all sound.

A scene runs closed off from T3 Code: it can draw and follow the pointer, but it cannot read your
files, your chats or the network. Still, only add wallpapers from people you trust.
`;
