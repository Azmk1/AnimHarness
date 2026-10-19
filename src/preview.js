import { toLuau } from "./toLuau.js";

// Luau the Roblox Studio MCP can run: build the clip, load it on the rig's Animator, freeze at `time`
// and report where the hands, feet and head ended up relative to the root, plus which way the head
// faces (headTop and facing), so a downward motion can be told apart from an upward one.
// Poses only apply in Play mode; each sample is taken twice because one jump can read a blended pose.
export function previewLuau(clip, time = 0, rigName = "AnimHarnessR15") {
  const sequence = toLuau(clip).replace(/return sequence\s*$/, "");
  return `${sequence}
local rig = workspace:FindFirstChild("${rigName}")
local animator = rig:FindFirstChildOfClass("Humanoid"):FindFirstChildOfClass("Animator")
for _, tr in animator:GetPlayingAnimationTracks() do tr:Stop(0) end
local anim = Instance.new("Animation")
anim.AnimationId = game:GetService("AnimationClipProvider"):RegisterAnimationClip(sequence)
local track = animator:LoadAnimation(anim)
track:Play(0)
track:AdjustSpeed(0)
for _ = 1, 2 do
  track.TimePosition = ${time}
  task.wait(0.3)
end
local root = rig:FindFirstChild("HumanoidRootPart").Position
local function rel(name)
  local v = rig:FindFirstChild(name).Position - root
  return string.format("%.2f,%.2f,%.2f", v.X, v.Y, v.Z)
end
local function vec(v)
  return string.format("%.3f,%.3f,%.3f", v.X, v.Y, v.Z)
end
local head = rig:FindFirstChild("Head")
local top = head.CFrame:PointToWorldSpace(Vector3.new(0, 0.6, 0)) - root
return string.format("frozen t=%.2f rightHand=%s leftHand=%s rightFoot=%s leftFoot=%s head=%s headTop=%s facing=%s", track.TimePosition, rel("RightHand"), rel("LeftHand"), rel("RightFoot"), rel("LeftFoot"), rel("Head"), vec(top), vec(head.CFrame.LookVector))
`;
}
