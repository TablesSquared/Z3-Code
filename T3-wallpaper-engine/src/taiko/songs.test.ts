import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

type Songs = typeof import("./songs");
let songs: Songs;
const asked: string[] = [];
const entry = (id: number) => ({
  id,
  title: `Song ${id}`,
  artist: "Artist",
  status: "ranked",
  beatmaps: [{ id, version: "Oni", mode: "taiko", difficulty_rating: 4, total_length: 90 }],
});

/** Answers per site: `silent` never answers, a number is a failing status. */
function sites(main: "silent" | number | null, spare: "silent" | number | null) {
  vi.stubGlobal("fetch", (url: string, { signal }: { signal: AbortSignal }) => {
    const isMain = url.startsWith("https://osu.direct/");
    asked.push(isMain ? "main" : "spare");
    const how = isMain ? main : spare;
    if (how === "silent") {
      return new Promise((_, reject) => {
        const stop = () => reject(signal.reason as Error);
        if (signal.aborted) stop();
        else signal.addEventListener("abort", stop);
      });
    }
    if (how !== null) return Promise.resolve(new Response("", { status: how }));
    const body = url.includes("/d/") ? "file" : JSON.stringify([entry(isMain ? 1 : 2)]);
    return Promise.resolve(new Response(body));
  });
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  songs = await import("./songs");
  asked.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const { signal } = new AbortController();
const find = (words: string) =>
  songs.searchSongs("taiko", words, "popular", signal).then(
    (list) => list.sets.map(({ id }) => id),
    (error: unknown) => (songs.isSongError(error) ? error.problem : "other"),
  );
const after = async <T>(ms: number, answer: Promise<T>) => {
  await vi.advanceTimersByTimeAsync(ms);
  return answer;
};

it("asks only osu.direct while it answers", async () => {
  sites(null, null);
  expect(await after(0, find("a"))).toEqual([1]);
  expect(asked).not.toContain("spare");
});

it("takes the other site when osu.direct is silent, and then leaves it alone", async () => {
  sites("silent", null);
  expect(await after(2_100, find("a"))).toEqual([2]);
  asked.length = 0;
  expect(await after(0, find("b"))).toEqual([2]);
  expect(asked).not.toContain("main");
  expect(new TextDecoder().decode(await songs.downloadSet(2, signal, () => {}))).toBe("file");
  expect(asked).not.toContain("main");
});

it("takes the other site for a failing one, and says so when neither answers", async () => {
  sites(500, null);
  expect(await after(3_000, find("a"))).toEqual([2]);
  sites("silent", "silent");
  expect(await after(30_000, find("b"))).toBe("offline");
});

it("gets a file from the other site, and calls it missing only when both lack it", async () => {
  const get = (id: number) =>
    songs
      .downloadSet(id, signal, () => {})
      .then(
        (bytes) => new TextDecoder().decode(bytes),
        (error: unknown) => (songs.isSongError(error) ? error.problem : "other"),
      );
  sites(404, null);
  expect(await after(3_000, get(5))).toBe("file");
  sites(404, 404);
  expect(await after(10_000, get(6))).toBe("missing");
  expect(songs.isMissing(6)).toBe(true);
});
