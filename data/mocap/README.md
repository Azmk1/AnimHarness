# Mocap data

`cmu-02_01/` is trial `02_01` of the [CMU Graphics Lab Motion Capture Database](http://mocap.cs.cmu.edu/)
(subject 02, walking): `02.asf` is the skeleton, `02_01.amc` the motion, 120 Hz, 343 frames.
`cmu-02_02/` is the same subject's next trial (also labelled walk): the same `02.asf` skeleton plus
`02_02.amc`, 120 Hz, 298 frames. `cmu-02_sword/` holds the physically-active `02_07`/`02_08`/`02_09`
trials from the same subject (sword swings); only `02_09` is converted, by
`node scripts/mocapSwordToClip.js`. Keep each pair in its own folder so
`node scripts/mocapToClip.js data/mocap/cmu-02_01` (or `cmu-02_02`) finds it.

Files are unchanged from http://mocap.cs.cmu.edu/subjects/02/ (verified byte-identical to upstream on
2026-10-19). The `02_01.zip`-style archive links on the site now return 404; the raw `.asf`/`.amc`
files are served directly under `subjects/02/`.

## Terms

The database's own pages (checked 2026-10-18) say "This dataset of motions is free for all uses", and
more specifically:

> This data is free for use in research projects. You may include this data in commercially-sold
> products, but you may not resell this data directly, even in converted form.

The FAQ adds that "the motion capture data may be copied, modified, or redistributed without
permission". So the line is not research-only: a game may ship `clips/R15WalkMocap.json` (or the
corrected walk) and sell the game. What is forbidden is selling the motion data itself - as a mocap
pack, an animation pack, or any other product whose value is the data - and a converted clip is still
the data. CMU also asks for this acknowledgement in published results:

> The data used in this project was obtained from mocap.cs.cmu.edu.
> The database was created with funding from NSF EIA-0196217.

Only the original ASF/AMC files are used here. Third-party conversions linked from CMU's Resources page
(BVH, FBX and so on) carry their own terms, which were not checked and do not follow from CMU's.
