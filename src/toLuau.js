import { R15_JOINTS, R15_POSE_CHAIN } from "./motion.js";

const luaChain = R15_POSE_CHAIN.map(([part, parent]) => (parent ? `{"${part}", "${parent}"}` : `{"${part}"}`)).join(", ");

// Returns Luau source that, run in Studio, returns a new KeyframeSequence (not parented anywhere).
// Each frame is {time, {part = {x, y, z}}, style, direction}; a clip with translation appends a fifth
// value {part = {x, y, z}} in studs, so offset-free clips emit exactly the same source as before.
export function toLuau(clip) {
  const frames = clip.keyframes.map(({ time, pose, easing, offset }) => {
    const parts = Object.entries(pose).map(([joint, [x, y, z]]) => `${R15_JOINTS[joint]} = {${x}, ${y}, ${z}}`);
    const offsets = Object.entries(offset ?? {}).map(([joint, [x, y, z]]) => `${R15_JOINTS[joint]} = {${x}, ${y}, ${z}}`);
    const tail = offsets.length ? `, {${offsets.join(", ")}}` : "";
    return `  {${time}, {${parts.join(", ")}}, "${easing?.style ?? "Cubic"}", "${easing?.direction ?? "InOut"}"${tail}},`;
  });
  return [
    `local sequence = Instance.new("KeyframeSequence")`,
    `sequence.Name = "${clip.name}"`,
    `sequence.Loop = ${clip.loop}`,
    `sequence.Priority = Enum.AnimationPriority.Action`,
    `local CHAIN = {${luaChain}}`,
    `local FRAMES = {`,
    ...frames,
    `}`,
    `for _, frame in FRAMES do`,
    `  local kf = Instance.new("Keyframe")`,
    `  kf.Time = frame[1]`,
    `  local poses = {}`,
    `  for _, link in CHAIN do`,
    `    local pose = Instance.new("Pose")`,
    `    pose.Name = link[1]`,
    `    local a = frame[2][link[1]]`,
    `    local o = frame[5] and frame[5][link[1]]`,
    `    local cf = o and CFrame.new(o[1], o[2], o[3]) or CFrame.new()`,
    `    pose.CFrame = a and cf * CFrame.Angles(a[1], a[2], a[3]) or cf`,
    `    pose.EasingStyle = Enum.PoseEasingStyle[frame[3]]`,
    `    pose.EasingDirection = Enum.PoseEasingDirection[frame[4]]`,
    `    poses[link[1]] = pose`,
    `    if link[2] then poses[link[2]]:AddSubPose(pose) else kf:AddPose(pose) end`,
    `  end`,
    `  sequence:AddKeyframe(kf)`,
    `end`,
    `return sequence`,
  ].join("\n") + "\n";
}
