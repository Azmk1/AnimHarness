// Motion catalog: searchable metadata beside the clip files. The clips stay the source of truth for
// transforms; this sidecar only carries what Motion IR cannot express (semantic tags, provenance,
// license, verified limitations). Rig, duration and the loop flag are derived from the clip itself so
// they cannot go stale. Search is deterministic keyword matching - no embeddings, no external calls.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT_DIR } from "./library.js";
import { clipDuration } from "./motion.js";

export const CATALOG_PATH = join(ROOT_DIR, "data", "catalog.json");

// Reads and validates the catalog; a broken file fails loudly with its cause.
export function loadCatalog(path = CATALOG_PATH) {
  let catalog;
  try {
    catalog = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`${path}: invalid JSON (${error.message})`);
  }
  if (!catalog || typeof catalog !== "object" || Array.isArray(catalog)) {
    throw new Error(`${path}: expected an object mapping clip names to entries`);
  }
  for (const [id, entry] of Object.entries(catalog)) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error(`${path}: ${id}: expected an object`);
    for (const field of ["action", "source", "license"]) {
      if (typeof entry[field] !== "string" || !entry[field]) throw new Error(`${path}: ${id}: ${field} must be a non-empty string`);
    }
    for (const field of ["tags", "limitations"]) {
      if (!Array.isArray(entry[field]) || entry[field].some((value) => typeof value !== "string")) {
        throw new Error(`${path}: ${id}: ${field} must be an array of strings`);
      }
    }
  }
  return catalog;
}

// Words too generic to tell clips apart. A query of only these words matches nothing.
const STOP = new Set([
  "a", "an", "the", "for", "of", "with", "and", "or", "to", "in", "on", "at", "by", "from", "that",
  "which", "is", "are", "its", "it", "this", "their", "please", "find", "show", "me", "some", "any",
  "one", "clip", "clips", "animation", "animations", "motion", "motions", "character", "i", "want",
  "need", "looking", "can", "you", "do", "does", "have", "something",
]);

// Split on case boundaries too, so "R15WalkMocap" becomes r15, walk, mocap.
const tokenize = (text) =>
  String(text)
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word && !STOP.has(word));

// Prefix match so "looping" finds "loop" and "crouching" finds "crouch". Four characters keep short
// words like "run" exact instead of matching everything that starts with them.
const wordMatch = (a, b) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));

const FIELD_POINTS = { name: 3, action: 3, tags: 2, rig: 2, text: 1 };

// Deterministic keyword search over the clip library. Score is the sum over query tokens of the best
// field hit; ties break on clip name so the same query always returns the same order. Clips missing
// from the catalog are still searchable by name and rig, with the missing metadata reported as such.
export function searchClips(clips, catalog, query, { rig, loop, action, tags } = {}) {
  const tokens = tokenize(query);
  const phrase = String(query).trim().toLowerCase();
  const matches = [];
  for (const clip of clips) {
    if (rig !== undefined && clip.rig.toLowerCase() !== String(rig).toLowerCase()) continue;
    if (loop !== undefined && clip.loop !== loop) continue;
    const entry = catalog[clip.name] ?? {};
    if (action !== undefined && !(entry.action ?? "").toLowerCase().includes(String(action).toLowerCase())) continue;
    if (tags !== undefined && !tags.every((tag) => (entry.tags ?? []).some((have) => wordMatch(have.toLowerCase(), String(tag).toLowerCase())))) continue;

    const fields = {
      name: tokenize(clip.name),
      action: tokenize(entry.action ?? ""),
      tags: (entry.tags ?? []).map((tag) => tag.toLowerCase()),
      rig: tokenize(clip.rig),
      text: tokenize([...(entry.limitations ?? []), entry.source ?? ""].join(" ")),
    };
    let score = 0;
    const matched = [];
    const matchedIn = new Set();
    for (const token of tokens) {
      let best = 0;
      let bestField = null;
      for (const [field, words] of Object.entries(fields)) {
        if (words.some((word) => wordMatch(word, token)) && FIELD_POINTS[field] > best) {
          best = FIELD_POINTS[field];
          bestField = field;
        }
      }
      if (best > 0) {
        score += best;
        matched.push(token);
        matchedIn.add(bestField);
      }
    }
    const haystack = [clip.name, entry.action, ...(entry.tags ?? []), ...(entry.limitations ?? [])].join(" ").toLowerCase();
    if (phrase.length > 3 && haystack.includes(phrase)) {
      score += 2;
      matchedIn.add("phrase");
    }
    if (score === 0) continue;
    matches.push({
      id: clip.name,
      score,
      explanation: `matched ${matched.join(", ")} in ${[...matchedIn].join(", ")}`,
      metadata: {
        action: entry.action ?? null,
        tags: entry.tags ?? [],
        rig: clip.rig,
        duration: clipDuration(clip),
        loop: clip.loop,
        travelSpeedStudsPerSec: entry.travelSpeedStudsPerSec ?? null,
      },
      provenance: entry.source ?? "no catalog entry for this clip",
      license: entry.license ?? "not recorded",
      limitations: entry.limitations ?? [],
    });
  }
  matches.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
  return { query, filters: { rig: rig ?? null, loop: loop ?? null, action: action ?? null, tags: tags ?? null }, searched: clips.length, matches };
}
