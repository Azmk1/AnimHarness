// The sword thrust is tuned data, so pin the two poses that were measured in Studio: the sword
// overhead at 0.6 s and the chest-height strike at 0.84 s. A change that flattens either one fails
// here before it costs another Studio session.
import { test } from "node:test";
import assert from "node:assert/strict";
import { clipByName, loadClips } from "../src/library.js";
import { handHeight } from "../src/victory.js";
import { clipDuration, validateClip } from "../src/motion.js";
import { footLowest } from "../src/retarget.js";

const thrust = clipByName(loadClips(), "R15SwordThrust");
const keyAt = (time) => thrust.keyframes.find((key) => key.time === time);

test("the sword thrust's windup, strike and recovery hold their measured heights", () => {
  assert.equal(clipDuration(thrust), 1.45);
  // Offline FK reads 2.01/0.85; the live rig measured 2.10/0.86 for the same keys.
  const windup = handHeight(keyAt(0.6), "Right");
  const strike = handHeight(keyAt(0.84), "Right");
  assert.ok(windup > 1.95, `windup hand is only ${windup.toFixed(2)} studs up`);
  assert.ok(strike > 0.8 && strike < 0.9, `strike hand is at ${strike.toFixed(2)} studs, not chest height`);
  assert.ok(windup - strike > 1.1, "the thrust does not drop far enough from the windup");
  assert.ok(handHeight(keyAt(1.45), "Right") < -0.8, "the clip does not end near rest");
});

test("the sword thrust is valid and no foot goes through the floor at a key", () => {
  assert.deepEqual(validateClip(thrust), []);
  const floor = Math.min(...thrust.keyframes.flatMap((key) => [footLowest(key, "Left"), footLowest(key, "Right")]));
  assert.ok(floor >= -0.001, `a foot sinks ${(-floor).toFixed(3)} studs`);
});
