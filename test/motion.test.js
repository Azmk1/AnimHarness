import { test } from "node:test";
import assert from "node:assert/strict";
import { RIGHT_HAND_SALUTE, RIGHT_HAND_WAVE } from "../src/clips.js";
import { R15_JOINTS, R15_POSE_CHAIN, clipDuration, validateClip } from "../src/motion.js";

const copy = (clip) => JSON.parse(JSON.stringify(clip));
const problemsFor = (mutate) => {
  const clip = copy(RIGHT_HAND_WAVE);
  mutate(clip);
  return validateClip(clip);
};

test("profile maps every animatable R15 joint to its own part", () => {
  assert.deepEqual(Object.keys(R15_JOINTS), [
    "Root", "Waist", "Neck",
    "LeftShoulder", "LeftElbow", "LeftWrist",
    "RightShoulder", "RightElbow", "RightWrist",
    "LeftHip", "LeftKnee", "LeftAnkle",
    "RightHip", "RightKnee", "RightAnkle",
  ]);
  assert.equal(new Set(Object.values(R15_JOINTS)).size, 15);
});

test("pose chain lists every parent before its child and holds every joint part", () => {
  const seen = new Set();
  for (const [part, parent] of R15_POSE_CHAIN) {
    if (parent) assert.ok(seen.has(parent), `${part} comes before its parent ${parent}`);
    seen.add(part);
  }
  assert.equal(R15_POSE_CHAIN[0][0], "HumanoidRootPart");
  for (const part of Object.values(R15_JOINTS)) assert.ok(seen.has(part), `${part} missing from the chain`);
});

test("offset is accepted on Root and rejected anywhere else", () => {
  assert.deepEqual(problemsFor((c) => (c.keyframes[1].offset = { Root: [0, -0.2, 0] })), []);
  assert.ok(problemsFor((c) => (c.keyframes[1].offset = { Waist: [0, -0.2, 0] })).some((p) => p.includes("unsupported translation joint Waist")));
  assert.ok(problemsFor((c) => (c.keyframes[1].offset = { HumanoidRootPart: [0, -0.2, 0] })).some((p) => p.includes("unsupported translation joint")));
  assert.ok(problemsFor((c) => (c.keyframes[1].offset = "down")).some((p) => p.includes("offset must be an object")));
  assert.ok(problemsFor((c) => (c.keyframes[1].offset = { Root: [0, 0] })).some((p) => p.includes("needs 3 studs")));
  assert.ok(problemsFor((c) => (c.keyframes[1].offset = { Root: [0, NaN, 0] })).some((p) => p.includes("within ±5 studs")));
  assert.ok(problemsFor((c) => (c.keyframes[1].offset = { Root: [0, -6, 0] })).some((p) => p.includes("within ±5 studs")));
  assert.deepEqual(problemsFor((c) => (c.keyframes.at(-1).offset = { Root: [0, -0.2, 0] })), ["must end in neutral pose"]);
});

test("a looping clip closes on its own first keyframe, a one-shot still ends neutral", () => {
  const clip = copy(RIGHT_HAND_WAVE);
  clip.loop = true;
  assert.deepEqual(validateClip(clip), []); // both ends are neutral, so the seam closes either way
  clip.keyframes[0].pose = { RightWrist: [0.2, 0, 0] };
  assert.deepEqual(validateClip(clip), ["a looping clip must end with the same pose and offset as its first keyframe"]);
  clip.keyframes.at(-1).pose = { RightWrist: [0.2, 0, 0] };
  assert.deepEqual(validateClip(clip), []); // the cycle comes back to where it started
  clip.keyframes[0].offset = { Root: [0, -0.1, 0] };
  assert.deepEqual(validateClip(clip), ["a looping clip must end with the same pose and offset as its first keyframe"]);
  clip.keyframes.at(-1).offset = { Root: [0, -0.1, 0] };
  assert.deepEqual(validateClip(clip), []);
  clip.loop = false;
  assert.deepEqual(validateClip(clip), ["must end in neutral pose"]); // a one-shot still may not stop mid-pose
});

test("both clips are valid Motion IR", () => {
  assert.deepEqual(validateClip(RIGHT_HAND_WAVE), []);
  assert.deepEqual(validateClip(RIGHT_HAND_SALUTE), []);
});

test("duration is the last keyframe time", () => {
  assert.equal(clipDuration(RIGHT_HAND_WAVE), 2.6);
  assert.equal(clipDuration(RIGHT_HAND_SALUTE), 2.7);
});

test("rejects malformed clips", () => {
  assert.ok(problemsFor((c) => delete c.irVersion).some((p) => p.includes("irVersion")));
  assert.ok(problemsFor((c) => (c.irVersion = 2)).some((p) => p.includes("irVersion")));
  assert.ok(problemsFor((c) => (c.rig = "R6")).some((p) => p.includes("rig must be R15")));
  assert.ok(problemsFor((c) => (c.loop = "no")).some((p) => p.includes("loop must be a boolean")));
  assert.ok(problemsFor((c) => (c.keyframes = [])).some((p) => p.includes("at least two keyframes")));
  assert.ok(problemsFor((c) => (c.keyframes[0].time = 0.1)).some((p) => p.includes("time 0")));
  assert.ok(problemsFor((c) => (c.keyframes[2].time = 0.1)).some((p) => p.includes("not increasing")));
  assert.ok(problemsFor((c) => (c.keyframes[1].time = NaN)).some((p) => p.includes("finite")));
  assert.ok(problemsFor((c) => (c.keyframes[1].pose.Nope = [0, 0, 0])).some((p) => p.includes("unknown joint Nope")));
  assert.ok(problemsFor((c) => (c.keyframes[1].pose.LeftToe = [0, 0, 0])).some((p) => p.includes("unknown joint LeftToe")));
  assert.deepEqual(problemsFor((c) => (c.keyframes[1].pose.LeftKnee = [0, 0, -0.3])), []); // left/leg joints are accepted
  assert.ok(problemsFor((c) => (c.keyframes[1].pose.RightShoulder = [0, 0])).some((p) => p.includes("needs 3 angles")));
  assert.ok(problemsFor((c) => (c.keyframes[1].pose.RightShoulder = [0, 0, 4])).some((p) => p.includes("within ±π")));
  assert.ok(problemsFor((c) => (c.keyframes[1].easing = { style: "Wobble", direction: "InOut" })).some((p) => p.includes("easing style")));
  assert.ok(problemsFor((c) => (c.keyframes[1].easing = { style: "Cubic", direction: "Sideways" })).some((p) => p.includes("easing direction")));
  assert.ok(problemsFor((c) => (c.keyframes[1].curve = "bezier")).some((p) => p.includes("unknown field curve")));
  assert.ok(problemsFor((c) => (c.notes = "extra")).some((p) => p.includes("unknown clip field notes")));
  assert.deepEqual(problemsFor((c) => (c.keyframes.at(-1).pose = { RightWrist: [0.2, 0, 0] })), ["must end in neutral pose"]);
});
