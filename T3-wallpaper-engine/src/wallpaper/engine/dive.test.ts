import { describe, expect, it } from "vite-plus/test";

import { depthAt, DIVE_SECONDS, openDive } from "./dive";

const shoal = Array.from({ length: 24 }, (_, index) => index);

describe("dive", () => {
  it("takes every koi down in time, not all at once", () => {
    expect(shoal.every((index) => depthAt(0, index) === 0)).toBe(true);
    expect(shoal.every((index) => depthAt(DIVE_SECONDS, index) === 1)).toBe(true);
    expect(new Set(shoal.map((index) => depthAt(1, index))).size).toBeGreaterThan(12);
  });

  it("turns round halfway without a jump and ends at the surface", () => {
    const dive = openDive();
    dive.tell("dive");
    dive.advance(1.2);
    const before = dive.of(0);
    dive.tell("surface");
    expect(dive.of(0)).toBe(before);
    dive.advance(0.05);
    expect(dive.of(0)).toBeLessThan(before);
    dive.advance(DIVE_SECONDS);
    expect(dive.isUp()).toBe(true);
  });

  it("is under at once when nobody can see it", () => {
    const dive = openDive();
    dive.tell("under");
    expect(dive.isMoving()).toBe(false);
    expect(shoal.every((index) => dive.of(index) === 1)).toBe(true);
  });
});
