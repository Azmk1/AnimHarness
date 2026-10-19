import { test } from "node:test";
import assert from "node:assert/strict";
import { toAnimSavesLuau, importDumpLuau, diffClips } from "../src/animSaves.js";
import { RIGHT_HAND_WAVE } from "../src/clips.js";
import { clipByName, loadClips } from "../src/library.js";

const CHEER = clipByName(loadClips(), "R15VictoryCheer");
const CROUCH = clipByName(loadClips(), "R15Crouch");

test("export Luau parents the sequence under AnimSaves and replaces same-name saves", () => {
  const lua = toAnimSavesLuau(RIGHT_HAND_WAVE);
  assert.match(lua, /Instance\.new\("Folder", rig\)/);
  assert.match(lua, /saves\.Name = "AnimSaves"/);
  assert.match(lua, /saves:FindFirstChild\("RightHandWave"\)/);
  assert.match(lua, /sequence\.Parent = saves/);
  assert.match(lua, /RightUpperArm = \{0, 0, 1\.9\}/);
  assert.doesNotMatch(lua, /return sequence\n/); // the builder return was stripped so the parenting glue can follow
});

test("export Luau targets the requested rig", () => {
  assert.match(toAnimSavesLuau(RIGHT_HAND_WAVE, "OtherRig"), /FindFirstChild\("OtherRig"\)/);
});

test("import dump Luau reads the named sequence as JSON with Euler angles", () => {
  const lua = importDumpLuau("RightHandWave");
  assert.match(lua, /FindFirstChild\("AnimSaves"\)/);
  assert.match(lua, /FindFirstChild\("RightHandWave"\)/);
  assert.match(lua, /ToEulerAnglesXYZ/);
  assert.match(lua, /JSONEncode/);
});

test("import dump Luau maps pose (part) names back to joint names and ignores other poses", () => {
  const lua = importDumpLuau("RightHandWave");
  assert.ok(lua.includes(`PART_TO_JOINT = {LowerTorso = "Root", UpperTorso = "Waist", Head = "Neck", LeftUpperArm = "LeftShoulder"`));
  assert.ok(lua.includes(`LeftFoot = "LeftAnkle", RightUpperLeg = "RightHip", RightLowerLeg = "RightKnee", RightFoot = "RightAnkle"`));
  assert.match(lua, /PART_TO_JOINT\[p\.Name\]/);
});

test("import dump Luau also reads loop-free keyframe easing", () => {
  const lua = importDumpLuau("RightHandSalute");
  assert.match(lua, /FindFirstChild\("HumanoidRootPart"\)/);
  assert.match(lua, /EasingStyle\.Name/);
  assert.match(lua, /easing = easing/);
});

test("export and dump handle a full-body clip", () => {
  const lua = toAnimSavesLuau(CHEER);
  assert.match(lua, /saves:FindFirstChild\("R15VictoryCheer"\)/);
  assert.match(lua, /LeftUpperArm = \{0, 0, -2\.55\}/);
  assert.match(lua, /RightLowerLeg = \{-0\.5, 0, 0\}/);
  const dump = importDumpLuau("R15VictoryCheer");
  for (const pair of ["LeftFoot = \"LeftAnkle\"", "Head = \"Neck\"", "LowerTorso = \"Root\"", "UpperTorso = \"Waist\""]) {
    assert.ok(dump.includes(pair), `dump missing ${pair}`);
  }
});

test("diffClips round-trips the victory cheer with no differences", () => {
  assert.deepEqual(diffClips(CHEER, JSON.parse(JSON.stringify(CHEER))), []);
});

test("dump reads pose translation and export writes it back", () => {
  const dump = importDumpLuau("R15Crouch");
  assert.match(dump, /local pos = p\.CFrame\.Position/);
  assert.match(dump, /offset\[joint\] = \{pos\.X, pos\.Y, pos\.Z\}/);
  assert.match(toAnimSavesLuau(CROUCH), /\{LowerTorso = \{0, -0\.585, 0\}\}/);
});

test("diffClips compares translation with the same tolerance", () => {
  const original = JSON.parse(JSON.stringify(CROUCH));
  assert.deepEqual(diffClips(original, JSON.parse(JSON.stringify(CROUCH))), []);

  const moved = JSON.parse(JSON.stringify(CROUCH));
  moved.keyframes[3].offset.Root[1] -= 0.05;
  assert.ok(diffClips(original, moved).some((d) => d.includes("Root offset[1]")));

  const nudged = JSON.parse(JSON.stringify(CROUCH));
  nudged.keyframes[3].offset.Root[1] -= 0.0005;
  assert.deepEqual(diffClips(original, nudged), []);

  const dropped = JSON.parse(JSON.stringify(CROUCH));
  delete dropped.keyframes[3].offset;
  assert.ok(diffClips(original, dropped).some((d) => d.includes("offset")));
});

test("diffClips compares easing, treating a missing easing as the Cubic/InOut default", () => {
  const wave = JSON.parse(JSON.stringify(RIGHT_HAND_WAVE));
  const withDefault = JSON.parse(JSON.stringify(RIGHT_HAND_WAVE));
  withDefault.keyframes.forEach((k) => (k.easing = { style: "Cubic", direction: "InOut" }));
  assert.deepEqual(diffClips(wave, withDefault), []);
  withDefault.keyframes[2].easing = { style: "Cubic", direction: "Out" };
  assert.ok(diffClips(wave, withDefault).some((d) => d.includes("easing")));
});

test("diffClips reports no differences for identical clips", () => {
  const copy = JSON.parse(JSON.stringify(RIGHT_HAND_WAVE));
  assert.deepEqual(diffClips(RIGHT_HAND_WAVE, copy), []);
});

test("diffClips detects changed times, angles and joints", () => {
  const edited = JSON.parse(JSON.stringify(RIGHT_HAND_WAVE));
  edited.keyframes[3].time = 1.25;
  assert.ok(diffClips(RIGHT_HAND_WAVE, edited).some((d) => d.includes("time")));

  const bent = JSON.parse(JSON.stringify(RIGHT_HAND_WAVE));
  bent.keyframes[2].pose.RightShoulder[2] += 0.5;
  assert.ok(diffClips(RIGHT_HAND_WAVE, bent).some((d) => d.includes("RightShoulder[2]")));

  const dropped = JSON.parse(JSON.stringify(RIGHT_HAND_WAVE));
  delete dropped.keyframes[2].pose.RightWrist;
  assert.ok(diffClips(RIGHT_HAND_WAVE, dropped).some((d) => d.includes("RightWrist")));
});

test("diffClips respects the tolerance", () => {
  const nudged = JSON.parse(JSON.stringify(RIGHT_HAND_WAVE));
  nudged.keyframes[5].pose.RightElbow[2] += 0.0005;
  assert.deepEqual(diffClips(RIGHT_HAND_WAVE, nudged), []);
  assert.ok(diffClips(RIGHT_HAND_WAVE, nudged, 1e-4).length > 0);
});
