// Animation data only. Adding a motion means adding a clip here, not a new generator.
import { IR_VERSION } from "./motion.js";

// Measured on the test rig (Day 2): +1.9 rad shoulder Z lifts the arm out to the side; -1.9 swings it across the body.
const RAISE = 1.9;
const ELBOW_UP = 1.2; // elbow Z: forearm points straight up
const ELBOW_OUT = 0.6; // wave extreme A: forearm leans outward
const ELBOW_IN = 1.6; // wave extreme B: forearm leans inward
const PALM = 0.3; // wrist X accent; kept small, it turns the palm more than it moves the hand

const pose = (shoulder, elbow, wrist) => ({ RightShoulder: shoulder, RightElbow: elbow, RightWrist: wrist });
const raised = (elbow, wrist) => pose([0, 0, RAISE], [0, 0, elbow], [wrist, 0, 0]);

// Regression fixture: the Day 1–4 wave. Times and angles must stay exactly as measured.
export const RIGHT_HAND_WAVE = {
  irVersion: IR_VERSION,
  name: "RightHandWave",
  rig: "R15",
  loop: false,
  keyframes: [
    { time: 0, pose: {} },
    { time: 0.5, pose: raised(ELBOW_UP, 0) },
    { time: 0.9, pose: raised(ELBOW_OUT, PALM) },
    { time: 1.2, pose: raised(ELBOW_IN, -PALM) },
    { time: 1.5, pose: raised(ELBOW_OUT, PALM) },
    { time: 1.8, pose: raised(ELBOW_IN, -PALM) },
    { time: 2.1, pose: raised(ELBOW_UP, 0) },
    { time: 2.6, pose: {} },
  ],
};

// Salute, measured in Studio (Day 5): shoulder Z lifts the arm out, shoulder X swings it forward to the face,
// elbow Z folds the forearm so the hand lands at the right brow (hand 0.65 studs off centre, 0.18 above head centre).
const SALUTE_X = -0.28;
const SALUTE_RAISE = 1.95;
const SALUTE_ELBOW = 2.4;
const SALUTE_WRIST = 0.6;
const salute = pose([SALUTE_X, 0, SALUTE_RAISE], [0, 0, SALUTE_ELBOW], [SALUTE_WRIST, 0, 0]);

export const RIGHT_HAND_SALUTE = {
  irVersion: IR_VERSION,
  name: "RightHandSalute",
  rig: "R15",
  loop: false,
  keyframes: [
    { time: 0, pose: {} },
    { time: 0.6, pose: pose([SALUTE_X / 2, 0, 1.2], [0, 0, 1.3], [0, 0, 0]) },
    { time: 1.0, pose: salute },
    { time: 1.5, pose: salute },
    { time: 2.1, pose: pose([-0.09, 0, 0.6], [0, 0, 0.5], [0, 0, 0]), easing: { style: "Cubic", direction: "Out" } },
    { time: 2.7, pose: {} },
  ],
};

export const CLIPS = [RIGHT_HAND_WAVE, RIGHT_HAND_SALUTE];
