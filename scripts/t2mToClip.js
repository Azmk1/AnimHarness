// Convert a generated HumanML3D-style motion (a .npy of shape (frames, 22, 3) at 20 fps, as MoMask's
// gen_t2m.py saves) into a one-shot R15 clip. The .npy is the source of truth; this rewrites the clip
// byte-identically on every run.
// usage: node scripts/t2mToClip.js <file.npy> [clipName] [fps]
import { readFileSync } from "node:fs";
import { saveClip } from "../src/library.js";
import { validateClip } from "../src/motion.js";
import { footLowest, worstGimbal } from "../src/retarget.js";
import { groundFeet, readNpy, t2mToClip } from "../src/t2m.js";

const file = process.argv[2];
const name = process.argv[3] ?? "R15VictoryAI";
const fps = Number(process.argv[4] ?? 20);
if (!file || !Number.isFinite(fps) || fps <= 0) {
  console.error("usage: node scripts/t2mToClip.js <file.npy> [clipName] [fps]");
  process.exit(1);
}

const { shape, data } = readNpy(readFileSync(file));
if (shape.length !== 3 || shape[1] !== 22 || shape[2] !== 3) {
  console.error(`${file}: expected shape (frames, 22, 3), got (${shape.join(", ")})`);
  process.exit(1);
}
const frames = [];
for (let t = 0; t < shape[0]; t++) {
  const frame = [];
  for (let j = 0; j < 22; j++) {
    const at = (t * 22 + j) * 3;
    frame.push([data[at], data[at + 1], data[at + 2]]);
  }
  frames.push(frame);
}

const clip = t2mToClip(frames, { name, fps });
const problems = validateClip(clip);
if (problems.length) {
  console.error(`generated clip is invalid: ${problems.join("; ")}`);
  process.exit(1);
}

const sourceKeys = clip.keyframes.filter((key) => Object.keys(key.pose).length > 0);
const lastSource = sourceKeys[sourceKeys.length - 1];
const endDistance = Math.max(
  0,
  ...Object.values(lastSource.pose).map((a) => Math.max(...a.map((v) => Math.abs((v * 180) / Math.PI)))),
);
const rootOffset = (key) => key.offset?.Root ?? [0, 0, 0];
const offsetStuds = Math.max(...clip.keyframes.map((key) => Math.max(...rootOffset(key).map(Math.abs))));
const floorLow = Math.min(...clip.keyframes.flatMap((key) => [footLowest(key, "Left"), footLowest(key, "Right")]));
console.log(`${file}: ${shape[0]} frames at ${fps} fps (${(shape[0] / fps).toFixed(2)} s), sampled every 2nd -> ${clip.keyframes.length} keys (settle key at ${clip.keyframes.at(-1).time} s)`);
console.log(`end pose distance from rest: ${endDistance.toFixed(1)} deg worst joint; worst |middle angle| ${((worstGimbal(clip) * 180) / Math.PI).toFixed(1)} deg`);
console.log(`max |Root offset| ${offsetStuds.toFixed(3)} studs; lowest foot corner ${floorLow.toFixed(3)} studs`);
const raise = (joint, axis) => clip.keyframes.map((k) => Math.round(((k.pose[joint]?.[axis] ?? 0) * 180) / Math.PI));
console.log(`left shoulder X (deg) per key:  ${raise("LeftShoulder", 0).join(" ")}`);
console.log(`right shoulder X (deg) per key: ${raise("RightShoulder", 0).join(" ")}`);
console.log(`pelvis offset (millistuds) per key: y ${clip.keyframes.map((k) => Math.round(rootOffset(k)[1] * 1000)).join(" ")}`);
console.log(`wrote ${saveClip(clip, { overwrite: true })}`);

// The raw clip stays as the model gave it; the grounded copy is the one refinement pass.
const grounded = { ...groundFeet(clip), name: `${name}Grounded` };
const groundedProblems = validateClip(grounded);
if (groundedProblems.length) {
  console.error(`grounded clip is invalid: ${groundedProblems.join("; ")}`);
  process.exit(1);
}
const groundedLow = Math.min(...grounded.keyframes.flatMap((key) => [footLowest(key, "Left"), footLowest(key, "Right")]));
console.log(`grounded: lowest foot corner ${groundedLow.toFixed(3)} studs; wrote ${saveClip(grounded, { overwrite: true })}`);
