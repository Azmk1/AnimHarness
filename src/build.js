import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { OUT_DIR } from "./library.js";
import { toLuau } from "./toLuau.js";

// Writes the two artifacts for one clip: the Luau that builds it in Studio, and the normalized JSON.
export function buildClip(clip, dir = OUT_DIR) {
  mkdirSync(dir, { recursive: true });
  const luau = join(dir, `${clip.name}.luau`);
  const json = join(dir, `${clip.name}.json`);
  writeFileSync(luau, toLuau(clip));
  writeFileSync(json, JSON.stringify(clip, null, 2) + "\n");
  return { name: clip.name, luau, json };
}
