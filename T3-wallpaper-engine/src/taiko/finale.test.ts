import { describe, expect, it } from "vite-plus/test";
import { passedAt, spreadAt } from "./finale";

describe("finale", () => {
  it("shows a letter just as the runner passes it", () => {
    for (const verdict of ["full", "clear", "fail"] as const) {
      for (const away of [-90, -20, 0, 45, 100]) {
        const at = passedAt(verdict, 100, away);
        expect(spreadAt(verdict, 100, at)).toBeCloseTo(Math.abs(away), 5);
      }
    }
  });
});
