// Prints execute_luau code: play a clip on AnimHarnessR15 and sample it `samples` times around its
// length, reporting where the feet, pelvis, hands and head actually are. One call, one table - the
// single freeze previewLuau returns cannot measure contact, slide or a loop.
// usage: node scripts/walkReport.js <clipName> [samples]
import { clipByName, loadClips } from "../src/library.js";
import { clipDuration } from "../src/motion.js";
import { toLuau } from "../src/toLuau.js";

const clips = loadClips();
const name = process.argv[2] ?? "R15WalkMocap";
const samples = Number(process.argv[3] ?? 24);
const clip = clipByName(clips, name);
if (!clip || !Number.isInteger(samples) || samples < 4) {
  console.error(`usage: node scripts/walkReport.js [${clips.map((c) => c.name).join(" | ")}] [samples >= 4]`);
  process.exit(1);
}
const duration = clipDuration(clip);
const sequence = toLuau(clip).replace(/return sequence\s*$/, "");

// The floor check needs the part's lowest corner, not its centre: a foot can pivot on its heel while
// its centre is well clear. Only the four bottom corners matter, since nothing rotates past vertical.
process.stdout.write(`${sequence}
local rig = workspace:FindFirstChild("AnimHarnessR15")
local animator = rig:FindFirstChildOfClass("Humanoid"):FindFirstChildOfClass("Animator")
for _, tr in animator:GetPlayingAnimationTracks() do tr:Stop(0) end
local anim = Instance.new("Animation")
anim.AnimationId = game:GetService("AnimationClipProvider"):RegisterAnimationClip(sequence)
local track = animator:LoadAnimation(anim)
track:Play(0)
track:AdjustSpeed(0)
local root = rig:FindFirstChild("HumanoidRootPart")
local function lowestCorner(part)
  local cf, size = part.CFrame, part.Size
  local lowest = math.huge
  for _, sx in ipairs({ -1, 1 }) do
    for _, sz in ipairs({ -1, 1 }) do
      local corner = cf * Vector3.new(sx * size.X / 2, -size.Y / 2, sz * size.Z / 2)
      lowest = math.min(lowest, corner.Y)
    end
  end
  return lowest
end
local lines = {}
for i = 0, ${samples - 1} do
  local t = ${duration.toFixed(4)} * i / ${samples}
  for _ = 1, 2 do
    track.TimePosition = t
    task.wait(0.15)
  end
  local lf, rf = rig:FindFirstChild("LeftFoot"), rig:FindFirstChild("RightFoot")
  lines[#lines + 1] = string.format("t=%.3f pelvisY=%.3f lFootY=%.3f lFootZ=%.3f lToeY=%.3f rFootY=%.3f rFootZ=%.3f rToeY=%.3f handY=%.3f headY=%.3f",
    track.TimePosition, rig:FindFirstChild("LowerTorso").Position.Y, lf.Position.Y, lf.Position.Z, lowestCorner(lf),
    rf.Position.Y, rf.Position.Z, lowestCorner(rf), rig:FindFirstChild("LeftHand").Position.Y, rig:FindFirstChild("Head").Position.Y)
end
return table.concat(lines, "\\n")
`);
