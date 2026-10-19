import { buildClip } from "../src/build.js";
import { loadClips } from "../src/library.js";

let clips;
try {
  clips = loadClips();
} catch (error) {
  console.error(error.message); // includes the file and every validation problem
  process.exit(1);
}
const built = clips.map((clip) => buildClip(clip));
console.log(`wrote ${built.map((clip) => `${clip.luau}, ${clip.json}`).join(", ")}`);
