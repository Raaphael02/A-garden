import * as THREE from 'three';

/**
 * Lichtpool: konstante Anzahl sichtbarer Point-/SpotLights.
 *
 * Problem (Audit 17.12.2026): Die Zahl echter PointLights schwankte
 * stark je Gebiet und sogar innerhalb eines Gebiets:
 *
 *   Gebiet            statisch  + Deko (max. 4, decorationLightBudget)
 *   first-meadow      9 (+1 Spot)   Gartenhaus: innen 1, Dachboden 2,
 *                                   Interior 6 (inkl. Schreibtischlampe)
 *   memory-forest     0
 *   evening-field     3             Pergola-Laternen 2, Feuerschale 1
 *   treehouse         1
 *   star-garden       2             Kristall-Laternen (idx < 2)
 *   greenhouse        1
 *   secret-grove      3             Schrein, Siegel-Hebel, Traumlicht
 *   sunlit-glade      1             Talblick-Laterne (ZoneStreaming!)
 *   whispering-brook  0
 *
 * Dazu kommen Laufzeit-Toggles, die Lichter ein-/ausblenden oder
 * (de)mounten: Feuerschale/Schreibtischlampe an/aus, Dachboden-
 * Cutaway (atticGroup.visible), Traumzustand (DreamGrove.visible),
 * ZoneStreaming der Talblick-Laterne, Deko platzieren/entfernen.
 *
 * In three.js ist die Lichtanzahl Teil des Programm-Cache-Keys
 * (NUM_POINT_LIGHTS / NUM_SPOT_LIGHTS als Shader-Defines). Jede
 * Änderung kompiliert deshalb ALLE beleuchteten Materialien neu –
 * der sichtbare Hitch beim Weltwechsel und sogar beim Umschalten
 * einer einzelnen Lampe. Unsichtbare Teilbäume zählen dabei nicht
 * mit (projectObject steigt bei visible === false aus), Lichter mit
 * Intensität 0 dagegen schon.
 *
 * Lösung ohne Designbruch: Ein globaler Pool aus Füller-Lichtern
 * (Intensität 0, weit unter der Welt) hält die Gesamtzahl sichtbarer
 * Point-/SpotLights konstant auf dem Maximum, das je gleichzeitig
 * auftreten kann (13 Point + 1 Spot, siehe Tabelle: 9 + 4 Deko).
 * Vor jedem Render (useFrame-Priorität 0.5, also nach allen
 * Szenen-useFrames mit Priorität 0 und vor dem Composer-Render mit
 * Priorität 1) zählt `syncLightPool` die echten sichtbaren Lichter
 * und blendet genau so viele Füller ein, dass die Summe konstant
 * bleibt. Echte Lichter bleiben unverändert an Ort und Stelle –
 * kein Umbau der Szenen, keine Änderung an Intensitäten/Farben,
 * Deko-Lichter (src/editor) werden automatisch mitkompensiert.
 *
 * Preis: Alle Gebiete zahlen die Fragment-Kosten des Maximums
 * (13 PointLights im Forward-Rendering), auch Gebiete, die vorher
 * mit 0–3 auskamen. Das ist der bewusste Tausch gegen den
 * Rekompilierungs-Hitch bei jedem Wechsel/Toggle; die erste Wiese
 * (Startgebiet) hatte diese Kosten schon immer, und die adaptive
 * DPR (src/perf/adaptiveQuality.ts) fängt GPU-Druck weiterhin ab.
 * Messbar über das ?perf=1-Overlay (Zeile „Lichter“).
 *
 * Überschreitet die echte Lichtzahl je das Ziel (neue Lichtquelle
 * ohne Pool-Anpassung), bleiben alle Füller aus, die Summe steigt
 * über das Ziel und es kompiliert einmalig neu – der Overflow wird
 * im Overlay sichtbar (perfStats.lightPoolOverflow), statt still
 * Lichter abzuschalten.
 */

/** Maximale gleichzeitig sichtbare echte PointLights (9 Haus + 4 Deko). */
export const TARGET_POINT_LIGHTS = 13;
/** Maximale gleichzeitig sichtbare echte SpotLights (Dachboden-Fenster). */
export const TARGET_SPOT_LIGHTS = 1;

export const LIGHT_POOL_FILLER_FLAG = 'lightPoolFiller';

export interface LightCounts {
  point: number;
  spot: number;
  directional: number;
  hemisphere: number;
}

export interface LightPoolSyncResult {
  /** Echte sichtbare Lichter (ohne Füller). */
  real: LightCounts;
  /** Eingeblendete Füller-Lichter. */
  fillerPoint: number;
  fillerSpot: number;
  /** Gesamtzahl sichtbarer Lichter nach dem Sync (= Ziel, außer Overflow). */
  totalPoint: number;
  totalSpot: number;
  /** Echte Lichter über dem Ziel (0 im Normalbetrieb). */
  overflowPoint: number;
  overflowSpot: number;
}

/**
 * Wie viele Füller für `realCount` echte Lichter sichtbar sein müssen,
 * damit die Summe `target` bleibt. Nie negativ, nie mehr als das Ziel.
 */
export function fillerCountFor(realCount: number, target: number): number {
  if (target <= 0) return 0;
  return Math.max(0, Math.min(target, target - Math.max(0, realCount)));
}

export function isLightPoolFiller(object: THREE.Object3D): boolean {
  return object.userData[LIGHT_POOL_FILLER_FLAG] === true;
}

/** Markiert ein Licht als Pool-Füller und stellt es wirkungslos. */
export function markAsLightPoolFiller<T extends THREE.Light>(light: T): T {
  light.userData[LIGHT_POOL_FILLER_FLAG] = true;
  light.intensity = 0;
  light.castShadow = false;
  // Weit unter der Welt: selbst bei Intensität > 0 (Bug) käme hier
  // kein Licht an der Oberfläche an; distance begrenzt zusätzlich.
  light.position.set(0, -1000, 0);
  if (light instanceof THREE.PointLight || light instanceof THREE.SpotLight) {
    light.distance = 1;
    light.decay = 2;
  }
  if (light instanceof THREE.SpotLight) {
    light.target.position.set(0, -1001, 0);
  }
  return light;
}

// Wiederverwendbarer Traversal-Stack: Der Sync läuft pro Frame und
// darf keine Allokationen erzeugen (GC-Druck = Ruckler).
const traversalStack: THREE.Object3D[] = [];
const fillerPoints: THREE.PointLight[] = [];
const fillerSpots: THREE.SpotLight[] = [];
const realPointLights: THREE.PointLight[] = [];
const realSpotLights: THREE.SpotLight[] = [];
const realOtherLights: THREE.Light[] = [];

/**
 * Zählt die sichtbaren echten Lichter unter `root` (unsichtbare
 * Teilbäume zählen wie in three.js' projectObject nicht mit) und
 * sammelt dabei ALLE Lichter ein – auch gerade unsichtbare, damit
 * der Syncer sie später per Vorfahren-Check wiederfindet, wenn sie
 * sichtbar werden (Dachboden-Cutaway, Traumzustand, ZoneStreaming).
 */
const visibilityStack: boolean[] = [];

function collectLights(root: THREE.Object3D): LightCounts {
  const counts: LightCounts = {
    point: 0,
    spot: 0,
    directional: 0,
    hemisphere: 0,
  };
  fillerPoints.length = 0;
  fillerSpots.length = 0;
  realPointLights.length = 0;
  realSpotLights.length = 0;
  realOtherLights.length = 0;
  traversalStack.length = 0;
  visibilityStack.length = 0;
  traversalStack.push(root);
  visibilityStack.push(root.visible);

  while (traversalStack.length > 0) {
    const object = traversalStack.pop() as THREE.Object3D;
    const visibleInScene = visibilityStack.pop() as boolean;
    if ((object as THREE.Light).isLight) {
      if (isLightPoolFiller(object)) {
        if ((object as THREE.PointLight).isPointLight) {
          fillerPoints.push(object as THREE.PointLight);
        } else if ((object as THREE.SpotLight).isSpotLight) {
          fillerSpots.push(object as THREE.SpotLight);
        }
      } else if ((object as THREE.PointLight).isPointLight) {
        if (visibleInScene) counts.point += 1;
        realPointLights.push(object as THREE.PointLight);
      } else if ((object as THREE.SpotLight).isSpotLight) {
        if (visibleInScene) counts.spot += 1;
        realSpotLights.push(object as THREE.SpotLight);
      } else if ((object as THREE.DirectionalLight).isDirectionalLight) {
        if (visibleInScene) counts.directional += 1;
        realOtherLights.push(object as THREE.Light);
      } else if ((object as THREE.HemisphereLight).isHemisphereLight) {
        if (visibleInScene) counts.hemisphere += 1;
        realOtherLights.push(object as THREE.Light);
      }
    }
    const children = object.children;
    for (let i = children.length - 1; i >= 0; i -= 1) {
      const child = children[i];
      traversalStack.push(child);
      visibilityStack.push(visibleInScene && child.visible);
    }
  }
  return counts;
}

/** Nur zählen, nichts verändern (Overlay/Tests). */
export function countVisibleLights(root: THREE.Object3D): LightCounts {
  return collectLights(root);
}

/**
 * Stellt die konstante Gesamt-Lichtzahl her: blendet so viele
 * Füller ein/aus, dass echte + Füller = Ziel ergibt. Muss vor dem
 * Render laufen, der die neue Szene zeigt (LightPool-Komponente,
 * Priorität 0.5) und zusätzlich vor compileAsync, damit der
 * Warmup nicht für eine falsche Lichtzahl vorkompiliert.
 */
export function syncLightPool(
  root: THREE.Object3D,
  targetPoint: number = TARGET_POINT_LIGHTS,
  targetSpot: number = TARGET_SPOT_LIGHTS,
): LightPoolSyncResult {
  const real = collectLights(root);

  const wantFillerPoint = Math.min(
    fillerPoints.length,
    fillerCountFor(real.point, targetPoint),
  );
  for (let i = 0; i < fillerPoints.length; i += 1) {
    fillerPoints[i].visible = i < wantFillerPoint;
  }

  const wantFillerSpot = Math.min(
    fillerSpots.length,
    fillerCountFor(real.spot, targetSpot),
  );
  for (let i = 0; i < fillerSpots.length; i += 1) {
    fillerSpots[i].visible = i < wantFillerSpot;
  }

  return {
    real,
    fillerPoint: wantFillerPoint,
    fillerSpot: wantFillerSpot,
    totalPoint: real.point + wantFillerPoint,
    totalSpot: real.spot + wantFillerSpot,
    overflowPoint: Math.max(0, real.point - targetPoint),
    overflowSpot: Math.max(0, real.spot - targetSpot),
  };
}

/** Sichtbar in der Szene = eigene + alle Vorfahren-`visible` und an root gehängt. */
function isVisibleInScene(
  object: THREE.Object3D,
  root: THREE.Object3D,
): boolean {
  let node: THREE.Object3D | null = object;
  while (node !== null) {
    if (!node.visible) return false;
    if (node === root) return true;
    node = node.parent;
  }
  return false;
}

function applyFillerVisibility(
  real: LightCounts,
  points: readonly THREE.PointLight[],
  spots: readonly THREE.SpotLight[],
  targetPoint: number,
  targetSpot: number,
): LightPoolSyncResult {
  const wantFillerPoint = Math.min(
    points.length,
    fillerCountFor(real.point, targetPoint),
  );
  for (let i = 0; i < points.length; i += 1) {
    points[i].visible = i < wantFillerPoint;
  }
  const wantFillerSpot = Math.min(
    spots.length,
    fillerCountFor(real.spot, targetSpot),
  );
  for (let i = 0; i < spots.length; i += 1) {
    spots[i].visible = i < wantFillerSpot;
  }
  return {
    real,
    fillerPoint: wantFillerPoint,
    fillerSpot: wantFillerSpot,
    totalPoint: real.point + wantFillerPoint,
    totalSpot: real.spot + wantFillerSpot,
    overflowPoint: Math.max(0, real.point - targetPoint),
    overflowSpot: Math.max(0, real.spot - targetSpot),
  };
}

/**
 * Frames zwischen zwei Sicherheits-Voll-Scans des Syncers. Der
 * Voll-Scan traversiert die ganze Szene (Proxy-Messung in Node,
 * synthetische 5100 Knoten: ~0,36 ms auf der geteilten VM) und darf
 * deshalb nicht pro Frame laufen. Er läuft bei Store-Änderungen
 * (Gebiet/Deko/Lampen-Toggles, via invalidate()), nach dem
 * gestaffelten Mounten und als Sicherheitsnetz alle
 * FULL_SCAN_INTERVAL_FRAMES – dazwischen prüft der Syncer nur die
 * Vorfahren-Sichtbarkeit der bekannten Lichter (~14 Stück), was
 * die useFrame-Toggles (Dachboden, Traumzustand, ZoneStreaming)
 * exakt abdeckt.
 */
export const LIGHT_POOL_FULL_SCAN_INTERVAL_FRAMES = 180;

export class LightPoolSyncer {
  private cachedRealPoints: THREE.PointLight[] = [];
  private cachedRealSpots: THREE.SpotLight[] = [];
  private cachedRealOther: THREE.Light[] = [];
  private cachedFillerPoints: THREE.PointLight[] = [];
  private cachedFillerSpots: THREE.SpotLight[] = [];
  private framesSinceFullScan = Number.POSITIVE_INFINITY;

  /** Nächster Sync macht einen Voll-Scan (Szene hat sich geändert). */
  invalidate(): void {
    this.framesSinceFullScan = Number.POSITIVE_INFINITY;
  }

  sync(
    root: THREE.Object3D,
    targetPoint: number = TARGET_POINT_LIGHTS,
    targetSpot: number = TARGET_SPOT_LIGHTS,
  ): LightPoolSyncResult {
    this.framesSinceFullScan += 1;
    if (
      this.framesSinceFullScan >= LIGHT_POOL_FULL_SCAN_INTERVAL_FRAMES
    ) {
      this.framesSinceFullScan = 0;
      const real = collectLights(root);
      this.cachedRealPoints = [...realPointLights];
      this.cachedRealSpots = [...realSpotLights];
      this.cachedRealOther = [...realOtherLights];
      this.cachedFillerPoints = [...fillerPoints];
      this.cachedFillerSpots = [...fillerSpots];
      return applyFillerVisibility(
        real,
        this.cachedFillerPoints,
        this.cachedFillerSpots,
        targetPoint,
        targetSpot,
      );
    }

    const real: LightCounts = {
      point: 0,
      spot: 0,
      directional: 0,
      hemisphere: 0,
    };
    for (const light of this.cachedRealPoints) {
      if (isVisibleInScene(light, root)) real.point += 1;
    }
    for (const light of this.cachedRealSpots) {
      if (isVisibleInScene(light, root)) real.spot += 1;
    }
    for (const light of this.cachedRealOther) {
      if (!isVisibleInScene(light, root)) continue;
      if ((light as THREE.DirectionalLight).isDirectionalLight) {
        real.directional += 1;
      } else {
        real.hemisphere += 1;
      }
    }
    return applyFillerVisibility(
      real,
      this.cachedFillerPoints,
      this.cachedFillerSpots,
      targetPoint,
      targetSpot,
    );
  }
}

/**
 * Gemeinsamer Syncer für LightPool-Komponente (pro Frame) und
 * compileAsync-Warmup (invalidate + Sync vor dem Kompilieren),
 * damit beide denselben Cache-Stand sehen.
 */
export const lightPoolSyncer = new LightPoolSyncer();
