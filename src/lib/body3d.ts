import info from '../../assets/muscles/body.json';

/**
 * The 3D body of the muscle map, without any drawing: file layout, camera and ray picking.
 * Lengths are decimetres, y up, the body faces +z. The file holds the half at x >= 0; the
 * other half is the same data mirrored.
 */
export type Region = {
  name: string;
  /** Muscle group in `muscles`, 0 for anatomy the app does not track (head, hands, bones). */
  group: number;
  /** Offset of the fibre coordinate, so the texture varies from muscle to muscle. */
  fibre: number;
  start: number;
  count: number;
  min: number[];
  max: number[];
};
export const body = info as unknown as {
  vertices: number;
  indices: number;
  stride: number;
  /** Bounding boxes of consecutive runs of `chunk` triangles, restarting at each region. */
  boxes: number;
  chunk: number;
  center: number[];
  scale: number;
  height: number;
  regions: Region[];
  focus: Record<string, { center: number[]; min: number[]; max: number[] }>;
};

export type BodyData = { vertices: Uint8Array; indices: Uint16Array; positions: Float32Array; boxes: Float32Array };

export function parseBody(bytes: Uint8Array): BodyData {
  const size = body.vertices * body.stride;
  if (bytes.byteLength !== size + body.indices * 2 + body.boxes * 12) throw new Error('Unexpected body model size');
  // A copy starts at offset 0, so the typed views below are always aligned.
  const buffer = bytes.slice().buffer;
  const packed = new Int16Array(buffer, 0, size / 2);
  const positions = new Float32Array(body.vertices * 3);
  const step = body.stride / 2;
  for (let i = 0; i < body.vertices; i++)
    for (let k = 0; k < 3; k++)
      positions[i * 3 + k] = (packed[i * step + k] / 32767) * body.scale + body.center[k];
  const bounds = new Int16Array(buffer, size + body.indices * 2, body.boxes * 6);
  const boxes = Float32Array.from(bounds, (v, i) => (v / 32767) * body.scale + body.center[i % 3]);
  return {
    vertices: new Uint8Array(buffer, 0, size),
    indices: new Uint16Array(buffer, size, body.indices),
    positions,
    boxes,
  };
}

export type Vec3 = [number, number, number];
export type Rect = { x: number; y: number; width: number; height: number };
/** `span` is the height in dm that fills the view at the target: zooming moves the camera. */
export type Camera = { yaw: number; target: Vec3; span: number };
/** A camera drawn in one rectangle of the canvas. */
export type BodyView = { camera: Camera; rect: Rect };
export type Size = { width: number; height: number };

const TAN = Math.tan((16 * Math.PI) / 360);
const PITCH = (3.5 * Math.PI) / 180;
export const MIN_SPAN = 2.4;
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function axes(yaw: number): { right: Vec3; up: Vec3; back: Vec3 } {
  const s = Math.sin(yaw),
    c = Math.cos(yaw),
    cp = Math.cos(PITCH),
    sp = Math.sin(PITCH);
  return { right: [c, 0, -s], up: [-s * sp, cp, -c * sp], back: [s * cp, sp, c * cp] };
}

export const eyeDistance = (camera: Camera) => camera.span / 2 / TAN;

/** Column-major matrix from body space to the clip space of the whole canvas. */
export function viewProjection({ camera, rect }: BodyView, canvas: Size): number[] {
  const { right, up, back } = axes(camera.yaw);
  const distance = eyeDistance(camera);
  const near = Math.max(0.4, distance - 13),
    far = distance + 13;
  const sx = rect.height / canvas.width / TAN,
    sy = rect.height / canvas.height / TAN;
  const cx = (2 * rect.x + rect.width) / canvas.width - 1,
    cy = 1 - (2 * rect.y + rect.height) / canvas.height;
  const a = (far + near) / (far - near),
    b = (-2 * far * near) / (far - near);
  const w = [-back[0], -back[1], -back[2], distance + dot(back, camera.target)];
  const x = [...right, -dot(right, camera.target)],
    y = [...up, -dot(up, camera.target)];
  const m: number[] = [];
  for (let i = 0; i < 4; i++)
    m.push(sx * x[i] + cx * w[i], sy * y[i] + cy * w[i], a * w[i] + (i === 3 ? b : 0), w[i]);
  return m;
}

/** The ray under a point of the canvas, or null when the point is outside the view. */
export function rayAt({ camera, rect }: BodyView, px: number, py: number): { origin: Vec3; direction: Vec3 } | null {
  if (px < rect.x || py < rect.y || px > rect.x + rect.width || py > rect.y + rect.height) return null;
  const { right, up, back } = axes(camera.yaw);
  const distance = eyeDistance(camera);
  const u = ((px - rect.x - rect.width / 2) * 2 * TAN) / rect.height,
    v = (-(py - rect.y - rect.height / 2) * 2 * TAN) / rect.height;
  return {
    origin: [0, 1, 2].map((i) => camera.target[i] + back[i] * distance) as Vec3,
    direction: [0, 1, 2].map((i) => right[i] * u + up[i] * v - back[i]) as Vec3,
  };
}

export type Hit = { region: number; group: number; /** 1 for x >= 0 (the left side of the body), -1 for the other. */ side: 1 | -1; point: Vec3 };

function crossesBox(o: Vec3, inverse: number[], boxes: ArrayLike<number>, at: number, best: number) {
  let from = 0,
    to = best;
  for (let k = 0; k < 3; k++) {
    const a = (boxes[at + k] - 0.002 - o[k]) * inverse[k],
      b = (boxes[at + 3 + k] + 0.002 - o[k]) * inverse[k];
    if (a < b) {
      if (a > from) from = a;
      if (b < to) to = b;
    } else {
      if (b > from) from = b;
      if (a < to) to = a;
    }
    if (from > to) return false;
  }
  return true;
}
let firstBox = 0;
const parts = body.regions.map((region) => {
  const part = { start: region.start, end: region.start + region.count, box: firstBox, bounds: [...region.min, ...region.max] };
  firstBox += Math.ceil(region.count / 3 / body.chunk);
  return part;
});

/** First visible surface along the ray, tested against the real triangles. */
export function raycast(data: BodyData, origin: Vec3, direction: Vec3): Hit | null {
  const { positions: p, indices, boxes } = data;
  let best = Infinity,
    region = -1,
    side: 1 | -1 = 1;
  for (const s of [1, -1] as const) {
    const o: Vec3 = [origin[0] * s, origin[1], origin[2]],
      d: Vec3 = [direction[0] * s, direction[1], direction[2]];
    const inverse = d.map((v) => 1 / (v || 1e-12));
    for (let r = 0; r < parts.length; r++) {
      const part = parts[r];
      if (!crossesBox(o, inverse, part.bounds, 0, best)) continue;
      for (let first = part.start, box = part.box; first < part.end; first += body.chunk * 3, box++) {
      if (!crossesBox(o, inverse, boxes, box * 6, best)) continue;
      const end = Math.min(first + body.chunk * 3, part.end);
      for (let i = first; i < end; i += 3) {
        const a = indices[i] * 3,
          b = indices[i + 1] * 3,
          c = indices[i + 2] * 3;
        const e1x = p[b] - p[a],
          e1y = p[b + 1] - p[a + 1],
          e1z = p[b + 2] - p[a + 2];
        const e2x = p[c] - p[a],
          e2y = p[c + 1] - p[a + 1],
          e2z = p[c + 2] - p[a + 2];
        const qx = d[1] * e2z - d[2] * e2y,
          qy = d[2] * e2x - d[0] * e2z,
          qz = d[0] * e2y - d[1] * e2x;
        const det = e1x * qx + e1y * qy + e1z * qz;
        if (det > -1e-12 && det < 1e-12) continue;
        const tx = o[0] - p[a],
          ty = o[1] - p[a + 1],
          tz = o[2] - p[a + 2];
        const u = (tx * qx + ty * qy + tz * qz) / det;
        if (u < -1e-6 || u > 1.000001) continue;
        const rx = ty * e1z - tz * e1y,
          ry = tz * e1x - tx * e1z,
          rz = tx * e1y - ty * e1x;
        const v = (d[0] * rx + d[1] * ry + d[2] * rz) / det;
        if (v < -1e-6 || u + v > 1.000001) continue;
        const t = (e2x * rx + e2y * ry + e2z * rz) / det;
        if (t > 0 && t < best) {
          best = t;
          region = r;
          side = s;
        }
      }
      }
    }
  }
  if (region < 0) return null;
  return {
    region,
    side,
    group: body.regions[region].group,
    point: [0, 1, 2].map((k) => origin[k] + direction[k] * best) as Vec3,
  };
}

/**
 * The muscle under a finger. The surface exactly under it always wins; only when that is not
 * a tracked muscle (a gap, a tendon, the background) a muscle within `slop` is accepted.
 */
export function pickMuscle(data: BodyData, view: BodyView, x: number, y: number, slop = 9): Hit | null {
  const at = (px: number, py: number) => {
    const ray = rayAt(view, px, py);
    return ray && raycast(data, ray.origin, ray.direction);
  };
  const exact = at(x, y);
  if (exact?.group) return exact;
  for (let i = 0; slop && i < 8; i++) {
    const hit = at(x + slop * Math.cos((i * Math.PI) / 4), y + slop * Math.sin((i * Math.PI) / 4));
    if (hit?.group) return hit;
  }
  return null;
}

const MIDDLE: Vec3 = [0, body.height / 2, 0.1];
/** The whole body, at any rotation, inside a rectangle. */
export function wholeBody(rect: Size, yaw = 0): Camera {
  return { yaw, target: [...MIDDLE], span: Math.max(body.height * 1.07, (7 * rect.height) / rect.width) };
}

/** Where each group reads best: degrees from the front, and whether both sides are framed. */
const ANGLES: Record<number, { yaw: number; both?: boolean }> = {
  1: { yaw: 0, both: true },
  2: { yaw: 180, both: true },
  3: { yaw: 180, both: true },
  4: { yaw: 32 },
  5: { yaw: 72 },
  6: { yaw: 142 },
  7: { yaw: 14 },
  8: { yaw: 162 },
  9: { yaw: 28 },
  10: { yaw: 0, both: true },
  11: { yaw: 50 },
  12: { yaw: 0, both: true },
  13: { yaw: 180, both: true },
  14: { yaw: 180, both: true },
  15: { yaw: 180, both: true },
  16: { yaw: 0, both: true },
};
export const RAD = Math.PI / 180;
export const seenFromBehind = (group: number) => Math.abs(ANGLES[group]?.yaw ?? 0) > 90;

/** Close-up of a muscle group, on the tapped side when it is framed one side at a time. */
export function closeUp(group: number, rect: Size, side: 1 | -1 = 1): Camera {
  const { yaw, both } = ANGLES[group];
  const { min, max } = body.focus[group];
  const angle = yaw * RAD * (both ? 1 : side);
  const middle = min.map((v, k) => (v + max[k]) / 2);
  const across = both
    ? 2 * max[0]
    : Math.abs(Math.cos(angle)) * (max[0] - min[0]) + Math.abs(Math.sin(angle)) * (max[2] - min[2]);
  return {
    yaw: angle,
    target: [both ? 0 : middle[0] * side, middle[1], middle[2]],
    span: Math.max(4.6, (max[1] - min[1]) * 1.6, ((across * 1.35) / rect.width) * rect.height),
  };
}

/** The equivalent of `to` closest to `from`, so a turn never takes the long way round. */
export function nearestTurn(from: number, to: number) {
  const full = 2 * Math.PI;
  return to + Math.round((from - to) / full) * full;
}

export function mixCamera(a: Camera, b: Camera, t: number): Camera {
  const lerp = (x: number, y: number) => x + (y - x) * t;
  return {
    yaw: lerp(a.yaw, nearestTurn(a.yaw, b.yaw)),
    target: [0, 1, 2].map((i) => lerp(a.target[i], b.target[i])) as Vec3,
    // Equal steps in scale look like a steady approach.
    span: a.span * Math.pow(b.span / a.span, t),
  };
}
export function mixRect(a: Rect, b: Rect, t: number): Rect {
  const lerp = (x: number, y: number) => x + (y - x) * t;
  return {
    x: lerp(a.x, b.x),
    y: lerp(a.y, b.y),
    width: lerp(a.width, b.width),
    height: lerp(a.height, b.height),
  };
}

/** Moves the view by a finger movement in points; the body can never leave the view. */
export function pan(camera: Camera, rect: Size, dx: number, dy: number, whole: number): Camera {
  const { right, up } = axes(camera.yaw);
  const scale = camera.span / rect.height;
  const moved = camera.target.map((v, k) => v - right[k] * dx * scale + up[k] * dy * scale);
  const free = Math.max(0, 1 - camera.span / whole);
  const clamp = (v: number, middle: number, range: number) =>
    Math.min(middle + range * free, Math.max(middle - range * free, v));
  return {
    ...camera,
    target: [clamp(moved[0], 0, 3.4), clamp(moved[1], MIDDLE[1], 9.6), clamp(moved[2], MIDDLE[2], 2)],
  };
}

/** Pinch: scales around the point between the fingers, which also drags the body. */
export function pinch(
  camera: Camera,
  rect: Size,
  scale: number,
  from: { x: number; y: number },
  to: { x: number; y: number },
  whole: number,
): Camera {
  const span = Math.min(whole, Math.max(MIN_SPAN, camera.span / scale));
  const k = camera.span / span;
  const cx = rect.width / 2,
    cy = rect.height / 2;
  return pan({ ...camera, span }, rect, to.x - cx - (from.x - cx) * k, to.y - cy - (from.y - cy) * k, whole);
}
