import { resolveAssetUrl } from "@t3tools/client-runtime/state/assets";
import {
  executeAtomQuery,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { create } from "zustand";

import { appAtomRegistry } from "../../../rpc/atomRegistry";
import { assetEnvironment } from "../../../state/assets";
import { projectEnvironment } from "../../../state/projects";
import { shellEnvironment } from "../../../state/shell";
import { smallBitmap } from "./engine/clipboard";
import {
  decalsOf,
  FOLDER_GUIDE,
  folderId,
  folderNameOf,
  isWallpaper,
  mergeFolders,
  pictureOf,
  safeFolderName,
  SCENE_FILE,
  SETTINGS_FILE,
  settingsFor,
  soundOf,
  WALLPAPERS_FOLDER,
  type FolderContents,
} from "./folderFormat";
import { applyFolders, useWallpaper, type Look } from "./looks";

const MOST_FOLDERS = 40;
const MAX_FILE_BYTES = 60_000_000;
const DECAL_SIDE = 2048;

export interface FolderTarget {
  readonly environmentId: EnvironmentId;
  /** The machine's Scratch folder. */
  readonly root: string;
  readonly httpBaseUrl: string;
}

/** Whether T3 Code itself runs on Windows. */
export const onWindows = ({ root }: Pick<FolderTarget, "root">) => root.includes("\\");

export type SceneImages = Readonly<Record<string, ImageBitmap>>;

interface FoldersState {
  readonly target: FolderTarget | null;
  /** Object URLs of backgrounds, by `image` of a look. */
  readonly pictures: Readonly<Record<string, string>>;
  /** Pictures for `scene.js`, by scene id. Missing until they are loaded. */
  readonly images: Readonly<Record<string, SceneImages>>;
}

export const useFolders = create<FoldersState>(() => ({ target: null, pictures: {}, images: {} }));

const QUERY = { label: "Read wallpapers folder", reportFailure: false, refresh: true } as const;

async function list(target: FolderTarget, directoryPath: string) {
  const result = await executeAtomQuery(
    appAtomRegistry,
    projectEnvironment.listEntries({
      environmentId: target.environmentId,
      input: { cwd: target.root, directoryPath },
    }),
    QUERY,
  );
  return result._tag === "Success" ? result.value.entries : null;
}

/** Names in a folder of Scratch, `null` if it is not there. */
async function listNames(target: FolderTarget, path: string, wanted: "file" | "directory") {
  const entries = await list(target, path);
  return entries?.flatMap((entry) => (entry.kind === wanted ? [nameOf(entry.path)] : [])) ?? null;
}
export const listFiles = (target: FolderTarget, path: string) => listNames(target, path, "file");
export const listFolders = (target: FolderTarget, path: string) =>
  listNames(target, path, "directory");

export async function readText(target: FolderTarget, relativePath: string): Promise<string | null> {
  const result = await executeAtomQuery(
    appAtomRegistry,
    projectEnvironment.readFile({
      environmentId: target.environmentId,
      input: { cwd: target.root, relativePath, allowMissing: true },
    }),
    QUERY,
  );
  if (result._tag === "Failure" || result.value.truncated || result.value.exists === false) {
    return null;
  }
  return result.value.contents;
}

const nameOf = (path: string) => path.replaceAll("\\", "/").split("/").at(-1)!;

/** `null` if the wallpapers folder is not there or cannot be read. */
async function readFolders(target: FolderTarget): Promise<FolderContents[] | null> {
  const entries = await list(target, WALLPAPERS_FOLDER);
  if (entries === null) return null;
  const names = entries.flatMap(({ path, kind }) => (kind === "directory" ? [nameOf(path)] : []));
  const found = await Promise.all(
    names.slice(0, MOST_FOLDERS).map(async (name) => {
      const path = `${WALLPAPERS_FOLDER}/${name}`;
      const inside = await list(target, path);
      if (inside === null) return null;
      const files = inside.flatMap((entry) => (entry.kind === "file" ? [nameOf(entry.path)] : []));
      const text = (file: string) =>
        files.includes(file) ? readText(target, `${path}/${file}`) : Promise.resolve(null);
      const [settings, code] = await Promise.all([text(SETTINGS_FILE), text(SCENE_FILE)]);
      return { name, files, code, settings: settings ?? "" };
    }),
  );
  // A folder that is being written or renamed now must not count as removed.
  const read = found.filter((folder) => folder !== null);
  return read.length === found.length ? read.filter(isWallpaper) : null;
}

const loaded = new Map<string, { readonly revision: string; readonly blob: Blob }>();

/** The file's bytes; the same `Blob` as before while the file did not change. */
export async function readBytes(
  target: FolderTarget,
  path: string,
  /** Needed for files that are not pictures, sounds or videos. */
  disposition?: "attachment",
): Promise<Blob | null> {
  const minted = await executeAtomQuery(
    appAtomRegistry,
    assetEnvironment.createUrl({
      environmentId: target.environmentId,
      input: {
        resource: {
          _tag: "draft-workspace-file",
          cwd: target.root,
          path,
          ...(disposition && { disposition }),
        },
      },
    }),
    QUERY,
  );
  if (minted._tag === "Failure") return null;
  const { relativeUrl, fileRevision } = minted.value;
  const revision = fileRevision ?? relativeUrl;
  const known = loaded.get(path);
  if (known?.revision === revision) return known.blob;
  const url = resolveAssetUrl(target.httpBaseUrl, relativeUrl);
  const response = url === null ? null : await fetch(url).catch(() => null);
  if (!response?.ok) return null;
  if (Number(response.headers.get("content-length")) > MAX_FILE_BYTES) {
    await response.body?.cancel();
    return null;
  }
  const blob = await response.blob();
  loaded.set(path, { revision, blob });
  return blob;
}

const folderFiles = new Map<string, readonly string[]>();

/** A sound file beside a folder's `scene.js`, read when the scene first plays it. */
export async function readSceneSound(sceneId: string, name: string): Promise<ArrayBuffer | null> {
  const { target } = useFolders.getState();
  const file = soundOf(folderFiles.get(sceneId) ?? [], name);
  if (target === null || file === undefined) return null;
  const path = `${WALLPAPERS_FOLDER}/${folderNameOf(sceneId)}/${file}`;
  const blob = await readBytes(target, path);
  loaded.delete(path);
  return blob === null ? null : await blob.arrayBuffer();
}

const shownBlobs = new Map<string, Blob>();
const sceneBlobs = new Map<string, readonly (Blob | null)[]>();

async function loadPicture(target: FolderTarget, folder: string, file: string): Promise<void> {
  const key = `${folderId(folder)}/${file}`;
  const blob = await readBytes(target, `${WALLPAPERS_FOLDER}/${folder}/${file}`);
  if (blob === null || shownBlobs.get(key) === blob) return;
  shownBlobs.set(key, blob);
  const old = useFolders.getState().pictures[key];
  useFolders.setState(({ pictures }) => ({
    pictures: { ...pictures, [key]: URL.createObjectURL(blob) },
  }));
  if (old !== undefined) URL.revokeObjectURL(old);
}

async function loadSceneImages(
  target: FolderTarget,
  folder: string,
  files: readonly string[],
): Promise<void> {
  const id = folderId(folder);
  const blobs = await Promise.all(
    files.map((file) => readBytes(target, `${WALLPAPERS_FOLDER}/${folder}/${file}`)),
  );
  const before = sceneBlobs.get(id);
  if (before?.length === blobs.length && before.every((blob, i) => blob === blobs[i])) return;
  const bitmaps = await Promise.all(
    blobs.map((blob) => (blob === null ? null : smallBitmap(blob, DECAL_SIDE).catch(() => null))),
  );
  sceneBlobs.set(id, blobs);
  const images = Object.fromEntries(
    files.flatMap((file, i) => (bitmaps[i] ? [[file, bitmaps[i]] as const] : [])),
  );
  const old = useFolders.getState().images[id];
  useFolders.setState((state) => ({ images: { ...state.images, [id]: images } }));
  for (const bitmap of Object.values(old ?? {})) bitmap.close();
}

/** Lets go of what belongs to folders that are gone. A running scene has its own copies. */
function forget(kept: ReadonlySet<string>): void {
  const { pictures, images } = useFolders.getState();
  const isKept = (key: string) => kept.has(key.split("/")[0]!);
  const gone = [...Object.keys(pictures), ...Object.keys(images)].filter((key) => !isKept(key));
  if (gone.length === 0) return;
  useFolders.setState({
    pictures: Object.fromEntries(Object.entries(pictures).filter(([key]) => isKept(key))),
    images: Object.fromEntries(Object.entries(images).filter(([key]) => isKept(key))),
  });
  for (const key of gone) {
    if (pictures[key] !== undefined) URL.revokeObjectURL(pictures[key]);
    for (const image of Object.values(images[key] ?? {})) image.close();
    shownBlobs.delete(key);
    sceneBlobs.delete(key);
  }
  for (const path of loaded.keys()) {
    if (!kept.has(folderId(path.split("/")[1]!))) loaded.delete(path);
  }
}

let scanning: Promise<number | null> | null = null;

/** Reads the wallpapers folder again; answers how many wallpapers it has, `null` without a folder. */
export function scanFolders(): Promise<number | null> {
  const { target } = useFolders.getState();
  if (target === null) return Promise.resolve(null);
  scanning ??= (async () => {
    const found = await readFolders(target);
    if (found === null) return null;
    applyFolders(mergeFolders(useWallpaper.getState(), found));
    folderFiles.clear();
    for (const { name, files } of found) folderFiles.set(folderId(name), files);
    forget(new Set(found.map(({ name }) => folderId(name))));
    await Promise.all(
      found.flatMap(({ name, files, code }) => {
        const picture = pictureOf(files);
        return [
          ...(picture === undefined ? [] : [loadPicture(target, name, picture)]),
          ...(code === null ? [] : [loadSceneImages(target, name, decalsOf(files))]),
        ];
      }),
    );
    return found.length;
  })().finally(() => {
    scanning = null;
  });
  return scanning;
}

export async function writeText(
  target: FolderTarget,
  relativePath: string,
  contents: string,
): Promise<void> {
  const result = await runAtomCommand(
    appAtomRegistry,
    projectEnvironment.writeFile,
    { environmentId: target.environmentId, input: { cwd: target.root, relativePath, contents } },
    { label: "Write wallpaper", reportFailure: false },
  );
  if (result._tag === "Failure") throw squashAtomCommandFailure(result);
}

/** T3 Code only writes into folders it knows, and it knows Scratch once its project is there. */
export async function openScratch({ environmentId }: FolderTarget): Promise<void> {
  const result = await runAtomCommand(
    appAtomRegistry,
    projectEnvironment.openScratch,
    { environmentId, input: {} },
    { label: "Open Scratch", reportFailure: false },
  );
  if (result._tag === "Failure") throw squashAtomCommandFailure(result);
}

/** Opens a folder of Scratch in the system's file manager, and makes it first if needed. */
export async function openFolder(
  target: FolderTarget,
  folder = WALLPAPERS_FOLDER,
  files: Readonly<Record<string, string>> = { "README.md": FOLDER_GUIDE },
): Promise<void> {
  await openScratch(target);
  for (const [name, text] of Object.entries(files)) {
    const path = `${folder}/${name}`;
    if ((await readText(target, path)) === null) await writeText(target, path, text);
  }
  const slash = onWindows(target) ? "\\" : "/";
  const result = await runAtomCommand(
    appAtomRegistry,
    shellEnvironment.openInEditor,
    {
      environmentId: target.environmentId,
      input: {
        cwd: `${target.root}${slash}${folder.replaceAll("/", slash)}`,
        editor: "file-manager",
        position: {},
      },
    },
    { label: "Open wallpapers folder", reportFailure: false },
  );
  if (result._tag === "Failure") throw squashAtomCommandFailure(result);
}

/** Writes a look and its scene as a folder others can paste; returns the folder's name. */
export async function saveAsFolder(target: FolderTarget, look: Look): Promise<string> {
  const { scenes } = useWallpaper.getState();
  await openScratch(target);
  const there = (await list(target, WALLPAPERS_FOLDER)) ?? [];
  const taken = new Set(there.map((entry) => nameOf(entry.path).toLowerCase()));
  const base = safeFolderName(look.name);
  let name = base;
  for (let i = 2; taken.has(name.toLowerCase()); i += 1) name = `${base} ${i}`;
  const code = scenes.find(({ id }) => id === look.scene)?.code;
  const path = `${WALLPAPERS_FOLDER}/${name}`;
  await writeText(target, `${path}/${SETTINGS_FILE}`, settingsFor(look));
  if (code !== undefined) await writeText(target, `${path}/${SCENE_FILE}`, code);
  await scanFolders();
  return name;
}
