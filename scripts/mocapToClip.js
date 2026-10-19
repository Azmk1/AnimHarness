// Convert a CMU mocap trial (ASF skeleton + AMC motion) into a looping R15 walk clip.
// usage: node scripts/mocapToClip.js <dir with one .asf + one .amc> [clipName]
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { saveClip } from "../src/library.js";
import { length3, readMocap, sub3 } from "../src/mocap.js";
import { validateClip } from "../src/motion.js";
import { clearSwingFeet, findCycle, hipToAnkle, walkClipFromMocap, worstGimbal, R15_LIMB_REST } from "../src/retarget.js";

const dir = process.argv[2];
const name = process.argv[3] ?? "R15WalkMocap";
if (!dir) {
  console.error("usage: node scripts/mocapToClip.js <dir with one .asf + one .amc> [clipName]");
  process.exit(1);
}
const files = readdirSync(dir);
const asfFile = files.find((f) => f.endsWith(".asf"));
const amcFile = files.find((f) => f.endsWith(".amc"));
if (!asfFile || !amcFile) {
  console.error(`${dir}: needs exactly one .asf and one .amc (found ${files.join(", ") || "nothing"})`);
  process.exit(1);
}

const mocap = readMocap(readFileSync(join(dir, asfFile), "utf8"), readFileSync(join(dir, amcFile), "utf8"));
const cycle = findCycle(mocap);
const clip = walkClipFromMocap(mocap, { ...cycle, name });
// Same motion with the swing ankle lifted where the rigid foot box would otherwise cross the floor.
// Both variants are written from this one run, so the original stays exactly what it was.
const cleared = clearSwingFeet({ ...clip, name: `${name}Clear` }, mocap, cycle);
const problems = [...validateClip(clip), ...validateClip(cleared)];
if (problems.length) {
  console.error(`generated clip is invalid: ${problems.join("; ")}`);
  process.exit(1);
}

const round = (v) => Math.round(v * 10) / 10;
const column = (joint, axis) => clip.keyframes.map((k) => round(((k.pose[joint]?.[axis] ?? 0) * 180) / Math.PI));
console.log(`${amcFile}: ${mocap.frames.length} frames, cycle start ${cycle.start}, ${cycle.frames} frames (worst limb closure ${cycle.gap.toFixed(1)} deg)`);
const sourceHipAnkle = length3(sub3(mocap.frames[cycle.start].positions.lfoot, mocap.frames[cycle.start].positions.lfemur));
console.log(`scale ${(hipToAnkle / sourceHipAnkle).toFixed(5)} studs per source unit (R15 hip-ankle ${hipToAnkle.toFixed(3)} studs, source ${sourceHipAnkle.toFixed(2)} units; rest left thigh ${R15_LIMB_REST.LeftHip.map((v) => v.toFixed(3)).join(",")})`);
console.log(`${clip.name}: ${clip.keyframes.length} keys, ${clip.keyframes.at(-1).time}s, worst |middle angle| ${((worstGimbal(clip) * 180) / Math.PI).toFixed(1)} deg`);
console.log(`left hip X (deg) per key:   ${column("LeftHip", 0).join(" ")}`);
console.log(`left knee X (deg) per key:  ${column("LeftKnee", 0).join(" ")}`);
console.log(`right hip X (deg) per key:  ${column("RightHip", 0).join(" ")}`);
console.log(`pelvis offset (millistuds) per key: y ${clip.keyframes.map((k) => Math.round(k.offset.Root[1] * 1000)).join(" ")} / x ${clip.keyframes.map((k) => Math.round(k.offset.Root[0] * 1000)).join(" ")}`);
const lift = cleared.keyframes.map((k, i) => {
  const l = Math.round(((k.pose.LeftAnkle[0] - clip.keyframes[i].pose.LeftAnkle[0]) * 180) / Math.PI);
  const r = Math.round(((k.pose.RightAnkle[0] - clip.keyframes[i].pose.RightAnkle[0]) * 180) / Math.PI);
  return `${l}/${r}`;
});
console.log(`wrote ${saveClip(clip, { overwrite: true })}`);
console.log(`wrote ${saveClip(cleared, { overwrite: true })} (ankle lift per key, L/R deg: ${lift.join(" ")})`);
