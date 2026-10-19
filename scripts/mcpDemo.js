// End-to-end demo: drive the AnimHarness MCP server as a real MCP client and build R15HeadNod
// through the tool surface only - no engine source is touched.
//   node scripts/mcpDemo.js            -> list, then author/validate/create/build/preview
//   node scripts/mcpDemo.js --list     -> only animation_list
import { writeFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { fileURLToPath } from "node:url";

const SERVER = fileURLToPath(new URL("../src/mcp.js", import.meta.url));

const clip = {
  irVersion: 1,
  name: "R15HeadNod",
  rig: "R15",
  loop: false,
  keyframes: [
    { time: 0, pose: {} },
    { time: 0.35, pose: { Neck: [-0.3, 0, 0] } },
    { time: 0.7, pose: {} },
    { time: 1.05, pose: { Neck: [-0.3, 0, 0] } },
    { time: 1.4, pose: {} },
  ],
};

const client = new Client({ name: "animharness-demo", version: "1.0.0" });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER] }));

async function call(name, args) {
  const result = await client.callTool({ name, arguments: args });
  const text = result.content.find((block) => block.type === "text").text;
  const value = JSON.parse(text);
  console.log(`\n== ${name} ${JSON.stringify(args)} ->`, value.ok === false ? "FAILED" : "ok");
  console.log(text.length > 1200 ? text.slice(0, 1200) + " ..." : text);
  if (result.isError) throw new Error(`${name} failed`);
  return value;
}

const listed = await call("animation_list", {});
if (process.argv.includes("--list")) {
  await client.close();
  process.exit(0);
}

console.log("\nclip under construction:", JSON.stringify(clip));
await call("animation_validate", { clip });
await call("animation_create", { clip, overwrite: true });
await call("animation_build", { name: clip.name });
const preview = await call("animation_prepare_preview", { name: clip.name, time: 0.35 });
writeFileSync(new URL(`../out/${clip.name}-preview.luau`, import.meta.url), preview.luau);
console.log(`\npreview Luau written to out/${clip.name}-preview.luau (${preview.luau.length} bytes)`);
console.log("listed clips after create:", listed.clips.map((c) => c.name).join(", "));

await client.close();
