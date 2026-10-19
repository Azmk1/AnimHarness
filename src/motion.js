// Motion IR v1: the only clip format AnimHarness reads. Luau, AnimSaves and diffs all derive from it.
// Angles are radians, XYZ Euler, relative to the rig's own rest pose (Pose.CFrame is parent-relative).

// Axes, measured in Studio on AnimHarnessR15 by rotating each joint +0.6 rad from neutral (Day 6);
// forward is -Z, the character's right is +X, up is +Y. Each joint turns in its parent's frame, so an
// axis means this only at rest: a bent parent carries the child's axes with it.
//   shoulders  X + swings the arm forward; Z + raises the right arm out/up and lowers the left one
//   elbows     X + swings the forearm forward; Z folds it in the arm's plane (Z + = up for a raised right arm)
//   hips/knees X + swings the leg forward; a knee bends with X -; Z + swings/rolls toward +X
//   ankles     X + lifts the toes; Z + rolls the foot toward +X
//   waist/neck X + leans/looks back; Z + tilts toward +X (the character's left); Y twists
// Rotation is XYZ Euler (CFrame.Angles = Rx·Ry·Rz), each angle limited to +-pi. Euler triplets are not
// unique near +-pi; a quaternion path would remove that limit (not needed yet).
// A keyframe may also carry `offset`, a joint -> [x, y, z] translation in studs, applied in that joint's
// rest frame before its rotation. Measured in Play mode (Day 7): translating the Root joint moves the
// pelvis and everything hanging from it while HumanoidRootPart stays put (the Animator writes the offset
// into the joint's Transform); a translation on the HumanoidRootPart pose is ignored. Only Root is
// accepted, because lowering the pelvis is the one case a rotation cannot express. That is not character
// movement: no clip can move HumanoidRootPart, so there is no world-space root motion and no foot locking.

export const IR_VERSION = 1;

// R15 profile: joint name -> the part whose motion that joint drives. Verified against
// AnimHarnessR15 (Motor6D + AnimationConstraint pair per joint, driven by the latter).
export const R15_JOINTS = {
  Root: "LowerTorso",
  Waist: "UpperTorso",
  Neck: "Head",
  LeftShoulder: "LeftUpperArm",
  LeftElbow: "LeftLowerArm",
  LeftWrist: "LeftHand",
  RightShoulder: "RightUpperArm",
  RightElbow: "RightLowerArm",
  RightWrist: "RightHand",
  LeftHip: "LeftUpperLeg",
  LeftKnee: "LeftLowerLeg",
  LeftAnkle: "LeftFoot",
  RightHip: "RightUpperLeg",
  RightKnee: "RightLowerLeg",
  RightAnkle: "RightFoot",
};

// Pose hierarchy the emitted sequence needs, root first; each Pose.CFrame is relative to its parent pose.
export const R15_POSE_CHAIN = [
  ["HumanoidRootPart", null],
  ["LowerTorso", "HumanoidRootPart"],
  ["UpperTorso", "LowerTorso"],
  ["Head", "UpperTorso"],
  ["LeftUpperArm", "UpperTorso"],
  ["LeftLowerArm", "LeftUpperArm"],
  ["LeftHand", "LeftLowerArm"],
  ["RightUpperArm", "UpperTorso"],
  ["RightLowerArm", "RightUpperArm"],
  ["RightHand", "RightLowerArm"],
  ["LeftUpperLeg", "LowerTorso"],
  ["LeftLowerLeg", "LeftUpperLeg"],
  ["LeftFoot", "LeftLowerLeg"],
  ["RightUpperLeg", "LowerTorso"],
  ["RightLowerLeg", "RightUpperLeg"],
  ["RightFoot", "RightLowerLeg"],
];

export const EASING_STYLES = ["Constant", "Linear", "Cubic"];
export const EASING_DIRECTIONS = ["In", "Out", "InOut"];

// Joints whose Pose may carry a translation. Root only: it lowers the pelvis; anything else would need
// retargeting rules we do not have.
export const R15_OFFSET_JOINTS = ["Root"];
export const MAX_OFFSET_STUDS = 5;

const CLIP_FIELDS = ["irVersion", "name", "rig", "loop", "keyframes"];
const FRAME_FIELDS = ["time", "pose", "easing", "offset"];

// Duration is the last keyframe time, so the two can never disagree.
export const clipDuration = (clip) => clip.keyframes?.at(-1)?.time ?? 0;

// A caller names a keyframe by time; this is how close that time has to be.
// Same tolerance as the AnimSaves diff, so a value read back from Studio still finds its keyframe.
export const TIME_TOLERANCE = 1e-3;

// How far apart two keyframes are: every joint rotation and offset either of them mentions, compared
// per component. Used to check that a loop closes on its own first keyframe.
const transformDistance = (a, b) => {
  const parts = (key) => [
    ...Object.entries(key?.pose ?? {}).flatMap(([joint, angles]) => angles.map((value, axis) => [`${joint}.${axis}`, value])),
    ...Object.entries(key?.offset ?? {}).flatMap(([joint, studs]) => studs.map((value, axis) => [`${joint}@${axis}`, value])),
  ];
  const left = new Map(parts(a).map(([name, value]) => [name, value]));
  const right = new Map(parts(b).map(([name, value]) => [name, value]));
  let worst = 0;
  for (const name of new Set([...left.keys(), ...right.keys()])) {
    worst = Math.max(worst, Math.abs((left.get(name) ?? 0) - (right.get(name) ?? 0)));
  }
  return worst;
};

// A loop seam is exact by construction, but a hand-edited clip deserves a little slack.
const LOOP_TOLERANCE = 1e-6;

// Returns a copy of `clip` with one joint's rotation replaced in the keyframe at `time`,
// plus that keyframe's index. Only that frame and that joint change; every other keyframe,
// joint, offset and easing value is carried through untouched.
export function patchKeyframe(clip, { time, joint, rotation }) {
  if (!(joint in R15_JOINTS)) {
    throw new Error(`unknown joint ${JSON.stringify(joint)}; known joints: ${Object.keys(R15_JOINTS).join(", ")}`);
  }
  const index = clip.keyframes.findIndex((key) => Math.abs(key.time - time) <= TIME_TOLERANCE);
  if (index < 0) {
    throw new Error(`no keyframe at ${time}s; the clip has ${clip.keyframes.map((key) => key.time).join(", ")}`);
  }
  const keyframes = clip.keyframes.map((key, i) => (i === index ? { ...key, pose: { ...key.pose, [joint]: rotation } } : key));
  return { clip: { ...clip, keyframes }, index };
}

// Returns the list of problems; empty means valid.
export function validateClip(clip) {
  const problems = [];
  if (!clip || typeof clip !== "object") return ["clip must be an object"];
  for (const field of Object.keys(clip)) {
    if (!CLIP_FIELDS.includes(field)) problems.push(`unknown clip field ${field}`);
  }
  if (clip.irVersion !== IR_VERSION) problems.push(`irVersion must be ${IR_VERSION}`);
  if (typeof clip.name !== "string" || !clip.name) problems.push("name must be a non-empty string");
  if (clip.rig !== "R15") problems.push("rig must be R15 (the only supported profile)");
  if (typeof clip.loop !== "boolean") problems.push("loop must be a boolean");
  if (!Array.isArray(clip.keyframes)) return [...problems, "keyframes must be an array"];

  const keys = clip.keyframes;
  if (keys.length < 2) problems.push("needs at least two keyframes");
  if (keys[0]?.time !== 0) problems.push("first keyframe must be at time 0");
  keys.forEach((key, i) => {
    for (const field of Object.keys(key)) {
      if (!FRAME_FIELDS.includes(field)) problems.push(`keyframe ${i}: unknown field ${field}`);
    }
    if (!Number.isFinite(key.time) || key.time < 0) problems.push(`keyframe ${i}: time must be a finite non-negative number`);
    if (i > 0 && !(key.time > keys[i - 1].time)) problems.push(`keyframe ${i}: time not increasing`);
    if (!key.pose || typeof key.pose !== "object") problems.push(`keyframe ${i}: pose must be an object`);
    for (const [joint, angles] of Object.entries(key.pose ?? {})) {
      if (!(joint in R15_JOINTS)) problems.push(`keyframe ${i}: unknown joint ${joint}`);
      if (!Array.isArray(angles) || angles.length !== 3) problems.push(`keyframe ${i}: ${joint} needs 3 angles`);
      else if (!angles.every((a) => Number.isFinite(a) && Math.abs(a) <= Math.PI)) {
        problems.push(`keyframe ${i}: ${joint} angles must be finite and within ±π`);
      }
    }
    if (key.offset !== undefined) {
      if (!key.offset || typeof key.offset !== "object" || Array.isArray(key.offset)) {
        problems.push(`keyframe ${i}: offset must be an object of joint -> [x, y, z]`);
      } else {
        for (const [joint, studs] of Object.entries(key.offset)) {
          if (!R15_OFFSET_JOINTS.includes(joint)) {
            problems.push(`keyframe ${i}: unsupported translation joint ${joint} (allowed: ${R15_OFFSET_JOINTS.join(", ")})`);
          }
          if (!Array.isArray(studs) || studs.length !== 3) problems.push(`keyframe ${i}: ${joint} offset needs 3 studs`);
          else if (!studs.every((value) => Number.isFinite(value) && Math.abs(value) <= MAX_OFFSET_STUDS)) {
            problems.push(`keyframe ${i}: ${joint} offset must be finite and within ±${MAX_OFFSET_STUDS} studs`);
          }
        }
      }
    }
    if (key.easing !== undefined) {
      const { style, direction } = key.easing;
      for (const field of Object.keys(key.easing)) {
        if (field !== "style" && field !== "direction") problems.push(`keyframe ${i}: unknown easing field ${field}`);
      }
      if (!EASING_STYLES.includes(style)) problems.push(`keyframe ${i}: easing style must be one of ${EASING_STYLES.join("/")}`);
      if (!EASING_DIRECTIONS.includes(direction)) problems.push(`keyframe ${i}: easing direction must be one of ${EASING_DIRECTIONS.join("/")}`);
    }
  });
  const last = keys.at(-1);
  const lastOffset = Object.values(last?.offset ?? {}).flat();
  const awayFromNeutral =
    last && (Object.values(last.pose ?? {}).some((angles) => angles.some((a) => a !== 0)) || lastOffset.some((value) => value !== 0));
  if (clip.loop) {
    // A looping clip's seam is its first keyframe, not the rest pose; a walk cycle never passes through
    // neutral, so requiring that would rule out exactly the clips `loop: true` exists for.
    if (transformDistance(keys[0], last) > LOOP_TOLERANCE) {
      problems.push("a looping clip must end with the same pose and offset as its first keyframe");
    }
  } else if (awayFromNeutral) {
    problems.push("must end in neutral pose");
  }
  return problems;
}
