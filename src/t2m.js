// Provider adapter: HumanML3D-style 22-joint world positions (what text-to-motion models such as
// MoMask save) -> Motion IR. Same mapping philosophy as the CMU retarget in retarget.js: limbs match
// absolute bone directions against the rig's rest directions, the pelvis translation scales by leg
// length, and one axis flip maps the source's X-left/Z-forward onto Roblox's X-right/Z-back.
// Positions carry no twist, so hand orientation and the spine's twist around its own axis are not in
// the data and stay at zero; the source's clavicle has no R15 joint and folds into the shoulder.
import { IR_VERSION } from "./motion.js";
import { apply3, cross3, eulerFromMatrix, length3, mul3, normalize3, rotationFromTo, sub3, transpose3 } from "./mocap.js";
import { PARENT, R15_LIMB_REST, footLowest, hipToAnkle, mirrorMatrix, mirrorVector } from "./retarget.js";

// HumanML3D joint order (SMPL body without hands). The R15 joints these feed are the 15 of Motion IR.
const J = {
  hips: 0, leftUpLeg: 1, rightUpLeg: 2, spine: 3, leftLeg: 4, rightLeg: 5, spine1: 6,
  leftFoot: 7, rightFoot: 8, spine2: 9, leftToeBase: 10, rightToeBase: 11, neck: 12,
  leftShoulder: 13, rightShoulder: 14, head: 15, leftArm: 16, rightArm: 17, leftForeArm: 18,
  rightForeArm: 19, leftHand: 20, rightHand: 21,
};

// R15 joint <- source bone (as two joint indices whose difference is the bone direction). Wrists are
// missing: the 22-joint skeleton has no hand tip, so wrist rotation is underdetermined and stays 0.
const DIRECTIONS = [
  ["LeftShoulder", J.leftArm, J.leftForeArm],
  ["LeftElbow", J.leftForeArm, J.leftHand],
  ["RightShoulder", J.rightArm, J.rightForeArm],
  ["RightElbow", J.rightForeArm, J.rightHand],
  ["LeftHip", J.leftUpLeg, J.leftLeg],
  ["LeftKnee", J.leftLeg, J.leftFoot],
  ["LeftAnkle", J.leftFoot, J.leftToeBase],
  ["RightHip", J.rightUpLeg, J.rightLeg],
  ["RightKnee", J.rightLeg, J.rightFoot],
  ["RightAnkle", J.rightFoot, J.rightToeBase],
];

// Minimal .npy reader for the C-contiguous numeric arrays model code saves (header v1/v2). Anything
// else - Fortran order, exotic dtypes, truncation - is refused rather than half-read.
export function readNpy(buffer) {
  const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  if (bytes.length < 10 || bytes[0] !== 0x93 || bytes.toString("latin1", 1, 6) !== "NUMPY") {
    throw new Error("not a .npy file (bad magic)");
  }
  const major = bytes[6];
  const headerStart = major === 1 ? 10 : 12;
  const headerLength = major === 1 ? bytes.readUInt16LE(8) : bytes.readUInt32LE(8);
  const header = bytes.toString("latin1", headerStart, headerStart + headerLength);
  const descr = /'descr':\s*'([^']+)'/.exec(header)?.[1];
  const shapeMatch = /'shape':\s*\(([^)]*)\)/.exec(header)?.[1];
  if (!descr || !shapeMatch) throw new Error("unrecognized .npy header");
  if (!/'fortran_order':\s*False/.test(header)) throw new Error("Fortran-order .npy is not supported");
  const shape = shapeMatch.split(",").map((part) => part.trim()).filter(Boolean).map(Number);
  if (shape.some((n) => !Number.isInteger(n) || n <= 0)) throw new Error(`bad .npy shape (${shapeMatch})`);
  const sizes = { "<f4": 4, "<f8": 8, "|f4": 4, "|f8": 8 };
  const size = sizes[descr];
  if (!size) throw new Error(`unsupported .npy dtype ${descr} (expected float32/float64)`);
  const count = shape.reduce((a, b) => a * b, 1);
  const dataStart = headerStart + headerLength;
  if (bytes.length < dataStart + count * size) throw new Error("truncated .npy data");
  const data = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    data[i] = size === 4 ? bytes.readFloatLE(dataStart + i * 4) : bytes.readDoubleLE(dataStart + i * 8);
  }
  return { shape, data };
}

// Four decimals is finer than model output, and -0 is normalised so a clip equals its own file once
// written and read back (JSON writes -0 as 0).
const round = (v) => {
  const rounded = Math.round(v * 1e4) / 1e4;
  return rounded === 0 ? 0 : rounded;
};

// Hips orientation from the pelvis' own landmarks: left axis from the two hip joints, up from
// hips->neck, forward as their cross. Returns a row-major matrix with the body axes as columns.
const hipsFrame = (f) => {
  const left = normalize3(sub3(f[J.leftUpLeg], f[J.rightUpLeg]));
  const up = normalize3(sub3(f[J.neck], f[J.hips]));
  const forward = normalize3(cross3(left, up));
  const up2 = normalize3(cross3(forward, left));
  return [left[0], up2[0], forward[0], left[1], up2[1], forward[1], left[2], up2[2], forward[2]];
};

// Convert 22-joint positions per frame into a one-shot Motion IR clip. `fps` is the source rate
// (HumanML3D models emit 20), `keyStep` keeps every nth source frame as a key, and `settle` seconds
// after the last source frame blend to the rig rest pose - Motion IR requires a neutral end for
// loop:false clips, and the generated motion is not guaranteed to end exactly at rest.
export function t2mToClip(frames, { name = "R15VictoryAI", fps = 20, keyStep = 2, settle = 0.5 } = {}) {
  if (!Array.isArray(frames) || frames.length < 2) throw new Error("t2mToClip: needs at least 2 frames of 22 [x, y, z] joints");
  frames.forEach((frame, i) => {
    if (!Array.isArray(frame) || frame.length !== 22 || frame.some((j) => !Array.isArray(j) || j.length !== 3 || j.some((v) => !Number.isFinite(v)))) {
      throw new Error(`t2mToClip: frame ${i} is not 22 finite [x, y, z] joints`);
    }
  });
  if (!Number.isInteger(keyStep) || keyStep < 1) throw new Error("t2mToClip: keyStep must be a positive integer");

  // The convention is checked on the data, not assumed: left hip on +X and toes pointing +Z is the
  // HumanML3D canon this adapter's mirror is built for.
  const firstFrames = frames.slice(0, 5);
  const meanVec = (vecs) => vecs.reduce((acc, v) => acc.map((x, i) => x + v[i] / vecs.length), [0, 0, 0]);
  const leftAxis = meanVec(firstFrames.map((f) => sub3(f[J.leftUpLeg], f[J.rightUpLeg])));
  const toeForward = meanVec(firstFrames.map((f) => {
    const l = sub3(f[J.leftToeBase], f[J.leftFoot]);
    const r = sub3(f[J.rightToeBase], f[J.rightFoot]);
    return [(l[0] + r[0]) / 2, (l[1] + r[1]) / 2, (l[2] + r[2]) / 2];
  }));
  if (!(leftAxis[0] > 0)) throw new Error("t2mToClip: source is not X-left (left hip not on +X); the axis map does not apply");
  if (!(toeForward[2] > 0)) throw new Error("t2mToClip: source is not Z-forward (toes not ahead of ankles); the axis map does not apply");

  // Bone lengths jitter frame to frame in model output; the mean over the clip is the stable scale.
  const leg = frames.reduce((acc, f) =>
    acc + (length3(sub3(f[J.leftUpLeg], f[J.leftLeg])) + length3(sub3(f[J.leftLeg], f[J.leftFoot]))) / frames.length, 0);
  const scale = hipToAnkle / leg;

  const ref = frames[0];
  const refRoot = hipsFrame(ref);
  const sample = (frame) => {
    const pose = {};
    const absolute = {};
    absolute.Root = mirrorMatrix(mul3(hipsFrame(frame), transpose3(refRoot)));
    pose.Root = eulerFromMatrix(absolute.Root);
    // Torso and head match their axis direction against the rig's upright rest: positions give lean
    // and nod but no twist around the bone, so the minimal-twist rotation is the honest answer.
    absolute.Waist = rotationFromTo([0, 1, 0], mirrorVector(normalize3(sub3(frame[J.neck], frame[J.hips]))));
    pose.Waist = eulerFromMatrix(mul3(transpose3(absolute.Root), absolute.Waist));
    absolute.Neck = rotationFromTo([0, 1, 0], mirrorVector(normalize3(sub3(frame[J.head], frame[J.neck]))));
    pose.Neck = eulerFromMatrix(mul3(transpose3(absolute.Waist), absolute.Neck));
    for (const [joint, from, to] of DIRECTIONS) {
      absolute[joint] = rotationFromTo(R15_LIMB_REST[joint], mirrorVector(normalize3(sub3(frame[to], frame[from]))));
      const local = mul3(transpose3(absolute[PARENT[joint]]), absolute[joint]);
      // Positions say nothing about roll along a bone. On the hinge joints the leftover roll only
      // piles up as twist and hits Euler gimbal lock, so keep the swing that sets the bone direction.
      const hinge = joint.endsWith("Elbow") || joint.endsWith("Knee");
      pose[joint] = eulerFromMatrix(hinge ? rotationFromTo(R15_LIMB_REST[joint], apply3(local, R15_LIMB_REST[joint])) : local);
    }
    const moved = sub3(frame[J.hips], ref[J.hips]);
    return { pose, offset: { Root: mirrorVector(moved).map((v) => round(v * scale)) } };
  };

  const keyframes = [];
  for (let i = 0; i < frames.length; i += keyStep) {
    const { pose, offset } = sample(frames[i]);
    keyframes.push({
      time: round(i / fps),
      pose: Object.fromEntries(Object.entries(pose).map(([joint, a]) => [joint, a.map(round)])),
      offset,
      easing: { style: "Linear", direction: "In" },
    });
  }
  const last = (frames.length - 1) / fps;
  if (keyframes.at(-1).time < round(last)) {
    const { pose, offset } = sample(frames[frames.length - 1]);
    keyframes.push({
      time: round(last),
      pose: Object.fromEntries(Object.entries(pose).map(([joint, a]) => [joint, a.map(round)])),
      offset,
      easing: { style: "Linear", direction: "In" },
    });
  }
  keyframes.push({ time: round(last + settle), pose: {}, easing: { style: "Linear", direction: "In" } });
  return { irVersion: IR_VERSION, name, rig: "R15", loop: false, keyframes };
}

// Rigid one-stud feet sink when the source pitches them: a corner of the planted foot dips under the
// floor, and any ankle rotation just moves the dip to the other corner. So the root is lifted by the
// deepest dip on each posed key. Lift only: keys whose feet clear keep the source's pelvis height.
// shortcut: whole-body root lift, not a per-foot ankle solve, so a sinking key rises by its full dip,
// up to ~0.26 studs here; revisit with a per-leg IK if the pelvis lift reads wrong in Studio.
export function groundFeet(clip) {
  const keyframes = clip.keyframes.map((key) => {
    if (Object.keys(key.pose).length === 0) return key;
    const dip = Math.max(0, -Math.min(footLowest(key, "Left"), footLowest(key, "Right")));
    if (dip === 0) return key;
    const root = key.offset?.Root ?? [0, 0, 0];
    return { ...key, offset: { ...key.offset, Root: [root[0], round(root[1] + dip), root[2]] } };
  });
  return { ...clip, keyframes };
}

