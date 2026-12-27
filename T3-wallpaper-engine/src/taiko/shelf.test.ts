import { describe, expect, it } from "vite-plus/test";

import {
  mergeShelves,
  MOST_RECENT,
  readShelves,
  shelfList,
  withFavourite,
  withPlayed,
} from "./shelf";
import type { SongSet } from "./songs";

const song = (id: number, title = `Song ${id}`): SongSet => ({
  id,
  title,
  artist: "Someone",
  mapper: "Mapper",
  bpm: 120,
  preview: "https://b.ppy.sh/preview/1.mp3",
  cover: "https://osu.direct/api/media/background/1",
  ranked: true,
  difficulties: [{ id: id * 10, version: "Oni", stars: 4, seconds: 60 }],
});
const ids = (shelf: Parameters<typeof shelfList>[0], tab: "recent" | "favourites", words = "") =>
  shelfList(shelf, tab, "taiko", words, "popular").sets.map(({ id }) => id);

describe("song shelves", () => {
  it("lists the latest played and marked songs first, narrowed to the words", () => {
    let shelf = withPlayed({}, song(1, "Drum"), 10);
    shelf = withPlayed(shelf, song(2), 20);
    shelf = withFavourite(shelf, song(3), 30);
    shelf = withPlayed(shelf, song(1, "Drum"), 40);
    expect(ids(shelf, "recent")).toEqual([1, 2]);
    expect(ids(shelf, "favourites")).toEqual([3]);
    expect(ids(shelf, "recent", "someone drum")).toEqual([1]);
  });

  it("keeps a dropped favourite dropped when an older copy comes in", () => {
    const marked = withFavourite({}, song(1), 10);
    const dropped = withFavourite(marked, song(1), 20);
    const merged = mergeShelves({ taiko: marked, chunithm: {} }, { taiko: dropped, chunithm: {} });
    expect(ids(merged.taiko, "favourites")).toEqual([]);
    expect(mergeShelves(merged, { taiko: marked, chunithm: {} })).toEqual(merged);
  });

  it("forgets old songs, never a favourite", () => {
    let shelf = withFavourite({}, song(1), 1);
    for (let id = 2; id < MOST_RECENT * 4; id += 1) shelf = withPlayed(shelf, song(id), id);
    expect(ids(shelf, "recent")).toHaveLength(MOST_RECENT);
    expect(ids(shelf, "favourites")).toEqual([1]);
    expect(Object.keys(shelf).length).toBeLessThanOrEqual(MOST_RECENT * 2 + 1);
  });

  it("reads its own file and drops what does not belong", () => {
    const shelves = { taiko: withFavourite({}, song(1), 5), chunithm: withPlayed({}, song(2), 6) };
    expect(readShelves(JSON.stringify(shelves))).toEqual(shelves);
    const odd = { set: { ...song(3), cover: "https://example.com/x", preview: "file:///x" } };
    const read = readShelves(JSON.stringify({ taiko: { 3: odd, 4: { set: { id: 4 } }, 5: 1 } }));
    expect(Object.keys(read!.taiko)).toEqual(["3"]);
    expect(read!.taiko[3]!.set).toMatchObject({ cover: null, preview: null });
    expect(readShelves("nope")).toBeNull();
  });
});
