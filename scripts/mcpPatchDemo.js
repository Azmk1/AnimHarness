// Phase 4B demo: strengthen the second nod of R15HeadNod through the MCP tool surface only.
// "Keep the first nod exactly as it is. Make the second nod noticeably stronger while preserving
// the total duration and neutral poses."  node scripts/mcpPatchDemo.js
import { writeFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { fileURLToPath } from "node:url";

const SERVER = fileURLToPath(new URL("../src/mcp.js", import.meta.url));
const CLIP = "R15HeadNod";
const SECOND_NOD = 1.05; // the later of the clip's two Neck keyframes
const STRONGER = [-0.55, 0, 0]; // 0.55 rad down vs the existing 0.3

const client = new Client({ name: "animharness-patch-demo", version: "1.0.0" });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER] }));

async function call(name, args) {
  const result = await client.callTool({ name, arguments: args });
  const value = JSON.parse(result.content.find((block) => block.type === "text").text);
  if (result.isError || value.ok === false) throw new Error(`${name}: ${value.error ?? JSON.stringify(value.errors)}`);
  return value;
}

const neck = (clip, time) => clip.keyframes.find((key) => key.time === time)?.pose.Neck ?? null;
const show = (clip) => clip.keyframes.map((key) => `${key.time}s: ${JSON.stringify(key.pose)}`).join("\n  ");

const before = await call("animation_get", { name: CLIP });
console.log(`1. animation_get ${CLIP} (revision ${before.revision}, source ${before.source})\n  ${show(before.clip)}`);

const patched = await call("animation_patch", { name: CLIP, time: SECOND_NOD, joint: "Neck", rotation: STRONGER, revision: before.revision });
console.log(`2. animation_patch t=${patched.time} ${patched.joint} ${JSON.stringify(patched.from)} -> ${JSON.stringify(patched.to)} (revision ${patched.revision})`);

const after = await call("animation_get", { name: CLIP });
console.log(`3. animation_get again (revision ${after.revision})\n  ${show(after.clip)}`);

const untouched = before.clip.keyframes.filter((key) => key.time !== SECOND_NOD);
const sameAfter = untouched.every((key) => JSON.stringify(key) === JSON.stringify(after.clip.keyframes.find((k) => k.time === key.time)));
const checks = [
  ["first nod unchanged", JSON.stringify(neck(after.clip, 0.35)) === JSON.stringify(neck(before.clip, 0.35))],
  ["second nod stronger", Math.abs(neck(after.clip, SECOND_NOD)[0]) > Math.abs(neck(before.clip, SECOND_NOD)[0])],
  ["every other keyframe, offset and easing identical", sameAfter],
  ["duration unchanged", after.clip.keyframes.at(-1).time === before.clip.keyframes.at(-1).time],
  ["starts and ends neutral", after.clip.keyframes[0].pose.Neck === undefined && after.clip.keyframes.at(-1).pose.Neck === undefined],
];
for (const [label, ok] of checks) console.log(`   ${ok ? "PASS" : "FAIL"} ${label}`);
if (checks.some(([, ok]) => !ok)) process.exitCode = 1;

const built = await call("animation_build", { name: CLIP });
console.log(`4. animation_build -> ${built.luauPath} (${built.keyframes} keyframes, ${built.duration}s)`);

for (const time of [0.35, SECOND_NOD]) {
  const preview = await call("animation_prepare_preview", { name: CLIP, time });
  const file = new URL(`../out/${CLIP}-t${time}.luau`, import.meta.url);
  writeFileSync(file, preview.luau);
  console.log(`5. animation_prepare_preview t=${time} -> out/${CLIP}-t${time}.luau (${preview.luau.length} bytes, ${preview.note.slice(0, 24)}...)`);
}

await client.close();
