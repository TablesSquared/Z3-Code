import { describe, expect, it } from "vite-plus/test";

// @ts-expect-error This file is also copied to plain Node; it has no TS declaration.
import { checkPhoneMessage, FrameParser } from "./files/phone.mjs";
import { Clock } from "./phoneHelper";

describe("phone protocol helpers", () => {
  it("uses the smallest recent clock offset and never moves backwards", () => {
    const clock = new Clock();
    expect(clock.at(100, 150)).toBe(150);
    expect(clock.at(200, 270)).toBe(250);
    expect(clock.at(250, 290)).toBe(290);
    expect(clock.at(400, 300)).toBe(300);
  });

  it("checks phone shapes and clamps touch coordinates", () => {
    expect(checkPhoneMessage({ t: "hello", w: 120, h: 240 })).toEqual({
      t: "hello",
      w: 120,
      h: 240,
    });
    expect(checkPhoneMessage({ t: "pad", at: 9, f: [[2, -2, 1.4]] })).toEqual({
      t: "pad",
      at: 9,
      f: [[2, 0, 1]],
    });
    expect(checkPhoneMessage({ t: "button", name: "stop" })).toBeNull();
    expect(checkPhoneMessage({ t: "hello", w: 9, h: 10 })).toBeNull();
  });

  it("parses a masked frame split across chunks", () => {
    const parser = new FrameParser();
    const payload = Buffer.from("hello");
    const mask = Buffer.from([1, 2, 3, 4]);
    const encoded = Buffer.from(payload.map((byte, index) => byte ^ (mask[index & 3] ?? 0)));
    const bytes = Buffer.concat([Buffer.from([0x81, 0x85]), mask, encoded]);
    expect(parser.push(bytes.subarray(0, 3))).toEqual([]);
    expect(parser.push(bytes.subarray(3))).toEqual([{ opcode: 1, data: payload }]);
  });
});
