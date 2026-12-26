import { readClipFile } from "../src/library.js";
import { victoryProblems } from "../src/victory.js";

const [path] = process.argv.slice(2);
if (!path) {
  console.error("usage: node scripts/victoryCheck.js <clip.json>");
  process.exit(2);
}

const clip = readClipFile(path);
const problems = victoryProblems(clip);
if (problems.length) {
  console.log(`${clip.name}: rejected`);
  for (const problem of problems) console.log(`- ${problem}`);
  process.exit(1);
}
console.log(`${clip.name}: passes the deterministic victory checks (${(clip.keyframes.at(-1).time).toFixed(2)}s)`);
