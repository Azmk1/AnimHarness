import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { clipByName, loadClips } from "../src/library.js";
import { footLowest } from "../src/retarget.js";
import { groundFeet, readNpy, t2mToClip } from "../src/t2m.js";

const raw = clipByName(loadClips(), "R15VictoryAI");
const lowest = (clip) => Math.min(...clip.keyframes.flatMap((k) => [footLowest(k, "Left"), footLowest(k, "Right")]));

test("groundFeet lifts only the pelvis height, only where a foot sinks, and leaves the poses alone", () => {
  assert.ok(lowest(raw) < -0.2, "the raw generated clip should dip below the floor, or the test proves nothing");
  const grounded = groundFeet(raw);
  assert.ok(lowest(grounded) > -0.001, `feet still sink to ${lowest(grounded)} studs`);
  raw.keyframes.forEach((key, i) => {
    const after = grounded.keyframes[i];
    assert.deepEqual(after.pose, key.pose);
    const rootBefore = key.offset?.Root ?? [0, 0, 0];
    const rootAfter = after.offset?.Root ?? [0, 0, 0];
    assert.equal(rootAfter[0], rootBefore[0]);
    assert.equal(rootAfter[2], rootBefore[2]);
    assert.ok(rootAfter[1] >= rootBefore[1]); // only ever raised
    if (footLowest(key, "Left") >= 0 && footLowest(key, "Right") >= 0) assert.deepEqual(after, key);
  });
});

// 80 source frames at 20 fps: every 2nd frame is a key (0..3.9 s), the last frame lands at 3.95 s and a
// 0.5 s settle key returns to rest at 4.45 s. Timing is not resampled, only padded at the end.
test("t2mToClip keeps the 20 fps source timeline and adds only the settle tail", () => {
  const { shape, data } = readNpy(readFileSync(new URL("../data/ai/R15VictoryAI.npy", import.meta.url)));
  assert.deepEqual(shape, [80, 22, 3]);
  const frames = Array.from({ length: 80 }, (_, t) =>
    Array.from({ length: 22 }, (_, j) => [0, 1, 2].map((axis) => data[(t * 22 + j) * 3 + axis])));
  const clip = t2mToClip(frames, { name: "R15VictoryAI" });
  const expected = [
    ...Array.from({ length: 40 }, (_, i) => Number(((i * 2) / 20).toFixed(4))),
    3.95,
    4.45,
  ];
  assert.deepEqual(clip.keyframes.map((k) => k.time), expected);
  assert.deepEqual(clip.keyframes.at(-1).pose, {});
});

test("groundFeet does not change the raw clip it was given", () => {
  const before = JSON.stringify(raw);
  groundFeet(raw);
  assert.equal(JSON.stringify(raw), before);
});
