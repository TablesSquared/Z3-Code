import { describe, expect, it } from "vite-plus/test";
import { boundsOf, cutBackground, readMascot } from "./mascots";

/** `.` is white, `#` is red, `o` is white inside the figure. */
const pixels = (rows: readonly string[]) => ({
  width: rows[0]!.length,
  height: rows.length,
  data: new Uint8ClampedArray(
    rows.flatMap((row) =>
      Array.from(row).flatMap((mark) => (mark === "#" ? [200, 0, 0, 255] : [250, 250, 250, 255])),
    ),
  ),
});

describe("mascot pictures", () => {
  it("empties the background but not the same color inside the figure", () => {
    const picture = pixels([".....", ".###.", ".#o#.", ".###.", "....."]);
    cutBackground(picture);
    expect(picture.data[3]).toBe(0);
    expect(picture.data[(2 * 5 + 2) * 4 + 3]).toBe(255);
    expect(boundsOf(picture)).toEqual({ x: 1, y: 1, w: 3, h: 3 });
  });

  it("reads only pictures from a file, and survives a broken one", () => {
    const idle = "data:image/webp;base64,AAAA";
    const file = { cut: false, pictures: { idle, miss: "https://example.com/a.png", odd: idle } };
    expect(readMascot(JSON.stringify(file))).toEqual({ cut: false, pictures: { idle } });
    expect(readMascot("{ broken")).toEqual({ cut: true, pictures: {} });
    expect(readMascot(null)).toEqual({ cut: true, pictures: {} });
  });
});
