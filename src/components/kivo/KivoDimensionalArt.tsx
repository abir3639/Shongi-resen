"use client";

import React, { useEffect, useRef, useState } from "react";

interface KivoTiledSphereProps {
  tone?: "orange" | "alabaster";
  size?: number;
  rotate?: boolean;
  className?: string;
}

interface SphereTile {
  lat: number;
  lon: number;
  dLat: number;
  dLon: number;
  radialBoost: number;
  phase: number;
}

/**
 * Signed distance helper suggesting two gentle cupped hands cradling a small heart
 * in spherical (lat, lon) coordinates, creating varied tile extrusion depth on the
 * rotating Kivo sphere silhouette.
 */
function reliefBoostAt(lat: number, lon: number): number {
  const absLon = Math.abs(lon);
  // Central warm heart relief near equatorial front
  const hy = lat - 0.12;
  const hx = absLon * 1.15;
  const heartDist = Math.hypot(hx, hy - Math.pow(hx, 0.72) * 0.45);
  if (heartDist < 0.34) return 0.085;
  // Two gentle cradling arcs below left & right
  const cup = Math.abs(lat + 0.32 - 0.25 * (absLon * absLon));
  if (absLon > 0.14 && absLon < 0.78 && cup < 0.13) return 0.065;
  return 0;
}

function buildSphereTiles(): SphereTile[] {
  const tiles: SphereTile[] = [];
  const latBands = 16;
  for (let i = 1; i < latBands; i++) {
    const phi = -Math.PI / 2 + (i / latBands) * Math.PI;
    const cosPhi = Math.cos(phi);
    const ringCount = Math.max(8, Math.round(28 * cosPhi));
    const dLat = (Math.PI / latBands) * 0.78;
    const dLon = ((Math.PI * 2) / ringCount) * 0.78;
    for (let j = 0; j < ringCount; j++) {
      const lon = (j / ringCount) * Math.PI * 2 - Math.PI;
      const boost = reliefBoostAt(phi, lon);
      const jitter = (((i * 37 + j * 19) % 11) - 5) * 0.005;
      tiles.push({
        lat: phi,
        lon,
        dLat,
        dLon,
        radialBoost: 1 + boost + jitter,
        phase: (i * 0.7 + j * 0.4) % (Math.PI * 2),
      });
    }
  }
  return tiles;
}

const SPHERE_TILES = buildSphereTiles();

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function tileColor(
  ndotl: number,
  tone: "orange" | "alabaster",
  boost: number
): string {
  const shade = Math.max(0, Math.min(1, ndotl * 0.85 + 0.22 + (boost - 1) * 1.4));
  if (tone === "alabaster") {
    const r = Math.round(lerp(186, 255, shade));
    const g = Math.round(lerp(182, 252, shade));
    const b = Math.round(lerp(178, 249, shade));
    return `rgb(${r},${g},${b})`;
  }
  if (shade > 0.7) {
    const k = (shade - 0.7) / 0.3;
    const r = Math.round(lerp(255, 255, k));
    const g = Math.round(lerp(185, 241, k));
    const b = Math.round(lerp(130, 214, k));
    return `rgb(${r},${g},${b})`;
  }
  const k = shade / 0.7;
  const r = Math.round(lerp(174, 255, k));
  const g = Math.round(lerp(56, 185, k));
  const b = Math.round(lerp(8, 130, k));
  return `rgb(${r},${g},${b})`;
}

/**
 * Tactile rotating sphere built from individually beveled 3D tiles with gaps,
 * directional upper-left light, soft base shadow, and a clean non-canvas fallback.
 */
export function KivoTiledSphere({
  tone = "orange",
  size = 340,
  rotate = true,
  className = "",
}: KivoTiledSphereProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const check = () => {
      const a11yOff = document.documentElement.classList.contains(
        "a11y-reduced-motion"
      );
      setReduced(mq.matches || a11yOff);
    };
    check();
    mq.addEventListener("change", check);
    const mo = new MutationObserver(check);
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => {
      mq.removeEventListener("change", check);
      mo.disconnect();
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let inView = true;
    const io = new IntersectionObserver(
      (entries) => {
        inView = entries.some((e) => e.isIntersecting);
      },
      { threshold: 0.05 }
    );
    io.observe(wrap);

    const dpr = Math.min(
      window.innerWidth < 768 ? 1.75 : 2,
      window.devicePixelRatio || 1
    );
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);

    // Light vector from upper-left front
    const lx = -0.52;
    const ly = -0.62;
    const lz = 0.59;

    const render = (yaw: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      const cx = size * 0.5;
      const cy = size * 0.48;
      const radius = size * 0.375;

      // Soft ambient contact shadow beneath the sphere
      const shadowGrad = ctx.createRadialGradient(
        cx,
        cy + radius * 0.94,
        radius * 0.1,
        cx,
        cy + radius * 0.94,
        radius * 0.85
      );
      if (tone === "alabaster") {
        shadowGrad.addColorStop(0, "rgba(25, 25, 25, 0.16)");
        shadowGrad.addColorStop(1, "rgba(25, 25, 25, 0)");
      } else {
        shadowGrad.addColorStop(0, "rgba(128, 36, 0, 0.35)");
        shadowGrad.addColorStop(1, "rgba(128, 36, 0, 0)");
      }
      ctx.save();
      ctx.translate(0, radius * 0.18);
      ctx.scale(1, 0.28);
      ctx.fillStyle = shadowGrad;
      ctx.beginPath();
      ctx.arc(cx, (cy + radius * 0.84) / 0.28 - radius * 0.18, radius * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Core warm crevice sphere (shows inside gaps between beveled tiles)
      const coreGrad = ctx.createRadialGradient(
        cx - radius * 0.34,
        cy - radius * 0.36,
        radius * 0.08,
        cx,
        cy,
        radius * 0.98
      );
      if (tone === "alabaster") {
        coreGrad.addColorStop(0, "#F5F2EF");
        coreGrad.addColorStop(0.65, "#DCD6D0");
        coreGrad.addColorStop(1, "#A8A29C");
      } else {
        coreGrad.addColorStop(0, "#FFA568");
        coreGrad.addColorStop(0.55, "#EA5E12");
        coreGrad.addColorStop(1, "#8C2900");
      }
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 0.96, 0, Math.PI * 2);
      ctx.fill();

      const tiltX = -0.18;
      const cosTx = Math.cos(tiltX);
      const sinTx = Math.sin(tiltX);

      const projected: {
        z: number;
        pts: [number, number][];
        fill: string;
        stroke: string;
      }[] = [];

      const project = (lat: number, lon: number, rScale: number): [number, number, number] => {
        const a = lon + yaw;
        const x0 = Math.cos(lat) * Math.sin(a) * rScale;
        const y0 = Math.sin(lat) * rScale;
        const z0 = Math.cos(lat) * Math.cos(a) * rScale;
        const y1 = y0 * cosTx - z0 * sinTx;
        const z1 = y0 * sinTx + z0 * cosTx;
        return [cx + x0 * radius, cy + y1 * radius, z1];
      };

      for (const tile of SPHERE_TILES) {
        const [, , nz] = project(tile.lat, tile.lon, 1);
        if (nz < -0.14) continue;

        const a = tile.lon + yaw;
        const nx0 = Math.cos(tile.lat) * Math.sin(a);
        const ny0 = Math.sin(tile.lat);
        const nz0 = Math.cos(tile.lat) * Math.cos(a);
        const ny1 = ny0 * cosTx - nz0 * sinTx;
        const nz1 = ny0 * sinTx + nz0 * cosTx;

        const ndotl = nx0 * lx + ny1 * ly + nz1 * lz;
        const p1 = project(tile.lat - tile.dLat / 2, tile.lon - tile.dLon / 2, tile.radialBoost);
        const p2 = project(tile.lat - tile.dLat / 2, tile.lon + tile.dLon / 2, tile.radialBoost);
        const p3 = project(tile.lat + tile.dLat / 2, tile.lon + tile.dLon / 2, tile.radialBoost);
        const p4 = project(tile.lat + tile.dLat / 2, tile.lon - tile.dLon / 2, tile.radialBoost);

        projected.push({
          z: nz1,
          pts: [
            [p1[0], p1[1]],
            [p2[0], p2[1]],
            [p3[0], p3[1]],
            [p4[0], p4[1]],
          ],
          fill: tileColor(ndotl, tone, tile.radialBoost),
          stroke:
            tone === "alabaster"
              ? "rgba(120,114,108,0.28)"
              : "rgba(125,35,0,0.32)",
        });
      }

      projected.sort((a, b) => a.z - b.z);
      ctx.lineWidth = 0.85;
      ctx.lineJoin = "round";
      for (const q of projected) {
        ctx.fillStyle = q.fill;
        ctx.strokeStyle = q.stroke;
        ctx.beginPath();
        ctx.moveTo(q.pts[0][0], q.pts[0][1]);
        ctx.lineTo(q.pts[1][0], q.pts[1][1]);
        ctx.lineTo(q.pts[2][0], q.pts[2][1]);
        ctx.lineTo(q.pts[3][0], q.pts[3][1]);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    };

    render(0.42);
    if (!rotate || reduced) {
      return () => io.disconnect();
    }

    let rafId = 0;
    let start = 0;
    const tick = (now: number) => {
      if (!start) start = now;
      if (!document.hidden && inView) {
        const yaw = 0.42 + ((now - start) / 1000) * 0.24;
        render(yaw);
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      io.disconnect();
    };
  }, [rotate, reduced, size, tone]);

  return (
    <div
      ref={wrapRef}
      aria-hidden="true"
      className={`relative flex items-center justify-center ${className}`}
    >
      <canvas
        ref={canvasRef}
        style={{ width: "100%", maxWidth: `${size}px`, aspectRatio: "1 / 1" }}
        className="block h-auto"
      />
    </div>
  );
}

/** Tactile pill organizer illustration with compartment lids & soft shadows */
export function PillOrganizerArt({ className = "w-28 h-28" }: { className?: string }) {
  return (
    <svg viewBox="0 0 180 140" fill="none" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id="pill-tray" x1="20" y1="24" x2="160" y2="122" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#F0EAE3" />
        </linearGradient>
        <linearGradient id="pill-cap-o" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFA568" />
          <stop offset="100%" stopColor="#FF5900" />
        </linearGradient>
      </defs>
      <ellipse cx="90" cy="124" rx="68" ry="10" fill="#D5B8A0" fillOpacity="0.45" />
      <rect x="22" y="34" width="136" height="82" rx="22" fill="url(#pill-tray)" stroke="#E3D7CB" strokeWidth="2" />
      <rect x="33" y="45" width="34" height="58" rx="12" fill="#FFF2E8" stroke="#F0D7C5" />
      <rect x="73" y="45" width="34" height="58" rx="12" fill="#FFF7F1" stroke="#EAEAEA" />
      <rect x="113" y="45" width="34" height="58" rx="12" fill="#FFF7F1" stroke="#EAEAEA" />
      {/* Sculpted morning tablet + capsule */}
      <ellipse cx="50" cy="68" rx="10" ry="6" fill="url(#pill-cap-o)" />
      <ellipse cx="50" cy="84" rx="7" ry="7" fill="#FFFFFF" stroke="#E0CFC2" strokeWidth="1.5" />
      <circle cx="90" cy="74" r="8" fill="#FFD3B0" stroke="#F2AC7A" strokeWidth="1.5" />
      <rect x="122" y="64" width="16" height="20" rx="8" fill="#FF8A42" fillOpacity="0.25" />
      {/* Open top translucent compartment lid */}
      <path d="M33 48C33 34 40 24 50 24C60 24 67 34 67 48H33Z" fill="#FF8A42" fillOpacity="0.18" stroke="#FF8A42" strokeOpacity="0.55" />
    </svg>
  );
}

/** Tactile glazed ceramic meal bowl illustration with rim highlights */
export function MealsCeramicArt({ className = "w-64 h-64" }: { className?: string }) {
  return (
    <svg viewBox="0 0 280 260" fill="none" aria-hidden="true" className={className}>
      <defs>
        <radialGradient id="bowl-rim" cx="38%" cy="32%" r="72%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="55%" stopColor="#FFE9D8" />
          <stop offset="100%" stopColor="#D67C46" />
        </radialGradient>
        <linearGradient id="bowl-body" x1="56" y1="90" x2="210" y2="215" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFF7F0" />
          <stop offset="52%" stopColor="#F5CCB0" />
          <stop offset="100%" stopColor="#C4581B" />
        </linearGradient>
      </defs>
      <ellipse cx="140" cy="212" rx="88" ry="18" fill="#8C2900" fillOpacity="0.28" />
      {/* Warm porcelain outer body */}
      <path d="M46 112C46 172 86 206 140 206C194 206 234 172 234 112H46Z" fill="url(#bowl-body)" />
      {/* Inner rice & dal warm highlights */}
      <ellipse cx="140" cy="112" rx="94" ry="30" fill="url(#bowl-rim)" />
      <ellipse cx="140" cy="114" rx="76" ry="20" fill="#FFF3E0" />
      <ellipse cx="122" cy="114" rx="28" ry="11" fill="#FFD17A" />
      <ellipse cx="164" cy="112" rx="22" ry="9" fill="#FF8C52" fillOpacity="0.45" />
      {/* Rising warm steam arcs */}
      <path d="M108 74C102 60 112 52 108 38" stroke="#FFFFFF" strokeOpacity="0.7" strokeWidth="4" strokeLinecap="round" />
      <path d="M142 66C136 52 146 44 142 30" stroke="#FFFFFF" strokeOpacity="0.85" strokeWidth="4" strokeLinecap="round" />
      <path d="M174 74C168 60 178 52 174 38" stroke="#FFFFFF" strokeOpacity="0.65" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

/** Tactile paired game tiles illustration with bevels & shadows */
export function GamesTilesArt({ className = "w-64 h-64" }: { className?: string }) {
  return (
    <svg viewBox="0 0 280 260" fill="none" aria-hidden="true" className={className}>
      <ellipse cx="140" cy="214" rx="92" ry="16" fill="#8C2900" fillOpacity="0.28" />
      {/* Back left beveled cream tile */}
      <g transform="rotate(-10 105 130)">
        <rect x="44" y="64" width="108" height="128" rx="24" fill="#E8C2A4" />
        <rect x="44" y="56" width="108" height="128" rx="24" fill="#FFF9F4" stroke="#FFE0C8" strokeWidth="2" />
        <circle cx="98" cy="108" r="22" fill="#FFF0E3" />
        <circle cx="98" cy="108" r="10" fill="#FF6E1F" />
        <rect x="74" y="148" width="48" height="8" rx="4" fill="#E9D6C7" />
      </g>
      {/* Front right raised matching tile */}
      <g transform="rotate(8 175 130)">
        <rect x="128" y="76" width="108" height="128" rx="24" fill="#C9591D" />
        <rect x="128" y="66" width="108" height="128" rx="24" fill="#FFFFFF" stroke="#FFD6B8" strokeWidth="2" />
        <circle cx="182" cy="118" r="22" fill="#FFF1E6" />
        <path d="M182 103L196 118L182 133L168 118Z" fill="#FF5900" />
        <rect x="158" y="158" width="48" height="8" rx="4" fill="#F2D8C4" />
      </g>
    </svg>
  );
}

/** Dimensional Family Pool badge with two interlocking warm forms */
export function FamilyNestArt({ className = "w-64 h-64" }: { className?: string }) {
  return (
    <svg viewBox="0 0 280 260" fill="none" aria-hidden="true" className={className}>
      <ellipse cx="140" cy="214" rx="88" ry="16" fill="#8C2900" fillOpacity="0.26" />
      <circle cx="112" cy="128" r="58" fill="#FFF5ED" fillOpacity="0.95" />
      <circle cx="168" cy="128" r="58" fill="#FFFFFF" fillOpacity="0.92" />
      <path
        d="M140 84C154 96 164 111 164 128C164 145 154 160 140 172C126 160 116 145 116 128C116 111 126 96 140 84Z"
        fill="#FF7828"
      />
      <circle cx="96" cy="114" r="14" fill="#FF9A5C" />
      <circle cx="184" cy="114" r="14" fill="#FF5900" />
    </svg>
  );
}
