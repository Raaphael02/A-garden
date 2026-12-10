import { clamp, clamp01, distanceXZ } from './ecosystemMath';

/**
 * Wurzel-/Myzelnetzwerk (reine Logik).
 *
 * Pflanzen sind Knoten, nahe Nachbarn derselben Fläche werden über
 * Myzel-Kanten verbunden. Entlang der Kanten fließen Wasser und
 * Nährstoffe vom Überschuss- zum Mangelknoten (Gradienten-Transfer
 * mit Reserve-/Ziel-Kappen, massenerhaltend), und Umwelt-Signale
 * (Trockenheit, Fraß, Blüte) breiten sich gedämpft über das Netz aus.
 *
 * Der Netzaufbau nutzt ein räumliches Gitter (Zellgröße =
 * Verbindungsradius), statt alle Paare zu vergleichen; Kanten werden
 * deterministisch nach Distanz und ID sortiert und pro Knoten auf
 * `maxNeighbors` begrenzt, damit dichte Beete nicht quadratisch werden.
 */

export interface MyceliumNode {
  id: string;
  /** Nur Knoten derselben Fläche verbinden sich (Wände/Portale trennen). */
  areaId?: string;
  x: number;
  z: number;
  /** Bodenfeuchte 0..1. */
  moisture: number;
  /** Nährstoffvorrat 0..1. */
  nutrients: number;
  /** Feuchte, auf die der Knoten per Transfer höchstens aufgefüllt wird. */
  targetMoisture?: number;
  /** Feuchte-Reserve, unter die ein Geber nie abgezapft wird. */
  reserveMoisture?: number;
}

export interface MyceliumEdge {
  aId: string;
  bId: string;
  distance: number;
  /** Leitfähigkeit 0..1, fällt mit der Distanz. */
  conductance: number;
}

export interface MyceliumNetworkOptions {
  maxDistance?: number;
  maxNeighbors?: number;
}

export const MYCELIUM_DEFAULT_MAX_DISTANCE = 4.5;
export const MYCELIUM_DEFAULT_MAX_NEIGHBORS = 4;
/** Zeitkonstante des Gradienten-Transfers (Sekunden). */
export const MYCELIUM_TRANSFER_TAU_SEC = 180;

export function buildMyceliumNetwork(
  nodes: readonly MyceliumNode[],
  options: MyceliumNetworkOptions = {},
): MyceliumEdge[] {
  const maxDistance = Math.max(
    0.1,
    options.maxDistance ?? MYCELIUM_DEFAULT_MAX_DISTANCE,
  );
  const maxNeighbors = Math.max(
    1,
    Math.trunc(options.maxNeighbors ?? MYCELIUM_DEFAULT_MAX_NEIGHBORS),
  );
  if (nodes.length < 2) return [];

  // Spatial hash: only the 3x3 neighbouring cells can contain partners.
  const cells = new Map<string, number[]>();
  const cellKey = (cx: number, cz: number) => `${cx},${cz}`;
  nodes.forEach((node, index) => {
    const key = cellKey(
      Math.floor(node.x / maxDistance),
      Math.floor(node.z / maxDistance),
    );
    const bucket = cells.get(key);
    if (bucket) bucket.push(index);
    else cells.set(key, [index]);
  });

  const candidates: MyceliumEdge[] = [];
  nodes.forEach((node, index) => {
    const cx = Math.floor(node.x / maxDistance);
    const cz = Math.floor(node.z / maxDistance);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (const otherIndex of cells.get(cellKey(cx + dx, cz + dz)) ?? []) {
          if (otherIndex <= index) continue;
          const other = nodes[otherIndex];
          if ((node.areaId ?? '') !== (other.areaId ?? '')) continue;
          const distance = distanceXZ(node.x, node.z, other.x, other.z);
          if (distance > maxDistance || distance === 0) continue;
          // Deterministic orientation independent of input order.
          const [a, b] = node.id < other.id ? [node, other] : [other, node];
          candidates.push({
            aId: a.id,
            bId: b.id,
            distance,
            conductance: clamp01(1 - distance / (maxDistance * 1.6)),
          });
        }
      }
    }
  });

  candidates.sort(
    (p, q) =>
      p.distance - q.distance ||
      p.aId.localeCompare(q.aId) ||
      p.bId.localeCompare(q.bId),
  );

  const degree = new Map<string, number>();
  const edges: MyceliumEdge[] = [];
  for (const edge of candidates) {
    const da = degree.get(edge.aId) ?? 0;
    const db = degree.get(edge.bId) ?? 0;
    if (da >= maxNeighbors || db >= maxNeighbors) continue;
    degree.set(edge.aId, da + 1);
    degree.set(edge.bId, db + 1);
    edges.push(edge);
  }
  return edges;
}

export interface MyceliumTransfer {
  fromId: string;
  toId: string;
  moisture: number;
  nutrients: number;
}

export interface MyceliumStepResult {
  nodes: MyceliumNode[];
  transfers: MyceliumTransfer[];
}

/**
 * Ein Transfer-Schritt über `dtSec`. Wasser fließt nur zu Knoten unter
 * ihrem Ziel und nur aus der Reserve des Gebers; Nährstoffe analog mit
 * festen Schwellen. Die Summen bleiben erhalten (keine Erzeugung aus
 * dem Nichts), die Reihenfolge ist die (sortierte) Kantenreihenfolge.
 */
export function stepMyceliumNetwork(
  nodes: readonly MyceliumNode[],
  edges: readonly MyceliumEdge[],
  dtSec: number,
): MyceliumStepResult {
  const next = nodes.map((node) => ({
    ...node,
    moisture: clamp01(node.moisture),
    nutrients: clamp01(node.nutrients),
  }));
  if (!Number.isFinite(dtSec) || dtSec <= 0 || edges.length === 0) {
    return { nodes: next, transfers: [] };
  }
  const byId = new Map(next.map((node) => [node.id, node]));
  const approach = 1 - Math.exp(-dtSec / MYCELIUM_TRANSFER_TAU_SEC);
  const transfers: MyceliumTransfer[] = [];

  const flow = (
    donor: MyceliumNode,
    recipient: MyceliumNode,
    conductance: number,
  ): MyceliumTransfer | null => {
    const donorReserve = clamp01(donor.reserveMoisture ?? 0.22);
    const recipientTarget = clamp01(recipient.targetMoisture ?? 0.62);
    const moistureGradient = donor.moisture - recipient.moisture;
    let moisture = 0;
    if (moistureGradient > 0 && recipient.moisture < recipientTarget) {
      moisture = Math.min(
        moistureGradient * 0.5 * conductance * approach,
        donor.moisture - donorReserve,
        recipientTarget - recipient.moisture,
      );
      moisture = Math.max(0, moisture);
    }
    const nutrientGradient = donor.nutrients - recipient.nutrients;
    let nutrients = 0;
    if (nutrientGradient > 0 && recipient.nutrients < 0.7) {
      nutrients = Math.min(
        nutrientGradient * 0.4 * conductance * approach,
        donor.nutrients - 0.3,
        0.7 - recipient.nutrients,
      );
      nutrients = Math.max(0, nutrients);
    }
    if (moisture <= 1e-9 && nutrients <= 1e-9) return null;
    donor.moisture = clamp01(donor.moisture - moisture);
    recipient.moisture = clamp01(recipient.moisture + moisture);
    donor.nutrients = clamp01(donor.nutrients - nutrients);
    recipient.nutrients = clamp01(recipient.nutrients + nutrients);
    return { fromId: donor.id, toId: recipient.id, moisture, nutrients };
  };

  for (const edge of edges) {
    const a = byId.get(edge.aId);
    const b = byId.get(edge.bId);
    if (!a || !b) continue;
    // Wetterer/reicherer Knoten gibt ab; bei Gleichstand kein Fluss.
    const [donor, recipient] =
      a.moisture + a.nutrients >= b.moisture + b.nutrients ? [a, b] : [b, a];
    const transfer = flow(donor, recipient, edge.conductance);
    if (transfer) transfers.push(transfer);
  }
  return { nodes: next, transfers };
}

export type MyceliumSignalKind = 'drought' | 'herbivore' | 'bloom';

export interface MyceliumSignal {
  nodeId: string;
  kind: MyceliumSignalKind;
  /** Stärke am Ursprungsknoten, 0..1. */
  strength: number;
}

export interface ReceivedSignal {
  nodeId: string;
  kind: MyceliumSignalKind;
  /** Gedämpfte Stärke am Empfänger, 0..1. */
  strength: number;
  hops: number;
}

/**
 * Breitet Signale per BFS über das Netz aus. Jede Kante dämpft mit
 * ihrer Leitfähigkeit; pro Knoten und Signalart zählt nur der
 * stärkste (kürzeste) Pfad. Ergebnis ist nach Stärke sortiert.
 */
export function propagateMyceliumSignals(
  edges: readonly MyceliumEdge[],
  signals: readonly MyceliumSignal[],
  maxHops = 4,
): ReceivedSignal[] {
  const adjacency = new Map<string, Array<{ to: string; conductance: number }>>();
  for (const edge of edges) {
    const push = (from: string, to: string) => {
      const list = adjacency.get(from);
      if (list) list.push({ to, conductance: edge.conductance });
      else adjacency.set(from, [{ to, conductance: edge.conductance }]);
    };
    push(edge.aId, edge.bId);
    push(edge.bId, edge.aId);
  }

  const best = new Map<string, ReceivedSignal>();
  for (const signal of signals) {
    const originStrength = clamp01(signal.strength);
    if (originStrength <= 0) continue;
    const queue: ReceivedSignal[] = [
      { nodeId: signal.nodeId, kind: signal.kind, strength: originStrength, hops: 0 },
    ];
    const seen = new Map<string, number>([[signal.nodeId, originStrength]]);
    while (queue.length > 0) {
      const current = queue.shift() as ReceivedSignal;
      const key = `${current.kind}:${current.nodeId}`;
      const previous = best.get(key);
      if (!previous || current.strength > previous.strength) {
        best.set(key, current);
      }
      if (current.hops >= maxHops) continue;
      for (const link of adjacency.get(current.nodeId) ?? []) {
        const strength = current.strength * link.conductance * 0.82;
        if (strength < 0.02) continue;
        if ((seen.get(link.to) ?? 0) >= strength) continue;
        seen.set(link.to, strength);
        queue.push({
          nodeId: link.to,
          kind: signal.kind,
          strength,
          hops: current.hops + 1,
        });
      }
    }
  }
  return [...best.values()].sort(
    (p, q) => q.strength - p.strength || p.nodeId.localeCompare(q.nodeId),
  );
}

export interface MyceliumSupport {
  /** Wachstums-Multiplikator 1..1.12 durch Netzanschluss. */
  growthFactor: number;
  /** Wie gut Nachbarn Trockenheit abpuffern, 0..1. */
  moistureBuffer: number;
  neighborCount: number;
}

/** Anschluss-Bonus eines Knotens aus Grad, Leitfähigkeit und Nachbarfeuchte. */
export function myceliumSupport(
  nodeId: string,
  nodes: readonly MyceliumNode[],
  edges: readonly MyceliumEdge[],
): MyceliumSupport {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  let conductanceSum = 0;
  let moistureSum = 0;
  let neighborCount = 0;
  for (const edge of edges) {
    const otherId =
      edge.aId === nodeId ? edge.bId : edge.bId === nodeId ? edge.aId : null;
    if (!otherId) continue;
    const other = byId.get(otherId);
    if (!other) continue;
    neighborCount++;
    conductanceSum += edge.conductance;
    moistureSum += clamp01(other.moisture) * edge.conductance;
  }
  if (neighborCount === 0) {
    return { growthFactor: 1, moistureBuffer: 0, neighborCount: 0 };
  }
  const connection = clamp(conductanceSum / 2.4, 0, 1);
  const moistureBuffer = clamp01(moistureSum / Math.max(0.001, conductanceSum));
  return {
    growthFactor: 1 + 0.12 * connection * (0.4 + 0.6 * moistureBuffer),
    moistureBuffer,
    neighborCount,
  };
}
