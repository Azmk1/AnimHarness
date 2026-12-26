// A gate, not a quality score: it rejects candidates that are obviously outside the victory
// contract before they cost a Studio session. Silhouette, anticipation and weight are still judged
// by eye; nothing here claims to replace that.
import { apply3, mul3, rotationFromEuler } from "./mocap.js";
import { clipDuration } from "./motion.js";
import { footLowest, R15_LEFT_PIVOTS, worstGimbal } from "./retarget.js";

// 2.25 studs is the calibrated R15 head top (about 2.27) less a hair, in Root-joint space.
const LIMITS = {
  minDuration: 2.5,
  maxDuration: 6,
  relaxedHand: 1,
  peakHand: 2.25,
  hold: 0.4,
  holdSpread: 0.35,
  yaw: 0.6,
  travel: 0.8,
  floor: -0.02,
  gimbal: 1.3,
};

const subtract = (a, b) => a.map((value, axis) => value - b[axis]);
const length = (v) => Math.hypot(...v);
const normalize = (v) => v.map((value) => value / length(v));
const SIDE = { Left: 1, Right: -1 };
const pivot = (side, name) => {
  const point = R15_LEFT_PIVOTS[name === "Hand" ? "HandCentre" : name];
  return [point[0] * SIDE[side], point[1], point[2]];
};
const rotation = (key, joint) => rotationFromEuler(...(key.pose[joint] ?? [0, 0, 0]));

// Shoulder, elbow and wrist pivot chains, mirrored for the right side and fixed at rest length.
const ARMS = Object.fromEntries(
  ["Left", "Right"].map((side) => [
    side,
    [["Shoulder", "Elbow"], ["Elbow", "Wrist"], ["Wrist", "Hand"]].map(([from, to]) => {
      const bone = subtract(pivot(side, to), pivot(side, from));
      return { direction: normalize(bone), length: length(bone) };
    }),
  ]),
);

// Height of the hand joint above the Root joint, in studs, from the clip's own pose.
export function handHeight(key, side) {
  const shoulder = mul3(mul3(rotation(key, "Root"), rotation(key, "Waist")), rotation(key, `${side}Shoulder`));
  const elbow = mul3(shoulder, rotation(key, `${side}Elbow`));
  const wrist = mul3(elbow, rotation(key, `${side}Wrist`));
  let height = pivot(side, "Shoulder")[1] + (key.offset?.Root?.[1] ?? 0);
  [shoulder, elbow, wrist].forEach((matrix, i) => {
    height += apply3(matrix, ARMS[side][i].direction)[1] * ARMS[side][i].length;
  });
  return height;
}

const lowerHand = (key) => Math.min(handHeight(key, "Left"), handHeight(key, "Right"));

// Returns every reason this clip fails the contract; empty means it may go to Studio.
export function victoryProblems(clip) {
  const problems = [];
  const duration = clipDuration(clip);
  if (duration < LIMITS.minDuration || duration > LIMITS.maxDuration) {
    problems.push(`duration ${duration}s is outside ${LIMITS.minDuration}-${LIMITS.maxDuration}s`);
  }

  const startHand = lowerHand(clip.keyframes[0]);
  if (startHand >= LIMITS.relaxedHand) problems.push(`starts with the hands already at ${startHand.toFixed(2)} studs`);

  // The contract asks for a stable peak, not a stable whole raise: the run above the threshold
  // includes the raise and the drop, so find the longest window inside it that stays within the
  // spread. A peak that only touches the height and leaves again has no such window.
  const runs = [];
  let run = null;
  for (const key of clip.keyframes) {
    const low = lowerHand(key);
    if (low >= LIMITS.peakHand) {
      run ??= { times: [], lows: [] };
      run.times.push(key.time);
      run.lows.push(low);
    } else if (run) {
      runs.push(run);
      run = null;
    }
  }
  if (run) runs.push(run);

  let hold = 0;
  for (const { times, lows } of runs) {
    for (let start = 0; start < lows.length; start++) {
      let min = lows[start];
      let max = lows[start];
      for (let end = start; end < lows.length; end++) {
        min = Math.min(min, lows[end]);
        max = Math.max(max, lows[end]);
        if (max - min > LIMITS.holdSpread) break;
        hold = Math.max(hold, times[end] - times[start]);
      }
    }
  }
  if (hold < LIMITS.hold) {
    problems.push(`both hands are not above ${LIMITS.peakHand} studs together for ${LIMITS.hold}s`);
  }

  const yaw = Math.max(...clip.keyframes.map((key) => Math.abs(key.pose.Root?.[1] ?? 0)));
  if (yaw > LIMITS.yaw) problems.push(`turns ${((yaw * 180) / Math.PI).toFixed(0)} degrees`);
  const travel = Math.max(...clip.keyframes.map((key) => Math.hypot(key.offset?.Root?.[0] ?? 0, key.offset?.Root?.[2] ?? 0)));
  if (travel > LIMITS.travel) problems.push(`travels ${travel.toFixed(2)} studs`);

  const floor = Math.min(...clip.keyframes.flatMap((key) => [footLowest(key, "Left"), footLowest(key, "Right")]));
  if (floor < LIMITS.floor) problems.push(`a foot sinks ${(-floor).toFixed(2)} studs below the floor`);
  if (worstGimbal(clip) > LIMITS.gimbal) problems.push(`a joint reaches ${((worstGimbal(clip) * 180) / Math.PI).toFixed(0)} degrees of gimbal`);
  return problems;
}
