# AnimHarness roadmap

Status values: **done**, **partial**, **blocked**, **not started**.

## Phase 0: Repository foundation and integration investigation
- **Objective:** a minimal, honest base and verified integration facts.
- **Milestones:** README; `docs/INTEGRATIONS.md`; stack decision; test runner.
- **Dependencies:** none.
- **Acceptance:** `npm test` passes; integration findings separate verified from unverified facts.
- **Status:** **partial.** Docs and test runner are in place. Eclipse checks are still unverified (see INTEGRATIONS.md).

## Phase 1: Roblox Studio connection and first generated R15 animation
- **Objective:** a generated R15 right-hand wave plays in Studio.
- **Milestones:** (a) Studio MCP connected; (b) inspect an isolated R15 rig's joints; (c) generate `KeyframeSequence` from data; (d) play on rig and observe.
- **Acceptance:** rig joints listed from Studio; wave observed playing with the right arm moving and returning to neutral.
- **Status:** **complete** (Day 3).
  - (a) done: Studio MCP connected to a disposable test place (`AnimHarnessTest.rbxlx`).
  - (b) done: `AnimHarnessR15` is an R15 rig with `AnimationConstraint` joints (`RightShoulder`, `RightElbow`, `RightWrist`) on `RightUpperArm`, `RightLowerArm`, `RightHand`.
  - (c) done: the generator builds a native `KeyframeSequence` through `execute_luau`; `RegisterAnimationClip` returned a temporary ID.
  - (d) partial: the track plays on the Animator and returns to neutral. Hand path is measured in root space.
  - Sign fix (Day 2): the shoulder raise was `-1.9` and swung the hand across the body. Changed to `+1.9`; the hand now moves outward and up to about shoulder height.
  - Wave revision (Day 2): the elbow (`Z`) drives the wave, sweeping `0.6`–`1.6` rad around a `1.2` rad up pose; the wrist (`X`, `±0.3` rad) is a small palm accent.
  - Day 3 verification: frozen captures at neutral (0.05 s), A (0.9 s), B (1.2 s) and recovery (2.5 s), front and three-quarter, on the isolated rig (the stray blue avatar was a Play-mode player character; removed and blocked). A and B differ clearly in silhouette; the hand is visible in both front captures. Normal-speed playback verified: hand up at 0.8 s, `IsPlaying` false and hand back at rest at the end.
  - Remaining visual uncertainty (cosmetic): black silhouette makes hand orientation hard to judge from stills; no video captured. Recorded separately from the proven capabilities.

## Phase 2: Eclipse import, editing and round-trip compatibility
- **Objective:** clips open and edit in Eclipse Animator without losing data.
- **Milestones:** confirm Eclipse Animator is licensed and installed; open our `KeyframeSequence` in it; save and reread.
- **Dependencies:** Phase 1; licensed Eclipse Animator copy.
- **Acceptance:** round-trip keeps keyframe times and pose CFrames within tolerance.
- **Status:** **partial** (Day 4, see INTEGRATIONS.md).
  - Verified: Eclipse Animator **is** installed (Creator Store asset `86116556258301`) and loads in every Studio session; it exposes `EclipseAnimatorAPI/Session-<uuid>` (`APIVersion = 4`) in CoreGui. The Day 3 "not installed" conclusion came from checking only the legacy plugin folders.
  - Verified: Eclipse's home list shows our `AnimSaves.RightHandWave` for `AnimHarnessR15` (count 1), so it discovers AnimSaves clips without any Eclipse-specific export.
  - Verified: `AnimSaves` exchange is lossless. `node scripts/eclipseSync.js export` writes the clip, `dump` reads it back, `diffClips` reports 0 differences across 8 keyframes (float32 quantisation only).
  - Blocked: opening the clip needs an Eclipse access key. Activating the row shows `ECLIPSE / EARLY ACCESS - Enter your access key to continue`; nothing opens and the session API keeps returning `Open an animation in Eclipse first`. No programmatic open exists (no input synthesis in Edit mode).
  - Untested after activation: duration/keyframe/joint display, edit-then-save round-trip, and whether Eclipse's editor can drive an `AnimationConstraint` rig.
  - Smallest next step: activate Eclipse, open `AnimSaves.RightHandWave`, nudge one keyframe, save, then run `eclipseSync.js dump` and diff.

## Phase 3: Motion IR, rig profiles, transform handling and safe editing
- **Objective:** a small vendor-neutral clip representation with rig profiles.
- **Milestones:** rig profile for R15 (joint → child part); validation of angles/times; safe edits that keep rest pose.
- **Acceptance:** validation rejects bad joints, non-increasing times, non-finite angles; neutral start preserved.
- **Status:** **done for R15** (Days 5–6): Motion IR v1, one R15 profile, one converter; Phase 3B adds the full body and on-disk clips. Other rig types (R6, non-standard R15) are still unmapped.
  - `src/motion.js` holds the schema, the R15 joint→part map, the pose chain and `validateClip`. Unknown clip/keyframe/easing fields are rejected, so nothing is silently dropped.
  - `src/clips.js` holds the clips as data: `RightHandWave` (Day 1–4 fixture, numbers unchanged) and `RightHandSalute`. No per-motion generator exists.
  - `src/toLuau.js` emits a native `KeyframeSequence` for any validated clip, including per-keyframe easing (default `Cubic`/`InOut`).
  - `scripts/build.js` builds every clip; `scripts/studioLoad.js` and `scripts/eclipseSync.js` take a clip name.
  - Salute, measured in Studio (Play mode): shoulder Z lifts the arm out, shoulder X swings it forward, elbow Z folds the forearm. Chosen data `[-0.28, 0, 1.95]` / elbow `2.4` puts the hand at (0.65, 5.05, −0.37) against a head centre of (0, 4.87, 0) — brow height, at the head's right edge, slightly in front. Hold at 1.0–1.5 s, rest by 2.7 s.
  - Note: poses only apply in Play mode. In Edit mode a loaded track reports `IsPlaying` but never advances, so Edit-mode measurements are invalid.
  - Phase 3B (Day 6), full body: all 15 animatable R15 joints are mapped (`Root`, `Waist`, `Neck`, both arms with wrists, both legs with ankles) after rotating each joint +0.6 rad in Studio and recording the world-space effect. Signs are not mirrored: shoulder Z raises the right arm and lowers the left, while X swings either arm forward.
  - `src/library.js` loads `clips/*.json` next to the built-ins and validates them, so a new motion is a data file, not source code. `build`, `studioLoad` and `eclipseSync` all read that library.
  - `clips/R15VictoryCheer.json` is the proof: both arms into a V above the head, neck and waist lean back, a shallow knee bend with ankle compensation that keeps the feet planted (they rise 0.06 studs, no drift, no penetration). Measured on `AnimHarnessR15`: hands (±1.51, 2.54, 0.25) relative to the root, 0.30 above the head; feet back at −3.04 at the end; normal-speed playback ends at rest with no errors.
  - Phase 3C (Day 7), positional animation: a keyframe may carry `offset` (Root only, studs, joint rest frame, applied before rotation). Measured in Play mode: a Root offset of -0.585 moves the pelvis and everything below it down by 0.585 while `HumanoidRootPart` stays at (0, 3.193, 0); a translation on the HumanoidRootPart pose is ignored. `clips/R15Crouch.json` pairs hip +0.8 / knee -1.6 / ankle +0.8 with that offset, which keeps the ankle in place while the knee travels: feet hold a bottom of y 0.001 on every sampled frame with 0.06 studs of forward slide, pelvis drops 0.59 studs, hold 1.1–1.7 s, neutral by 2.8 s. AnimSaves export → dump → diff round-trips the offset (0 differences, 7 keyframes).
  - Still missing: world-space root motion, foot-locking IK, per-joint easing, additive layers, and other rig profiles. A deeper crouch than ~0.6 studs needs IK (or hip translation): nothing enforces planted feet, the relation only holds for the angles written here.
  - Test place (`out/AnimHarnessTest.rbxlx`): the live session has the rig reset to its neutral layout and `AnimSaves` holding `RightHandWave`, `RightHandSalute`, `R15VictoryCheer`, `R15Crouch` and (Day 8) `R15HeadNod`. The file on disk still holds the Day-4 state (rig + wave only): the MCP has no save tool and plain `Ctrl+S` did not mark plugin-made edits as unsaved, so persisting needs `File -> Save As` over the same path. Nothing is lost either way - `npm run build` plus `eclipseSync.js export <clip>` regenerates every clip from `clips/` and `src/clips.js`.

## Phase 4: Semantic animation MCP tools and deterministic operations
- **Objective:** thin MCP tools: inspect rig, create clip, preview clip.
- **Status:** **4A done (Day 8), 4B done (Day 9)**, 4C not started.
  - **4A, MCP surface:** `src/mcp.js` is a stdio server on `@modelcontextprotocol/server` (v2, TypeScript SDK, zod input schemas). Six tools: `animation_list`, `animation_get`, `animation_validate`, `animation_create`, `animation_build`, `animation_prepare_preview`. Each one delegates to the existing engine (`loadClips`, `validateClip`, `saveClip`, `buildClip`, `previewLuau`); nothing was rewritten or duplicated, and the animation engine itself is unchanged.
  - **Verified through a real client**, not by calling functions directly: `test/mcp.test.js` spawns the server with the official `@modelcontextprotocol/client` over stdio and covers initialize, `tools/list`, every tool, typed-argument rejection (`animation_get {}`, `time: "later"`), unknown clip, invalid clip with locations, a malformed `clips/*.json` reported as a tool error instead of a crash, write into `clips/`, overwrite refusal, path-traversal refusal (`../escape` rejected, nothing outside the directory), a patch that preserves every other keyframe/joint/offset/easing value, stale-revision refusal, rejected timestamps/joints/rotations, a patch that would break the neutral end leaving the file untouched, and a close that leaves the process exited 0. 13 protocol tests; 61 total, all passing.
  - **Freebuff registration, now live:** the desktop app loads `mcp.json` from `{cwd}/.agents`, `{cwd}/../.agents` and `%USERPROFILE%\.agents`; the AnimHarness entry lives in the home one, beside `Roblox_Studio`. It only appears after the **app** restarts (a new session and the panel's Refresh were both not enough on Day 9), then two approvals - launch, then tools - make it visible to the agent. Since that restart (Day 10) Freebuff's own gateway lists all seven tools and has called `animation_list`, `animation_get`, `animation_create`, `animation_patch`, `animation_build` and `animation_prepare_preview`; the Phase 4B/5A experiments below ran through that gateway, with only the Studio half going to the Roblox Studio MCP.
  - **Studio handoff, verified:** `animation_prepare_preview` returns Luau; that text was pasted unchanged into the Roblox Studio MCP `execute_luau` (Server, Play mode) and ran. The tool never claims playback by itself.
  - **End to end:** `R15HeadNod` (2 x 0.3 rad `Neck`, 5 keyframes, 1.4 s) was authored, validated, saved, built and previewed through the tools only - no source edit, no per-motion generator, no manual keyframe. Measured on the rig: the head top (0.6 studs above the head centre) is 0.347 studs forward at each nod and exactly 0.000 at 0.0/0.7/1.4 s; `Neck X +` tips the head **back**, so a nod is negative (this was the one correction, made through `animation_create` with `overwrite`). The four earlier clips were rebuilt unchanged: `R15Crouch` keeps its `Root` offsets, no other clip carries any.
  - **4B, targeted editing (Day 9):** `animation_patch` changes one joint's rotation in one keyframe of an external clip. Schema: `name`, `time` (matched within 1e-3), `joint`, `rotation` `[x, y, z]` radians, `revision`. It only touches `clips/<name>.json` - built-ins are refused with a message - re-validates the whole clip before writing, writes through a temp file plus rename, and refuses a `revision` that no longer matches the file (the hash comes from `animation_get`, which now reports `revision` and `source`). It returns the keyframe index, the exact time, the previous and new rotation, the new revision and the path; a patch that would leave the clip invalid writes nothing and returns every problem with its location.
  - **Edit demonstration, through MCP only:** "keep the first nod exactly as it is, make the second noticeably stronger, keep the duration and the neutral poses". `animation_get` showed two identical `Neck` keyframes (-0.3 rad at t=0.35 and 1.05) at revision `ebe8a9ee3993`; one patch set t=1.05 to -0.55 rad and returned revision `bfd8b7e180f9`; `animation_get` confirmed the first nod, every other keyframe, the offsets and the easing were byte-identical; `animation_build` and `animation_prepare_preview` followed. Measured in Studio (Play mode, head top 0.6 studs above the head centre, offsets from the root):

| time | before | after |
|---|---|---|
| 0.00 | 0.000 | 0.000 |
| 0.35 (first nod) | -0.347 | **-0.347** unchanged |
| 0.70 | 0.000 | 0.000 |
| 1.05 (second nod) | -0.347 | **-0.615** (1.77x) |
| 1.40 | 0.000 | 0.000 |

  - The head centre moves -0.170 -> -0.301 studs at t=1.05, hands and feet stay at (±1.47, -0.87) and (±0.50, -3.04) throughout, and both stills (first nod, second nod) show the same forward tilt with the second clearly deeper. Predicted from the geometry (`1.18 x sin(θ)`): -0.617 for 0.55 rad against -0.615 measured.
  - **4C, remaining:** semantic tools (inspect rig, critique a clip, comparative metrics), world-space root motion, foot-locking IK, other rig profiles, and an autonomous author-critique loop. The interfaces each would wrap already exist.

## Phase 5: Studio preview, capture, metrics and quality evaluation

### Phase 5A - defect detection and repair through MCP (Day 10)
- **Objective for this milestone:** see one deliberately broken motion, recognise it from Studio evidence, and repair it without touching a keyframe by hand.
- **Setup:** `clips/R15HeadNodDefect.json`, a disposable copy of `R15HeadNod` created with `animation_create`, with one valid but wrong pose: the first nod's `Neck` at t=0.35 set to `+0.3` rad instead of `-0.3`, so the character looks up. Everything else - the second nod, the three neutral frames, the 1.4 s duration - was left alone. `R15HeadNod` itself was never modified.
- **How the defect was seen:** `animation_prepare_preview` at t=0.35 and t=1.05, run through the Studio MCP in Play mode, plus one five-sample probe (t=0, 0.35, 0.7, 1.05, 1.4) reading the head's centroid, its top point and its facing vector, each sample settled with three 0.2 s waits. Deterministic readout, defective vs repaired:

| t | head Z | head top Z | facing Y | meaning |
|---|---|---|---|---|
| 0.00 | 0.000 | 0.000 | 0.000 | neutral (both) |
| 0.35 | +0.170 -> **-0.170** | +0.347 -> **-0.347** | +0.296 -> **-0.296** | looking **up** -> looking **down** |
| 0.70 | 0.000 | 0.000 | 0.000 | neutral (both) |
| 1.05 | -0.301 | -0.615 | -0.523 | correct nod, unchanged |
| 1.40 | 0.000 | 0.000 | 0.000 | neutral (both) |

  Hands and feet read `-0.87` and `-3.04` at every sample, so nothing else moved.
- **Repair:** one `animation_patch` of t=0.35 `Neck` from `+0.3` to `-0.3` (revision `b8e40d874efc` -> `d9749779a0f9`), then `animation_get` to confirm only that keyframe changed, `animation_build` and `animation_prepare_preview` again. The repaired first nod now matches the original clip's first nod exactly.
- **Evaluator, smallest useful form:** the preview payload already reported where the head is; it now also reports `headTop` and `facing`, which is what turns a position readout into a direction readout. No new tool, no scoring framework - the judgement is a sign check on two numbers, documented in [INTEGRATIONS.md](INTEGRATIONS.md).
- **It cannot** judge smoothness, arcs, timing feel, or any joint other than the one the payload reports; a clip that moves the right way but looks wrong is still undetected.
- `clips/R15HeadNodDefect.json` now holds the **repaired** pose (t=0.35 `Neck -0.3`); the defective `+0.3` in the table is one `animation_patch` away if the experiment needs repeating, and the clip is a fixture, not production data.

### Phase 5B - visual evaluation and repair from screenshots (Day 11)
- **Objective:** see a visibly wrong full-body pose in Studio screenshots, and repair it, without a keyframe touched by hand.
- **Baseline:** `R15VictoryCheer` (untouched, revision `2026ef7343e9`). Normal-speed playback sampled the hands at -0.94 studs at 0.45 s, **+2.54** through 1.0-1.7 s, +0.25 at 2.4 s and back to -0.87 at 3.2 s. Six stills, front and three-quarter at each of 0.45 / 1.35 / 2.4: arms down in anticipation, then a symmetric V with both hands above the head and the head clear between the arms, then a wide mid-lowering recovery. The victory gesture was readable in every frame.
- **Defect:** `clips/R15VictoryCheerVisualTest.json`, a copy made with `animation_create`; one `animation_patch` at t=1.0 took `RightElbow` from `[0,0,0]` to `[0,0,2.4]` (revision `2491159c6fb4` -> `02875e1e1dd2`). The clip stays valid; the right forearm folds over the head while the left arm keeps the V.
- **Seen in the stills:** at t=1.0 the right forearm is bent over the crown and hides part of the head, the silhouette is asymmetric and the elbow is hyper-flexed; the three-quarter view reads as a lump rather than a V. At t=1.35 - interpolating from the defect key toward the correct 1.7 s key - the arm is still folded inward in both cameras, so the defect persists through the whole hold and drifts instead of snapping back. The front and three-quarter frames at 0.45 and 2.4 are indistinguishable from the baseline, so the defect is confined to the hold.
- **Numeric support** (right hand, root-relative; distance to the head centre):

| t | defect | repaired / baseline |
|---|---|---|
| 0.90 | `0.12,1.65,0.17` - **0.15** from the head centre (inside the head) | `1.62,2.50,0.24` - 1.83 |
| 1.00 | `0.08,1.54,0.17` | `1.51,2.54,0.25` - 1.75 |
| 1.15 | `0.06,1.63,0.18` | `1.51,2.54,0.25` |
| 1.35 | `0.45,2.53,0.25` - still inside the silhouette | `1.51,2.54,0.25` |
| 1.70 | `1.51,2.54,0.25` | `1.51,2.54,0.25` |

  Left hand, both feet and the head read identically in every row of both columns; 0.45, 2.4 and 3.2 are byte-identical to the baseline, and a full-speed replay of the repaired clip reproduces the baseline hand curve.
- **Repair:** one `animation_patch` back to `[0,0,0]`. The revision returned to `2491159c6fb4`, the value the untouched copy had, so the file is identical to it again; `animation_build` and `animation_prepare_preview` were re-run and the clip played normally.
- **Evaluator, smallest useful form:** no new code and no new tool. The judgement is two captures from the same camera at the same timestamp, plus the payload's hand and head numbers as corroboration. Screenshots are delivered to the agent session only - they are not written to the repo - so the camera positions and timestamps are recorded in [INTEGRATIONS.md](INTEGRATIONS.md) instead.
- **It cannot** judge timing feel, weight, arcs, foot sliding, or whether a pose looks professional; on a black silhouette it also cannot show wrist orientation or contact between two dark parts.
- `clips/R15VictoryCheerVisualTest.json` is a fixture, not a library asset: it currently holds the repaired pose, i.e. the same motion as `R15VictoryCheer`. Re-inject the defect with one `animation_patch {time: 1, joint: "RightElbow", rotation: [0, 0, 2.4]}`.
### Phase 5 (original milestone)
- **Objective:** measure what the clip did in Studio (joint angle curves, duration, pose error).
- **Acceptance:** measured joint curves match keyframes within tolerance.
- **Status:** **partial (5A and 5B done).** Hand position sampled during playback (wall clock); see the Phase 5A and 5B sections above. Frozen-pose visual capture and the before/after screenshot comparison were verified on Day 11; capture *during* live playback still was not.

## Phase 6: licensed motion retrieval, walk pipeline

### Phase 6A - a walk cycle retargeted from CMU mocap (Day 12)
- **Objective:** a looping, playable R15 walk built from real capture data, with the mapping measured rather than assumed.
- **Source and terms:** CMU Graphics Lab Motion Capture Database, trial `02_01` (subject 02 walking; `02.asf` + `02_01.amc`, 120 Hz, 343 frames), stored in `data/mocap/cmu-02_01/`. Free for all uses, including commercially-sold products; the data itself may not be resold "even in converted form". Recorded with the requested acknowledgement in [data/mocap/README.md](../data/mocap/README.md).
- **Pipeline:** `src/mocap.js` (ASF/AMC reader + forward kinematics) -> `src/retarget.js` (cycle detection, the two mappings, clip generation) -> `src/motion.js` (`validateClip`, unchanged) -> `clips/R15WalkMocap.json`. One command: `node scripts/mocapToClip.js data/mocap/cmu-02_01`; it rewrites the clip byte-identically, so the clip is a build product. `scripts/walkReport.js <clip> [samples]` prints the Studio sweep; `scripts/studioStore.js <clip>` stores a sequence in the disposable place so later Studio calls stay short.
- **Two mappings, deliberately:** pelvis/torso/head take rotation deltas from the clip's reference frame (the rig keeps its rest pose); the twelve limb joints match absolute source bone directions (R15 rests in a wide A-pose). One mirror for the source's X-left/Z-forward axes; the only scale is the pelvis translation, 0.1345 studs per source unit from hip-to-ankle 14.28 units against the rig's measured 1.921.
- **The stride is measured:** start at the left thigh's most-backward frame, take the later frame whose *worst* signature limb matches (both legs, both upper arms; 4.9° for this trial). An earlier mean-based, one-leg detector accepted a stride that left the right knee 13° off and would have snapped it back in one keyframe - caught by the test, fixed. Residual closure is spread across the cycle and the last key is the first key's pose, so the loop is exact by construction. A capture trial's sideways drift (not sway) is removed before sampling, or the seam would swallow it in one step.
- **Verified in Studio (Play mode, `AnimHarnessR15`):** the stored sequence is the shipped clip (17 keys, 1.1167 s, `LeftHip X` 23.94° at the first key against the file's 23.9°); 21 samples show the stance foot travelling 1.55 studs backward over 0.61 s at 2.4-2.9 studs/s, the pelvis at 2.392-2.432 studs with up to 0.065 studs of lateral shift, and the loop seam reproducing t=0.0000 exactly at t=1.1167; three wraps played at normal speed with no stall, still playing at the end. Stills of the shipped clip (contact from three views, push-off and mid-swing from the side) read as a walk; the trailing foot is visibly toe-down at push-off. The earlier 113-frame draft got eight stills across contact, mid-stance, the opposite contact and mid-swing - the same mapping with a different stride.
- **Faithfulness, measured:** at the same source frame the retargeted left thigh is 29.6° forward against 30.0°, the knee flexes 9.3° against 9.0°, and the foot pitch at toe-off is 82.4° against 84.8°. Poses are generated at 16 segments per stride with `Linear` easing, because an ease on every key would pulse the speed 16 times a stride; the worst middle Euler angle is 65.5°, well clear of the ±90° decomposition hazard.
- **Limits, measured not guessed:** no world-space root motion and no foot locking (a game must move the character at ~2.6 studs/s); the swing foot's lowest corner stays within 0.09 studs of the floor and the push-off toe dips 0.05 below it, because the source's plantarflexion is copied faithfully onto R15's 1-stud foot. A foot-clearance pass (damping ankle pitch toward rest while the foot is off the ground) would fix it, at the cost of departing from the source.
- **Tests:** 8 new offline tests cover the parser, the FK convention (knees bending one way only, toes near the floor, head over pelvis), the chosen stride, the retarget's limb fidelity (<0.01°), and the generated clip's validity, closure, gimbal safety and knee range. 61 tests total.

### Phase 6A.1 - a playable walk: licensing, foot clearance, world movement (Day 13)
- **Objective:** harden the 6A walk without new infrastructure: correct the CMU terms, remove the floor defects, move the character with Roblox's own controller, and measure the slide.
- **Licensing:** the database page says the data is free for all uses and may be included in commercially-sold products; the FAQ adds that it may be copied, modified or redistributed. The one prohibition is reselling the motion data itself, converted form included. [data/mocap/README.md](../data/mocap/README.md) now carries the exact quotes, the requested NSF acknowledgement and a note that third-party conversions have their own unchecked terms. The "research-only" wording is gone.
- **Diagnosis, from measurement:** the shipped clip was sampled 201 times in Studio (Play mode, 0.04 s waits, all tracks stopped, default `Animate` disabled). R15's foot is one rigid 1.0089 x 0.312 x 1.0011-stud box with its ankle attachment 0.106 studs above the centre, so a foot pitched down by the leg puts a toe corner through the floor even where the ankle is near neutral. The right swing foot crossed the floor in two windows, 0.01-0.09 s (min -0.049) and 0.19-0.34 s (min -0.059); the -0.032 contact at 0.43-0.52 s is the heel, not the toe. A forward-kinematic foot model using the live rig's pivots reproduces Studio's measured corners within 0.01 studs at the keys, so the fix is solved offline rather than guessed.
- **Correction:** `clearSwingFeet` in [src/retarget.js](../src/retarget.js) adds the smallest toe-up ankle rotation that brings the foot box's lowest corner to 0.04 studs, per key, weighted by the source foot's forward speed (0 at a planted foot, 1 in full swing, smoothstep between). Only swing keys move; every stance key is byte-identical; the last key copies the first so the loop stays exact. No IK, no extra keys, no change to the original clip.
- **Before/after (foot lowest, studs):** right mid-swing key 4: -0.050 -> +0.043; key 1: -0.043 -> +0.043; key 3: -0.021 -> +0.040; key 5: +0.012 -> +0.047; left keys 9/12: +0.032/+0.026 -> +0.041/+0.042. Studio's 201-sample sweep: both swing penetration windows gone; the remaining dips are the unchanged heel contact (-0.032 at 0.49 s) and the left heel landing (-0.014 at 1.03-1.06 s).
- **World movement:** the corrected clip on `AnimHarnessR15`, `Humanoid:Move(0,0,-1)`, `WalkSpeed` 2.45, default `Animate` script disabled, one track at speed 1. Root: 8.41 studs in 3.43 s = 2.45 studs/s. Stance-foot world drift per stance: L +0.013/+0.064/-0.044, R -0.021/+0.009/-0.011 studs (max 0.064). At 2.6 studs/s the same test drifts up to 0.17 studs, so 2.45 is the measured match and no animation-speed change was needed.
- **Visual:** contact, opposite contact and mid-swing from front, side and three-quarter; alternating contacts, knees forward, push-off toe-down preserved, ankle flatter only in swing, pelvis/torso unchanged. Loop seam: t=1.1167 reproduces t=0 within 0.0003 studs; 3.5 s of normal-speed playback wraps three times with the track still playing.
- **Known limits:** the clip is still in place (no root motion or foot locking); the feet float 0.03-0.09 studs through parts of stance and the heel dips 0.032 at heel strike, because a flat box cannot roll heel-to-toe - fixing it needs per-frame vertical foot locking or a foot proxy. The retarget's limb-pivot table also differs from the live Play rest by the z offsets of the pose it was measured in (about 6° on thigh/shin), so the live legs are slightly more upright than the source; the clearance pass deliberately uses the live geometry. Both are recorded rather than hidden.
- **Tests:** 63 total (2 new: the foot model against Studio's numbers, and the corrected file's swing-only, toe-up, floor-clearing behaviour). `npm test` and `npm run build` pass; `R15WalkMocap.json` is still byte-identical to its generator's output.

### Phase 6B - calibrated retargeting and motion retrieval (Day 14)
- **Objective:** fix the rest-pose calibration at its root, regenerate and reverify the walk, then make the clip library discoverable through MCP.
- **Root cause of the mismatch:** `LEFT_PIVOTS` in [src/retarget.js](../src/retarget.js) was read off the rig in Play mode with tracks stopped - but this rig's `AnimationConstraint`s are kinematic and keep their last `Transform` after tracks stop, so the "rest" measurement was a posed frame. The segment lengths were right; the pose's z offsets tilted the legs ~6° and the arms ~50° (at t=0 the baseline's left upper arm pointed `(0.79, -0.61, -0.03)`, inward across the body). **Correction:** clear every `AnimationConstraint.Transform` to identity and re-read the attachment pivots (knee z -0.092 -> 0, ankle z 0.009 -> 0, elbow `(-1.889, 0.756)` -> `(-1.472, 0.073)`, and so on); hip-to-ankle 1.921 -> 1.930, pelvis scale 0.1345 -> 0.1352. No `RigAttachment.CFrame` touched, no generic calibrator built - one measured table, re-measurable per rig.
- **Regenerated, not overwritten:** pre-fix clips preserved in [backups/](../backups/); `node scripts/mocapToClip.js data/mocap/cmu-02_01` rewrites both walk clips byte-identically.
- **Before/after in Studio (Play mode):** every sampled limb direction now matches the clip's retarget intent to 3 decimals (t=0 live thigh `(0.170, -0.854, -0.492)`), against pre-fix live-vs-intent errors of 5.74° (thigh/shin), 51.52° (upper arm) and 45.81° (forearm). Foot lows match the offline foot model within 0.001 studs. `R15WalkMocapClear`: no under-floor sample except -0.002 studs at heel strike, loop seam exact (t=1.117 reproduces t=0 in every measured value), two wraps played in 2.5 s with no root drift, stance-foot speed 2.4-2.6 studs/s. The recalibration changed the leg angles enough that the clearance pass now lifts one swing key instead of six.
- **Motion catalog:** [data/catalog.json](../data/catalog.json), a sidecar keyed by clip name: `action`, `tags`, `source`, `license`, `limitations`, optional `travelSpeedStudsPerSec`; rig, duration and `loop` are read from the clip itself so they cannot go stale. Motion IR is untouched - the clips stay the source of truth for transforms.
- **`animation_search` (MCP):** natural-language `query` plus optional `rig`/`loop`/`action`/`tags` filters; deterministic keyword scoring (name 3, action 3, tags 2, rig 2, limitations+source 1, whole-phrase bonus, prefix match at >=4 chars, ties on clip name); returns id, score, a one-line explanation, metadata, provenance, license and limitations. Unknown queries return zero matches; a broken catalog fails loudly. No embeddings, no external calls.
- **Retrieval demo:** "a looping R15 walk" ranks the walk clips and distinguishes the CMU original from its corrected derivative (and the 02_02 pair) with their limitations attached; "a humanoid victory celebration" -> `R15VictoryCheer`; "an NPC greeting gesture" -> `RightHandWave`/`RightHandSalute`; "a character crouching" -> `R15Crouch`. All four ran through a fresh standard MCP client (the live gateway re-approves mid-turn), and the search ran again through Freebuff's live AnimHarness connection.
- **Second recording:** CMU trial `02_02` (same subject and skeleton, 298 frames, 1.0083 s stride, closure 5.8°) converts with the same command and regenerates byte-identically - `R15WalkMocap0202` + `R15WalkMocap0202Clear`, catalogued with their limitations. Not Studio-verified; its stance heel dips 0.10 studs at the stride boundary, which the swing-only clearance pass deliberately leaves alone.
- **Tests:** 72 total (new: a calibration regression pin, catalog/search unit tests, protocol tests for the new tool covering matches, filters, unknown queries, provenance and malformed requests). `npm test` and `npm run build` pass (11 clips).
- **Known limits after 6B:** no root motion or foot locking; stance hover 0.07-0.14 studs; one 0.015-stud near-floor swing key; rigid foot box; the 02_02 variants are unverified in Studio. Before AI motion generation: a root-motion/controller contract, per-frame foot contact handling (IK or a foot proxy), rig profiles beyond this one R15, and quality metrics beyond sign checks.

### Phase 6C - first pretrained AI motion, retargeted to R15 (Day 15)
- **Objective:** generate one new motion with a real pretrained model, convert it to Motion IR, play it natively in Studio and compare it against `R15VictoryCheer`. No training and no homemade generator.
- **Model:** MoMask text-to-motion ([EricGuo5513/momask-codes](https://github.com/EricGuo5513/momask-codes), code MIT), pretrained HumanML3D `t2m` checkpoints, run on CPU. Real inference ran: `gen_t2m.py`, seed 10107, prompt "A person raises both arms in a triumphant victory celebration, holds the pose confidently, then lowers their arms and returns to a relaxed standing position.", 80 frames (4.0 s at 20 fps), exit 0. The GPU (GTX 1650, 4 GB) was not used. Provenance, settings and licence: [data/ai/README.md](../data/ai/README.md) and [data/ai/R15VictoryAI.gen.log](../data/ai/R15VictoryAI.gen.log).
- **Conversion:** `scripts/t2mToClip.js` -> `src/t2m.js` (`t2mToClip`, `groundFeet`). Two clips: `R15VictoryAI` (raw) and `R15VictoryAIGrounded` (pelvis lifted only at keys where a foot would sink). Both are catalogued as research-only.
- **Studio, measured on `AnimHarnessR15`:** raw feet dipped to -0.265 studs; grounded worst corner -0.007. The clip settles to rest at 4.45 s, its last key. Hand height is now measured for the rest and peak poses (Phase 6C.1 below).
- **Visual comparison: inconclusive.** Screen captures disagreed with the rig readouts (the cheer capture showed arms down while the rig put the hands 2.54 studs up), so no judgement about readability or naturalness is claimed.
- **Not done:** a full survey of Kimodo, ARDY and HY-Motion (only MoMask was set up and run); repairs beyond grounding; and the MoMask checkpoint terms are unverified.
- **Licence:** research use only. AMASS is non-commercial scientific research (checked); MoMask checkpoint terms are unverified. Do not ship the AI clips in a commercial game.

### Phase 6C.1 - visual validation of the AI clip (partial)

- **Timing explained:** 80 frames at 20 fps become 42 keys ending at 4.45 s. Every second frame is kept, the last frame lands at 3.95 s, and a 0.5 s settle key returns to rest. Nothing is resampled or stretched; a regression test in `test/t2m.test.js` locks this.
- **Visual:** rest and peak poses captured from fixed cameras for both clips. Measured arms-down (-0.87 studs) and arms-up (+2.54) agree with the screenshots. The AI peak is asymmetric and leans; its rest pose holds the arms out. The screenshots are session-only, not saved in the repo.
- **Grounding:** the raw feet sit 0.21-0.25 studs below the floor throughout, so the correction is a near-constant lift. It fixes contact without adding bobbing, but not the pose.
- **Not done:** intermediate-phase captures (anticipation, raise, hold, lowering, recovery), the written root cause of the earlier screenshot mismatch, and a quality verdict.

### Phase 6C.2 - diagnose the AI motion at the source (Day 16)

- **Question:** did the converter or MoMask cause the asymmetric celebration? **Answer: MoMask.** The saved seed-10107 source already raises only the right arm at t=0.80 s (right wrist 0.33 units above the head, left 0.27 below). The converter keeps that side and direction at the same timestamps (Studio: right 2.61, left 0.43 studs). No converter defect was found, so no code changed and no regression test was added. Per-joint FK comparison was not measured numerically.
- **Candidates** (same prompt, saved `.npy`, no re-inference): seed 10109 selected. Both wrists are above the head together from 3.2 to 5.8 s, peaking 0.21 (left) and 0.28 (right) units at 4.5 s, with 5 degrees of yaw and 3 cm of travel. Seed 10110 rejected: about 123 degrees of whole-body yaw and a 1.1 m walk. Clip checks for 10109: worst end-pose joint 29.5 degrees, worst gimbal 25 degrees, grounded lowest foot corner 0.000 studs.
- **Not done:** Studio playback and capture of `R15VictoryAI_s10109Grounded`. Its store payload was too large to round-trip, so the new candidate has no Studio verdict yet. Phase 6C.1's visual verdict on the original sample stands.
- **Tests:** `npm test` 75/75 passing, exit 0; `npm run build` exit 0.
- **Licence:** unchanged. Research use only; the AMASS terms and the MoMask checkpoint terms still apply. See [data/ai/README.md](../data/ai/README.md).
- **Recommendation:** keep MoMask as the generator for now (its one-arm source is a model issue, not a converter one). Verify the 10109 grounded clip in Studio before any judgement about whether it beats `R15VictoryCheer`. If the model keeps producing one-armed celebrations, test a stronger text-to-motion generator in a later phase.

### Phase 6C.3 - seed 10109 in Studio, and the verdict (Day 17)

- **Blocker cleared:** the 12,384-char packed transfer in `scripts/studioTransfer.js` (3 chunks + assemble) put the exact clip in Studio and read back identical to the manifest from `clips/R15VictoryAI_s10109Grounded.json`: 86 keyframes, 1290 poses, 0.000-8.850 s, sumR 3.1059, sumR2 360.8341, sumO 21.4199, min -1.4610, max 1.8375, and all 45 joint angles at the 4.5 s key. Same result on a second, independent transfer. `test/studioTransfer.test.js` locks the codec; the procedure is written up in [docs/INTEGRATIONS.md](INTEGRATIONS.md).
- **Native playback:** normal-speed `track:Play()` reached 8.85 s, both hands -0.87 to 2.48 studs, no yaw, no root drift, ends at rest. Nothing about the clip is special-cased; it plays through the Animator like the authored clips.
- **Visual verdict, by phase:** start 0.0 s (arms already out), one-armed lead at 1.0 s (right 2.40/X, left -1.77), wide V at 2.6 s, peak 3.4-4.5 s with both hands above the head but elbows bent ~90 degrees, hold 5.6 s sagging 0.5-0.6 studs, lowering 6.2 s, recovery 7.5-8.85 s with the hands still 1.2 studs off the body.
- **Against `R15VictoryCheer`:** 10109 wins timing and joint articulation (8.85 s raise-hold-lower against 3.2 s, elbows and torso engaged), and loses readability, symmetry and hold (the cheer's straight symmetric arms-up is unmistakable). Recovery and foot planting are equal. **Seed 10109 is not better than the authored cheer.**
- **Grounding:** raw lowest corner -0.240 studs at 85/85 posed keys; grounded 0.000 at every key, Studio min -0.0042 over 86 samples, foot drift <=0.165 studs, pelvis 0.103 studs of travel with key-to-key steps <=0.009 (no bounce). The shallower foot floats up to 0.031 studs, so 0.000 is contact for one foot, not both.
- **Tests:** 77 total (new: `test/studioTransfer.test.js`), all passing, exit 0; `npm run build` exit 0.
- **Licence:** unchanged. The AI clips stay research-only; nothing was pushed.

## Phase 6-9
- **Status:** **6A done (Day 12), 6A.1 done (Day 13), 6B (calibration + retrieval) done (Day 14), 6C (first pretrained AI motion) first milestone done (Day 15), 6C.1 (visual validation) done for the original sample, 6C.2 (source diagnosis) done, 6C.3 (seed 10109 in Studio and the cheer comparison) done**; further motions (run, turn, jump, stairs) and the rest are **not started.** See the phase objectives in the original plan (licensed motion retrieval, autonomous critique, scene-aware interactions, production hardening).

## Day 2 result (actual)
- Studio MCP: connected (Studio launched by me, test place `AnimHarnessTest.rbxlx`).
- Rig inspected: `AnimHarnessR15`, R15, `AnimationConstraint` joints.
- Clip: generated and registered; temporary ID `c08fcb6440258dfb9bbb11fe5e45c7ae` (latest run).
- Playback: plays for 2.6 s, returns to neutral, `IsPlaying` false at end.
- Bug fixed: shoulder raise sign (`-1.9` → `+1.9`). Test updated.
- Tests: 6 of 6 pass after the fix.
- Visual verification: **incomplete.** The only `screen_capture` frame was taken after the clip ended and shows the rigs at rest.
- Next: capture a frame during playback (looped clip, or a timed capture) to confirm the raised pose and wave.
