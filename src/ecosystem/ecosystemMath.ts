/** Shared numeric helpers for the pure ecosystem modules. */

export function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, finiteOr(value, min)));
}

export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

export function smoothstep(edge0: number, edge1: number, value: number): number {
  if (edge1 <= edge0) return value >= edge1 ? 1 : 0;
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Gaussian falloff: 1 at `center`, ~0.61 at one `width` away. */
export function gaussian(value: number, center: number, width: number): number {
  const w = Math.max(1e-6, Math.abs(width));
  const d = (finiteOr(value, center) - center) / w;
  return Math.exp(-0.5 * d * d);
}

export function distanceXZ(
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  return Math.hypot(ax - bx, az - bz);
}

/**
 * Smooth, deterministic pseudo-noise in [-1, 1] from layered sines.
 * Continuous in space and time, so neighbouring samples stay similar
 * (no per-plant random jitter, no synchronised global phase).
 */
export function layeredNoise(x: number, z: number, t: number): number {
  const v =
    Math.sin(x * 0.31 + z * 0.17 + t * 0.9) * 0.45 +
    Math.sin(x * -0.13 + z * 0.43 - t * 0.57 + 1.7) * 0.35 +
    Math.cos((x + z) * 0.71 + t * 1.31 + 4.1) * 0.2;
  return clamp(v, -1, 1);
}
