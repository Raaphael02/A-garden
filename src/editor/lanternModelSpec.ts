/**
 * Gemeinsame Maße der platzierbaren Schäferhaken-Laterne.
 *
 * Der Haken endet bei y = 0,89 m / z = 0,21 m. Der Aufhängering ist
 * so spezifiziert, dass sein Zentrum exakt an diesem Hakenende liegt;
 * Käfigstäbe und Ringe umschließen das Glas, statt dass ein solider
 * Emissive-Zylinder die ganze Laterne vortäuscht.
 */
export const LANTERN_MODEL = {
  hookEnd: { y: 0.89, z: 0.21 },
  groupPosition: [0, 0.78, 0.21] as const,
  capCenterY: 0.1,
  capRadius: 0.09,
  capHeight: 0.065,
  handleCenterY: 0.11,
  handleRadius: 0.025,
  handleTubeRadius: 0.006,
  glassCenterY: 0.02,
  glassRadiusTop: 0.052,
  glassRadiusBottom: 0.045,
  glassHeight: 0.115,
  cageRadius: 0.06,
  cageBottomY: -0.038,
  cageTopY: 0.082,
  cageBarCount: 6,
  cageBarRadius: 0.0045,
  cageRingTubeRadius: 0.006,
  trayCenterY: -0.05,
  trayRadius: 0.062,
  flameCenterY: 0.018,
  flameRadius: 0.018,
  flameHeight: 0.052,
} as const;

export function getLanternCageBarPositions(): Array<{
  x: number;
  y: number;
  z: number;
  height: number;
}> {
  const height = LANTERN_MODEL.cageTopY - LANTERN_MODEL.cageBottomY;
  const y = (LANTERN_MODEL.cageTopY + LANTERN_MODEL.cageBottomY) / 2;
  return Array.from({ length: LANTERN_MODEL.cageBarCount }, (_, i) => {
    const angle = (i / LANTERN_MODEL.cageBarCount) * Math.PI * 2;
    return {
      x: Math.sin(angle) * LANTERN_MODEL.cageRadius,
      y,
      z: Math.cos(angle) * LANTERN_MODEL.cageRadius,
      height,
    };
  });
}
