// Interchange between AnimHarness clips and Eclipse-compatible AnimSaves data.
// Eclipse discovers animations as KeyframeSequence children of a Folder named AnimSaves under the rig.

import { toLuau } from "./toLuau.js";
import { R15_JOINTS } from "./motion.js";

// Emits Luau that builds the clip and parents it under rig.AnimSaves, replacing any same-name sequence.
export function toAnimSavesLuau(anim, rigName = "AnimHarnessR15") {
  const body = toLuau(anim).replace(/return sequence\s*$/, "");
  return `${body}local rig = workspace:FindFirstChild("${rigName}")
local saves = rig:FindFirstChild("AnimSaves") or Instance.new("Folder", rig)
saves.Name = "AnimSaves"
local old = saves:FindFirstChild("${anim.name}")
if old then old:Destroy() end
sequence.Parent = saves
return sequence:GetFullName()
`;
}

// Emits Luau that reads an AnimSaves sequence back as JSON (name, keyframes with joint angles, and
// `offset` where a pose carries a translation). Poses are named after parts, so they are mapped back to
// the joint names the generator uses.
export function importDumpLuau(name, rigName = "AnimHarnessR15") {
  const toJoint = Object.entries(R15_JOINTS).map(([joint, part]) => `${part} = "${joint}"`).join(", ");
  return `local PART_TO_JOINT = {${toJoint}}
local rig = workspace:FindFirstChild("${rigName}")
local saves = rig:FindFirstChild("AnimSaves")
local seq = saves and saves:FindFirstChild("${name}")
if not seq or not seq:IsA("KeyframeSequence") then return "ERROR: not found" end
local keyframes = {}
for _, kf in seq:GetChildren() do
  if kf:IsA("Keyframe") then
    local pose, offset = {}, {}
    for _, p in kf:GetDescendants() do
      local joint = p:IsA("Pose") and PART_TO_JOINT[p.Name]
      if joint then
        local x, y, z = p.CFrame:ToEulerAnglesXYZ()
        pose[joint] = {x, y, z}
        local pos = p.CFrame.Position
        if pos.Magnitude > 1e-4 then offset[joint] = {pos.X, pos.Y, pos.Z} end
      end
    end
    local root = kf:FindFirstChild("HumanoidRootPart")
    local easing = root and {style = root.EasingStyle.Name, direction = root.EasingDirection.Name} or nil
    table.insert(keyframes, {time = kf.Time, pose = pose, easing = easing, offset = next(offset) and offset or nil})
  end
end
table.sort(keyframes, function(a, b) return a.time < b.time end)
return game:GetService("HttpService"):JSONEncode({name = seq.Name, keyframes = keyframes})
`;
}

// Compares two clips; returns human-readable differences, empty means lossless within tolerance.
export function diffClips(original, imported, tolerance = 1e-3) {
  const diffs = [];
  if (original.name !== imported.name) diffs.push(`name: ${original.name} != ${imported.name}`);
  const a = original.keyframes;
  const b = imported.keyframes;
  if (a.length !== b.length) return [...diffs, `keyframe count: ${a.length} != ${b.length}`];
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i].time - b[i].time) > tolerance) {
      diffs.push(`keyframe ${i} time: ${a[i].time} != ${b[i].time}`);
      continue;
    }
    const easing = (frame) => frame.easing ?? { style: "Cubic", direction: "InOut" };
    const [ea, eb] = [easing(a[i]), easing(b[i])];
    if (ea.style !== eb.style || ea.direction !== eb.direction) {
      diffs.push(`keyframe ${i} easing: ${ea.style}/${ea.direction} != ${eb.style}/${eb.direction}`);
    }
    const joints = new Set([...Object.keys(a[i].pose), ...Object.keys(b[i].pose)]);
    for (const joint of joints) {
      const va = a[i].pose[joint] ?? [0, 0, 0];
      const vb = b[i].pose[joint] ?? [0, 0, 0];
      // shortcut: raw Euler compare, equivalent angle representations may differ; upgrade to quaternion distance if that bites
      for (let axis = 0; axis < 3; axis++) {
        if (Math.abs(va[axis] - vb[axis]) > tolerance) {
          diffs.push(`keyframe ${i} ${joint}[${axis}]: ${va[axis]} != ${vb[axis]}`);
        }
      }
    }
    // Translation is compared in studs with the same tolerance.
    const moved = new Set([...Object.keys(a[i].offset ?? {}), ...Object.keys(b[i].offset ?? {})]);
    for (const joint of moved) {
      const va = a[i].offset?.[joint] ?? [0, 0, 0];
      const vb = b[i].offset?.[joint] ?? [0, 0, 0];
      for (let axis = 0; axis < 3; axis++) {
        if (Math.abs(va[axis] - vb[axis]) > tolerance) {
          diffs.push(`keyframe ${i} ${joint} offset[${axis}]: ${va[axis]} != ${vb[axis]}`);
        }
      }
    }
  }
  return diffs;
}
