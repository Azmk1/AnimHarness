import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { clipByName, loadClips } from "../src/library.js";
import { RIGHT_HAND_WAVE } from "../src/clips.js";

const tempDir = () => mkdtempSync(join(tmpdir(), "animharness-"));
const write = (dir, file, clip) => writeFileSync(join(dir, file), JSON.stringify(clip));

test("clips/R15VictoryCheer.json loads and validates", () => {
  const cheer = clipByName(loadClips(), "R15VictoryCheer");
  assert.ok(cheer, "R15VictoryCheer.json not found");
  assert.equal(cheer.keyframes.length, 6);
  assert.ok(cheer.keyframes.some((frame) => frame.pose.LeftShoulder));
});

test("clips/R15Crouch.json loads with its root offsets", () => {
  const crouch = clipByName(loadClips(), "R15Crouch");
  assert.ok(crouch, "R15Crouch.json not found");
  assert.deepEqual(crouch.keyframes[3].offset, { Root: [0, -0.585, 0] });
});

test("built-in clips stay in the library when no files are present", () => {
  assert.deepEqual(loadClips(tempDir()).map((clip) => clip.name), ["RightHandWave", "RightHandSalute"]);
});

test("a clips/*.json file replaces a built-in of the same name", () => {
  const dir = tempDir();
  write(dir, "wave.json", { ...RIGHT_HAND_WAVE, loop: true });
  const clips = loadClips(dir);
  assert.equal(clips.filter((clip) => clip.name === "RightHandWave").length, 1);
  assert.equal(clipByName(clips, "RightHandWave").loop, true);
});

test("a malformed file throws with its file name", () => {
  const dir = tempDir();
  writeFileSync(join(dir, "broken.json"), "{");
  assert.throws(() => loadClips(dir), (error) => error.message.includes("broken.json") && error.message.includes("invalid JSON"));
});

test("an invalid clip file throws with its file name and every problem", () => {
  const dir = tempDir();
  write(dir, "bad.json", {
    ...RIGHT_HAND_WAVE,
    keyframes: [{ time: 0, pose: {} }, { time: 0, pose: { Nope: [0, 0, 0] } }],
  });
  assert.throws(
    () => loadClips(dir),
    (error) => error.message.includes("bad.json") && error.message.includes("not increasing") && error.message.includes("unknown joint Nope"),
  );
});
