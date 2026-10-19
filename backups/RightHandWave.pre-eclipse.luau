local sequence = Instance.new("KeyframeSequence")
sequence.Name = "RightHandWave"
sequence.Loop = false
sequence.Priority = Enum.AnimationPriority.Action
local CHAIN = {{"HumanoidRootPart"}, {"LowerTorso", "HumanoidRootPart"}, {"UpperTorso", "LowerTorso"}, {"RightUpperArm", "UpperTorso"}, {"RightLowerArm", "RightUpperArm"}, {"RightHand", "RightLowerArm"}}
local FRAMES = {
  {0, {}},
  {0.5, {RightUpperArm = {0, 0, 1.9}, RightLowerArm = {0, 0, 1.2}, RightHand = {0, 0, 0}}},
  {0.9, {RightUpperArm = {0, 0, 1.9}, RightLowerArm = {0, 0, 0.6}, RightHand = {0.3, 0, 0}}},
  {1.2, {RightUpperArm = {0, 0, 1.9}, RightLowerArm = {0, 0, 1.6}, RightHand = {-0.3, 0, 0}}},
  {1.5, {RightUpperArm = {0, 0, 1.9}, RightLowerArm = {0, 0, 0.6}, RightHand = {0.3, 0, 0}}},
  {1.8, {RightUpperArm = {0, 0, 1.9}, RightLowerArm = {0, 0, 1.6}, RightHand = {-0.3, 0, 0}}},
  {2.1, {RightUpperArm = {0, 0, 1.9}, RightLowerArm = {0, 0, 1.2}, RightHand = {0, 0, 0}}},
  {2.6, {}},
}
for _, frame in FRAMES do
  local kf = Instance.new("Keyframe")
  kf.Time = frame[1]
  local poses = {}
  for _, link in CHAIN do
    local pose = Instance.new("Pose")
    pose.Name = link[1]
    local a = frame[2][link[1]]
    pose.CFrame = a and CFrame.Angles(a[1], a[2], a[3]) or CFrame.new()
    pose.EasingStyle = Enum.PoseEasingStyle.Cubic
    pose.EasingDirection = Enum.PoseEasingDirection.InOut
    poses[link[1]] = pose
    if link[2] then poses[link[2]]:AddSubPose(pose) else kf:AddPose(pose) end
  end
  sequence:AddKeyframe(kf)
end
return sequence
