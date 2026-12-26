// Converts one CMU sword trial (02_09, frames 180-340) into an in-place R15 chop.
// usage: node scripts/mocapSwordToClip.js
import { readFileSync, writeFileSync } from 'node:fs';
import { readMocap } from '../src/mocap.js';
import { poseAtFrame } from '../src/retarget.js';
import { groundFeet } from '../src/t2m.js';
import { validateClip, clipDuration } from '../src/motion.js';
import { footLowest, worstGimbal, hipToAnkle } from '../src/retarget.js';

const asf = readFileSync('data/mocap/cmu-02_01/02.asf', 'utf8');
const amc = readFileSync('data/mocap/cmu-02_sword/02_09.amc', 'utf8');
const mocap = readMocap(asf, amc);
const start = 180, end = 340, step = 4, fps = 30;
const ref = start;
const scale = hipToAnkle / 14.28;
const round = (v) => { const n = Math.round(v * 1e4) / 1e4; return n === 0 ? 0 : n; };
const poseOf = (frame) => {
  const { pose, offset } = poseAtFrame(mocap, frame, ref, scale);
  for (const [joint, a] of Object.entries(pose)) pose[joint] = a.map(round);
  offset.Root = [0, round(offset.Root[1]), 0]; // in place: keep the vertical bob, drop translation
  return { pose, offset, easing: { style: 'Linear', direction: 'In' } };
};
const keyframes = [{ time: 0, pose: {} }];
const lead = 0.3;
for (let f = start; f <= end; f += step) {
  keyframes.push({ time: round(lead + (f - start) / 120), ...poseOf(f) });
}
const last = keyframes.at(-1).time;
keyframes.push({ time: round(last + 0.3), pose: {} });
let clip = { irVersion: 1, name: 'R15SwordSlashMocap', rig: 'R15', loop: false, keyframes };
clip = groundFeet(clip);
console.log('duration', clipDuration(clip), 'keys', clip.keyframes.length, 'gimbal', (worstGimbal(clip) * 180 / Math.PI).toFixed(1));
console.log('floor', Math.min(...clip.keyframes.flatMap(k => [footLowest(k, 'Left'), footLowest(k, 'Right')])).toFixed(3));
console.log('problems', validateClip(clip));
writeFileSync('clips/R15SwordSlashMocap.json', JSON.stringify(clip, null, 2) + '\n');
