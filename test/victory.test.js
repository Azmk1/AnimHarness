import { test } from "node:test";
import assert from "node:assert/strict";
import { clipByName, loadClips } from "../src/library.js";
import { handHeight, victoryProblems } from "../src/victory.js";

const clips = loadClips();
const cheer = clipByName(clips, "R15VictoryCheer");
const momask = clipByName(clips, "R15VictoryAI_s10109Grounded");
const kimodo = clipByName(clips, "R15KimodoCelebrationGrounded");
const nod = clipByName(clips, "R15HeadNod");

test("the authored cheer passes the deterministic victory gate", () => {
  assert.deepEqual(victoryProblems(cheer), []);
});

test("handHeight reproduces the cheer's Studio-measured peak", () => {
  const peak = cheer.keyframes.find((key) => key.time === 1);
  assert.ok(Math.abs(handHeight(peak, "Left") - 2.54) < 0.01);
  assert.ok(Math.abs(handHeight(peak, "Right") - 2.54) < 0.01);
});

test("the Kimodo candidate's raise-then-hold passes the stable-peak gate", () => {
  assert.deepEqual(victoryProblems(kimodo), []);
});

test("the 8.85 s MoMask candidate is rejected before Studio time", () => {
  const problems = victoryProblems(momask);
  assert.ok(problems.some((problem) => problem.startsWith("duration")));
});

test("a clip that never raises both hands is rejected", () => {
  assert.ok(victoryProblems(nod).some((problem) => problem.includes("above 2.25 studs")));
});
