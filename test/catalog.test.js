// The motion catalog and its deterministic search: the documented retrieval examples must land on the
// right playable clips, filters must narrow, unknown queries must return nothing, and a broken catalog
// must fail loudly instead of half-working.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadCatalog, searchClips } from "../src/catalog.js";
import { loadClips } from "../src/library.js";

const catalog = loadCatalog();
const clips = loadClips();
const ids = (result) => result.matches.map((match) => match.id);

test("the catalog covers every shipped clip with tags, provenance, license and limitations", () => {
  for (const clip of clips) {
    const entry = catalog[clip.name];
    assert.ok(entry, `${clip.name} has no catalog entry`);
    assert.ok(entry.source.length > 10 && entry.license.length > 10, `${clip.name} is missing provenance or license`);
    assert.ok(entry.tags.length >= 1 && entry.limitations.length >= 1, `${clip.name} is missing tags or limitations`);
    for (const tag of entry.tags) assert.ok(/^[a-z0-9-]+$/.test(tag), `${clip.name} tag ${tag} is not a plain lowercase word`);
  }
});

test("the documented retrieval examples land on the right playable clips", () => {
  const walk = searchClips(clips, catalog, "a looping R15 walk");
  const walkIds = ids(walk);
  for (const id of ["R15WalkMocap", "R15WalkMocapClear"]) assert.ok(walkIds.includes(id), `${id} missing from the walk results`);
  assert.ok(walkIds.slice(0, 4).every((id) => id.startsWith("R15WalkMocap")), "walk clips must rank above everything else");
  for (const match of walk.matches.slice(0, 2)) {
    assert.equal(match.metadata.loop, true);
    assert.equal(match.metadata.rig, "R15");
    assert.ok(match.provenance.includes("mocap.cs.cmu.edu") && match.license.includes("resold"), "provenance and license must travel with the match");
    assert.ok(match.limitations.length >= 2);
  }
  // the original CMU walk and its corrected derivative are distinguishable, limitations included
  const plain = walk.matches.find((match) => match.id === "R15WalkMocap");
  const clear = walk.matches.find((match) => match.id === "R15WalkMocapClear");
  assert.ok(plain.limitations.some((line) => line.includes("0.015")));
  assert.ok(clear.limitations.some((line) => line.includes("10 deg")));

  assert.equal(ids(searchClips(clips, catalog, "a humanoid victory celebration"))[0], "R15VictoryCheer");
  assert.deepEqual(ids(searchClips(clips, catalog, "an NPC greeting gesture")).slice(0, 2), ["RightHandSalute", "RightHandWave"]);
  assert.equal(ids(searchClips(clips, catalog, "a character crouching"))[0], "R15Crouch");
});

test("search is deterministic and unknown queries return no matches", () => {
  assert.deepEqual(searchClips(clips, catalog, "victory celebration"), searchClips(clips, catalog, "victory celebration"));
  assert.deepEqual(searchClips(clips, catalog, "underwater basket weaving").matches, []);
  assert.deepEqual(searchClips(clips, catalog, "the and of").matches, []); // only stop words
});

test("structured filters narrow the results", () => {
  const looping = searchClips(clips, catalog, "walk", { loop: true });
  assert.ok(looping.matches.length >= 2 && looping.matches.every((match) => match.metadata.loop));
  assert.deepEqual(searchClips(clips, catalog, "walk", { loop: false }).matches, []);
  assert.deepEqual(ids(searchClips(clips, catalog, "gesture", { rig: "R15", tags: ["greeting"] })), ["RightHandSalute", "RightHandWave"]);
  assert.deepEqual(searchClips(clips, catalog, "gesture", { tags: ["nonexistent-tag"] }).matches, []);
  assert.deepEqual(ids(searchClips(clips, catalog, "cheer", { action: "celebration" })), ["R15VictoryCheer", "R15VictoryCheerVisualTest"]);
});

test("a clip without a catalog entry is still searchable, with the gap reported", () => {
  const stranger = { irVersion: 1, name: "TestSomersault", rig: "R15", loop: false, keyframes: [{ time: 0, pose: {} }, { time: 1, pose: {} }] };
  const result = searchClips([...clips, stranger], catalog, "somersault");
  assert.deepEqual(ids(result), ["TestSomersault"]);
  assert.equal(result.matches[0].provenance, "no catalog entry for this clip");
  assert.deepEqual(result.matches[0].limitations, []);
});

test("a malformed catalog fails loudly with its cause", () => {
  const dir = mkdtempSync(join(tmpdir(), "animharness-catalog-"));
  const bad = join(dir, "catalog.json");
  writeFileSync(bad, "{ not json");
  assert.throws(() => loadCatalog(bad), /invalid JSON/);
  writeFileSync(bad, JSON.stringify({ SomeClip: { action: "walk", tags: [], limitations: [] } }));
  assert.throws(() => loadCatalog(bad), /SomeClip: source must be a non-empty string/);
  writeFileSync(bad, JSON.stringify([]));
  assert.throws(() => loadCatalog(bad), /expected an object/);
  unlinkSync(bad);
});
