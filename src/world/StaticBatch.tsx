import { useLayoutEffect, useRef, type ReactNode } from 'react';
import type * as THREE from 'three';
import { getGraphicsCapabilities } from '../core/graphics';
import {
  batchWorkFinished,
  batchWorkStarted,
  currentAreaSwitchRecord,
} from '../perf/areaSwitch';
import { useGameStore } from '../state/useGameStore';
import { useLoadingStore } from '../state/loadingStore';
import { planStaticBatch } from './staticBatch';
import {
  attachStaticBatchCacheEntry,
  releaseStaticBatchCacheEntry,
  storeStaticBatchResult,
} from './staticBatchCache';

/**
 * React-Hülle um {@link planStaticBatch} (Perf-Pass 3, Paket A;
 * Slicing + Cache Perf-Pass 4, Paket A).
 *
 * Rendert die Kinder in eine Gruppe und mergt deren statische Meshes
 * nach dem Mount zu wenigen Draw-Calls (Verfahren, Ausschlüsse und
 * Raycast-Erhalt: staticBatch.ts). Die Originale bleiben unsichtbar
 * im Baum — Klickziele/Handler funktionieren unverändert, weil
 * three-Raycasts `visible` ignorieren.
 *
 * Geslicetes Backen: Gruppen werden in Zeit-Slices gemergt statt
 * synchron im Mount-Commit (Erstbesuch-Freeze 13–15 s, Messung
 * 27.12.2026). Originale bleiben sichtbar, bis ihre Gruppe gemergt
 * ist; das Bild ist jederzeit korrekt. Hinter dem Lade-Veil ist
 * das Slice-Budget größer (Veil-Animation paintet zwischen den
 * Slices), im Gameplay klein (batchKey-Wechsel durch Interaktion).
 * Die Enthüllung wartet über die Registry (areaSwitch.ts), bis
 * alle Batches fertig sind.
 *
 * Cache: Mit `cacheId` wird das Ergebnis je cacheId + batchKey +
 * Tier + Zellgröße + Transform gecacht und beim Wiedereintritt
 * wiederverwendet statt neu gebacken (staticBatchCache.ts, inkl.
 * Struktur-Validierung). Nur für Batches vergeben, deren batchKey
 * wirklich jede Aussehens-/Strukturänderung abdeckt (Gebiets-
 * Kulissen); zustandsabhängige Batches (Pflanzen, Deko, Charakter)
 * bleiben uncached.
 *
 * Vertrag:
 * - Kinder müssen statisch sein: keine Transform-/Material-Animation
 *   per useFrame innerhalb der Hülle. Animierte Teilgruppen entweder
 *   als eigene `<StaticBatch>` innerhalb der animierten Gruppe
 *   (gemergte Meshes erben deren Transform) oder mit
 *   `name="no-static-batch"` ausnehmen.
 * - `batchKey` muss jeden Zustand abdecken, der Aussehen oder
 *   Struktur der Kinder ändert (Thema, Tageszeit-Glow, offen/zu,
 *   Inhalts-ID …). Ändert sich der Key, wird der Batch aus dem
 *   aktuellen Baum neu gebaut; ohne Key-Wechsel bleibt er stehen,
 *   auch wenn der Elternteil neu rendert.
 * - Sichtbarkeits-Toggles auf einzelnen Kindern (visible-Prop) sind
 *   innerhalb der Hülle nicht erlaubt — sie würden das versteckte
 *   Original wieder zeigen. Bedingtes Rendern ist ok, wenn der
 *   `batchKey` die Bedingung enthält.
 */

/** Slice-Budget hinter dem Veil: Fortschritt zählt, Paint bleibt. */
const BAKE_SLICE_BUDGET_VEIL_MS = 28;
/** Slice-Budget im Gameplay (Interaktions-Rebake): kein Hänger. */
const BAKE_SLICE_BUDGET_GAMEPLAY_MS = 8;

export function StaticBatch({
  children,
  batchKey = '',
  cacheId,
  cellSizeM,
  position,
  rotation,
  scale,
  name,
}: {
  children: ReactNode;
  batchKey?: string | number;
  /**
   * Stabile Identität für den Ergebnis-Cache (Gebiet + Tier kommen
   * über batchKey/Key hinzu). Nur setzen, wenn der batchKey den
   * kompletten Zustand abdeckt (siehe Kopfkommentar).
   */
  cacheId?: string;
  cellSizeM?: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number | [number, number, number];
  name?: string;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const transformKey = `${position?.join(',') ?? ''}|${rotation?.join(',') ?? ''}|${
    Array.isArray(scale) ? scale.join(',') : (scale ?? '')
  }`;

  useLayoutEffect(() => {
    const group = groupRef.current;
    if (!group) return;

    const cacheKey = cacheId
      ? [
          cacheId,
          String(batchKey),
          // Tier + Qualität bestimmen Dichten/Counts der Kinder;
          // ein Ergebnis aus dem anderen Tier darf nie wiederverwendet
          // werden (Schnittstelle Paket B: nur gelesen, nicht gesetzt).
          `tier=${getGraphicsCapabilities().deviceTier}`,
          `hq=${useGameStore.getState().highQuality ? 1 : 0}`,
          `cell=${cellSizeM ?? 0}`,
          `t=${transformKey}`,
        ].join('|')
      : null;

    if (cacheKey) {
      const entry = attachStaticBatchCacheEntry(cacheKey, group);
      if (entry) {
        const record = currentAreaSwitchRecord();
        if (record) record.batchCacheHits += 1;
        return () => releaseStaticBatchCacheEntry(entry, group);
      }
      const record = currentAreaSwitchRecord();
      if (record) record.batchCacheMisses += 1;
    }

    const plan = planStaticBatch(group, { cellSizeM });
    if (plan.totalGroups === 0) {
      return () => plan.dispose();
    }

    batchWorkStarted();
    let cancelled = false;
    let gateReleased = false;
    let bakeMs = 0;
    let storedEntry: ReturnType<typeof storeStaticBatchResult> = null;
    let rafId = 0;

    const releaseGate = () => {
      if (gateReleased) return;
      gateReleased = true;
      batchWorkFinished(bakeMs);
    };

    const finish = () => {
      releaseGate();
      if (cacheKey && !cancelled) {
        storedEntry = storeStaticBatchResult(cacheKey, group, plan.result());
      }
    };

    const runSlice = () => {
      if (cancelled) return;
      const veilActive = useLoadingStore.getState().flow !== null;
      const budget = veilActive
        ? BAKE_SLICE_BUDGET_VEIL_MS
        : BAKE_SLICE_BUDGET_GAMEPLAY_MS;
      const startedAt = performance.now();
      const done = plan.executeSlice(budget);
      bakeMs += performance.now() - startedAt;
      if (done) {
        finish();
        return;
      }
      rafId = requestAnimationFrame(runSlice);
    };
    // Erster Slice synchron im Layout-Effekt (vor dem Paint): Kleine
    // Batches sind damit wie bisher sofort fertig, große geben nach
    // dem Budget an den Frame ab statt den Commit zu blockieren.
    runSlice();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      // Abbruch mitten im Backen darf das Enthüllungs-Gate nicht
      // blockieren (Unmount/batchKey-Wechsel zählt als erledigt).
      releaseGate();
      if (storedEntry) {
        releaseStaticBatchCacheEntry(storedEntry, group);
      } else {
        // Nicht gecacht (kein cacheId, Key-Kollision oder Abbruch
        // mitten im Backen): Ergebnis entsorgen wie bisher.
        plan.dispose();
      }
    };
  }, [batchKey, cacheId, cellSizeM, transformKey]);

  return (
    <group
      ref={groupRef}
      position={position}
      rotation={rotation}
      scale={scale}
      name={name}
    >
      {children}
    </group>
  );
}
