/** A point or vector in a local planar frame, in metres: `[east, north]`. */
export type Vec2 = [number, number];

export const add = (a: Vec2, b: Vec2): Vec2 => [a[0] + b[0], a[1] + b[1]];
export const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
export const scale = (a: Vec2, s: number): Vec2 => [a[0] * s, a[1] * s];
export const dot = (a: Vec2, b: Vec2): number => a[0] * b[0] + a[1] * b[1];
/** The z component of the 3D cross product: positive when `b` turns left from `a`. */
export const cross = (a: Vec2, b: Vec2): number => a[0] * b[1] - a[1] * b[0];
export const length = (a: Vec2): number => Math.hypot(a[0], a[1]);
export const distance = (a: Vec2, b: Vec2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
];
/** Unit vector at `angle` radians, counter-clockwise from east. */
export const fromAngle = (angle: number): Vec2 => [Math.cos(angle), Math.sin(angle)];
/** Angle of `a` in radians, counter-clockwise from east. */
export const angleOf = (a: Vec2): number => Math.atan2(a[1], a[0]);
/** The vector rotated 90 degrees counter-clockwise. */
export const perpLeft = (a: Vec2): Vec2 => [-a[1], a[0]];

export function normalize(a: Vec2): Vec2 {
  const len = length(a);
  return len === 0 ? [0, 0] : [a[0] / len, a[1] / len];
}

export function almostEqual(a: Vec2, b: Vec2, epsilon = 1e-9): boolean {
  return Math.abs(a[0] - b[0]) <= epsilon && Math.abs(a[1] - b[1]) <= epsilon;
}
