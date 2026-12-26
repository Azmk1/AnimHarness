# Integration findings

Status key: **verified** = checked in this environment or source; **reported** = from docs/README, not run here; **unknown / blocked** = not confirmed.

## Environment

| Item | Status | Detail |
|---|---|---|
| Node.js | verified | v24.21.0. |
| npm | verified | Bundled with Node. |
| Roblox Studio | verified | Installed; launched by the agent for Day 2 testing. |
| Studio MCP (`Roblox_Studio`) | verified | Connected after Studio launched. `execute_luau` and `screen_capture` used. |
| Test place | verified | `AnimHarnessTest.rbxlx` (disposable). The production +1 Arrow place was not touched. |
| Eclipse Animator | verified installed, **not activated** | Installed from Creator Store asset `86116556258301` (`%LOCALAPPDATA%\Roblox\2212575585\InstalledPlugins\86116556258301\*`); loads every Studio session and logs `Eclipse Animator successfully loaded!`. Opening an animation hits its access-key gate (Day 4). The Day 3 "not installed" note was wrong: it checked only the two legacy plugin folders. |
| AnimSaves round-trip | verified | `RightHandWave` saved under `AnimHarnessR15.AnimSaves` (Folder) and read back with all times/angles intact (Day 3). |
| Freebuff MCP config | verified | `%USERPROFILE%\.agents\mcp.json` holds the `Roblox_Studio` and `AnimHarness` entries; the loader's search paths and entry shape were read out of the installed app (Day 8). |

## Roblox built-in Studio MCP

- Verified: `execute_luau` runs in Studio's server context. `RegisterAnimationClip` returns a temporary ID. The Animator loads and plays the `KeyframeSequence`-based clip.
- Verified: `screen_capture` returns an image, but it captures the current view. A frame taken after playback ends shows the rig at rest, so it cannot confirm a raised pose.
- Verified: `AnimHarnessR15` is R15. Each joint is a **pair** of same-named instances on the child part: a `Motor6D` (Part0→Part1, unused) and an `AnimationConstraint` whose `Attachment0`/`Attachment1` are `RigAttachment`s. The Animator drives the `AnimationConstraint.Transform`; the `Motor6D.Transform` stays identity. All 15 joints are present: `Root` (LowerTorso), `Waist` (UpperTorso), `Neck` (Head), `Left/RightShoulder`, `Left/RightElbow`, `Left/RightWrist`, `Left/RightHip`, `Left/RightKnee`, `Left/RightAnkle`.
- Caveat: the Play-mode character can fall out of the world. A floor is needed for stable Play sessions. A spawned avatar stands on top of the rig and blocks captures: delete non-rig models in Workspace before `screen_capture`.
- Caveat: `AnimationConstraint.Transform` is edit-time state and is not reset when Play stops, so a rig can be left visibly bent. Poses only apply in Play mode; the Play-mode pose with identity transforms is the real rest pose, and Edit-mode part CFrames can disagree with it.

## Animation APIs

- `KeyframeSequence`, `Keyframe`, `Pose` (nested through `AddSubPose`): verified working in Studio.
- `Pose.CFrame` is relative to the parent pose, so the generator emits joint angles, not world transforms.
- `AnimationClipProvider:RegisterAnimationClip(clip)`: verified; returns a temporary ID for local testing.
- Shoulder raise: `+1.9` rad on Z lifts the arm outward (measured). `-1.9` swung it across the body and was wrong.
- Elbow: Z-axis bend (`0.6`–`1.6` rad, `1.2` up) is what moves the hand; measured by freezing the clip. The earlier X-axis bend pointed the forearm forward.
- Wrist: X-axis swing mostly turns the palm; at ±0.6 rad the hand moved only about 0.14 studs. Kept at ±0.3 rad.
- Shoulder axes (Day 5, measured by freezing a hold pose): Z lifts the arm out to the side, X swings the hand forward/back (X −0.30 moved it 0.32 studs in −Z for 0.07 in Y), and Y mostly twists — it barely moved the hand inward. Elbow Z above 1.9 keeps folding the forearm across, reaching the head's right edge at 2.4.
- Measurement caveat: animation poses only apply in Play mode. In Edit mode `track:Play()` reports playing but never advances and joints stay at rest; sampling too soon after a time jump also reads a blended pose, so wait ~0.6 s per sample.

## R15 axes (Day 6, measured)

Each joint was rotated `+0.6` rad on one axis at a time, frozen in Play mode, and the driven part's world position and rotation delta recorded. Character forward is `-Z`, its right is `+X`.

| Joint | X + | Y + | Z + |
|---|---|---|---|
| Shoulder | arm swings forward | arm sweeps horizontally | right arm raises out/up; left arm lowers |
| Elbow | forearm swings forward | twist only | folds in the arm's plane |
| Wrist | hand flexes forward | twist only | hand tips toward +X |
| Hip | leg swings forward | twist only | leg swings toward +X (inward for the left leg) |
| Knee | shin swings forward (bends with X −) | twist only | shin swings toward +X |
| Ankle | toes up | twist only | foot rolls toward +X |
| Waist / Neck / Root | leans (or looks) back | turns left/right | tilts toward +X (character's left) |

- Only the shoulders are mirrored: the same Z sign raises the right arm and lowers the left. X is the same on both sides, because it turns the limb in the world's YZ plane.
- These directions hold at rest; a bent parent carries the child's axes with it, so composed poses (e.g. elbow fold on a raised arm) are measured as composed poses, not derived.
- R15 rig geometry on this test place is not the default: joint spacing is shorter than the part sizes (shoulder→elbow 0.77 studs, elbow→wrist 0.81), so an arm cannot reach far above a head whose centre is 1.67 above the root. Angles tuned here need re-measuring on a different rig.

## Root translation and joint types (Day 7, measured)

- In **Play mode the rig has no `Motor6D`**: 15 `AnimationConstraint` and 0 `Motor6D`. Studio removes the Motor6D copies when the Animator takes the rig over; the saved Edit-mode place still contains both. Every animation verified here has therefore played on an AnimationConstraint-only rig — including Day 6's clips and the Day 7 crouch.
- `Pose.CFrame` **translation is applied**: a Root pose with offset `(0, -0.5, 0)` writes `Root.AnimationConstraint.Transform = (0, -0.5, 0)` and moves LowerTorso, the torso, the head and both feet down by `0.5` studs. `HumanoidRootPart` stays at `(0, 3.193, 0)` in x, y and z, so there is no character-controller movement.
- A translation on the **HumanoidRootPart pose is ignored**: with `HumanoidRootPart = CFrame.new(0, -0.5, 0)` the rig stays at rest and every joint Transform stays identity. That pose is the hierarchy anchor, not an animatable joint, so it cannot be used for world motion.
- Leg geometry: with hip `θ`, knee `-2θ`, ankle `+θ`, the ankle stays directly below the hip and rises by `(thigh + shin)(1 - cos θ)` — `0.585` studs at `θ = 0.8` for this rig's measured `0.92 + 1.01`. Subtracting that from the Root offset keeps the foot on the floor; the unequal thigh/shin lengths leave `0.06` studs of forward drift.
- Rotation and translation compose as `CFrame.new(offset) * CFrame.Angles(...)`. Clips without offsets emit exactly the same Luau as before, and the Day 6 wave/cheer measurements reproduce exactly after the change (wave hand `(2.10, 2.32, -0.04)`, cheer hands `(±1.51, 2.54, 0.25)`).

## Saving the test place

- The Studio MCP exposes no save tool (`save_place` is not in the approved tool set, `plugin` is nil in `execute_luau`, and `StudioService` has no save member). Saving is therefore manual: everything else (clips, AnimSaves, rig reset) is done through `execute_luau`.
- Observed (Day 6): three `Ctrl+S` presses in the focused `AnimHarnessTest` window left `out/AnimHarnessTest.rbxlx` at its earlier timestamp and content, while the live datamodel kept every change across an MCP reconnect. So datamodel edits made through `execute_luau` do not appear to mark the place as modified, and a plain Save is a no-op. Use `File -> Save As` over the same path to persist a place built this way.
- Consequence: the place on disk can lag the live session. It does not matter for correctness - every clip is rebuilt by `npm run build` and written back with `eclipseSync.js export`, so a stale place loses no animation data.

## Eclipse Animator itself (Day 4, verified in Studio)

- Where it lives: the editor and its API are plain instances in `CoreGui`, readable from `execute_luau`: `Eclipse Editor [Animator] <session>`, `Eclipse Helpers [Animator] <session>`, `EclipseCameraGrid-<uuid>`, `EclipseNotifications`, and `EclipseAnimatorAPI`. Studio's plugin widgets are separately listed in `game.PluginGuiService`.
- Programmatic surface: `EclipseAnimatorAPI` holds one `BindableFunction` named `Session-<uuid>` (attribute `APIVersion = 4`). Protocol is `Session:Invoke(requestTable)` returning `{ok=..., error=...}`.
- Gate, verified: every request, including `{}`, `status`, `help`, `schema`, `capabilities` and `action|command|type|verb|op = "open"`, returns `{ok=false, error="Open an animation in Eclipse first"}`. So the API has no open/create command and is usable only once its editor already has an animation open.
- Discovery, verified: with `AnimHarnessR15` selected in Explorer, Eclipse's Animations list contains a `RightHandWave` row (count 1) built from `rig.AnimSaves.RightHandWave`. Eclipse reads the `Folder`-named-`AnimSaves`-under-the-rig convention, not the newer `ObjectValue` -> `ServerStorage.RBX_ANIMSAVES` form.
- Opening, **blocked**: clicking the row surfaces Eclipse's licensing gate (`ECLIPSE / EARLY ACCESS` - `Enter your access key to continue` / `ACTIVATE`, observed on screen; those panels are present but hidden in its UI tree). No animation opens and the session API keeps returning the gate error, so our clip was never validated or rejected — Eclipse stops at activation.
- No programmatic open exists: `VirtualInputManager` needs a RobloxScript capability we do not have, `VirtualUser`'s click helper is gone, and `user_mouse_input` only accepts the `Client` datamodel, so it cannot click Studio chrome in Edit mode. Opening therefore needs one human click, and editing needs the plugin licensed.
- Re-checked (Day 19, still blocked): the plugin loads, `CoreGui.EclipseAnimatorAPI.Session-<uuid>` accepts `Invoke`, and the home screen shows `ECLIPSE / EARLY ACCESS - Enter your access key to continue` with an `ACTIVATE` button. `GetVersion`, `IsLicensed`, `GetStatus`, `GetSessionInfo` and `ListAnimations` all return `{ok=false, error="Open an animation in Eclipse first"}`. There is still no request that opens or creates an animation, so the automation surface is unreachable without a licence key and a manual open. No licensing or activation check was bypassed.

## Eclipse-Animator-MCP (Day 3 source review)

- The repo (github.com/VuxSussy/Eclipse-Animator-MCP, MIT, copyright 2026 VuxSussy) is a bridge, **not** Eclipse Animator itself: a Node.js MCP server (`server.js`), a Studio plugin (`plugin/EclipseAnimatorMCP.server.luau`), and a Python video pose helper.
- Verified from source: the plugin persists **standard Roblox instances** — `KeyframeSequence` → `Keyframe` → `Pose` — under a `Folder` named `AnimSaves` directly parented to the rig. JSON is only the bridge's exchange format. `get_sequence` requires the named child to be a `KeyframeSequence`.
- Claimed but not demonstrated by that repo: that Eclipse Animator lists and opens these `AnimSaves` animations. Eclipse's own source is not in the repo.
- Caveat found in source: the plugin assumes `rig.AnimSaves` is a direct `Folder`; it does not follow Roblox's newer `AnimSaves` `ObjectValue` pointing at `ServerStorage.RBX_ANIMSAVES`. Our test place had no `AnimSaves` at all, so the Folder convention applied.
- No public Eclipse add-on API is documented in the repo; its HTTP bridge and tool list are that project's API only.
- Our own round-trip (Day 3): built `RightHandWave` saved into `AnimSaves`, read back via `GetDescendants`/`ToEulerAnglesXYZ` — 8 keyframe times (0/0.5/0.9/1.2/1.5/1.8/2.1/2.6) and angles (shoulder Z 1.9, elbow Z 1.2/0.6/1.6, wrist X ±0.3) all exact. So AnimHarness can write data in the shape the community tooling uses.
- Not verified (blocked): Eclipse opening the clip and Eclipse edits being read back — Eclipse needs activation first (Day 4).

## Ponytail

- Reported: MIT-licensed guidance set, used as guidance only.

## Freebuff MCP integration (Day 8, verified in source and at runtime)

- **How Freebuff registers local stdio servers (verified in the installed app):** the desktop app loads `mcp.json` from `{cwd}/.agents`, `{cwd}/../.agents` and `%USERPROFILE%\.agents`, merging them in that order. Each file is `{"mcpServers": {"<Name>": {...}}}` with the Claude Code / Cursor entry shape: `command`, `args`, optional `env` (a value starting with `$` is resolved from the process environment; a missing variable makes the loader skip that file silently). Servers are read when a session starts, so a server registered mid-session is not visible in it.
- The AnimHarness entry lives in `%USERPROFILE%\.agents\mcp.json`, next to the existing `Roblox_Studio` entry:

```json
{
  "mcpServers": {
    "AnimHarness": {
      "command": "C:\\Program Files\\nodejs\\node.exe",
      "args": ["C:\\Users\\<you>\\Documents\\GitHub\\AnimHarness\\src\\mcp.js"]
    }
  }
}
```

- Absolute paths on purpose: the server must start the same from any working directory (it derives its own root from `import.meta.url`, so `clips/` and `out/` are always the repository's). Nothing else is needed - no shell wrapper, no environment variable, no install step beyond `npm install`.
- Register `node src/mcp.js` (or the absolute `node.exe` + script path above), not `npm run mcp`: npm prints its own banner to stdout, which would corrupt the protocol channel. `npm run mcp` is for humans in a terminal. `echo "" | node src/mcp.js` writes 0 bytes to stdout and exits 0, so the channel is clean and stdin EOF shuts it down.
- **Verified:** a client that reads that file, spawns exactly that command line and speaks MCP gets `initialize` -> `protocolVersion 2025-06-18`, `serverInfo.name = animharness`, then `tools/list` returning the eight tools (the seven plus `animation_search`); the process exits 0 when stdin closes. `test/mcp.test.js` makes the same round trip through the official SDK client for every tool.
- **Discovery, verified end to end (Day 10):** after the desktop app was restarted it read `mcp.json` at launch, offered the new server for approval, and once the launch and its tools were approved Freebuff's own gateway exposed `AnimHarness` next to `Roblox_Studio` and `motion-tools-main`. The tools were then called from this session, not from a script: `animation_list` returned the six clips, `animation_get R15HeadNod` returned revision `bfd8b7e180f9` with `Neck [-0.55, 0, 0]` at t=1.05, and `animation_create`, `animation_patch`, `animation_build` and `animation_prepare_preview` all ran through the gateway for the Phase 5A experiment.
- **What it took, and what failed first (Day 9):** a new session and the panel's **Refresh** were both not enough - the app's server list stayed empty of AnimHarness (checked in its HTTP cache) while the process that started at 13:24 kept running. Only an app restart re-read the file. The same applies to server **code** changes: the gateway keeps one MCP client per config, so an edited tool is not served until the app (or its server) restarts.
- Measured facts about the mechanism:
  - The app's local API listens on `127.0.0.1:50920` and answers `{"error":"unauthorized"}` to `/api/mcp/servers` without the app's own credentials, so a reload cannot be triggered from a shell (and should not be - it is the app's session).
  - The app ships an MCP panel with an **Add server** button and a **Refresh** button; Refresh calls `POST /api/mcp/reload`, the app's own reload entry point. Servers move through explicit approval states (`awaiting_launch_approval` -> `awaiting_tools_approval` -> connected), and the gateway only exposes a server whose launch hash and tool manifest the user has approved. Those approvals are the user's, not something to forge - the panel shows the exact command and arguments before approval. Day 9 showed Refresh alone is not enough, so treat a restart as the required step.
  - Smaller MCP configs in the same file (`motion-tools-main`, with `MOTION_PROJECT_ROOT`) are approved and connected the same way, so the shape is right.
- **Approval is the user's:** the panel shows the launch line (`node.exe`, absolute `src/mcp.js`) and the tool manifests before they go live; a pending server is not callable, and nothing here bypasses that.

## Studio handoff through MCP

- `animation_prepare_preview` returns text only; it makes no Studio call and says so in its `note` field.
- The returned Luau was pasted unchanged into the Roblox Studio MCP `execute_luau` (datamodel `Server`, Play mode) and ran. That is the whole handoff: one tool prepares, the other executes, and only the Studio side can report playback.
- `R15HeadNod` measured this way: head top (0.6 studs above the head centre) `-0.347` studs at t=0.35 and t=1.05, exactly `0.000` at t=0.00/0.70/1.40, and unchanged at t=1.60 (past the end). Hands and feet stayed at rest throughout, so a nod moves the head only.
- `Neck X` sign, measured with two frozen poses: `+0.34` moves the head top `+0.392` studs (back, i.e. looking up), `-0.34` moves it `-0.392` (down). A nod uses the negative value - worth remembering, because the joint table's "leans/looks back" is easy to read backwards.
- A held pose needs its `Animation` instance parented somewhere (the rig); an animation track loaded from a local instance is collected when the script that made it ends, which is why a follow-up script found no track to freeze.
- `screen_capture` timed out for both a direct call and the screen-capture subagent on this run (Studio was not the foreground window), so the nod has numeric evidence only - no picture. Earlier days' captures worked from the same rig.

## CMU mocap and the ASF/AMC format (Day 12, verified from source)

- **Source and terms (reported, read on the database's own page):** [mocap.cs.cmu.edu](http://mocap.cs.cmu.edu/) - "free for use in research projects", but the data "may not resell ... directly, even in converted form", and CMU asks for acknowledgement. Trial `02_01` (subject 02 walking, `02.asf` + `02_01.amc`, 120 Hz, 343 frames) is stored in [data/mocap/cmu-02_01](../data/mocap/cmu-02_01/). The converted clip inherits those terms.
- **The ASF format (read from the CMU skeleton spec, and confirmed by forward kinematics):** bones are listed parent-first with `direction`, `length` and `axis`. `direction` is **global**/root-relative, not parent-relative; `axis` is the rotation from that global frame to the bone's own local frame, and the AMC's per-bone Euler values rotate in that local frame. Getting this backwards still parses but produces knees that bend forwards - the reader in `src/mocap.js` follows it, and the test asserts the resulting skeleton stands up: knee flexion 8.6-73.5° one way only, toe tips within ±3 units of the capture origin's floor, head always above the pelvis.
- **The AMC's `root` carries position channels** (`root 0 0 0 0 0 0` then `1 2 3` per frame); the translation is what the retarget scales. Every other bone contributes rotation only.
- **Capture rate is 120 Hz** in these files, so the frame index *is* the timebase: the detected 134-frame stride becomes 1.1167 s with no resampling.

## The R15 rig as a retarget target (Day 12, measured)

- **Joint pivots** sit on the rig's own `AnimationConstraint` attachments. Read at the rig's true animation rest - every `AnimationConstraint.Transform` cleared to identity (relative to `HumanoidRootPart`, studs): hip `(-0.5, -1.0, 0)`, knee `(-0.5, -1.9207, 0)`, ankle `(-0.5, -2.9304, 0)`, toe `(-0.5, -3.0364, -0.5005)`; shoulder `(-0.9716, 0.8465, 0)`, elbow `(-1.4717, 0.0727, 0)`, wrist `(-1.4717, -0.7343, 0)`. Hip-to-ankle is **1.930 studs**, which is the one length the retarget scales against. The right side mirrors X. **Trap (Day 14):** the first table was read from an idle rig after tracks stopped, but these constraints are kinematic and keep their last `Transform`, so that measurement was a posed frame (legs ~6°, arms ~50° off - see the Day 14 section). Clear the transforms to identity first.
- **The foot is a 1.009 x 0.312 x 1.001 `MeshPart`** and its rest direction (ankle -> toe) is 12° below horizontal - worth knowing, because a foot rotated to point straight down adds ~0.5 studs of reach the source skeleton does not have.
- **Both sides are identical in shape**, so no per-joint stretch is applied; only the pelvis translation is scaled.
- The rig's rest pose is a wide A-pose (arms ~1.9 studs out from the centre at the elbow), which is why limb joints are matched by direction rather than by rotation delta.

## Measuring a walk in Studio (Day 12, method and traps)

- **Store the clip once, call it often:** `node scripts/studioStore.js <clip>` prints Luau that builds the sequence and parents it under `workspace.AnimHarnessClips`, so later calls load a stored instance instead of pasting 13 KB of keyframes. Re-store after the clip changes - the stored copy is a snapshot, and a stale one silently measures the old motion (this happened: a sweep ran against a 113-frame draft after the stride detector changed to 134).
- **Freeze:** `track:Play(0)`, `track:AdjustSpeed(0)`, then set `track.TimePosition` and `task.wait(0.15)` twice per sample; the Animator keeps the last pose after the script ends, so `screen_capture` can follow in a separate call.
- **Foot contact has to be measured at the part's corners**, not its centre: the lowest corner is `cf * Vector3.new(±sx/2, -size.Y/2, ±sz/2)` over the four bottom corners. 21 samples that way gave the walk's real numbers - stance travel 1.55 studs over 0.61 s at 2.4-2.9 studs/s, lowest corner between -0.050 and +0.092 studs, pelvis 2.392-2.432.
- **The loop seam is checkable exactly:** sample t=0 and t=duration; identical readings to four decimals mean the seam is closed (the walk reproduced pelvis 2.3924, foot Z -0.4304/0.8797, hand 2.7296, head 4.8663 on both).
- **Trap: `track.Animation.Name` is not the clip name.** `Animator:LoadAnimation` clones the `Animation` instance, so selecting a track by name finds nothing; stop every track and load a fresh one, or take them by index.
- **Trap: `Pose` instances are nested.** The generator adds the root pose with `AddPose` and everything else with `AddSubPose`, so reading a joint out of a stored sequence needs `FindFirstChild(name, true)`.
- **Cameras that frame the rig for a walk** (root at y 3.19, character facing -Z): side `(6.8, 3.7, -0.2)` -> `(0, 3, -0.2)`, front `(0, 3.7, -6.5)` -> `(0, 3.1, 0)`, three-quarter `(4.7, 3.9, -4.7)` -> `(0, 3.1, 0)`. In the side view the character walks toward the left of the frame. Captures succeeded with no timeout once Studio was in the foreground; the player avatar was destroyed first (`Players.CharacterAutoLoads = false`). The draft clip got 8 stills (contact, mid-stance, opposite contact, mid-swing), the shipped one 5: three views at contact plus a side view at push-off (t=0.70) and at mid-swing (t=0.84).

## Judging a motion from screenshots (Day 11, Phase 5B)

- **The method:** freeze the clip on the Play-mode rig, then `screen_capture` with `camera_position` and `look_at_position`. Reuse the exact same two vectors for every state, or before/after frames cannot be compared.
- **Cameras that framed the whole rig at 6.5 studs** (root at y 3.19): front `(0, 3.7, -6.5)` looking at `(0, 3.1, 0)`; three-quarter `(4.7, 3.9, -4.7)` looking at `(0, 3.1, 0)`. In the front view the character's own right side appears on the **left** of the image.
- **Timestamps that carried the evidence:** 0.45 (anticipation), 1.0 and 1.35 (peak and hold - the 1.0 and 1.7 keys are identical), 2.4 (recovery), 3.2 (neutral). A defect at a single keyframe was still visible at 1.35 because the clip interpolates toward the next correct key for 0.7 s.
- **Trap: a finished track ignores `TimePosition`.** A non-looping track stops at the end of a normal-speed playback, and writing `TimePosition` afterwards changes nothing, so the next `screen_capture` shows the rest pose - this produced one wrong "recovery" frame in this run (hands at rest, 1.47/-0.87, labelled as 2.4). Call `track:Play(0)` again before freezing, and have the payload report `track.IsPlaying` alongside the positions, as this run's probe did.
- **Trap: frozen tracks blend.** Loading a second animation without stopping the first leaves both tracks at full weight, and the pose shown is a mix of the two - this run read hands at `2.74,0.60` where 0.45 s must read `1.03,-0.94`, purely because a track left over from the previous state was still alive. Stop every playing track (or load a fresh clip) before a frozen sample; when a reading disagrees with the keyframe you asked for, suspect a blend before suspecting the clip.
- **Trap: captures are not files.** `screen_capture` returns the image to the calling agent session only; nothing lands on disk, so the screenshot is evidence in the transcript, not a repo artifact. Record camera vectors and timestamps instead.
- Every capture succeeded this run - 16 frames, 15 kept and one discarded to the blend trap above, two of them requested in parallel. This retires the Day 10 note that `screen_capture` timed out with Studio in the background; bring Studio to the foreground first.
- **What the pictures decided:** arm symmetry, whether the silhouette still reads as a victory pose, and that the folded forearm crossed the head. The hand-to-head distance (`0.15` studs at t=0.9) corroborated the intersection but could not have told it apart from a limb passing *behind* the head.
- **What they cannot show:** wrist orientation, contact between two dark boxes, smoothness or weight; a black silhouette on a light sky is good for silhouette shape and bad for depth.

## Judging a motion in Studio (Day 10, Phase 5A)

- **The method, in one line:** prepare a preview payload with `animation_prepare_preview`, run it on the Play-mode Server datamodel, and read the sign of `headTop.Z` and `facing.Y` - positive means the head went back/up, negative means forward/down.
- Payload readout now includes `headTop` (the point 0.6 studs above the head centre, relative to the root) and `facing` (`Head.CFrame.LookVector`), because position alone cannot tell a nod from a look-up.
- **Settling:** every sample moves the track and then waits; three 0.2 s waits per timestamp were enough here. Sampling immediately after a `TimePosition` jump reads a blended pose - this is the same trap recorded on Day 5.
- **What it detects, verified:** a driven joint moving the wrong way. The controlled clip (`clips/R15HeadNodDefect.json`) had `Neck +0.3` at t=0.35 instead of `-0.3`: head top `+0.347` and `facing.Y +0.296` at that timestamp, against `-0.347`/`-0.296` after the repair, while the correct second nod stayed at `-0.615`/`-0.523` throughout. Unrelated joints were checked in the same samples (hands `-0.87`, feet `-3.04` at all five timestamps).
- **What it cannot detect:** smoothness, arcs, easing feel, foot sliding, or the orientation of any joint other than the head; it also cannot tell whether a motion *looks* right, only whether it went the expected way. A single controlled experiment is not a quality metric.
- **Reference values on `AnimHarnessR15`** (head centre 1.674 studs above the root at rest): a `Neck` X rotation of `theta` moves the head top `1.18 x sin(theta)` studs along Z, so `-0.3` -> `-0.347` and `-0.55` -> `-0.615`.
- A stale pose persists visually after a script ends (the Animator keeps the last pose), so readings are taken inside the same `execute_luau` call that sets the time.
- `clips/R15HeadNodDefect.json` on disk holds the repaired pose; re-inject the defect with `animation_patch {time: 0.35, joint: "Neck", rotation: [0.3, 0, 0]}` plus the current revision if the experiment is repeated.

## Editing a clip through MCP (Day 9)

- `animation_patch` takes `{name, time, joint, rotation, revision}` and changes exactly one joint's rotation at exactly one keyframe of `clips/<name>.json`.
- Safety, all exercised by tests:
  - **External clips only.** A built-in fixture has no file, so it is refused (`built-in clips cannot be patched - save it as a clip first`) instead of silently shadowing it.
  - **Revision check.** `animation_get` returns `revision` (12 hex chars of a sha256 over the clip data, `clipRevision` in `src/library.js`); the patch must send it back. The file is re-read inside the write path and a mismatch aborts with both revisions named, so a change made in between is never overwritten.
  - **Validate before write.** The patched clip goes through the same `validateClip` as everything else, and a rejected patch writes nothing (`written: false`, problems with locations).
  - **Atomic write.** Temp file plus rename, so a reader never sees a half-written clip; tests assert no `.tmp` file is left behind.
  - **Names.** `clipPath` still gates the name (letters/digits/underscore), so `../escape` and friends cannot leave the clips directory.
- What a patch preserves, asserted by comparing whole clips: every other keyframe, every other joint, `offset` (Root translation), `easing`, and all clip metadata. The patch cannot change duration or the neutral end without the validator refusing it (the last keyframe must stay at rest).
- Reproduction: `node scripts/mcpPatchDemo.js` prints the before/after rotations, the revisions, the five self-checks (first nod unchanged, second stronger, everything else identical, duration unchanged, neutral ends) and writes the two preview payloads. Studio then confirmed the numbers: first nod -0.347 studs at t=0.35 before and after, second nod -0.347 -> -0.615 at t=1.05, 0.000 at 0.00/0.70/1.40, hands and feet identical throughout. Both frozen poses were captured from a side camera (player character destroyed first, `Players.CharacterAutoLoads = false`), and the second nod is visibly deeper.

## Stack decision

- Node.js ESM, `node:test` for offline logic. The engine itself has no dependencies; the MCP server adds `@modelcontextprotocol/server` and `zod`, and the protocol test adds `@modelcontextprotocol/client`.
- Luau generated by `src/toLuau.js`, run in Studio via `execute_luau`.

## Walk foot geometry, clearance and world movement (Day 13)

- **Rig geometry, measured in Play mode with every `AnimationConstraint.Transform` reset to identity:** foot part `1.0089 x 0.312 x 1.0011` studs, ankle attachment at `(0, 0.106, 0)` in the foot's own space, hip/knee/ankle attachments at y `2.1924 / 1.272 / 0.262`, thigh `0.9204` and shin `1.01` studs. The foot box's lowest corner is `0.156` below the foot centre, the toe/heel corners at z `±0.5005`, the toe at -Z.
- **A latent retarget discrepancy:** `src/retarget.js`'s `LEFT_PIVOTS` has z offsets (`-0.092` at the knee, `0.009` at the ankle) that the live Play rest does not have (all attachments at z 0); it is the residual pose the table was measured in. The intended and live left-thigh directions at t=0 are `(0.170, -0.854, -0.492)` and `(0.173, -0.900, -0.403)`, a ~6° difference. The walk still reads correctly, but the live legs are more upright than the source. The clearance pass uses the live geometry, not the table, and the original clip was deliberately not regenerated.
- **Sweep protocol:** 201 samples at `1.1167 * i / 201`, two 0.04 s waits per sample, all tracks stopped first, default `Animate` disabled, track `AdjustSpeed(0)`, floor = `TestFloor` top (y 0). `TimePosition = Length` wraps to 0, so sample `i = 0..200` and the seam is checked separately at `Length - 0.0001`.
- **Original vs corrected, 201 samples:** the original's right foot crosses the floor in `0.011-0.094 s` (min `-0.0492`) and `0.189-0.339 s` (min `-0.0590`); the corrected variant has no crossing in either window. The only remaining crossing is `0.428-0.517 s` (min `-0.0316`, heel contact), identical in both, and the left heel landing is `-0.0139` vs `-0.0142` at `1.028-1.056 s`. At the keyframes the right swing foot goes `-0.043 -> +0.043`, `-0.021 -> +0.040`, `-0.050 -> +0.043`, `+0.012 -> +0.047`; the left `+0.032 -> +0.041` and `+0.026 -> +0.042`. The correction is 4 keys of the right ankle and 2 of the left, with every stance key byte-identical.
- **World movement:** `Humanoid:Move(Vector3.new(0,0,-1), false)`, `WalkSpeed = 2.45`, default `Animate` script disabled, exactly one playing track (the corrected clip, looped, speed 1), rig reset to `(0, 3.192, 20)`. Over 3.43 s the root covers 8.41 studs (`2.45 studs/s`). Per-stance world drift (foot world Z change over the stance): L `+0.013 / +0.064 / -0.044`, R `-0.021 / +0.009 / -0.011` studs, max `0.064`. At `WalkSpeed = 2.6` the root covers 7.41 studs in 2.85 s but drift grows to L `-0.167 / -0.125 / -0.036`, R `-0.042 / -0.123`; the clip's measured match is therefore ~2.45, not 2.6.
- **Loop:** `t=0` and `t=Length-0.0001` differ by at most `0.0004` studs on either foot; 3.5 s of normal-speed playback is still `IsPlaying` and has wrapped (`1.03 -> 0.12`, `1.08 -> 0.17`).
- **Stills:** camera positions front `(0, 3.4, -8)`, side `(8, 3.4, 0)`, three-quarter `(6, 3.8, -6)`, all looking at `(0, 2.1, 0)`; times `0`, `0.2792` and `0.5583`; rig at the origin, player character moved to `(300, 100, 300)` with its parts hidden. Alternating contacts, forward knees and the preserved push-off toe-down read correctly; the `0.2792` side view also shows the residual float (both feet above the floor) and the black silhouette makes ankle detail hard to judge.

## Known unknowns and risks

1. Hand orientation readability: the black silhouette makes the palm direction hard to judge from stills. Cosmetic only; motion verified by measurements and pose captures.
2. No video captured; verification is frozen-pose captures plus normal-speed playback measurements.
3. Wrist accent is small by design, so most of the wave comes from the elbow.
4. Play-mode player characters spawn on the test floor and occlude the rig; block with `Players.CharacterAutoLoads = false` and destroy the character before capturing.
5. The original mocap walk's swing toe dipped to `-0.059` studs (Day 13 measurement on the pre-6B clip); the corrected `R15WalkMocapClear` keeps the foot out of the floor - after the Day 14 recalibration its only under-floor sample is `-0.002` studs at heel strike - but nothing enforces contact: the stance foot hovers `0.07-0.14` studs mid-stance and one swing key reaches `0.015`. Fixing those needs per-frame vertical foot locking or a foot proxy, not another ankle clamp. The Day 13 note that the retarget's limb-pivot table was ~6° off the live Play rest is **fixed on Day 14**.

## AI motion generation (Day 15, Phase 6C)

- **Real inference:** MoMask `gen_t2m.py` with the pretrained HumanML3D `t2m` checkpoints ran on CPU (`--gpu_id -1`), seed 10107, `time_steps` 18, `cond_scale` 4. Log: [data/ai/R15VictoryAI.gen.log](../data/ai/R15VictoryAI.gen.log), exit 0, 80 frames (4.0 s at 20 fps). Full provenance: [data/ai/README.md](../data/ai/README.md).
- **Conversion:** `src/t2m.js` maps the 22 HumanML3D joints onto the R15 rig, the same philosophy as the CMU retarget. `groundFeet` lifts the pelvis only where a foot would sink; the raw clip reaches -0.265 studs below the floor, the grounded clip -0.007 at its worst sampled corner.
- **Studio:** both clips were stored under `workspace.AnimHarnessClips` and played natively. The grounded clip's feet stay at the floor (worst sampled corner -0.007 studs). The clip settles to rest at 4.45 s, its last key.
- **Timing:** 80 source frames at 20 fps (0 to 3.95 s). `t2mToClip` keeps every second frame (40 keys, 0 to 3.9 s), adds the last frame at 3.95 s, and adds a 0.5 s settle key at 4.45 s to return to rest: 42 keys. Nothing is resampled or stretched; the settle tail is the only addition. Locked by a regression test in `test/t2m.test.js`.
- **Visual check (Phase 6C.1, partial):** hands measured and captured from fixed front and side cameras. `R15VictoryCheer` rest hands -0.87 studs, peak +2.54 (symmetric, upright). `R15VictoryAIGrounded` peak hands +2.60 but asymmetric (right +2.61, left +0.43), with a leaning torso and bent knees in side view. The AI rest pose holds the arms out to the sides, not hanging. Anticipation, raise, hold, lowering and recovery are not yet captured, so no overall quality verdict is given. The screenshots are session-only and are not saved in the repo.
- **Grounding:** the raw clip's feet sample 0.21-0.25 studs below the floor through the whole motion, so `groundFeet` applies a near-constant pelvis lift. That fixes foot contact and adds no extra bobbing, but does not correct the asymmetric arms or the rest pose.
- **Screenshot trap, measured:** the cheer `screen_capture` showed arms down while the rig readout had the hands 2.54 studs up. Screenshots are not a trustworthy signal of server-side pose here; compare the rig numbers instead.
- **Licence:** MoMask code is MIT. HumanML3D's repository is MIT, but its motion data derives from AMASS, whose [license](https://amass.is.tue.mpg.de/license.html) is for non-commercial scientific research (checked this session). The MoMask checkpoint terms are **not verified**; keep the clips research-only.

## AI clip delivery to Studio and the Studio verdict (Day 17, Phase 6C.3)

- **The 52 KB blocker and the fix:** `scripts/studioStore.js` emits a clip as one Luau payload, and that does not survive the agent-to-Studio round trip for a long clip (Phase 6C.2 stalled on it). `scripts/studioTransfer.js` sends the numbers only - every joint's rotation plus the Root offset, quantised to 1e-4 rad (the precision the store payload prints anyway) and packed as 3 base64 chars per value - so `R15VictoryAI_s10109Grounded` travels as 12,384 chars in 3 chunks of 6,144 plus one assemble call, 18 KB of text in all.
- **Procedure (any clip, generated or authored):**
  1. `node scripts/studioTransfer.js <clipName> [charsPerChunk]` prints numbered payloads and a manifest.
  2. Run each `=== chunk n/N ===` payload with `execute_luau` (Edit or Server). Each appends to a `StringValue` under `ServerStorage` and returns `#s.Value/12384`, so a skipped or duplicated chunk shows up immediately.
  3. Run the `=== assemble ===` payload: it decodes, rebuilds the `KeyframeSequence`, stores it under `workspace.AnimHarnessClips`, deletes the transfer string and returns read-back checksums.
  4. Compare those with `=== manifest ===`.
- **Verified, twice (before and after a Studio restart):** `R15VictoryAI_s10109Grounded`, 86 keyframes, 1290 poses, first key 0.000 s, last 8.850 s, sumR 3.1059, sumR2 360.8341, sumO 21.4199, min -1.4610, max 1.8375, and all 45 joint angles at the 4.5 s key - identical to the manifest computed from `clips/R15VictoryAI_s10109Grounded.json`. Both sides are 1e-4-quantised, so the match is exact rather than within a tolerance; `test/studioTransfer.test.js` decodes the printed chunks the same way and compares them with the clip, so a broken payload fails before Studio sees it.
- **Trap:** `CFrame:ToEulerAnglesXYZ()` returns three numbers, not a `Vector3`; `local q = cf:ToEulerAnglesXYZ()` silently keeps the first angle and then fails on `.X`.
- **Native playback** (Play mode, Server; every other track stopped, `Players.CharacterAutoLoads = false`, no `Animate` script on the rig): `track:Play()` at normal speed reached 8.85 s over 34 samples, `IsPlaying` false at the end, left hand -0.87..2.24 and right hand -0.87..2.48 studs above the root, head facing unchanged (0.00, -1.00), root drift 0.000, and the clip ends at the rest pose (hands -0.87, feet -3.04).
- **What the rendered frames show.** Cameras reused from Phase 5B so the cheer is comparable: front `(0, 3.7, -6.5)` -> `(0, 3.1, 0)`, side `(6.8, 3.7, -0.2)` -> `(0, 3, -0.2)`, three-quarter `(4.7, 3.9, -4.7)` -> `(0, 3.1, 0)`. Each frozen pose was read back in the same call, and the picture agreed with the numbers in every frame kept.
  - 0.0 s start: arms already held out and forward (hands at ±1.4 studs, 0.60 below the root), not a relaxed hang.
  - 1.0 s: the right arm is out at shoulder height (`2.40, +0.15`) while the left is still low (`-1.77, -0.37`) - a one-armed lead.
  - 2.6 s: both arms up in a wide V, elbows out, hands at head height.
  - 3.4 s and 4.5 s peak: both hands above the head (left 1.69/2.25, right 2.27/2.49 against a 1.89-stud head top) but the elbows stay bent about 90 degrees and the arms stay wide (±2.0-2.6 studs), so the silhouette reads as a double biceps flex more than a clean cheer.
  - 5.6 s hold: the hands sag to 1.79/1.88, roughly 0.5-0.6 studs under the peak - there is no settled hold.
  - 6.2 s: arms down beside the hips, elbows slightly out. 7.5 s to 8.85 s: standing, but the hands stay 1.2 studs out from the body, which reads as puffed out rather than relaxed.
- **Cheer for comparison** (same rig, cameras and freeze method): 0.45 s anticipation (symmetric, knees bent, hands -0.94), 1.0 s peak (both hands 2.54 straight up, elbows straight, ±1.51), 2.4 s lowering (symmetric, hands 0.10/0.25).
- **Comparison, seed 10109G against `R15VictoryCheer`, by semantic phase:**
  - Readability: the cheer wins - a straight symmetric arms-overhead silhouette is unmistakable; 10109's bent-elbow wide V reads as a flex.
  - Symmetry: the cheer is exact; 10109 leads with the right arm for the first ~2 s (a 0.5-stud gap at 1.0 s) and its peak differs by 0.24 studs.
  - Shoulders and elbows: the cheer is straight-limbed and slightly stiff; 10109 articulates elbows and forearms more, but over-bends them.
  - Torso, anticipation, timing: 10109 wins - 8.85 s with a real raise (0-3 s), hold (3-6 s) and lowering (6-6.5 s) and a small torso/head shift, against a 3.2 s cheer whose "hold" is a frozen key pair.
  - Recovery and feet: the cheer returns to the exact rest pose; 10109 recovers to rest with the arms held 1.2 studs off the body. Both keep the feet planted (10109 drifts at most 0.17 studs over 8.85 s).
  - **Verdict: 10109 is not better than `R15VictoryCheer`.** It has the more natural long-form timing and joint articulation, but it fails the two things a victory gesture is read by - a clean symmetric arms-overhead silhouette and a confident hold - and its idle stance is wide-armed.
- **Grounding, measured** (`scripts/groundReport.js`, reusing `footLowest`): the raw clip's lowest foot corner is -0.240 studs, and 85 of 85 posed keys are below the floor; `groundFeet` lifts those 85 keys by 0-0.24 studs, and the grounded clip's lowest corner is 0.000 at every key. In Studio, sampling 86 times at 0.1 s: min corner -0.0042, no sample below -0.005, pelvis 2.544-2.647 (0.103 studs of travel), foot-part drift <=0.165 studs in X and <=0.122 in Z over the whole clip.
- **What 0.000 does not prove:** the lift is applied to the deepest foot only, so the shallower foot floats up to 0.031 studs and 14 of 85 keys have one foot more than 0.01 studs off the floor. The pelvis travels about twice as far as in the raw clip (0.103 against 0.049 studs) because the lift follows the dip, but key-to-key steps stay <=0.009 studs, so it reads as a slow rise, not a bounce; the one large vertical step is the settle key, 0.216 studs down over the last 0.5 s as the legs straighten into rest.
- **Capture tooling, measured:** `screen_capture` answers only while the Studio window is the foreground window, and in this session it stopped answering after 4-10 captures (`-32001` timeouts in both Edit and Play mode, with and without camera vectors); restarting the Studio window restored it. A `PrintWindow` fallback (PowerShell + `System.Drawing`) does capture the window to a PNG, but this app's Preview panel reported "no frames" for an HTML wrapper, so the MCP capture stayed the only way to see a frame.

## AI motion source diagnosis (Day 16, Phase 6C.2)

- **Source-motion check** (`data/ai/R15VictoryAI.npy`, read directly with Node; the file is float64 `<f8`, shape 80x22x3): at t=0.80 s the right wrist is 0.33 units above the head and the left is 0.27 below. Both wrists are above the head together only at 2.70 s (max 0.15). The source itself raises one arm, so the asymmetry comes from MoMask, not the converter.
- **Converter check:** the R15 side and direction match the source at matching timestamps (qualitative; no numeric per-joint FK check this phase). No converter change, no regression test (no defect found).
- **Candidates:** seeds 10108 to 10110 with the same prompt (batch log `data/ai/R15VictoryAI_s10108-10110.gen.log`). Seed 10109 is selected: both wrists above the head together 3.2 to 5.8 s, peak 0.21/0.28 units at 4.5 s, 5 degrees of yaw, 3 cm of travel; worst end-pose joint 29.5 degrees, worst gimbal 25 degrees, grounded foot corner 0.000 studs. Seed 10110 rejected for about 123 degrees of yaw and a 1.1 m walk.
- **Not done:** Studio playback of `R15VictoryAI_s10109Grounded`; the candidate has no Studio verdict yet.
- **Licence:** unchanged. Research use only. See [data/ai/README.md](../data/ai/README.md).

## Calibrated retargeting and motion retrieval (Day 14, Phase 6B)

- **The rest-pose trap, measured:** `AnimationConstraint.Transform` persists after tracks stop (the caveat at the top of this file), so "stop the tracks and read the rig" measures a posed frame, not rest. The first `LEFT_PIVOTS` table was read that way. At the true animation rest (all transforms identity) the leg pivots have no z offsets and the arm hangs down - elbow `(-1.4717, 0.0727, 0)` against the posed `(-1.889, 0.756, -0.027)` - and the pre-fix clip's left upper arm at t=0 pointed `(0.79, -0.61, -0.03)`, inward across the body. Segment lengths matched in both measurements; only directions were wrong (thigh/shin ~6°, upper arm ~50°).
- **Correction:** the pivot table is now measured at the true rest (numbers in the rig section above); hip-to-ankle 1.921 -> 1.930, pelvis scale 0.1345 -> 0.1352. Nothing else changed - no `RigAttachment.CFrame` mutation, no generic calibrator, and a different rig re-measures the same way.
- **Verified through the rig:** every sampled segment direction (thigh, shin, foot, upper arm, forearm, hand) equals the clip's retarget intent to 3 decimals; the pre-fix live-vs-intent errors were 5.74° (thigh/shin), 51.52° (upper arm) and 45.81° (forearm). Foot lows match the offline foot model within 0.001 studs. `R15WalkMocapClear`: no under-floor sample except -0.002 studs at heel strike; the loop seam reproduces t=0 in every measured value; two wraps play in 2.5 s with no root drift; stance-foot backward speed 2.4-2.6 studs/s. Knee bending direction, leg alignment, foot trajectory and pelvis behaviour all re-checked. The recalibration changed the leg angles enough that the clearance pass now lifts one swing key instead of six; pre-fix clips are preserved in [backups/](../backups/).
- **Catalog** ([data/catalog.json](../data/catalog.json)): per-clip `action`, `tags`, `source`, `license`, `limitations`, optional `travelSpeedStudsPerSec`; rig, duration and `loop` are derived from the clip itself so they cannot go stale. `loadCatalog` validates the shape and throws with the offending entry named. Motion IR is untouched.
- **Search** (`searchClips` in [src/catalog.js](../src/catalog.js)): deterministic keyword scoring - name 3, action 3, tags 2, rig 2, limitations/source text 1, whole-phrase bonus +2, prefix match at >=4 characters, ties broken on clip name - then optional `rig`/`loop`/`action`/`tags` filters. Each match returns id, score, a one-line explanation, metadata, provenance, license and limitations. An unknown query returns zero matches; a query of only stop words matches nothing. No embeddings, no external calls.
- **Through the real protocol:** `animation_search` is covered by `test/mcp.test.js` (official client over stdio): the four documented queries land, filters narrow, unknown queries return empty with `searched` count, provenance and license come back as the catalog text, malformed requests (`query: ""`, wrong types) are rejected by the schema, and the seven earlier tools behave unchanged. The four queries were also run through a fresh standard MCP client (the live gateway re-approves mid-turn, which races in-process calls), and `animation_search` later ran through Freebuff's live AnimHarness connection.
- **Second recording:** the upstream `subjects/02/*.zip` archive links 404 as of 2026-10-19; raw `.asf`/`.amc` files serve from `http://mocap.cs.cmu.edu/subjects/02/`, and the `02.asf` there is byte-identical to the repo's copy. Trial `02_02` (298 frames, 1.0083 s stride, closure 5.8°) was ingested from upstream and converts with the same command, regenerating byte-identically (`R15WalkMocap0202` + `R15WalkMocap0202Clear`). Same terms as `02_01`; not Studio-verified, and its stance heel dips 0.10 studs at the stride boundary, which the swing-only clearance pass deliberately leaves alone.

## Interchange workflow (Day 4, verified end to end)

1. `node scripts/eclipseSync.js export` prints Luau that builds the clip from `RIGHT_HAND_WAVE` and replaces `Workspace.<rig>.AnimSaves.<clipName>`.
2. Paste it into Studio `execute_luau`; it returns the sequence's full name.
3. `node scripts/eclipseSync.js dump <clipName>` prints Luau that reads the saved sequence back as JSON, mapping `Pose` (part) names to joint names.
4. `diffClips(RIGHT_HAND_WAVE, imported)` lists differences; empty means lossless within tolerance.

Measured on the test rig: 8 keyframes, 0 differences at `1e-3`. The only loss is float32 quantisation (`0.9` -> `0.8999999761581421`). The export writes a pose for all six chain parts in every keyframe, so a dump always returns three joints per keyframe; `diffClips` treats a missing joint as `[0, 0, 0]`, which is why neutral frames compare clean.

## Kimodo (Day 18, Phase 6D)

- **Verified in this environment:** `nvidia/Kimodo-SOMA-RP-v1.2` (1.13 GB) installs from an editable clone into an isolated Python 3.11 venv with `torch 2.7.1+cu118`; `torch.cuda.is_available()` is true on the GTX 1650, driver 497.17. The C++ `MotionCorrection` extension is optional and was skipped (`SKIP_MOTION_CORRECTION_IN_SETUP=1`) because CMake is absent; generation ran with `--no-postprocess`. The checkpoint download is ungated.
- **Text encoder, approved but quantised:** the 8B bf16 checkpoint is 14.96 GiB (16.06 GB) of weights against 15.826 GiB of physical RAM, leaving under 0.87 GiB for Windows, the KV cache and activations, so full precision was ruled out by size and never loaded. On CPU, 4-bit nf4 loaded in 208.3 s (5.082 GiB peak, 0.798 GiB free, 2.972 GiB swap, 18.27 s encode, norm 134.58); 8-bit loaded in 324.1 s (5.366 GiB peak, 0.439 GiB free, 2.773 GiB swap, 25.67 s encode, 7.157 GiB peak, norm 132.80). The embeddings differ, so neither is proven equivalent to full precision. `kimodo.cpp` was inspected, not used, because no evidence showed checkpoint or embedding compatibility.
- **Real generation:** 8-bit encoder plus CPU diffusion, seed 10109, 5.0 s / 150 frames, 100 steps, exit 0 in 290 s; peak 8.127 GiB, free RAM down to 0.217 GiB, swap 1.370 -> 4.323 GiB. Windows stayed responsive and the watchdog never fired, but this is memory pressure, not headroom.
- **Source checks:** hands start 0.871/0.870 m, peak 2.131/2.086 m, both above the head 0.633-2.533 s (1.933 s), longest stable <=0.35 m peak 1.833 s, travel 0.082 m, yaw 6.2 deg, lowest foot -0.0021 m, end-vs-start max 0.064 m. The source passes the contract before conversion.
- **Conversion:** 77 SOMA joints are projected to the existing 22-joint adapter. `scripts/t2mToClip.js` gained an optional `fps`; elbows and knees keep only their swing, which removes a near-90 deg Euler singularity (worst gimbal is now 73.9 deg). `R15KimodoCelebrationGrounded` grounds with a maximum 0.13-stud pelvis lift.
- **Studio:** the transfer chunks rebuild 77 keys / 1155 poses with checksums matching the manifest. At t=2.0 the hands read 5.70/5.67 studs against a 4.74 head; the hold stays above the head from 0.8 to 2.3 s and returns to rest by 3.0 s. Native playback at speed 1 ended after 6.01 s wall time with the track at 5.467 s and both hands at 2.33. `screen_capture` timed out (`-32001`) with Studio confirmed in the foreground, so there is no picture and no visual verdict.
- **Acceptance gate:** `node scripts/victoryCheck.js <clip.json>` checks the Phase 6D contract before Studio time (duration, relaxed start, both hands above the head for 0.4 s, a stable 0.35-stud sub-window, yaw, travel, floor, gimbal). It is documented in [docs/ROADMAP.md](ROADMAP.md); it is not a score.

## Blockers

- Phase 6D: Kimodo runs end to end, but the only encoder path measured is quantised. Studio screenshot capture times out, so the visual verdict remains unverified.
- Phase 2: Eclipse Animator will not open an animation until it is activated with an access key (see the Day 4 section). Everything after that click is untested.
