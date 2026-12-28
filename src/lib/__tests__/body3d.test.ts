/// <reference types="node" />
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  body,
  closeUp,
  nearestTurn,
  parseBody,
  pickMuscle,
  pinch,
  rayAt,
  raycast,
  seenFromBehind,
  viewProjection,
  wholeBody,
  type BodyView,
  type Vec3,
} from '../body3d';
import { ids, muscles } from '../muscles';

const data = parseBody(new Uint8Array(readFileSync(join(__dirname, '../../../assets/muscles/body.bin'))));
const canvas = { width: 360, height: 480 };
const rect = { x: 0, y: 0, ...canvas };
const project = (view: BodyView, p: Vec3) => {
  const m = viewProjection(view, canvas);
  const c = [0, 1, 2, 3].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
  return { x: ((c[0] / c[3] + 1) / 2) * canvas.width, y: ((1 - c[1] / c[3]) / 2) * canvas.height, depth: c[2] / c[3] };
};

test('the file is complete: every index is valid and every muscle group has a region', () => {
  expect(data.indices.length).toBe(body.regions.reduce((n, r) => n + r.count, 0));
  expect(Math.max(...body.regions.map((r) => r.start + r.count))).toBe(body.indices);
  expect(body.regions.reduce((n, r) => n + Math.ceil(r.count / 3 / body.chunk), 0)).toBe(body.boxes);
  expect(data.indices.every((i) => i < body.vertices)).toBe(true);
  expect(data.positions.every(Number.isFinite)).toBe(true);
  for (const id of ids) expect([muscles[id], body.regions.some((r) => r.group === id)]).toEqual([muscles[id], true]);
  expect(() => parseBody(new Uint8Array(10))).toThrow();
});

test('a tap hits exactly the point that is drawn there, in any rectangle and rotation', () => {
  for (const yaw of [0, 0.7, 2.4, -1.9]) {
    const view = { camera: { ...wholeBody(canvas, yaw), span: 9 }, rect: { x: 30, y: 60, width: 200, height: 300 } };
    const point: Vec3 = [0.4, 9.1, -0.3];
    const at = project(view, point);
    expect(Math.abs(at.depth)).toBeLessThan(1);
    const ray = rayAt(view, at.x, at.y)!;
    const t = [0, 1, 2].reduce((n, k) => n + (point[k] - ray.origin[k]) * ray.direction[k], 0) /
      ray.direction.reduce((n, d) => n + d * d, 0);
    for (let k = 0; k < 3; k++) expect(ray.origin[k] + ray.direction[k] * t).toBeCloseTo(point[k], 3);
  }
  expect(rayAt({ camera: wholeBody(canvas), rect: { x: 0, y: 0, width: 10, height: 10 } }, 40, 5)).toBeNull();
});

test('the spatial index never hides a triangle: same hits as testing them all', () => {
  const { positions: p, indices } = data;
  for (const [x, y, dx] of [[0.8, 12.7, 0.02], [1.9, 11.5, 0.3], [1.1, 4.1, -0.04], [2.8, 9.4, 0.01]]) {
    const o = [x, y, 40],
      d = [dx / 40, 0.002, -1];
    let best = Infinity;
    for (const s of [1, -1])
      for (let i = 0; i < indices.length; i += 3) {
        const v = [0, 1, 2].map((k) => [0, 1, 2].map((j) => p[indices[i + k] * 3 + j] * (j ? 1 : s) - o[j]));
        // Signed volumes: the line crosses the triangle when all three agree.
        const w = [0, 1, 2].map((k) => {
          const a = v[(k + 1) % 3],
            b = v[(k + 2) % 3];
          return d[0] * (a[1] * b[2] - a[2] * b[1]) + d[1] * (a[2] * b[0] - a[0] * b[2]) + d[2] * (a[0] * b[1] - a[1] * b[0]);
        });
        const sum = w[0] + w[1] + w[2];
        if (!sum || !(w.every((q) => q >= 0) || w.every((q) => q <= 0))) continue;
        best = Math.min(best, -(w[0] * v[0][2] + w[1] * v[1][2] + w[2] * v[2][2]) / sum);
      }
    expect(raycast(data, o as Vec3, d as Vec3)!.point[2]).toBeCloseTo(40 - best, 3);
  }
});

test('rays return the visible muscle and the right side', () => {
  const from = (x: number, y: number, back = false) =>
    raycast(data, [x, y, back ? -40 : 40], [0, 0, back ? 1 : -1]);
  expect(from(0.9, 12.9)).toMatchObject({ group: 1, side: 1 });
  expect(from(-0.9, 12.9)).toMatchObject({ group: 1, side: -1 });
  expect(from(0.3, 10.9)?.group).toBe(10);
  expect(from(1.4, 6.8)?.group).toBe(12);
  expect(from(1.2, 11.3, true)?.group).toBe(2);
  expect(from(0.9, 8.6, true)?.group).toBe(14);
  expect(from(0, 16.2)?.group).toBe(0);
  expect(from(9, 9)).toBeNull();
});

test.each(ids)('group %i: its close-up shows it, it can be tapped there and stays in the frame', (id) => {
  const area = { width: 360, height: 340 };
  for (const side of [1, -1] as const) {
    const view = { camera: closeUp(id, area, side), rect: { x: 0, y: 0, ...area } };
    let seen = 0;
    for (let x = 6; x < area.width; x += 24)
      for (let y = 6; y < area.height; y += 24) if (pickMuscle(data, view, x, y, 0)?.group === id) seen++;
    expect(seen).toBeGreaterThan(3);
  }
  const whole = { camera: wholeBody(canvas, seenFromBehind(id) ? Math.PI : 0), rect };
  let visible = false;
  for (let x = 80; x < 280 && !visible; x += 8)
    for (let y = 60; y < 440 && !visible; y += 8) visible = pickMuscle(data, whole, x, y, 0)?.group === id;
  expect(visible).toBe(true);
});

test('zoom keeps the point under the fingers still and stays within its limits', () => {
  const whole = wholeBody(canvas).span;
  const start = { ...wholeBody(canvas), span: whole / 2 };
  const finger = { x: 210, y: 200 };
  const view = { camera: start, rect };
  const { target } = start;
  const point = [target[0] + ((210 - 180) * start.span) / 480, target[1] + ((240 - 200) * start.span) / 480, target[2]] as Vec3;
  const before = project(view, point),
    after = project({ camera: pinch(start, rect, 2, finger, finger, whole), rect }, point);
  expect(after.x).toBeCloseTo(before.x, 0);
  expect(after.y).toBeCloseTo(before.y, 0);
  expect(pinch(start, rect, 1000, finger, finger, whole).span).toBeCloseTo(2.4);
  const out = pinch(start, rect, 0.001, finger, { x: 0, y: 0 }, whole);
  expect(out.span).toBe(whole);
  expect(out.target[1]).toBeCloseTo(body.height / 2);
});

test('turns take the short way', () => {
  expect(nearestTurn(0.1, 2 * Math.PI)).toBeCloseTo(0);
  expect(nearestTurn(13, Math.PI)).toBeCloseTo(5 * Math.PI, 5);
});
