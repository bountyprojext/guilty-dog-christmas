// Caught Red-Pawed — a guilty dog at the ruined Christmas dinner.
// Pure Node, no dependencies: a tiny supersampling rasterizer paints the
// scene shape by shape, then a hand-rolled PNG encoder writes it out.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";

const W = 1024, H = 1024, SS = 2;               // supersample factor
const SW = W * SS, SH = H * SS;
const buf = new Uint8ClampedArray(SW * SH * 3);

type RGB = [number, number, number];
const hex = (s: string): RGB => [
  parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16),
];

function blend(x: number, y: number, c: RGB, a: number): void {
  if (x < 0 || y < 0 || x >= SW || y >= SH || a <= 0) return;
  const i = (y * SW + x) * 3;
  if (a >= 1) { buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; return; }
  buf[i] += (c[0] - buf[i]) * a;
  buf[i + 1] += (c[1] - buf[i + 1]) * a;
  buf[i + 2] += (c[2] - buf[i + 2]) * a;
}

// --- primitives (all coordinates in final-image pixels) -------------------
function rect(x: number, y: number, w: number, h: number, col: string, a = 1): void {
  const c = hex(col);
  for (let j = Math.round(y * SS); j < Math.round((y + h) * SS); j++)
    for (let i = Math.round(x * SS); i < Math.round((x + w) * SS); i++) blend(i, j, c, a);
}

function vgrad(x: number, y: number, w: number, h: number, top: string, bot: string): void {
  const t = hex(top), b = hex(bot);
  for (let j = 0; j < Math.round(h * SS); j++) {
    const f = j / (h * SS);
    const c: RGB = [t[0] + (b[0] - t[0]) * f, t[1] + (b[1] - t[1]) * f, t[2] + (b[2] - t[2]) * f];
    for (let i = Math.round(x * SS); i < Math.round((x + w) * SS); i++)
      blend(i, Math.round(y * SS) + j, c, 1);
  }
}

function ellipse(cx: number, cy: number, rx: number, ry: number, col: string,
                 rot = 0, a = 1): void {
  const c = hex(col), cs = Math.cos(rot), sn = Math.sin(rot);
  const ext = Math.max(rx, ry) + 2;
  for (let j = Math.round((cy - ext) * SS); j <= Math.round((cy + ext) * SS); j++)
    for (let i = Math.round((cx - ext) * SS); i <= Math.round((cx + ext) * SS); i++) {
      const dx = i / SS - cx, dy = j / SS - cy;
      const u = (dx * cs + dy * sn) / rx, v = (-dx * sn + dy * cs) / ry;
      if (u * u + v * v <= 1) blend(i, j, c, a);
    }
}

// ellipse with a dark cartoon outline
function oellipse(cx: number, cy: number, rx: number, ry: number, col: string,
                  rot = 0, ow = 5, outline = "#3a2417"): void {
  ellipse(cx, cy, rx + ow, ry + ow, outline, rot);
  ellipse(cx, cy, rx, ry, col, rot);
}

type Pt = [number, number];
function poly(pts: Pt[], col: string, a = 1): void {
  const c = hex(col);
  const ys = pts.map(p => p[1]);
  const y0 = Math.max(0, Math.floor(Math.min(...ys) * SS));
  const y1 = Math.min(SH - 1, Math.ceil(Math.max(...ys) * SS));
  for (let j = y0; j <= y1; j++) {
    const y = j / SS, xs: number[] = [];
    for (let k = 0; k < pts.length; k++) {
      const [x1, yy1] = pts[k], [x2, yy2] = pts[(k + 1) % pts.length];
      if ((yy1 <= y && yy2 > y) || (yy2 <= y && yy1 > y))
        xs.push(x1 + ((y - yy1) / (yy2 - yy1)) * (x2 - x1));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2)
      for (let i = Math.round(xs[k] * SS); i <= Math.round(xs[k + 1] * SS); i++)
        blend(i, j, c, a);
  }
}

function opoly(pts: Pt[], col: string, ow = 5, outline = "#3a2417"): void {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const big = pts.map(([x, y]): Pt => {
    const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy) || 1;
    return [x + (dx / d) * ow, y + (dy / d) * ow];
  });
  poly(big, outline);
  poly(pts, col);
}

// thick round-capped segment
function capsule(x1: number, y1: number, x2: number, y2: number, r: number,
                 col: string, a = 1): void {
  const c = hex(col);
  const minx = Math.min(x1, x2) - r - 2, maxx = Math.max(x1, x2) + r + 2;
  const miny = Math.min(y1, y2) - r - 2, maxy = Math.max(y1, y2) + r + 2;
  const vx = x2 - x1, vy = y2 - y1, len2 = vx * vx + vy * vy || 1;
  for (let j = Math.round(miny * SS); j <= Math.round(maxy * SS); j++)
    for (let i = Math.round(minx * SS); i <= Math.round(maxx * SS); i++) {
      const px = i / SS, py = j / SS;
      let t = ((px - x1) * vx + (py - y1) * vy) / len2;
      t = Math.max(0, Math.min(1, t));
      const dx = px - (x1 + t * vx), dy = py - (y1 + t * vy);
      if (dx * dx + dy * dy <= r * r) blend(i, j, c, a);
    }
}

function line(pts: Pt[], r: number, col: string, a = 1): void {
  for (let k = 0; k + 1 < pts.length; k++)
    capsule(pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1], r, col, a);
  if (pts.length === 1) ellipse(pts[0][0], pts[0][1], r, r, col, 0, a);
}

// quadratic bezier stroke
function curve(p0: Pt, p1: Pt, p2: Pt, r: number, col: string, a = 1): void {
  const pts: Pt[] = [];
  for (let k = 0; k <= 24; k++) {
    const t = k / 24, u = 1 - t;
    pts.push([u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
              u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]);
  }
  line(pts, r, col, a);
}

// filled shape from a closed bezier-ish outline given as control points
function blob(pts: Pt[], col: string, a = 1): void {
  // Chaikin smoothing, then polygon fill
  let cur = pts;
  for (let pass = 0; pass < 3; pass++) {
    const nxt: Pt[] = [];
    for (let k = 0; k < cur.length; k++) {
      const p = cur[k], q = cur[(k + 1) % cur.length];
      nxt.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25]);
      nxt.push([p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]);
    }
    cur = nxt;
  }
  poly(cur, col, a);
}

function rrect(x: number, y: number, w: number, h: number, r: number,
               col: string, a = 1): void {
  rect(x + r, y, w - 2 * r, h, col, a);
  rect(x, y + r, w, h - 2 * r, col, a);
  ellipse(x + r, y + r, r, r, col, 0, a);
  ellipse(x + w - r, y + r, r, r, col, 0, a);
  ellipse(x + r, y + h - r, r, r, col, 0, a);
  ellipse(x + w - r, y + h - r, r, r, col, 0, a);
}

// --- tiny stroke font (only the letters the scene needs) -------------------
// glyph = list of strokes; each stroke = list of [x,y] in a 0..0.62 x 0..1 box
const GLYPH: Record<string, Pt[][]> = {
  A: [[[0, 1], [0.31, 0], [0.62, 1]], [[0.14, 0.66], [0.48, 0.66]]],
  D: [[[0.02, 0], [0.02, 1]], [[0.02, 0], [0.34, 0.04], [0.58, 0.3], [0.58, 0.7], [0.34, 0.96], [0.02, 1]]],
  G: [[[0.6, 0.22], [0.42, 0.02], [0.18, 0.04], [0.02, 0.3], [0.02, 0.72], [0.18, 0.97], [0.44, 0.98], [0.6, 0.8], [0.6, 0.56], [0.36, 0.56]]],
  I: [[[0.31, 0], [0.31, 1]], [[0.08, 0], [0.54, 0]], [[0.08, 1], [0.54, 1]]],
  J: [[[0.56, 0], [0.56, 0.78], [0.42, 0.97], [0.16, 0.98], [0.03, 0.82]], [[0.34, 0], [0.62, 0]]],
  M: [[[0, 1], [0, 0], [0.31, 0.55], [0.62, 0], [0.62, 1]]],
  N: [[[0, 1], [0, 0], [0.62, 1], [0.62, 0]]],
  R: [[[0.02, 1], [0.02, 0], [0.4, 0.02], [0.58, 0.2], [0.58, 0.4], [0.4, 0.56], [0.02, 0.56]], [[0.34, 0.56], [0.62, 1]]],
  S: [[[0.58, 0.16], [0.4, 0.01], [0.16, 0.03], [0.03, 0.22], [0.1, 0.42], [0.42, 0.55], [0.58, 0.68], [0.56, 0.88], [0.36, 1], [0.1, 0.96], [0.02, 0.82]]],
  T: [[[0, 0], [0.62, 0]], [[0.31, 0], [0.31, 1]]],
  U: [[[0.02, 0], [0.02, 0.72], [0.16, 0.97], [0.46, 0.97], [0.6, 0.72], [0.6, 0]]],
  W: [[[0, 0], [0.14, 1], [0.31, 0.35], [0.48, 1], [0.62, 0]]],
  ".": [[[0.28, 0.96], [0.34, 0.96]]],
  "!": [[[0.31, 0], [0.31, 0.68]], [[0.28, 0.96], [0.34, 0.96]]],
};
function text(s: string, cx: number, y: number, size: number, col: string, weight = 0.11): void {
  const adv = size * 0.78;
  let x = cx - (s.length * adv - size * 0.16) / 2;
  for (const ch of s) {
    const g = GLYPH[ch];
    if (g) for (const stroke of g)
      line(stroke.map(([gx, gy]): Pt => [x + gx * size, y + gy * size]), size * weight / 2, col);
    x += adv;
  }
}

// --- PNG encoder ------------------------------------------------------------
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++)
    c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
function encodePNG(): Uint8Array {
  // downsample SS x SS box filter
  const raw = new Uint8Array(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    const row = y * (1 + W * 3);
    raw[row] = 0;
    for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0;
      for (let dy = 0; dy < SS; dy++) for (let dx = 0; dx < SS; dx++) {
        const i = ((y * SS + dy) * SW + x * SS + dx) * 3;
        r += buf[i]; g += buf[i + 1]; b += buf[i + 2];
      }
      const o = row + 1 + x * 3, n = SS * SS;
      raw[o] = r / n; raw[o + 1] = g / n; raw[o + 2] = b / n;
    }
  }
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, W); dv.setUint32(4, H);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", new Uint8Array(0)),
  ];
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}

// --- the scene ---------------------------------------------------------------
// A dog has seated himself at the head of the Christmas table, paper crown
// on, napkin tucked in, one paw raised in protest — beside the turkey he
// has reduced to a skeleton. Speech bubble: "GRANDMA SAID DIG IN. I DID."
const INK = "#3a2417";
let seed = 20261225;
const rnd = (): number => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;

function pawPrint(cx: number, cy: number, s: number, col: string, a = 0.9): void {
  ellipse(cx, cy + 6 * s, 13 * s, 10 * s, col, 0, a);
  for (const [dx, dy] of [[-15, -8], [-5, -14], [6, -14], [16, -8]] as Pt[])
    ellipse(cx + dx * s, cy + dy * s, 5.5 * s, 7 * s, col, 0, a);
}

function star(cx: number, cy: number, r: number, col: string): void {
  const pts: Pt[] = [];
  for (let k = 0; k < 10; k++) {
    const ang = -Math.PI / 2 + (k * Math.PI) / 5;
    const rad = k % 2 === 0 ? r : r * 0.45;
    pts.push([cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad]);
  }
  opoly(pts, col, 3);
}

function paint(): void {
  // room
  vgrad(0, 0, W, 800, "#22473a", "#3d6b52");
  rect(0, 800, W, 224, "#7a4a2b");
  for (let y = 836; y < 1024; y += 42) rect(0, y, W, 4, "#5f3820");
  for (let x = 90; x < 1024; x += 190) rect(x, 800, 4, 224, "#65401f");
  ellipse(512, 470, 430, 380, "#ffe9b8", 0, 0.16);       // warm lamplight
  ellipse(512, 470, 300, 270, "#ffe9b8", 0, 0.14);

  // garland swags with lights across the top
  for (const [x0, x1] of [[-20, 300], [300, 620], [620, 1044]] as Pt[]) {
    curve([x0, 6], [(x0 + x1) / 2, 118], [x1, 6], 17, "#1d4a30");
    curve([x0, 2], [(x0 + x1) / 2, 106], [x1, 2], 10, "#2a6b45");
    for (let k = 0; k <= 10; k++) {
      const t = k / 10, u = 1 - t;
      const gx = u * u * x0 + 2 * u * t * ((x0 + x1) / 2) + t * t * x1;
      const gy = u * u * 6 + 2 * u * t * 118 + t * t * 6;
      const cols = ["#f2c14e", "#e4572e", "#7fd1e8", "#f6ecd9"];
      ellipse(gx, gy + 16, 13, 13, cols[k % 4], 0, 0.28);
      ellipse(gx, gy + 16, 6, 6, cols[k % 4]);
    }
  }

  // window, snowy night
  rrect(30, 92, 232, 348, 14, "#4a2f1a");
  vgrad(50, 112, 192, 308, "#16283f", "#2c4a6e");
  ellipse(186, 176, 30, 30, "#f6ecd9");
  ellipse(172, 166, 26, 26, "#1d3557");
  for (let k = 0; k < 46; k++)
    ellipse(58 + rnd() * 176, 120 + rnd() * 292, 3.2, 3.2, "#ffffff", 0, 0.85);
  poly([[50, 420], [110, 372], [168, 404], [242, 366], [242, 420]], "#dfeaf2");
  rect(140, 112, 10, 308, "#4a2f1a");
  rect(50, 258, 192, 10, "#4a2f1a");
  rrect(18, 436, 256, 20, 8, "#5a3a20");
  // stocking hung under the sill
  blob([[86, 470], [128, 470], [128, 536], [168, 556], [170, 592], [138, 606], [96, 590], [86, 548]], "#b03a2e");
  rrect(80, 456, 56, 26, 9, "#f6ecd9");
  ellipse(112, 522, 13, 13, "#f2c14e");

  // clock: five past seven, dinner is (was) served
  oellipse(322, 158, 56, 56, "#f6ecd9", 0, 8, "#5a3a20");
  for (let k = 0; k < 12; k++) {
    const a = (k * Math.PI) / 6;
    ellipse(322 + Math.sin(a) * 44, 158 - Math.cos(a) * 44, 3.4, 3.4, INK);
  }
  capsule(322, 158, 300, 182, 6, INK);
  capsule(322, 158, 340, 124, 4.5, INK);
  ellipse(322, 158, 6, 6, "#b03a2e");

  // Christmas tree, right
  rect(896, 540, 30, 70, "#5a3a20");
  for (const [cy, half] of [[560, 118], [460, 96], [368, 74]] as Pt[])
    opoly([[911 - half, cy], [911 + half, cy], [911, cy - 150]], "#1f5c3a", 5);
  curve([838, 500], [911, 545], [986, 495], 5, "#f2c14e");
  curve([856, 408], [911, 448], [968, 402], 5, "#f2c14e");
  const orn = ["#e4572e", "#f2c14e", "#7fd1e8", "#e88bb0"];
  for (let k = 0; k < 22; k++) {
    const oy = 300 + rnd() * 240, spread = 30 + (oy - 280) * 0.3;
    ellipse(911 + (rnd() * 2 - 1) * spread, oy, 9, 9, orn[k % 4]);
    ellipse(911 + (rnd() * 2 - 1) * spread - 3, oy - 3, 3, 3, "#ffffff", 0, 0.8);
  }
  star(911, 238, 30, "#f2c14e");

  // the head-of-table chair
  rect(348, 248, 28, 460, "#6e4525");
  rect(648, 248, 28, 460, "#6e4525");
  rrect(332, 218, 360, 56, 26, "#7d512c");
  rrect(332, 218, 360, 56, 26, INK, 0); // (keeps painter honest, no-op)
  ellipse(362, 216, 21, 21, "#8a5c33");
  ellipse(662, 216, 21, 21, "#8a5c33");
  for (const sx of [428, 493, 558]) rect(sx, 274, 20, 380, "#7d512c");

  // tail sweeping out sideways behind the table (one tail, checked)
  curve([668, 692], [790, 700], [852, 636], 25, INK);
  curve([668, 692], [790, 700], [852, 636], 18, "#e0a458");
  capsule(826, 658, 852, 636, 16, "#f7e3c2");

  // dog body + chest (table will cover the bottom)
  oellipse(512, 672, 198, 138, "#e0a458", 0, 6);
  ellipse(512, 688, 108, 100, "#f7e3c2");

  // raised left paw: "not me" (front leg one of two), clear of the ear
  capsule(372, 628, 258, 522, 41, INK);
  capsule(372, 628, 258, 522, 34, "#e0a458");
  oellipse(240, 486, 47, 55, "#f0bc7d", -0.15, 5);
  ellipse(240, 500, 21, 16, "#a95f4e");                    // main pad
  for (const [tx, ty] of [[206, 466], [232, 452], [260, 454], [280, 472]] as Pt[])
    ellipse(tx, ty, 9, 12, "#a95f4e");

  // ears: two, drooped flat in disgrace
  oellipse(342, 462, 57, 148, "#a96a33", 0.16, 6);
  oellipse(682, 462, 57, 148, "#a96a33", -0.16, 6);
  ellipse(356, 486, 30, 104, "#c07f42", 0.16);
  ellipse(668, 486, 30, 104, "#c07f42", -0.16);

  // head
  oellipse(512, 448, 180, 160, "#e0a458", 0, 6);
  ellipse(392, 512, 52, 66, "#eab26e", 0.3);
  ellipse(632, 512, 52, 66, "#eab26e", -0.3);
  ellipse(512, 352, 96, 44, "#eab26e");                    // forehead light

  // paper crown from a cracker, knocked sideways
  opoly([[398, 308], [408, 210], [468, 272], [514, 192], [558, 260], [618, 202], [622, 264]], "#f2c14e", 5);
  line([[404, 292], [620, 250]], 5, "#d99a26");
  for (const [dx, dy] of [[452, 268], [522, 242], [584, 238]] as Pt[])
    ellipse(dx, dy, 9, 9, "#c0392b");

  // worried brows, one higher than the other
  curve([392, 352], [436, 326], [480, 344], 8, "#8a5527");
  curve([544, 338], [590, 314], [634, 334], 8, "#8a5527");
  curve([462, 322], [512, 310], [562, 322], 4.5, "#c07f42");  // forehead wrinkle

  // huge side-eye: pupils fleeing to the left
  oellipse(438, 402, 41, 49, "#ffffff", 0, 5);
  oellipse(586, 402, 41, 49, "#ffffff", 0, 5);
  ellipse(413, 386, 18, 20, "#2b1a10");
  ellipse(561, 386, 18, 20, "#2b1a10");
  ellipse(407, 378, 6, 6, "#ffffff");
  ellipse(555, 378, 6, 6, "#ffffff");
  curve([400, 372], [438, 352], [476, 372], 6, INK);       // upper lids
  curve([548, 372], [586, 352], [624, 372], 6, INK);

  // muzzle, gravy-smeared
  oellipse(512, 528, 114, 78, "#f7e3c2", 0, 5);
  blob([[416, 520], [452, 492], [486, 512], [470, 556], [428, 562]], "#8a5527", 0.85);
  blob([[540, 500], [584, 494], [606, 528], [578, 560], [544, 544]], "#8a5527", 0.8);
  oellipse(512, 494, 43, 31, "#40261c", 0, 4);
  ellipse(496, 482, 13, 8, "#7a5a4a");
  capsule(512, 522, 512, 542, 4.5, INK);
  // small wavy "who, me?" mouth with one tooth escaping
  line([[462, 556], [486, 546], [512, 556], [538, 546], [562, 556]], 5.5, INK);
  capsule(492, 574, 488, 602, 7, "#8a5527");               // gravy drip
  ellipse(488, 606, 8, 10, "#8a5527");
  for (let k = 0; k < 14; k++)                             // crumbs
    ellipse(430 + rnd() * 170, 500 + rnd() * 86, 3.6, 3.6, "#b5762f");

  // collar + tucked-in napkin bib, already stained
  curve([440, 584], [512, 618], [584, 584], 11, "#b03a2e");
  opoly([[424, 598], [600, 598], [552, 744], [472, 744]], "#fdf6e7", 5);
  oellipse(512, 614, 16, 16, "#f2c14e", 0, 4);
  blob([[470, 656], [508, 642], [526, 674], [494, 696], [464, 680]], "#8a5527", 0.75);
  pawPrint(552, 662, 0.85, "#8e2434", 0.85);
  ellipse(500, 722, 10, 8, "#b03a2e", 0, 0.8);

  // right front leg reaching to the table (front leg two of two);
  // the tabletop is painted over its lower half, the paw lands on top
  capsule(646, 640, 716, 704, 40, INK);
  capsule(646, 640, 716, 704, 33, "#e0a458");

  // --- the ruined table -----------------------------------------------------
  ellipse(512, 962, 478, 42, "#000000", 0, 0.28);
  opoly([[56, 688], [968, 688], [1000, 794], [24, 794]], "#f6ecd9", 6);
  poly([[428, 688], [604, 688], [646, 794], [388, 794]], "#b03a2e", 0.92);
  opoly([[24, 794], [1000, 794], [986, 952], [38, 952]], "#efe0c6", 6);
  for (const fx of [150, 300, 700, 850])
    curve([fx, 806], [fx - 14, 880], [fx, 940], 5, "#d8c39c");
  rect(44, 922, 936, 9, "#b03a2e", 0.85);
  // garland swagged along the front of the cloth, either side of the card
  for (const [x0, x1] of [[56, 400], [624, 968]] as Pt[]) {
    curve([x0, 824], [(x0 + x1) / 2, 896], [x1, 824], 13, "#1d4a30");
    curve([x0, 820], [(x0 + x1) / 2, 886], [x1, 820], 8, "#2a6b45");
    for (let k = 0; k <= 8; k++) {
      const t = k / 8, u = 1 - t;
      const gx = u * u * x0 + 2 * u * t * ((x0 + x1) / 2) + t * t * x1;
      const gy = u * u * 824 + 2 * u * t * 896 + t * t * 824;
      ellipse(gx, gy + 12, 6, 6, ["#f2c14e", "#e4572e", "#7fd1e8"][k % 3]);
    }
    ellipse(x0 + 6, 824, 11, 11, "#b03a2e");
    ellipse(x1 - 6, 824, 11, 11, "#b03a2e");
  }

  // turkey, reduced to a skeleton on its platter
  oellipse(242, 730, 154, 44, "#c9d2d8", 0, 5);
  ellipse(242, 726, 128, 34, "#e8eef2");
  blob([[150, 716], [200, 682], [282, 680], [332, 712], [300, 734], [180, 736]], "#a96a33");
  for (let k = 0; k < 5; k++) {                            // ribcage
    const rx = 186 + k * 30;
    curve([rx, 736], [rx - 6, 684], [rx + 16, 668], 7, "#fdf6e7");
  }
  capsule(158, 724, 330, 716, 8, "#fdf6e7");               // spine
  capsule(330, 716, 372, 694, 7, "#fdf6e7");               // neck bone
  ellipse(378, 690, 12, 10, "#fdf6e7");
  capsule(168, 730, 128, 756, 7, "#fdf6e7");               // leg bones
  ellipse(122, 760, 12, 10, "#fdf6e7");
  for (let k = 0; k < 9; k++)
    ellipse(150 + rnd() * 190, 706 + rnd() * 34, 7, 5, "#8e2434", 0, 0.9);

  // overturned gravy boat at the far corner, still pouring
  blob([[806, 762], [876, 744], [938, 758], [930, 786], [830, 788]], "#8a5527");
  ellipse(868, 766, 30, 8, "#c07f42", 0, 0.8);
  opoly([[852, 712], [920, 700], [946, 728], [918, 758], [864, 752], [842, 732]], "#fdf6e7", 5);
  ellipse(892, 716, 30, 12, "#d8c39c", -0.18);             // boat's open mouth
  curve([928, 714], [962, 712], [956, 742], 8, "#fdf6e7"); // handle
  capsule(856, 742, 836, 762, 10, "#8a5527");              // gravy stream
  curve([918, 788], [912, 824], [918, 848], 6, "#8a5527", 0.9); // drip down cloth
  ellipse(918, 854, 8, 11, "#8a5527", 0, 0.9);

  // drumstick held up in the guilty paw, one bite gone
  capsule(756, 700, 812, 652, 10, "#fdf6e7");
  ellipse(820, 646, 14, 12, "#fdf6e7");
  ellipse(804, 636, 12, 11, "#fdf6e7");
  oellipse(764, 686, 56, 40, "#b5762f", -0.55, 5);
  ellipse(718, 700, 13, 11, "#f6ecd9");                    // the bite (cloth behind)
  ellipse(748, 670, 23, 12, "#d99a4e", -0.55, 0.8);
  oellipse(722, 724, 49, 35, "#f0bc7d", -0.2, 5);          // the paw itself
  for (const tx of [698, 724, 750])
    curve([tx, 704], [tx - 2, 728], [tx + 2, 746], 4.5, "#c07f42");

  // cranberry paw-print trail: platter to paw, the whole confession
  pawPrint(412, 730, 1.0, "#8e2434", 0.85);
  pawPrint(486, 752, 1.0, "#8e2434", 0.85);
  pawPrint(560, 728, 1.0, "#8e2434", 0.85);
  pawPrint(632, 752, 1.0, "#8e2434", 0.85);

  // broken plate, tipped candle, scattered peas and carrots
  opoly([[352, 762], [420, 748], [436, 780], [372, 788]], "#fdf6e7", 4);
  opoly([[448, 756], [500, 770], [478, 790], [440, 782]], "#fdf6e7", 4);
  curve([[362, 766], [398, 758], [424, 766]][0] as unknown as Pt, [398, 758], [424, 766], 4, "#7fa8c9");
  capsule(578, 762, 640, 750, 14, "#b03a2e");
  ellipse(572, 764, 19, 10, "#c9d2d8");
  curve([648, 744], [630, 716], [652, 692], 5, "#9aa5ad", 0.85); // smoke curl
  curve([652, 692], [668, 672], [656, 652], 4, "#9aa5ad", 0.6);
  for (let k = 0; k < 16; k++) {
    const px = 90 + rnd() * 840, py = 700 + rnd() * 82;
    ellipse(px, py, 8, 8, "#4e9a51");
    ellipse(px - 2.5, py - 2.5, 2.6, 2.6, "#bfe3c0");
  }
  for (const [cx, cy, rot] of [[470, 712, 0.5], [660, 770, -0.4], [150, 776, 0.2]] as [number, number, number][]) {
    capsule(cx - 26 * Math.cos(rot), cy - 26 * Math.sin(rot),
            cx + 26 * Math.cos(rot), cy + 26 * Math.sin(rot), 8, "#e07b2a");
    ellipse(cx + 30 * Math.cos(rot), cy + 30 * Math.sin(rot), 7, 7, "#4e9a51");
  }
  // torn Christmas cracker halves, front-left corner of the cloth
  capsule(76, 772, 132, 760, 13, "#c0392b");
  capsule(148, 756, 200, 766, 13, "#2a6b45");
  capsule(104, 752, 104, 778, 5, "#f2c14e");

  // Grandma's place card, stamped with a paw
  rrect(414, 802, 196, 60, 8, INK);
  rrect(419, 807, 186, 50, 6, "#fdf6e7");
  text("GRANDMA", 496, 818, 27, INK, 0.13);
  pawPrint(580, 830, 0.8, "#8e2434", 0.9);

  // speech bubble: the defence rests
  poly([[706, 168], [772, 172], [688, 292]], INK);
  poly([[712, 164], [762, 168], [694, 278]], "#ffffff");
  rrect(612, 40, 380, 140, 38, INK);
  rrect(619, 47, 366, 126, 33, "#ffffff");
  text("GRANDMA SAID", 802, 66, 32, INK, 0.12);
  text("DIG IN. I DID.", 802, 116, 32, INK, 0.12);

  // evidence trail across the floor, and the escaping peas
  pawPrint(430, 972, 1.05, "#8e2434", 0.8);
  pawPrint(520, 996, 1.15, "#8e2434", 0.8);
  pawPrint(612, 972, 1.05, "#8e2434", 0.8);
  for (const [px, py] of [[250, 982], [300, 1002], [760, 988], [820, 1006]] as Pt[]) {
    ellipse(px, py, 9, 9, "#4e9a51");
    ellipse(px - 3, py - 3, 3, 3, "#bfe3c0");
  }
  capsule(150, 996, 216, 982, 5, "#c9d2d8");                // fallen fork
  for (let k = 0; k < 4; k++)
    capsule(216, 982 + k * 7 - 10, 242, 976 + k * 7 - 10, 3.2, "#c9d2d8");
}

paint();
const png = encodePNG();
try {
  mkdirSync("/output", { recursive: true });
  writeFileSync("/output/entry.png", png);
} catch {
  writeFileSync("entry.png", png);
}
console.log(`entry.png ${W}x${H} ${png.length} bytes`);
