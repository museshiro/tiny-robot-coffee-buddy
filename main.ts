// Tiny Robot Coffee Buddy — procedural PNG generator (deterministic, no deps).
//
// Draws one 1024x1024 picture of a tiny robot buddy holding a warm cup of
// coffee, pixel by pixel with Node built-ins only (node:fs, node:zlib).
// The program writes exactly one file: /output/entry.png
// (or $OUT_DIR/entry.png when OUT_DIR is set, for local testing).
// No network, no external assets, no randomness — every run is byte-identical.

import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

// ---------------------------------------------------------------------------
// Canvas: draw at 2x supersampling, then box-downsample to 1024x1024.
// ---------------------------------------------------------------------------
const W = 1024;
const H = 1024;
const SS = 2;
const SW = W * SS;
const SH = H * SS;

const buf = new Uint8Array(SW * SH * 4); // RGBA, starts transparent

type RGB = [number, number, number];

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

// Blend one supersampled pixel with coverage `a` (0..1) of color `c`.
function px(x: number, y: number, c: RGB, a: number): void {
  if (x < 0 || y < 0 || x >= SW || y >= SH || a <= 0) return;
  if (a > 1) a = 1;
  const i = (y * SW + x) * 4;
  const inv = 1 - a;
  buf[i] = Math.round(c[0] * a + buf[i] * inv);
  buf[i + 1] = Math.round(c[1] * a + buf[i + 1] * inv);
  buf[i + 2] = Math.round(c[2] * a + buf[i + 2] * inv);
  buf[i + 3] = 255;
}

// Coverage from a signed distance (in supersampled pixels): smooth 1px edge.
function cov(d: number): number {
  return clamp01(0.5 - d);
}

function sdCircle(x: number, y: number, cx: number, cy: number, r: number): number {
  return Math.hypot(x - cx, y - cy) - r;
}

function sdEllipse(
  x: number,
  y: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): number {
  const nx = (x - cx) / rx;
  const ny = (y - cy) / ry;
  return (Math.hypot(nx, ny) - 1) * Math.min(rx, ry);
}

// Standard signed distance to a rounded box.
function sdRoundRect(
  x: number,
  y: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
): number {
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const hx = (x1 - x0) / 2 - r;
  const hy = (y1 - y0) / 2 - r;
  const qx = Math.abs(x - cx) - hx;
  const qy = Math.abs(y - cy) - hy;
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
}

// ---------------------------------------------------------------------------
// Filled shapes. All coordinates are in final 1024 space; they are scaled
// internally by SS. `a` is an extra opacity multiplier (0..1).
// ---------------------------------------------------------------------------
function fillCircle(cx: number, cy: number, r: number, c: RGB, a = 1): void {
  const X = cx * SS;
  const Y = cy * SS;
  const R = r * SS;
  const x0 = Math.max(0, Math.floor(X - R - 2));
  const x1 = Math.min(SW - 1, Math.ceil(X + R + 2));
  const y0 = Math.max(0, Math.floor(Y - R - 2));
  const y1 = Math.min(SH - 1, Math.ceil(Y + R + 2));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = sdCircle(x + 0.5, y + 0.5, X, Y, R);
      const cv = cov(d) * a;
      if (cv > 0) px(x, y, c, cv);
    }
  }
}

function fillEllipse(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  c: RGB,
  a = 1,
): void {
  const X = cx * SS;
  const Y = cy * SS;
  const RX = rx * SS;
  const RY = ry * SS;
  const x0 = Math.max(0, Math.floor(X - RX - 2));
  const x1 = Math.min(SW - 1, Math.ceil(X + RX + 2));
  const y0 = Math.max(0, Math.floor(Y - RY - 2));
  const y1 = Math.min(SH - 1, Math.ceil(Y + RY + 2));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = sdEllipse(x + 0.5, y + 0.5, X, Y, RX, RY);
      const cv = cov(d) * a;
      if (cv > 0) px(x, y, c, cv);
    }
  }
}

function fillRoundRect(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
  c: RGB,
  a = 1,
): void {
  const X0 = x0 * SS;
  const Y0 = y0 * SS;
  const X1 = x1 * SS;
  const Y1 = y1 * SS;
  const R = r * SS;
  const ix0 = Math.max(0, Math.floor(X0 - 2));
  const ix1 = Math.min(SW - 1, Math.ceil(X1 + 2));
  const iy0 = Math.max(0, Math.floor(Y0 - 2));
  const iy1 = Math.min(SH - 1, Math.ceil(Y1 + 2));
  for (let y = iy0; y <= iy1; y++) {
    for (let x = ix0; x <= ix1; x++) {
      const d = sdRoundRect(x + 0.5, y + 0.5, X0, Y0, X1, Y1, R);
      const cv = cov(d) * a;
      if (cv > 0) px(x, y, c, cv);
    }
  }
}

// Distance from point to segment (all in supersampled space).
function segDist(
  x: number,
  y: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((x - ax) * dx + (y - ay) * dy) / len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
}

// Stroke a polyline (points in 1024 space) with round caps/joins.
function strokePolyline(
  pts: Array<[number, number]>,
  width: number,
  c: RGB,
  a = 1,
): void {
  const P = pts.map(([x, y]) => [x * SS, y * SS] as [number, number]);
  const hw = (width * SS) / 2;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of P) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const x0 = Math.max(0, Math.floor(minX - hw - 2));
  const x1 = Math.min(SW - 1, Math.ceil(maxX + hw + 2));
  const y0 = Math.max(0, Math.floor(minY - hw - 2));
  const y1 = Math.min(SH - 1, Math.ceil(maxY + hw + 2));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      let d = Infinity;
      for (let i = 0; i < P.length - 1; i++) {
        const dd = segDist(x + 0.5, y + 0.5, P[i][0], P[i][1], P[i + 1][0], P[i + 1][1]);
        if (dd < d) d = dd;
      }
      const cv = cov(d - hw) * a;
      if (cv > 0) px(x, y, c, cv);
    }
  }
}

// Sample a quadratic bezier into a polyline.
function quadBezier(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  n = 40,
): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([
      u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
      u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
    ]);
  }
  return out;
}

// Four-point sparkle (small diamond star).
function sparkle(cx: number, cy: number, r: number, c: RGB, a = 1): void {
  const pts: Array<[number, number]> = [
    [cx, cy - r],
    [cx + r * 0.28, cy - r * 0.28],
    [cx + r, cy],
    [cx + r * 0.28, cy + r * 0.28],
    [cx, cy + r],
    [cx - r * 0.28, cy + r * 0.28],
    [cx - r, cy],
    [cx - r * 0.28, cy - r * 0.28],
  ];
  // Rasterize the star as two thin diamonds via distance to its centre:
  // approximate with a filled ellipse pair is wrong; use polygon fill by
  // scanline sampling at 2x2 sub-samples per supersampled pixel.
  const X = cx * SS;
  const Y = cy * SS;
  const R = r * SS;
  const x0 = Math.max(0, Math.floor(X - R - 1));
  const x1 = Math.min(SW - 1, Math.ceil(X + R + 1));
  const y0 = Math.max(0, Math.floor(Y - R - 1));
  const y1 = Math.min(SH - 1, Math.ceil(Y + R + 1));
  const inStar = (x: number, y: number): boolean => {
    const dx = Math.abs(x - X) / R;
    const dy = Math.abs(y - Y) / R;
    // star outline: |dx| + |dy| shaped with a pinch -> use superellipse-ish test
    return dx + dy <= 1 && dx * dx + dy * dy <= 1.15;
  };
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      let hits = 0;
      for (const [sx, sy] of [
        [0.25, 0.25],
        [0.75, 0.25],
        [0.25, 0.75],
        [0.75, 0.75],
      ] as Array<[number, number]>) {
        if (inStar(x + sx, y + sy)) hits++;
      }
      const cv = (hits / 4) * a;
      if (cv > 0) px(x, y, c, cv);
    }
  }
  void pts;
}

// ---------------------------------------------------------------------------
// Palette (warm + cozy, small teal/mint accent)
// ---------------------------------------------------------------------------
const CREAM_TOP: RGB = [251, 231, 198];
const CREAM_BOT: RGB = [243, 199, 155];
const GLOW: RGB = [255, 233, 184];
const BODY: RGB = [253, 246, 234]; // warm white robot metal
const BODY_SHADE: RGB = [238, 214, 180];
const OUTLINE: RGB = [196, 138, 90]; // soft caramel outline
const TEAL: RGB = [95, 184, 166];
const TEAL_DARK: RGB = [70, 150, 134];
const INK: RGB = [58, 46, 40];
const BLUSH: RGB = [245, 160, 140];
const CUP: RGB = [201, 106, 59]; // terracotta
const CUP_DARK: RGB = [168, 82, 42];
const COFFEE: RGB = [107, 63, 38];
const STEAM: RGB = [255, 250, 240];
const SHADOW: RGB = [176, 120, 70];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mix(c1: RGB, c2: RGB, t: number): RGB {
  return [
    Math.round(lerp(c1[0], c2[0], t)),
    Math.round(lerp(c1[1], c2[1], t)),
    Math.round(lerp(c1[2], c2[2], t)),
  ];
}

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------
function drawBackground(): void {
  // Vertical warm gradient + soft radial glow behind the robot.
  for (let y = 0; y < SH; y++) {
    const t = y / (SH - 1);
    const base = mix(CREAM_TOP, CREAM_BOT, t);
    for (let x = 0; x < SW; x++) {
      const dx = (x - 512 * SS) / (560 * SS);
      const dy = (y - 470 * SS) / (560 * SS);
      const d2 = dx * dx + dy * dy;
      const g = Math.max(0, 1 - d2) * 0.55;
      const i = (y * SW + x) * 4;
      buf[i] = Math.round(lerp(base[0], GLOW[0], g));
      buf[i + 1] = Math.round(lerp(base[1], GLOW[1], g));
      buf[i + 2] = Math.round(lerp(base[2], GLOW[2], g));
      buf[i + 3] = 255;
    }
  }
  // Soft bokeh dots, deterministic positions.
  const dots: Array<[number, number, number, number]> = [
    [150, 190, 26, 0.28],
    [880, 150, 20, 0.24],
    [905, 330, 14, 0.3],
    [120, 420, 16, 0.22],
    [860, 830, 24, 0.2],
    [140, 850, 18, 0.2],
    [790, 120, 12, 0.3],
    [230, 110, 12, 0.26],
  ];
  for (const [x, y, r, a] of dots) fillCircle(x, y, r, [255, 244, 214], a);
  // Tiny sparkles.
  sparkle(205, 300, 13, [255, 255, 255], 0.85);
  sparkle(830, 250, 11, [255, 255, 255], 0.8);
  sparkle(855, 640, 10, [255, 255, 255], 0.7);
  sparkle(165, 640, 9, [255, 255, 255], 0.7);
}

function drawRobot(): void {
  // Ground shadow.
  fillEllipse(512, 838, 235, 34, SHADOW, 0.32);

  // --- Feet ---
  fillRoundRect(424, 776, 492, 822, 18, BODY);
  fillRoundRect(532, 776, 600, 822, 18, BODY);
  fillEllipse(458, 814, 26, 7, BODY_SHADE, 0.8);
  fillEllipse(566, 814, 26, 7, BODY_SHADE, 0.8);

  // --- Antenna ---
  strokePolyline([[512, 252], [512, 196]], 14, OUTLINE);
  strokePolyline([[512, 252], [512, 196]], 8, BODY);
  fillCircle(512, 178, 24, TEAL);
  fillCircle(504, 170, 8, [255, 255, 255], 0.85);

  // --- Ears / side bolts ---
  fillRoundRect(322, 348, 352, 408, 12, BODY);
  fillRoundRect(672, 348, 702, 408, 12, BODY);
  fillCircle(337, 378, 11, TEAL);
  fillCircle(687, 378, 11, TEAL);

  // --- Head ---
  fillRoundRect(342, 246, 682, 508, 92, OUTLINE);
  fillRoundRect(348, 252, 676, 502, 86, BODY);
  // Soft top-light on the head.
  fillEllipse(430, 298, 100, 36, [255, 255, 255], 0.32);
  // Face shading at the bottom of the head.
  fillEllipse(512, 492, 130, 26, BODY_SHADE, 0.55);

  // --- Eyes: big, shiny, slightly happy (upper lids lifted) ---
  for (const ex of [438, 586]) {
    fillCircle(ex, 372, 40, INK);
    fillCircle(ex, 372, 40, INK, 1);
    // white sparkle highlights
    fillCircle(ex - 13, 358, 13, [255, 255, 255], 0.95);
    fillCircle(ex + 14, 384, 6, [255, 255, 255], 0.9);
  }
  // Tiny happy eyebrows.
  strokePolyline(quadBezier([404, 318], [438, 300], [472, 318], 16), 9, OUTLINE);
  strokePolyline(quadBezier([552, 318], [586, 300], [620, 318], 16), 9, OUTLINE);

  // --- Blush cheeks ---
  fillEllipse(398, 436, 30, 18, BLUSH, 0.85);
  fillEllipse(626, 436, 30, 18, BLUSH, 0.85);

  // --- Smile ---
  strokePolyline(quadBezier([482, 428], [512, 452], [542, 428], 24), 9, INK);
  // Little nose dot.
  fillEllipse(512, 414, 7, 5, OUTLINE, 0.9);

  // --- Body ---
  fillRoundRect(366, 498, 658, 792, 64, OUTLINE);
  fillRoundRect(372, 504, 652, 786, 58, BODY);
  // Belly panel (kept fully above the cup so it stays visible).
  fillRoundRect(436, 540, 588, 612, 30, BODY_SHADE, 0.55);
  fillRoundRect(436, 540, 588, 612, 30, [255, 255, 255], 0.25);
  // Chest button (teal) + tiny light.
  fillCircle(512, 576, 24, TEAL_DARK);
  fillCircle(512, 576, 19, TEAL);
  fillCircle(505, 569, 6, [255, 255, 255], 0.9);
  // Two small rivets on the belly panel.
  fillCircle(462, 556, 6, OUTLINE, 0.8);
  fillCircle(562, 556, 6, OUTLINE, 0.8);

  // --- Arms: reaching forward to hold the cup ---
  // Left arm (viewer left): shoulder -> hand at cup's left side.
  const leftArm = quadBezier([392, 560], [330, 640], [408, 690], 32);
  strokePolyline(leftArm, 52, OUTLINE);
  strokePolyline(leftArm, 44, BODY);
  // Right arm.
  const rightArm = quadBezier([632, 560], [694, 640], [616, 690], 32);
  strokePolyline(rightArm, 52, OUTLINE);
  strokePolyline(rightArm, 44, BODY);

  // --- Coffee cup, held in front of the chest ---
  // Steam first (behind the cup rim, in front of the body; kept clear of
  // the chest button so the button stays readable).
  const steam1 = quadBezier([470, 612], [448, 560], [476, 506], 32);
  const steam2 = quadBezier([556, 612], [574, 556], [550, 500], 32);
  strokePolyline(steam1, 15, STEAM, 0.85);
  strokePolyline(steam2, 15, STEAM, 0.85);
  // Handle (right side).
  const handle = quadBezier([614, 648], [668, 648], [668, 700], 24);
  strokePolyline(handle, 26, CUP_DARK);
  strokePolyline(handle, 18, CUP);
  // Cup body.
  fillRoundRect(404, 622, 620, 776, 30, CUP_DARK);
  fillRoundRect(410, 628, 614, 770, 26, CUP);
  // Cup highlight.
  fillRoundRect(428, 644, 452, 752, 12, [255, 255, 255], 0.35);
  // Coffee surface.
  fillEllipse(512, 634, 96, 20, COFFEE);
  fillEllipse(512, 634, 78, 14, [139, 84, 50], 0.9);
  // Little heart drawn in the foam.
  fillCircle(500, 632, 7, [255, 235, 210], 0.95);
  fillCircle(524, 632, 7, [255, 235, 210], 0.95);
  fillEllipse(512, 640, 12, 8, [255, 235, 210], 0.95);
  // Hands: small round mitts gripping the cup sides.
  fillCircle(412, 692, 26, OUTLINE);
  fillCircle(412, 692, 21, BODY);
  fillCircle(612, 692, 26, OUTLINE);
  fillCircle(612, 692, 21, BODY);
  // Cup bottom shading.
  fillEllipse(512, 764, 92, 14, CUP_DARK, 0.5);
}

// ---------------------------------------------------------------------------
// Downsample 2x -> 1024 and encode PNG.
// ---------------------------------------------------------------------------
function downsample(): Uint8Array {
  const out = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let dy = 0; dy < SS; dy++) {
        for (let dx = 0; dx < SS; dx++) {
          const i = ((y * SS + dy) * SW + x * SS + dx) * 4;
          r += buf[i];
          g += buf[i + 1];
          b += buf[i + 2];
        }
      }
      const o = (y * W + x) * 3;
      const n = SS * SS;
      out[o] = Math.round(r / n);
      out[o + 1] = Math.round(g / n);
      out[o + 2] = Math.round(b / n);
    }
  }
  return out;
}

// CRC32 (PNG chunk checksums).
const CRC_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  const crcData = new Uint8Array(4 + data.length);
  crcData.set(out.subarray(4, 8 + data.length));
  dv.setUint32(8 + data.length, crc32(crcData));
  return out;
}

function encodePNG(rgb: Uint8Array): Uint8Array {
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, W);
  dv.setUint32(4, H);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  // Raw scanlines with filter byte 0.
  const raw = new Uint8Array(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0;
    raw.set(rgb.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", new Uint8Array(0)),
  ];
  const total = parts.reduce((s, p) => s + p.length, 0);
  const png = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    png.set(p, off);
    off += p.length;
  }
  return png;
}

// ---------------------------------------------------------------------------
// Main: write ONLY to /output (or $OUT_DIR for local testing).
// ---------------------------------------------------------------------------
function main(): void {
  const outDir = process.env.OUT_DIR ?? "/output";
  drawBackground();
  drawRobot();
  const rgb = downsample();
  const png = encodePNG(rgb);
  // Never delete the output directory itself; only create it if missing.
  mkdirSync(outDir, { recursive: true });
  writeFileSync(`${outDir}/entry.png`, png);
  console.log(`wrote ${outDir}/entry.png (${png.length} bytes, ${W}x${H})`);
}

main();
