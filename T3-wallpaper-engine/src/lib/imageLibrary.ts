import { create } from "zustand";

import { randomUUID } from "./utils";

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"] as const;
export type ImageProblem = "type" | "size" | "broken";

const STORE = "images";

const settled = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => reject(request.error));
  });

/** Draws a photo again no larger than `maxSide`. A GIF or WebP stays as it is: it can move. */
async function shrink(file: Blob, image: ImageBitmap, maxSide: number): Promise<Blob> {
  const scale = maxSide / Math.max(image.width, image.height);
  if (scale >= 1 || (file.type !== "image/jpeg" && file.type !== "image/png")) return file;
  const canvas = new OffscreenCanvas(
    Math.round(image.width * scale),
    Math.round(image.height * scale),
  );
  canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.convertToBlob({ type: file.type, quality: 0.9 });
}

/**
 * The user's own pictures, kept in this browser; photos over `maxSide` pixels get smaller. They are too
 * large for the storage that holds the settings that name them.
 */
export function createImageLibrary(databaseName: string, maxBytes: number, maxSide: number) {
  /** Object URLs by image id; `null` when the image is gone. */
  const useUrls = create<{ readonly urls: Readonly<Record<string, string | null>> }>(() => ({
    urls: {},
  }));
  const loading = new Set<string>();
  let database: Promise<IDBDatabase> | null = null;

  function openDatabase(): Promise<IDBDatabase> {
    database ??= (() => {
      const request = window.indexedDB.open(databaseName, 1);
      request.addEventListener("upgradeneeded", () => request.result.createObjectStore(STORE));
      return settled(request);
    })().catch((error: unknown) => {
      database = null;
      throw error;
    });
    return database;
  }
  const store = async (mode: IDBTransactionMode) =>
    (await openDatabase()).transaction(STORE, mode).objectStore(STORE);
  const setUrl = (id: string, url: string | null) =>
    useUrls.setState(({ urls }) => ({ urls: { ...urls, [id]: url } }));

  async function load(id: string): Promise<void> {
    if (loading.has(id)) return;
    loading.add(id);
    try {
      const blob: unknown = await settled((await store("readonly")).get(id));
      // [cheesecake] pruned while it loaded
      if (!loading.has(id)) return;
      setUrl(id, blob instanceof Blob ? URL.createObjectURL(blob) : null);
    } catch {
      if (loading.has(id)) setUrl(id, null);
    } finally {
      loading.delete(id);
    }
  }

  return {
    /** The picture's URL, `undefined` while it loads, or `null` when it is gone. */
    useImageUrl(id: string | undefined): string | null | undefined {
      const url = useUrls((state) => (id === undefined ? null : state.urls[id]));
      if (id !== undefined && url === undefined) void load(id);
      return url;
    },
    /** Returns the new picture's id, or why the file was refused. */
    async save(file: Blob): Promise<{ readonly id: string } | { readonly problem: ImageProblem }> {
      if (!IMAGE_TYPES.some((type) => type === file.type)) return { problem: "type" };
      if (file.size > maxBytes) return { problem: "size" };
      let kept: Blob;
      try {
        const image = await createImageBitmap(file);
        kept = await shrink(file, image, maxSide);
        image.close();
      } catch {
        return { problem: "broken" };
      }
      const id = randomUUID();
      await settled((await store("readwrite")).put(kept, id));
      setUrl(id, URL.createObjectURL(kept));
      return { id };
    },
    /** Deletes the pictures this window has shown that nothing uses any more. */
    prune(used: readonly { readonly image?: string | undefined }[]): void {
      const { urls } = useUrls.getState();
      const unused = [...new Set([...Object.keys(urls), ...loading])].filter((id) =>
        used.every(({ image }) => image !== id),
      );
      if (unused.length === 0) return;
      for (const id of unused) {
        loading.delete(id);
        const url = urls[id];
        if (url) URL.revokeObjectURL(url);
      }
      useUrls.setState({
        urls: Object.fromEntries(Object.entries(urls).filter(([id]) => !unused.includes(id))),
      });
      void store("readwrite")
        .then((images) => Promise.all(unused.map((id) => settled(images.delete(id)))))
        .catch(() => undefined);
    },
  };
}
