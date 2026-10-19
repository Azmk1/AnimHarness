import { test } from "node:test";
import assert from "node:assert/strict";
import { RIGHT_HAND_SALUTE, RIGHT_HAND_WAVE } from "../src/clips.js";
import { clipByName, loadClips } from "../src/library.js";
import { toLuau } from "../src/toLuau.js";

const CHEER = clipByName(loadClips(), "R15VictoryCheer");
const CROUCH = clipByName(loadClips(), "R15Crouch");

const times = (lua) => [...lua.matchAll(/^  \{([\d.]+), \{/gm)].map((m) => Number(m[1]));

test("wave Luau lists every keyframe time and the right-arm angles", () => {
  const lua = toLuau(RIGHT_HAND_WAVE);
  assert.deepEqual(times(lua), RIGHT_HAND_WAVE.keyframes.map((k) => k.time));
  assert.match(lua, /Instance\.new\("KeyframeSequence"\)/);
  assert.match(lua, /RightUpperArm = \{0, 0, 1\.9\}/);
  assert.match(lua, /sequence\.Loop = false/);
  assert.match(lua, /return sequence\n$/);
});

test("salute Luau comes from the same converter", () => {
  const lua = toLuau(RIGHT_HAND_SALUTE);
  assert.deepEqual(times(lua), RIGHT_HAND_SALUTE.keyframes.map((k) => k.time));
  assert.match(lua, /sequence\.Name = "RightHandSalute"/);
  assert.match(lua, /RightUpperArm = \{-0\.28, 0, 1\.95\}/);
  assert.match(lua, /RightLowerArm = \{0, 0, 2\.4\}/);
  assert.match(lua, /^  \{2\.1, .*"Cubic", "Out"\},$/m);
  assert.match(lua, /Enum\.PoseEasingStyle\[frame\[3\]\]/);
});

test("loop comes from the clip", () => {
  assert.match(toLuau({ ...RIGHT_HAND_WAVE, loop: true }), /sequence\.Loop = true/);
});

test("both clips build the full pose chain so every parent exists", () => {
  for (const clip of [RIGHT_HAND_WAVE, RIGHT_HAND_SALUTE]) {
    const lua = toLuau(clip);
    for (const part of ["HumanoidRootPart", "LowerTorso", "UpperTorso", "Head", "RightUpperArm", "RightLowerArm", "RightHand"]) {
      assert.ok(lua.includes(`"${part}"`), `${clip.name} missing ${part}`);
    }
    assert.equal((lua.match(/kf:AddPose/g) ?? []).length, 1); // one root pose per frame
  }
});

test("offset-free clips keep the four-column frame layout", () => {
  for (const clip of [RIGHT_HAND_WAVE, RIGHT_HAND_SALUTE, CHEER]) {
    assert.doesNotMatch(toLuau(clip), /"InOut", \{/);
    assert.match(toLuau(clip), /^  \{0\.\d+, .*"Cubic", "InOut"\},$/m);
  }
});

test("crouch emits the root offset as the fifth frame value, translation before rotation", () => {
  const lua = toLuau(CROUCH);
  assert.deepEqual(times(lua), CROUCH.keyframes.map((k) => k.time));
  assert.match(lua, /\{LowerTorso = \{0, -0\.585, 0\}\}/);
  assert.match(lua, /local cf = o and CFrame\.new\(o\[1\], o\[2\], o\[3\]\) or CFrame\.new\(\)/);
  assert.match(lua, /pose\.CFrame = a and cf \* CFrame\.Angles\(a\[1\], a\[2\], a\[3\]\) or cf/);
  assert.equal((lua.match(/kf:AddPose/g) ?? []).length, 1);
});

test("victory cheer converts through the same converter with both arms and legs", () => {
  const lua = toLuau(CHEER);
  assert.deepEqual(times(lua), CHEER.keyframes.map((k) => k.time));
  for (const part of ["LeftUpperArm", "LeftLowerArm", "LeftHand", "LeftUpperLeg", "LeftLowerLeg", "LeftFoot", "RightUpperLeg", "RightLowerLeg", "RightFoot"]) {
    assert.ok(lua.includes(`"${part}"`), `missing ${part}`);
  }
  assert.match(lua, /LeftUpperArm = \{0, 0, -2\.55\}/);
  assert.match(lua, /RightUpperArm = \{0, 0, 2\.55\}/);
  assert.match(lua, /RightLowerLeg = \{-0\.5, 0, 0\}/);
  assert.match(lua, /^  \{2\.4, .*"Cubic", "Out"\},$/m);
  assert.equal((lua.match(/kf:AddPose/g) ?? []).length, 1);
});
