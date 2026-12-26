import assert from "node:assert/strict";
import { test } from "node:test";

import {
  blend,
  circlePose,
  fishLength,
  FRAME,
  growthStep,
  HOME,
  idleDelay,
  jumpPose,
  moodOf,
  movePose,
  readCount,
  sinkPose,
  spinPose,
  swimRate,
  waitPose,
} from "./logic.ts";

test("waiting wins over working", () => {
  assert.equal(moodOf({ working: 0, waiting: 0 }), "idle");
  assert.equal(moodOf({ working: 2, waiting: 0 }), "working");
  assert.equal(moodOf({ working: 2, waiting: 1 }), "waiting");
});

test("five steps of growth", () => {
  const at = [0, 9, 10, 29, 30, 74, 75, 149, 150, 9000].map(growthStep);
  assert.deepEqual(at, [0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  assert.ok(fishLength(150) > fishLength(0));
});

test("a bad save counts as nothing", () => {
  for (const saved of [null, undefined, 4, {}, { count: "x" }, { count: -3 }])
    assert.equal(readCount(saved), 0);
  assert.equal(readCount({ count: 12.7 }), 12);
});

test("timing", () => {
  assert.ok(1000 / FRAME <= 12);
  assert.ok(swimRate(2) > swimRate(1));
  assert.equal(swimRate(9), swimRate(4));
  assert.equal(idleDelay(0), 8000);
  assert.equal(idleDelay(1), 15000);
});

test("moves start and end where they should", () => {
  assert.equal(blend(HOME, waitPose(30), 0).x, HOME.x);
  assert.equal(blend(HOME, waitPose(30), 1).x, waitPose(30).x);
  assert.ok(Math.abs(jumpPose(1).lift) < 1e-9);
  assert.equal(sinkPose(HOME, 1).sink, 0);
  assert.ok(Math.abs(spinPose(HOME, 1).curve - HOME.curve) < 1e-9);
  assert.equal(movePose(HOME, 0.6, 1).heading, HOME.heading + 0.6);
  assert.ok(Math.abs(movePose(HOME, 0, 1).swing) < 1e-9);
  assert.ok(Math.hypot(circlePose(1, 0).x - 28, circlePose(1, 0).y - 28) <= 10.001);
});
