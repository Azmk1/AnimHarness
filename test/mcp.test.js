// Protocol-level tests: a real MCP client spawns src/mcp.js over stdio and calls its tools.
// Clip writes are redirected to a temp directory so the repository stays untouched.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const SERVER = fileURLToPath(new URL("../src/mcp.js", import.meta.url));
const REPO_CLIPS = fileURLToPath(new URL("../clips/", import.meta.url));
const TOOLS = ["animation_build", "animation_create", "animation_get", "animation_list", "animation_patch", "animation_prepare_preview", "animation_search", "animation_validate"];

let client;
let clipsDir;
let initialClips;

// Handler results are JSON; SDK argument-validation failures come back as plain text.
const json = (result) => {
  const text = result.content.find((block) => block.type === "text").text;
  try {
    return JSON.parse(text);
  } catch {
    return { error: text };
  }
};
const call = async (name, args) => json(await client.callTool({ name, arguments: args }));

const nod = (name = "McpProtocolTest") => ({
  irVersion: 1,
  name,
  rig: "R15",
  loop: false,
  keyframes: [
    { time: 0, pose: {} },
    { time: 0.5, pose: { Neck: [0.32, 0, 0] } },
    { time: 1.1, pose: {} },
  ],
});

before(async () => {
  clipsDir = mkdtempSync(join(tmpdir(), "animharness-mcp-"));
  for (const file of readdirSync(REPO_CLIPS)) copyFileSync(join(REPO_CLIPS, file), join(clipsDir, file));
  initialClips = readdirSync(clipsDir).sort();
  client = new Client({ name: "animharness-test", version: "1.0.0" });
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: [SERVER], env: { ...process.env, ANIMHARNESS_CLIPS_DIR: clipsDir, ANIMHARNESS_OUT_DIR: join(clipsDir, "out") } }),
  );
});

after(async () => {
  await client.close();
});

test("server initializes and advertises its eight tools with schemas", async () => {
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((tool) => tool.name).sort(), TOOLS);
  for (const tool of tools) {
    assert.equal(tool.inputSchema.type, "object", `${tool.name} has no object schema`);
    assert.ok(tool.description.length > 20, `${tool.name} has no useful description`);
  }
});

test("animation_list reports built-in clips with rig, duration, loop and keyframe count", async () => {
  const result = await call("animation_list", {});
  assert.equal(result.ok, true);
  assert.equal(result.rig, "AnimHarnessR15");
  const crouch = result.clips.find((clip) => clip.name === "R15Crouch");
  assert.deepEqual(crouch, { name: "R15Crouch", rig: "R15", loop: false, duration: 2.8, keyframes: 7, hasTranslation: true, source: "clips/" });
  assert.equal(crouch.source, "clips/");
  assert.ok(result.clips.some((clip) => clip.name === "RightHandWave" && clip.source === "builtin"));
});

test("animation_search answers a natural-language query with provenance and limitations", async () => {
  const result = await call("animation_search", { query: "a looping R15 walk" });
  assert.equal(result.ok, true);
  assert.equal(result.matches[0].id, "R15WalkMocap");
  assert.ok(result.matches.some((match) => match.id === "R15WalkMocapClear"));
  assert.ok(result.matches.slice(0, 4).every((match) => match.id.startsWith("R15WalkMocap")), "walk clips must rank above everything else");
  const top = result.matches[0];
  assert.ok(top.provenance.includes("mocap.cs.cmu.edu"));
  assert.ok(top.license.includes("resold"));
  assert.ok(top.limitations.length >= 2);
  assert.equal(top.metadata.rig, "R15");
  assert.equal(top.metadata.loop, true);
  assert.ok(top.metadata.duration > 1 && top.metadata.duration < 1.2);
  assert.equal(top.metadata.travelSpeedStudsPerSec, 2.5);

  assert.deepEqual((await call("animation_search", { query: "walk", loop: false })).matches, []);
  assert.deepEqual((await call("animation_search", { query: "underwater basket weaving" })).matches, []);
  const filtered = await call("animation_search", { query: "gesture", rig: "R15", tags: ["greeting"] });
  assert.deepEqual(filtered.matches.map((match) => match.id), ["RightHandSalute", "RightHandWave"]);
});

test("animation_search rejects malformed requests", async () => {
  const missing = await client.callTool({ name: "animation_search", arguments: {} });
  assert.equal(missing.isError, true);
  assert.match(json(missing).error, /query/);

  const wrongType = await client.callTool({ name: "animation_search", arguments: { query: "walk", loop: "yes" } });
  assert.equal(wrongType.isError, true);
  assert.match(json(wrongType).error, /loop/);
});

test("animation_get returns the stored IR untouched and names unknown clips", async () => {
  const { ok, clip } = await call("animation_get", { name: "R15Crouch" });
  assert.equal(ok, true);
  assert.equal(clip.keyframes.length, 7);
  assert.deepEqual(clip.keyframes[3].offset, { Root: [0, -0.585, 0] });

  const missing = await client.callTool({ name: "animation_get", arguments: { name: "NoSuchClip" } });
  assert.equal(missing.isError, true);
  const error = json(missing);
  assert.match(error.error, /unknown clip "NoSuchClip"/);
  assert.match(error.error, /R15Crouch/);
});

test("typed arguments are validated before the handler runs", async () => {
  const result = await client.callTool({ name: "animation_get", arguments: {} });
  assert.equal(result.isError, true);
  assert.match(json(result).error, /name/);

  const wrongType = await client.callTool({ name: "animation_prepare_preview", arguments: { name: "R15Crouch", time: "later" } });
  assert.equal(wrongType.isError, true);
  assert.match(json(wrongType).error, /time/);
});

test("animation_validate returns every problem with its keyframe location", async () => {
  const bad = nod("BadClip");
  bad.keyframes[1].pose = { Nope: [0, 0, 0], Neck: [0, 0, 0] };
  bad.keyframes[2].time = 0.2; // not increasing
  const result = await call("animation_validate", { clip: bad });
  assert.equal(result.ok, false);
  assert.deepEqual(result.errors.find((error) => error.message.includes("unknown joint")), { path: "keyframes[1]", message: "unknown joint Nope" });
  assert.ok(result.errors.some((error) => error.path === "keyframes[2]" && error.message.includes("not increasing")));

  const good = await call("animation_validate", { clip: nod() });
  assert.deepEqual(good, { ok: true, name: "McpProtocolTest", duration: 1.1, keyframes: 3, hasTranslation: false });
});

test("animation_create writes into the clip directory and refuses overwrites, bad names and bad clips", async () => {
  const created = await call("animation_create", { clip: nod() });
  assert.equal(created.ok, true);
  assert.equal(created.id, "McpProtocolTest");
  assert.equal(created.path, join(clipsDir, "McpProtocolTest.json"));
  assert.ok(created.path.startsWith(clipsDir));
  assert.deepEqual(readdirSync(clipsDir).sort(), [...initialClips, "McpProtocolTest.json"].sort());
  assert.deepEqual(JSON.parse(readFileSync(created.path, "utf8")), nod());

  const again = await client.callTool({ name: "animation_create", arguments: { clip: nod() } });
  assert.equal(again.isError, true);
  assert.match(json(again).error, /already exists/);

  const replaced = await call("animation_create", { clip: nod(), overwrite: true });
  assert.equal(replaced.ok, true);

  const traversal = await client.callTool({ name: "animation_create", arguments: { clip: nod("../escape") } });
  assert.equal(traversal.isError, true);
  assert.match(json(traversal).error, /invalid clip name/);
  assert.equal(existsSync(join(clipsDir, "..", "escape.json")), false); // nothing escaped the directory

  const invalid = await call("animation_create", { clip: { ...nod(), keyframes: [{ time: 0, pose: {} }] } });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.written, false);
  assert.ok(invalid.errors.some((error) => error.message.includes("at least two keyframes")));
});

test("a malformed clip file is reported as a tool error, not a crash", async () => {
  const broken = join(clipsDir, "Broken.json");
  writeFileSync(broken, "{ this is not json");
  const result = await client.callTool({ name: "animation_list", arguments: {} });
  assert.equal(result.isError, true);
  assert.match(json(result).error, /Broken\.json: invalid JSON/);
  unlinkSync(broken);
  assert.equal((await call("animation_list", {})).ok, true); // the server is still alive
});

const patchable = () => ({
  irVersion: 1,
  name: "McpPatchTest",
  rig: "R15",
  loop: false,
  keyframes: [
    { time: 0, pose: {} },
    { time: 0.5, pose: { Neck: [0.2, 0, 0], RightShoulder: [0, 0, 0.4] }, offset: { Root: [0, -0.2, 0] }, easing: { style: "Linear", direction: "Out" } },
    { time: 1, pose: {} },
  ],
});

test("animation_patch changes one joint at one timestamp and preserves the rest", async () => {
  await call("animation_create", { clip: patchable() });
  const before = await call("animation_get", { name: "McpPatchTest" });
  assert.equal(before.source, "clips/");
  assert.match(before.revision, /^[0-9a-f]{12}$/);

  const patched = await call("animation_patch", { name: "McpPatchTest", time: 0.5, joint: "Neck", rotation: [-0.55, 0, 0], revision: before.revision });
  assert.deepEqual(
    { ok: patched.ok, id: patched.id, keyframe: patched.keyframe, time: patched.time, joint: patched.joint, from: patched.from, to: patched.to },
    { ok: true, id: "McpPatchTest", keyframe: 1, time: 0.5, joint: "Neck", from: [0.2, 0, 0], to: [-0.55, 0, 0] },
  );
  assert.equal(patched.path, join(clipsDir, "McpPatchTest.json"));
  assert.notEqual(patched.revision, before.revision);

  const after = await call("animation_get", { name: "McpPatchTest" });
  assert.equal(after.revision, patched.revision);
  assert.deepEqual(after.clip, {
    irVersion: 1,
    name: "McpPatchTest",
    rig: "R15",
    loop: false,
    keyframes: [
      { time: 0, pose: {} },
      { time: 0.5, pose: { Neck: [-0.55, 0, 0], RightShoulder: [0, 0, 0.4] }, offset: { Root: [0, -0.2, 0] }, easing: { style: "Linear", direction: "Out" } },
      { time: 1, pose: {} },
    ],
  });
  assert.deepEqual(JSON.parse(readFileSync(patched.path, "utf8")), after.clip); // on disk, not just in memory
  assert.equal(readdirSync(clipsDir).some((file) => file.endsWith(".tmp")), false); // the temp file is gone
});

test("animation_patch refuses stale revisions, bad targets and invalid edits", async () => {
  const stale = await client.callTool({ name: "animation_patch", arguments: { name: "McpPatchTest", time: 0.5, joint: "Neck", rotation: [-0.9, 0, 0], revision: "0000000000ff" } });
  assert.equal(stale.isError, true);
  assert.match(json(stale).error, /is at revision [0-9a-f]{12} but the caller expected "0000000000ff"/);

  const revision = (await call("animation_get", { name: "McpPatchTest" })).revision;
  const patchWith = async (overrides) => client.callTool({ name: "animation_patch", arguments: { name: "McpPatchTest", time: 0.5, joint: "Neck", rotation: [0.1, 0, 0], revision, ...overrides } });

  const missingTime = await patchWith({ time: 0.8 });
  assert.equal(missingTime.isError, true);
  assert.match(json(missingTime).error, /no keyframe at 0\.8s; the clip has 0, 0\.5, 1/);

  const unknownJoint = await patchWith({ joint: "Elbow" });
  assert.equal(unknownJoint.isError, true);
  assert.match(json(unknownJoint).error, /unknown joint "Elbow"/);

  const wrongLength = await patchWith({ rotation: [0.1, 0] });
  assert.equal(wrongLength.isError, true);
  assert.match(json(wrongLength).error, /rotation/);

  const outOfRange = await call("animation_patch", { name: "McpPatchTest", time: 0.5, joint: "Neck", rotation: [4, 0, 0], revision });
  assert.equal(outOfRange.ok, false);
  assert.equal(outOfRange.written, false);
  assert.deepEqual(outOfRange.errors, [{ path: "keyframes[1]", message: "Neck angles must be finite and within ±π" }]);

  const breaksNeutralEnd = await call("animation_patch", { name: "McpPatchTest", time: 1, joint: "Neck", rotation: [0.3, 0, 0], revision });
  assert.equal(breaksNeutralEnd.ok, false);
  assert.ok(breaksNeutralEnd.errors.some((error) => error.message === "must end in neutral pose"));
  assert.equal((await call("animation_get", { name: "McpPatchTest" })).revision, revision); // nothing was written

  const builtIn = await client.callTool({ name: "animation_patch", arguments: { name: "RightHandWave", time: 0.5, joint: "Neck", rotation: [0.1, 0, 0], revision } });
  assert.equal(builtIn.isError, true);
  assert.match(json(builtIn).error, /built-in clips cannot be patched/);

  const unknownClip = await client.callTool({ name: "animation_patch", arguments: { name: "NoSuchClip", time: 0.5, joint: "Neck", rotation: [0.1, 0, 0], revision } });
  assert.equal(unknownClip.isError, true);
  assert.match(json(unknownClip).error, /has no file at/);

  const traversal = await client.callTool({ name: "animation_patch", arguments: { name: "../escape", time: 0.5, joint: "Neck", rotation: [0.1, 0, 0], revision } });
  assert.equal(traversal.isError, true);
  assert.match(json(traversal).error, /invalid clip name/);
});

test("a patched clip builds and previews with the new value", async () => {
  const built = await call("animation_build", { name: "McpPatchTest" });
  assert.match(readFileSync(built.luauPath, "utf8"), /Head = \{-0\.55, 0, 0\}/);
  const preview = await call("animation_prepare_preview", { name: "McpPatchTest", time: 0.5 });
  assert.match(preview.luau, /track\.TimePosition = 0\.5/);
  assert.match(preview.luau, /LowerTorso = \{0, -0\.2, 0\}/); // the untouched Root offset still travels
});

test("animation_build writes Luau and JSON artifacts for a clip", async () => {
  const built = await call("animation_build", { name: "McpProtocolTest" });
  assert.equal(built.ok, true);
  assert.deepEqual({ rig: built.rig, duration: built.duration, keyframes: built.keyframes }, { rig: "R15", duration: 1.1, keyframes: 3 });
  const luau = readFileSync(built.luauPath, "utf8");
  assert.match(luau, /Instance\.new\("KeyframeSequence"\)/);
  assert.match(luau, /Head = \{0\.32, 0, 0\}/);
  assert.ok(existsSync(built.jsonPath));

  const missing = await client.callTool({ name: "animation_build", arguments: { name: "NoSuchClip" } });
  assert.equal(missing.isError, true);
});

test("animation_prepare_preview hands back executable Luau without claiming a Studio connection", async () => {
  const preview = await call("animation_prepare_preview", { name: "R15Crouch", time: 1.1 });
  assert.equal(preview.ok, true);
  assert.equal(preview.rig, "AnimHarnessR15");
  assert.equal(preview.frozenAt, 1.1);
  assert.match(preview.note, /no Studio connection/);
  assert.match(preview.luau, /track\.TimePosition = 1\.1/);
  assert.match(preview.luau, /LowerTorso = \{0, -0\.585, 0\}/);
  assert.match(preview.luau, /return string\.format\("frozen t=/);
  assert.match(preview.luau, /headTop=%s facing=%s/); // which way the head points, not just where it is
  assert.match(preview.luau, /vec\(head\.CFrame\.LookVector\)/);
});

test("the server shuts down when the client closes", async () => {
  await client.close();
  await assert.rejects(() => client.callTool({ name: "animation_list", arguments: {} }));
  client = { close: async () => {} }; // the after() hook must not close twice
});
