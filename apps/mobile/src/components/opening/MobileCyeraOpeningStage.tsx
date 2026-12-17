import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getOpeningCopy } from "@shongi/shared";

export type MobileOpeningBeat =
  | "loader"
  | "wipe"
  | "hero"
  | "activating"
  | "rings"
  | "guardian"
  | "caregiver"
  | "handoff";

const STORY_SEGMENTS: {
  beat: MobileOpeningBeat;
  labelEn: string;
  labelBn: string;
}[] = [
  { beat: "rings", labelEn: "One family", labelBn: "এক পরিবার" },
  { beat: "guardian", labelEn: "For parents", labelBn: "বাবা-মায়ের জন্য" },
  { beat: "caregiver", labelEn: "For children", labelBn: "সন্তানদের জন্য" },
  { beat: "handoff", labelEn: "Overview", labelBn: "সংক্ষিপ্ত" },
];

type Vec3 = [number, number, number];

interface MeshDef {
  verts: Vec3[];
  faces: number[][];
}

interface FloatingShard {
  mesh: MeshDef;
  xFrac: number;
  yFrac: number;
  radiusFrac: number;
  depth: number;
  rot: Vec3;
  rotSpeed: Vec3;
  bobAmp: number;
  bobFreq: number;
  phase: number;
  palette: [string, string, string];
  rimStroke?: string;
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
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  let ny = y * cx - z * sx;
  let nz = y * sx + z * cx;
  y = ny;
  z = nz;

  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const nx = x * cy + z * sy;
  nz = -x * sy + z * cy;
  x = nx;
  z = nz;

  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  const fx = x * cz - y * sz;
  ny = x * sz + y * cz;
  return [fx, ny, z];
}

function orientFaces(verts: Vec3[], faces: number[][]): MeshDef {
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

function createOctahedron(stretchY = 1.48): MeshDef {
  const verts: Vec3[] = [
    [0, stretchY, 0],
    [0, -stretchY, 0],
    [0.86, 0, 0],
    [0, 0, 0.86],
    [-0.86, 0, 0],
    [0, 0, -0.86],
  ];
  const faces = [
    [0, 2, 3],
    [0, 3, 4],
    [0, 4, 5],
    [0, 5, 2],
    [1, 3, 2],
    [1, 4, 3],
    [1, 5, 4],
    [1, 2, 5],
  ];
  return orientFaces(verts, faces);
}

function createPrismSlab(sx = 0.94, sy = 0.72, sz = 0.42): MeshDef {
  const verts: Vec3[] = [
    [-sx, -sy, -sz],
    [sx, -sy, -sz],
    [sx, sy, -sz],
    [-sx, sy, -sz],
    [-sx, -sy, sz],
    [sx, -sy, sz],
    [sx, sy, sz],
    [-sx, sy, sz],
  ];
  const faces = [
    [4, 5, 6, 7],
    [1, 0, 3, 2],
    [0, 4, 7, 3],
    [5, 1, 2, 6],
    [3, 7, 6, 2],
    [0, 1, 5, 4],
  ];
  return orientFaces(verts, faces);
}

function createHexRod(length = 2.2, radius = 0.42): MeshDef {
  const verts: Vec3[] = [];
  const half = length * 0.5;
  const tip = half + radius * 0.8;
  verts.push([0, tip, 0]);
  verts.push([0, -tip, 0]);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    verts.push([Math.cos(a) * radius, half, Math.sin(a) * radius]);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    verts.push([Math.cos(a) * radius, -half, Math.sin(a) * radius]);
  }
  const faces: number[][] = [];
  for (let i = 0; i < 6; i++) {
    const n = (i + 1) % 6;
    faces.push([0, 2 + n, 2 + i]);
    faces.push([2 + i, 2 + n, 8 + n, 8 + i]);
    faces.push([1, 8 + i, 8 + n]);
  }
  return orientFaces(verts, faces);
}

function createCraggyRock(seed: number): MeshDef {
  const phi = (1 + Math.sqrt(5)) / 2;
  const base: Vec3[] = [
    [-1, phi, 0],
    [1, phi, 0],
    [-1, -phi, 0],
    [1, -phi, 0],
    [0, -1, phi],
    [0, 1, phi],
    [0, -1, -phi],
    [0, 1, -phi],
    [phi, 0, -1],
    [phi, 0, 1],
    [-phi, 0, -1],
    [-phi, 0, 1],
  ];
  const verts = base.map((v, i) => {
    const n = normalize(v);
    const jitter = 0.78 + 0.34 * Math.abs(Math.sin(seed * 17.3 + i * 6.7));
    return [n[0] * jitter, n[1] * jitter * 0.9, n[2] * jitter] as Vec3;
  });
  const faces = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ];
  return orientFaces(verts, faces);
}

const OCTA_MESH = createOctahedron(1.52);
const LIME_SLAB_MESH = createPrismSlab(0.95, 0.72, 0.38);
const HEX_ROD_MESH = createHexRod(2.2, 0.38);
const ROCK_A = createCraggyRock(1.7);
const ROCK_B = createCraggyRock(3.2);

const COSMOS_SHARDS: FloatingShard[] = [
  {
    mesh: ROCK_A,
    xFrac: 0.14,
    yFrac: 0.2,
    radiusFrac: 0.068,
    depth: 0.65,
    rot: [0.4, 0.7, 0.2],
    rotSpeed: [0.16, 0.22, 0.08],
    bobAmp: 6,
    bobFreq: 0.55,
    phase: 0.4,
    palette: ["#4B1870", "#2A0A45", "#17042A"],
  },
  {
    mesh: ROCK_B,
    xFrac: 0.87,
    yFrac: 0.19,
    radiusFrac: 0.072,
    depth: 0.7,
    rot: [1.1, 0.3, 0.6],
    rotSpeed: [-0.14, 0.2, 0.09],
    bobAmp: 7,
    bobFreq: 0.48,
    phase: 1.8,
    palette: ["#4C1872", "#280942", "#160328"],
  },
  {
    mesh: LIME_SLAB_MESH,
    xFrac: 0.78,
    yFrac: 0.29,
    radiusFrac: 0.036,
    depth: 0.9,
    rot: [0.6, 0.8, 0.35],
    rotSpeed: [0.42, 0.55, 0.25],
    bobAmp: 8,
    bobFreq: 0.75,
    phase: 0.9,
    palette: ["#E2FFA8", "#C6FA7A", "#78B838"],
    rimStroke: "rgba(255,255,255,0.5)",
  },
  {
    mesh: HEX_ROD_MESH,
    xFrac: 0.22,
    yFrac: 0.34,
    radiusFrac: 0.028,
    depth: 0.85,
    rot: [0.3, 0.5, 0.95],
    rotSpeed: [0.3, -0.45, 0.22],
    bobAmp: 7,
    bobFreq: 0.68,
    phase: 2.2,
    palette: ["#F0D4FF", "#C27DF7", "#7D30BD"],
  },
  {
    mesh: OCTA_MESH,
    xFrac: 0.84,
    yFrac: 0.72,
    radiusFrac: 0.044,
    depth: 1.0,
    rot: [0.25, 0.6, 0.2],
    rotSpeed: [0.28, 0.48, -0.18],
    bobAmp: 9,
    bobFreq: 0.62,
    phase: 3.1,
    palette: ["#D7B1FF", "#8F3ED4", "#461578"],
    rimStroke: "rgba(243,218,255,0.35)",
  },
  {
    mesh: LIME_SLAB_MESH,
    xFrac: 0.17,
    yFrac: 0.78,
    radiusFrac: 0.038,
    depth: 1.05,
    rot: [0.5, 1.1, 0.4],
    rotSpeed: [-0.36, 0.5, 0.24],
    bobAmp: 8,
    bobFreq: 0.7,
    phase: 4.0,
    palette: ["#E5FFB2", "#C6FA7A", "#70AE34"],
  },
];

const STARS = Array.from({ length: 28 }, (_, i) => ({
  xFrac: ((i * 37.3 + 11) % 96) / 100 + 0.02,
  yFrac: ((i * 23.7 + 7) % 62) / 100 + 0.04,
  r: i % 4 === 0 ? 1.7 : i % 2 === 0 ? 1.15 : 0.85,
  phase: i * 0.9,
}));

const LIGHT_DIR = normalize([-0.42, -0.62, 0.66]);

interface ProjectedPoly {
  points: string;
  fill: string;
  stroke?: string;
  z: number;
}

function projectMeshToPolygons(
  mesh: MeshDef,
  cx: number,
  cy: number,
  scale: number,
  rot: Vec3,
  palette: [string, string, string],
  rimStroke?: string
): ProjectedPoly[] {
  const transformed = mesh.verts.map((v) =>
    rotateXYZ(v, rot[0], rot[1], rot[2])
  );
  const out: ProjectedPoly[] = [];

  for (const face of mesh.faces) {
    const a = transformed[face[0]];
    const b = transformed[face[1]];
    const c = transformed[face[2]];
    const n = normalize(cross(sub(b, a), sub(c, a)));
    if (n[2] <= -0.08) continue;

    const shade = dot(n, LIGHT_DIR);
    const fill =
      shade > 0.35 ? palette[0] : shade > -0.15 ? palette[1] : palette[2];
    const z =
      face.reduce((sum, idx) => sum + transformed[idx][2], 0) / face.length;
    const points = face
      .map((idx) => {
        const v = transformed[idx];
        return `${(cx + v[0] * scale).toFixed(1)},${(cy - v[1] * scale).toFixed(1)}`;
      })
      .join(" ");
    out.push({ points, fill, stroke: rimStroke, z });
  }
  out.sort((p1, p2) => p1.z - p2.z);
  return out;
}

interface CarePodSvgProps {
  cx: number;
  cy: number;
  radius: number;
  yaw: number;
  pitch: number;
  warmMix: number;
  pulse: number;
}

function CarePodSvg({
  cx,
  cy,
  radius,
  yaw,
  pitch,
  warmMix,
  pulse,
}: CarePodSvgProps) {
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);

  const proj = (lat: number, lon: number) => {
    const x0 = Math.cos(lat) * Math.sin(lon);
    const y0 = Math.sin(lat);
    const z0 = Math.cos(lat) * Math.cos(lon);
    const y1 = y0 * cosP - z0 * sinP;
    const z1 = y0 * sinP + z0 * cosP;
    return {
      x: cx + x0 * radius,
      y: cy - y1 * radius,
      z: z1,
    };
  };

  // Shell colors transition smoothly from Cyera lavender-violet -> Shongi peach-orange
  const shellHi = mixRgb([228, 200, 255], [255, 229, 204], warmMix);
  const shellMid = mixRgb([178, 114, 242], [255, 146, 78], warmMix);
  const shellShadow = mixRgb([104, 38, 170], [229, 83, 9], warmMix);
  const shellCore = mixRgb([54, 17, 98], [164, 52, 8], warmMix);
  const visorFill = mixRgb([28, 11, 56], [42, 22, 18], warmMix);
  const visorRim = mixRgb([196, 152, 255], [255, 208, 172], warmMix);

  // Build visible meridian seam arcs
  const seamPaths: string[] = [];
  for (let m = 0; m < 4; m++) {
    const lon = yaw + m * (Math.PI / 2) + 0.42;
    let d = "";
    let started = false;
    for (let s = -10; s <= 10; s++) {
      const lat = (s / 10) * 1.25;
      const p = proj(lat, lon);
      if (p.z > 0.04) {
        d += `${started ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)} `;
        started = true;
      } else {
        started = false;
      }
    }
    if (d) seamPaths.push(d);
  }

  // Build equatorial latitude seam
  let eqPath = "";
  let eqStarted = false;
  for (let s = -16; s <= 16; s++) {
    const lon = (s / 16) * Math.PI * 0.52;
    const p = proj(-0.36, lon);
    if (p.z > 0.02) {
      eqPath += `${eqStarted ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)} `;
      eqStarted = true;
    }
  }

  // Build front-facing superellipse panoramic visor windows (2 opposite sides, rotating smoothly)
  const visors: { path: string; sheenPath: string; heartPos?: { x: number; y: number } }[] = [];
  for (let side = 0; side < 2; side++) {
    const baseLon = yaw + side * Math.PI;
    const center = proj(0.06, baseLon);
    if (center.z < 0.2) continue;

    const halfLon = 0.56;
    const halfLat = 0.34;
    const pts: { x: number; y: number; z: number }[] = [];
    const steps = 22;
    for (let i = 0; i < steps; i++) {
      const ang = (i / steps) * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      // Superellipse exponent 0.55 for crisp rounded-rectangle visor silhouette
      const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.58);
      const sy = Math.sign(sa) * Math.pow(Math.abs(sa), 0.58);
      const pt = proj(0.06 + sy * halfLat, baseLon + sx * halfLon);
      if (pt.z > -0.05) {
        pts.push(pt);
      }
    }
    if (pts.length < 12) continue;
    const path =
      pts
        .map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
        .join(" ") + " Z";

    // Diagonal glass reflection highlight across visor
    const r1 = proj(0.27, baseLon - 0.34);
    const r2 = proj(0.27, baseLon - 0.14);
    const r3 = proj(-0.18, baseLon - 0.42);
    const r4 = proj(-0.18, baseLon - 0.24);
    const sheenPath = `M${r1.x.toFixed(1)},${r1.y.toFixed(1)} L${r2.x.toFixed(1)},${r2.y.toFixed(1)} L${r4.x.toFixed(1)},${r4.y.toFixed(1)} L${r3.x.toFixed(1)},${r3.y.toFixed(1)} Z`;

    visors.push({
      path,
      sheenPath,
      heartPos: side === 0 && center.z > 0.42 ? { x: center.x, y: center.y } : undefined,
    });
  }

  // South-pole cobalt/indigo architectural base ring
  let baseRingPath = "";
  let brStarted = false;
  for (let i = -14; i <= 14; i++) {
    const lon = (i / 14) * Math.PI * 0.48;
    const p = proj(-0.88, lon);
    if (p.z > -0.05) {
      baseRingPath += `${brStarted ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)} `;
      brStarted = true;
    }
  }

  const heartScale = 0.85 + 0.16 * Math.sin(pulse * 2.4);

  return (
    <G>
      {/* Ambient layered halo around the Care Pod */}
      <Circle cx={cx} cy={cy} r={radius * 1.65} fill="url(#podAura)" />

      {/* Main cel-shaded spherical shell */}
      <Circle cx={cx} cy={cy} r={radius} fill="url(#podShellGrad)" />

      {/* Crisp crescent rim highlight on top-left */}
      <Path
        d={`M ${(cx - radius * 0.82).toFixed(1)} ${(cy - radius * 0.34).toFixed(1)} A ${(radius * 0.92).toFixed(1)} ${(radius * 0.92).toFixed(1)} 0 0 1 ${(cx + radius * 0.42).toFixed(1)} ${(cy - radius * 0.84).toFixed(1)}`}
        stroke={shellHi}
        strokeWidth={2.5}
        strokeLinecap="round"
        fill="none"
        opacity={0.75}
      />

      {/* Architectural meridian & latitude seam arcs */}
      {seamPaths.map((d, idx) => (
        <Path
          key={`seam-${idx}`}
          d={d}
          stroke={shellCore}
          strokeWidth={1.2}
          fill="none"
          opacity={0.42}
        />
      ))}
      {eqPath ? (
        <Path
          d={eqPath}
          stroke={shellShadow}
          strokeWidth={1.6}
          fill="none"
          opacity={0.55}
        />
      ) : null}

      {/* South-pole indigo ring accent */}
      {baseRingPath ? (
        <Path
          d={baseRingPath}
          stroke={mixRgb([74, 101, 236], [255, 180, 120], warmMix)}
          strokeWidth={radius * 0.08}
          strokeLinecap="round"
          fill="none"
          opacity={0.85}
        />
      ) : null}

      {/* Panoramic rotating glass visors */}
      {visors.map((v, idx) => (
        <G key={`visor-${idx}`}>
          <Path
            d={v.path}
            fill={visorFill}
            stroke={visorRim}
            strokeWidth={2.2}
          />
          <Path d={v.sheenPath} fill="#FFFFFF" opacity={0.22} />
          {v.heartPos ? (
            <G>
              <Circle
                cx={v.heartPos.x}
                cy={v.heartPos.y}
                r={radius * 0.24 * heartScale}
                fill="url(#heartGlow)"
              />
              <Circle
                cx={v.heartPos.x}
                cy={v.heartPos.y}
                r={radius * 0.08 * heartScale}
                fill="#FF8A42"
              />
              <Circle
                cx={v.heartPos.x - radius * 0.025}
                cy={v.heartPos.y - radius * 0.025}
                r={radius * 0.028}
                fill="#FFF4EB"
              />
            </G>
          ) : null}
        </G>
      ))}

      {/* Subtle outer rim ring */}
      <Circle
        cx={cx}
        cy={cy}
        r={radius}
        fill="none"
        stroke={shellMid}
        strokeWidth={1.4}
        opacity={0.6}
      />
    </G>
  );
}

interface MobileCyeraOpeningStageProps {
  lang: "en" | "bn";
  reducedMotion: boolean;
  onToggleLanguage: () => void;
  onSignIn: () => void;
  onComplete: () => void;
  onSkip: () => void;
}

export function MobileCyeraOpeningStage({
  lang,
  reducedMotion,
  onToggleLanguage,
  onSignIn,
  onComplete,
  onSkip,
}: MobileCyeraOpeningStageProps) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const copy = getOpeningCopy(lang);

  const [beat, setBeat] = useState<MobileOpeningBeat>(() =>
    reducedMotion ? "hero" : "loader"
  );
  const [paused, setPaused] = useState(false);
  const [loaderPct, setLoaderPct] = useState(22);
  const [heroWordsVisible, setHeroWordsVisible] = useState(reducedMotion);
  const [segmentFill, setSegmentFill] = useState(0);
  const [frameTick, setFrameTick] = useState(0);

  const timeRef = useRef(0);
  const warmMixRef = useRef(0);
  const pointerRef = useRef({ x: 0, y: 0 });
  const podPosRef = useRef({ xFrac: 0.5, yFrac: 0.31 });
  const wipeProgress = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
  const stageOpacity = useRef(new Animated.Value(1)).current;
  const heroEntrance = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
  const ctaScale = useRef(new Animated.Value(1)).current;
  const storyCardAnim = useRef(new Animated.Value(0)).current;
  const ringsAnim = useRef(new Animated.Value(0)).current;

  const isBengali = lang === "bn";

  // Subtle touch-drag parallax on the cosmos without interfering with button presses
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, g) =>
          !reducedMotion && (Math.abs(g.dx) > 10 || Math.abs(g.dy) > 10),
        onPanResponderMove: (_, g) => {
          pointerRef.current.x = clamp(g.dx / Math.max(width, 200), -0.65, 0.65);
          pointerRef.current.y = clamp(g.dy / Math.max(height, 300), -0.65, 0.65);
        },
        onPanResponderRelease: () => {
          pointerRef.current = { x: 0, y: 0 };
        },
        onPanResponderTerminate: () => {
          pointerRef.current = { x: 0, y: 0 };
        },
      }),
    [height, reducedMotion, width]
  );

  // Smooth ~28fps tick for 3D Care Pod rotation + floating cel-shaded polyhedra
  useEffect(() => {
    if (reducedMotion || paused) return;
    let rafId = 0;
    let lastRender = 0;
    const step = (now: number) => {
      if (now - lastRender >= 36) {
        lastRender = now;
        timeRef.current += 0.036;

        // Smoothly interpolate pod target position per beat
        const targetPos =
          beat === "rings"
            ? { xFrac: 0.5, yFrac: 0.37 }
            : beat === "guardian"
              ? { xFrac: 0.72, yFrac: 0.28 }
              : beat === "caregiver"
                ? { xFrac: 0.28, yFrac: 0.28 }
                : beat === "handoff"
                  ? { xFrac: 0.5, yFrac: 0.25 }
                  : { xFrac: 0.5, yFrac: 0.31 };

        podPosRef.current.xFrac = lerp(podPosRef.current.xFrac, targetPos.xFrac, 0.12);
        podPosRef.current.yFrac = lerp(podPosRef.current.yFrac, targetPos.yFrac, 0.12);

        const targetWarm = beat === "handoff" ? 1 : 0;
        warmMixRef.current = lerp(warmMixRef.current, targetWarm, 0.12);

        setFrameTick((n) => (n + 1) % 100000);
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [beat, paused, reducedMotion]);

  // Master 8-beat choreography state machine
  useEffect(() => {
    if (reducedMotion || paused) return;
    const timers: ReturnType<typeof setTimeout>[] = [];

    if (beat === "loader") {
      timers.push(setTimeout(() => setLoaderPct(64), 160));
      timers.push(setTimeout(() => setLoaderPct(100), 520));
      timers.push(setTimeout(() => setBeat("wipe"), 820));
    } else if (beat === "wipe") {
      wipeProgress.setValue(0);
      Animated.timing(wipeProgress, {
        toValue: 1,
        duration: 820,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: true,
      }).start();
      timers.push(
        setTimeout(() => {
          setHeroWordsVisible(true);
          Animated.timing(heroEntrance, {
            toValue: 1,
            duration: 520,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }).start();
        }, 380)
      );
      timers.push(setTimeout(() => setBeat("hero"), 840));
    } else if (beat === "hero") {
      setHeroWordsVisible(true);
      Animated.timing(heroEntrance, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    } else if (beat === "activating") {
      Animated.parallel([
        Animated.timing(ctaScale, {
          toValue: 0.9,
          duration: 240,
          useNativeDriver: true,
        }),
        Animated.timing(heroEntrance, {
          toValue: 0,
          duration: 340,
          useNativeDriver: true,
        }),
      ]).start();
      timers.push(
        setTimeout(() => {
          setSegmentFill(0);
          setBeat("rings");
        }, 420)
      );
    } else if (beat === "rings") {
      ringsAnim.setValue(0);
      Animated.timing(ringsAnim, {
        toValue: 1,
        duration: 900,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
      timers.push(
        setTimeout(() => {
          setSegmentFill(0);
          setBeat("guardian");
        }, 2700)
      );
    } else if (beat === "guardian") {
      storyCardAnim.setValue(0);
      Animated.timing(storyCardAnim, {
        toValue: 1,
        duration: 480,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
      timers.push(
        setTimeout(() => {
          setSegmentFill(0);
          setBeat("caregiver");
        }, 3300)
      );
    } else if (beat === "caregiver") {
      storyCardAnim.setValue(0);
      Animated.timing(storyCardAnim, {
        toValue: 1,
        duration: 480,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    } else if (beat === "handoff") {
      Animated.timing(stageOpacity, {
        toValue: 0,
        duration: 780,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }).start();
      timers.push(setTimeout(() => onComplete(), 800));
    }

    return () => {
      timers.forEach((id) => clearTimeout(id));
    };
  }, [
    beat,
    ctaScale,
    heroEntrance,
    onComplete,
    paused,
    reducedMotion,
    ringsAnim,
    stageOpacity,
    storyCardAnim,
    wipeProgress,
  ]);

  // Smooth bottom segment progress indicator during story beats
  useEffect(() => {
    if (reducedMotion || paused) return;
    if (beat !== "rings" && beat !== "guardian" && beat !== "caregiver") return;
    const durationMs =
      beat === "rings" ? 2700 : beat === "guardian" ? 3300 : 3200;
    const started = Date.now();
    const id = setInterval(() => {
      const ratio = clamp((Date.now() - started) / durationMs, 0, 1);
      setSegmentFill(ratio);
      if (ratio >= 1) clearInterval(id);
    }, 60);
    return () => clearInterval(id);
  }, [beat, paused, reducedMotion]);

  const handleExplorePress = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    if (reducedMotion) {
      onComplete();
      return;
    }
    setPaused(false);
    setBeat("activating");
  }, [onComplete, reducedMotion]);

  const handleFinishIntoWelcome = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    setPaused(false);
    if (reducedMotion) {
      onComplete();
      return;
    }
    setBeat("handoff");
  }, [onComplete, reducedMotion]);

  const handleSkipPress = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    onSkip();
  }, [onSkip]);

  const handleJumpSegment = useCallback(
    (target: MobileOpeningBeat) => {
      if (target === "handoff") {
        handleFinishIntoWelcome();
        return;
      }
      setSegmentFill(0);
      setPaused(false);
      setBeat(target);
    },
    [handleFinishIntoWelcome]
  );

  // Derived SVG scene coordinates (recomputed lightly on each tick)
  void frameTick;
  const t = timeRef.current;
  const warmMix = reducedMotion ? 0 : warmMixRef.current;
  const safeW = Math.max(width, 320);
  const safeH = Math.max(height, 568);
  const podRadius = clamp(safeW * 0.21, 74, 108);
  const bobY = reducedMotion ? 0 : Math.sin(t * 1.45) * 7;
  const podCx =
    podPosRef.current.xFrac * safeW + pointerRef.current.x * 16;
  const podCy =
    podPosRef.current.yFrac * safeH + bobY + pointerRef.current.y * 10;

  const skyTop = mixRgb([25, 19, 46], [255, 249, 245], warmMix);
  const skyMid = mixRgb([40, 17, 71], [255, 236, 222], warmMix);
  const skyBot = mixRgb([62, 20, 92], [255, 222, 198], warmMix);
  const ridgeBack = mixRgb([56, 22, 92], [244, 189, 152], warmMix);
  const ridgeFront = mixRgb([34, 11, 58], [229, 140, 88], warmMix);

  const activeSegmentIndex =
    beat === "rings"
      ? 0
      : beat === "guardian"
        ? 1
        : beat === "caregiver"
          ? 2
          : beat === "handoff"
            ? 3
            : -1;

  const showStoryHud =
    beat === "rings" || beat === "guardian" || beat === "caregiver";

  // Diagonal loader curtain translate across portrait screen
  const curtainTranslateX = wipeProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -safeW * 1.45],
  });
  const curtainTranslateY = wipeProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -safeH * 0.25],
  });

  const line1Words = copy.cyera.heroLine1.split(/\s+/).filter(Boolean);
  const line2Words = copy.cyera.heroLine2.split(/\s+/).filter(Boolean);

  return (
    <Animated.View
      testID="mobile-opening-stage"
      style={[styles.root, { opacity: stageOpacity }]}
      {...panResponder.panHandlers}
    >
      {/* Unified 3D Cel-Shaded Cosmos & Shongi Care Pod SVG */}
      <Svg
        width={safeW}
        height={safeH}
        viewBox={`0 0 ${safeW} ${safeH}`}
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <LinearGradient id="cosmosSky" x1="0" y1="0" x2="0.15" y2="1">
            <Stop offset="0%" stopColor={skyTop} />
            <Stop offset="55%" stopColor={skyMid} />
            <Stop offset="100%" stopColor={skyBot} />
          </LinearGradient>

          <RadialGradient id="podAura" cx="50%" cy="50%" r="50%">
            <Stop
              offset="0%"
              stopColor={mixRgb([184, 112, 255], [255, 146, 78], warmMix)}
              stopOpacity={0.42}
            />
            <Stop
              offset="55%"
              stopColor={mixRgb([124, 48, 214], [255, 120, 48], warmMix)}
              stopOpacity={0.14}
            />
            <Stop offset="100%" stopColor={skyMid} stopOpacity={0} />
          </RadialGradient>

          <RadialGradient id="podShellGrad" cx="35%" cy="30%" r="72%">
            <Stop
              offset="0%"
              stopColor={mixRgb([238, 212, 255], [255, 236, 216], warmMix)}
            />
            <Stop
              offset="45%"
              stopColor={mixRgb([176, 110, 240], [255, 142, 72], warmMix)}
            />
            <Stop
              offset="82%"
              stopColor={mixRgb([106, 36, 174], [234, 86, 12], warmMix)}
            />
            <Stop
              offset="100%"
              stopColor={mixRgb([58, 18, 102], [176, 54, 8], warmMix)}
            />
          </RadialGradient>

          <RadialGradient id="heartGlow" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="#FF9A56" stopOpacity={0.85} />
            <Stop offset="60%" stopColor="#FF5900" stopOpacity={0.28} />
            <Stop offset="100%" stopColor="#FF5900" stopOpacity={0} />
          </RadialGradient>
        </Defs>

        {/* Deep twilight cosmos background */}
        <Rect x={0} y={0} width={safeW} height={safeH} fill="url(#cosmosSky)" />

        {/* Subtle twinkling stars */}
        {STARS.map((s, i) => {
          const alpha =
            (0.28 + 0.55 * (0.5 + 0.5 * Math.sin(t * 1.8 + s.phase))) *
            (1 - warmMix * 0.85);
          return (
            <Circle
              key={`star-${i}`}
              cx={s.xFrac * safeW}
              cy={s.yFrac * safeH}
              r={s.r}
              fill="#F3E6FF"
              opacity={alpha}
            />
          );
        })}

        {/* Distant planetary horizon ridges */}
        <Path
          d={`M 0 ${(safeH * 0.74).toFixed(1)} Q ${(safeW * 0.25).toFixed(1)} ${(safeH * 0.68).toFixed(1)}, ${(safeW * 0.52).toFixed(1)} ${(safeH * 0.72).toFixed(1)} T ${safeW.toFixed(1)} ${(safeH * 0.7).toFixed(1)} L ${safeW.toFixed(1)} ${safeH.toFixed(1)} L 0 ${safeH.toFixed(1)} Z`}
          fill={ridgeBack}
          opacity={0.78}
        />

        {/* Left & right dark canyon framing silhouettes */}
        <Polygon
          points={`0,${(safeH * 0.14).toFixed(1)} ${(safeW * 0.12).toFixed(1)},${(safeH * 0.32).toFixed(1)} ${(safeW * 0.08).toFixed(1)},${(safeH * 0.62).toFixed(1)} ${(safeW * 0.19).toFixed(1)},${safeH.toFixed(1)} 0,${safeH.toFixed(1)}`}
          fill={ridgeFront}
          opacity={0.85 * (1 - warmMix * 0.7)}
        />
        <Polygon
          points={`${safeW.toFixed(1)},${(safeH * 0.16).toFixed(1)} ${(safeW * 0.89).toFixed(1)},${(safeH * 0.36).toFixed(1)} ${(safeW * 0.93).toFixed(1)},${(safeH * 0.65).toFixed(1)} ${(safeW * 0.81).toFixed(1)},${safeH.toFixed(1)} ${safeW.toFixed(1)},${safeH.toFixed(1)}`}
          fill={ridgeFront}
          opacity={0.85 * (1 - warmMix * 0.7)}
        />

        {/* Foreground planetary rim arc */}
        <Ellipse
          cx={safeW * 0.5}
          cy={safeH * 1.07}
          rx={safeW * 0.78}
          ry={safeH * 0.2}
          fill={ridgeFront}
          opacity={0.92}
        />

        {/* Concentric orbital rings during rings / guardian / caregiver beats */}
        {beat === "rings" || beat === "guardian" || beat === "caregiver" ? (
          <G opacity={beat === "rings" ? 0.92 : 0.38}>
            <Circle
              cx={podCx}
              cy={podCy}
              r={podRadius * 1.42}
              fill="none"
              stroke="#C6FA7A"
              strokeWidth={1.6}
              opacity={0.75}
            />
            <Circle
              cx={podCx}
              cy={podCy}
              r={podRadius * 1.82}
              fill="none"
              stroke="rgba(232,208,255,0.45)"
              strokeWidth={1.2}
              strokeDasharray="6 8"
            />
            <Circle
              cx={podCx}
              cy={podCy}
              r={podRadius * 2.25}
              fill="none"
              stroke="rgba(232,208,255,0.2)"
              strokeWidth={1}
            />
            {/* Orbiting accent dot */}
            <Circle
              cx={podCx + Math.cos(t * 1.4) * podRadius * 1.42}
              cy={podCy + Math.sin(t * 1.4) * podRadius * 1.42}
              r={4.5}
              fill="#C6FA7A"
            />
            <Circle
              cx={podCx + Math.cos(-t * 0.9 + 1.8) * podRadius * 1.82}
              cy={podCy + Math.sin(-t * 0.9 + 1.8) * podRadius * 1.82}
              r={4}
              fill="#FF8A42"
            />
          </G>
        ) : null}

        {/* Floating 3D Cel-Shaded Polyhedra & Lime Prism Shards */}
        {COSMOS_SHARDS.map((shard, idx) => {
          const sx =
            shard.xFrac * safeW + pointerRef.current.x * 24 * shard.depth;
          const sy =
            shard.yFrac * safeH +
            (reducedMotion
              ? 0
              : Math.sin(t * shard.bobFreq + shard.phase) * shard.bobAmp) +
            pointerRef.current.y * 16 * shard.depth;
          const rot: Vec3 = [
            shard.rot[0] + t * shard.rotSpeed[0],
            shard.rot[1] + t * shard.rotSpeed[1],
            shard.rot[2] + t * shard.rotSpeed[2],
          ];
          const polys = projectMeshToPolygons(
            shard.mesh,
            sx,
            sy,
            shard.radiusFrac * safeW,
            rot,
            shard.palette,
            shard.rimStroke
          );
          return (
            <G key={`shard-${idx}`} opacity={1 - warmMix * 0.8}>
              {polys.map((poly, pIdx) => (
                <Polygon
                  key={`p-${idx}-${pIdx}`}
                  points={poly.points}
                  fill={poly.fill}
                  stroke={poly.stroke ?? "rgba(18,5,34,0.35)"}
                  strokeWidth={0.8}
                />
              ))}
            </G>
          );
        })}

        {/* 3D Rotating Cel-Shaded Shongi Care Pod */}
        <CarePodSvg
          cx={podCx}
          cy={podCy}
          radius={podRadius}
          yaw={reducedMotion ? 0.15 : t * 0.55 + pointerRef.current.x * 0.45}
          pitch={0.14 + pointerRef.current.y * 0.18}
          warmMix={warmMix}
          pulse={t}
        />
      </Svg>

      {/* Top Safe-Area Header (visible once curtain clears) */}
      {beat !== "loader" ? (
        <View
          style={[
            styles.topBar,
            { paddingTop: Math.max(insets.top, 14) + 6 },
          ]}
        >
          <View style={styles.brandRow}>
            <Text style={styles.brandWordmark}>{copy.brand.replace(".", "")}</Text>
            <View style={styles.brandDot} />
          </View>

          <View style={styles.topActions}>
            <Pressable
              testID="opening-lang-toggle"
              onPress={onToggleLanguage}
              accessibilityRole="button"
              accessibilityLabel={
                isBengali ? "Switch language to English" : "বাংলায় দেখুন"
              }
              style={({ pressed }) => [
                styles.ghostPill,
                { opacity: pressed ? 0.78 : 1 },
              ]}
            >
              <Ionicons name="language-outline" size={14} color="#FFFFFF" />
              <Text style={styles.ghostPillText}>
                {isBengali ? "EN" : "বাংলা"}
              </Text>
            </Pressable>

            <Pressable
              testID="opening-sign-in-btn"
              onPress={onSignIn}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.signInPill,
                { opacity: pressed ? 0.85 : 1 },
              ]}
            >
              <Text style={styles.signInPillText}>{copy.signIn}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Hero Editorial Headline & Morphing Explore CTA (below the Care Pod) */}
      {beat === "hero" || beat === "wipe" || beat === "activating" ? (
        <Animated.View
          pointerEvents={beat === "hero" ? "auto" : "none"}
          style={[
            styles.heroOverlay,
            {
              top: safeH * 0.51,
              opacity: heroWordsVisible ? heroEntrance : 0,
              transform: [
                {
                  translateY: heroEntrance.interpolate({
                    inputRange: [0, 1],
                    outputRange: [22, 0],
                  }),
                },
              ],
            },
          ]}
        >
          <View style={styles.headlineWrap}>
            <View style={styles.wordRow}>
              {line1Words.map((w, i) => (
                <Text
                  key={`l1-${i}`}
                  style={[
                    styles.heroHeadline,
                    isBengali && styles.heroHeadlineBn,
                  ]}
                >
                  {w}
                  {i < line1Words.length - 1 ? " " : ""}
                </Text>
              ))}
            </View>
            <View style={styles.wordRow}>
              {line2Words.map((w, i) => (
                <Text
                  key={`l2-${i}`}
                  style={[
                    styles.heroHeadlineMuted,
                    isBengali && styles.heroHeadlineBn,
                  ]}
                >
                  {w}
                  {i < line2Words.length - 1 ? " " : ""}
                </Text>
              ))}
            </View>
          </View>

          <Text style={styles.heroSubtitle}>
            {isBengali
              ? "ওষুধ, খাবার ও ভালোবাসার প্রতিদিনের খবর—একটি শান্ত ঠিকানায়।"
              : "Daily medicines, meals, and warm family check-ins in one calm place."}
          </Text>

          <Animated.View style={{ transform: [{ scale: ctaScale }] }}>
            <Pressable
              testID="opening-explore-btn"
              onPress={handleExplorePress}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.exploreBtn,
                { opacity: pressed ? 0.9 : 1 },
              ]}
            >
              <Text style={styles.exploreBtnText}>{copy.cyera.exploreCta}</Text>
              <View style={styles.exploreArrowTile}>
                <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
              </View>
            </Pressable>
          </Animated.View>
        </Animated.View>
      ) : null}

      {/* Beat 4: Concentric Rings Caption */}
      {beat === "rings" ? (
        <Animated.View
          style={[
            styles.ringsCaptionWrap,
            {
              top: safeH * 0.62,
              opacity: ringsAnim,
              transform: [
                {
                  translateY: ringsAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [18, 0],
                  }),
                },
              ],
            },
          ]}
        >
          <Text style={styles.storyEyebrow}>
            {isBengali ? "সঙ্গী পরিবার" : "SHONGI FAMILY"}
          </Text>
          <Text style={styles.storyTitle}>{copy.cyera.ringsLeft}</Text>
          <Text style={styles.storySubtitleLight}>{copy.cyera.ringsRight}</Text>
        </Animated.View>
      ) : null}

      {/* Beat 5 & 6: Guardian & Caregiver Storytelling Cards */}
      {beat === "guardian" || beat === "caregiver" ? (
        <Animated.View
          style={[
            styles.storyCardWrap,
            {
              top: safeH * 0.5,
              opacity: storyCardAnim,
              transform: [
                {
                  translateY: storyCardAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [24, 0],
                  }),
                },
              ],
            },
          ]}
        >
          <View style={styles.storyCard}>
            <View style={styles.storyPillRow}>
              <View
                style={[
                  styles.storyIconBadge,
                  {
                    backgroundColor:
                      beat === "guardian" ? "#FF5900" : "#C6FA7A",
                  },
                ]}
              >
                <Ionicons
                  name={beat === "guardian" ? "sunny-outline" : "heart-outline"}
                  size={18}
                  color={beat === "guardian" ? "#FFFFFF" : "#19132E"}
                />
              </View>
              <Text style={styles.storyEyebrow}>
                {beat === "guardian"
                  ? isBengali
                    ? "গার্ডিয়ান · বাবা ও মা"
                    : "GUARDIAN · PARENTS"
                  : isBengali
                    ? "কেয়ারগিভার · সন্তান"
                    : "CAREGIVER · CHILDREN"}
              </Text>
            </View>

            <Text style={styles.storyCardTitle}>
              {beat === "guardian"
                ? copy.cyera.guardianTitle
                : copy.cyera.caregiverTitle}
            </Text>
            <Text style={styles.storyCardBody}>
              {beat === "guardian"
                ? copy.cyera.guardianBody
                : copy.cyera.caregiverBody}
            </Text>

            {beat === "caregiver" ? (
              <Pressable
                testID="opening-finish-btn"
                onPress={handleFinishIntoWelcome}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.finishBtn,
                  { opacity: pressed ? 0.9 : 1 },
                ]}
              >
                <Text style={styles.finishBtnText}>
                  {copy.cyera.seeHowItWorks}
                </Text>
                <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
              </Pressable>
            ) : null}
          </View>
        </Animated.View>
      ) : null}

      {/* Bottom Safe-Area Story HUD & Skip Control */}
      {beat !== "loader" && beat !== "handoff" ? (
        <View
          style={[
            styles.bottomHud,
            { paddingBottom: Math.max(insets.bottom, 16) + 8 },
          ]}
        >
          {showStoryHud ? (
            <View style={styles.segmentTrackRow}>
              {STORY_SEGMENTS.map((seg, idx) => {
                const fillPct =
                  idx < activeSegmentIndex
                    ? 100
                    : idx === activeSegmentIndex
                      ? Math.round(segmentFill * 100)
                      : 0;
                return (
                  <Pressable
                    key={seg.beat}
                    onPress={() => handleJumpSegment(seg.beat)}
                    accessibilityRole="button"
                    accessibilityLabel={isBengali ? seg.labelBn : seg.labelEn}
                    style={styles.segmentHit}
                  >
                    <View style={styles.segmentRail}>
                      <View
                        style={[
                          styles.segmentFill,
                          { width: `${fillPct}%` },
                        ]}
                      />
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          <View style={styles.hudActionsRow}>
            {showStoryHud ? (
              <Pressable
                testID="opening-pause-btn"
                onPress={() => setPaused((p) => !p)}
                accessibilityRole="button"
                style={styles.hudChip}
              >
                <Ionicons
                  name={paused ? "play" : "pause"}
                  size={14}
                  color="#FFFFFF"
                />
                <Text style={styles.hudChipText}>
                  {paused ? copy.resumeStory : copy.pauseStory}
                </Text>
              </Pressable>
            ) : (
              <View />
            )}

            <Pressable
              testID="opening-skip-btn"
              onPress={handleSkipPress}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.hudChip,
                { opacity: pressed ? 0.78 : 1 },
              ]}
            >
              <Text style={styles.hudChipText}>{copy.skip}</Text>
              <Ionicons name="chevron-forward" size={14} color="#FFFFFF" />
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Beat 1 & 2: Saturated #67218A Purple Loading Curtain with Diagonal Wipe Reveal */}
      {beat === "loader" || beat === "wipe" ? (
        <Animated.View
          pointerEvents={beat === "loader" ? "auto" : "none"}
          style={[
            StyleSheet.absoluteFill,
            {
              transform: [
                { translateX: curtainTranslateX },
                { translateY: curtainTranslateY },
              ],
            },
          ]}
        >
          <Svg
            width={safeW * 1.45}
            height={safeH * 1.25}
            viewBox={`0 0 ${safeW * 1.45} ${safeH * 1.25}`}
            style={StyleSheet.absoluteFill}
          >
            <Defs>
              <LinearGradient id="loaderCurtain" x1="0" y1="0" x2="0.8" y2="1">
                <Stop offset="0%" stopColor="#722699" />
                <Stop offset="55%" stopColor="#67218A" />
                <Stop offset="100%" stopColor="#4A156B" />
              </LinearGradient>
            </Defs>
            {/* Diagonal trailing right edge for crisp cinematic wipe */}
            <Polygon
              points={`0,0 ${(safeW * 1.42).toFixed(1)},0 ${(safeW * 1.06).toFixed(1)},${(safeH * 1.25).toFixed(1)} 0,${(safeH * 1.25).toFixed(1)}`}
              fill="url(#loaderCurtain)"
            />
            {/* Decorative floating crystal accent on the loader curtain */}
            <Polygon
              points={`${(safeW * 0.5).toFixed(1)},${(safeH * 0.56).toFixed(1)} ${(safeW * 0.5 + 11).toFixed(1)},${(safeH * 0.56 + 11).toFixed(1)} ${(safeW * 0.5).toFixed(1)},${(safeH * 0.56 + 22).toFixed(1)} ${(safeW * 0.5 - 11).toFixed(1)},${(safeH * 0.56 + 11).toFixed(1)}`}
              fill="#C6FA7A"
            />
          </Svg>

          <View style={styles.loaderCenter}>
            <View style={styles.brandRow}>
              <Text style={styles.loaderBrand}>
                {copy.brand.replace(".", "")}
              </Text>
              <View style={styles.loaderBrandDot} />
            </View>
            <Text style={styles.loaderSubtitle}>{copy.cyera.loading}</Text>

            <View style={styles.loaderProgressRail}>
              <View
                style={[
                  styles.loaderProgressBar,
                  { width: `${loaderPct}%` },
                ]}
              />
            </View>
          </View>

          {/* Skip control accessible from frame 1 during loader */}
          {beat === "loader" ? (
            <View
              style={[
                styles.loaderSkipWrap,
                { paddingBottom: Math.max(insets.bottom, 20) + 8 },
              ]}
            >
              <Pressable
                testID="opening-skip-btn"
                onPress={handleSkipPress}
                accessibilityRole="button"
                style={styles.hudChip}
              >
                <Text style={styles.hudChipText}>{copy.skip}</Text>
                <Ionicons name="chevron-forward" size={14} color="#FFFFFF" />
              </Pressable>
            </View>
          ) : null}
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 40,
    backgroundColor: "#19132E",
  },
  topBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    paddingHorizontal: 20,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 2,
  },
  brandWordmark: {
    color: "#FFFFFF",
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  brandDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#FF5900",
    marginLeft: 1,
  },
  topActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  ghostPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.14)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.22)",
  },
  ghostPillText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  signInPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
  },
  signInPillText: {
    color: "#19132E",
    fontSize: 13,
    fontWeight: "800",
  },
  heroOverlay: {
    position: "absolute",
    left: 22,
    right: 22,
    alignItems: "center",
    gap: 14,
  },
  headlineWrap: {
    alignItems: "center",
    gap: 4,
  },
  wordRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
  },
  heroHeadline: {
    color: "#FFFFFF",
    fontSize: 30,
    lineHeight: 37,
    fontWeight: "800",
    letterSpacing: -0.6,
    textAlign: "center",
  },
  heroHeadlineMuted: {
    color: "#E8D4FF",
    fontSize: 28,
    lineHeight: 35,
    fontWeight: "700",
    letterSpacing: -0.4,
    textAlign: "center",
  },
  heroHeadlineBn: {
    letterSpacing: 0,
    lineHeight: 42,
  },
  heroSubtitle: {
    color: "rgba(243,230,255,0.85)",
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
    maxWidth: 320,
  },
  exploreBtn: {
    marginTop: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: "#160D29",
    borderWidth: 1.5,
    borderColor: "rgba(218,176,255,0.45)",
    paddingLeft: 22,
    paddingRight: 8,
    paddingVertical: 8,
    borderRadius: 18,
    minHeight: 56,
  },
  exploreBtnText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "800",
  },
  exploreArrowTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#FF5900",
    alignItems: "center",
    justifyContent: "center",
  },
  ringsCaptionWrap: {
    position: "absolute",
    left: 24,
    right: 24,
    alignItems: "center",
    gap: 6,
  },
  storyEyebrow: {
    color: "#C6FA7A",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1.2,
  },
  storyTitle: {
    color: "#FFFFFF",
    fontSize: 30,
    lineHeight: 38,
    fontWeight: "800",
    textAlign: "center",
  },
  storySubtitleLight: {
    color: "#E6D2FF",
    fontSize: 22,
    lineHeight: 30,
    fontWeight: "600",
    textAlign: "center",
  },
  storyCardWrap: {
    position: "absolute",
    left: 20,
    right: 20,
  },
  storyCard: {
    backgroundColor: "rgba(26, 13, 52, 0.86)",
    borderWidth: 1.2,
    borderColor: "rgba(220, 182, 255, 0.35)",
    borderRadius: 24,
    padding: 22,
    gap: 10,
  },
  storyPillRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  storyIconBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  storyCardTitle: {
    color: "#FFFFFF",
    fontSize: 26,
    lineHeight: 34,
    fontWeight: "800",
  },
  storyCardBody: {
    color: "#EFE4FF",
    fontSize: 16,
    lineHeight: 24,
  },
  finishBtn: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#FF5900",
    borderRadius: 16,
    minHeight: 52,
    paddingHorizontal: 20,
  },
  finishBtnText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "800",
  },
  bottomHud: {
    position: "absolute",
    bottom: 0,
    left: 20,
    right: 20,
    gap: 12,
  },
  segmentTrackRow: {
    flexDirection: "row",
    gap: 8,
  },
  segmentHit: {
    flex: 1,
    paddingVertical: 8,
  },
  segmentRail: {
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.22)",
    overflow: "hidden",
  },
  segmentFill: {
    height: "100%",
    backgroundColor: "#C6FA7A",
    borderRadius: 2,
  },
  hudActionsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  hudChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.14)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.22)",
  },
  hudChipText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  loaderCenter: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 32,
  },
  loaderBrand: {
    color: "#FFFFFF",
    fontSize: 38,
    fontWeight: "800",
    letterSpacing: -0.8,
  },
  loaderBrandDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#FF5900",
    marginLeft: 2,
  },
  loaderSubtitle: {
    color: "rgba(255,255,255,0.82)",
    fontSize: 15,
    fontWeight: "600",
    letterSpacing: 0.4,
  },
  loaderProgressRail: {
    marginTop: 18,
    width: 170,
    height: 3,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.22)",
    overflow: "hidden",
  },
  loaderProgressBar: {
    height: "100%",
    backgroundColor: "#C6FA7A",
    borderRadius: 2,
  },
  loaderSkipWrap: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: "center",
  },
});
