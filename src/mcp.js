#!/usr/bin/env node
// AnimHarness MCP server (stdio): clip listing, validation, creation, Luau build and Studio preview
// payloads, all delegating to the existing engine modules. stdout carries the protocol only - every
// diagnostic goes to stderr.
import { existsSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import * as z from "zod/v4";
import { buildClip } from "./build.js";
import { loadCatalog, searchClips } from "./catalog.js";
import { CLIPS_DIR, OUT_DIR, clipByName, clipPath, clipRevision, loadClips, readClipFile, saveClip, updateClip } from "./library.js";
import { clipDuration, patchKeyframe, validateClip } from "./motion.js";
import { previewLuau } from "./preview.js";

const RIG = "AnimHarnessR15";
const VERSION = "0.1.0";

// Structural schema for the tool boundary; Motion IR rules (joints, angles, easing, offsets, neutral
// end) stay in validateClip, so there is one place that decides what a valid clip is.
const clipSchema = z.object({
  irVersion: z.number().int(),
  name: z.string(),
  rig: z.string(),
  loop: z.boolean(),
  keyframes: z.array(
    z.object({
      time: z.number(),
      pose: z.record(z.string(), z.array(z.number())),
      easing: z.object({ style: z.string(), direction: z.string() }).optional(),
      offset: z.record(z.string(), z.array(z.number())).optional(),
    }),
  ),
});

const parse = (value) => ({ content: [{ type: "text", text: JSON.stringify(value, null, 2) }] });
const parseError = (message, extra = {}) => ({
  content: [{ type: "text", text: JSON.stringify({ ok: false, error: message, ...extra }, null, 2) }],
  isError: true,
});

// validateClip reports "keyframe 3: ..."; turn that into a location a caller can act on.
const located = (problem) => {
  const match = /^keyframe (\d+): (.*)$/.exec(problem);
  return match ? { path: `keyframes[${match[1]}]`, message: match[2] } : { path: "clip", message: problem };
};

// Reading the library can fail on a broken clips/*.json; that is a tool error, not a crash.
const findClip = (name) => {
  const clips = loadClips();
  const clip = clipByName(clips, name);
  if (!clip) throw new Error(`unknown clip ${JSON.stringify(name)}; available: ${clips.map((c) => c.name).join(", ")}`);
  return clip;
};

const summary = (clip) => ({
  name: clip.name,
  rig: clip.rig,
  loop: clip.loop,
  duration: clipDuration(clip),
  keyframes: clip.keyframes.length,
  hasTranslation: clip.keyframes.some((key) => key.offset),
  source: existsSync(clipPath(clip.name)) ? "clips/" : "builtin",
});

function createServer() {
  const server = new McpServer({ name: "animharness", version: VERSION });

  const tool = (name, description, inputSchema, handler) =>
    server.registerTool(name, { description, inputSchema }, async (args) => {
      try {
        return parse(await handler(args));
      } catch (error) {
        return parseError(error.message);
      }
    });

  tool("animation_list", "List every available clip (built-in fixtures and clips/*.json) with rig, duration, loop flag and keyframe count.", z.object({}), () => ({
    ok: true,
    rig: RIG,
    clips: loadClips().map(summary),
  }));

  tool(
    "animation_search",
    "Deterministic keyword lookup over the motion catalog: a short natural-language query plus optional filters (rig, loop, action, tags). Returns matching clip IDs with why they matched, metadata, provenance, license and verified limitations - pick a clip from these candidates.",
    z.object({
      query: z.string().min(1).describe("Short natural-language or keyword query, e.g. \"a looping R15 walk\""),
      rig: z.string().optional().describe("Filter: target rig, e.g. \"R15\""),
      loop: z.boolean().optional().describe("Filter: looping clips only"),
      action: z.string().optional().describe("Filter: motion type substring, e.g. \"walk\""),
      tags: z.array(z.string()).optional().describe("Filter: every tag must be present on the clip"),
    }),
    (args) => ({ ok: true, ...searchClips(loadClips(), loadCatalog(), args.query, args) }),
  );

  tool(
    "animation_get",
    "Return the validated Motion IR of one clip, unmodified, with the revision that animation_patch edits.",
    z.object({ name: z.string().describe("Clip name, e.g. R15Crouch") }),
    ({ name }) => {
      const clip = findClip(name);
      const external = existsSync(clipPath(clip.name));
      return { ok: true, source: external ? "clips/" : "builtin", revision: external ? clipRevision(clip) : null, clip };
    },
  );

  tool(
    "animation_validate",
    "Validate a Motion IR clip without touching the disk. Returns every problem with its location.",
    z.object({ clip: clipSchema.describe("A complete Motion IR clip") }),
    ({ clip }) => {
      const problems = validateClip(clip);
      if (problems.length) return { ok: false, errors: problems.map(located) };
      return { ok: true, name: clip.name, duration: clipDuration(clip), keyframes: clip.keyframes.length, hasTranslation: clip.keyframes.some((key) => key.offset) };
    },
  );

  tool(
    "animation_create",
    `Validate a clip and save it as clips/<name>.json. Refuses invalid names, unknown joints, malformed transforms and accidental overwrites.`,
    z.object({
      clip: clipSchema.describe("A complete Motion IR clip"),
      overwrite: z.boolean().optional().describe("Replace an existing clips/<name>.json"),
    }),
    ({ clip, overwrite = false }) => {
      const problems = validateClip(clip);
      if (problems.length) return { ok: false, errors: problems.map(located), written: false };
      const path = saveClip(clip, { overwrite });
      return { ok: true, id: clip.name, path, duration: clipDuration(clip), keyframes: clip.keyframes.length, translated: clip.keyframes.some((key) => key.offset) };
    },
  );

  tool(
    "animation_patch",
    "Change one joint's rotation in one keyframe of an external clip (clips/<name>.json), leaving every other keyframe, joint, offset and easing value alone. Pass the revision from animation_get: a clip that changed since then is refused instead of overwritten.",
    z.object({
      name: z.string().describe("Clip name; it must already exist as clips/<name>.json"),
      time: z.number().min(0).describe("Keyframe time in seconds; matched within 1e-3"),
      joint: z.string().describe("R15 joint name, e.g. Neck"),
      rotation: z.array(z.number()).length(3).describe("New [x, y, z] radians, XYZ Euler"),
      revision: z.string().describe("Revision reported by animation_get"),
    }),
    ({ name, time, joint, rotation, revision }) => {
      const path = clipPath(name);
      if (!existsSync(path)) throw new Error(`${JSON.stringify(name)} has no file at ${path}; built-in clips cannot be patched - save it as a clip first`);
      const clip = readClipFile(path);
      const { clip: patched, index } = patchKeyframe(clip, { time, joint, rotation });
      const problems = validateClip(patched);
      if (problems.length) return { ok: false, errors: problems.map(located), written: false };
      const saved = updateClip(patched, { revision });
      return {
        ok: true,
        id: name,
        keyframe: index,
        time: clip.keyframes[index].time,
        joint,
        from: clip.keyframes[index].pose[joint] ?? null,
        to: rotation,
        revision: saved.revision,
        path: saved.path,
      };
    },
  );

  tool("animation_build", "Generate the native Roblox Luau for a clip with the existing converter and write out/<name>.luau and out/<name>.json.", z.object({ name: z.string() }), ({ name }) => {
    const clip = findClip(name);
    const built = buildClip(clip);
    return { ok: true, name: clip.name, rig: clip.rig, duration: clipDuration(clip), keyframes: clip.keyframes.length, luauPath: built.luau, jsonPath: built.json };
  });

  tool(
    "animation_prepare_preview",
    "Return the Luau that plays or freezes a clip on the Studio test rig. This tool does not connect to Studio: run the returned Luau with the Roblox Studio MCP execute_luau (Server, while playing).",
    z.object({ name: z.string(), time: z.number().min(0).optional().describe("Freeze time in seconds; omit to play from the start") }),
    ({ name, time = 0 }) => ({
      ok: true,
      name,
      rig: RIG,
      frozenAt: time,
      note: "execute_luau payload only - no Studio connection was made here. Run it on a Play-mode Server datamodel.",
      luau: previewLuau(findClip(name), time, RIG),
    }),
  );

  return server;
}

serveStdio(createServer);
console.error(`animharness MCP server ready on stdio (clips: ${CLIPS_DIR}, artifacts: ${OUT_DIR})`);
