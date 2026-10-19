import { test } from "node:test";
import assert from "node:assert/strict";
import { RIGHT_HAND_SALUTE, RIGHT_HAND_WAVE } from "../src/clips.js";
import { clipByName, loadClips } from "../src/library.js";
import { R15_JOINTS } from "../src/motion.js";

const CROUCH = clipByName(loadClips(), "R15Crouch");

test("wave fixture keeps its measured times and angles (backward compatibility)", () => {
  assert.deepEqual(RIGHT_HAND_WAVE.keyframes.map((k) => k.time), [0, 0.5, 0.9, 1.2, 1.5, 1.8, 2.1, 2.6]);
  const frame = (t) => RIGHT_HAND_WAVE.keyframes.find((k) => k.time === t).pose;
  assert.deepEqual(frame(0.5).RightShoulder, [0, 0, 1.9]);
  assert.deepEqual(frame(0.5).RightElbow, [0, 0, 1.2]);
  assert.deepEqual(frame(0.9).RightElbow, [0, 0, 0.6]);
  assert.deepEqual(frame(1.2).RightElbow, [0, 0, 1.6]);
  assert.deepEqual(frame(0.9).RightWrist, [0.3, 0, 0]);
  assert.deepEqual(frame(1.2).RightWrist, [-0.3, 0, 0]);
});

test("wave starts and ends neutral and only moves right-arm joints", () => {
  assert.deepEqual(RIGHT_HAND_WAVE.keyframes[0].pose, {});
  assert.deepEqual(RIGHT_HAND_WAVE.keyframes.at(-1).pose, {});
  for (const { pose } of RIGHT_HAND_WAVE.keyframes) {
    for (const joint of Object.keys(pose)) assert.ok(joint in R15_JOINTS);
  }
});

test("wrist swings both ways (sign change) so the hand actually waves", () => {
  const wrist = RIGHT_HAND_WAVE.keyframes.map((k) => k.pose.RightWrist?.[0] ?? 0);
  assert.ok(wrist.some((a) => a > 0) && wrist.some((a) => a < 0));
});

test("salute raises, holds, lowers and returns to neutral", () => {
  assert.deepEqual(RIGHT_HAND_SALUTE.keyframes[0].pose, {});
  assert.deepEqual(RIGHT_HAND_SALUTE.keyframes.at(-1).pose, {});
  const [raise, arrive, hold] = RIGHT_HAND_SALUTE.keyframes.slice(1, 4);
  assert.ok(arrive.pose.RightShoulder[2] > 0);
  assert.ok(arrive.pose.RightElbow[2] > 1.6); // folds past the wave's tightest elbow angle
  assert.deepEqual(hold.pose, arrive.pose); // the two identical frames are the hold
  assert.ok(hold.time > arrive.time);
  assert.ok(raise.pose.RightElbow[2] < arrive.pose.RightElbow[2]); // the elbow folds on the way up
});

test("salute exercises per-keyframe easing", () => {
  const lowering = RIGHT_HAND_SALUTE.keyframes.find((k) => k.easing);
  assert.deepEqual(lowering.easing, { style: "Cubic", direction: "Out" });
  assert.deepEqual(RIGHT_HAND_WAVE.keyframes.find((k) => k.easing), undefined); // the wave keeps the default
});

test("crouch lowers the pelvis through a root offset and returns to neutral", () => {
  assert.deepEqual(CROUCH.keyframes[0].pose, {});
  assert.deepEqual(CROUCH.keyframes.at(-1).pose, {});
  assert.equal(CROUCH.keyframes.at(-1).offset, undefined);
  assert.ok(CROUCH.keyframes[3].offset.Root[1] < -0.5);
  assert.deepEqual(CROUCH.keyframes.slice(3, 5).map((k) => k.pose), [CROUCH.keyframes[3].pose, CROUCH.keyframes[3].pose]); // hold
});

test("every crouch keyframe keeps the legs consistent with the pelvis drop", () => {
  const LEG = 0.92 + 1.01; // measured hip->knee->ankle span on AnimHarnessR15
  for (const key of CROUCH.keyframes.filter((k) => k.offset)) {
    const hip = key.pose.LeftHip[0];
    assert.equal(key.pose.LeftKnee[0], -2 * hip); // knee bent twice the hip flexion
    assert.equal(key.pose.LeftAnkle[0], hip); // foot stays flat
    assert.equal(key.pose.RightHip[0], hip);
    assert.equal(key.pose.RightKnee[0], -2 * hip);
    assert.equal(key.pose.RightAnkle[0], hip);
    assert.ok(Math.abs(key.offset.Root[1] + LEG * (1 - Math.cos(hip))) < 0.01, `offset does not match hip ${hip}`);
  }
});

test("clips round-trip through JSON", () => {
  for (const clip of [RIGHT_HAND_WAVE, RIGHT_HAND_SALUTE]) {
    assert.deepEqual(JSON.parse(JSON.stringify(clip)), clip);
  }
});
