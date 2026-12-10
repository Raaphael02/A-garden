/**
 * Kleine, ehrliche Physik für rollende/schwimmende Objekte:
 * Trägheit, Schwerkraft, Bodenreibung, Restitution, Kreis-Kollisionen
 * und Auftrieb. Reine Logik (kein three.js), ein Schritt pro Frame
 * für eine Handvoll Objekte – keine Dauer-Schleifen, keine Engine.
 * Ergänzt die Papierboot-Physik (paperBoatState), ersetzt sie nicht.
 */

export interface PhysicsBodyState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Rollwinkel um die Achse senkrecht zur Bewegungsrichtung. */
  rollAngle: number;
  yaw: number;
  grounded: boolean;
}

export interface CircleCollider {
  x: number;
  z: number;
  radius: number;
}

export interface PhysicsStepOptions {
  deltaSec: number;
  radius: number;
  /** Geländehöhe unter dem Objekt (wird vom Aufrufer gesampelt). */
  groundY: number;
  /** Hangbeschleunigung aus dem Geländegefälle (m/s², XZ). */
  slopeAccelX?: number;
  slopeAccelZ?: number;
  colliders?: ReadonlyArray<CircleCollider>;
  /** Kreisgrenze um einen Mittelpunkt (z. B. Lichtung/Teichrand). */
  bounds?: { x: number; z: number; radius: number };
  gravity?: number;
  /** 0..1, Anteil der Geschwindigkeit nach einem Aufprall. */
  restitution?: number;
  /** Rollreibung pro Sekunde (exponentieller Abfall). */
  rollingFriction?: number;
}

export function createPhysicsBody(
  x: number,
  y: number,
  z: number,
): PhysicsBodyState {
  return { x, y, z, vx: 0, vy: 0, vz: 0, rollAngle: 0, yaw: 0, grounded: false };
}

/** Impuls (z. B. Anstupsen per Klick) – addiert Geschwindigkeit. */
export function applyImpulse(
  body: PhysicsBodyState,
  ix: number,
  iy: number,
  iz: number,
): PhysicsBodyState {
  body.vx += ix;
  body.vy += iy;
  body.vz += iz;
  if (iy > 0) body.grounded = false;
  return body;
}

const MAX_SPEED = 6;

/** Ein Physikschritt für ein rollendes/fallendes Objekt. Mutiert `body`. */
export function stepRollingBody(
  body: PhysicsBodyState,
  options: PhysicsStepOptions,
): PhysicsBodyState {
  const dt = Math.min(Math.max(options.deltaSec, 0), 0.05);
  if (dt <= 0) return body;
  const gravity = options.gravity ?? 9.81;
  const restitution = options.restitution ?? 0.32;
  const friction = options.rollingFriction ?? 0.55;
  const floorY = options.groundY + options.radius;

  body.vx += (options.slopeAccelX ?? 0) * dt;
  body.vz += (options.slopeAccelZ ?? 0) * dt;
  body.vy -= gravity * dt;

  body.x += body.vx * dt;
  body.z += body.vz * dt;
  body.y += body.vy * dt;

  if (body.y <= floorY) {
    body.y = floorY;
    if (body.vy < -0.9) {
      body.vy = -body.vy * restitution;
      body.grounded = false;
    } else {
      body.vy = 0;
      body.grounded = true;
    }
  } else {
    body.grounded = false;
  }

  if (body.grounded) {
    const decay = Math.exp(-friction * dt);
    body.vx *= decay;
    body.vz *= decay;
    if (Math.hypot(body.vx, body.vz) < 0.015) {
      body.vx = 0;
      body.vz = 0;
    }
  }

  // Kreis-Kollisionen: herausschieben + Normalkomponente reflektieren.
  for (const collider of options.colliders ?? []) {
    const dx = body.x - collider.x;
    const dz = body.z - collider.z;
    const minDist = collider.radius + options.radius;
    const dist = Math.hypot(dx, dz);
    if (dist >= minDist || dist === 0) continue;
    const nx = dx / dist;
    const nz = dz / dist;
    body.x = collider.x + nx * minDist;
    body.z = collider.z + nz * minDist;
    const vn = body.vx * nx + body.vz * nz;
    if (vn < 0) {
      body.vx -= (1 + restitution) * vn * nx;
      body.vz -= (1 + restitution) * vn * nz;
    }
  }

  if (options.bounds) {
    const dx = body.x - options.bounds.x;
    const dz = body.z - options.bounds.z;
    const maxDist = Math.max(0.1, options.bounds.radius - options.radius);
    const dist = Math.hypot(dx, dz);
    if (dist > maxDist && dist > 0) {
      const nx = dx / dist;
      const nz = dz / dist;
      body.x = options.bounds.x + nx * maxDist;
      body.z = options.bounds.z + nz * maxDist;
      const vn = body.vx * nx + body.vz * nz;
      if (vn > 0) {
        body.vx -= (1 + restitution) * vn * nx;
        body.vz -= (1 + restitution) * vn * nz;
      }
    }
  }

  const speed = Math.hypot(body.vx, body.vz);
  if (speed > MAX_SPEED) {
    body.vx *= MAX_SPEED / speed;
    body.vz *= MAX_SPEED / speed;
  }
  if (speed > 0.02) {
    body.yaw = Math.atan2(body.vx, body.vz);
    body.rollAngle += (speed * dt) / Math.max(0.05, options.radius);
  }
  return body;
}

export interface FloatingStepOptions {
  deltaSec: number;
  radius: number;
  waterY: number;
  /** Eintauchtiefe im Ruhezustand als Anteil des Radius (0..1). */
  draftRatio?: number;
  /** Strömung/Winddrift (m/s). */
  currentX?: number;
  currentZ?: number;
  bounds?: { x: number; z: number; radius: number };
  colliders?: ReadonlyArray<CircleCollider>;
}

/**
 * Schwimmender Körper: Auftrieb als Feder zum Ruhewasserstand,
 * Wasserdämpfung, langsame Drift zur Strömung, Kollisionen wie oben.
 * Mutiert `body`.
 */
export function stepFloatingBody(
  body: PhysicsBodyState,
  options: FloatingStepOptions,
): PhysicsBodyState {
  const dt = Math.min(Math.max(options.deltaSec, 0), 0.05);
  if (dt <= 0) return body;
  const draft = options.radius * (options.draftRatio ?? 0.55);
  const restY = options.waterY + options.radius - draft;

  // Auftrieb (Feder) + Dämpfung: schwingt nach einem Stups aus.
  const buoyancyAccel = (restY - body.y) * 14 - body.vy * 3.2;
  body.vy += buoyancyAccel * dt;
  body.y += body.vy * dt;

  const drag = Math.exp(-1.1 * dt);
  body.vx = body.vx * drag + (options.currentX ?? 0) * (1 - drag);
  body.vz = body.vz * drag + (options.currentZ ?? 0) * (1 - drag);
  body.x += body.vx * dt;
  body.z += body.vz * dt;
  body.grounded = false;

  for (const collider of options.colliders ?? []) {
    const dx = body.x - collider.x;
    const dz = body.z - collider.z;
    const minDist = collider.radius + options.radius;
    const dist = Math.hypot(dx, dz);
    if (dist >= minDist || dist === 0) continue;
    const nx = dx / dist;
    const nz = dz / dist;
    body.x = collider.x + nx * minDist;
    body.z = collider.z + nz * minDist;
    const vn = body.vx * nx + body.vz * nz;
    if (vn < 0) {
      body.vx -= 1.4 * vn * nx;
      body.vz -= 1.4 * vn * nz;
    }
  }

  if (options.bounds) {
    const dx = body.x - options.bounds.x;
    const dz = body.z - options.bounds.z;
    const maxDist = Math.max(0.1, options.bounds.radius - options.radius);
    const dist = Math.hypot(dx, dz);
    if (dist > maxDist && dist > 0) {
      const nx = dx / dist;
      const nz = dz / dist;
      body.x = options.bounds.x + nx * maxDist;
      body.z = options.bounds.z + nz * maxDist;
      const vn = body.vx * nx + body.vz * nz;
      if (vn > 0) {
        body.vx -= 1.4 * vn * nx;
        body.vz -= 1.4 * vn * nz;
      }
    }
  }

  const speed = Math.hypot(body.vx, body.vz);
  if (speed > 0.02) body.yaw = Math.atan2(body.vx, body.vz);
  body.rollAngle += body.vy * dt * 0.6;
  return body;
}
