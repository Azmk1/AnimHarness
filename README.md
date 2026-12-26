# AnimHarness

An AI-first animation harness for Roblox R15 characters. Agents plan and critique motion; deterministic code handles transforms, validation and output.

See [docs/ROADMAP.md](docs/ROADMAP.md) for phases and status, and [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md) for verified integration findings and blockers.

## Stack

- Node.js (ESM), `node:test` for tests. The animation engine has no dependencies; the MCP server adds `@modelcontextprotocol/server` + `zod` (and `@modelcontextprotocol/client` for the protocol tests).
- Output is Luau that builds a native Roblox `KeyframeSequence`, run inside Roblox Studio.

## Generate

```
npm test      # 84 offline tests
npm run build # writes out/<clip>.luau and out/<clip>.json for every clip
npm run mcp   # start the stdio MCP server (see below)

# AnimSaves interchange (what Eclipse reads): print paste-ready execute_luau code
node scripts/eclipseSync.js export RightHandSalute   # write the clip into <rig>.AnimSaves
node scripts/eclipseSync.js dump RightHandWave       # read a saved clip back as JSON

# Mocap: turn a CMU trial into a looping walk (the walk below ships in the repo)
node scripts/mocapToClip.js data/mocap/cmu-02_01     # writes R15WalkMocap.json + R15WalkMocapClear.json
node scripts/walkReport.js R15WalkMocap 20           # print Luau that samples the walk on the rig

# Sword attack demo, in Play mode: the prop, then the clip
#   run studio/sword.luau, then node scripts/studioStore.js R15SwordThrust
#   load Workspace.AnimHarnessClips.R15SwordThrust on the rig's Animator and play
```

## MCP server (stdio)

[src/mcp.js](src/mcp.js) exposes the engine to MCP clients over stdio using `@modelcontextprotocol/server`. stdout carries protocol messages only; diagnostics go to stderr.

| Tool | Input | Result |
|---|---|---|
| `animation_list` | — | every clip with rig, loop, duration, keyframe count, `hasTranslation` and source (`builtin` or `clips/`) |
| `animation_get` | `name` | the stored Motion IR, unmodified, plus its `revision` |
| `animation_validate` | `clip` | `ok`, or every problem as `{path, message}` |
| `animation_create` | `clip`, `overwrite?` | writes `clips/<name>.json`; refuses invalid names, path traversal, invalid clips and accidental overwrites |
| `animation_patch` | `name`, `time`, `joint`, `rotation`, `revision` | one joint's rotation at one timestamp of a `clips/<name>.json`, with every other keyframe left alone |
| `animation_build` | `name` | writes `out/<name>.luau` + `.json` and returns their paths |
| `animation_prepare_preview` | `name`, `time?` | Luau that plays or freezes the clip on the Studio rig and reports hands, feet, head, head-top and head facing |
| `animation_search` | `query`, `rig?`, `loop?`, `action?`, `tags?` | ranked clip matches with a one-line explanation, metadata, provenance, license and known limitations |

There is no shell, no arbitrary path and no Lua execution: writes stay inside the clip directory (override with `ANIMHARNESS_CLIPS_DIR`), and the preview tool only returns text - it never claims to have run anything in Studio.

Register it with Freebuff by adding an entry to `%USERPROFILE%\.agents\mcp.json` (exact config and evidence in [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md)); Freebuff reads that file when a session starts.

A whole animation can be made through tools alone:

```
node scripts/mcpDemo.js      # animation_list -> validate -> create -> build -> prepare_preview for R15HeadNod
node scripts/mcpPatchDemo.js # animation_get -> animation_patch the second nod -> build -> prepare_preview
```

A targeted correction is three calls: `animation_get` gives you the keyframes and a `revision`; `animation_patch` replaces one joint's rotation at one timestamp and hands back the new revision; `animation_build` regenerates the Luau. `animation_patch` only edits clips that exist as `clips/<name>.json` (built-in fixtures are refused), re-validates the whole clip before writing, writes through a temp file and a rename, and refuses a `revision` that no longer matches the file - so a change made in the meantime is never silently overwritten. A patch that would leave the clip invalid (unknown joint, missing keyframe, a last keyframe that is no longer neutral) writes nothing and returns the problems with their locations.

## Add an animation

A clip is data, not code. Drop a JSON file in [`clips/`](clips/) — or add an object to `CLIPS` in [src/clips.js](src/clips.js) for a fixture — then:

```
npm test && npm run build
node scripts/studioLoad.js R15VictoryCheer 1.0   # paste the printed code into Studio
```

[src/library.js](src/library.js) loads `clips/*.json` next to the built-ins and validates each one; a bad file fails the build with its name and every problem. A file replaces a built-in clip of the same name.

Motion IR v1 (validated by `validateClip` in [src/motion.js](src/motion.js)):

```js
{
  irVersion: 1,
  name: "R15Crouch",
  rig: "R15",              // the only profile
  loop: false,
  keyframes: [
    { time: 0, pose: {} },                                          // neutral == rig rest pose
    { time: 1.1, pose: { LeftHip: [0.8, 0, 0], LeftKnee: [-1.6, 0, 0], LeftAnkle: [0.8, 0, 0] }, offset: { Root: [0, -0.585, 0] } },
    { time: 2.8, pose: {}, easing: { style: "Cubic", direction: "Out" } }, // easing optional, default Cubic/InOut
  ],
}
```

- Joints (15): `Root`, `Waist`, `Neck`, both shoulders/elbows/wrists, both hips/knees/ankles. Joint → part mapping and the Studio-measured axis meaning for each are in [src/motion.js](src/motion.js).
- Angles are radians, XYZ Euler (`CFrame.Angles`, i.e. `Rx·Ry·Rz`), relative to the rig's rest pose; duration is the last keyframe time.
- First keyframe at 0, times strictly increase, angles within ±π; the last keyframe is neutral (`loop: false`) or exactly the first keyframe's pose and offset (`loop: true`), so a loop seam cannot drift.
- `offset` is optional and only accepts `Root`: a translation in studs in that joint's rest frame, applied before the joint's rotation (`CFrame.new(offset) * CFrame.Angles(...)`). `Root` lowers the pelvis; anything else is rejected.
- No world motion: a clip cannot move `HumanoidRootPart`. Joint translation is not character movement and there is no foot locking.
- Unknown fields, joints, easing values, offsets and out-of-range numbers are rejected rather than ignored.

## Mocap: a walk cycle from CMU data

[data/mocap/cmu-02_01](data/mocap/cmu-02_01) is trial `02_01` of the CMU Graphics Lab Motion Capture Database (subject 02 walking; skeleton `02.asf`, motion `02_01.amc`, 120 Hz, 343 frames). CMU allows the data in commercially-sold products; what it forbids is reselling the motion data itself, converted form included - see [data/mocap/README.md](data/mocap/README.md). [data/mocap/cmu-02_02](data/mocap/cmu-02_02) is a second trial of the same subject and skeleton (298 frames), ingested to show the pipeline handles more than one recording.

```
node scripts/mocapToClip.js data/mocap/cmu-02_01   # -> R15WalkMocap.json and R15WalkMocapClear.json, 17 keys, 1.1167 s, loop: true
node scripts/mocapToClip.js data/mocap/cmu-02_02   # -> R15WalkMocap0202.json and R15WalkMocap0202Clear.json, 1.0083 s
```

The converter re-reads the two source files and rewrites both clips byte-identically, so they are build products, not hand-edited files.

- **The two mappings, on purpose:** torso, pelvis and head take each source bone's rotation *delta* from the clip's own reference frame, so the rig keeps its rest pose and only inherits the motion; the twelve limb joints match the source bone's absolute *direction*, because R15 rests in a wide A-pose while a walking human's arms hang down. Source axes are X left / Y up / Z forward against Roblox's X right / Y up / Z back - one mirror. The only scale is the pelvis translation: 0.1352 studs per source unit, from the source's hip-to-ankle 14.28 units against the rig's measured 1.930. Rig pivots are measured on the rig at its true animation rest - every `AnimationConstraint.Transform` cleared to identity (in [src/retarget.js](src/retarget.js)) - so a different rig re-measures rather than retunes. The first calibration was read off an idle rig whose kinematic constraints kept the last track's `Transform`: the segment lengths were right, but the posed z offsets tilted the legs ~6° and the arms ~50°. Phase 6B measured the true rest and fixed it; the pre-fix clips are preserved in [backups/](backups/).
- **The stride is measured, not assumed:** detection starts at the left thigh's most-backward frame and takes the later frame where both legs and both upper arms closest match, judged on the *worst* limb (4.9° here) - hands and toes stay out, because CMU's are noisy. The leftover closure error is spread across the cycle and the last key is the first key's pose, so the loop is exact by construction rather than by luck.
- **Measured in Studio** (Play mode, `AnimHarnessR15`, after the Phase 6B recalibration): every sampled limb direction matches the clip's retarget intent to 3 decimals, and the foot lows match the offline foot model within 0.001 studs (before the fix the same check read thigh/shin 5.74° off, the upper arm 51.52° and the forearm 45.81°). The stance foot travels backward at 2.4-2.6 studs/s; the loop closes exactly (t=1.117 reproduces t=0 in every measured value); normal-speed playback wraps without a stall or root drift.
- **The corrected variant (`R15WalkMocapClear`)** is the same motion with one change: the ankle is rotated toe-up, just enough to clear R15's rigid one-stud foot box, at keys where the source foot is travelling forward. A smooth speed ramp (0 at a planted foot, 1 in full swing) keeps every stance key byte-identical. With the corrected calibration the raw clip needs the lift at one swing key (six before the recalibration), and the variant's Studio sweep finds no under-floor sample except -0.002 studs at heel strike; the corrected file is [clips/R15WalkMocapClear.json](clips/R15WalkMocapClear.json), written by the same command and validated by the same `validateClip`.
- **World movement, measured on the 6A.1 clip** (Humanoid `:Move` forward, `WalkSpeed` 2.45, default `Animate` disabled, one track): 8.41 studs in 3.43 s = 2.45 studs/s, stance feet drifting at most 0.064 studs over a stance (0.17 at 2.6 studs/s). The regenerated clip's stance foot travels backward at 2.4-2.6 studs/s in Studio, consistent with the same match speed.
- **Known limits:** this is a clip, not a character controller - no world-space root motion and no foot locking, so the game must move the character at ~2.5 studs/s. The stance foot hovers 0.07-0.14 studs mid-stance and one swing key reaches 0.015 studs, because nothing enforces contact; fixing that needs per-frame vertical foot locking or a foot-shaped proxy, not another ankle clamp. R15's foot is a rigid box. The 02_02 pair is not Studio-verified and its stance heel dips up to 0.10 studs at the stride boundary - the clearance pass only touches swing keys. See [docs/ROADMAP.md](docs/ROADMAP.md) and [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md).

## Motion catalog and search

[data/catalog.json](data/catalog.json) is a sidecar of metadata beside the clip files - the clips stay the source of truth for transforms. Per clip it carries `action`, `tags`, `source` (provenance), `license`, `limitations`, and optional `travelSpeedStudsPerSec`; rig, duration and `loop` are read from the clip itself so they cannot go stale. The CMU-derived entries carry the license terms and the requested mocap.cs.cmu.edu attribution.

`animation_search` (MCP) takes a short natural-language `query` plus optional filters (`rig`, `loop`, `action`, `tags`) and returns ranked candidates: clip ID, a one-line explanation of what matched, the metadata above, provenance, license and known limitations. Matching is deterministic keyword scoring over name, action, tags, rig and the limitations/source text, with a whole-phrase bonus and prefix matching ("looping" finds "loop"); ties break on clip name, an unknown query returns zero matches, and a broken catalog fails loudly. No embeddings, no external calls - Freebuff interprets the intent and picks among the candidates. Example queries that land on the shipped clips: "a looping R15 walk" (the walk variants, raw vs corrected, each with its limitations), "a humanoid victory celebration" (`R15VictoryCheer`), "an NPC greeting gesture" (`RightHandWave`, `RightHandSalute`), "a character crouching" (`R15Crouch`).

## AI-generated motion (Phase 6C, research)

`R15VictoryAI` is the first clip produced by a pretrained model: MoMask text-to-motion (MIT code, HumanML3D checkpoints), run on CPU with seed 10107 from the prompt "A person raises both arms in a triumphant victory celebration...". `scripts/t2mToClip.js` converts the 22-joint output to Motion IR; `R15VictoryAIGrounded` lifts the pelvis where a foot would sink. Both are research-only: the HumanML3D data derives from AMASS, which is licensed for non-commercial research. Provenance and the generation log are in [data/ai/](data/ai/). In Studio the raw feet dip to -0.265 studs before grounding; the grounded clip's feet stay at the floor. The rest and peak poses are measured and captured against `R15VictoryCheer` (arms-down and arms-up agree with measurement); the intermediate phases are not yet compared, so the quality verdict is still open (see [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md)). Phase 6C.2 traced the asymmetry to MoMask, not the converter: the saved source is already asymmetric (at t≈0.8 s the right wrist is 0.33 units above the head and the left 0.27 below), and Studio shows the same split (2.61 and 0.43 studs). Seed 10109 was chosen from seeds 10108 to 10110 for both wrists rising together, and Phase 6C.3 finally played it in Studio: `scripts/studioTransfer.js` packs the clip's numbers into 12 KB of base64 chunks (a 52 KB Luau payload does not survive the round trip), the rebuilt sequence reads back identical to the manifest, and native playback runs the full 8.85 s with both hands above the head once. Visually it is a wide, elbow-bent double-biceps shape rather than a clean cheer: the right arm leads for the first ~2 s, the "hold" sags 0.5 studs, and the recovery leaves the hands 1.2 studs off the body. **It is not better than the authored `R15VictoryCheer`**, which is symmetric, straight-armed and returns exactly to rest. Tests: `npm test` 77/77 pass at that phase (82 now), exit 0; `npm run build` exit 0.

## Victory acceptance gate (Phase 6D)

`node scripts/victoryCheck.js <clip.json>` implements the small deterministic gate used before a candidate earns Studio time: 2.5-6 s, relaxed start, both hands above the calibrated head top (2.25 studs) together for 0.4 s, a stable 0.4 s window inside the above-head run that moves at most 0.35 studs, yaw at most 0.6 rad, travel at most 0.8 studs, no foot below -0.02 studs and no Euler gimbal beyond 1.3 rad. It is a rejection gate, not a quality score. `R15VictoryCheer` and `R15KimodoCelebrationGrounded` pass; the 8.85 s MoMask candidate is rejected on duration and on having no stable peak.

Kimodo text encoding now runs for real. With the gated Llama 3 access approved, the 8B LLM2Vec encoder was loaded on CPU in 8-bit, because the bf16 weights alone are 14.96 GiB against 15.826 GiB of physical RAM, leaving under 0.87 GiB for Windows and activations. The full run used 8.127 GiB peak, dropped free RAM to 0.217 GiB, grew swap to 4.32 GiB and still exited 0 in 290 s; the 4-bit and 8-bit embeddings differ, so neither is proven equivalent to full precision. The resulting 5 s SOMA motion passes the source checks (hands above the head together for 1.93 s, a 1.83 s stable peak, 0.082 m travel, 6.2 deg yaw, feet at -0.002 m) and converts to `R15KimodoCelebrationGrounded`, which passes the gate. It was imported into Studio and frozen: 77 keys / 1155 poses read back identical, hands 5.70/5.67 studs against a 4.74 head at t=2.0, back to rest by t=3.0; native playback ended after 6.01 s with the hands back at 2.33. Studio screenshot capture timed out, so the visual verdict is still open. This is one generated clip and **not** a supported Kimodo backend. Details and the measured memory table are in [data/ai/README.md](data/ai/README.md).

## Play in Studio (verified on a test rig)

1. Open a disposable place with an R15 rig (verified: `AnimHarnessR15`, R15 with `AnimationConstraint` joints). Do not use a production place.
2. Start Studio with the Studio MCP server enabled, and confirm `list_roblox_studios` returns an instance.
3. Run `node scripts/studioLoad.js [clipName] [timePosition]` and paste its output into `execute_luau` (Server while playing). It registers the clip, loads it on the rig's Animator and freezes it at the given time. Omit the arguments for a live wave from the start.
4. Wave: the right arm raises out to the side and back to neutral in 2.6 s. Salute: the arm folds up to the brow, holds, and lowers back to neutral in 2.7 s. Victory cheer: a shallow knee bend, both arms swing up into a V above the head for 0.7 s, then back to neutral in 3.2 s.
5. Crouch: both knees bend while the Root joint lowers the pelvis 0.59 studs; the feet stay on the floor (bottom y 0.001, 0.06 studs of forward drift) and the clip returns to neutral in 2.8 s.
6. Head nod: two 0.3 rad nods on `Neck` (5 keyframes, 1.4 s); the top of the head travels 0.35 studs forward at each nod and is exactly back to 0 at 0.0/0.7/1.4 s.
7. Walk (`R15WalkMocap`, `loop: true`, retargeted from CMU mocap): a 1.1167 s stride with 2.4-2.6 studs/s of stance travel, a loop seam that reproduces t=0 exactly, and playback that wraps without a stall. `R15WalkMocapClear` is the corrected variant: the same stride with the swing ankle lifted where the rigid foot box would cross the floor (no under-floor sample except -0.002 studs at heel strike). It is still an in-place clip - the game moves the character at ~2.5 studs/s - and the stance foot hovers slightly (numbers and cause in the mocap section above).
8. `animation_prepare_preview` returns the same kind of payload for any clip, so an MCP client can hand the preview to Studio without running scripts.
9. The Studio MCP has no save tool, and plain `Ctrl+S` did not mark these plugin-made edits as unsaved, so persist with `File -> Save As`. Every clip regenerates from `clips/` and `src/clips.js` regardless.

The clips in [src/clips.js](src/clips.js) are the source of truth. Playback only advances in Play mode; in Edit mode a loaded track stays at rest.

## Status

- Offline generation and tests: passing.
- Studio playback: verified at normal speed (Day 3): the clip plays, at 0.8 s the hand is up at about (2.1, 5.5), and the track ends with the hand back at rest (1.47, 2.33).
- Visual wave (Day 3, frozen-pose captures, isolated rig): neutral (t=0.05), wave extreme A (t=0.9) and B (t=1.2) from front and three-quarter, recovery (t=2.5). A and B are visibly different: the forearm leans outward at A and folds in near the head at B; the hand is visible in both front captures. Elbow folds naturally; the wrist accent stays small.
- Known cosmetic limit: the rig is a black silhouette, so the hand's exact orientation is hard to judge from stills; no video was captured.
- Generalized engine (Day 5): both clips are plain Motion IR data through one converter. Wave regression: still 8 keyframes, hand at (2.10, 5.51) at 0.9 s, rest at 2.6 s. Salute: hand at (0.65, 5.05, -0.37) — brow height, 0.77 from the head centre — held from 1.0–1.5 s, back at rest at 2.7 s. Both AnimSaves round-trips diff clean (8 and 6 keyframes, easing included).
- Positional animation (Day 7): Motion IR accepts `offset: { Root: [x, y, z] }` in studs, measured in playback to move the pelvis and everything hanging from it while `HumanoidRootPart` stays put. `R15Crouch` lowers the pelvis 0.59 studs with the feet planted (bottom y 0.001 at every sampled frame, 0.06 studs of forward slide), holds from 1.1–1.7 s and returns to neutral at 2.8 s. Export → dump → diff: 0 differences over 7 keyframes, offsets included.
- Full-body engine (Day 6): the R15 profile now maps all 15 animatable joints (arms, legs, torso, neck, root) after measuring each one in Studio; clips can also arrive as `clips/*.json`. Victory cheer measured on the rig: hands at (±1.51, 2.54, 0.25) relative to the root — 0.30 above the head, 3.02 apart — held 1.0–1.7 s; feet rise 0.06 studs during the knee bend and return exactly to (-3.04). Wave and salute re-measured unchanged through the new chain: wave hand (2.10, 2.32), salute hand (0.65, 1.86). Cheer AnimSaves round-trip: 0 differences over 6 keyframes.
- Eclipse Animator (Day 4): installed and loading, and it lists our `AnimSaves.RightHandWave` on its home screen. Opening it is gated behind Eclipse's access-key activation, so open/edit/round-trip are still unproven. The `AnimSaves` exchange itself is lossless: export -> dump -> `diffClips` gives 0 differences over 8 keyframes.
- MCP surface (Day 8): seven tools over stdio, tested by a real MCP client that spawns the server (initialize, tools/list, every tool, typed-argument rejection, unknown clip, invalid clip, a malformed clip file, overwrite refusal, path traversal, clean shutdown). `R15HeadNod` was created through those tools only - no source file and no manual keyframe was touched - and the Luau they returned ran in Play mode: the head top (0.6 studs above the head centre) moves 0.347 studs forward at each nod and reads exactly 0.000 at 0.0/0.7/1.4 s, with all other joints at rest.
- Live Freebuff access (Day 10): after the desktop app restarted it read `%USERPROFILE%\.agents\mcp.json`, the launch and tool approvals were granted, and Freebuff's own gateway now lists and calls all seven tools - `animation_list` returned the six clips and `animation_get R15HeadNod` returned revision `bfd8b7e180f9` with the patched second nod.
- Quality check in Studio (Day 10): a disposable copy with one deliberate defect (first nod's `Neck` set to +0.3 rad, so the head looks up instead of down) was created through MCP and measured in Play mode - head top `+0.347` studs backward with the head facing up (`facing.Y +0.296`), against `-0.615` forward and `facing.Y -0.523` for the correct second nod. One `animation_patch` of that single keyframe reversed the first nod to `-0.347`/`-0.296` while the second nod, the three neutral frames, the timing, and the hands and feet came through untouched.
- Targeted editing (Day 9): `animation_patch` changes one joint at one timestamp of an external clip behind a revision check, a full re-validation and an atomic write. The demonstration - "keep the first nod, make the second one stronger" - went through the MCP tools alone: `animation_get` (revision `ebe8a9ee3993`), one `animation_patch` of `Neck` at t=1.05 from -0.3 to -0.55 rad, `animation_get` again to confirm every other keyframe byte-identical, `animation_build`, `animation_prepare_preview`. Measured in Play mode: the first nod is unchanged (−0.347 studs head-top travel before and after), the second goes from −0.347 to **−0.615** (1.77x) while the duration stays 1.4 s and t=0.00/0.70/1.40 read exactly 0.000. Hands and feet did not move at any sample.
- Visual evaluation (Day 11): `R15VictoryCheer` was baselined from frozen-pose stills (front and three-quarter at t=0.45/1.35/2.4) as a symmetric V with both hands above the head and the head clear between the arms. A disposable copy with one patched keyframe (`RightElbow` `2.4` rad at t=1.0) folded the right forearm over the head in the same two cameras: asymmetric silhouette, head partly hidden, hand passing 0.15 studs from the head centre at t=0.9. One patch back to `0` restored the baseline frames exactly - and returned the file to the untouched copy's revision. Camera vectors, timestamps and the frozen-track traps (a finished track ignores `TimePosition`; two live tracks blend) are in [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md).
- Mocap walk (Day 12): `data/mocap/cmu-02_01` (CMU trial 02_01) converts in one command into `clips/R15WalkMocap.json` - 17 keys, 1.1167 s, `loop: true`, byte-reproducible, and validated by the same `validateClip` as every other clip. The mapping is faithful by measurement, not by claim: at the same source frame the retargeted left thigh reads 29.6° forward against the source's 30.0°, the knee flexes 9.3° against 9.0°, and the toe-off foot pitch is 82.4° against 84.8°. In Studio (Play mode, 21 samples) the stance foot travels 1.55 studs backward in 0.61 s at a near-constant 2.4-2.9 studs/s, the pelvis holds 2.392-2.432 studs, the loop seam reproduces the first keyframe to four decimals, and 3.18 wraps play at normal speed without a stall. Frozen stills of the shipped clip: contact from front, side and three-quarter, plus side views at push-off and mid-swing (the earlier 113-frame draft got eight stills across contact, mid-stance, the opposite contact and mid-swing; its retarget is the same mapping, its stride is not). Known limits, both measured: no world-space root motion (the game must move the character at ~2.6 studs/s), and the swing foot's lowest corner never clears 0.09 studs because the source's toe-off plantarflexion is copied faithfully onto R15's 1-stud foot. The Day 13 corrected variant removes the toe drag; its limits are below.
- Calibrated retargeting and motion retrieval (Day 14, Phase 6B): the pivot table is now measured at the rig's true animation rest (every `AnimationConstraint.Transform` cleared to identity), fixing a ~6° leg / ~50° arm error that came from reading an idle rig whose kinematic constraints kept the last track's transform. The walk is regenerated from the corrected calibration (pre-fix clips preserved in [backups/](backups/)); in Studio every sampled limb direction now matches the clip's intent to 3 decimals, and the recalibration dropped the clearance pass from six lifted swing keys to one. A sidecar motion catalog ([data/catalog.json](data/catalog.json)) and the `animation_search` MCP tool make the eleven clips discoverable by action, tags, constraints and license - tested through a real MCP client and Freebuff's live gateway. A second CMU trial (`02_02`) converts byte-reproducibly. 72 tests.
- Walk hardening (Day 13): CMU's terms corrected (commercial use allowed; the data itself, converted included, may not be resold) with the requested acknowledgement. `R15WalkMocap` is unchanged and still byte-reproducible; the same command now also writes `R15WalkMocapClear`, which lifts the swing ankle only where the source foot travels forward and the rigid 1-stud foot would cross the floor. Studio, 201 samples: the original's two toe-drag windows (min -0.049 and -0.059 studs) are gone; the remaining dip is the unchanged -0.032 heel contact at the stride boundary. World test with `Humanoid:Move`: 2.45 studs/s covers 8.41 studs in 3.43 s, stance feet drift at most 0.064 studs; at 2.6 the drift is up to 0.17. Loop seam 0.0003 studs; 3.5 s playback wraps three times. 63 tests. Known limits: no root motion, the stance foot still floats 0.03-0.09 studs, and the retarget's limb-pivot table is ~6° off the live Play rest (the clearance pass uses the live geometry).
- AI victory candidate in Studio (Day 17, Phase 6C.3): `R15VictoryAI_s10109Grounded` was transferred, rebuilt and played natively - 86 keyframes, 0.000-8.850 s, both hands 2.24 (left) and 2.48 (right) studs against a 1.89 head top, no yaw, no root drift, ends at rest. Captured front, side and three-quarter from the same cameras as the cheer at 0.0/1.0/2.6/3.4/4.5/5.6/6.2/7.5 s; every frame agreed with the joint readout. Grounding, 86 Studio samples: lowest foot corner -0.0042 studs, no sample below -0.005, foot drift <=0.165, pelvis travel 0.103 with no per-key bounce, but the shallower foot floats up to 0.031 studs. Comparison verdict: richer timing and joint use than `R15VictoryCheer`, worse readability, symmetry and hold - **the AI clip does not beat the authored one.** Transfer procedure and the full phase-by-phase notes are in [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md); 77 tests.
- Phase 1 is **complete**; Phase 2 is **partial** (blocked on Eclipse activation). Details in [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md).
