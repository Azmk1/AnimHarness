// Prints execute_luau code that stores a clip as a KeyframeSequence under workspace.AnimHarnessClips,
// so later Studio calls (sweeps, frozen captures) can load it without pasting the whole clip again.
// usage: node scripts/studioStore.js <clipName>
import { clipByName, loadClips } from "../src/library.js";
import { toLuau } from "../src/toLuau.js";

const clips = loadClips();
const name = process.argv[2] ?? clips[0].name;
const clip = clipByName(clips, name);
if (!clip) {
  console.error(`usage: node scripts/studioStore.js [${clips.map((c) => c.name).join(" | ")}]`);
  process.exit(1);
}
const sequence = toLuau(clip).replace(/return sequence\s*$/, "");
process.stdout.write(`${sequence}
sequence.Name = "${clip.name}"
local folder = workspace:FindFirstChild("AnimHarnessClips")
if not folder then
  folder = Instance.new("Folder")
  folder.Name = "AnimHarnessClips"
  folder.Parent = workspace
end
local old = folder:FindFirstChild("${clip.name}")
if old then old:Destroy() end
sequence.Parent = folder
return string.format("stored %s: %d keyframes, %.3fs", sequence.Name, #sequence:GetKeyframes(), sequence:GetKeyframes()[#sequence:GetKeyframes()].Time)
`);
