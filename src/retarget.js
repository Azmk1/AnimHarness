// Retarget a human mocap walk onto R15. Two kinds of mapping, on purpose:
// - Torso, pelvis and head use each source bone's rotation DELTA from the reference frame, so the
//   character keeps its own rest pose and only inherits the motion (twist included).
// - Limbs use each source bone's absolute world DIRECTION, because the R15 rest pose is a wide A-pose
//   while a walking human's arms hang down: copying deltas would leave the arms out sideways, matching
//   directions makes them hang and swing where the source's do.
// The two sides differ in shape, not in scale, so no per-joint stretch is applied; the only scale used
// is the pelvis translation (bob and sway), as a ratio of hip-to-ankle length.
import { IR_VERSION } from "./motion.js";
import {
  apply3, cross3, dot3, eulerFromMatrix, length3, mul3, normalize3, rotationFromEuler, rotationFromTo,
  sub3, transpose3,
} from "./mocap.js";

// Source axes: X left, Y up, Z forward (verified against CMU 02_01: root Z runs -30 -> +30 over the walk).
// Roblox: X right, Y up, Z back. Two flips, so the mirror is a proper rotation and rotations mirror as M*r*M.
const MIRROR = [-1, 1, -1];
const mirrorVector = (v) => [v[0] * MIRROR[0], v[1] * MIRROR[1], v[2] * MIRROR[2]];
const mirrorMatrix = (m) => m.map((value, i) => value * MIRROR[Math.floor(i / 3)] * MIRROR[i % 3]);

// R15 joint pivots relative to HumanoidRootPart, in studs, measured on AnimHarnessR15 at its animation
// rest: every AnimationConstraint.Transform cleared to identity and the rig attachment pairs coincident.
// This rig's constraints are kinematic and keep their last Transform after tracks stop, so an idle rig
// is posed, not at rest - the first version of this table was read that way, tilting the legs ~6 deg and
// the arms ~50 deg off the true rest (the segment lengths were right all along). Limb directions below
// are differences of these, so this table is the only geometry the retarget needs. Right side mirrors X.
const LEFT_PIVOTS = {
  Waist: [0, -0.6, 0],
  Neck: [0, 1.098, 0],
  Shoulder: [-0.9716, 0.8465, 0],
  Elbow: [-1.4717, 0.0727, 0],
  Wrist: [-1.4717, -0.7343, 0],
  HandCentre: [-1.4721, -0.8659, 0],
  Hip: [-0.5, -1.0, 0],
  Knee: [-0.5, -1.9207, 0],
  Ankle: [-0.5, -2.9304, 0],
  // Foot points forward from the ankle to the front face of the foot part (half of its 1.0 depth).
  Toe: [-0.5, -3.0364, -0.5005],
};
export const R15_LEFT_PIVOTS = LEFT_PIVOTS;
const mirrored = (p) => [-p[0], p[1], p[2]];
const side = (s, part) => (s === "Left" ? LEFT_PIVOTS[part] : mirrored(LEFT_PIVOTS[part]));

// Rest direction of each animated limb, in rig space. These are what the source directions are matched to.
export const R15_LIMB_REST = {};
for (const s of ["Left", "Right"]) {
  const d = (a, b) => normalize3(sub3(side(s, b), side(s, a)));
  R15_LIMB_REST[`${s}Shoulder`] = d("Shoulder", "Elbow");
  R15_LIMB_REST[`${s}Elbow`] = d("Elbow", "Wrist");
  R15_LIMB_REST[`${s}Wrist`] = d("Wrist", "HandCentre");
  R15_LIMB_REST[`${s}Hip`] = d("Hip", "Knee");
  R15_LIMB_REST[`${s}Knee`] = d("Knee", "Ankle");
  R15_LIMB_REST[`${s}Ankle`] = d("Ankle", "Toe");
}

// Which source bone carries each animated R15 joint. `dir` joints match directions; `rot` joints copy
// the bone's rotation delta from the reference frame. Parent = the R15 joint each one hangs from.
export const LIMB_SOURCES = [
  ["LeftShoulder", "lhumerus"],
  ["LeftElbow", "lradius"],
  ["LeftWrist", "lwrist"],
  ["RightShoulder", "rhumerus"],
  ["RightElbow", "rradius"],
  ["RightWrist", "rwrist"],
  ["LeftHip", "lfemur"],
  ["LeftKnee", "ltibia"],
  ["LeftAnkle", "lfoot"],
  ["RightHip", "rfemur"],
  ["RightKnee", "rtibia"],
  ["RightAnkle", "rfoot"],
];
export const PARENT = {
  Root: null, Waist: "Root", Neck: "Waist",
  LeftShoulder: "Waist", LeftElbow: "LeftShoulder", LeftWrist: "LeftElbow",
  RightShoulder: "Waist", RightElbow: "RightShoulder", RightWrist: "RightElbow",
  LeftHip: "Root", LeftKnee: "LeftHip", LeftAnkle: "LeftKnee",
  RightHip: "Root", RightKnee: "RightHip", RightAnkle: "RightKnee",
};

export const hipToAnkle = length3(sub3(LEFT_PIVOTS.Ankle, LEFT_PIVOTS.Hip));

// Foot geometry measured in Play mode on AnimHarnessR15, where the foot is one rigid box: 1.0089 x 0.312
// x 1.0011 studs, its ankle attachment 0.106 above the centre, and the thigh/shin pivots 0.9204 and 1.01
// studs apart. These are the numbers the clearance pass below solves against.
const FOOT_HALF = [1.0089 / 2, 0.312 / 2, 1.0011 / 2];
const FOOT_ANKLE_HEIGHT = 0.106;
const LEG_REST = { root: 2.1924, hip: 2.1924, knee: 1.272, ankle: 0.262 };
const SWING_CLEARANCE = 0.04;
const MAX_TOE_UP = Math.PI / 6;

// Pose one source frame as Motion IR angles. `ref` is the frame everything rotational is relative to.
// Returns { pose, offset } - offset only ever touches Root, the joint Motion IR allows a translation on.
export function poseAtFrame(mocap, frameIndex, refIndex, scale) {
  const frame = mocap.frames[frameIndex];
  const ref = mocap.frames[refIndex];
  const pose = {};
  const absolute = {};
  const delta = (bone) => mirrorMatrix(mul3(frame.rotations[bone], transpose3(ref.rotations[bone])));

  absolute.Root = delta("root");
  pose.Root = eulerFromMatrix(absolute.Root);
  for (const [joint, bone] of [["Waist", "thorax"], ["Neck", "head"]]) {
    absolute[joint] = delta(bone);
    pose[joint] = eulerFromMatrix(mul3(transpose3(absolute[PARENT[joint]]), absolute[joint]));
  }
  for (const [joint, bone] of LIMB_SOURCES) {
    const target = mirrorVector(frame.directions[bone]);
    // Minimal-twist rotation that points the rig's rest limb along the source's direction.
    absolute[joint] = rotationFromTo(R15_LIMB_REST[joint], target);
    pose[joint] = eulerFromMatrix(mul3(transpose3(absolute[PARENT[joint]]), absolute[joint]));
  }

  const moved = sub3(frame.root.position, ref.root.position);
  return { pose, offset: { Root: [-moved[0] * scale, moved[1] * scale, 0] } };
}

// The cycle to loop: start at the left thigh's most-backward frame, then take the later frame whose limb
// pose matches it best. A trial's cadence drifts a percent or two, so measuring beats assuming a period.
export function findCycle(mocap, { min = 90, max = 170 } = {}) {
  const swing = mocap.frames.map((f) => {
    const d = f.directions.lfemur;
    return Math.atan2(-d[2], -d[1]);
  });
  const smooth = swing.map((_, i) => (swing[Math.max(0, i - 1)] + swing[i] + swing[Math.min(swing.length - 1, i + 1)]) / 3);
  let start = -1;
  for (let i = 2; i + max < smooth.length; i++) {
    if (smooth[i] <= smooth[i - 1] && smooth[i] < smooth[i + 1]) {
      start = i;
      break;
    }
  }
  if (start < 0) throw new Error("no stride found: the left thigh never reaches its most-backward pose");
  // Both legs and both upper arms, and the WORST of them instead of an average: matching on a mean (and
  // on one leg) once accepted a stride that left the right knee 13 degrees from where it started, which
  // the loop then had to snap back in a single keyframe. Hands and toes stay out - CMU says their data is
  // noisy, and a noisy joint must not pick the stride.
  const SIGNATURE = ["lfemur", "ltibia", "rfemur", "rtibia", "lhumerus", "rhumerus"];
  const angle = (a, b) => (Math.atan2(length3(cross3(a, b)), dot3(a, b)) * 180) / Math.PI;
  const at = mocap.frames[start].directions;
  let best = null;
  for (let end = start + min; end <= Math.min(start + max, mocap.frames.length - 1); end++) {
    const other = mocap.frames[end].directions;
    const distance = Math.max(...SIGNATURE.map((bone) => angle(at[bone], other[bone])));
    if (!best || distance < best.distance) best = { end, distance };
  }
  return { start, frames: best.end - start, gap: best.distance };
}

// Clip generator: sample the retargeted pose at `keys` even steps around the cycle. Linear easing on
// every key, because the keys ARE the motion: an ease-in/out on each one would pulse the speed 15x a second.
export function walkClipFromMocap(mocap, { start, frames, keys = 16, name = "R15WalkMocap", fps = 120 }) {
  const scale = hipToAnkle / length3(sub3(mocap.frames[start].positions.lfoot, mocap.frames[start].positions.lfemur));
  // Four decimals is finer than the data, and -0 is normalised so the clip equals its own file once
  // written and read back (JSON writes -0 as 0).
  const round = (v) => {
    const rounded = Math.round(v * 1e4) / 1e4;
    return rounded === 0 ? 0 : rounded;
  };
  const sampled = [];
  for (let i = 0; i <= frames; i++) sampled.push(poseAtFrame(mocap, start + i, start, scale));
  // A capture trial drifts sideways while the subject walks, and a drift is not a sway: carried into a
  // looping clip it would smear the pelvis sideways all cycle and snap back at the seam. Remove the
  // straight-line trend, which leaves the weight shift that repeats.
  for (const axis of [0, 1]) {
    const drift = (sampled[frames].offset.Root[axis] - sampled[0].offset.Root[axis]) / frames;
    if (Math.abs(drift) * frames > 1e-4) {
      sampled.forEach((sample, i) => {
        sample.offset.Root[axis] = round(sample.offset.Root[axis] - drift * i);
      });
    }
  }
  const keyframes = [];
  for (let k = 0; k <= keys; k++) {
    const at = (k / keys) * frames;
    const lo = sampled[Math.floor(at)];
    const hi = sampled[Math.min(Math.ceil(at), frames)];
    const t = at - Math.floor(at);
    const blend = (a, b) => round(a + (b - a) * t);
    const pose = {};
    for (const joint of Object.keys(lo.pose)) {
      const a = lo.pose[joint], b = hi.pose[joint];
      pose[joint] = [blend(a[0], b[0]), blend(a[1], b[1]), blend(a[2], b[2])];
    }
    const offset = { Root: lo.offset.Root.map((value, i) => blend(value, hi.offset.Root[i])) };
    keyframes.push({ time: round((k / keys) * (frames / fps)), pose, offset, easing: { style: "Linear", direction: "In" } });
  }
  // A capture trial is not perfectly periodic: the best stride in this one still ends 3-5 degrees off on
  // the legs and ~15 on the hands, which CMU warns are noisy. Snapping the last key back onto the first
  // would spend all of that in the final segment, where it reads as a flick at the loop; spreading it
  // across the cycle costs under a degree per key and closes the loop exactly.
  const closure = keyframes[keyframes.length - 1];
  const share = (joint, axis) => (keyframes[0].pose[joint]?.[axis] ?? 0) - (closure.pose[joint]?.[axis] ?? 0);
  const offsetShare = (axis) => keyframes[0].offset.Root[axis] - closure.offset.Root[axis];
  keyframes.forEach((key, k) => {
    const at = k / keys;
    const pose = {};
    for (const [joint, angles] of Object.entries(key.pose)) {
      pose[joint] = angles.map((value, axis) => round(value + share(joint, axis) * at));
    }
    key.pose = pose;
    key.offset = { Root: key.offset.Root.map((value, axis) => round(value + offsetShare(axis) * at)) };
  });
  // The ramp lands the last key on the first one; repeating it exactly keeps that a guarantee rather than
  // an arithmetic hope.
  keyframes[keyframes.length - 1] = { ...keyframes[keyframes.length - 1], pose: { ...keyframes[0].pose }, offset: { Root: [...keyframes[0].offset.Root] } };
  return { irVersion: IR_VERSION, name, rig: "R15", loop: true, keyframes };
}

// Lowest world-space Y of one foot's box for a key, from the clip's own pose. The leg's rest pivots and
// the foot box are the measured rig's, so this reproduces what Studio reports for the same key.
export function footLowest(key, side) {
  const S = side === "Left" ? "Left" : "Right";
  const hipX = side === "Left" ? -0.5 : 0.5;
  const pose = key.pose;
  const rotation = (joint) => rotationFromEuler(...(pose[joint] ?? [0, 0, 0]));
  const A = {
    Root: rotation("Root"),
    Hip: mul3(rotation("Root"), rotation(`${S}Hip`)),
  };
  A.Knee = mul3(A.Hip, rotation(`${S}Knee`));
  A.Ankle = mul3(A.Knee, rotation(`${S}Ankle`));
  const offset = key.offset?.Root ?? [0, 0, 0];
  const rootRest = [0, LEG_REST.root, 0];
  const hipRest = [hipX, LEG_REST.hip, 0];
  const moved = apply3(A.Root, sub3(hipRest, rootRest));
  const hip = [rootRest[0] + offset[0] + moved[0], rootRest[1] + offset[1] + moved[1], rootRest[2] + offset[2] + moved[2]];
  const knee = apply3(A.Hip, [0, LEG_REST.knee - LEG_REST.hip, 0]);
  const ankle = apply3(A.Knee, [0, LEG_REST.ankle - LEG_REST.knee, 0]);
  const centre = apply3(A.Ankle, [0, -FOOT_ANKLE_HEIGHT, 0]);
  let low = Infinity;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const corner = apply3(A.Ankle, [sx * FOOT_HALF[0], -FOOT_HALF[1], sz * FOOT_HALF[2]]);
      low = Math.min(low, hip[1] + knee[1] + ankle[1] + centre[1] + corner[1]);
    }
  }
  return low;
}

// The source's swing foot is pitched down by the leg; on R15's rigid one-stud foot that puts a toe
// corner under the floor even where the ankle itself is near neutral. For each key with the source foot
// travelling forward, rotate the ankle toe-up just enough to clear the box, blended by speed so contact
// keys and stance articulation keep every degree the source gives them. The original clip is untouched.
export function clearSwingFeet(clip, mocap, cycle, keys = clip.keyframes.length - 1) {
  const scale = hipToAnkle / length3(sub3(mocap.frames[cycle.start].positions.lfoot, mocap.frames[cycle.start].positions.lfemur));
  const smooth = (t) => {
    t = Math.min(1, Math.max(0, t));
    return t * t * (3 - 2 * t);
  };
  const speed = (bone, frame) => {
    const lo = Math.max(0, frame - 2), hi = Math.min(mocap.frames.length - 1, frame + 2);
    const z = (i) => mocap.frames[i].positions[bone][2] - mocap.frames[i].root.position[2];
    return ((z(hi) - z(lo)) / ((hi - lo) / 120)) * scale;
  };
  const keyframes = clip.keyframes.map((key, k) => {
    if (k === keys) return key; // replaced by the first key below, so the loop stays exact
    const frame = cycle.start + Math.round((k / keys) * cycle.frames);
    const pose = { ...key.pose };
    for (const [joint, bone, side] of [["LeftAnkle", "lfoot", "Left"], ["RightAnkle", "rfoot", "Right"]]) {
      const weight = smooth((speed(bone, frame) - 0.2) / 1); // 0 at a planted foot, 1 in full swing
      if (weight <= 0 || footLowest(key, side) >= SWING_CLEARANCE) continue;
      for (let d = 1; d <= (MAX_TOE_UP * 180) / Math.PI; d++) {
        const x = pose[joint][0] + (weight * d * Math.PI) / 180;
        const candidate = { ...key, pose: { ...pose, [joint]: [x, pose[joint][1], pose[joint][2]] } };
        if (footLowest(candidate, side) >= SWING_CLEARANCE) {
          pose[joint] = [Math.round(x * 1e4) / 1e4, pose[joint][1], pose[joint][2]];
          break;
        }
      }
    }
    return { ...key, pose };
  });
  keyframes[keys] = { ...keyframes[keys], pose: { ...keyframes[0].pose }, offset: { Root: [...keyframes[0].offset.Root] } };
  return { ...clip, keyframes };
}

// Largest |middle Euler angle| in a clip: near +-90 degrees the XYZ decomposition is unstable, so the
// generator's caller can fail loudly instead of shipping a pose that flips between neighbouring frames.
export function worstGimbal(clip) {
  return clip.keyframes.reduce((worst, key) => Math.max(worst, ...Object.values(key.pose).map((a) => Math.abs(a[1]))), 0);
}

export { MIRROR, mirrorMatrix, mirrorVector, dot3, cross3 };
