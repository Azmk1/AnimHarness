// Prints ordered execute_luau payloads that rebuild one clip inside Studio without pasting its whole
// source: rotations are quantised to 1e-4 rad (the precision the normal store payload prints anyway)
// and packed into 3 base64 chars per value, so a 52 KB clip travels as ~11 KB of chunks. Run the chunks
// in order, then the assemble payload; it stores the sequence and returns read-back checksums to compare
// with the manifest printed here.
// usage: node scripts/studioTransfer.js <clipName> [charsPerChunk]
import { clipByName, loadClips } from "../src/library.js";
import { R15_JOINTS, R15_POSE_CHAIN } from "../src/motion.js";

const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const SCALE = 1e4;
const BIAS = 32768;
const JOINTS = Object.keys(R15_JOINTS);
const ROTATIONS = JOINTS.length * 3;
const VALUES_PER_FRAME = ROTATIONS + 3; // every joint's rotation, then the Root offset

const clips = loadClips();
const clip = clipByName(clips, process.argv[2] ?? "");
if (!clip) {
  console.error(`usage: node scripts/studioTransfer.js <${clips.map((c) => c.name).join(" | ")}> [charsPerChunk]`);
  process.exit(1);
}
const charsPerChunk = Math.floor(Number(process.argv[3] ?? 3072) / 3) * 3;

const quantise = (value) => {
  const n = Math.round(value * SCALE) + BIAS;
  if (n < 0 || n > 65535) throw new Error(`${value} does not fit 3 base64 chars`);
  return n;
};
const pack = (n) => A[(n >> 12) & 63] + A[(n >> 6) & 63] + A[n & 63];

const values = clip.keyframes.flatMap(({ pose, offset }) => [
  ...JOINTS.flatMap((joint) => pose[joint] ?? [0, 0, 0]),
  ...(offset?.Root ?? [0, 0, 0]),
]);
const data = values.map(quantise).map(pack).join("");

const rotations = values.filter((_, i) => i % VALUES_PER_FRAME < ROTATIONS);
const peakFrame = clip.keyframes.findIndex((k) => k.time >= 4.5) + 1;
const peak = values.slice((peakFrame - 1) * VALUES_PER_FRAME, (peakFrame - 1) * VALUES_PER_FRAME + ROTATIONS);
const offsets = values.filter((_, i) => i % VALUES_PER_FRAME >= ROTATIONS);

const lua = (items) => `{${items.map((x) => (typeof x === "string" ? JSON.stringify(x) : x)).join(", ")}}`;
const chain = R15_POSE_CHAIN.map(([part, parent]) => (parent ? `{"${part}", "${parent}"}` : `{"${part}"}`)).join(", ");

const out = [];
const chunks = data.match(new RegExp(`.{1,${charsPerChunk}}`, "g"));
chunks.forEach((chunk, i) => {
  const create = i === 0 ? `\nif s then s:Destroy() end\ns = Instance.new("StringValue")\ns.Name = "AnimHarnessTransfer"\ns.Parent = game.ServerStorage` : "";
  out.push(
    `=== chunk ${i + 1}/${chunks.length} ===`,
    `local s = game.ServerStorage:FindFirstChild("AnimHarnessTransfer")${create}
s.Value = s.Value .. "${chunk}"
return string.format("chunk ${i + 1}: %d/%d chars", #s.Value, ${data.length})`,
  );
});

out.push(
  `=== assemble ===`,
  `local s = game.ServerStorage.AnimHarnessTransfer
local A = "${A}"
local L = {}
for i = 1, 64 do L[string.sub(A, i, i)] = i - 1 end
local D = s.Value
assert(#D == ${data.length}, "transfer incomplete: " .. #D)
local V = {}
for i = 1, #D, 3 do
  V[(i - 1) / 3 + 1] = (L[string.sub(D, i, i)] * 4096 + L[string.sub(D, i + 1, i + 1)] * 64 + L[string.sub(D, i + 2, i + 2)] - ${BIAS}) / ${SCALE}
end
local JOINTS = ${lua(JOINTS)}
local PART = {${JOINTS.map((joint) => `["${joint}"] = "${R15_JOINTS[joint]}"`).join(", ")}}
local CHAIN = {${chain}}
local TIMES = ${lua(clip.keyframes.map((k) => k.time))}
local PEAK = ${peakFrame}
local sequence = Instance.new("KeyframeSequence")
sequence.Name = "${clip.name}"
sequence.Loop = ${clip.loop}
sequence.Priority = Enum.AnimationPriority.Action
local p, peak = 1, {}
for f = 1, #TIMES do
  local kf = Instance.new("Keyframe")
  kf.Time = TIMES[f]
  local rot = {}
  for _, j in JOINTS do rot[PART[j]] = {V[p], V[p + 1], V[p + 2]}; p = p + 3 end
  local off = {V[p], V[p + 1], V[p + 2]}; p = p + 3
  local poses = {}
  for _, link in CHAIN do
    local pose = Instance.new("Pose")
    pose.Name = link[1]
    local a = rot[link[1]]
    local cf = link[1] == PART.Root and CFrame.new(off[1], off[2], off[3]) or CFrame.new()
    pose.CFrame = a and cf * CFrame.Angles(a[1], a[2], a[3]) or cf
    pose.EasingStyle = Enum.PoseEasingStyle.Linear
    pose.EasingDirection = Enum.PoseEasingDirection.In
    poses[link[1]] = pose
    if link[2] then poses[link[2]]:AddSubPose(pose) else kf:AddPose(pose) end
  end
  if f == PEAK then
    for _, j in JOINTS do
      local qx, qy, qz = kf:FindFirstChild(PART[j], true).CFrame:ToEulerAnglesXYZ()
      for _, v in {qx, qy, qz} do peak[#peak + 1] = string.format("%.4f", v) end
    end
  end
  sequence:AddKeyframe(kf)
end
assert(p - 1 == #V, "value count mismatch: " .. (p - 1))
local folder = workspace:FindFirstChild("AnimHarnessClips")
if not folder then folder = Instance.new("Folder"); folder.Name = "AnimHarnessClips"; folder.Parent = workspace end
local old = folder:FindFirstChild("${clip.name}")
if old then old:Destroy() end
sequence.Parent = folder
s:Destroy()
-- read-back over the real instances, in the manifest's order
local sumR, sumR2, sumO, minR, maxR, poses = 0, 0, 0, math.huge, -math.huge, 0
for _, kf in sequence:GetKeyframes() do
  for _, j in JOINTS do
    local pose = kf:FindFirstChild(PART[j], true)
    poses = poses + 1
    local x, y, z = pose.CFrame:ToEulerAnglesXYZ()
    for _, v in {x, y, z} do sumR = sumR + v; sumR2 = sumR2 + v * v; minR = math.min(minR, v); maxR = math.max(maxR, v) end
  end
  local o = kf:FindFirstChild(PART.Root, true).CFrame.Position
  sumO = sumO + o.X + o.Y + o.Z
end
local keys = sequence:GetKeyframes()
return string.format("name=%s keys=%d poses=%d first=%.3f last=%.3f sumR=%.4f sumR2=%.4f sumO=%.4f min=%.4f max=%.4f peak=%s",
  sequence.Name, #keys, poses, keys[1].Time, keys[#keys].Time, sumR, sumR2, sumO, minR, maxR, table.concat(peak, ","))`,
);

out.push(
  `=== manifest ===`,
  JSON.stringify({
    name: clip.name,
    keyframes: clip.keyframes.length,
    poses: clip.keyframes.length * JOINTS.length,
    first: clip.keyframes[0].time,
    last: clip.keyframes.at(-1).time,
    sumR: +rotations.reduce((a, b) => a + b, 0).toFixed(4),
    sumR2: +rotations.reduce((a, b) => a + b * b, 0).toFixed(4),
    sumO: +offsets.reduce((a, b) => a + b, 0).toFixed(4),
    min: +Math.min(...rotations).toFixed(4),
    max: +Math.max(...rotations).toFixed(4),
    peakFrame,
    peak,
    packedChars: data.length,
    values: values.length,
  }),
);
process.stdout.write(out.join("\n") + "\n");
