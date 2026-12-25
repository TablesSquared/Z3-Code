import { describe, expect, it } from "vite-plus/test";

import {
  brightness,
  chapterAt,
  CHAPTERS,
  isSceneCut,
  plainWords,
  rowText,
  sessionAt,
  spread,
} from "./letters";

const grid = { columns: 4, rows: 2 };
const cells = Uint8Array.from([0, 255, 255, 0, 255, 0, 0, 255]);

describe("the film's letters", () => {
  it("draws bright cells as heavy characters", () => {
    expect(rowText(0, cells, grid, "pixels", "", 0)).toBe(" @@ ");
  });

  it("cuts the silhouette out of the messages, each letter at its own place", () => {
    expect(rowText(0, cells, grid, "chats", "abcdefgh", 0)).toBe(" bc ");
    expect(rowText(1, cells, grid, "chats", "abcdefgh", 0)).toBe("e  h");
    expect(rowText(1, cells, grid, "chats", "abcdefgh", 2)).toBe("g  b");
  });

  it("notices a new scene", () => {
    const into = new Uint8Array(2);
    expect(isSceneCut(brightness(new Uint8ClampedArray(8), false, into))).toBe(false);
    expect(isSceneCut(brightness(new Uint8ClampedArray(8), true, into))).toBe(true);
    expect([...into]).toEqual([255, 255]);
  });

  it("goes from the newest conversation to the oldest", () => {
    expect([0, 27.3, 27.4, 219].map(chapterAt)).toEqual([0, 0, 1, CHAPTERS.length - 1]);
    const last = CHAPTERS.length - 1;
    for (const count of [1, 3, CHAPTERS.length]) {
      expect([sessionAt(0, count), sessionAt(last, count)]).toEqual([0, count - 1]);
    }
    expect(spread([1, 2, 3, 4, 5, 6, 7, 8, 9], 3)).toEqual([1, 5, 9]);
    expect(spread([1, 2], 3)).toEqual([1, 2]);
  });

  it("keeps only letters that fit a cell", () => {
    expect(plainWords("caf\u00e9 \u201cyes\u201d\n\n\u{1f600} ok")).toBe('cafe "yes" ok');
  });
});
