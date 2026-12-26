import { describe, expect, it } from "vite-plus/test";

import { roomFor } from "./engine/koi";
import { SCENE_TEMPLATE, sandboxPage } from "./engine/sandbox";
import { wrapText } from "./engine/clipboard";
import { isWallpaper, lookOfFolder, mergeFolders, settingsFor } from "./folderFormat";
import { slide } from "./engine/snow";
import { bendPixels } from "./liquidGlass";
import { coverSize, dragPosition, parseWallpaper, readableOn, STARTER_LOOKS } from "./looks";

describe("parseWallpaper", () => {
  it("starts with the starter looks and none chosen", () => {
    for (const raw of [null, "{", "[]", "{}"]) {
      expect(parseWallpaper(raw)).toEqual({
        looks: STARTER_LOOKS,
        scenes: [],
        activeId: null,
        fps: null,
        renderer: "auto",
        koiDive: true,
      });
    }
  });

  it("repairs a look and drops what is not one", () => {
    const { looks, activeId } = parseWallpaper(
      JSON.stringify({
        looks: [
          { id: "a", name: "A", dim: 7, zoom: "big", tone: "red", accent: "url(x)" },
          { id: "b" },
        ],
        activeId: "b",
        starters: STARTER_LOOKS.map(({ id }) => id),
      }),
    );
    expect(looks).toEqual([
      {
        id: "a",
        name: "A",
        x: 50,
        y: 50,
        zoom: 1,
        dim: 0.9,
        shade: 0.5,
        sidebar: 0.45,
        right: 0.6,
        box: 0.72,
        faint: 0,
        blur: 0,
        strength: 0.4,
        tone: "#7896a3",
      },
    ]);
    expect(activeId).toBeNull();
  });

  it("adds a new starter look once, and keeps deleted ones away", () => {
    const added = parseWallpaper('{"looks":[]}').looks.map(({ id }) => id);
    expect(added).toEqual(["koi2", "hole"]);
    const starters = STARTER_LOOKS.map(({ id }) => id);
    expect(parseWallpaper(JSON.stringify({ looks: [], starters })).looks).toEqual([]);
  });
});

describe("moving the picture", () => {
  it("follows the pointer and stops at the edges", () => {
    // 2000 px of picture in a 1000 px frame: 1000 px are hidden.
    expect(dragPosition(50, 100, 2000, 1, 1000)).toBe(40);
    expect(dragPosition(50, -100, 1000, 2, 1000)).toBe(60);
    expect(dragPosition(5, 900, 2000, 1, 1000)).toBe(0);
    expect(dragPosition(50, 100, 1000, 1, 1000)).toBe(50);
  });

  it("covers the frame", () => {
    expect(coverSize({ width: 100, height: 100 }, { width: 200, height: 100 })).toEqual({
      width: 200,
      height: 200,
    });
  });
});

it("picks a readable text color", () => {
  expect(readableOn("#ffffff")).toBe("#000000");
  expect(readableOn("#4e707f")).toBe("#ffffff");
});

it("lets snow slide without losing any", () => {
  const drift = [0, 9, 0, 0];
  for (let i = 0; i < 40; i += 1) slide(drift);
  expect(drift.reduce((sum, height) => sum + height)).toBe(9);
  expect(Math.max(...drift)).toBeLessThanOrEqual(4);
});

it("counts the koi as pond.js does", () => {
  expect(roomFor(1600, 1000)).toBe(19);
  expect(roomFor(300, 300)).toBe(3);
  expect(roomFor(6000, 4000)).toBe(24);
});

describe("sandboxPage", () => {
  const options = { dark: true, accent: "#7896a3", still: false };

  it("allows no network", () => {
    expect(sandboxPage(SCENE_TEMPLATE, options)).toContain("default-src 'none'");
  });

  it("keeps the code inside its script", () => {
    const page = sandboxPage('const a = "</script><img src=x>";', options);
    expect(page).toContain('"<\\/script><img src=x>"');
  });
});

describe("glass", () => {
  it("bends light only at the rim, and always from inside the pane", () => {
    const width = 80;
    const pixels = bendPixels({ width, height: 60, radius: 20, rim: 16 });
    const at = (x: number, y: number) => [
      pixels[(y * width + x) * 4]!,
      pixels[(y * width + x) * 4 + 1]!,
    ];
    expect(at(40, 30)).toEqual([128, 128]);
    expect(at(0, 30)[0]).toBeGreaterThan(180);
    expect(at(79, 30)[0]).toBeLessThan(76);
    expect(at(40, 0)[1]).toBeGreaterThan(180);
    expect(at(40, 59)[1]).toBeLessThan(76);
  });
});

describe("wrapText", () => {
  it("breaks at spaces, cuts long words and keeps to a limit", () => {
    expect(wrapText("one two\nthree")).toEqual(["one two", "three"]);
    expect(wrapText("a".repeat(65)).map((line) => line.length)).toEqual([30, 30, 5]);
    expect(wrapText("word ".repeat(200)).join(" ").length).toBeLessThan(230);
  });
});

describe("wallpapers folder", () => {
  const folder = (settings: string, files: string[] = [], code: string | null = null) => ({
    name: "Nebula",
    settings,
    code,
    files,
  });

  it("reads settings, picture and scene, and survives broken settings", () => {
    const look = lookOfFolder(
      folder('{"tone":"#112233","dim":0.2,"id":"x"}', ["Background.PNG", "moon.png"], "return {}"),
    );
    expect(look).toMatchObject({
      id: "folder:Nebula",
      name: "Nebula",
      tone: "#112233",
      dim: 0.2,
      image: "folder:Nebula/Background.PNG",
      scene: "folder:Nebula",
    });
    expect(lookOfFolder(folder("{ oops")).name).toBe("Nebula");
    expect(isWallpaper(folder("", ["notes.txt"]))).toBe(false);
  });

  it("keeps changes made in the app until the folder's settings change", () => {
    const start = { looks: STARTER_LOOKS, scenes: [] };
    const first = mergeFolders(start, [folder('{"dim":0.2}', ["background.png"], "a")]);
    expect(first.looks).toHaveLength(STARTER_LOOKS.length + 1);
    const tuned = {
      ...first,
      looks: first.looks.map((look) => (look.folder === undefined ? look : { ...look, dim: 0.7 })),
    };
    expect(mergeFolders(tuned, [folder('{"dim":0.2}', [], "b")])).toMatchObject({
      scenes: [{ code: "b" }],
    });
    expect(mergeFolders(tuned, [folder('{"dim":0.2}')]).looks.at(-1)?.dim).toBe(0.7);
    expect(mergeFolders(tuned, [folder('{"dim":0.3}')]).looks.at(-1)?.dim).toBe(0.3);
    expect(mergeFolders(tuned, [])).toEqual(start);
  });

  it("writes settings that read back the same", () => {
    const look = STARTER_LOOKS.find(({ id }) => id === "koi")!;
    const { id: _id, folder: _folder, ...read } = lookOfFolder(folder(settingsFor(look)));
    const { id: _own, ...written } = look;
    expect(read).toEqual(written);
  });
});
