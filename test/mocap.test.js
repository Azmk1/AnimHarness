// The mocap pipeline's real behaviour: parsing the CMU files, the forward kinematics convention, the
// stride the retarget picks, and how faithfully it lands on the rig. The convention assertions are the
// point - a wrong reading of the ASF's `axis` order produces a skeleton that still parses but bends its
// knees backwards.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { clipByName, loadClips, ROOT_DIR } from "../src/library.js";
import { apply3, cross3, dot3, length3, mul3, readMocap, rotationFromEuler } from "../src/mocap.js";
import { validateClip } from "../src/motion.js";
import { clearSwingFeet, findCycle, footLowest, hipToAnkle, LIMB_SOURCES, PARENT, poseAtFrame, R15_LIMB_REST, walkClipFromMocap, worstGimbal } from "../src/retarget.js";

const MOCAP_DIR = join(ROOT_DIR, "data", "mocap", "cmu-02_01");
const read = (name) => readFileSync(join(MOCAP_DIR, name), "utf8");
const mocap = readMocap(read("02.asf"), read("02_01.amc"));
const cycle = findCycle(mocap);
const START = 11; // the left thigh's most-backward frame, where the stride starts

const degrees = (a, b) => (Math.atan2(length3(cross3(a, b)), dot3(a, b)) * 180) / Math.PI;

// The rig's accumulated rotations in rig space: a joint's XYZ triple turns in its parent's frame, and the
// direction it points a limb along is its rest direction rotated by that.
const accumulated = (pose) => {
  const rotation = (joint) => rotationFromEuler(...(pose[joint] ?? [0, 0, 0]));
  const A = { Root: rotation("Root") };
  A.Waist = mul3(A.Root, rotation("Waist"));
  A.Neck = mul3(A.Waist, rotation("Neck"));
  for (const [joint] of LIMB_SOURCES) A[joint] = mul3(A[PARENT[joint]], rotation(joint));
  return A;
};
const limbDirection = (pose, joint) => apply3(accumulated(pose)[joint], R15_LIMB_REST[joint]);

test("reads the CMU skeleton and every frame of the trial", () => {
  assert.equal(mocap.frames.length, 343);
  assert.equal(mocap.asf.parent.get("lfemur"), "lhipjoint");
  assert.equal(mocap.asf.parent.get("lhipjoint"), "root");
  assert.equal(mocap.asf.order[0], "lhipjoint");
  assert.deepEqual(mocap.frames[0].root.position, [10.4194, 16.7048, -30.1003]);
  // Every bone's direction stays unit length and every bone has a position.
  for (const index of [0, 100, 342]) {
    const frame = mocap.frames[index];
    for (const bone of mocap.asf.order) {
      assert.ok(Math.abs(length3(frame.directions[bone]) - 1) < 1e-9, `${bone} is not a unit vector`);
      assert.equal(frame.positions[bone].length, 3);
    }
  }
});

test("forward kinematics lands in the real world: feet on the floor, head over the pelvis, knees that only bend one way", () => {
  const flexion = mocap.frames.map((f) => degrees(f.directions.lfemur, f.directions.ltibia));
  assert.ok(Math.min(...flexion) > 3, `knee hyperextended to ${Math.min(...flexion).toFixed(1)} deg`);
  assert.ok(Math.max(...flexion) < 100, `knee bent to ${Math.max(...flexion).toFixed(1)} deg`);
  const toeLow = Math.min(...mocap.frames.map((f) => f.positions.ltoes[1]));
  const ankleHigh = Math.max(...mocap.frames.map((f) => f.positions.lfoot[1]));
  assert.ok(toeLow > -3 && toeLow < 3, `the toe tip should sit near the capture origin's floor, got ${toeLow.toFixed(2)}`);
  assert.ok(ankleHigh - toeLow < 5, "an ankle 5+ units above the lowest toe means the skeleton is not standing");
  for (const frame of mocap.frames) {
    assert.ok(frame.positions.head[1] > frame.positions.lowerback[1], "head below the lower back");
    assert.ok(frame.positions.lowerback[1] > frame.positions.lfoot[1], "pelvis below the ankle");
  }
});

test("the stride it picks is one the whole body repeats, and the legs alternate inside it", () => {
  assert.ok(cycle.frames > 100 && cycle.frames < 140, `stride of ${cycle.frames} frames`);
  // The gap is the worst leg or upper-arm mismatch between the cycle's two ends, in degrees. Choosing on a
  // mean once accepted 13 degrees here, which the loop then had to snap back inside one keyframe.
  assert.ok(cycle.gap < 6, `worst limb closure ${cycle.gap.toFixed(1)} deg`);
  // Compare the forward swing, a scalar: both thighs point mostly down, and a person's two legs differ by
  // a few degrees of abduction, so a 3D direction would measure their asymmetry instead of their timing.
  const swing = (i, bone) => (Math.atan2(mocap.frames[i].directions[bone][2], -mocap.frames[i].directions[bone][1]) * 180) / Math.PI;
  const half = Math.round(cycle.frames / 2);
  assert.ok(swing(START, "lfemur") > 20, `the left thigh is not forward at the stride's start (${swing(START, "lfemur").toFixed(1)} deg)`);
  // Human capture is asymmetric - forward reach exceeds backward extension - so assert the sign and the
  // swap, not equal magnitudes.
  assert.ok(swing(START, "rfemur") < -10, `the right thigh is not backward when the left one is forward (${swing(START, "rfemur").toFixed(1)} deg)`);
  assert.ok(Math.abs(swing(START, "lfemur") - swing(START + half, "rfemur")) < 10, "half a stride later the right leg is not where the left leg was");
  assert.ok(Math.abs(swing(START, "rfemur") - swing(START + half, "lfemur")) < 10, "the legs do not swap places over half a stride");
  assert.ok(Math.abs(swing(START, "lfemur") - swing(START + cycle.frames, "lfemur")) < 10, "the left leg is not back where it started a stride later");
});

test("retargeted limbs point where the source's limbs point", () => {
  const scale = hipToAnkle / length3(mocap.frames[START].positions.lfoot.map((v, i) => v - mocap.frames[START].positions.lfemur[i]));
  for (let step = 0; step <= 12; step++) {
    const frame = START + Math.round((step / 12) * cycle.frames);
    const { pose } = poseAtFrame(mocap, frame, START, scale);
    for (const [joint, bone] of LIMB_SOURCES) {
      const wanted = mocap.frames[frame].directions[bone].map((v, i) => v * [-1, 1, -1][i]);
      const off = degrees(limbDirection(pose, joint), wanted);
      assert.ok(off < 0.01, `${joint} at frame ${frame} is ${off.toFixed(3)} deg off the source`);
    }
  }
});

test("a generated walk is Motion IR that loops exactly, stays gimbal-safe and keeps its knee in the source's range", () => {
  const clip = walkClipFromMocap(mocap, cycle);
  assert.deepEqual(validateClip(clip), []);
  assert.equal(clip.loop, true);
  assert.ok(worstGimbal(clip) < 1.5, "a middle Euler angle is near +-90 deg, where the decomposition is unstable");
  assert.deepEqual(clip.keyframes.at(-1).pose, clip.keyframes[0].pose);
  assert.deepEqual(clip.keyframes.at(-1).offset, clip.keyframes[0].offset);
  for (const key of clip.keyframes) {
    assert.equal(Object.keys(key.offset).join(","), "Root");
    assert.ok(Math.abs(key.offset.Root[1]) < 0.2, "pelvis bob larger than a fifth of a stud");
    assert.ok(Math.abs(key.offset.Root[0]) < 0.2, "pelvis sway larger than a fifth of a stud");
  }
  // Knee flexion measured the way the source was: the angle between the thigh and the shin.
  const flexion = clip.keyframes.map((key) => degrees(limbDirection(key.pose, "LeftHip"), limbDirection(key.pose, "LeftKnee")));
  assert.ok(Math.min(...flexion) > 4, `knee straighter than the source's 8.6 deg (got ${Math.min(...flexion).toFixed(1)})`);
  assert.ok(Math.max(...flexion) > 60, `knee never bends through the swing (max ${Math.max(...flexion).toFixed(1)})`);
});

test("the shipped walk clip is the file the generator produces", () => {
  const shipped = clipByName(loadClips(), "R15WalkMocap");
  assert.ok(shipped, "clips/R15WalkMocap.json is missing");
  assert.deepEqual(validateClip(shipped), []);
  assert.equal(shipped.loop, true);
  assert.equal(shipped.keyframes.length, 17);
  assert.deepEqual(shipped, walkClipFromMocap(mocap, { ...cycle, name: "R15WalkMocap" }));
});

test("the foot model matches the rig: the shipped walk's key lows read as measured in Studio", () => {
  const shipped = clipByName(loadClips(), "R15WalkMocap");
  // Studio, Play mode on the shipped clip: left low 0.115 / right 0.033 at t=0; right low 0.050 at t=0.2792.
  assert.ok(Math.abs(footLowest(shipped.keyframes[0], "Left") - 0.115) < 0.002);
  assert.ok(Math.abs(footLowest(shipped.keyframes[0], "Right") - 0.033) < 0.002);
  assert.ok(Math.abs(footLowest(shipped.keyframes[4], "Right") - 0.05) < 0.002);
});

test("the rest calibration is the measured neutral rig: legs and forearms hang straight down", () => {
  // Measured on AnimHarnessR15 with every AnimationConstraint.Transform cleared to identity (Phase 6B).
  // The Day-12 table was read off a rig frozen mid-pose, which tilted the legs and arms off the rest.
  const down = [0, -1, 0];
  assert.deepEqual(R15_LIMB_REST.LeftHip.map((v) => Math.round(v * 1e4) / 1e4), down);
  assert.deepEqual(R15_LIMB_REST.LeftKnee.map((v) => Math.round(v * 1e4) / 1e4), down);
  assert.deepEqual(R15_LIMB_REST.LeftElbow.map((v) => Math.round(v * 1e4) / 1e4), down);
  assert.ok(Math.abs(hipToAnkle - 1.9304) < 0.001);
  // The upper arm's A-pose points out and 57 degrees below horizontal, with no Z lean.
  assert.ok(Math.abs(R15_LIMB_REST.LeftShoulder[2]) < 0.001);
  assert.ok(Math.abs((Math.atan2(-R15_LIMB_REST.LeftShoulder[1], -R15_LIMB_REST.LeftShoulder[0]) * 180) / Math.PI - 57.1) < 0.5);
});

test("the corrected walk lifts only the swinging ankle and clears the floor", () => {
  const original = clipByName(loadClips(), "R15WalkMocap");
  const cleared = clipByName(loadClips(), "R15WalkMocapClear");
  assert.ok(cleared, "clips/R15WalkMocapClear.json is missing");
  assert.deepEqual(validateClip(cleared), []);
  assert.deepEqual(cleared.keyframes.map((k) => k.time), original.keyframes.map((k) => k.time));
  assert.deepEqual(cleared.keyframes.at(-1).pose, cleared.keyframes[0].pose);
  assert.deepEqual(cleared.keyframes.at(-1).offset, cleared.keyframes[0].offset);
  const expected = clearSwingFeet({ ...original, name: "R15WalkMocapClear" }, mocap, cycle);
  assert.deepEqual(cleared, expected);

  // The source's stance foot travels backward (negative Z); its swing foot forward. Only swing keys may
  // change, and only toe-up.
  const keys = original.keyframes.length - 1;
  for (let k = 0; k < keys; k++) {
    const frame = cycle.start + Math.round((k / keys) * cycle.frames);
    for (const [joint, bone] of [["LeftAnkle", "lfoot"], ["RightAnkle", "rfoot"]]) {
      const before = original.keyframes[k].pose[joint][0];
      const after = cleared.keyframes[k].pose[joint][0];
      const z = (i) => mocap.frames[i].positions[bone][2] - mocap.frames[i].root.position[2];
      const swing = z(Math.min(frame + 2, mocap.frames.length - 1)) - z(Math.max(frame - 2, 0));
      assert.ok(after >= before, `${joint} key ${k} rotated the wrong way`);
      if (swing > 0 && footLowest(original.keyframes[k], joint === "LeftAnkle" ? "Left" : "Right") < -0.005) {
        assert.ok(footLowest(cleared.keyframes[k], joint === "LeftAnkle" ? "Left" : "Right") >= 0.02, `${joint} key ${k} still drags`);
      } else if (swing <= 0) {
        assert.equal(after, before, `${joint} key ${k} is planted and must not move`);
      }
    }
  }
  // The one near-floor swing key (the right foot just after toe-off) is lifted above the clearance line.
  assert.ok(footLowest(original.keyframes[1], "Right") < 0.02);
  assert.ok(footLowest(cleared.keyframes[1], "Right") >= 0.04);
});

test("refuses motion data that does not match its skeleton", () => {
  const amc = read("02_01.amc").split(/\r?\n/);
  const line = amc.findIndex((l) => l.startsWith("lfemur "));
  assert.ok(line > 0, "the fixture no longer has an lfemur line");
  amc[line] = "lfemur 1.0"; // lfemur declares rx ry rz, so a single value cannot be read
  assert.throws(() => readMocap(read("02.asf"), amc.join("\n")), /lfemur/);
});
