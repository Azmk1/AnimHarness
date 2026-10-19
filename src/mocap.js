// CMU mocap reader (Acclaim ASF skeleton + AMC motion): parses both text files and runs forward
// kinematics into per-frame global bone rotations, bone directions and joint positions.
// Nothing here knows about R15 - retarget.js maps these onto the rig. Angles are degrees in the files,
// radians here; lengths and positions stay in source units (the ASF's `:units length` multiplier is the
// same for both, so the retarget's one measured scale ratio cancels it out).

// How the format is read, verified numerically against CMU 02.asf (Day 12), not assumed:
// - `direction` is the bone's normalized direction in GLOBAL space, not the parent's frame; a child
//   joint sits at its parent's origin plus the parent's direction times the parent's length.
// - `axis` is the global-to-local offset of the bone's own frame, a rotation applied about global X,
//   then Y, then Z ("XYZ" token). The scream test: lfemur's axis (0 0 20) with direction
//   (0.34202, -0.939693, 0) leaves the bone at exactly (0, -1, 0) in its own frame - bones point down
//   their local -Y - and ltoes' axis (-90 0 20) with direction (0, 0, 1) does too.
// - AMC values are rotations about the bone's local frame, evaluated in the bone's declared dof order
//   (same "about X, then Y, then Z" convention), and are relative to the parent bone's current frame.
// - The root line is a global position (units) plus a global XYZ rotation, applied to the whole skeleton.

const DEG = Math.PI / 180;

// 3x3 rotations, row-major.
export const rotX = (a) => {
  const c = Math.cos(a), s = Math.sin(a);
  return [1, 0, 0, 0, c, -s, 0, s, c];
};
export const rotY = (a) => {
  const c = Math.cos(a), s = Math.sin(a);
  return [c, 0, s, 0, 1, 0, -s, 0, c];
};
export const rotZ = (a) => {
  const c = Math.cos(a), s = Math.sin(a);
  return [c, -s, 0, s, c, 0, 0, 0, 1];
};
export const IDENTITY3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const mul3 = (a, b) => {
  const out = new Array(9);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) out[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  }
  return out;
};
export const apply3 = (a, v) => [
  a[0] * v[0] + a[1] * v[1] + a[2] * v[2],
  a[3] * v[0] + a[4] * v[1] + a[5] * v[2],
  a[6] * v[0] + a[7] * v[1] + a[8] * v[2],
];
export const transpose3 = (a) => [a[0], a[3], a[6], a[1], a[4], a[7], a[2], a[5], a[8]];
export const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const length3 = (v) => Math.hypot(...v);
export const normalize3 = (v) => {
  const n = length3(v);
  if (n === 0) throw new Error("cannot normalize a zero vector");
  return [v[0] / n, v[1] / n, v[2] / n];
};
export const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// The order every rotation triple in this format uses: about X, then Y, then Z of the fixed frame.
export const eulerXyzOrder = (x, y, z) => mul3(mul3(rotZ(z), rotY(y)), rotX(x));

// Roblox's CFrame.Angles(x, y, z) is Rx*Ry*Rz, the order a Motion IR pose triple is written in.
export const rotationFromEuler = (x, y, z) => mul3(rotX(x), mul3(rotY(y), rotZ(z)));

// Shortest-arc rotation taking `from` to `to` (both unit). Leaves the twist about `to` undefined, which
// is what a direction-only match wants; callers that need a full rotation use eulerXyzOrder instead.
export function rotationFromTo(from, to) {
  const axis = cross3(from, to);
  const cos = Math.min(1, Math.max(-1, dot3(from, to)));
  const sin = length3(axis);
  if (sin < 1e-9) {
    if (cos > 0) return IDENTITY3;
    // Opposite directions: any perpendicular axis works, pick the least aligned world axis.
    const pick = Math.abs(from[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const perp = normalize3(cross3(from, pick));
    return axisAngleToMatrix(perp, Math.PI);
  }
  return axisAngleToMatrix([axis[0] / sin, axis[1] / sin, axis[2] / sin], Math.atan2(sin, cos));
}

export function axisAngleToMatrix([x, y, z], angle) {
  const c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
  return [
    t * x * x + c, t * x * y - s * z, t * x * z + s * y,
    t * x * y + s * z, t * y * y + c, t * y * z - s * x,
    t * x * z - s * y, t * y * z + s * x, t * z * z + c,
  ];
}

// Roblox's CFrame.Angles(x, y, z) is Rx*Ry*Rz, so a Motion IR pose triple is this decomposition.
export function eulerFromMatrix(m) {
  const y = Math.asin(Math.min(1, Math.max(-1, m[2])));
  if (Math.abs(m[2]) < 0.999999) return [Math.atan2(-m[5], m[8]), y, Math.atan2(-m[1], m[0])];
  return [Math.atan2(m[7], m[4]), y, 0];
}

// ---- ASF ----

export function parseAsf(text) {
  const bones = new Map();
  const order = [];
  const parent = new Map();
  let section = "";
  let current = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;
    if (line.startsWith(":")) {
      section = line.split(/\s+/)[0].toLowerCase();
      continue;
    }
    if (section === ":bonedata") {
      if (line === "begin") {
        current = { name: null, direction: null, length: 0, axis: [0, 0, 0], dof: [] };
        continue;
      }
      if (line === "end") {
        if (!current?.name) throw new Error("ASF: bone block without a name");
        bones.set(current.name, current);
        order.push(current.name);
        current = null;
        continue;
      }
      if (!current) continue;
      const [key, ...rest] = line.split(/\s+/);
      if (key === "name") current.name = rest[0];
      else if (key === "direction") current.direction = rest.slice(0, 3).map(Number);
      else if (key === "length") current.length = Number(rest[0]);
      else if (key === "axis") current.axis = rest.slice(0, 3).map(Number);
      else if (key === "dof") current.dof = rest;
      continue;
    }
    if (section === ":hierarchy") {
      if (line === "begin" || line === "end") continue;
      const [p, ...children] = line.split(/\s+/);
      for (const child of children) {
        if (parent.has(child)) throw new Error(`ASF: ${child} has two parents`);
        parent.set(child, p);
      }
    }
  }
  if (!bones.size) throw new Error("ASF: no bonedata section");
  for (const name of order) {
    const direction = bones.get(name).direction;
    if (!direction || direction.length !== 3 || !direction.every(Number.isFinite)) {
      throw new Error(`ASF: bone ${name} has no usable direction`);
    }
  }
  // Parents before children, so forward kinematics is a single pass.
  const sorted = [];
  const done = new Set();
  while (sorted.length < order.length) {
    const before = sorted.length;
    for (const name of order) {
      if (done.has(name)) continue;
      const p = parent.get(name);
      if (p === undefined || p === "root" || done.has(p)) {
        sorted.push(name);
        done.add(name);
      }
    }
    if (sorted.length === before) throw new Error(`ASF: hierarchy is not a tree (stuck at ${order.filter((n) => !done.has(n)).join(", ")})`);
  }
  return { bones, parent, order: sorted, root: { dof: ["tx", "ty", "tz", "rx", "ry", "rz"] } };
}

// ---- AMC ----

export function parseAmc(text) {
  const frames = [];
  let current = null;
  let degrees = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;
    if (line.startsWith(":")) {
      if (/degrees/i.test(line)) degrees = true;
      continue;
    }
    const parts = line.split(/\s+/);
    if (parts.length === 1 && /^\d+$/.test(parts[0])) {
      current = { index: Number(parts[0]), values: {} };
      frames.push(current);
      continue;
    }
    if (!current) continue;
    if (Object.hasOwn(current.values, parts[0])) throw new Error(`AMC: frame ${current.index} repeats ${parts[0]}`);
    current.values[parts[0]] = parts.slice(1).map(Number);
  }
  if (!frames.length) throw new Error("AMC: no frames");
  return { frames, degrees };
}

// ---- forward kinematics ----

// Returns { bones: {name -> {parent, direction, length, axisMatrix, dof}}, frames: [{ root, rotations,
// directions, positions }] }. `directions[name]` is the bone's unit direction in global space,
// `positions[name]` its origin (its parent's tip).
export function readMocap(asfText, amcText) {
  const asf = parseAsf(asfText);
  const { frames, degrees } = parseAmc(amcText);
  const scale = degrees ? DEG : 1;
  const rest = new Map();
  for (const name of asf.order) {
    const bone = asf.bones.get(name);
    const parentName = asf.parent.get(name);
    const parentFrame = parentName === "root" ? IDENTITY3 : rest.get(parentName).axisMatrix;
    const axisMatrix = eulerXyzOrder(...bone.axis.map((a) => a * scale));
    rest.set(name, {
      parent: parentName,
      axisMatrix,
      // The bone's direction in its own frame; unchanged by the parent's frame, unlike the global one.
      localDirection: apply3(transpose3(axisMatrix), normalize3(bone.direction)),
      localFrame: mul3(transpose3(parentFrame), axisMatrix),
      length: bone.length,
    });
  }

  const out = frames.map((frame) => {
    const values = frame.values;
    if (!values.root || values.root.length !== 6) throw new Error(`AMC: frame ${frame.index} has no 6-value root line`);
    const rootRotation = eulerXyzOrder(values.root[3] * scale, values.root[4] * scale, values.root[5] * scale);
    const rotations = { root: rootRotation };
    const directions = {};
    const positions = {};
    for (const name of asf.order) {
      const info = rest.get(name);
      const parentName = info.parent;
      const parentRotation = parentName === "root" ? rootRotation : rotations[parentName];
      const dof = asf.bones.get(name).dof;
      const raw = values[name] ?? [];
      if (raw.length !== dof.length) {
        throw new Error(`AMC: frame ${frame.index} has ${raw.length} values for ${name}, its ASF declares ${dof.length} (${dof.join(" ") || "none"})`);
      }
      const angles = { rx: 0, ry: 0, rz: 0 };
      dof.forEach((token, i) => {
        if (!(token in angles)) throw new Error(`AMC: bone ${name} declares unsupported dof ${token}`);
        angles[token] = raw[i] * scale;
      });
      const animated = eulerXyzOrder(angles.rx, angles.ry, angles.rz);
      rotations[name] = mul3(mul3(parentRotation, info.localFrame), animated);
      directions[name] = apply3(rotations[name], info.localDirection);
      const parentOrigin = parentName === "root" ? values.root.slice(0, 3).map((v) => v) : positions[parentName];
      const parentInfo = parentName === "root" ? null : rest.get(parentName);
      positions[name] = parentInfo
        ? parentOrigin.map((v, i) => v + directions[parentName][i] * parentInfo.length)
        : [...parentOrigin];
    }
    return { index: frame.index, root: { position: values.root.slice(0, 3), rotation: rootRotation }, rotations, directions, positions };
  });

  return { asf: { bones: asf.bones, parent: asf.parent, order: asf.order, rest }, frames: out };
}
