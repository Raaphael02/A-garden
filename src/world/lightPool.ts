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
  /** Echte sichtbare Lichter (ohne Füller, ohne unterdrückte). */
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
  /**
   * Im Low-End-Budget unterdrückte echte Lichter (visible=false,
   * Emissive/Halo bleibt). 0, wenn das Budget nicht erzwungen wird.
   */
  suppressedPoint: number;
  suppressedSpot: number;
}

export interface LightPoolOptions {
  targetPoint?: number;
  targetSpot?: number;
  /**
   * Low-End-Budget erzwingen: echte Lichter über dem Ziel werden
   * nach Priorität unterdrückt, statt als Overflow alle Shader
   * neu zu kompilieren. Aus = bisheriges Verhalten (Overflow wird
   * nur gemeldet, kein echtes Licht abgeschaltet).
   */
  enforceBudget?: boolean;
  /** Kameraposition für die Priorisierung (Nähe), falls bekannt. */
  cameraPosition?: { x: number; y: number; z: number } | null;
}

export interface LightBudgetCandidate {
  intensity: number;
  /** three.js `distance` (0 = unbegrenzt). */
  distance: number;
  distanceToCamera: number;
  /** War im letzten Sync sichtbar (Hysterese gegen Flackern). */
  wasKept: boolean;
}

/**
 * Priorität eines echten Lichts im Low-End-Budget: Intensität,
 * gedämpft durch Kamera-Distanz relativ zur Reichweite. Lichter
 * außerhalb ihrer Reichweite tragen nichts bei und fallen zuerst;
 * ausgeschaltete (Intensität 0) ebenso. Bereits sichtbare Lichter
 * bekommen einen Hysterese-Bonus, damit die Auswahl beim Laufen
 * nicht zwischen zwei ähnlich starken Lampen pendelt (sichtbares
 * An-/Ausgehen des Lichtwurfs, auch wenn die Gesamtzahl konstant
 * bleibt und nichts rekompiliert).
 */
export function lightPriorityScore(candidate: LightBudgetCandidate): number {
  const intensity = Math.max(0, candidate.intensity);
  if (intensity === 0) return 0;
  const dist = Math.max(0, candidate.distanceToCamera);
  let falloff: number;
  if (candidate.distance > 0) {
    const reach = candidate.distance * 1.5;
    falloff = Math.max(0, 1 - dist / reach);
  } else {
    falloff = 1 / (1 + dist * 0.08);
  }
  const hysteresis = candidate.wasKept ? 1.25 : 1;
  return intensity * falloff * hysteresis;
}

/** Indizes der Kandidaten, die im Budget sichtbar bleiben. */
export function selectKeptLightIndices(
  candidates: readonly LightBudgetCandidate[],
  budget: number,
): ReadonlySet<number> {
  if (budget <= 0) return new Set();
  if (candidates.length <= budget) {
    return new Set(candidates.map((_, index) => index));
  }
  const ranked = candidates
    .map((candidate, index) => ({
      index,
      score: lightPriorityScore(candidate),
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index);
  return new Set(ranked.slice(0, budget).map((entry) => entry.index));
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
const NO_SUPPRESSED: ReadonlySet<THREE.Light> = new Set();

function collectLights(
  root: THREE.Object3D,
  suppressed: ReadonlySet<THREE.Light> = NO_SUPPRESSED,
): LightCounts {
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
  // Stack führt die Sichtbarkeit der VORFAHREN (ohne das Objekt
  // selbst), damit ein vom Budget unterdrücktes Licht (eigenes
  // visible=false) als Kandidat erkennbar bleibt, während ein
  // versteckter Teilbaum (Dachboden/Traumzustand) weiter zählt
  // wie in three.js' projectObject: gar nicht.
  visibilityStack.push(true);

  while (traversalStack.length > 0) {
    const object = traversalStack.pop() as THREE.Object3D;
    const ancestorsVisible = visibilityStack.pop() as boolean;
    const visibleInScene = ancestorsVisible && object.visible;
    if ((object as THREE.Light).isLight) {
      const light = object as THREE.Light;
      const isCandidate =
        ancestorsVisible && (object.visible || suppressed.has(light));
      if (isLightPoolFiller(object)) {
        if ((object as THREE.PointLight).isPointLight) {
          fillerPoints.push(object as THREE.PointLight);
        } else if ((object as THREE.SpotLight).isSpotLight) {
          fillerSpots.push(object as THREE.SpotLight);
        }
      } else if ((object as THREE.PointLight).isPointLight) {
        if (isCandidate) counts.point += 1;
        realPointLights.push(object as THREE.PointLight);
      } else if ((object as THREE.SpotLight).isSpotLight) {
        if (isCandidate) counts.spot += 1;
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
      visibilityStack.push(visibleInScene);
    }
  }
  return counts;
}

/** Nur zählen, nichts verändern (Overlay/Tests). */
export function countVisibleLights(root: THREE.Object3D): LightCounts {
  return collectLights(root);
}

const worldPositionScratch = new THREE.Vector3();

function distanceToCamera(
  light: THREE.Light,
  cameraPosition: LightPoolOptions['cameraPosition'],
): number {
  if (!cameraPosition) return 0;
  light.getWorldPosition(worldPositionScratch);
  const dx = worldPositionScratch.x - cameraPosition.x;
  const dy = worldPositionScratch.y - cameraPosition.y;
  const dz = worldPositionScratch.z - cameraPosition.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/**
 * Budget-Auswahl auf einer Kandidatenliste: setzt `visible` der
 * echten Lichter (behalten = true, unterdrückt = false) und pflegt
 * die Unterdrückt-Menge des Syncers. Nur Lichter, die der Pool
 * selbst unterdrückt hat, werden wieder eingeblendet — fremde
 * visible-Zustände (versteckte Teilbäume) bleiben unberührt, weil
 * sie gar nicht erst Kandidaten sind.
 */
function applyLightBudget<T extends THREE.PointLight | THREE.SpotLight>(
  candidates: readonly T[],
  budget: number,
  options: LightPoolOptions,
  suppressed: Set<THREE.Light>,
): { kept: number; suppressedCount: number } {
  if (!options.enforceBudget) {
    for (const light of candidates) {
      if (suppressed.has(light)) {
        light.visible = true;
        suppressed.delete(light);
      }
    }
    return { kept: candidates.length, suppressedCount: 0 };
  }
  const infos: LightBudgetCandidate[] = candidates.map((light) => ({
    intensity: light.intensity,
    distance: light.distance,
    distanceToCamera: distanceToCamera(light, options.cameraPosition),
    wasKept: light.visible && !suppressed.has(light),
  }));
  const keptIndices = selectKeptLightIndices(infos, budget);
  let kept = 0;
  let suppressedCount = 0;
  candidates.forEach((light, index) => {
    if (keptIndices.has(index)) {
      light.visible = true;
      suppressed.delete(light);
      kept += 1;
    } else {
      light.visible = false;
      suppressed.add(light);
      suppressedCount += 1;
    }
  });
  return { kept, suppressedCount };
}

function buildSyncResult(
  real: LightCounts,
  points: readonly THREE.PointLight[],
  spots: readonly THREE.SpotLight[],
  options: Required<Pick<LightPoolOptions, 'targetPoint' | 'targetSpot'>> &
    LightPoolOptions,
  suppressed: Set<THREE.Light>,
  candidatePoint: readonly THREE.PointLight[],
  candidateSpot: readonly THREE.SpotLight[],
): LightPoolSyncResult {
  const pointBudget = applyLightBudget(
    candidatePoint,
    options.targetPoint,
    options,
    suppressed,
  );
  const spotBudget = applyLightBudget(
    candidateSpot,
    options.targetSpot,
    options,
    suppressed,
  );
  const keptReal: LightCounts = {
    point: pointBudget.kept,
    spot: spotBudget.kept,
    directional: real.directional,
    hemisphere: real.hemisphere,
  };
  const wantFillerPoint = Math.min(
    points.length,
    fillerCountFor(keptReal.point, options.targetPoint),
  );
  for (let i = 0; i < points.length; i += 1) {
    points[i].visible = i < wantFillerPoint;
  }
  const wantFillerSpot = Math.min(
    spots.length,
    fillerCountFor(keptReal.spot, options.targetSpot),
  );
  for (let i = 0; i < spots.length; i += 1) {
    spots[i].visible = i < wantFillerSpot;
  }
  return {
    real: keptReal,
    fillerPoint: wantFillerPoint,
    fillerSpot: wantFillerSpot,
    totalPoint: keptReal.point + wantFillerPoint,
    totalSpot: keptReal.spot + wantFillerSpot,
    overflowPoint: options.enforceBudget
      ? 0
      : Math.max(0, keptReal.point - options.targetPoint),
    overflowSpot: options.enforceBudget
      ? 0
      : Math.max(0, keptReal.spot - options.targetSpot),
    suppressedPoint: pointBudget.suppressedCount,
    suppressedSpot: spotBudget.suppressedCount,
  };
}

function resolveOptions(
  options: LightPoolOptions,
): Required<Pick<LightPoolOptions, 'targetPoint' | 'targetSpot'>> &
  LightPoolOptions {
  return {
    ...options,
    targetPoint: options.targetPoint ?? TARGET_POINT_LIGHTS,
    targetSpot: options.targetSpot ?? TARGET_SPOT_LIGHTS,
  };
}

/**
 * Stellt die konstante Gesamt-Lichtzahl her: blendet so viele
 * Füller ein/aus, dass echte + Füller = Ziel ergibt. Muss vor dem
 * Render laufen, der die neue Szene zeigt (LightPool-Komponente,
 * Priorität 0.5) und zusätzlich vor compileAsync, damit der
 * Warmup nicht für eine falsche Lichtzahl vorkompiliert.
 *
 * Einmal-Aufruf ohne Syncer-Zustand (Tests/Proben); der
 * Produktionspfad ist {@link LightPoolSyncer}, der Unterdrückte
 * über Frames hinweg kennt.
 */
export function syncLightPool(
  root: THREE.Object3D,
  options: LightPoolOptions = {},
): LightPoolSyncResult {
  const resolved = resolveOptions(options);
  const suppressed = new Set<THREE.Light>();
  const real = collectLights(root, suppressed);
  const candidatePoint = realPointLights.filter((light) =>
    isVisibleInScene(light, root),
  );
  const candidateSpot = realSpotLights.filter((light) =>
    isVisibleInScene(light, root),
  );
  return buildSyncResult(
    real,
    fillerPoints,
    fillerSpots,
    resolved,
    suppressed,
    candidatePoint,
    candidateSpot,
  );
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

/**
 * Kandidat für das Budget: an root gehängt, alle Vorfahren sichtbar
 * und selbst sichtbar oder vom Pool unterdrückt.
 */
function isCandidateInScene(
  light: THREE.Light,
  root: THREE.Object3D,
  suppressed: ReadonlySet<THREE.Light>,
): boolean {
  if (!light.visible && !suppressed.has(light)) return false;
  let node: THREE.Object3D | null = light.parent;
  while (node !== null) {
    if (!node.visible) return false;
    if (node === root) return true;
    node = node.parent;
  }
  return false;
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
 * exakt abdeckt. Die Budget-Auswahl selbst läuft jeden Sync auf
 * den gecachten Kandidaten (≤ ~17 Lichter), damit die Priorität
 * der Kamera folgen kann, ohne die Gesamtzahl zu ändern.
 */
export const LIGHT_POOL_FULL_SCAN_INTERVAL_FRAMES = 180;

/**
 * Mindestabstand zwischen zwei Budget-Auswahlen im Low-End-Budget
 * (Perf-Pass 3, Paket B). Die Auswahl (Prioritäts-Score + Sortierung
 * über ≤ ~17 Lichter, mit Allokationen) lief vorher jeden Frame,
 * obwohl sich die Rangfolge nur mit Kamera-Position und
 * Intensitäten ändert. Jetzt höchstens alle 100 ms — und sofort,
 * wenn sich die Kandidatenmenge ändert (Toggle/Teilbaum sichtbar,
 * Intensität kreuzt 0) oder die Kamera > 2 m gewandert ist.
 * Wichtig: Die Füller-Kompensation selbst wird NICHT gedrosselt:
 * Jede Änderung der sichtbaren echten Lichtzahl löst im selben
 * Sync eine Neuauswahl aus, damit die Gesamtzahl (und damit der
 * Shader-Programm-Key) in jedem Render konstant bleibt.
 */
export const LIGHT_POOL_SELECTION_THROTTLE_MS = 100;
const LIGHT_POOL_CAMERA_RESELECT_DISTANCE_M = 2;

export class LightPoolSyncer {
  private cachedRealPoints: THREE.PointLight[] = [];
  private cachedRealSpots: THREE.SpotLight[] = [];
  private cachedRealOther: THREE.Light[] = [];
  private cachedFillerPoints: THREE.PointLight[] = [];
  private cachedFillerSpots: THREE.SpotLight[] = [];
  private framesSinceFullScan = Number.POSITIVE_INFINITY;
  private readonly suppressed = new Set<THREE.Light>();
  private options: LightPoolOptions = {};
  // Fast-Path-Zustand (Paket B): letztes Ergebnis plus die
  // Kandidaten-Signatur, für die es gilt. Solange Kandidaten,
  // Sichtbarkeit, Intensitäts-Nullkreuzungen und Optionen gleich
  // bleiben, ist das Ergebnis identisch und der Sync allokiert
  // nichts (vorher: zwei filter-Arrays + Auswahl-Objekte + Sort
  // pro Frame, auch im High-Tier ohne Budget).
  private lastResult: LightPoolSyncResult | null = null;
  private lastCandidatePoints: THREE.PointLight[] = [];
  private lastCandidateSpots: THREE.SpotLight[] = [];
  private lastCandidateFlags: number[] = [];
  private lastOtherVisibleCount = -1;
  private lastTargetPoint = -1;
  private lastTargetSpot = -1;
  private lastEnforceBudget = false;
  private lastSelectionAtMs = 0;
  private lastSelectionCamera: { x: number; y: number; z: number } | null =
    null;
  // Wiederverwendete Kandidaten-Puffer (keine Allokation pro Sync).
  private candidatePointBuffer: THREE.PointLight[] = [];
  private candidateSpotBuffer: THREE.SpotLight[] = [];

  /** Nächster Sync macht einen Voll-Scan (Szene hat sich geändert). */
  invalidate(): void {
    this.framesSinceFullScan = Number.POSITIVE_INFINITY;
    this.lastResult = null;
  }

  /**
   * Ziel/Budget setzen, ohne zu synchronisieren. Die LightPool-
   * Komponente konfiguriert hiermit das Profil-Ziel, damit auch
   * der compileAsync-Warmup (sync ohne Optionen) für dieselbe
   * konstante Lichtzahl vorkompiliert.
   */
  configure(options: LightPoolOptions): void {
    // Feldweise statt Spread: sync() ruft das pro Frame auf.
    if (options.targetPoint !== undefined) {
      this.options.targetPoint = options.targetPoint;
    }
    if (options.targetSpot !== undefined) {
      this.options.targetSpot = options.targetSpot;
    }
    if (options.enforceBudget !== undefined) {
      this.options.enforceBudget = options.enforceBudget;
    }
    if (options.cameraPosition !== undefined) {
      this.options.cameraPosition = options.cameraPosition;
    }
  }

  private collectCandidates(root: THREE.Object3D): void {
    this.candidatePointBuffer.length = 0;
    for (const light of this.cachedRealPoints) {
      if (isCandidateInScene(light, root, this.suppressed)) {
        this.candidatePointBuffer.push(light);
      }
    }
    this.candidateSpotBuffer.length = 0;
    for (const light of this.cachedRealSpots) {
      if (isCandidateInScene(light, root, this.suppressed)) {
        this.candidateSpotBuffer.push(light);
      }
    }
  }

  /**
   * Signatur der aktuellen Kandidatenlage: Identität + Reihenfolge
   * plus je Licht (sichtbar, unterdrückt, Intensität > 0). Ändert
   * sich irgendetwas davon, kann sich die sichtbare Gesamtzahl
   * oder die Budget-Rangfolge ändern — dann wird neu ausgewählt.
   */
  private signatureMatches(otherVisibleCount: number): boolean {
    if (!this.lastResult) return false;
    if (otherVisibleCount !== this.lastOtherVisibleCount) return false;
    const points = this.candidatePointBuffer;
    const spots = this.candidateSpotBuffer;
    if (
      points.length !== this.lastCandidatePoints.length ||
      spots.length !== this.lastCandidateSpots.length
    ) {
      return false;
    }
    let flagIndex = 0;
    for (let i = 0; i < points.length; i += 1) {
      if (points[i] !== this.lastCandidatePoints[i]) return false;
      if (candidateFlag(points[i], this.suppressed) !== this.lastCandidateFlags[flagIndex]) {
        return false;
      }
      flagIndex += 1;
    }
    for (let i = 0; i < spots.length; i += 1) {
      if (spots[i] !== this.lastCandidateSpots[i]) return false;
      if (candidateFlag(spots[i], this.suppressed) !== this.lastCandidateFlags[flagIndex]) {
        return false;
      }
      flagIndex += 1;
    }
    return true;
  }

  private rememberSignature(
    otherVisibleCount: number,
    resolved: Required<Pick<LightPoolOptions, 'targetPoint' | 'targetSpot'>> &
      LightPoolOptions,
  ): void {
    this.lastCandidatePoints = [...this.candidatePointBuffer];
    this.lastCandidateSpots = [...this.candidateSpotBuffer];
    this.lastCandidateFlags = [
      ...this.candidatePointBuffer.map((light) =>
        candidateFlag(light, this.suppressed),
      ),
      ...this.candidateSpotBuffer.map((light) =>
        candidateFlag(light, this.suppressed),
      ),
    ];
    this.lastOtherVisibleCount = otherVisibleCount;
    this.lastTargetPoint = resolved.targetPoint;
    this.lastTargetSpot = resolved.targetSpot;
    this.lastEnforceBudget = Boolean(resolved.enforceBudget);
    this.lastSelectionAtMs =
      typeof performance !== 'undefined' ? performance.now() : 0;
    const camera = resolved.cameraPosition;
    this.lastSelectionCamera = camera
      ? { x: camera.x, y: camera.y, z: camera.z }
      : null;
  }

  sync(
    root: THREE.Object3D,
    options?: LightPoolOptions,
  ): LightPoolSyncResult {
    if (options) this.configure(options);
    const resolved = resolveOptions(this.options);
    this.framesSinceFullScan += 1;
    if (
      this.framesSinceFullScan >= LIGHT_POOL_FULL_SCAN_INTERVAL_FRAMES
    ) {
      this.framesSinceFullScan = 0;
      const real = collectLights(root, this.suppressed);
      this.cachedRealPoints = [...realPointLights];
      this.cachedRealSpots = [...realSpotLights];
      this.cachedRealOther = [...realOtherLights];
      this.cachedFillerPoints = [...fillerPoints];
      this.cachedFillerSpots = [...fillerSpots];
      // Unterdrückte, die es nicht mehr gibt (Unmount), vergessen.
      for (const light of this.suppressed) {
        if (
          !this.cachedRealPoints.includes(light as THREE.PointLight) &&
          !this.cachedRealSpots.includes(light as THREE.SpotLight)
        ) {
          this.suppressed.delete(light);
        }
      }
      this.collectCandidates(root);
      const result = buildSyncResult(
        real,
        this.cachedFillerPoints,
        this.cachedFillerSpots,
        resolved,
        this.suppressed,
        this.candidatePointBuffer,
        this.candidateSpotBuffer,
      );
      this.lastResult = result;
      this.rememberSignature(real.directional + real.hemisphere, resolved);
      return result;
    }

    let otherVisibleCount = 0;
    let directional = 0;
    let hemisphere = 0;
    for (const light of this.cachedRealOther) {
      if (!isVisibleInScene(light, root)) continue;
      otherVisibleCount += 1;
      if ((light as THREE.DirectionalLight).isDirectionalLight) {
        directional += 1;
      } else {
        hemisphere += 1;
      }
    }
    this.collectCandidates(root);

    const optionsUnchanged =
      resolved.targetPoint === this.lastTargetPoint &&
      resolved.targetSpot === this.lastTargetSpot &&
      Boolean(resolved.enforceBudget) === this.lastEnforceBudget;
    if (
      optionsUnchanged &&
      this.signatureMatches(otherVisibleCount) &&
      this.lastResult
    ) {
      if (!resolved.enforceBudget) {
        // High-Tier: Ohne Budget hängt das Ergebnis nur an der
        // Kandidatenzahl — Signatur gleich heißt Ergebnis gleich,
        // Füller stehen schon richtig. Kein Rebuild pro Frame.
        return this.lastResult;
      }
      // Low-Budget: Auswahl gedrosselt erneuern (Kamera/Intensität
      // driften), aber sofort bei Kamera-Sprung. Die Gesamtzahl
      // bleibt in jedem Fall konstant, weil sich die
      // Kandidatenmenge laut Signatur nicht geändert hat und die
      // Füller unverändert stehen.
      const nowMs =
        typeof performance !== 'undefined' ? performance.now() : 0;
      const camera = resolved.cameraPosition;
      const lastCamera = this.lastSelectionCamera;
      const cameraMovedFar =
        camera && lastCamera
          ? Math.hypot(
              camera.x - lastCamera.x,
              camera.y - lastCamera.y,
              camera.z - lastCamera.z,
            ) > LIGHT_POOL_CAMERA_RESELECT_DISTANCE_M
          : false;
      if (
        !cameraMovedFar &&
        nowMs - this.lastSelectionAtMs < LIGHT_POOL_SELECTION_THROTTLE_MS
      ) {
        return this.lastResult;
      }
    }

    const real: LightCounts = {
      point: 0,
      spot: 0,
      directional,
      hemisphere,
    };
    const result = buildSyncResult(
      real,
      this.cachedFillerPoints,
      this.cachedFillerSpots,
      resolved,
      this.suppressed,
      this.candidatePointBuffer,
      this.candidateSpotBuffer,
    );
    this.lastResult = result;
    this.rememberSignature(otherVisibleCount, resolved);
    return result;
  }
}

function candidateFlag(
  light: THREE.PointLight | THREE.SpotLight,
  suppressed: ReadonlySet<THREE.Light>,
): number {
  return (
    (light.visible ? 1 : 0) |
    (suppressed.has(light) ? 2 : 0) |
    (light.intensity > 0 ? 4 : 0)
  );
}

/**
 * Gemeinsamer Syncer für LightPool-Komponente (pro Frame) und
 * compileAsync-Warmup (invalidate + Sync vor dem Kompilieren),
 * damit beide denselben Cache-Stand sehen.
 */
export const lightPoolSyncer = new LightPoolSyncer();
