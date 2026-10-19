// Prints execute_luau code: write a clip into a rig's AnimSaves (where Eclipse looks), or dump a saved clip back as JSON.
// usage: node scripts/eclipseSync.js export [clipName] [rigName] | node scripts/eclipseSync.js dump <clipName> [rigName]
import { clipByName, loadClips } from "../src/library.js";
import { toAnimSavesLuau, importDumpLuau } from "../src/animSaves.js";

const clips = loadClips();
const [mode, clipName = clips[0].name, rigName = "AnimHarnessR15"] = process.argv.slice(2);
const clip = clipByName(clips, clipName);

if (mode === "export" && clip) {
  process.stdout.write(toAnimSavesLuau(clip, rigName));
} else if (mode === "dump") {
  process.stdout.write(importDumpLuau(clipName, rigName));
} else {
  const names = clips.map((c) => c.name).join(" | ");
  console.error(`usage: node scripts/eclipseSync.js export [${names}] [rigName] | dump <${names}> [rigName]`);
  process.exit(1);
}
