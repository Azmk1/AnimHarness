// Grounding comparison for a raw generated clip and its groundFeet variant: where a foot corner sinks,
// how much pelvis lift the correction adds, and whether the correction introduces bobbing. The foot model
// is retarget.js's, which reproduces what Studio reports for the same key.
// usage: node scripts/groundReport.js <rawClipName> <groundedClipName>
import { clipByName, loadClips } from "../src/library.js";
import { footLowest } from "../src/retarget.js";

const clips = loadClips();
const [rawName, groundedName] = process.argv.slice(2);
const raw = clipByName(clips, rawName);
const grounded = clipByName(clips, groundedName);
if (!raw || !grounded) {
  console.error("usage: node scripts/groundReport.js <rawClipName> <groundedClipName>");
  process.exit(1);
}

const r = (v) => Math.round(v * 1e4) / 1e4;
const posed = raw.keyframes.filter((k) => Object.keys(k.pose).length);
const lowest = (clip, side) => clip.keyframes.map((k) => (Object.keys(k.pose).length ? footLowest(k, side) : null));
const corners = (clip) => clip.keyframes.map((k, i) => (Object.keys(k.pose).length ? Math.min(footLowest(k, "Left"), footLowest(k, "Right")) : null));
const rawLow = corners(raw);
const groundedLow = corners(grounded);
const idle = (clip, side) => clip.keyframes.map((k, i) => (Object.keys(k.pose).length ? r(footLowest(k, side) - groundedLow[i]) : null));
const lift = grounded.keyframes.map((k, i) => r((k.offset?.Root?.[1] ?? 0) - (raw.keyframes[i].offset?.Root?.[1] ?? 0)));
const posedIdx = rawLow.map((v, i) => (v === null ? null : i)).filter((i) => i !== null);
const spread = (xs) => r(Math.max(...xs) - Math.min(...xs));
const groundedPelvis = grounded.keyframes.map((k) => r(k.offset?.Root?.[1] ?? 0));
const floats = Math.max(...posedIdx.map((i) => Math.max(idle(grounded, "Left")[i], idle(grounded, "Right")[i])));
const contact = (side) => posedIdx.filter((i) => idle(grounded, side)[i] <= 0.01).length;
const bounce = (series) => Math.max(...series.slice(2).map((v, i) => Math.abs(v - 2 * series[i + 1] + series[i])));

console.log(JSON.stringify({
  raw: rawName,
  grounded: groundedName,
  keys: raw.keyframes.length,
  lastTime: raw.keyframes.at(-1).time,
  rawWorstCorner: r(Math.min(...posedIdx.map((i) => rawLow[i]))),
  groundedWorstCorner: r(Math.min(...posedIdx.map((i) => groundedLow[i]))),
  keysBelowFloor: posedIdx.filter((i) => rawLow[i] < 0).length,
  keysLifted: lift.filter((v) => v > 0).length,
  lift: { min: Math.min(...lift), max: Math.max(...lift), spread: spread(lift) },
  rawPelvis: { min: Math.min(...raw.keyframes.map((k) => k.offset?.Root?.[1] ?? 0)), max: Math.max(...raw.keyframes.map((k) => k.offset?.Root?.[1] ?? 0)) },
  groundedPelvis: { min: Math.min(...groundedPelvis), max: Math.max(...groundedPelvis) },
  highestFloatingFoot: floats,
  contacts: { left: contact("Left"), right: contact("Right"), posedKeys: posedIdx.length },
  bounce: { raw: r(bounce(raw.keyframes.map((k) => k.offset?.Root?.[1] ?? 0))), grounded: r(bounce(groundedPelvis)) },
}, null, 0));
