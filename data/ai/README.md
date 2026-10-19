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

## Licence and restrictions

- MoMask code: MIT (copyright 2023 Chuan Guo), checked in the repository's `LICENSE`.
- HumanML3D repository: MIT (its `LICENSE`, checked this session). Its motion data derives from AMASS, whose [license](https://amass.is.tue.mpg.de/license.html) is for non-commercial scientific research (checked this session). The MoMask pretrained checkpoint terms are **not verified**.
- Research use only. Do not ship `R15VictoryAI`, `R15VictoryAIGrounded`, `R15VictoryAI_s10109` or `R15VictoryAI_s10109Grounded` in a commercial game until those terms are cleared. The clips and `.npy` files are already in git history, so a future public push needs an asset and history audit, not just a `.gitignore`.
