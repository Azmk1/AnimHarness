# AI-generated motion: provenance

| Field | Value |
| --- | --- |
| Model | MoMask text-to-motion (`EricGuo5513/momask-codes`), pretrained `t2m` checkpoints (HumanML3D), run through `gen_t2m.py` |
| Prompt | "A person raises both arms in a triumphant victory celebration, holds the pose confidently, then lowers their arms and returns to a relaxed standing position." |
| Seed | 10107 |
| Settings | `--gpu_id -1` (CPU), `cond_scale` 4, `temperature` 1.0, `topkr` 0.9, `time_steps` 18, `num_batch` 2, `repeat_times` 1, sample 0 used |
| Output | `R15VictoryAI.npy`: 80 frames (4.0 s at 20 fps), HumanML3D 22-joint positions, shape (frames, 22, 3) |
| Source skeleton | HumanML3D 22-joint skeleton (no source motion; the `example_data/000612.npy` file is only a length template) |
| Conversion | `scripts/t2mToClip.js` -> `src/t2m.js` `t2mToClip`; grounded variant via `groundFeet` |
| Hardware | CPU inference. The GPU (GTX 1650, 4 GB) was not used. |
| Generation log | `R15VictoryAI.gen.log` (exit status `GEN_EXIT=0`) |

## Phase 6C.2 diagnosis and candidates

- **Source asymmetry (seed 10107, `R15VictoryAI.npy`):** the model generated a one-arm raise. At t=0.80 s the right wrist is 0.33 units above the head and the left is 0.27 units below it. Both wrists are above the head together only briefly (max 0.15 units, t=2.70 s). The source itself is asymmetric; the converter keeps the same side and direction at matching timestamps (Studio: right 2.61, left 0.43 studs). Source-to-R15 per-joint FK was not measured numerically this phase, so this is a qualitative match.
- **Seed 10108** and **seed 10110** were generated with the same prompt and settings (batch log `R15VictoryAI_s10108-10110.gen.log`). 10110 was rejected: its source contains about 123 degrees of whole-body yaw and a 1.1 m walk, so it cannot be an in-place celebration. Its clip files were removed; the `.npy` and log are kept.
- **Seed 10109 (`R15VictoryAI_s10109.npy`, 168 frames, 8.4 s) was selected:** both wrists are above the head together from 3.2 to 5.8 s. The peak is 0.21 (left) and 0.28 (right) units above the head at 4.5 s. Clip: 5 degrees of yaw and 3 cm of travel; worst end-pose joint 29.5 degrees; worst gimbal angle 25 degrees; the grounded copy's lowest foot corner is 0.000 studs.
- **Not done:** Studio playback and capture of `R15VictoryAI_s10109Grounded`. Its 53 KB store payload was too large to round-trip through the session.

## Batch seeds 10108-10110 (selected: 10109)

| Field | Value |
| --- | --- |
| Model / prompt | Same as above (MoMask text-to-motion, HumanML3D `t2m` checkpoints, same victory prompt) |
| Seeds | 10108, 10109, 10110 from one run; `--gpu_id -1`, `cond_scale` 4, `time_steps` 18 |
| Output | `R15VictoryAI_s10108.npy` .. `R15VictoryAI_s10110.npy`, 168 frames (8.4 s at 20 fps), 22 joints |
| Selection | 10109: both wrists above the head together 3.2-5.8 s, peak 0.21 (left) / 0.28 (right) units at 4.5 s, 5 degrees of yaw, 3 cm of travel. 10110 rejected for about 123 degrees of yaw and a 1.1 m walk. |
| Clips | `R15VictoryAI_s10109` (raw) and `R15VictoryAI_s10109Grounded` (`groundFeet`); 86 keyframes, 0.000-8.850 s |
| Studio | Verified in Phase 6C.3: transferred in packed chunks, read back identical to the manifest, played natively for the full 8.85 s, and captured at eight phases. Verdict: worse than `R15VictoryCheer` on readability, symmetry and hold. |
| Generation log | `R15VictoryAI_s10108-10110.gen.log` |

## Phase 6D - Kimodo feasibility (real inference, 8-bit encoder)

| Field | Value |
| --- | --- |
| Model | `nvidia/Kimodo-SOMA-RP-v1.2` (released 2026-10-15), 1.13 GB `model.safetensors` |
| Skeleton / output | SOMA `somaskel77` NPZ: `posed_joints` `[T,77,3]`, local/global rotation matrices, 6 foot-contact channels, root positions and heading |
| Code licence | Apache-2.0 (repository `LICENSE`) |
| Checkpoint licence | NVIDIA Open Model License: commercially usable, no ownership claimed over outputs |
| Text encoder | LLM2Vec on `meta-llama/Meta-Llama-3-8B-Instruct`; access approved; Llama 3 licence |
| Install | Isolated Python 3.11 venv, `torch 2.7.1+cu118`, `SKIP_MOTION_CORRECTION_IN_SETUP=1` (no CMake; `--no-postprocess` for generation) |
| Hardware | GTX 1650 4 GB, 15.826 GiB RAM, 15.7 GiB pagefile, 106 GB free, Windows 11, driver 497.17 |
| Real inference | **Ran.** 8-bit LLM2Vec on CPU, CPU diffusion, 150 frames / 5.0 s, seed 10109, exit 0, 290 s wall |
| Candidate / clips | `R15KimodoCelebration` and `R15KimodoCelebrationGrounded`, 77 keys, 5.467 s; raw 22-joint `.npy` in this folder |
| Logs | `R15KimodoCelebration.gen.log`, `.memory.log`, `.encoder-4bit.memory.log`, `.encoder-8bit.memory.log` |
| Studio | Imported and frozen: 77 keys / 1155 poses read back identical to the manifest; numeric pose checks done, screenshot capture timed out |

- **Full precision was not loaded.** The 8B bf16 checkpoint is 14.96 GiB (16.06 GB) of weights against 15.826 GiB of physical RAM, leaving under 0.87 GiB for Windows, the KV cache and activations. That cannot fit with the other apps running, so the arithmetic ruled it out; no full-precision embedding exists for comparison.
- **Quantisation measurements**, with other apps closed as far as Windows allowed (total RAM 15.826 GiB, pagefile 15.5-15.7 GiB; baseline free 2.112 GiB for the 4-bit run and 4.235 GiB for the 8-bit run):

| Mode | Load | Peak process (GiB) | Free RAM after load (GiB) | Swap used (GiB) | Encode | Peak during encode (GiB) | Embedding norm |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 4-bit nf4, double quant, fp32 compute | 208.3 s | 5.082 GiB | 0.798 GiB | 2.972 GiB (8.7%) | 18.27 s | 5.082 GiB | 134.58 |
| 8-bit | 324.1 s | 5.366 GiB | 0.439 GiB | 2.773 GiB (8.7%) | 25.67 s | 7.157 GiB | 132.80 |

- **Full run used 8-bit**, because it is closer to bf16 than nf4. It took 290 s wall, peaked at 8.127 GiB process memory, dropped free physical RAM to 0.217 GiB, and grew swap from 1.370 to 4.323 GiB. Windows stayed responsive and the process exited 0; the 100 MB watchdog never fired. This is a genuine memory-pressure result, not a comfortable fit. The quantised path is a local patch based on the open, unmerged upstream PR #12 (CPU `device_map`, bitsandbytes `BitsAndBytesConfig`); it is not supported upstream.
- **Not quality-equivalent:** the 4-bit and 8-bit embeddings differ (norms 134.58 and 132.80). Without a full-precision reference, neither can be called equivalent to it. `kimodo.cpp` was inspected but not used: no evidence was found that it accepts these checkpoints or reproduces the same embeddings, so it was not assumed compatible.
- **Source-level checks pass** (`posed_joints`, metres, 30 fps): hands start at 0.871/0.870 m; peak 2.131/2.086 m; both hands above the 1.644-1.782 m head top from 0.633 to 2.533 s (1.933 s); a stable peak inside 0.35 m runs 1.833 s (1.767-2.086 m); root travel 0.082 m; yaw 6.2 deg; lowest foot -0.0021 m; end-vs-start max joint 0.064 m, RMS 0.040 m.
- **Conversion:** the native 77 joints are projected to the 22-joint position set that `scripts/t2mToClip.js` already handles. SOMA indices `[0,67,72,1,68,73,2,69,74,3,70,75,5,11,39,6,12,40,13,41,14,42]` fill the HumanML3D slots; the committed 22-joint `.npy` is that projection. Run `node scripts/t2mToClip.js data/ai/R15KimodoCelebration.npy R15KimodoCelebration 30`. The script gained an optional `fps` argument. A hinge fix keeps only the swing on elbows and knees, removing an 83 deg Euler singularity (now 73.9 deg). `groundFeet` lifts the pelvis by at most 0.13 studs.
- **Studio numeric result:** frozen at 2.0 s, hands read 5.70/5.67 studs against a 4.74 head, elbows 145/146 deg; the hold stays above the head from 0.8 to 2.3 s, and by 3.0 s the hands are back at 2.46/2.30 with the head at 4.93. Native playback at speed 1 ended after 6.01 s of wall time with the track at 5.467 s and the hands at 2.33/2.33. Screenshot capture timed out, so the visual verdict is still open.
- **Acceptance gate:** `node scripts/victoryCheck.js <clip.json>` now finds the longest stable sub-window inside the above-head run, matching the "stable peak" contract instead of penalising the raise and drop. `R15VictoryCheer` and `R15KimodoCelebrationGrounded` pass; the 8.85 s MoMask candidate is rejected on duration and on having no 0.4 s stable peak. It is a rejection gate, not a quality score.
- **Not a supported backend:** one seed and one clip, no provider framework, and no quality-equivalence evidence. Do not treat this as a finished Kimodo integration.

## Licence and restrictions

- MoMask code: MIT (copyright 2023 Chuan Guo), checked in the repository's `LICENSE`.
- HumanML3D repository: MIT (its `LICENSE`, checked this session). Its motion data derives from AMASS, whose [license](https://amass.is.tue.mpg.de/license.html) is for non-commercial scientific research (checked this session). The MoMask pretrained checkpoint terms are **not verified**.
- Research use only. Do not ship `R15VictoryAI`, `R15VictoryAIGrounded`, `R15VictoryAI_s10109` or `R15VictoryAI_s10109Grounded` in a commercial game until those terms are cleared. The clips and `.npy` files are already in git history, so a future public push needs an asset and history audit, not just a `.gitignore`.
- Kimodo code is Apache-2.0; its checkpoints are under the NVIDIA Open Model License and its text encoder under the Llama 3 licence. The model card states the model is ready for commercial use and NVIDIA claims no ownership of outputs; the Kimodo clips are therefore not in the research-only MoMask set. No Kimodo weights, caches or environments are in this repository, only the generated 22-joint `.npy` and logs.
