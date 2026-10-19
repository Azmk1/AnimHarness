import { execFileSync } from "node:child_process";
import { test } from "node:test";
import assert from "node:assert/strict";
import { clipByName, loadClips } from "../src/library.js";
import { R15_JOINTS } from "../src/motion.js";

// The Studio transfer ships one base64 string per chunk; this test decodes them the way the assemble
// payload does and compares the result with the clip it was made from, so a broken chunk, a wrong chunk
// order or a changed value is caught before Studio sees it.
const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const JOINTS = Object.keys(R15_JOINTS);

const transfer = (name) => execFileSync(process.execPath, ["scripts/studioTransfer.js", name, "6144"], { encoding: "utf8" });

test("studioTransfer chunks decode back to the clip they were packed from", () => {
  const clip = clipByName(loadClips(), "R15VictoryAI_s10109Grounded");
  const out = transfer(clip.name);
  const chunks = [...out.matchAll(/s\.Value = s\.Value \.\. "([^"]*)"/g)].map((m) => m[1]);
  assert.ok(chunks.length > 1, "an 86 keyframe clip should need more than one chunk");
  assert.ok(chunks.slice(0, -1).every((c) => c.length === 6144), "every chunk but the last should be full");
  const data = chunks.join("");
  const manifest = JSON.parse(out.split("=== manifest ===")[1]);
  assert.equal(data.length, manifest.packedChars);

  const values = [];
  for (let i = 0; i < data.length; i += 3) {
    values.push((A.indexOf(data[i]) * 4096 + A.indexOf(data[i + 1]) * 64 + A.indexOf(data[i + 2]) - 32768) / 1e4);
  }
  const expected = clip.keyframes.flatMap(({ pose, offset }) => [
    ...JOINTS.flatMap((joint) => pose[joint] ?? [0, 0, 0]),
    ...(offset?.Root ?? [0, 0, 0]),
  ]);
  assert.equal(values.length, expected.length);
  values.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) <= 1e-4, `value ${i}: ${value} != ${expected[i]}`));
  assert.equal(manifest.keyframes, clip.keyframes.length);
  assert.equal(manifest.last, clip.keyframes.at(-1).time);
});

test("studioTransfer carries the whole clip, not a sample of it", () => {
  const clip = clipByName(loadClips(), "R15VictoryAI_s10109Grounded");
  const manifest = JSON.parse(transfer(clip.name).split("=== manifest ===")[1]);
  assert.equal(manifest.values, clip.keyframes.length * (JOINTS.length * 3 + 3));
  assert.equal(manifest.poses, clip.keyframes.length * JOINTS.length);
  assert.equal(manifest.peakFrame, 46); // the 4.5 s key, the highest point of the celebration
});
