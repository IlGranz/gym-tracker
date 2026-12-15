import { EXIT, FLIGHT, LIFETIME, MOTION, hop, sparkPoint } from '../recordMotion';

describe('personal record spark', () => {
  const pin = { x: 72, y: 151 };
  const start = { x: 338, y: 421 };
  const at = (t: number) => sparkPoint(start, pin, 760, t);

  it('starts on the completed set, dips and reaches the actual pin', () => {
    expect(at(0)).toEqual(start);
    expect(at(0.32)).toEqual({ x: 303, y: 472 });
    expect(at(0.15).y).toBeGreaterThan(start.y);
    expect(at(0.68).y).toBeLessThan(start.y);
    expect(at(1)).toEqual(pin);
  });

  it('joins the two curves smoothly and stays on screen near the timer', () => {
    const d = 0.000001;
    const left = (at(0.32).x - at(0.32 - d).x) / d;
    const right = (at(0.32 + d).x - at(0.32).x) / d;
    expect(left).toBeCloseTo(right, 2);
    for (let i = 0; i <= 100; i++) {
      const point = sparkPoint({ x: 270, y: 515 }, pin, 540, i / 100);
      expect(point.y).toBeLessThanOrEqual(528);
      expect(point.x).toBeLessThan(320);
    }
  });

  it('clamps the endpoints and stops moving before dismissal', () => {
    expect(at(-0.2)).toEqual(start);
    expect(at(1.05)).toEqual(pin);
    expect([hop(-0.1), hop(0.5), hop(1.2)]).toEqual([0, 1, 0]);
    expect(FLIGHT).toBeLessThan(MOTION);
    expect(MOTION).toBeLessThan(LIFETIME - EXIT);
    expect(LIFETIME).toBe(4500);
  });
});
