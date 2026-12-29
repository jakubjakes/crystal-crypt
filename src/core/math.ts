/** 2D vektor jako obyčejný objekt – nezávislý na Phaseru, aby šel použít v testech. */
export interface Vec2 {
  x: number;
  y: number;
}

export const vec = (x = 0, y = 0): Vec2 => ({ x, y });

export function length(v: Vec2): number {
  return Math.hypot(v.x, v.y);
}

/** Vrátí jednotkový vektor; nulový vektor zůstane nulový. */
export function normalize(v: Vec2): Vec2 {
  const len = length(v);
  return len === 0 ? { x: 0, y: 0 } : { x: v.x / len, y: v.y / len };
}

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function angleTo(from: Vec2, to: Vec2): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

export const degToRad = (deg: number): number => (deg * Math.PI) / 180;

export const clamp = (v: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, v));
