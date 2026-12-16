"use client";

import React, { useEffect, useRef } from "react";

export type CosmosBeat =
  | "loader"
  | "wipe"
  | "hero"
  | "activating"
  | "rings"
  | "guardian"
  | "caregiver"
  | "handoff";

interface CyeraCosmosCanvasProps {
  beat: CosmosBeat;
  reducedMotion: boolean;
  paused: boolean;
  exploreHovered: boolean;
  forcedBeat: boolean;
  pointerRef: React.MutableRefObject<{ x: number; y: number }>;
  onPodHover?: (hovered: boolean) => void;
}

type Vec3 = [number, number, number];

interface MeshDef {
  verts: Vec3[];
  faces: number[][];
}

interface FloatingMesh {
  kind: "dodeca" | "octa" | "hexrod" | "cube" | "rock";
  mesh: MeshDef;
  xFrac: number;
  yFrac: number;
  depth: number; // parallax & scale factor (0.25 = far, 1.25 = foreground)
  radius: number; // relative to min(vw, vh) or vw
  rot: Vec3;
  rotSpeed: Vec3;
  bobAmp: number;
  bobFreq: number;
  phase: number;
  palette: [string, string, string]; // [lit, mid, shadow]
  rimStroke?: string;
  foreground?: boolean;
  mobileHide?: boolean;
}

interface OrbitStar {
  x: number;
  y: number;
  r: number;
  alpha: number;
  twinklePhase: number;
  twinkleSpeed: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mixRgb(
  c1: [number, number, number],
  c2: [number, number, number],
  t: number
): string {
  const k = clamp(t, 0, 1);
  return `rgb(${Math.round(lerp(c1[0], c2[0], k))},${Math.round(lerp(c1[1], c2[1], k))},${Math.round(lerp(c1[2], c2[2], k))})`;
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function rotateXYZ(v: Vec3, rx: number, ry: number, rz: number): Vec3 {
  let [x, y, z] = v;
  // X
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  let ny = y * cx - z * sx;
  let nz = y * sx + z * cx;
  y = ny;
  z = nz;
  // Y
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const nx = x * cy + z * sy;
  nz = -x * sy + z * cy;
  x = nx;
  z = nz;
  // Z
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  const fx = x * cz - y * sz;
  ny = x * sz + y * cz;
  return [fx, ny, z];
}

// ---------------------------------------------------------------------------
// True 3D Polyhedra Mesh Generators
// ---------------------------------------------------------------------------

function createDodecahedron(): MeshDef {
  const phi = (1 + Math.sqrt(5)) / 2;
  const inv = 1 / phi;
  const raw: Vec3[] = [
    [-1, -1, -1], [-1, -1, 1], [-1, 1, -1], [-1, 1, 1],
    [1, -1, -1], [1, -1, 1], [1, 1, -1], [1, 1, 1],
    [0, -inv, -phi], [0, -inv, phi], [0, inv, -phi], [0, inv, phi],
    [-inv, -phi, 0], [-inv, phi, 0], [inv, -phi, 0], [inv, phi, 0],
    [-phi, 0, -inv], [phi, 0, -inv], [-phi, 0, inv], [phi, 0, inv],
  ];
  const verts = raw.map(normalize);
  const faces = [
    [0, 8, 4, 14, 12], [0, 12, 1, 18, 16], [0, 16, 2, 10, 8],
    [7, 11, 3, 13, 15], [7, 15, 6, 17, 19], [7, 19, 5, 9, 11],
    [1, 9, 5, 14, 12], [1, 18, 3, 11, 9], [2, 16, 18, 3, 13],
    [2, 13, 15, 6, 10], [4, 8, 10, 6, 17], [4, 17, 19, 5, 14],
  ];
  // Ensure outward-facing winding order
  const oriented = faces.map((f) => {
    const a = verts[f[0]];
    const b = verts[f[1]];
    const c = verts[f[2]];
    const n = cross(sub(b, a), sub(c, a));
    const center: Vec3 = [
      f.reduce((s, i) => s + verts[i][0], 0) / f.length,
      f.reduce((s, i) => s + verts[i][1], 0) / f.length,
      f.reduce((s, i) => s + verts[i][2], 0) / f.length,
    ];
    return dot(n, center) < 0 ? [...f].reverse() : f;
  });
  return { verts, faces: oriented };
}

function createOctahedron(stretchY = 1.45): MeshDef {
  const verts: Vec3[] = [
    [0, stretchY, 0],
    [0, -stretchY, 0],
    [0.85, 0, 0],
    [0, 0, 0.85],
    [-0.85, 0, 0],
    [0, 0, -0.85],
  ];
  const faces = [
    [0, 2, 3], [0, 3, 4], [0, 4, 5], [0, 5, 2],
    [1, 3, 2], [1, 4, 3], [1, 5, 4], [1, 2, 5],
  ];
  const oriented = faces.map((f) => {
    const a = verts[f[0]];
    const b = verts[f[1]];
    const c = verts[f[2]];
    const n = cross(sub(b, a), sub(c, a));
    const center: Vec3 = [
      (a[0] + b[0] + c[0]) / 3,
      (a[1] + b[1] + c[1]) / 3,
      (a[2] + b[2] + c[2]) / 3,
    ];
    return dot(n, center) < 0 ? [...f].reverse() : f;
  });
  return { verts, faces: oriented };
}

function createHexCrystalRod(length = 2.4, radius = 0.44): MeshDef {
  const verts: Vec3[] = [];
  const half = length * 0.5;
  const tip = half + radius * 0.85;
  verts.push([0, tip, 0]); // 0 top tip
  verts.push([0, -tip, 0]); // 1 bottom tip
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    verts.push([Math.cos(ang) * radius, half, Math.sin(ang) * radius]); // 2..7 top ring
  }
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    verts.push([Math.cos(ang) * radius, -half, Math.sin(ang) * radius]); // 8..13 bottom ring
  }
  const faces: number[][] = [];
  for (let i = 0; i < 6; i++) {
    const next = (i + 1) % 6;
    faces.push([0, 2 + next, 2 + i]);
    faces.push([2 + i, 2 + next, 8 + next, 8 + i]);
    faces.push([1, 8 + i, 8 + next]);
  }
  const oriented = faces.map((f) => {
    const a = verts[f[0]];
    const b = verts[f[1]];
    const c = verts[f[2]];
    const n = cross(sub(b, a), sub(c, a));
    const center: Vec3 = [
      f.reduce((s, idx) => s + verts[idx][0], 0) / f.length,
      f.reduce((s, idx) => s + verts[idx][1], 0) / f.length,
      f.reduce((s, idx) => s + verts[idx][2], 0) / f.length,
    ];
    return dot(n, center) < 0 ? [...f].reverse() : f;
  });
  return { verts, faces: oriented };
}

function createPrismSlab(sx = 0.9, sy = 0.72, sz = 0.46): MeshDef {
  const verts: Vec3[] = [
    [-sx, -sy, -sz], [sx, -sy, -sz], [sx, sy, -sz], [-sx, sy, -sz],
    [-sx, -sy, sz], [sx, -sy, sz], [sx, sy, sz], [-sx, sy, sz],
  ];
  const faces = [
    [4, 5, 6, 7], [1, 0, 3, 2], [0, 4, 7, 3],
    [5, 1, 2, 6], [3, 7, 6, 2], [0, 1, 5, 4],
  ];
  const oriented = faces.map((f) => {
    const a = verts[f[0]];
    const b = verts[f[1]];
    const c = verts[f[2]];
    const n = cross(sub(b, a), sub(c, a));
    const center: Vec3 = [
      f.reduce((s, idx) => s + verts[idx][0], 0) / f.length,
      f.reduce((s, idx) => s + verts[idx][1], 0) / f.length,
      f.reduce((s, idx) => s + verts[idx][2], 0) / f.length,
    ];
    return dot(n, center) < 0 ? [...f].reverse() : f;
  });
  return { verts, faces: oriented };
}

function createCraggyRock(seed: number): MeshDef {
  const phi = (1 + Math.sqrt(5)) / 2;
  const baseVerts: Vec3[] = [
    [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
    [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
    [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1],
  ];
  const verts = baseVerts.map((v, i) => {
    const n = normalize(v);
    const jitter = 0.74 + 0.42 * Math.abs(Math.sin(seed * 19.3 + i * 7.13));
    const squashX = 1.0 + 0.18 * Math.cos(seed * 3.7);
    const squashY = 0.85 + 0.22 * Math.sin(seed * 5.1);
    return [n[0] * jitter * squashX, n[1] * jitter * squashY, n[2] * jitter] as Vec3;
  });
  const faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  const oriented = faces.map((f) => {
    const a = verts[f[0]];
    const b = verts[f[1]];
    const c = verts[f[2]];
    const n = cross(sub(b, a), sub(c, a));
    const center: Vec3 = [
      (a[0] + b[0] + c[0]) / 3,
      (a[1] + b[1] + c[1]) / 3,
      (a[2] + b[2] + c[2]) / 3,
    ];
    return dot(n, center) < 0 ? [...f].reverse() : f;
  });
  return { verts, faces: oriented };
}

const DODECA = createDodecahedron();
const OCTA = createOctahedron(1.55);
const HEXROD = createHexCrystalRod(2.5, 0.36);
const SHORTROD = createHexCrystalRod(1.75, 0.42);
const LIME_SLAB = createPrismSlab(0.95, 0.72, 0.38);

function buildSceneMeshes(): FloatingMesh[] {
  return [
    // Background / mid dark obsidian boulders (matching Cyera 00:41, 00:45, 00:49, 00:52)
    {
      kind: "rock",
      mesh: createCraggyRock(1.1),
      xFrac: 0.61,
      yFrac: 0.055,
      depth: 0.45,
      radius: 0.058,
      rot: [0.4, 0.8, 0.2],
      rotSpeed: [0.06, 0.09, 0.03],
      bobAmp: 4,
      bobFreq: 0.42,
      phase: 0.5,
      palette: ["#3B1259", "#24073B", "#160326"],
      mobileHide: true,
    },
    {
      kind: "rock",
      mesh: createCraggyRock(2.4),
      xFrac: 0.905,
      yFrac: 0.05,
      depth: 0.55,
      radius: 0.056,
      rot: [1.1, 0.2, 0.6],
      rotSpeed: [0.04, -0.07, 0.04],
      bobAmp: 5,
      bobFreq: 0.38,
      phase: 1.4,
      palette: ["#3D135C", "#24073B", "#150325"],
    },
    {
      kind: "rock",
      mesh: createCraggyRock(3.7),
      xFrac: 0.925,
      yFrac: 0.195,
      depth: 0.62,
      radius: 0.025,
      rot: [0.2, 1.5, 0.9],
      rotSpeed: [-0.08, 0.1, 0.05],
      bobAmp: 6,
      bobFreq: 0.55,
      phase: 2.1,
      palette: ["#441566", "#270840", "#170328"],
      mobileHide: true,
    },
    {
      kind: "rock",
      mesh: createCraggyRock(4.9),
      xFrac: 0.445,
      yFrac: 0.22,
      depth: 0.38,
      radius: 0.028,
      rot: [0.9, 0.6, 1.2],
      rotSpeed: [0.07, 0.08, -0.04],
      bobAmp: 5,
      bobFreq: 0.48,
      phase: 0.8,
      palette: ["#8B46BF", "#531C7D", "#2E094B"],
      mobileHide: true,
    },
    {
      kind: "rock",
      mesh: createCraggyRock(5.3),
      xFrac: 0.905,
      yFrac: 0.565,
      depth: 0.52,
      radius: 0.015,
      rot: [1.3, 0.4, 0.5],
      rotSpeed: [0.12, 0.09, 0.06],
      bobAmp: 5,
      bobFreq: 0.6,
      phase: 3.1,
      palette: ["#8B48C2", "#541E82", "#2C0949"],
      mobileHide: true,
    },
    {
      kind: "rock",
      mesh: createCraggyRock(6.6),
      xFrac: 0.76,
      yFrac: 0.715,
      depth: 0.75,
      radius: 0.046,
      rot: [0.5, 1.9, 0.3],
      rotSpeed: [0.05, -0.06, 0.03],
      bobAmp: 6,
      bobFreq: 0.44,
      phase: 2.6,
      palette: ["#3E145E", "#26073E", "#160326"],
    },
    {
      kind: "rock",
      mesh: createCraggyRock(7.8),
      xFrac: 0.64,
      yFrac: 0.825,
      depth: 0.6,
      radius: 0.017,
      rot: [0.6, 0.7, 1.4],
      rotSpeed: [0.09, 0.11, -0.05],
      bobAmp: 4,
      bobFreq: 0.52,
      phase: 4.0,
      palette: ["#9D5AD2", "#612590", "#350C56"],
      mobileHide: true,
    },
    {
      kind: "rock",
      mesh: createCraggyRock(8.2),
      xFrac: 0.365,
      yFrac: 0.865,
      depth: 0.92,
      radius: 0.064,
      rot: [0.8, 0.3, 0.5],
      rotSpeed: [0.04, 0.06, -0.02],
      bobAmp: 5,
      bobFreq: 0.36,
      phase: 1.9,
      palette: ["#361053", "#220638", "#140222"],
    },
    // Mid-plane luminous pink/lavender crystals
    {
      kind: "octa",
      mesh: OCTA,
      xFrac: 0.34,
      yFrac: 0.255,
      depth: 0.58,
      radius: 0.013,
      rot: [0.4, 0.8, 0.9],
      rotSpeed: [0.35, 0.52, 0.25],
      bobAmp: 9,
      bobFreq: 0.78,
      phase: 0.4,
      palette: ["#F9C9FF", "#DF8DFF", "#9F48D4"],
      mobileHide: true,
    },
    {
      kind: "hexrod",
      mesh: HEXROD,
      xFrac: 0.48,
      yFrac: 0.295,
      depth: 0.68,
      radius: 0.017,
      rot: [0.7, 0.5, 1.15],
      rotSpeed: [0.22, 0.44, 0.32],
      bobAmp: 10,
      bobFreq: 0.68,
      phase: 1.8,
      palette: ["#FAD3FF", "#E495FF", "#A752DA"],
    },
    {
      kind: "hexrod",
      mesh: HEXROD,
      xFrac: 0.845,
      yFrac: 0.65,
      depth: 0.78,
      radius: 0.021,
      rot: [0.5, 1.1, 0.45],
      rotSpeed: [-0.26, 0.38, 0.24],
      bobAmp: 12,
      bobFreq: 0.62,
      phase: 3.3,
      palette: ["#FBE0FF", "#E5B4FF", "#AB6DE0"],
    },
    {
      kind: "cube",
      mesh: LIME_SLAB,
      xFrac: 0.718,
      yFrac: 0.215,
      depth: 0.74,
      radius: 0.017,
      rot: [0.7, 0.9, 0.4],
      rotSpeed: [0.38, 0.55, 0.28],
      bobAmp: 11,
      bobFreq: 0.72,
      phase: 2.2,
      palette: ["#D8FF9B", "#B7F96A", "#82D73F"],
    },
    // Foreground depth crystals (subtle depth pass, safely positioned)
    {
      kind: "hexrod",
      mesh: SHORTROD,
      xFrac: 0.325,
      yFrac: 0.635,
      depth: 1.08,
      radius: 0.019,
      rot: [0.9, 0.4, 0.65],
      rotSpeed: [0.28, -0.45, 0.35],
      bobAmp: 14,
      bobFreq: 0.64,
      phase: 0.9,
      palette: ["#FBE1FF", "#DDA9FF", "#9B58CF"],
      foreground: true,
    },
    // Signature Foreground Spinning Electric-Lime Dodecahedron (bottom-left, 00:41-00:49)
    {
      kind: "dodeca",
      mesh: DODECA,
      xFrac: 0.168,
      yFrac: 0.915,
      depth: 1.18,
      radius: 0.056,
      rot: [0.5, 0.4, 0.25],
      rotSpeed: [0.24, 0.36, 0.16],
      bobAmp: 10,
      bobFreq: 0.48,
      phase: 1.1,
      palette: ["#D6FF96", "#BBFA6F", "#8CDE44"],
      foreground: true,
    },
  ];
}

function buildStars(): OrbitStar[] {
  const stars: OrbitStar[] = [];
  for (let i = 0; i < 65; i++) {
    const s1 = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    const s2 = Math.sin(i * 269.5 + 183.3) * 43758.5453;
    const s3 = Math.sin(i * 419.2 + 97.1) * 43758.5453;
    stars.push({
      x: s1 - Math.floor(s1),
      y: s2 - Math.floor(s2),
      r: 0.6 + (s3 - Math.floor(s3)) * 1.4,
      alpha: 0.14 + ((i * 37) % 100) / 280,
      twinklePhase: i * 1.3,
      twinkleSpeed: 0.8 + (i % 7) * 0.25,
    });
  }
  return stars;
}

// Create cached tileable fine risograph film grain offscreen canvas
function createGrainPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (typeof document === "undefined") return null;
  const tile = document.createElement("canvas");
  tile.width = 180;
  tile.height = 180;
  const gctx = tile.getContext("2d");
  if (!gctx) return null;
  const img = gctx.createImageData(180, 180);
  const data = img.data;
  let seed = 133791;
  for (let i = 0; i < data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const val = (seed >>> 24) & 255;
    data[i] = val;
    data[i + 1] = val;
    data[i + 2] = val;
    data[i + 3] = val > 128 ? 22 : 16;
  }
  gctx.putImageData(img, 0, 0);
  return ctx.createPattern(tile, "repeat");
}

function draw3DMesh(
  ctx: CanvasRenderingContext2D,
  mesh: MeshDef,
  cx: number,
  cy: number,
  scale: number,
  rot: Vec3,
  lightDir: Vec3,
  palette: [string, string, string],
  inkColor: string,
  lineWidth: number,
  alpha = 1
) {
  if (alpha <= 0.01) return;
  const transformed: Vec3[] = mesh.verts.map((v) => rotateXYZ(v, rot[0], rot[1], rot[2]));

  const fov = 4.2;
  const proj: [number, number, number][] = transformed.map(([x, y, z]) => {
    const persp = fov / (fov - z * 0.45);
    return [cx + x * scale * persp, cy - y * scale * persp, z];
  });

  const drawFaces: { idx: number[]; avgZ: number; shade: number }[] = [];

  for (const f of mesh.faces) {
    const a = transformed[f[0]];
    const b = transformed[f[1]];
    const c = transformed[f[2]];
    const n = normalize(cross(sub(b, a), sub(c, a)));
    // Camera looks toward -Z (viewer at +Z)
    if (n[2] <= -0.08) continue;

    // 2D screen-space signed area back-face verification
    const p0 = proj[f[0]];
    const p1 = proj[f[1]];
    const p2 = proj[f[2]];
    const cross2d = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]);
    if (cross2d > 0) continue;

    const avgZ = f.reduce((s, i) => s + transformed[i][2], 0) / f.length;
    const ndl = dot(n, lightDir);
    drawFaces.push({ idx: f, avgZ, shade: ndl });
  }

  drawFaces.sort((u, v) => u.avgZ - v.avgZ);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = inkColor;
  ctx.lineWidth = lineWidth;

  for (const face of drawFaces) {
    const fill =
      face.shade > 0.34 ? palette[0] : face.shade > -0.18 ? palette[1] : palette[2];
    ctx.beginPath();
    face.idx.forEach((vi, i) => {
      const [px, py] = proj[vi];
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (lineWidth > 0) {
      ctx.stroke();
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Moebius Cel-Shaded 3D Spherical Care Pod (Crisp terminator + 4 rounded ports)
// ---------------------------------------------------------------------------

function drawCelShadedPod(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  yaw: number,
  pitch: number,
  roll: number,
  warmMix: number,
  glowBoost: number,
  alpha: number
) {
  if (alpha <= 0.01 || r < 8) return;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.rotate(roll);

  // Subtle atmospheric backlight glow behind pod
  const auraR = r * (1.42 + glowBoost * 0.2);
  const aura = ctx.createRadialGradient(0, 0, r * 0.62, 0, 0, auraR);
  aura.addColorStop(0, mixRgb([214, 146, 255], [255, 178, 114], warmMix));
  aura.addColorStop(0.6, mixRgb([138, 62, 186], [255, 118, 42], warmMix));
  aura.addColorStop(1, "rgba(138, 62, 186, 0)");
  ctx.save();
  ctx.globalAlpha = alpha * (0.26 + glowBoost * 0.16);
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, auraR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);

  // Spherical projection: lat in [-PI/2, PI/2] (+ = down), lon in [-PI, PI]
  const proj = (lat: number, lon: number, rad = r): [number, number, number] => {
    const cl = Math.cos(lat);
    const x0 = cl * Math.sin(lon);
    const y0 = Math.sin(lat);
    const z0 = cl * Math.cos(lon);
    const x1 = x0 * cosY + z0 * sinY;
    const z1 = -x0 * sinY + z0 * cosY;
    const y2 = y0 * cosP - z1 * sinP;
    const z2 = y0 * sinP + z1 * cosP;
    return [x1 * rad, y2 * rad, z2];
  };

  const inkColor = mixRgb([32, 6, 54], [96, 30, 6], warmMix);
  const seamColor = mixRgb([68, 22, 108], [138, 48, 12], warmMix);
  const litShell = mixRgb([228, 184, 255], [255, 224, 194], warmMix);
  const midShell = mixRgb([206, 152, 248], [255, 176, 118], warmMix);
  const shadowShell = mixRgb([144, 72, 198], [234, 96, 26], warmMix);
  const deepShadow = mixRgb([102, 42, 152], [186, 62, 6], warmMix);

  // Clip interior to perfect sphere circle
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();

  // Base lit shell (subtle warm-lavender gradient)
  const litGrad = ctx.createRadialGradient(-r * 0.35, r * 0.25, r * 0.1, 0, 0, r * 1.15);
  litGrad.addColorStop(0, litShell);
  litGrad.addColorStop(0.75, midShell);
  litGrad.addColorStop(1, mixRgb([184, 118, 238], [248, 134, 62], warmMix));
  ctx.fillStyle = litGrad;
  ctx.fillRect(-r - 2, -r - 2, r * 2 + 4, r * 2 + 4);

  // Authentic Cyera crisp cel-shaded shadow band (light from lower-left -> shadow covers upper-right arc!)
  ctx.save();
  ctx.beginPath();
  // Build crisp terminator curve across the sphere facing upper-right light shadow
  ctx.moveTo(-r * 0.85, -r * 0.92);
  ctx.bezierCurveTo(-r * 0.05, -r * 0.88, r * 0.72, -r * 0.25, r * 0.62, r * 0.88);
  ctx.lineTo(r * 1.3, r * 1.3);
  ctx.lineTo(r * 1.3, -r * 1.3);
  ctx.lineTo(-r * 1.2, -r * 1.3);
  ctx.closePath();
  ctx.fillStyle = shadowShell;
  ctx.fill();

  // Deeper shadow rim along top-right outer edge
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.05);
  ctx.bezierCurveTo(r * 0.52, -r * 0.75, r * 0.92, -r * 0.18, r * 0.85, r * 0.72);
  ctx.lineTo(r * 1.3, r * 1.3);
  ctx.lineTo(r * 1.3, -r * 1.3);
  ctx.closePath();
  ctx.fillStyle = deepShadow;
  ctx.globalAlpha = alpha * 0.45;
  ctx.fill();
  ctx.restore();

  // Architectural latitude & longitude hull panel seams
  const strokeLatArc = (lat: number, lonStart: number, lonEnd: number, lw: number, color = seamColor) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.lineCap = "round";
    let drawing = false;
    ctx.beginPath();
    const steps = 64;
    for (let i = 0; i <= steps; i++) {
      const lon = lerp(lonStart, lonEnd, i / steps);
      const [px, py, pz] = proj(lat, lon);
      if (pz >= -0.02) {
        if (!drawing) {
          ctx.moveTo(px, py);
          drawing = true;
        } else {
          ctx.lineTo(px, py);
        }
      } else {
        drawing = false;
      }
    }
    ctx.stroke();
  };

  const strokeLonArc = (lon: number, latStart: number, latEnd: number, lw: number, color = seamColor) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.lineCap = "round";
    let drawing = false;
    ctx.beginPath();
    const steps = 24;
    for (let i = 0; i <= steps; i++) {
      const lat = lerp(latStart, latEnd, i / steps);
      const [px, py, pz] = proj(lat, lon);
      if (pz >= -0.02) {
        if (!drawing) {
          ctx.moveTo(px, py);
          drawing = true;
        } else {
          ctx.lineTo(px, py);
        }
      } else {
        drawing = false;
      }
    }
    ctx.stroke();
  };

  // Top dome collar seams + double lower equatorial bands (matching Cyera 00:45 / 00:49 / 00:52)
  const lwBase = Math.max(1.15, r * 0.011);
  strokeLatArc(-0.82, -Math.PI, Math.PI, lwBase * 0.9);
  strokeLatArc(-0.58, -Math.PI, Math.PI, lwBase * 1.05);
  strokeLatArc(0.41, -Math.PI, Math.PI, lwBase * 1.15);
  strokeLatArc(0.51, -Math.PI, Math.PI, lwBase * 1.0);
  strokeLatArc(0.65, -Math.PI, Math.PI, lwBase * 0.9);

  // Vertical hull panel ribs along lower hemisphere & top crown
  for (const lon of [-Math.PI * 0.75, -Math.PI * 0.25, Math.PI * 0.25, Math.PI * 0.75]) {
    strokeLonArc(lon, 0.51, 1.18, lwBase * 0.9);
    strokeLonArc(lon + 0.35, -1.15, -0.58, lwBase * 0.85);
  }

  // Iconic Cobalt-Indigo Recessed Base Ring at South Pole (00:45 / 00:49 / 00:52)
  const [bx, by, bz] = proj(1.22, 0);
  if (bz > -0.85) {
    const basePts: [number, number][] = [];
    for (let i = 0; i <= 36; i++) {
      const ang = (i / 36) * Math.PI * 2;
      const [px, py] = proj(1.18, ang);
      basePts.push([px, py]);
    }
    ctx.beginPath();
    basePts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = mixRgb([76, 68, 178], [186, 64, 12], warmMix);
    ctx.fill();
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = lwBase * 1.2;
    ctx.stroke();

    // Inner bright lip on base ring
    const lipPts: [number, number][] = [];
    for (let i = 0; i <= 36; i++) {
      const ang = (i / 36) * Math.PI * 2;
      const [px, py] = proj(1.32, ang);
      lipPts.push([px, py]);
    }
    ctx.beginPath();
    lipPts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = mixRgb([214, 174, 252], [255, 206, 166], warmMix);
    ctx.fill();
    ctx.stroke();
    void bx;
    void by;
  }

  // 4 Panoramic Rounded-Rectangle Recessed Viewports around Equator
  const drawRoundedSphericalViewport = (
    lonCenter: number,
    halfLon: number,
    latCenter: number,
    halfLat: number,
    isHeroFront: boolean
  ) => {
    // Check visibility of viewport center
    const [, , cz] = proj(latCenter, lonCenter);
    if (cz < -0.25) return;

    // Sample superellipse (rounded rectangle!) perimeter in (lon, lat) space
    const nPts = 48;
    const power = 5.2; // crisp rounded rectangle corners matching Cyera pod windows!
    const sampleSuper = (scaleLon: number, scaleLat: number, radMult: number) => {
      const pts: [number, number, number][] = [];
      for (let i = 0; i < nPts; i++) {
        const theta = (i / nPts) * Math.PI * 2;
        const ct = Math.cos(theta);
        const st = Math.sin(theta);
        const u = Math.sign(ct) * Math.pow(Math.abs(ct), 2 / power);
        const v = Math.sign(st) * Math.pow(Math.abs(st), 2 / power);
        pts.push(proj(latCenter + v * scaleLat, lonCenter + u * scaleLon, r * radMult));
      }
      return pts;
    };

    const outerRim = sampleSuper(halfLon * 1.07, halfLat * 1.09, 0.996);
    const glassPts = sampleSuper(halfLon, halfLat, 0.992);

    // Count front-facing points
    const frontCount = glassPts.filter((p) => p[2] > -0.04).length;
    if (frontCount < 6) return;

    // Outer recessed metallic frame bevel
    ctx.save();
    ctx.beginPath();
    outerRim.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.closePath();
    ctx.fillStyle = mixRgb([180, 118, 232], [244, 146, 82], warmMix);
    ctx.fill();
    ctx.strokeStyle = seamColor;
    ctx.lineWidth = lwBase * 0.95;
    ctx.stroke();

    // Inner recessed glass cavity (stored in Path2D so inner reflections never overwrite stroke!)
    const glassPath = new Path2D();
    glassPts.forEach(([px, py], i) => (i === 0 ? glassPath.moveTo(px, py) : glassPath.lineTo(px, py)));
    glassPath.closePath();

    // Compute bounds for gradient
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [px, py] of glassPts) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }

    const glassGrad = ctx.createLinearGradient(minX, maxY, maxX, minY);
    glassGrad.addColorStop(0, mixRgb([138, 52, 204], [255, 134, 62], warmMix));
    glassGrad.addColorStop(0.45, mixRgb([86, 22, 142], [214, 72, 14], warmMix));
    glassGrad.addColorStop(1, mixRgb([46, 8, 86], [142, 34, 4], warmMix));
    ctx.fillStyle = glassGrad;
    ctx.fill(glassPath);

    // Clip inside visor glass for dual diagonal cel reflections + Shongi heart glint
    ctx.save();
    ctx.clip(glassPath);

    // Wide diagonal translucent lilac reflection stripe (Cyera signature glass sheen!)
    const w = maxX - minX;
    const h = maxY - minY;
    ctx.fillStyle = mixRgb([212, 152, 255], [255, 222, 190], warmMix);
    ctx.globalAlpha = alpha * 0.34;
    ctx.beginPath();
    ctx.moveTo(minX - w * 0.08, minY - h * 0.15);
    ctx.lineTo(minX + w * 0.28, minY - h * 0.15);
    ctx.lineTo(minX + w * 0.66, maxY + h * 0.15);
    ctx.lineTo(minX + w * 0.28, maxY + h * 0.15);
    ctx.closePath();
    ctx.fill();

    // Second narrow crisp specular highlight band right beside it (visible in t_44_0, t_47_4, 00_52!)
    ctx.globalAlpha = alpha * 0.26;
    ctx.beginPath();
    ctx.moveTo(minX + w * 0.38, minY - h * 0.15);
    ctx.lineTo(minX + w * 0.49, minY - h * 0.15);
    ctx.lineTo(minX + w * 0.86, maxY + h * 0.15);
    ctx.lineTo(minX + w * 0.75, maxY + h * 0.15);
    ctx.closePath();
    ctx.fill();

    // Subtle warm heart glint on the hero primary visor (Shongi emotional signature)
    if (isHeroFront && cz > 0.25) {
      const [hx, hy] = proj(latCenter - 0.03, lonCenter + 0.04, r * 0.99);
      const hs = r * 0.072 * clamp(cz, 0.4, 1);
      ctx.globalAlpha = alpha * (0.46 + glowBoost * 0.28);
      ctx.fillStyle = mixRgb([246, 214, 255], [255, 246, 228], warmMix);
      ctx.beginPath();
      ctx.moveTo(hx, hy + hs * 0.74);
      ctx.bezierCurveTo(hx - hs, hy + hs * 0.12, hx - hs, hy - hs * 0.68, hx, hy - hs * 0.22);
      ctx.bezierCurveTo(hx + hs, hy - hs * 0.68, hx + hs, hy + hs * 0.12, hx, hy + hs * 0.74);
      ctx.fill();
    }

    ctx.restore();

    // Crisp inner visor ink border traced strictly on glassPath!
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = lwBase * 1.45;
    ctx.stroke(glassPath);
    ctx.restore();
  };

  // 4 viewports spaced evenly around the sphere's equator
  const ports = [
    { lon: 0, hLon: 0.48, hero: true },
    { lon: Math.PI * 0.5, hLon: 0.42, hero: false },
    { lon: Math.PI, hLon: 0.46, hero: false },
    { lon: -Math.PI * 0.5, hLon: 0.42, hero: false },
  ];
  // Painter-sort viewports by facing depth so frontmost renders cleanly
  ports
    .map((p) => ({ ...p, z: proj(-0.04, p.lon)[2] }))
    .sort((a, b) => a.z - b.z)
    .forEach((p) => drawRoundedSphericalViewport(p.lon, p.hLon, -0.06, 0.28, p.hero));

  // Subtle top-left rim light sheen along the sphere edge
  ctx.save();
  ctx.strokeStyle = mixRgb([250, 232, 255], [255, 242, 224], warmMix);
  ctx.globalAlpha = alpha * 0.42;
  ctx.lineWidth = Math.max(1.8, r * 0.018);
  ctx.beginPath();
  ctx.arc(0, 0, r - 2.2, Math.PI * 0.62, Math.PI * 1.24);
  ctx.stroke();
  ctx.restore();

  ctx.restore(); // end sphere clip

  // Crisp comic-ink outer silhouette outline
  ctx.strokeStyle = inkColor;
  ctx.lineWidth = Math.max(1.8, r * 0.016);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Illustrated Cel-Shaded Environment Layers (Planet Rim + Canyon Cliffs)
// ---------------------------------------------------------------------------

function drawCelPlanetHorizon(
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  px: number,
  py: number,
  warmMix: number,
  alpha: number
) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(px, py);

  const ink = mixRgb([26, 4, 44], [118, 42, 10], warmMix);
  const w = vw;
  const h = vh;

  // Outer planetary atmosphere highlight rim (scalloped ridge silhouette like 00:41-00:52)
  ctx.beginPath();
  ctx.moveTo(-w * 0.06, h * 0.72);
  ctx.bezierCurveTo(w * 0.14, h * 0.67, w * 0.34, h * 0.73, w * 0.47, h * 1.04);
  ctx.lineTo(-w * 0.06, h * 1.06);
  ctx.closePath();
  ctx.fillStyle = mixRgb([180, 108, 234], [255, 194, 146], warmMix);
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Band 2: Rich mid-bright violet terrain ridges
  ctx.beginPath();
  ctx.moveTo(-w * 0.06, h * 0.76);
  ctx.bezierCurveTo(w * 0.12, h * 0.71, w * 0.31, h * 0.79, w * 0.425, h * 1.05);
  ctx.lineTo(-w * 0.06, h * 1.06);
  ctx.closePath();
  ctx.fillStyle = mixRgb([124, 50, 178], [244, 134, 68], warmMix);
  ctx.fill();
  ctx.stroke();

  // Organic scalloped geological ridge highlights along the upper planet rim (no geometric ovals!)
  ctx.fillStyle = mixRgb([154, 78, 210], [255, 166, 104], warmMix);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.3;

  ctx.beginPath();
  ctx.moveTo(w * 0.055, h * 0.722);
  ctx.bezierCurveTo(w * 0.095, h * 0.706, w * 0.145, h * 0.716, w * 0.175, h * 0.742);
  ctx.bezierCurveTo(w * 0.142, h * 0.748, w * 0.098, h * 0.736, w * 0.055, h * 0.722);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(w * 0.195, h * 0.754);
  ctx.bezierCurveTo(w * 0.235, h * 0.752, w * 0.272, h * 0.778, w * 0.292, h * 0.808);
  ctx.bezierCurveTo(w * 0.258, h * 0.806, w * 0.222, h * 0.782, w * 0.195, h * 0.754);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(w * 0.305, h * 0.832);
  ctx.bezierCurveTo(w * 0.338, h * 0.842, w * 0.365, h * 0.872, w * 0.378, h * 0.905);
  ctx.bezierCurveTo(w * 0.348, h * 0.896, w * 0.322, h * 0.864, w * 0.305, h * 0.832);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Band 3: Deep atmospheric purple band
  ctx.beginPath();
  ctx.moveTo(-w * 0.06, h * 0.805);
  ctx.bezierCurveTo(w * 0.11, h * 0.76, w * 0.27, h * 0.84, w * 0.37, h * 1.05);
  ctx.lineTo(-w * 0.06, h * 1.06);
  ctx.closePath();
  ctx.fillStyle = mixRgb([78, 22, 122], [198, 76, 18], warmMix);
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Band 4: Core dark planet night-side
  ctx.beginPath();
  ctx.moveTo(-w * 0.06, h * 0.87);
  ctx.bezierCurveTo(w * 0.09, h * 0.84, w * 0.21, h * 0.9, w * 0.295, h * 1.06);
  ctx.lineTo(-w * 0.06, h * 1.06);
  ctx.closePath();
  ctx.fillStyle = mixRgb([45, 9, 74], [140, 42, 8], warmMix);
  ctx.fill();

  ctx.restore();
}

function drawCanyonCliffs(
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  px: number,
  py: number,
  warmMix: number,
  alpha: number,
  isNarrow: boolean
) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(px, py);

  const w = vw;
  const h = vh;
  const ink = mixRgb([24, 4, 42], [96, 32, 8], warmMix);
  const cliffLit = mixRgb([178, 102, 232], [255, 184, 134], warmMix);
  const cliffMid = mixRgb([106, 40, 158], [224, 114, 48], warmMix);
  const cliffDark = mixRgb([58, 16, 94], [164, 58, 12], warmMix);
  const cliffDeep = mixRgb([38, 9, 64], [116, 36, 6], warmMix);

  const scaleX = isNarrow ? 0.55 : 1;

  // --- LEFT JAGGED CANYON CLIFF (00:41 - 00:52) ---
  ctx.lineJoin = "round";
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;

  // Main body polygon
  ctx.beginPath();
  ctx.moveTo(-12, -12);
  ctx.lineTo(w * 0.098 * scaleX, -12);
  ctx.lineTo(w * 0.112 * scaleX, h * 0.12);
  ctx.lineTo(w * 0.095 * scaleX, h * 0.25);
  ctx.lineTo(w * 0.132 * scaleX, h * 0.42);
  ctx.lineTo(w * 0.105 * scaleX, h * 0.6);
  ctx.lineTo(w * 0.078 * scaleX, h * 0.78);
  ctx.lineTo(-12, h * 0.8);
  ctx.closePath();
  ctx.fillStyle = cliffMid;
  ctx.fill();
  ctx.stroke();

  // Bright right-facing lit rock facets on the left cliff
  ctx.beginPath();
  ctx.moveTo(w * 0.072 * scaleX, -12);
  ctx.lineTo(w * 0.098 * scaleX, -12);
  ctx.lineTo(w * 0.112 * scaleX, h * 0.12);
  ctx.lineTo(w * 0.092 * scaleX, h * 0.22);
  ctx.lineTo(w * 0.066 * scaleX, h * 0.1);
  ctx.closePath();
  ctx.fillStyle = cliffLit;
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(w * 0.095 * scaleX, h * 0.34);
  ctx.lineTo(w * 0.132 * scaleX, h * 0.42);
  ctx.lineTo(w * 0.116 * scaleX, h * 0.55);
  ctx.lineTo(w * 0.088 * scaleX, h * 0.48);
  ctx.closePath();
  ctx.fillStyle = cliffLit;
  ctx.fill();
  ctx.stroke();

  // Deep shadow recess plane inside left cliff
  ctx.beginPath();
  ctx.moveTo(-12, h * 0.28);
  ctx.lineTo(w * 0.056 * scaleX, h * 0.33);
  ctx.lineTo(w * 0.068 * scaleX, h * 0.62);
  ctx.lineTo(w * 0.025 * scaleX, h * 0.79);
  ctx.lineTo(-12, h * 0.8);
  ctx.closePath();
  ctx.fillStyle = cliffDark;
  ctx.fill();
  ctx.stroke();

  // Crisp comic fracture lines across cliff
  ctx.beginPath();
  ctx.moveTo(w * 0.056 * scaleX, h * 0.33);
  ctx.lineTo(w * 0.095 * scaleX, h * 0.25);
  ctx.moveTo(w * 0.068 * scaleX, h * 0.62);
  ctx.lineTo(w * 0.105 * scaleX, h * 0.6);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Detached floating cliff chunks drifting just right of the left canyon (iconic in 00:41-00:52!)
  if (!isNarrow) {
    // Upper floating shard
    ctx.beginPath();
    ctx.moveTo(w * 0.112, h * 0.275);
    ctx.lineTo(w * 0.145, h * 0.295);
    ctx.lineTo(w * 0.186, h * 0.365);
    ctx.lineTo(w * 0.178, h * 0.435);
    ctx.lineTo(w * 0.138, h * 0.388);
    ctx.lineTo(w * 0.114, h * 0.328);
    ctx.closePath();
    ctx.fillStyle = cliffDark;
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(w * 0.145, h * 0.295);
    ctx.lineTo(w * 0.186, h * 0.365);
    ctx.lineTo(w * 0.165, h * 0.39);
    ctx.lineTo(w * 0.135, h * 0.325);
    ctx.closePath();
    ctx.fillStyle = cliffLit;
    ctx.fill();
    ctx.stroke();

    // Lower floating pebble below it
    ctx.beginPath();
    ctx.moveTo(w * 0.144, h * 0.462);
    ctx.lineTo(w * 0.165, h * 0.482);
    ctx.lineTo(w * 0.162, h * 0.525);
    ctx.lineTo(w * 0.142, h * 0.505);
    ctx.closePath();
    ctx.fillStyle = cliffLit;
    ctx.fill();
    ctx.stroke();
  }

  // --- BOTTOM-RIGHT FOREGROUND ROCK CLUSTER (00:41 - 00:52) ---
  ctx.beginPath();
  ctx.moveTo(w * 0.72, h * 1.04);
  ctx.lineTo(w * 0.745, h * 0.91);
  ctx.lineTo(w * 0.815, h * 0.855);
  ctx.lineTo(w * 0.895, h * 0.875);
  ctx.lineTo(w * 0.925, h * 0.62);
  ctx.lineTo(w * 0.975, h * 0.54);
  ctx.lineTo(w * 1.04, h * 0.58);
  ctx.lineTo(w * 1.04, h * 1.04);
  ctx.closePath();
  ctx.fillStyle = cliffDark;
  ctx.fill();
  ctx.stroke();

  // Lit upper crust rims along bottom-right ridge
  ctx.beginPath();
  ctx.moveTo(w * 0.745, h * 0.91);
  ctx.lineTo(w * 0.815, h * 0.855);
  ctx.lineTo(w * 0.86, h * 0.885);
  ctx.lineTo(w * 0.79, h * 0.935);
  ctx.closePath();
  ctx.fillStyle = cliffLit;
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(w * 0.915, h * 0.74);
  ctx.lineTo(w * 0.975, h * 0.54);
  ctx.lineTo(w * 1.03, h * 0.58);
  ctx.lineTo(w * 1.02, h * 0.89);
  ctx.lineTo(w * 0.935, h * 0.86);
  ctx.closePath();
  ctx.fillStyle = cliffMid;
  ctx.fill();
  ctx.stroke();

  // Dark inner rock shadow crevice
  ctx.beginPath();
  ctx.moveTo(w * 0.84, h * 1.04);
  ctx.lineTo(w * 0.885, h * 0.91);
  ctx.lineTo(w * 0.955, h * 0.93);
  ctx.lineTo(w * 0.99, h * 1.04);
  ctx.closePath();
  ctx.fillStyle = cliffDeep;
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Concentric Orbital Rings (Canvas-rendered with smooth stroke sweep + glow)
// ---------------------------------------------------------------------------

function drawOrbitalRings(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  baseR: number,
  progress: number, // 0..1 visibility & draw sweep
  elapsed: number,
  warmMix: number
) {
  if (progress <= 0.01) return;
  const easeOut = 1 - Math.pow(1 - clamp(progress, 0, 1), 3);
  const sweep = clamp(progress * 1.25, 0, 1);
  const rInner = baseR * 1.24;
  const rMid = baseR * 1.66;
  const rOuter = baseR * 2.26;

  ctx.save();
  ctx.translate(cx, cy);

  // Outer ultra-thin solid atmospheric ring
  ctx.save();
  ctx.globalAlpha = easeOut * 0.26;
  ctx.strokeStyle = mixRgb([238, 198, 255], [255, 168, 108], warmMix);
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.arc(0, 0, rOuter * lerp(0.84, 1, easeOut), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Middle fine dotted rotating ring
  ctx.save();
  ctx.rotate(elapsed * 0.14);
  ctx.globalAlpha = easeOut * 0.44;
  ctx.strokeStyle = mixRgb([214, 174, 255], [255, 148, 84], warmMix);
  ctx.lineWidth = 1.35;
  ctx.setLineDash([2.2, 7.5]);
  ctx.beginPath();
  ctx.arc(0, 0, rMid * lerp(0.86, 1, easeOut), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Inner bright electric-lime glowing sweep ring (iconic 00:45.1!)
  ctx.save();
  const startAngle = -Math.PI * 0.58 + elapsed * 0.22;
  const endAngle = startAngle + Math.PI * 2 * (1 - Math.pow(1 - sweep, 2.4));

  // Soft lime bloom glow
  ctx.globalAlpha = easeOut * 0.28;
  ctx.strokeStyle = mixRgb([184, 255, 122], [255, 138, 66], warmMix);
  ctx.lineWidth = 7.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(0, 0, rInner, startAngle, endAngle);
  ctx.stroke();

  // Crisp bright electric-lime core line
  ctx.globalAlpha = easeOut * 0.96;
  ctx.strokeStyle = mixRgb([164, 252, 118], [255, 89, 0], warmMix);
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, 0, rInner, startAngle, endAngle);
  ctx.stroke();

  // Tiny luminous orbital node sparkling at the leading edge
  if (sweep > 0.15) {
    const tipX = Math.cos(endAngle) * rInner;
    const tipY = Math.sin(endAngle) * rInner;
    ctx.fillStyle = "#FFFFFF";
    ctx.globalAlpha = easeOut * 0.9;
    ctx.beginPath();
    ctx.arc(tipX, tipY, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Target Scene Choreography per Beat (Desktop protected 100%; Portrait + Short Landscape tailored)
// ---------------------------------------------------------------------------

function measureKivoSphereTarget(vw: number, vh: number) {
  if (typeof document === "undefined") return null;
  const target = document.getElementById("kivo-orange-art-target");
  if (!target) return null;
  const rect = target.getBoundingClientRect();
  if (rect.width < 40 || rect.height < 40) return null;
  return {
    x: clamp(rect.left + rect.width * 0.5, vw * 0.14, vw * 0.86),
    y: clamp(rect.top + rect.height * 0.5, vh * 0.28, vh * 0.84),
    r: clamp(Math.min(rect.width, rect.height) * 0.38, 66, 152),
  };
}

function getBeatTargets(beat: CosmosBeat, vw: number, vh: number) {
  const isShortLandscape = vw >= 500 && vh <= 520;
  const isPortraitMobile = vw < 768 && !isShortLandscape;
  const minDim = Math.min(vw, vh);

  if (beat === "loader") {
    return {
      podX: isPortraitMobile ? vw * 0.5 : vw * 0.62,
      podY: -vh * 0.24,
      podR: isShortLandscape
        ? clamp(vh * 0.21, 52, 82)
        : isPortraitMobile
          ? clamp(vw * 0.21, 60, 94)
          : Math.max(104, vw * 0.088),
      podYaw: -0.35,
      podPitch: 0.14,
      podRoll: -0.06,
      podAlpha: 0,
      camX: 0,
      camY: -18,
      ringsAlpha: 0,
      warmMix: 0,
    };
  }
  if (beat === "wipe") {
    return {
      podX: isPortraitMobile ? vw * 0.5 : vw * 0.615,
      podY: isShortLandscape ? vh * 0.16 : isPortraitMobile ? vh * 0.12 : vh * 0.08,
      podR: isShortLandscape
        ? clamp(vh * 0.21, 54, 84)
        : isPortraitMobile
          ? clamp(vw * 0.21, 62, 94)
          : Math.max(106, vw * 0.09),
      podYaw: -0.32,
      podPitch: 0.14,
      podRoll: -0.04,
      podAlpha: 0.95,
      camX: 0,
      camY: -8,
      ringsAlpha: 0,
      warmMix: 0,
    };
  }
  if (beat === "hero" || beat === "activating") {
    return {
      podX: isShortLandscape
        ? vw * 0.68
        : isPortraitMobile
          ? vw * 0.5
          : vw * 0.605,
      podY: isShortLandscape
        ? vh * 0.42
        : isPortraitMobile
          ? vh * 0.305
          : vh * 0.345,
      podR: isShortLandscape
        ? clamp(vh * 0.22, 56, 86)
        : isPortraitMobile
          ? clamp(vw * 0.215, 64, 96)
          : Math.max(114, vw * 0.092),
      podYaw: beat === "activating" ? -0.14 : -0.42,
      podPitch: 0.1,
      podRoll: -0.03,
      podAlpha: 1,
      camX: 0,
      camY: 0,
      ringsAlpha: beat === "activating" ? 0.38 : 0,
      warmMix: 0,
    };
  }
  if (beat === "rings") {
    return {
      podX: vw * 0.5,
      podY: isShortLandscape ? vh * 0.46 : isPortraitMobile ? vh * 0.475 : vh * 0.495,
      podR: isShortLandscape
        ? clamp(vh * 0.185, 48, 72)
        : isPortraitMobile
          ? clamp(minDim * 0.195, 56, 86)
          : Math.max(122, vw * 0.098),
      podYaw: 0.06,
      podPitch: 0.06,
      podRoll: 0.0,
      podAlpha: 1,
      camX: 0,
      camY: 8,
      ringsAlpha: 1,
      warmMix: 0,
    };
  }
  if (beat === "guardian") {
    return {
      podX: isShortLandscape
        ? vw * 0.72
        : isPortraitMobile
          ? vw * 0.585
          : vw * 0.685,
      podY: isShortLandscape
        ? vh * 0.47
        : isPortraitMobile
          ? vh * 0.32
          : vh * 0.475,
      podR: isShortLandscape
        ? clamp(vh * 0.235, 60, 90)
        : isPortraitMobile
          ? clamp(vw * 0.215, 64, 96)
          : Math.max(142, vw * 0.118),
      podYaw: 1.18,
      podPitch: 0.05,
      podRoll: 0.04,
      podAlpha: 1,
      camX: isPortraitMobile ? -14 : -26,
      camY: 12,
      ringsAlpha: 0,
      warmMix: 0,
    };
  }
  if (beat === "caregiver") {
    return {
      podX: isShortLandscape
        ? vw * 0.28
        : isPortraitMobile
          ? vw * 0.415
          : vw * 0.315,
      podY: isShortLandscape
        ? vh * 0.47
        : isPortraitMobile
          ? vh * 0.305
          : vh * 0.465,
      podR: isShortLandscape
        ? clamp(vh * 0.235, 60, 90)
        : isPortraitMobile
          ? clamp(vw * 0.22, 66, 98)
          : Math.max(146, vw * 0.122),
      podYaw: 2.52,
      podPitch: 0.04,
      podRoll: -0.04,
      podAlpha: 1,
      camX: isPortraitMobile ? 14 : 28,
      camY: 6,
      ringsAlpha: 0,
      warmMix: 0,
    };
  }
  // Handoff: glides pod directly into the real measured Kivo orange sphere slot & warms scene!
  const measured = measureKivoSphereTarget(vw, vh);
  return {
    podX: measured
      ? measured.x
      : isPortraitMobile
        ? vw * 0.5
        : vw * 0.195,
    podY: measured
      ? measured.y
      : isPortraitMobile
        ? vh * 0.56
        : vh * 0.72,
    podR: measured
      ? measured.r
      : isPortraitMobile
        ? clamp(vw * 0.26, 78, 112)
        : Math.max(150, vw * 0.118),
    podYaw: 3.14,
    podPitch: 0.02,
    podRoll: 0,
    podAlpha: 0.94,
    camX: isPortraitMobile ? 0 : 48,
    camY: 22,
    ringsAlpha: 0,
    warmMix: 1,
  };
}

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------

export function CyeraCosmosCanvas({
  beat,
  reducedMotion,
  paused,
  exploreHovered,
  forcedBeat,
  pointerRef,
}: CyeraCosmosCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ beat, reducedMotion, paused, exploreHovered, forcedBeat });

  useEffect(() => {
    propsRef.current = { beat, reducedMotion, paused, exploreHovered, forcedBeat };
  }, [beat, reducedMotion, paused, exploreHovered, forcedBeat]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const meshes = buildSceneMeshes();
    const stars = buildStars();
    const grainPattern = createGrainPattern(ctx);

    let vw = window.innerWidth;
    let vh = window.visualViewport?.height || window.innerHeight;
    let dpr = Math.min(vw < 768 ? 1.75 : 2, window.devicePixelRatio || 1);

    const resize = () => {
      vw = window.innerWidth;
      vh = window.visualViewport?.height || window.innerHeight;
      dpr = Math.min(vw < 768 ? 1.75 : 2, window.devicePixelRatio || 1);
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
    };
    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("orientationchange", resize);
    window.visualViewport?.addEventListener("resize", resize);

    // Initialize continuous spring state directly at current beat if forced/reduced
    const init = getBeatTargets(propsRef.current.beat, vw, vh);
    const cur = {
      podX: init.podX,
      podY: init.podY,
      podR: init.podR,
      podYaw: init.podYaw,
      podPitch: init.podPitch,
      podRoll: init.podRoll,
      podAlpha: init.podAlpha,
      camX: init.camX,
      camY: init.camY,
      ringsAlpha: init.ringsAlpha,
      warmMix: init.warmMix,
      glowBoost: 0,
      ptrX: 0,
      ptrY: 0,
      elapsed: propsRef.current.forcedBeat ? 4.2 : 0,
      ringsTime: propsRef.current.beat === "rings" ? 1 : 0,
    };

    const lightDir = normalize([-0.46, 0.45, 0.76]);

    let rafId = 0;
    let lastTime = performance.now();

    const renderFrame = (dt: number) => {
      const { beat: curBeat, reducedMotion: rm, paused: isPaused, exploreHovered: hovered, forcedBeat: forced } =
        propsRef.current;
      const targets = getBeatTargets(curBeat, vw, vh);
      const isNarrow = vw < 768;

      // Snap immediately if forced beat or reduced motion; otherwise silky exponential damping
      const snap = forced || rm;
      const damp = snap ? 1 : 1 - Math.exp(-5.4 * dt);
      const fastDamp = snap ? 1 : 1 - Math.exp(-8.5 * dt);
      const warmDamp = snap ? 1 : 1 - Math.exp(-4.2 * dt);

      cur.podX = lerp(cur.podX, targets.podX, damp);
      cur.podY = lerp(cur.podY, targets.podY, damp);
      cur.podR = lerp(cur.podR, targets.podR, damp);
      cur.podYaw = lerp(cur.podYaw, targets.podYaw, damp * 0.85);
      cur.podPitch = lerp(cur.podPitch, targets.podPitch, damp);
      cur.podRoll = lerp(cur.podRoll, targets.podRoll, damp);
      cur.podAlpha = lerp(cur.podAlpha, targets.podAlpha, fastDamp);
      cur.camX = lerp(cur.camX, targets.camX, damp * 0.65);
      cur.camY = lerp(cur.camY, targets.camY, damp * 0.65);
      cur.ringsAlpha = lerp(cur.ringsAlpha, targets.ringsAlpha, fastDamp);
      cur.warmMix = lerp(cur.warmMix, targets.warmMix, warmDamp);
      cur.glowBoost = lerp(cur.glowBoost, hovered ? 1 : 0, fastDamp);

      // Subtle spring-smoothed pointer / touch tilt tracking (zero layout reads)
      const targetPtrX = rm ? 0 : pointerRef.current.x;
      const targetPtrY = rm ? 0 : pointerRef.current.y;
      cur.ptrX = lerp(cur.ptrX, targetPtrX, fastDamp * 0.6);
      cur.ptrY = lerp(cur.ptrY, targetPtrY, fastDamp * 0.6);

      if (!rm && !isPaused) {
        cur.elapsed += dt;
        if (curBeat === "rings" || curBeat === "activating") {
          cur.ringsTime = clamp(cur.ringsTime + dt * 1.15, 0, 1);
        } else {
          cur.ringsTime = clamp(cur.ringsTime - dt * 2.2, 0, 1);
        }
      } else if (curBeat === "rings") {
        cur.ringsTime = 1;
      }

      const wm = cur.warmMix;
      const worldFade = clamp(1 - wm * 0.92, 0, 1);
      const inkColor = mixRgb([26, 4, 44], [108, 36, 8], wm);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 1. Deep Velvety Cosmic Plum -> Nebula Violet -> Warm Sunset Backdrop (rich Cyera contrast!)
      const bgGrad = ctx.createRadialGradient(
        vw * 0.78 + cur.camX * 0.5,
        vh * 0.44 + cur.camY * 0.4,
        vw * 0.04,
        vw * 0.52,
        vh * 0.46,
        Math.max(vw, vh) * 0.96
      );
      bgGrad.addColorStop(0, mixRgb([138, 62, 178], [255, 214, 178], wm));
      bgGrad.addColorStop(0.38, mixRgb([82, 26, 120], [255, 240, 228], wm));
      bgGrad.addColorStop(0.72, mixRgb([42, 10, 68], [255, 250, 246], wm));
      bgGrad.addColorStop(1, mixRgb([24, 4, 40], [255, 255, 255], wm));
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, vw, vh);

      // Deep velvety upper-left vignette behind cliff & headline for dramatic pop
      if (worldFade > 0.02) {
        const vig = ctx.createRadialGradient(
          vw * 0.26,
          vh * 0.2,
          10,
          vw * 0.26,
          vh * 0.2,
          vw * 0.52
        );
        vig.addColorStop(0, `rgba(22, 3, 38, ${(0.52 * worldFade).toFixed(3)})`);
        vig.addColorStop(1, "rgba(22, 3, 38, 0)");
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, vw, vh);
      }

      // Secondary warm rose-magenta nebula pocket behind right horizon (authentic to 00:41-00:52)
      if (worldFade > 0.02) {
        const neb = ctx.createRadialGradient(
          vw * 0.92,
          vh * 0.36,
          10,
          vw * 0.86,
          vh * 0.42,
          vw * 0.44
        );
        neb.addColorStop(0, `rgba(182, 92, 218, ${(0.32 * worldFade).toFixed(3)})`);
        neb.addColorStop(1, "rgba(182, 92, 218, 0)");
        ctx.fillStyle = neb;
        ctx.fillRect(0, 0, vw, vh);
      }

      // Subtle atmospheric stardust points
      if (worldFade > 0.05) {
        ctx.save();
        for (const s of stars) {
          const tw = 0.65 + 0.35 * Math.sin(cur.elapsed * s.twinkleSpeed + s.twinklePhase);
          ctx.globalAlpha = s.alpha * tw * worldFade;
          ctx.fillStyle = "#F5D8FF";
          ctx.beginPath();
          ctx.arc(
            s.x * vw + cur.camX * 0.18 + cur.ptrX * -8,
            s.y * vh + cur.camY * 0.18 + cur.ptrY * -6,
            s.r,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
        ctx.restore();
      }

      // 2. Curved Cel-Shaded Banded Planet Horizon (Bottom-Left)
      drawCelPlanetHorizon(
        ctx,
        vw,
        vh,
        cur.camX * 0.45 + cur.ptrX * -14,
        cur.camY * 0.45 + cur.ptrY * -10,
        wm,
        worldFade
      );

      // 3. Background & Mid-Depth 3D Rocks + Floating Crystals
      const baseScale = Math.min(vw, vh * 1.48);
      for (const item of meshes) {
        if (item.foreground) continue;
        if (isNarrow && item.mobileHide) continue;
        const bob = Math.sin(cur.elapsed * item.bobFreq + item.phase) * item.bobAmp;
        const ix =
          item.xFrac * vw +
          cur.camX * item.depth +
          cur.ptrX * -24 * item.depth;
        const iy =
          item.yFrac * vh +
          bob +
          cur.camY * item.depth +
          cur.ptrY * -16 * item.depth;
        const rot: Vec3 = [
          item.rot[0] + cur.elapsed * item.rotSpeed[0],
          item.rot[1] + cur.elapsed * item.rotSpeed[1],
          item.rot[2] + cur.elapsed * item.rotSpeed[2],
        ];
        draw3DMesh(
          ctx,
          item.mesh,
          ix,
          iy,
          item.radius * baseScale,
          rot,
          lightDir,
          item.palette,
          item.kind === "rock" ? "rgba(18, 3, 32, 0.34)" : inkColor,
          item.kind === "rock" ? 0.85 : 1.5,
          worldFade
        );
      }

      // 4. Concentric Target Orbital Rings (behind Care Pod)
      const activeRings = Math.max(cur.ringsAlpha, cur.ringsTime * (curBeat === "rings" ? 1 : 0));
      if (activeRings > 0.01) {
        drawOrbitalRings(
          ctx,
          cur.podX,
          cur.podY,
          cur.podR,
          activeRings,
          cur.elapsed,
          wm
        );
      }

      // 5. Continuous Rotating 3D Cel-Shaded Care Pod
      const ambientFloatY = rm ? 0 : Math.sin(cur.elapsed * 1.35) * 6.5;
      const ambientYaw = rm ? 0 : Math.sin(cur.elapsed * 0.65) * 0.14 + cur.elapsed * 0.12;
      const cursorLookYaw = curBeat === "hero" && !isNarrow ? cur.ptrX * 0.22 : 0;
      const cursorLookPitch = curBeat === "hero" && !isNarrow ? cur.ptrY * 0.14 : 0;

      drawCelShadedPod(
        ctx,
        cur.podX + cur.ptrX * -12,
        cur.podY + ambientFloatY + cur.ptrY * -8,
        cur.podR,
        cur.podYaw + ambientYaw + cursorLookYaw,
        cur.podPitch + cursorLookPitch,
        cur.podRoll + (rm ? 0 : Math.cos(cur.elapsed * 0.85) * 0.025),
        wm,
        cur.glowBoost,
        cur.podAlpha
      );

      // 6. Left Canyon Cliff & Bottom-Right Foreground Rock Framing
      drawCanyonCliffs(
        ctx,
        vw,
        vh,
        cur.camX * 0.92 + cur.ptrX * -28,
        cur.camY * 0.72 + cur.ptrY * -18,
        wm,
        worldFade,
        isNarrow
      );

      // 7. Foreground Signature 3D Lime Dodecahedron + Drifting Front Crystal
      const isPortraitMobile = vw < 768 && vh > 520;
      for (const item of meshes) {
        if (!item.foreground) continue;
        const bob = Math.sin(cur.elapsed * item.bobFreq + item.phase) * item.bobAmp;
        // Keep foreground lime dodecahedron safely in open mid-left sky on portrait mobile
        const effXFrac =
          isPortraitMobile && item.kind === "dodeca" ? 0.13 : item.xFrac;
        const effYFrac =
          isPortraitMobile && item.kind === "dodeca" ? 0.545 : item.yFrac;
        const ix =
          effXFrac * vw +
          cur.camX * item.depth +
          cur.ptrX * -34 * item.depth;
        const iy =
          effYFrac * vh +
          bob +
          cur.camY * item.depth +
          cur.ptrY * -22 * item.depth;
        const rot: Vec3 = [
          item.rot[0] + cur.elapsed * item.rotSpeed[0],
          item.rot[1] + cur.elapsed * item.rotSpeed[1],
          item.rot[2] + cur.elapsed * item.rotSpeed[2],
        ];
        draw3DMesh(
          ctx,
          item.mesh,
          ix,
          iy,
          item.radius * baseScale * (isPortraitMobile && item.kind === "dodeca" ? 0.64 : isNarrow && item.kind === "dodeca" ? 0.72 : 1),
          rot,
          lightDir,
          item.palette,
          inkColor,
          1.75,
          worldFade
        );
      }

      // 8. Authentic Tactile Risograph / Print Film Grain Overlay
      if (grainPattern && worldFade > 0.05) {
        ctx.save();
        ctx.globalAlpha = 0.42 * worldFade;
        ctx.fillStyle = grainPattern;
        ctx.fillRect(0, 0, vw, vh);
        ctx.restore();
      }
    };

    // Draw first frame synchronously
    renderFrame(0.016);

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      if (!document.hidden) {
        renderFrame(dt);
      }
      rafId = window.requestAnimationFrame(loop);
    };
    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("orientationchange", resize);
      window.visualViewport?.removeEventListener("resize", resize);
    };
  }, [pointerRef]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full block"
    />
  );
}

// ---------------------------------------------------------------------------
// Loader Stage 3D Tumbling Crystals + Conical Spotlight Beam (`00:35-00:39`)
// ---------------------------------------------------------------------------

interface CyeraLoaderCanvasProps {
  progress: number; // 0..100
  reducedMotion: boolean;
}

export function CyeraLoaderCanvas({
  progress,
  reducedMotion,
}: CyeraLoaderCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const progRef = useRef(progress);

  useEffect(() => {
    progRef.current = progress;
  }, [progress]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const loaderMeshes: FloatingMesh[] = [
      // Slender lavender top-left vertical crystal (00:37.0)
      {
        kind: "octa",
        mesh: createOctahedron(2.5),
        xFrac: 0.412,
        yFrac: 0.255,
        depth: 1,
        radius: 0.022,
        rot: [0.35, 0.7, 0.12],
        rotSpeed: [0.4, 0.7, 0.25],
        bobAmp: 7,
        bobFreq: 1.1,
        phase: 0.2,
        palette: ["#E6B8FF", "#C67DF9", "#8E43CC"],
      },
      // Faceted pink-lilac octahedron above center wordmark (00:37.0)
      {
        kind: "octa",
        mesh: createOctahedron(1.15),
        xFrac: 0.472,
        yFrac: 0.355,
        depth: 1,
        radius: 0.022,
        rot: [0.6, 0.4, 0.35],
        rotSpeed: [-0.45, 0.62, 0.35],
        bobAmp: 6,
        bobFreq: 1.25,
        phase: 1.3,
        palette: ["#FCD5FF", "#EBA8FF", "#B56BE2"],
      },
      // Glossy orchid hexagonal prism top-right (00:37.0)
      {
        kind: "hexrod",
        mesh: createHexCrystalRod(2.55, 0.42),
        xFrac: 0.562,
        yFrac: 0.225,
        depth: 1,
        radius: 0.024,
        rot: [0.45, 0.6, 1.12],
        rotSpeed: [0.32, 0.55, 0.22],
        bobAmp: 8,
        bobFreq: 0.95,
        phase: 2.1,
        palette: ["#F7A9FF", "#DE6EF5", "#A13BC4"],
      },
      // Elongated faceted amethyst crystal bottom-left (00:37.0)
      {
        kind: "hexrod",
        mesh: createHexCrystalRod(2.05, 0.46),
        xFrac: 0.404,
        yFrac: 0.685,
        depth: 1,
        radius: 0.024,
        rot: [0.55, 0.8, -0.45],
        rotSpeed: [0.35, -0.5, 0.3],
        bobAmp: 7,
        bobFreq: 1.05,
        phase: 3.4,
        palette: ["#F8AFFF", "#DF75F5", "#A43FC6"],
      },
      // Signature electric-lime prism floating right above the progress bar! (00:37.0)
      {
        kind: "cube",
        mesh: createPrismSlab(0.95, 0.78, 0.42),
        xFrac: 0.514,
        yFrac: 0.785,
        depth: 1,
        radius: 0.022,
        rot: [0.75, 0.65, 0.45],
        rotSpeed: [0.55, 0.72, 0.38],
        bobAmp: 5,
        bobFreq: 1.4,
        phase: 0.7,
        palette: ["#D7FF96", "#B9FB6E", "#87DD42"],
      },
    ];

    let vw = window.innerWidth;
    let vh = window.visualViewport?.height || window.innerHeight;
    let dpr = Math.min(vw < 768 ? 1.75 : 2, window.devicePixelRatio || 1);

    const resize = () => {
      vw = window.innerWidth;
      vh = window.visualViewport?.height || window.innerHeight;
      dpr = Math.min(vw < 768 ? 1.75 : 2, window.devicePixelRatio || 1);
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
    };
    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("orientationchange", resize);
    window.visualViewport?.addEventListener("resize", resize);

    const lightDir = normalize([-0.32, 0.58, 0.75]);
    let elapsed = 0;
    let last = performance.now();
    let rafId = 0;

    const draw = (dt: number) => {
      if (!reducedMotion) elapsed += dt;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);

      // Conical volumetric top spotlight shaft (exact 00:37.0 trapezoid glow!)
      const pNorm = clamp(progRef.current / 100, 0.25, 1);
      const beamAlpha = 0.22 + pNorm * 0.24;
      const topHalf = clamp(vw * 0.022, 18, 42);
      const botHalf = clamp(vw * 0.145, 110, 260);
      const cx = vw * 0.5;

      const beamGrad = ctx.createLinearGradient(cx, 0, cx, vh);
      beamGrad.addColorStop(0, `rgba(244, 210, 255, ${(beamAlpha * 1.15).toFixed(3)})`);
      beamGrad.addColorStop(0.55, `rgba(218, 152, 255, ${(beamAlpha * 0.55).toFixed(3)})`);
      beamGrad.addColorStop(1, "rgba(218, 152, 255, 0)");

      ctx.save();
      ctx.filter = "blur(18px)";
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(cx - topHalf, -20);
      ctx.lineTo(cx + topHalf, -20);
      ctx.lineTo(cx + botHalf, vh + 20);
      ctx.lineTo(cx - botHalf, vh + 20);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // 5 real tumbling 3D crystals floating inside the spotlight
      const scaleUnit = Math.min(vw, vh * 1.45);
      for (const item of loaderMeshes) {
        const bob = reducedMotion ? 0 : Math.sin(elapsed * item.bobFreq + item.phase) * item.bobAmp;
        const rot: Vec3 = [
          item.rot[0] + elapsed * item.rotSpeed[0],
          item.rot[1] + elapsed * item.rotSpeed[1],
          item.rot[2] + elapsed * item.rotSpeed[2],
        ];
        draw3DMesh(
          ctx,
          item.mesh,
          item.xFrac * vw,
          item.yFrac * vh + bob,
          item.radius * scaleUnit,
          rot,
          lightDir,
          item.palette,
          "#210636",
          1.45,
          1
        );
      }
    };

    draw(0.016);
    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      if (!document.hidden) draw(dt);
      rafId = window.requestAnimationFrame(loop);
    };
    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("orientationchange", resize);
      window.visualViewport?.removeEventListener("resize", resize);
    };
  }, [reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full block"
    />
  );
}
