// Prints execute_luau code: build a clip and play or freeze it on AnimHarnessR15.
// usage: node scripts/studioLoad.js [clipName] [timePosition]
import { clipByName, loadClips } from "../src/library.js";
import { previewLuau } from "../src/preview.js";

const clips = loadClips();
const clip = clipByName(clips, process.argv[2] ?? clips[0].name);
const time = Number(process.argv[3] ?? 0);
if (!clip || !Number.isFinite(time) || time < 0) {
  console.error(`usage: node scripts/studioLoad.js [${clips.map((c) => c.name).join(" | ")}] [timePosition]`);
  process.exit(1);
}
process.stdout.write(previewLuau(clip, time));
