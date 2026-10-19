// Clip library: built-in fixtures from src/clips.js plus any clips/*.json, so an animation can be
// authored as data on disk without touching source code.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CLIPS } from "./clips.js";
import { validateClip } from "./motion.js";

export const ROOT_DIR = fileURLToPath(new URL("../", import.meta.url));
export const CLIPS_DIR = process.env.ANIMHARNESS_CLIPS_DIR || join(ROOT_DIR, "clips");
export const OUT_DIR = process.env.ANIMHARNESS_OUT_DIR || join(ROOT_DIR, "out");

// Reads and validates one clip file; throws with every problem so a bad clip names its cause.
export function readClipFile(path) {
  let clip;
  try {
    clip = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`${path}: invalid JSON (${error.message})`);
  }
  const problems = validateClip(clip);
  if (problems.length) throw new Error(`${path}: ${problems.join("; ")}`);
  return clip;
}

// A clips/ file replaces a built-in with the same name, so a fixture can be tuned as data.
export function loadClips(dir = CLIPS_DIR) {
  const external = readdirSync(dir)
    .filter((file) => file.endsWith(".json"))
    .sort()
    .map((file) => readClipFile(join(dir, file)));
  const names = new Set(external.map((clip) => clip.name));
  return [...CLIPS.filter((clip) => !names.has(clip.name)), ...external];
}

export const clipByName = (clips, name) => clips.find((clip) => clip.name === name);

// A clip file name has to be a plain identifier: that alone rules out separators, dots and
// traversal, so no write can land outside the clips directory.
const CLIP_NAME = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;

export function clipPath(name, dir = CLIPS_DIR) {
  if (!CLIP_NAME.test(name ?? "")) {
    throw new Error(`invalid clip name ${JSON.stringify(name)}: letters, digits and _ , starting with a letter, 64 chars max`);
  }
  return join(dir, `${name}.json`);
}

// Writes a clip next to the built-ins. Refuses to replace an existing file unless asked.
export function saveClip(clip, { dir = CLIPS_DIR, overwrite = false } = {}) {
  const path = clipPath(clip.name, dir);
  if (!overwrite && existsSync(path)) throw new Error(`${clip.name} already exists at ${path} (pass overwrite: true to replace it)`);
  writeClipFile(path, clip);
  return path;
}

// Short hash of a clip's data: what a caller read is what it edits.
export const clipRevision = (clip) => createHash("sha256").update(JSON.stringify(clip)).digest("hex").slice(0, 12);

// Temp file plus rename, so a reader never sees half a clip.
function writeClipFile(path, clip) {
  writeFileSync(`${path}.tmp`, JSON.stringify(clip, null, 2) + "\n");
  renameSync(`${path}.tmp`, path);
}

// Replaces an existing clip file, but only if it still holds the revision the caller read.
export function updateClip(clip, { dir = CLIPS_DIR, revision } = {}) {
  const path = clipPath(clip.name, dir);
  if (!existsSync(path)) throw new Error(`${clip.name} has no file at ${path}; built-in clips cannot be updated - save it as a clip first`);
  const current = clipRevision(readClipFile(path));
  if (revision !== current) {
    throw new Error(`${clip.name} is at revision ${current} but the caller expected ${JSON.stringify(revision)}; re-read the clip before editing it`);
  }
  writeClipFile(path, clip);
  return { path, revision: clipRevision(clip) };
}
